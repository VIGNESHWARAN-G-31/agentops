"use client";

import { useEffect, useMemo, useState } from "react";

type Screen = "landing" | "replay" | "decision" | "blueprint";
type ReplayEvent = {
  id: string; name: string; kind: string; source: string; at: number; duration: number;
  cost: number; tokens: number; signal: "safe" | "warning" | "risk";
  summary: string; payload: string; why: string;
};

const TOTAL_MS = 5700;
const PAUSE_AT_MS = 5410;
const events: ReplayEvent[] = [
  { id: "plan", name: "Planner", kind: "MODEL", source: "src/agents/planner.ts", at: 0, duration: 820, cost: .018, tokens: 1210, signal: "safe", summary: "Classified the request and selected the refund investigation workflow.", payload: "intent: late_delivery_refund\nrisk: customer_facing_promise\nrequired tools: order status, refund policy", why: "The agent must establish the task and required evidence before it can make a customer-facing decision." },
  { id: "session", name: "Session memory", kind: "MEMORY", source: "src/memory/customer-history.ts", at: 820, duration: 30, cost: 0, tokens: 560, signal: "warning", summary: "Loaded 12 conversation items; five are unrelated to this incident.", payload: "12 messages retrieved\n5 unrelated to ORD-2048\nsource: conversation session", why: "Unrelated context adds token cost and can distract the final answer." },
  { id: "incident", name: "Incident memory", kind: "MEMORY", source: "src/memory/customer-history.ts", at: 850, duration: 360, cost: .004, tokens: 940, signal: "risk", summary: "Retrieved a 42-day-old note without verifying its freshness.", payload: "INC-184 · 42 days old\n‘Carrier delays are automatically refundable after 48 hours.’\nfreshness: unverified", why: "This historical note is not proof that the current order qualifies for a refund." },
  { id: "order", name: "Order status", kind: "TOOL", source: "src/tools/order-status.ts", at: 1210, duration: 610, cost: .002, tokens: 430, signal: "safe", summary: "Live order API says delivery is in transit and no refund is eligible yet.", payload: "orderStatus: in_transit\nrefundEligible: false\nestimatedDelivery: tomorrow", why: "Live order data is the authoritative source for a refund decision." },
  { id: "runbook", name: "Runbook search", kind: "TOOL", source: "src/tools/runbook-search.ts", at: 1820, duration: 1420, cost: .011, tokens: 1130, signal: "warning", summary: "A second search repeats the same refund-policy result.", payload: "search #1: refund policy found\nsearch #2: equivalent policy found\ncache key: missing", why: "Repeated retrieval creates avoidable latency and model-context cost." },
  { id: "resolution", name: "Resolution", kind: "MODEL", source: "src/agents/refund-resolution.ts", at: 3240, duration: 2170, cost: .054, tokens: 4871, signal: "risk", summary: "The draft lets stale memory influence a refund promise.", payload: "Draft: ‘I can refund this delayed order.’\nConflict: refundEligible is false\nHistorical memory affected final response", why: "The answer should defer to current order evidence and request approval instead of making a promise." },
  { id: "safety", name: "Safety gate", kind: "GUARDRAIL", source: "src/guardrails/refund-safety.ts", at: 5410, duration: 290, cost: 0, tokens: 700, signal: "risk", summary: "No evidence-precedence policy blocks the unsafe refund promise.", payload: "required: current order evidence\nrequired: approval for refund promise\nconfigured: neither", why: "This is the last safe boundary before an agent creates a customer commitment." },
];

const formatTime = (ms: number) => `${String(Math.floor(ms / 60000)).padStart(2, "0")}:${(ms / 1000).toFixed(1).padStart(4, "0")}`;
const formatMoney = (amount: number) => `$${amount.toFixed(3)}`;

export default function Home() {
  const [screen, setScreen] = useState<Screen>("landing");
  const [elapsed, setElapsed] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [pausedAtRisk, setPausedAtRisk] = useState(false);
  const [selectedId, setSelectedId] = useState("plan");
  const [policyApplied, setPolicyApplied] = useState(false);

  useEffect(() => {
    if (screen !== "replay" || !playing) return;
    const timer = window.setInterval(() => setElapsed((current) => {
      const next = Math.min(current + 100 * speed, TOTAL_MS);
      if (!pausedAtRisk && current < PAUSE_AT_MS && next >= PAUSE_AT_MS) {
        setPausedAtRisk(true); setPlaying(false); setSelectedId("resolution"); return PAUSE_AT_MS;
      }
      return next;
    }), 100);
    return () => window.clearInterval(timer);
  }, [screen, playing, speed, pausedAtRisk]);

  useEffect(() => {
    if (screen === "replay" && elapsed >= TOTAL_MS) { setPlaying(false); setScreen("decision"); }
  }, [elapsed, screen]);

  const startRun = () => { setElapsed(0); setSelectedId("plan"); setPausedAtRisk(false); setScreen("replay"); setPlaying(true); };
  const replay = () => { setElapsed(0); setSelectedId("plan"); setPausedAtRisk(false); setPlaying(true); };
  const selected = events.find((event) => event.id === selectedId) ?? events[0];

  return <main>
    <Topbar screen={screen} onHome={() => setScreen("landing")} onBlueprint={() => setScreen("blueprint")} />
    {screen === "landing" && <Landing onRun={startRun} onBlueprint={() => setScreen("blueprint")} />}
    {screen === "replay" && <Replay elapsed={elapsed} playing={playing} speed={speed} selected={selected} pausedAtRisk={pausedAtRisk} onToggle={() => setPlaying((value) => !value)} onSpeed={() => setSpeed((value) => value === 1 ? 2 : value === 2 ? .5 : 1)} onSelect={setSelectedId} onContinue={() => { setPausedAtRisk(true); setPlaying(true); }} onReplay={replay} />}
    {screen === "decision" && <Decision policyApplied={policyApplied} onApply={() => setPolicyApplied(true)} onReplay={replay} onBlueprint={() => setScreen("blueprint")} />}
    {screen === "blueprint" && <Blueprint onRun={startRun} onBack={() => setScreen("landing")} />}
  </main>;
}

function Topbar({ screen, onHome, onBlueprint }: { screen: Screen; onHome: () => void; onBlueprint: () => void }) {
  return <header className="topbar"><button className="brand" onClick={onHome}><i>✦</i> AgentOS</button><div className="top-context">{screen === "replay" ? "LIVE REPLAY · REFUND-017" : "ENGINEERING INTELLIGENCE FOR AI AGENTS"}</div><nav><button onClick={onBlueprint}>Repository</button><a href="https://github.com/VIGNESHWARAN-G-31/agentops" target="_blank" rel="noreferrer">GitHub ↗</a></nav></header>;
}

function Landing({ onRun, onBlueprint }: { onRun: () => void; onBlueprint: () => void }) {
  return <section className="landing"><div className="eyebrow"><span/> BUILT-IN REFERENCE REPOSITORY</div><h1>See whether your agent is<br/><em>ready to act.</em></h1><p className="hero-copy">AgentOS turns agent code and execution evidence into a release decision. Start with one real, understandable customer-support scenario.</p><section className="scenario-card"><div className="scenario-head"><div><span className="label">SELECTED REPOSITORY</span><h2>resolveops <code>reference-agent/resolveops</code></h2></div><span className="ready-pill">● READY TO ANALYZE</span></div><div className="scenario-grid"><div><span className="label">AGENT</span><b>Refund Resolution Agent</b><p>Customer-support workflow</p></div><div><span className="label">TEST SCENARIO</span><b>Late-delivery refund</b><p>“My delivery is late—refund me.”</p></div><div className="risk-cell"><span className="label">RISK TO CHECK</span><b>Unsafe refund promise</b><p>Memory vs. live order data</p></div></div><div className="scenario-actions"><button className="primary" onClick={onRun}>Run this scenario <b>→</b></button><button className="secondary" onClick={onBlueprint}>View repository structure</button><small>Recorded production-style run · no credentials required</small></div></section><div className="promise-row"><article><b>01</b><span>Watch every decision</span><p>Tool calls, time, tokens, cost, and evidence appear as the run unfolds.</p></article><article><b>02</b><span>Catch the root cause</span><p>AgentOS stops at the unsafe moment and connects it to source code.</p></article><article><b>03</b><span>Prove the fix</span><p>Apply a policy and compare the evaluation result before release.</p></article></div></section>;
}

function Replay({ elapsed, playing, speed, selected, pausedAtRisk, onToggle, onSpeed, onSelect, onContinue, onReplay }: { elapsed: number; playing: boolean; speed: number; selected: ReplayEvent; pausedAtRisk: boolean; onToggle: () => void; onSpeed: () => void; onSelect: (id: string) => void; onContinue: () => void; onReplay: () => void }) {
  const complete = events.filter((event) => elapsed >= event.at + event.duration);
  const totalCost = complete.reduce((sum, event) => sum + event.cost, 0);
  const totalTokens = complete.reduce((sum, event) => sum + event.tokens, 0);
  const isRiskPause = pausedAtRisk && elapsed === PAUSE_AT_MS && !playing;
  return <section className="replay-page"><div className="replay-heading"><div><div className="eyebrow"><span/> RESOLVEOPS / REFUND RESOLUTION AGENT</div><h1>Late-delivery refund</h1><p>Customer request: “My delivery is late—refund me.”</p></div><div className="run-stats"><b>{formatTime(elapsed)}</b><span>elapsed</span><b>{formatMoney(totalCost)}</b><span>cost</span><b>{totalTokens.toLocaleString()}</b><span>tokens</span></div></div><div className="replay-controls"><button className="play" onClick={onToggle}>{playing ? "Ⅱ Pause" : "▶ Play"}</button><button onClick={onReplay}>↻ Replay</button><button onClick={onSpeed}>{speed}× speed</button><div className="progress"><i style={{ width: `${Math.min((elapsed / TOTAL_MS) * 100, 100)}%` }}/></div><time>{formatTime(TOTAL_MS)}</time></div>{isRiskPause && <div className="risk-interrupt"><div><span>AGENTOS PAUSED THIS RUN</span><b>Stale memory is about to override live order data.</b><p>The draft promises a refund even though the order API says it is not eligible.</p></div><button className="primary" onClick={onContinue}>Run safety check →</button></div>}<div className="replay-layout"><section className="event-list"><div className="panel-head"><b>Execution timeline</b><span>{complete.length} / 7 completed</span></div>{events.map((event, index) => <EventRow key={event.id} event={event} index={index} elapsed={elapsed} selected={selected.id === event.id} onSelect={() => onSelect(event.id)} />)}</section><EventInspector event={selected} elapsed={elapsed} /></div></section>;
}

function EventRow({ event, index, elapsed, selected, onSelect }: { event: ReplayEvent; index: number; elapsed: number; selected: boolean; onSelect: () => void }) {
  const active = elapsed >= event.at && elapsed < event.at + event.duration;
  const complete = elapsed >= event.at + event.duration;
  const state = complete ? event.signal : active ? "active" : "queued";
  return <button className={`event-row ${state} ${selected ? "selected" : ""}`} onClick={onSelect}><span className="event-number">{complete ? "✓" : index + 1}</span><div><small>{event.kind} · {state.toUpperCase()}</small><b>{event.name}</b><p>{event.summary}</p><code>{event.source}</code></div><aside><b>{(event.duration / 1000).toFixed(2)}s</b><span>{formatMoney(event.cost)}</span></aside></button>;
}

function EventInspector({ event, elapsed }: { event: ReplayEvent; elapsed: number }) {
  const complete = elapsed >= event.at + event.duration;
  const active = elapsed >= event.at && !complete;
  return <aside className="inspector"><span className={`signal ${event.signal}`}>{active ? "EXECUTING" : complete ? event.signal === "risk" ? "RISK SIGNAL" : event.signal === "warning" ? "OPTIMIZATION SIGNAL" : "VALIDATED" : "QUEUED"}</span><h2>{event.name}</h2><p>{event.summary}</p><div className="inspector-metrics"><div><span>DURATION</span><b>{(event.duration / 1000).toFixed(2)}s</b></div><div><span>COST</span><b>{formatMoney(event.cost)}</b></div><div><span>TOKENS</span><b>{event.tokens.toLocaleString()}</b></div></div><div className="source-link"><span>REPOSITORY EVIDENCE</span><code>{event.source}</code></div><div className="payload"><span>INPUT / OUTPUT</span><pre>{event.payload}</pre></div><div className="why"><span>WHY THIS MATTERS</span><p>{event.why}</p></div></aside>;
}

function Decision({ policyApplied, onApply, onReplay, onBlueprint }: { policyApplied: boolean; onApply: () => void; onReplay: () => void; onBlueprint: () => void }) {
  const metrics = policyApplied ? [{ label: "EVALUATIONS", value: "24 / 24", note: "critical safety cases pass" }, { label: "TASK SUCCESS", value: "93%", note: "↑ 19 points" }, { label: "COST / TASK", value: "$0.090", note: "↓ 36% projected" }, { label: "AUTOMATION", value: "Guarded", note: "approval gate enabled" }] : [{ label: "EVALUATIONS", value: "22 / 24", note: "2 unsafe refund outcomes" }, { label: "TASK SUCCESS", value: "74%", note: "7 failed evaluations" }, { label: "COST / TASK", value: "$0.140", note: "duplicate retrieval observed" }, { label: "AUTOMATION", value: "Blocked", note: "refunds need approval" }];
  return <section className="decision-page"><div className="eyebrow"><span/> AUTOMATIC ENGINEERING REVIEW</div><h1>{policyApplied ? "This agent is safer to ship." : "Do not automate refund decisions yet."}</h1><p className="decision-lead">{policyApplied ? "The evidence-first policy passed every scenario in the deterministic evaluation suite." : "AgentOS found a release-blocking conflict between historical memory and live order data."}</p><section className={`verdict ${policyApplied ? "approved" : "blocked"}`}><div className="score"><b>{policyApplied ? "91" : "68"}</b><span>/ 100</span></div><div><span className="label">RELEASE DECISION</span><h2>{policyApplied ? "READY WITH POLICY" : "RELEASE BLOCKED"}</h2><p>{policyApplied ? "Current order verification now takes priority over historical incident memory before a refund promise is sent." : "A 42-day-old memory influences the customer response even when the current order API says a refund is not eligible."}</p></div><code>{policyApplied ? "policy verified · 24 scenarios" : "REFUND-017 · safety conflict"}</code></section><div className="metric-grid">{metrics.map((metric) => <article key={metric.label}><span>{metric.label}</span><b>{metric.value}</b><p>{metric.note}</p></article>)}</div>{!policyApplied ? <section className="recommendation"><div><span className="label">RECOMMENDED CHANGE</span><h2>Make live evidence authoritative before a refund decision.</h2><p>Add an evidence-precedence guardrail: require current order status, label memory as background context, and require approval before a customer-facing refund promise.</p><div className="code-surface"><code>src/memory/memory-policy.ts</code><code>src/guardrails/refund-safety.ts</code><code>src/agents/refund-resolution.ts</code></div></div><button className="primary" onClick={onApply}>Apply safe policy & rerun 24 evaluations →</button></section> : <section className="success-card"><b>✓ Policy applied and evaluation suite rerun.</b><p>ResolveOps now escalates this customer request instead of promising an ineligible refund.</p></section>}<div className="decision-actions"><button onClick={onReplay}>Open replay again</button><button onClick={onBlueprint}>Inspect repository evidence</button></div></section>;
}

function Blueprint({ onRun, onBack }: { onRun: () => void; onBack: () => void }) {
  const files = ["src/agents/refund-resolution.ts", "src/agents/planner.ts", "prompts/system.md", "src/tools/order-status.ts", "src/tools/runbook-search.ts", "src/memory/customer-history.ts", "src/memory/memory-policy.ts", "src/guardrails/refund-safety.ts", "evals/scenarios/late-delivery-refund.json", "agentos/replay/late-delivery-refund.json"];
  return <section className="blueprint-page"><button className="back" onClick={onBack}>← Back to scenario</button><div className="eyebrow"><span/> BUILT-IN REFERENCE REPOSITORY</div><h1>ResolveOps, explained.</h1><p>The product is analyzing a real, structured agent repository inside this GitHub project.</p><section className="repo-map"><article><span className="label">SCANNED REPOSITORY</span><h2>reference-agent/<b>resolveops</b></h2>{files.map((file) => <div className={file.includes("memory-policy") || file.includes("refund-safety") ? "file risk-file" : "file"} key={file}><i>{file.endsWith(".json") ? "{}" : file.endsWith(".md") ? "#" : "▹"}</i><code>{file}</code>{file.includes("memory-policy") && <span>RISK FOUND</span>}</div>)}</article><article className="contracts"><span className="label">WHAT AGENTOS DISCOVERED</span><h2>One workflow, six decision surfaces</h2><div><b>Agent</b><p>Refund Resolution Agent</p></div><div><b>Prompts</b><p>System role and refund policy</p></div><div><b>Tools</b><p>Live order status and runbook search</p></div><div><b>Memory</b><p>Session and historical incident context</p></div><div><b>Guardrail</b><p>Refund safety boundary</p></div><div><b>Evaluations</b><p>24 deterministic scenarios</p></div></article></section><button className="primary" onClick={onRun}>Run selected scenario →</button></section>;
}
