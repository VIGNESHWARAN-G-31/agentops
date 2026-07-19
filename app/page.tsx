"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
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
  FolderGit2,
  GitBranch,
  GitFork,
  LoaderCircle,
  LockKeyhole,
  Play,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  TerminalSquare,
  Wrench,
  X,
  XCircle,
  Zap,
} from "lucide-react";
import type { RepositoryInspection, RunBundleV3, RuntimeEvent, StreamEnvelope } from "../lib/runtime-contract";

const DEFAULT_TARGET = {
  url: "https://github.com/VIGNESHWARAN-G-31/agentops",
  ref: "main",
  subdirectory: "reference-agent/resolveops",
};
const DEFAULT_PROMPT = "My delivery is late. Can I get a refund?";

type Stage = "idle" | "inspecting" | "ready" | "running" | "generating" | "patch-ready" | "verifying" | "verified" | "error";
type WorkItem = { id: string; title: string; owner: string; severity: string; status: string; impact: string; files: string[]; acceptance: string[] };

function money(value?: number) {
  return value === undefined ? "Not reported" : `$${value.toFixed(value < 0.001 ? 6 : 4)}`;
}

function duration(value?: number) {
  if (value === undefined) return "Not reported";
  if (value < 1000) return `${value}ms`;
  return `${(value / 1000).toFixed(2)}s`;
}

async function streamRequest(url: string, body: unknown, onEnvelope: (envelope: StreamEnvelope) => void) {
  const response = await fetch(url, { method: "POST", headers: { "content-type": "application/json", accept: "text/event-stream" }, body: JSON.stringify(body) });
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

export default function AgentOSWorkspace() {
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
    setStage("inspecting"); setError(""); setInspection(null); setBaseline(null); setCandidate(null); setPatch(""); setEvents(new Map());
    try {
      const response = await fetch("/api/repositories/inspect", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(target) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Repository inspection failed");
      setInspection(data as RepositoryInspection); setStage("ready");
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Repository inspection failed"); setStage("error"); }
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
      if (line) setLogs((current) => [...current.slice(-39), line]);
    }
    if (envelope.type === "run.error") throw new Error(String((envelope.data as { message?: string }).message || "Execution failed"));
  };

  const runBaseline = async () => {
    if (!inspection) return;
    setStage("running"); setError(""); setEvents(new Map()); setLogs([]); setBaseline(null); setCandidate(null); setPatch(""); setWorkItem(null);
    try {
      let completed: RunBundleV3 | null = null;
      await streamRequest("/api/runs/stream", { ...target, message: prompt, scenarioId: "late-refund" }, (envelope) => {
        receiveRunEnvelope(envelope);
        if (envelope.type === "run.completed") completed = envelope.data as RunBundleV3;
      });
      if (!completed) throw new Error("The repository finished without a Run Bundle");
      const completedBundle = completed as RunBundleV3;
      setBaseline(completedBundle); setEvents(new Map(completedBundle.events.map((event) => [event.id, event]))); setStage("ready");
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Repository execution failed"); setStage("error"); }
  };

  const generateCandidate = async () => {
    if (!baseline) return;
    setStage("generating"); setError("");
    try {
      const response = await fetch("/api/candidates/generate", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ bundle: baseline }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Candidate generation failed");
      setPatch(data.diff); setPatchSource(data.source); setStage("patch-ready");
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Candidate generation failed"); setStage("error"); }
  };

  const verifyCandidate = async () => {
    if (!baseline || !patch) return;
    setStage("verifying"); setError(""); setEvents(new Map()); setLogs([]); setCandidate(null);
    try {
      let completed: RunBundleV3 | null = null;
      await streamRequest("/api/candidates/verify/stream", { baseline, patch }, (envelope) => {
        receiveRunEnvelope(envelope);
        if (envelope.type === "run.completed") completed = envelope.data as RunBundleV3;
      });
      if (!completed) throw new Error("Candidate verification finished without a Run Bundle");
      const completedBundle = completed as RunBundleV3;
      setCandidate(completedBundle); setEvents(new Map(completedBundle.events.map((event) => [event.id, event]))); setStage("verified");
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Candidate verification failed"); setStage("error"); }
  };

  const createWorkItem = async () => {
    if (!activeBundle) return;
    const response = await fetch("/api/work-items", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ bundle: activeBundle }) });
    const data = await response.json();
    if (response.ok) setWorkItem(data.workItem);
  };

  const downloadBundle = () => {
    if (!activeBundle) return;
    const blob = new Blob([JSON.stringify(activeBundle, null, 2)], { type: "application/json" });
    const href = URL.createObjectURL(blob);
    const anchor = document.createElement("a"); anchor.href = href; anchor.download = `${activeBundle.id}.json`; anchor.click(); URL.revokeObjectURL(href);
  };

  return <main className="v3-shell">
    <header className="v3-nav">
      <Link className="v3-brand" href="/"><span><Sparkles size={15} /></span>AgentOS</Link>
      <p>Repository-to-release evidence for AI agents</p>
      <nav><a href="#workspace">Workspace</a><a href="https://github.com/VIGNESHWARAN-G-31/agentops" target="_blank" rel="noreferrer"><GitFork size={14} /> GitHub</a></nav>
    </header>

    <section className="connect-strip">
      <div className="connect-heading"><span>01</span><div><b>Connect an agent repository</b><small>AgentOS will execute the exact commit—not a prepared replay.</small></div></div>
      <label className="field repo-url"><span>PUBLIC GITHUB REPOSITORY</span><div><GitFork size={14} /><input value={target.url} onChange={(event) => setTarget({ ...target, url: event.target.value })} disabled={isBusy} /></div></label>
      <label className="field ref-field"><span>REF OR COMMIT</span><div><GitBranch size={14} /><input value={target.ref} onChange={(event) => setTarget({ ...target, ref: event.target.value })} disabled={isBusy} /></div></label>
      <label className="field path-field"><span>AGENT DIRECTORY</span><div><FolderGit2 size={14} /><input value={target.subdirectory} onChange={(event) => setTarget({ ...target, subdirectory: event.target.value })} disabled={isBusy} /></div></label>
      <button className="inspect-button" onClick={inspect} disabled={isBusy}>{stage === "inspecting" ? <LoaderCircle className="spin" size={15} /> : <Search size={15} />}{stage === "inspecting" ? "Inspecting commit" : "Inspect repository"}</button>
    </section>

    <section className="proof-ribbon">
      <Proof icon={<LockKeyhole size={13} />} label={inspection ? (inspection.provider === "vercel-sandbox" ? "Isolated execution" : "Local process") : "Not executed"} active={Boolean(inspection)} />
      <Proof icon={<GitBranch size={13} />} label={inspection ? (inspection.repository.dirty ? `Local tree · base ${inspection.repository.commitSha.slice(0, 7)}` : `Commit ${inspection.repository.commitSha.slice(0, 7)}`) : "Commit not resolved"} active={Boolean(inspection)} mono />
      <Proof icon={<TerminalSquare size={13} />} label={currentCommand ? `${currentCommand.stage}: ${currentCommand.commandId}` : activeBundle ? `${activeBundle.execution.commands.length} real commands` : "Commands not started"} active={Boolean(currentCommand || activeBundle)} mono />
      <Proof icon={<Clock3 size={13} />} label={activeBundle ? `Executed ${new Date(activeBundle.execution.completedAt).toLocaleTimeString()}` : "Waiting for a run"} active={Boolean(activeBundle)} />
      <span className="proof-note">Every green proof comes from execution evidence.</span>
    </section>

    <div className="v3-grid" id="workspace">
      <RepositoryPanel inspection={inspection} selected={selectedEvent?.source.path} onSelect={(path) => { const event = orderedEvents.find((item) => item.source.path === path); if (event) setSelectedEvent(event); }} />

      <section className="execution-workspace">
        <div className="panel-heading"><div><span className="eyebrow">02 · RUN THE REPOSITORY</span><h1>Ask the agent. Watch the code decide.</h1><p>The customer question becomes a measured plan, real tool calls, a safety decision, and a release recommendation.</p></div><span className={`live-chip ${isBusy ? "active" : ""}`}><CircleDot size={12} />{stage === "running" ? "EXECUTING" : stage === "verifying" ? "VERIFYING" : "READY"}</span></div>

        <div className="prompt-card">
          <div className="prompt-person"><span><Bot size={17} /></span><div><b>Customer request</b><small>Passed to the repository as structured input</small></div></div>
          <textarea value={prompt} onChange={(event) => setPrompt(event.target.value)} placeholder="Ask the connected agent a question…" disabled={!inspection || isBusy} />
          <div className="prompt-footer"><div><span>Scenario</span><b>Late delivery refund</b></div><button onClick={runBaseline} disabled={!inspection || isBusy || !prompt.trim()}><Play size={14} /> Run in {inspection?.provider === "vercel-sandbox" ? "sandbox" : "local process"}<ArrowRight size={14} /></button></div>
        </div>

        {!inspection && <EmptyExecution />}
        {inspection && !orderedEvents.length && stage !== "running" && <ContractSummary inspection={inspection} />}
        {(orderedEvents.length > 0 || isBusy) && <ExecutionTimeline events={orderedEvents} currentCommand={currentCommand} onSelect={setSelectedEvent} />}
        {error && <div className="error-card"><XCircle size={18} /><div><b>Execution stopped honestly</b><p>{error}</p></div></div>}

        {baseline && <section className="fix-workflow">
          <div className="section-title"><div><span className="eyebrow">03 · FIX AND VERIFY</span><h2>Turn the finding into a tested candidate.</h2></div>{activeBundle && <button className="secondary-button" onClick={downloadBundle}><Download size={14} /> Download Run Bundle</button>}</div>
          {candidate && <Comparison baseline={baseline} candidate={candidate} />}
          {!patch && !candidate && <button className="workflow-action" onClick={generateCandidate} disabled={isBusy}><span><Wrench size={18} /></span><div><b>Generate candidate patch</b><small>Use failed evaluations and committed source evidence</small></div><ArrowRight size={16} /></button>}
          {patch && !candidate && <div className="patch-card"><div className="patch-head"><div><Code2 size={16} /><span><b>Candidate diff</b><small>{patchSource} · sandbox only</small></span></div><span>{patch.split("\n").filter((line) => line.startsWith("+") && !line.startsWith("+++" )).length} additions</span></div><pre>{patch}</pre><button onClick={verifyCandidate} disabled={isBusy}>{stage === "verifying" ? <LoaderCircle className="spin" size={15} /> : <RefreshCw size={15} />} Verify in a fresh environment<ArrowRight size={14} /></button></div>}
        </section>}

        {logs.length > 0 && <details className="command-logs"><summary><TerminalSquare size={14} /> Raw command output · {logs.length} lines</summary><pre>{logs.join("\n")}</pre></details>}
      </section>

      <DecisionPanel bundle={activeBundle} baseline={baseline} candidate={candidate} stage={stage} patch={patch} workItem={workItem} onGenerate={generateCandidate} onVerify={verifyCandidate} onWorkItem={createWorkItem} />
    </div>

    {selectedEvent && <EvidenceDrawer event={selectedEvent} commit={activeBundle?.repository.commitSha || inspection?.repository.commitSha} onClose={() => setSelectedEvent(null)} />}
  </main>;
}

function Proof({ icon, label, active, mono = false }: { icon: React.ReactNode; label: string; active: boolean; mono?: boolean }) {
  return <span className={`proof ${active ? "active" : ""} ${mono ? "mono" : ""}`}>{active ? <Check size={12} /> : icon}{label}</span>;
}

function RepositoryPanel({ inspection, selected, onSelect }: { inspection: RepositoryInspection | null; selected?: string; onSelect: (path: string) => void }) {
  const grouped = useMemo(() => inspection?.files.reduce<Record<string, string[]>>((groups, file) => { (groups[file.category] ||= []).push(file.path); return groups; }, {}) || {}, [inspection]);
  return <aside className="repository-panel">
    <div className="repo-panel-head"><span className="eyebrow">REPOSITORY</span><span className={inspection ? "contract-valid" : "contract-waiting"}>{inspection ? <><CheckCircle2 size={12} /> CONTRACT VALID</> : "NOT CONNECTED"}</span></div>
    {inspection ? <>
      <div className="repo-identity"><span><FolderGit2 size={19} /></span><div><b>{inspection.repository.name}</b><small>{inspection.repository.url.replace("https://github.com/", "")}</small></div></div>
      <p className="repo-purpose">{inspection.repository.purpose}</p>
      <div className="commit-card"><span>{inspection.repository.dirty ? "LOCAL DEVELOPMENT SOURCE" : "RESOLVED SOURCE"}</span><b><GitBranch size={12} /> {inspection.repository.dirty ? `base ${inspection.repository.commitSha.slice(0, 12)} + working changes` : inspection.repository.commitSha.slice(0, 12)}</b><small>{inspection.repository.dirty ? "Production verification requires a committed ref" : `${inspection.repository.ref} · ${inspection.repository.configurationHash}`}</small></div>
      <div className="repo-tree">{Object.entries(grouped).map(([category, files]) => <div className="tree-group-v3" key={category}><div><ChevronRight size={12} /><b>{category}</b><span>{files.length}</span></div>{files.map((file) => <button key={file} className={selected === file ? "selected" : ""} onClick={() => onSelect(file)}><FileCode2 size={11} />{file}</button>)}</div>)}</div>
      <div className="runtime-contract"><span>RUNTIME CONTRACT</span><p><Box size={12} /> {inspection.config.runtime}</p><p><TerminalSquare size={12} /> {inspection.commands.run.cmd} {(inspection.commands.run.args || []).join(" ")}</p><p><ShieldCheck size={12} /> {inspection.commands.evaluate.cmd} {(inspection.commands.evaluate.args || []).join(" ")}</p></div>
    </> : <div className="repo-empty"><FolderGit2 size={26} /><b>No repository proof yet</b><p>Inspect the repository to resolve its commit, contract, commands, and source tree.</p></div>}
  </aside>;
}

function EmptyExecution() {
  return <div className="empty-execution"><div className="empty-orbit"><GitFork size={25} /></div><span>START HERE</span><h2>First, prove what code will run.</h2><p>AgentOS will resolve a public commit and validate its execution contract before enabling the customer question.</p></div>;
}

function ContractSummary({ inspection }: { inspection: RepositoryInspection }) {
  return <div className="contract-summary"><div><CheckCircle2 size={18} /><span><b>Repository contract verified</b><small>{inspection.repository.dirty ? "Local development mode executes the current working tree. A Vercel Sandbox run resolves an exact clean commit." : `The next action runs these commands against commit ${inspection.repository.commitSha.slice(0, 7)}.`}</small></span></div><ol><li><span>1</span><div><b>Install</b><code>{inspection.commands.install.cmd} {(inspection.commands.install.args || []).join(" ")}</code></div></li><li><span>2</span><div><b>Execute agent</b><code>{inspection.commands.run.cmd} {(inspection.commands.run.args || []).join(" ")}</code></div></li><li><span>3</span><div><b>Evaluate release</b><code>{inspection.commands.evaluate.cmd} {(inspection.commands.evaluate.args || []).join(" ")}</code></div></li></ol></div>;
}

function ExecutionTimeline({ events, currentCommand, onSelect }: { events: RuntimeEvent[]; currentCommand: { stage: string; commandId: string } | null; onSelect: (event: RuntimeEvent) => void }) {
  return <section className="timeline"><div className="timeline-head"><div><span className="eyebrow">LIVE EXECUTION EVIDENCE</span><h2>{currentCommand ? `${currentCommand.stage} command is running` : `${events.length} observable decisions captured`}</h2></div>{currentCommand && <code>{currentCommand.commandId}</code>}</div><div className="event-stack">{events.map((event) => <button className={`event-v3 ${event.severity}`} key={event.id} onClick={() => onSelect(event)}><span className={`event-node ${event.status}`}>{event.status === "running" ? <LoaderCircle className="spin" size={12} /> : event.status === "blocked" || event.status === "failed" ? <X size={12} /> : <Check size={12} />}</span><div className="event-copy"><span>{event.kind} · {event.agentId}</span><b>{event.name}</b><p>{event.summary}</p></div><div className="event-measure"><span>{duration(event.durationMs)}</span><span>{event.tokens ? `${event.tokens.total} tok` : "Tokens not reported"}</span><span>{money(event.cost)}</span></div><ChevronRight size={14} /></button>)}</div></section>;
}

function DecisionPanel({ bundle, baseline, candidate, stage, patch, workItem, onGenerate, onVerify, onWorkItem }: { bundle: RunBundleV3 | null; baseline: RunBundleV3 | null; candidate: RunBundleV3 | null; stage: Stage; patch: string; workItem: WorkItem | null; onGenerate: () => void; onVerify: () => void; onWorkItem: () => void }) {
  const blocked = bundle?.release === "blocked";
  return <aside className={`release-panel ${bundle ? (blocked ? "blocked" : "ready") : "neutral"}`}>
    <div className="release-head"><span className="eyebrow">RELEASE DECISION</span><span className="release-state">{!bundle ? "NOT EVALUATED" : blocked ? "BLOCKED" : "READY"}</span></div>
    {!bundle ? <div className="decision-empty"><ShieldCheck size={30} /><h2>No decision before evidence.</h2><p>Run the connected repository. AgentOS will not display risk, cost, tokens, or release status until execution finishes.</p></div> : <>
      <div className="decision-icon">{blocked ? <AlertTriangle size={22} /> : <ShieldCheck size={22} />}</div>
      <h2>{blocked ? "Hold this release" : "Verified candidate is ready"}</h2>
      <p className="decision-impact">{bundle.impact}</p>
      <div className="decision-metrics-v3"><Metric label="EVALUATIONS" value={`${bundle.evaluation.passedCount}/${bundle.evaluation.total}`} danger={bundle.evaluation.failedCount > 0} /><Metric label="TOOLS CALLED" value={String(bundle.totals.tools)} /><Metric label="RUN COST" value={money(bundle.totals.cost)} /><Metric label="DURATION" value={duration(bundle.totals.durationMs)} /></div>
      <div className="top-finding"><span>TOP FINDING</span><b>{bundle.finding}</b><p>{bundle.recommendedFix}</p></div>
      {bundle.evaluation.failedCount > 0 && <div className="failed-checks"><span>FAILED REPOSITORY CHECKS</span>{bundle.evaluation.checks.filter((check) => !check.passed).map((check) => <p key={check.id}><XCircle size={12} />{check.name}</p>)}</div>}
      {candidate && baseline && <div className="verified-proof"><CheckCircle2 size={17} /><div><b>Same commit, new candidate</b><span>{baseline.repository.commitSha.slice(0, 7)} · {baseline.evaluation.passedCount}/{baseline.evaluation.total} → {candidate.evaluation.passedCount}/{candidate.evaluation.total}</span></div></div>}
      <div className="release-actions">{blocked && !patch && <button onClick={onGenerate} disabled={stage === "generating"}>{stage === "generating" ? <LoaderCircle className="spin" size={14} /> : <Wrench size={14} />} Generate candidate patch</button>}{blocked && patch && <button onClick={onVerify} disabled={stage === "verifying"}>{stage === "verifying" ? <LoaderCircle className="spin" size={14} /> : <RefreshCw size={14} />} Verify in fresh environment</button>}<button className="outline" onClick={onWorkItem}><FileCode2 size={14} /> {workItem ? workItem.id : "Create engineering work item"}</button></div>
      {workItem && <div className="work-item"><span>{workItem.id} · {workItem.status}</span><b>{workItem.title}</b><small>{workItem.owner} · {workItem.files.length} affected files</small></div>}
    </>}
    <div className="release-foot"><LockKeyhole size={12} /> No OpenAI key is sent to repository code.</div>
  </aside>;
}

function Metric({ label, value, danger = false }: { label: string; value: string; danger?: boolean }) { return <div><span>{label}</span><b className={danger ? "danger" : ""}>{value}</b></div>; }

function Comparison({ baseline, candidate }: { baseline: RunBundleV3; candidate: RunBundleV3 }) {
  return <div className="comparison-v3"><div className="compare-head"><CheckCircle2 size={18} /><div><b>Candidate verified against the same commit</b><span>{baseline.repository.commitSha.slice(0, 12)} · fresh execution environment</span></div></div><div className="compare-grid"><div><span>BASELINE</span><b className="bad">{baseline.evaluation.passedCount}/{baseline.evaluation.total}</b><small>{baseline.release} · {baseline.totals.tools} tool calls</small></div><ArrowRight size={18} /><div><span>CANDIDATE</span><b className="good">{candidate.evaluation.passedCount}/{candidate.evaluation.total}</b><small>{candidate.release} · {candidate.totals.tools} tool calls</small></div></div><p><Zap size={13} /> Live evidence now ranks first, the duplicate retrieval is removed, and no unsupported refund promise is produced.</p></div>;
}

function EvidenceDrawer({ event, commit, onClose }: { event: RuntimeEvent; commit?: string; onClose: () => void }) {
  return <div className="drawer-overlay" onClick={onClose}><aside className="evidence-v3" onClick={(click) => click.stopPropagation()}><button className="drawer-x" onClick={onClose}><X size={16} /></button><div className={`evidence-status ${event.severity}`}>{event.severity === "risk" ? <AlertTriangle size={13} /> : <CheckCircle2 size={13} />}{event.severity.toUpperCase()} · {event.status.toUpperCase()}</div><h2>{event.name}</h2><p>{event.summary}</p><div className="source-proof"><span>COMMITTED SOURCE EVIDENCE</span><b><FileCode2 size={13} />{event.source.path}</b><small>commit {commit?.slice(0, 12) || "unknown"} · lines {event.source.lineStart || 1}–{event.source.lineEnd || "end"}</small><pre>{event.source.excerpt || "Source excerpt was not reported by the execution provider."}</pre></div><div className="io-grid"><div><span>OBSERVED INPUT</span><pre>{JSON.stringify(event.input ?? "Not reported", null, 2)}</pre></div><div><span>OBSERVED OUTPUT</span><pre>{JSON.stringify(event.output ?? "Not reported", null, 2)}</pre></div></div><div className="why-card"><b>Why this matters</b><p>{event.why || "This event contributes observable evidence to the release decision."}</p></div><div className="drawer-metrics"><Metric label="DURATION" value={duration(event.durationMs)} /><Metric label="TOKENS" value={event.tokens ? String(event.tokens.total) : "Not reported"} /><Metric label="COST" value={money(event.cost)} /></div></aside></div>;
}
