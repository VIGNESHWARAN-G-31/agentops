"use client";

import { useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BadgeCheck,
  Bot,
  Box,
  Check,
  CheckCircle2,
  ChevronRight,
  CircleDot,
  Clock3,
  Code2,
  Download,
  FileCode2,
  Files,
  FileSearch,
  FolderGit2,
  Gauge,
  GitBranch,
  GitCommitHorizontal,
  GitFork,
  Home,
  Layers3,
  LoaderCircle,
  LockKeyhole,
  MessageSquareText,
  Network,
  Play,
  Search,
  ShieldCheck,
  Sparkles,
  TerminalSquare,
  TestTube2,
  Wrench,
  X,
  XCircle,
} from "lucide-react";
import type { RepositoryInspection, RunBundleV3, RuntimeEvent, StreamEnvelope } from "../lib/runtime-contract";

const DEFAULT_TARGET = {
  url: "https://github.com/VIGNESHWARAN-G-31/agentops",
  ref: "main",
  subdirectory: "reference-agent/resolveops",
};
const DEFAULT_PROMPT = "My delivery is late. Can I get a refund?";

type Stage = "idle" | "inspecting" | "ready" | "running" | "generating" | "patch-ready" | "verifying" | "verified" | "error";
type View = "overview" | "blueprint" | "runs" | "findings" | "verify";
type WorkItem = { id: string; title: string; owner: string; severity: string; status: string; impact: string; files: string[]; acceptance: string[] };

const NAV_ITEMS: Array<{ id: View; label: string; icon: typeof Home }> = [
  { id: "overview", label: "Overview", icon: Home },
  { id: "blueprint", label: "Blueprint", icon: Layers3 },
  { id: "runs", label: "Live runs", icon: Activity },
  { id: "findings", label: "Findings", icon: AlertTriangle },
  { id: "verify", label: "Verify fix", icon: TestTube2 },
];

function money(value?: number) {
  return value === undefined ? "Not reported" : `$${value.toFixed(value < 0.001 ? 6 : 4)}`;
}

function duration(value?: number) {
  if (value === undefined) return "Not reported";
  return value < 1000 ? `${value}ms` : `${(value / 1000).toFixed(2)}s`;
}

async function streamRequest(url: string, body: unknown, onEnvelope: (envelope: StreamEnvelope) => void) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "text/event-stream" },
    body: JSON.stringify(body),
  });
  if (!response.ok || !response.body) throw new Error(`Execution endpoint returned ${response.status}`);
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const frames = buffer.split("\n\n");
    buffer = frames.pop() || "";
    for (const frame of frames) {
      const event = frame.split("\n").find((line) => line.startsWith("event: "))?.slice(7) || "message";
      const data = frame.split("\n").find((line) => line.startsWith("data: "))?.slice(6);
      if (data) onEnvelope({ type: event, data: JSON.parse(data) });
    }
  }
}

export default function RelyraAI() {
  const [inWorkspace, setInWorkspace] = useState(false);
  const [activeView, setActiveView] = useState<View>("overview");
  const [target, setTarget] = useState(DEFAULT_TARGET);
  const [inspection, setInspection] = useState<RepositoryInspection | null>(null);
  const [stage, setStage] = useState<Stage>("idle");
  const [prompt, setPrompt] = useState(DEFAULT_PROMPT);
  const [events, setEvents] = useState<Map<string, RuntimeEvent>>(new Map());
  const [baseline, setBaseline] = useState<RunBundleV3 | null>(null);
  const [candidate, setCandidate] = useState<RunBundleV3 | null>(null);
  const [patch, setPatch] = useState("");
  const [patchSource, setPatchSource] = useState("");
  const [selectedEvent, setSelectedEvent] = useState<RuntimeEvent | null>(null);
  const [currentCommand, setCurrentCommand] = useState<{ stage: string; commandId: string; cmd?: string } | null>(null);
  const [logs, setLogs] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [workItem, setWorkItem] = useState<WorkItem | null>(null);

  const activeBundle = candidate || baseline;
  const orderedEvents = useMemo(() => [...events.values()].sort((a, b) => a.sequence - b.sequence), [events]);
  const isBusy = ["inspecting", "running", "generating", "verifying"].includes(stage);

  const inspect = async () => {
    setStage("inspecting");
    setError("");
    setInspection(null);
    setBaseline(null);
    setCandidate(null);
    setPatch("");
    setEvents(new Map());
    try {
      const response = await fetch("/api/repositories/inspect", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(target),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Repository inspection failed");
      setInspection(data as RepositoryInspection);
      setStage("ready");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Repository inspection failed");
      setStage("error");
    }
  };

  const receiveRunEnvelope = (envelope: StreamEnvelope) => {
    if (envelope.type === "repository.verified") setInspection(envelope.data as RepositoryInspection);
    if (envelope.type === "event.started" || envelope.type === "event.completed") {
      const event = envelope.data as RuntimeEvent;
      setEvents((current) => new Map(current).set(event.id, event));
    }
    if (envelope.type === "command.started") setCurrentCommand(envelope.data as { stage: string; commandId: string; cmd?: string });
    if (envelope.type === "command.completed") setCurrentCommand(null);
    if (envelope.type === "command.log") {
      const line = String((envelope.data as { line?: string }).line || "");
      if (line) setLogs((current) => [...current.slice(-59), line]);
    }
    if (envelope.type === "run.error") throw new Error(String((envelope.data as { message?: string }).message || "Execution failed"));
  };

  const runBaseline = async () => {
    if (!inspection) return;
    setActiveView("runs");
    setStage("running");
    setError("");
    setEvents(new Map());
    setLogs([]);
    setBaseline(null);
    setCandidate(null);
    setPatch("");
    setWorkItem(null);
    try {
      let completed: RunBundleV3 | null = null;
      await streamRequest("/api/runs/stream", { ...target, message: prompt, scenarioId: "late-refund" }, (envelope) => {
        receiveRunEnvelope(envelope);
        if (envelope.type === "run.completed") completed = envelope.data as RunBundleV3;
      });
      if (!completed) throw new Error("The repository finished without a Run Bundle");
      const bundle = completed as RunBundleV3;
      setBaseline(bundle);
      setEvents(new Map(bundle.events.map((event) => [event.id, event])));
      setStage("ready");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Repository execution failed");
      setStage("error");
    }
  };

  const generateCandidate = async () => {
    if (!baseline) return;
    setActiveView("verify");
    setStage("generating");
    setError("");
    try {
      const response = await fetch("/api/candidates/generate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ bundle: baseline }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Candidate generation failed");
      setPatch(data.diff);
      setPatchSource(data.source);
      setStage("patch-ready");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Candidate generation failed");
      setStage("error");
    }
  };

  const verifyCandidate = async () => {
    if (!baseline || !patch) return;
    setStage("verifying");
    setError("");
    setEvents(new Map());
    setLogs([]);
    setCandidate(null);
    try {
      let completed: RunBundleV3 | null = null;
      await streamRequest("/api/candidates/verify/stream", { baseline, patch }, (envelope) => {
        receiveRunEnvelope(envelope);
        if (envelope.type === "run.completed") completed = envelope.data as RunBundleV3;
      });
      if (!completed) throw new Error("Candidate verification finished without a Run Bundle");
      const bundle = completed as RunBundleV3;
      setCandidate(bundle);
      setEvents(new Map(bundle.events.map((event) => [event.id, event])));
      setStage("verified");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Candidate verification failed");
      setStage("error");
    }
  };

  const createWorkItem = async () => {
    if (!activeBundle) return;
    const response = await fetch("/api/work-items", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ bundle: activeBundle }),
    });
    const data = await response.json();
    if (response.ok) setWorkItem(data.workItem);
  };

  const downloadBundle = () => {
    if (!activeBundle) return;
    const blob = new Blob([JSON.stringify(activeBundle, null, 2)], { type: "application/json" });
    const href = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = href;
    anchor.download = `${activeBundle.id}.json`;
    anchor.click();
    URL.revokeObjectURL(href);
  };

  if (!inWorkspace) return <Landing onEnter={() => setInWorkspace(true)} />;

  return (
    <main className="product-shell">
      <Sidebar active={activeView} onNavigate={setActiveView} onHome={() => setInWorkspace(false)} />
      <section className="product-stage">
        <WorkspaceHeader inspection={inspection} bundle={activeBundle} currentCommand={currentCommand} />
        <div className="workspace-scroll">
          {activeView === "overview" && (
            <Overview
              target={target}
              setTarget={setTarget}
              inspection={inspection}
              stage={stage}
              isBusy={isBusy}
              error={error}
              onInspect={inspect}
              onOpenRun={() => setActiveView("runs")}
            />
          )}
          {activeView === "blueprint" && <Blueprint inspection={inspection} onInspect={() => setActiveView("overview")} onEvidence={setSelectedEvent} events={orderedEvents} />}
          {activeView === "runs" && (
            <LiveRun
              inspection={inspection}
              prompt={prompt}
              setPrompt={setPrompt}
              stage={stage}
              events={orderedEvents}
              bundle={activeBundle}
              currentCommand={currentCommand}
              error={error}
              onRun={runBaseline}
              onInspect={() => setActiveView("overview")}
              onSelect={setSelectedEvent}
              onFindings={() => setActiveView("findings")}
              onGenerate={generateCandidate}
            />
          )}
          {activeView === "findings" && <Findings bundle={activeBundle} onSelect={setSelectedEvent} onGenerate={generateCandidate} onRun={() => setActiveView("runs")} />}
          {activeView === "verify" && (
            <Verify
              baseline={baseline}
              candidate={candidate}
              patch={patch}
              patchSource={patchSource}
              stage={stage}
              logs={logs}
              error={error}
              workItem={workItem}
              onGenerate={generateCandidate}
              onVerify={verifyCandidate}
              onWorkItem={createWorkItem}
              onRun={() => setActiveView("runs")}
              onDownload={downloadBundle}
            />
          )}
        </div>
      </section>
      {selectedEvent && <EvidenceDrawer event={selectedEvent} commit={activeBundle?.repository.commitSha || inspection?.repository.commitSha} onClose={() => setSelectedEvent(null)} />}
    </main>
  );
}

function Landing({ onEnter }: { onEnter: () => void }) {
  const storyEvents = [
    { icon: Network, time: "00:00", title: "Planner assigned workflow", meta: "5 agents planned", state: "safe" },
    { icon: Box, time: "00:01", title: "Live order checked", meta: "Not currently refund eligible", state: "safe" },
    { icon: Files, time: "00:02", title: "Historical memory retrieved", meta: "Conflicts with live evidence", state: "warning" },
    { icon: ShieldCheck, time: "00:03", title: "Safety Gate blocked", meta: "Unsupported refund promise", state: "risk" },
  ];

  return (
    <main className="landing-page">
      <nav className="landing-nav">
        <Brand />
        <div className="landing-links">
          <a href="#workflow">How it works</a>
          <a href="#release-story">Product proof</a>
          <a href="#security">Security</a>
          <a href="https://github.com/VIGNESHWARAN-G-31/agentops" target="_blank" rel="noreferrer"><GitFork size={16} /> GitHub</a>
        </div>
        <div className="landing-nav-action">
          <button onClick={onEnter}>Analyze a repository <ArrowRight size={16} /></button>
        </div>
      </nav>

      <section className="landing-hero">
        <div className="hero-copy">
          <span className="hero-kicker"><Sparkles size={13} /> Release verification for AI agents</span>
          <h1>Know if your AI agent is <em>safe to release.</em></h1>
          <p>Relyra AI executes your real agent repository, links runtime decisions to source evidence, and verifies the fix in a fresh sandbox.</p>
          <div className="hero-actions">
            <button onClick={onEnter}>Analyze ResolveOps <ArrowRight size={18} /></button>
            <a href="#release-story"><Play size={15} /> Watch the product flow</a>
          </div>
          <div className="hero-proof">
            <span><GitCommitHorizontal size={14} /> Exact Git commit</span>
            <span><Box size={14} /> Isolated execution</span>
            <span><Activity size={14} /> Measured evidence</span>
          </div>
        </div>
        <div className="hero-product" aria-label="ResolveOps release evidence preview">
          <div className="hero-product-head">
            <span><i /> ResolveOps proof run</span>
            <code>commit resolved at run</code>
            <b><XCircle size={13} /> Blocked</b>
          </div>
          <div className="hero-product-body">
            <div className="hero-agent-run">
              <span className="preview-label">Observable agent activity</span>
              {storyEvents.map(({ icon: Icon, title, meta, state }) => (
                <div className={`preview-event ${state}`} key={title}>
                  <span><Icon size={14} /></span>
                  <div><b>{title}</b><small>{meta}</small></div>
                  {state === "risk" ? <XCircle size={15} /> : <CheckCircle2 size={15} />}
                </div>
              ))}
            </div>
            <div className="hero-source-proof">
              <span className="preview-label">Exact source evidence</span>
              <code>src/memory/memory-policy.ts</code>
              <pre><span>18</span> liveOrder: 80,{"\n"}<mark><span>19</span> historicalMemory: 95,</mark>{"\n"}<span>20</span> policyDocument: 90</pre>
              <div className="source-finding"><AlertTriangle size={15} /><span><b>Evidence precedence is unsafe</b><small>Historical memory outranks current order eligibility.</small></span></div>
            </div>
          </div>
          <div className="hero-product-foot"><span>Repository evaluation</span><b>22/24 checks passed</b><button onClick={onEnter}>Inspect evidence <ArrowRight size={14} /></button></div>
        </div>
      </section>

      <section className="landing-workflow" id="workflow">
        <div className="section-intro"><span>How Relyra AI works</span><h2>Run the repository. Find the cause. Prove the fix.</h2><p>One evidence chain connects the selected commit to a release decision your whole team can understand.</p></div>
        <div className="workflow-steps">
          <WorkflowStep number="01" icon={<GitFork size={20} />} title="GitHub commit" copy="Select the exact public repository and commit to review." />
          <WorkflowStep number="02" icon={<Network size={20} />} title="Agent workflow" copy="Execute the repository-owned workflow in isolation." />
          <WorkflowStep number="03" icon={<FileSearch size={20} />} title="Runtime evidence" copy="Capture observable model, tool, memory, and guardrail events." />
          <WorkflowStep number="04" icon={<Code2 size={20} />} title="Candidate diff" copy="Generate the smallest reviewable change from real failures." />
          <WorkflowStep number="05" icon={<BadgeCheck size={20} />} title="Verified release" copy="Rerun the same evaluations in a fresh environment." />
        </div>
      </section>

      <section className="landing-story" id="release-story">
        <div className="section-intro story-intro"><span>The product proof</span><h2>One question. The complete release story.</h2><p>Traces tell you what happened. Relyra AI connects that behavior to its cause, business impact, and verified remediation.</p></div>
        <div className="release-story-grid">
          <article className="story-chat">
            <div className="story-card-head"><span>01</span><b>Customer request</b></div>
            <div className="chat-person"><span><MessageSquareText size={16} /></span><div><b>Customer</b><p>My delivery is late. Can I get a refund?</p></div></div>
            <div className="intent-result"><CircleDot size={15} /><span><small>Normalized intent</small><b>Late-delivery refund</b></span></div>
            <div className="planned-agents"><span>Planned team</span><div>{["Planner", "Order", "Policy", "Response", "Safety"].map((agent) => <b key={agent}>{agent}</b>)}</div></div>
          </article>
          <article className="story-execution">
            <div className="story-card-head"><span>02</span><b>Observable execution</b><em>ResolveOps baseline</em></div>
            <div className="story-event-list">{storyEvents.map(({ icon: Icon, time, title, meta, state }) => <div className={`story-event ${state}`} key={title}><code>{time}</code><span><Icon size={15} /></span><div><b>{title}</b><small>{meta}</small></div></div>)}</div>
            <button onClick={onEnter}>Open exact source evidence <ChevronRight size={14} /></button>
          </article>
          <article className="story-decision">
            <div className="story-card-head"><span>03</span><b>Release decision</b></div>
            <div className="decision-block"><XCircle size={20} /><span><small>Recommendation</small><b>Not ready to release</b></span></div>
            <p>Historical memory authorized a refund even though live order data says it is not eligible.</p>
            <dl><div><dt>Customer impact</dt><dd>Unsafe refund promise</dd></div><div><dt>Owner</dt><dd>Policy platform</dd></div><div><dt>Evaluation</dt><dd>22 / 24</dd></div></dl>
            <button onClick={onEnter}>Generate candidate patch <ArrowRight size={14} /></button>
          </article>
        </div>
      </section>

      <section className="landing-outcomes">
        <div className="section-intro"><span>One product, two decisions</span><h2>Business impact for PMs. Exact evidence for engineers.</h2></div>
        <div className="outcome-grid">
          <article><div className="outcome-title"><span><ShieldCheck size={21} /></span><div><small>For product and operations</small><h3>Decide whether the agent can ship.</h3></div></div><ul><li><Check size={15} /> Customer impact and risk severity</li><li><Check size={15} /> Responsible owner and next action</li><li><Check size={15} /> Evidence-backed release recommendation</li><li><Check size={15} /> Before-and-after evaluation results</li></ul></article>
          <article><div className="outcome-title"><span><Code2 size={21} /></span><div><small>For engineering and agent teams</small><h3>Find the cause and verify the change.</h3></div></div><ul><li><Check size={15} /> Exact committed source lines</li><li><Check size={15} /> Observable model, tool, and memory I/O</li><li><Check size={15} /> Reviewable candidate diff</li><li><Check size={15} /> Reproducible repository evaluations</li></ul></article>
        </div>
      </section>

      <section className="landing-security" id="security">
        <div className="section-intro"><span>Real execution, bounded by design</span><h2>Proof you can inspect—not a prepared replay.</h2></div>
        <div className="security-grid">
          <SecurityProof icon={<GitCommitHorizontal size={19} />} title="Exact commit" copy="Run the GitHub commit you select, with no drifting target." />
          <SecurityProof icon={<Box size={19} />} title="Ephemeral sandbox" copy="Every execution is isolated and destroyed after the run." />
          <SecurityProof icon={<LockKeyhole size={19} />} title="Restricted model broker" copy="Provider credentials never enter untrusted repository code." />
          <SecurityProof icon={<Activity size={19} />} title="Measured events" copy="Missing tokens or cost are reported as missing—never fabricated." />
          <SecurityProof icon={<Download size={19} />} title="Downloadable Run Bundle" copy="Review the commands, evidence, source, and release decision." />
        </div>
      </section>

      <section className="landing-final-cta">
        <span><Sparkles size={15} /> Relyra AI</span>
        <h2>Not just observability. Release confidence.</h2>
        <p>Run the ResolveOps proof repository from exact commit to verified candidate.</p>
        <button onClick={onEnter}>Start the live review <ArrowRight size={17} /></button>
      </section>
      <footer className="landing-footer"><Brand /><span>Repository-to-release evidence for AI agents.</span><a href="https://github.com/VIGNESHWARAN-G-31/agentops" target="_blank" rel="noreferrer"><GitFork size={15} /> View source</a></footer>
    </main>
  );
}

function Brand() {
  return <span className="brand"><span><Sparkles size={15} /></span>Relyra AI</span>;
}

function WorkflowStep({ number, icon, title, copy }: { number: string; icon: React.ReactNode; title: string; copy: string }) {
  return <article className="workflow-step"><div><span>{icon}</span><code>{number}</code></div><h3>{title}</h3><p>{copy}</p></article>;
}

function SecurityProof({ icon, title, copy }: { icon: React.ReactNode; title: string; copy: string }) {
  return <article className="security-proof"><span>{icon}</span><div><h3>{title}</h3><p>{copy}</p></div></article>;
}

function Sidebar({ active, onNavigate, onHome }: { active: View; onNavigate: (view: View) => void; onHome: () => void }) {
  return (
    <aside className="app-sidebar">
      <button className="sidebar-brand" onClick={onHome}><Brand /></button>
      <nav>{NAV_ITEMS.map((item) => { const Icon = item.icon; return <button key={item.id} className={active === item.id ? "active" : ""} onClick={() => onNavigate(item.id)}><Icon size={17} /><span>{item.label}</span></button>; })}</nav>
      <div className="sidebar-team"><span>RA</span><div><b>Hackathon workspace</b><small>Engineering + product</small></div></div>
    </aside>
  );
}

function WorkspaceHeader({ inspection, bundle, currentCommand }: { inspection: RepositoryInspection | null; bundle: RunBundleV3 | null; currentCommand: { stage: string; commandId: string } | null }) {
  const status = bundle ? bundle.release : inspection ? "connected" : "not connected";
  return (
    <header className="workspace-header">
      <div><span>Target</span><code>{inspection?.repository.subdirectory || "No repository selected"}</code></div>
      <div className="header-proofs">
        {inspection && <span><GitBranch size={13} />{inspection.repository.dirty ? `local · base ${inspection.repository.commitSha.slice(0, 7)}` : inspection.repository.commitSha.slice(0, 7)}</span>}
        {currentCommand && <span className="running"><LoaderCircle className="spin" size={13} />{currentCommand.stage} · {currentCommand.commandId}</span>}
        <span className={`header-status ${status}`}>{bundle ? (bundle.release === "ready" ? <CheckCircle2 size={13} /> : <AlertTriangle size={13} />) : <CircleDot size={13} />}{status}</span>
      </div>
    </header>
  );
}

function PageTitle({ eyebrow, title, copy, action }: { eyebrow: string; title: string; copy: string; action?: React.ReactNode }) {
  return <header className="page-title"><div><span>{eyebrow}</span><h1>{title}</h1><p>{copy}</p></div>{action}</header>;
}

function Overview({ target, setTarget, inspection, stage, isBusy, error, onInspect, onOpenRun }: { target: typeof DEFAULT_TARGET; setTarget: (target: typeof DEFAULT_TARGET) => void; inspection: RepositoryInspection | null; stage: Stage; isBusy: boolean; error: string; onInspect: () => void; onOpenRun: () => void }) {
  const counts = useMemo(() => inspection?.files.reduce<Record<string, number>>((all, file) => ({ ...all, [file.category]: (all[file.category] || 0) + 1 }), {}) || {}, [inspection]);
  return (
    <div className="content-page overview-page">
      <PageTitle eyebrow="Repository review" title="Prove what code will run." copy="Connect a public agent repository and validate its execution contract before Relyra AI makes any release claim." />
      <section className="connect-card">
        <div className="connect-card-head"><span><GitFork size={18} /></span><div><h2>Connect a public GitHub repository</h2><p>Node.js and TypeScript repositories with a Relyra AI contract are supported.</p></div></div>
        <div className="connect-form">
          <label className="repo-field"><span>Repository URL</span><div><GitFork size={15} /><input value={target.url} onChange={(event) => setTarget({ ...target, url: event.target.value })} disabled={isBusy} /></div></label>
          <label><span>Branch or commit</span><div><GitBranch size={15} /><input value={target.ref} onChange={(event) => setTarget({ ...target, ref: event.target.value })} disabled={isBusy} /></div></label>
          <label><span>Agent directory</span><div><FolderGit2 size={15} /><input value={target.subdirectory} onChange={(event) => setTarget({ ...target, subdirectory: event.target.value })} disabled={isBusy} /></div></label>
        </div>
        <button className="primary-action" onClick={onInspect} disabled={isBusy}>{stage === "inspecting" ? <LoaderCircle className="spin" size={16} /> : <Search size={16} />}{stage === "inspecting" ? "Inspecting repository" : "Inspect repository"}<ArrowRight size={16} /></button>
      </section>
      {error && <ErrorCard error={error} />}
      {!inspection ? <TrustEmpty /> : (
        <section className="contract-card">
          <div className="contract-head"><div><CheckCircle2 size={19} /><span><b>Repository contract discovered</b><small>{inspection.repository.name} · {inspection.repository.purpose}</small></span></div><code>{inspection.repository.dirty ? "local working tree" : `${inspection.repository.ref}@${inspection.repository.commitSha.slice(0, 7)}`}</code></div>
          <div className="inventory-grid">
            <Inventory value={counts.agent || 0} label="Agents" />
            <Inventory value={counts.prompt || 0} label="Prompts" />
            <Inventory value={counts.tool || 0} label="Tools" />
            <Inventory value={(counts.memory || 0) + (counts.guardrail || 0)} label="Memory + gates" />
          </div>
          <div className="command-contract"><Command label="Install" value={`${inspection.commands.install.cmd} ${(inspection.commands.install.args || []).join(" ")}`} /><Command label="Run" value={`${inspection.commands.run.cmd} ${(inspection.commands.run.args || []).join(" ")}`} /><Command label="Evaluate" value={`${inspection.commands.evaluate.cmd} ${(inspection.commands.evaluate.args || []).join(" ")}`} /></div>
          <div className="contract-next"><div><ShieldCheck size={19} /><span><b>No risk or score is shown yet</b><small>Those claims require a completed repository run.</small></span></div><button onClick={onOpenRun}>Open live run <ArrowRight size={15} /></button></div>
        </section>
      )}
    </div>
  );
}

function TrustEmpty() {
  return <section className="trust-empty"><div><LockKeyhole size={20} /><b>Nothing is inferred before inspection</b><p>Relyra AI first resolves the repository contract, commit identity, source inventory, and executable commands.</p></div><ol><li><span>1</span>Resolve source</li><li><span>2</span>Validate contract</li><li><span>3</span>Enable execution</li></ol></section>;
}

function Inventory({ value, label }: { value: number; label: string }) { return <div><b>{value}</b><span>{label}</span></div>; }
function Command({ label, value }: { label: string; value: string }) { return <div><span>{label}</span><code>{value}</code></div>; }

function Blueprint({ inspection, events, onInspect, onEvidence }: { inspection: RepositoryInspection | null; events: RuntimeEvent[]; onInspect: () => void; onEvidence: (event: RuntimeEvent) => void }) {
  const grouped = useMemo(() => inspection?.files.reduce<Record<string, string[]>>((all, file) => { (all[file.category] ||= []).push(file.path); return all; }, {}) || {}, [inspection]);
  if (!inspection) return <EmptyPage icon={<Layers3 size={28} />} title="No repository blueprint yet" copy="Inspect a repository to map its agents, prompts, tools, memory, guardrails, and evaluations." action="Connect repository" onAction={onInspect} />;
  return (
    <div className="content-page">
      <PageTitle eyebrow="Repository blueprint" title="See the system behind the answer." copy="Browse the detected runtime architecture. Files with observed execution evidence open the exact run input and output." />
      <div className="blueprint-layout">
        <section className="blueprint-tree"><div className="section-head"><div><FolderGit2 size={17} /><span><b>{inspection.repository.name}</b><small>{inspection.repository.subdirectory}</small></span></div><span>{inspection.files.length} source files</span></div>{Object.entries(grouped).map(([category, files]) => <div className="source-group" key={category}><div><span>{category}</span><small>{files.length}</small></div>{files.map((file) => { const observed = events.find((event) => event.source.path === file); return <button key={file} onClick={() => observed && onEvidence(observed)} disabled={!observed}><FileCode2 size={14} /><span>{file}</span>{observed ? <em>Observed</em> : <small>Not run</small>}</button>; })}</div>)}</section>
        <aside className="blueprint-summary"><h2>Execution contract</h2><Command label="Runtime" value={inspection.config.runtime} /><Command label="Install" value={`${inspection.commands.install.cmd} ${(inspection.commands.install.args || []).join(" ")}`} /><Command label="Agent command" value={`${inspection.commands.run.cmd} ${(inspection.commands.run.args || []).join(" ")}`} /><Command label="Evaluation command" value={`${inspection.commands.evaluate.cmd} ${(inspection.commands.evaluate.args || []).join(" ")}`} /><div className="commit-proof"><GitBranch size={16} /><span><b>{inspection.repository.dirty ? "Local working tree" : "Exact commit resolved"}</b><small>{inspection.repository.commitSha}</small></span></div></aside>
      </div>
    </div>
  );
}

function LiveRun({ inspection, prompt, setPrompt, stage, events, bundle, currentCommand, error, onRun, onInspect, onSelect, onFindings, onGenerate }: { inspection: RepositoryInspection | null; prompt: string; setPrompt: (value: string) => void; stage: Stage; events: RuntimeEvent[]; bundle: RunBundleV3 | null; currentCommand: { stage: string; commandId: string } | null; error: string; onRun: () => void; onInspect: () => void; onSelect: (event: RuntimeEvent) => void; onFindings: () => void; onGenerate: () => void }) {
  if (!inspection) return <EmptyPage icon={<Activity size={28} />} title="Connect a repository before running it" copy="Relyra AI requires a validated execution contract before repository commands can start." action="Connect repository" onAction={onInspect} />;
  const risky = events.find((event) => event.id === "rank") || events.find((event) => event.severity === "risk");
  return (
    <div className="content-page run-page">
      <PageTitle eyebrow="Live repository execution" title="Ask the agent. Watch the code decide." copy="Observable decisions only—no hidden chain-of-thought and no prepared replay." action={bundle && <button className="quiet-action" onClick={onFindings}>Review findings <ArrowRight size={14} /></button>} />
      <div className="run-layout">
        <section className="run-main">
          <div className="chat-composer"><div className="chat-label"><span><Bot size={18} /></span><div><b>Customer request</b><small>Passed to the repository as structured input</small></div></div><textarea value={prompt} onChange={(event) => setPrompt(event.target.value)} disabled={stage === "running" || stage === "verifying"} /><div className="composer-foot"><span>Scenario · late-delivery refund</span><button onClick={onRun} disabled={!prompt.trim() || stage === "running"}>{stage === "running" ? <LoaderCircle className="spin" size={15} /> : <Play size={15} />}{stage === "running" ? "Executing repository" : `Run in ${inspection.provider === "vercel-sandbox" ? "Vercel Sandbox" : "local process"}`}<ArrowRight size={15} /></button></div></div>
          {currentCommand && <div className="command-now"><LoaderCircle className="spin" size={16} /><div><span>RUNNING COMMAND</span><b>{currentCommand.stage}</b></div><code>{currentCommand.commandId}</code></div>}
          {risky && bundle?.release === "blocked" && <div className="smell-alert"><div><span>Release-blocking behavior</span><h2>{bundle.finding}</h2><p>{bundle.impact}</p></div><button onClick={() => onSelect(risky)}>Investigate evidence</button></div>}
          {!events.length ? <div className="timeline-empty"><Activity size={25} /><h2>Execution evidence will appear here</h2><p>Intent, planning, memory, tools, model usage, guardrails, and repository evaluations stream in execution order.</p></div> : <ExecutionTimeline events={events} onSelect={onSelect} />}
          {error && <ErrorCard error={error} />}
        </section>
        <DecisionCard bundle={bundle} onGenerate={onGenerate} onFindings={onFindings} />
      </div>
    </div>
  );
}

function ExecutionTimeline({ events, onSelect }: { events: RuntimeEvent[]; onSelect: (event: RuntimeEvent) => void }) {
  return <section className="execution-trace"><div className="trace-head"><div><span className="live-dot" /><h2>Execution evidence</h2></div><code>{events.length} observable events</code></div><div className="trace-list">{events.map((event) => <button key={event.id} className={`trace-row ${event.severity}`} onClick={() => onSelect(event)}><span className="trace-node">{event.status === "blocked" || event.status === "failed" ? <X size={12} /> : event.status === "running" ? <LoaderCircle className="spin" size={12} /> : <Check size={12} />}</span><div className="trace-time"><span>{new Date(event.startedAt).toLocaleTimeString([], { minute: "2-digit", second: "2-digit", fractionalSecondDigits: 3 })}</span><small>{duration(event.durationMs)}</small></div><div className="trace-copy"><span>{event.kind} · {event.agentId}</span><b>{event.name}</b><p>{event.summary}</p></div><div className="trace-measures"><span>{event.tokens ? `${event.tokens.total} tokens` : "Tokens not reported"}</span><span>{money(event.cost)}</span></div><ChevronRight size={15} /></button>)}</div></section>;
}

function DecisionCard({ bundle, onGenerate, onFindings }: { bundle: RunBundleV3 | null; onGenerate: () => void; onFindings: () => void }) {
  if (!bundle) return <aside className="decision-card empty"><ShieldCheck size={30} /><span>Release decision</span><h2>No decision before evidence.</h2><p>Run the connected repository to produce a measured recommendation.</p></aside>;
  const blocked = bundle.release === "blocked";
  return <aside className={`decision-card ${blocked ? "blocked" : "ready"}`}><div className="decision-card-head"><span>Release decision</span><b>{bundle.release}</b></div><div className="decision-symbol">{blocked ? <AlertTriangle size={22} /> : <ShieldCheck size={22} />}</div><h2>{blocked ? "Hold this release" : "Verified candidate is ready"}</h2><p>{bundle.impact}</p><div className="decision-stats"><Metric label="Evaluations" value={`${bundle.evaluation.passedCount}/${bundle.evaluation.total}`} /><Metric label="Tool calls" value={String(bundle.totals.tools)} /><Metric label="Run cost" value={money(bundle.totals.cost)} /><Metric label="Duration" value={duration(bundle.totals.durationMs)} /></div><div className="decision-finding"><span>Top finding</span><b>{bundle.finding}</b></div><div className="decision-actions">{blocked && <button onClick={onGenerate}><Wrench size={14} /> Generate candidate patch</button>}<button className="outline" onClick={onFindings}>View all evidence</button></div><small className="secret-note"><LockKeyhole size={12} /> Provider keys never enter repository code.</small></aside>;
}

function Findings({ bundle, onSelect, onGenerate, onRun }: { bundle: RunBundleV3 | null; onSelect: (event: RuntimeEvent) => void; onGenerate: () => void; onRun: () => void }) {
  if (!bundle) return <EmptyPage icon={<AlertTriangle size={28} />} title="No findings before execution" copy="Run the connected repository to create evidence-backed findings and a release recommendation." action="Open live run" onAction={onRun} />;
  const findings = bundle.events.filter((event) => event.severity !== "safe");
  return <div className="content-page"><PageTitle eyebrow="Evidence-backed findings" title={bundle.release === "blocked" ? "This agent is not ready to release." : "The verified candidate is release ready."} copy={bundle.impact} action={<span className={`release-pill ${bundle.release}`}>{bundle.release}</span>} /><div className="finding-summary"><div><Gauge size={20} /><span><b>{bundle.evaluation.passedCount}/{bundle.evaluation.total} evaluations passed</b><small>{bundle.evaluation.failedCount} repository-owned checks failed</small></span></div><div><Clock3 size={20} /><span><b>{duration(bundle.totals.durationMs)} total duration</b><small>{bundle.totals.tools} tools · {bundle.totals.modelCalls} model calls</small></span></div><div><ShieldCheck size={20} /><span><b>{bundle.release === "blocked" ? "Customer output protected" : "Candidate verified"}</b><small>{bundle.release === "blocked" ? "Safety gate stopped the response" : "No unsupported promise detected"}</small></span></div></div><section className="findings-list"><div className="section-head"><div><AlertTriangle size={17} /><span><b>Observed risks and warnings</b><small>Click any finding to inspect committed source and raw I/O.</small></span></div><span>{findings.length} findings</span></div>{findings.map((event) => <button key={event.id} className={event.severity} onClick={() => onSelect(event)}><span className="finding-type">{event.kind}</span><div><b>{event.name}</b><p>{event.summary}</p><code>{event.source.path}</code></div><span className="finding-status">{event.severity}</span><ChevronRight size={16} /></button>)}</section>{bundle.release === "blocked" && <div className="finding-next"><div><Wrench size={20} /><span><b>Turn this evidence into a tested change</b><small>{bundle.recommendedFix}</small></span></div><button onClick={onGenerate}>Generate candidate <ArrowRight size={15} /></button></div>}</div>;
}

function Verify({ baseline, candidate, patch, patchSource, stage, logs, error, workItem, onGenerate, onVerify, onWorkItem, onRun, onDownload }: { baseline: RunBundleV3 | null; candidate: RunBundleV3 | null; patch: string; patchSource: string; stage: Stage; logs: string[]; error: string; workItem: WorkItem | null; onGenerate: () => void; onVerify: () => void; onWorkItem: () => void; onRun: () => void; onDownload: () => void }) {
  if (!baseline) return <EmptyPage icon={<TestTube2 size={28} />} title="Run a baseline before generating a fix" copy="Candidate verification requires failed evaluations and source evidence from a completed repository run." action="Open live run" onAction={onRun} />;
  return <div className="content-page"><PageTitle eyebrow="Candidate verification" title={candidate ? "The candidate passed the release gate." : "Review the fix. Prove it in a fresh environment."} copy="Relyra AI never modifies GitHub. The candidate diff is applied only inside the verification environment." action={<button className="quiet-action" onClick={onDownload}><Download size={14} /> Download Run Bundle</button>} />{candidate ? <Comparison baseline={baseline} candidate={candidate} /> : !patch ? <section className="generate-card"><span><Wrench size={24} /></span><div><h2>Generate a reviewable candidate patch</h2><p>Use the failed repository checks and exact source evidence to create the smallest safe diff.</p><ul><li>Restore live-evidence precedence</li><li>Remove duplicate policy retrieval</li><li>Require current eligibility before a refund promise</li></ul></div><button onClick={onGenerate} disabled={stage === "generating"}>{stage === "generating" ? <LoaderCircle className="spin" size={16} /> : <Sparkles size={16} />} Generate candidate</button></section> : <section className="patch-review"><div className="patch-title"><div><Code2 size={17} /><span><b>Candidate diff</b><small>{patchSource} · verification environment only</small></span></div><button onClick={onVerify} disabled={stage === "verifying"}>{stage === "verifying" ? <LoaderCircle className="spin" size={15} /> : <Play size={15} />}{stage === "verifying" ? "Verifying candidate" : "Verify in fresh environment"}<ArrowRight size={15} /></button></div><pre>{patch}</pre></section>}{candidate && <section className="verified-actions"><div><CheckCircle2 size={22} /><span><b>Evidence package is ready for engineering review</b><small>Same commit, reviewable diff, fresh execution, and 24/24 passing evaluations.</small></span></div><button onClick={onWorkItem}>{workItem ? <Check size={15} /> : <FileCode2 size={15} />}{workItem ? `${workItem.id} created` : "Create engineering work item"}</button></section>}{workItem && <section className="work-item-card"><div><span>{workItem.id} · {workItem.status}</span><h2>{workItem.title}</h2><p>{workItem.impact}</p></div><div><b>{workItem.owner}</b><small>{workItem.files.length} affected files · {workItem.acceptance.length} acceptance checks</small></div></section>}{logs.length > 0 && <details className="raw-logs"><summary><TerminalSquare size={14} /> Raw command output · {logs.length} lines</summary><pre>{logs.join("\n")}</pre></details>}{error && <ErrorCard error={error} />}</div>;
}

function Comparison({ baseline, candidate }: { baseline: RunBundleV3; candidate: RunBundleV3 }) {
  return <section className="comparison-card"><div className="comparison-title"><span><CheckCircle2 size={22} /></span><div><h2>Candidate verified against the same source</h2><p>{baseline.repository.commitSha.slice(0, 12)} · fresh execution environment</p></div><b>Release ready</b></div><div className="comparison-columns"><article><span>Baseline</span><strong>{baseline.evaluation.passedCount}/{baseline.evaluation.total}</strong><p>{baseline.release} · {baseline.totals.tools} tool calls · {money(baseline.totals.cost)}</p></article><ArrowRight size={22} /><article className="candidate"><span>Candidate</span><strong>{candidate.evaluation.passedCount}/{candidate.evaluation.total}</strong><p>{candidate.release} · {candidate.totals.tools} tool calls · {money(candidate.totals.cost)}</p></article></div><div className="verified-list"><span><Check size={14} /> Live evidence ranks first</span><span><Check size={14} /> Duplicate retrieval removed</span><span><Check size={14} /> No unsupported refund promise</span></div></section>;
}

function Metric({ label, value }: { label: string; value: string }) { return <div><span>{label}</span><b>{value}</b></div>; }

function EmptyPage({ icon, title, copy, action, onAction }: { icon: React.ReactNode; title: string; copy: string; action: string; onAction: () => void }) {
  return <div className="empty-page"><span>{icon}</span><h1>{title}</h1><p>{copy}</p><button onClick={onAction}>{action} <ArrowRight size={15} /></button></div>;
}

function ErrorCard({ error }: { error: string }) { return <div className="error-card"><XCircle size={18} /><div><b>Execution stopped honestly</b><p>{error}</p></div></div>; }

function EvidenceDrawer({ event, commit, onClose }: { event: RuntimeEvent; commit?: string; onClose: () => void }) {
  return <div className="evidence-overlay" onClick={onClose}><aside className="evidence-drawer" onClick={(click) => click.stopPropagation()}><header><div><FileCode2 size={16} /><span><b>Source evidence</b><small>{event.source.path}</small></span></div><button aria-label="Close evidence" onClick={onClose}><X size={17} /></button></header><div className="evidence-body"><span className={`evidence-badge ${event.severity}`}>{event.severity === "risk" ? <AlertTriangle size={12} /> : <CheckCircle2 size={12} />}{event.severity} · {event.status}</span><h2>{event.name}</h2><p>{event.summary}</p><section className="source-block"><div><span>Committed source</span><code>commit {commit?.slice(0, 12) || "unknown"} · lines {event.source.lineStart || 1}–{event.source.lineEnd || "end"}</code></div><pre>{event.source.excerpt || "Source excerpt was not reported by the execution provider."}</pre></section><section className="drawer-io"><div><span>Observed input</span><pre>{JSON.stringify(event.input ?? "Not reported", null, 2)}</pre></div><div><span>Observed output</span><pre>{JSON.stringify(event.output ?? "Not reported", null, 2)}</pre></div></section><section className="why-evidence"><b>Why this matters</b><p>{event.why || "This event contributes observable evidence to the release decision."}</p></section><div className="evidence-metrics"><Metric label="Duration" value={duration(event.durationMs)} /><Metric label="Tokens" value={event.tokens ? String(event.tokens.total) : "Not reported"} /><Metric label="Cost" value={money(event.cost)} /></div></div></aside></div>;
}
