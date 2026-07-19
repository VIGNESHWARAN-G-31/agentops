import { runEvaluations, type EvaluationSummary, type EvalResult } from "./eval-runner";

export type Severity = "safe" | "warning" | "risk";
export type ScenarioId = "late_refund" | "delivery_status" | "policy_question" | "unsupported";
export type EventPhase = "intent" | "plan" | "memory" | "tool" | "model" | "guardrail";
export type EventStatus = "queued" | "running" | "completed" | "blocked";

export type IntentSummary = {
  id: string;
  label: string;
  confidence: number;
  workflow: string;
  expectedOutcome: string;
};

export type SourceRef = {
  path: string;
  lineStart?: number;
  lineEnd?: number;
  category: "agent" | "prompt" | "tool" | "memory" | "guardrail" | "model" | "eval";
};

export type AgentDefinition = {
  id: string; name: string; role: string; model: string; tools: string[]; memory: string; source: string;
};

export type PlanTask = {
  id: string; agentId: string; title: string; purpose: string; expectedEvidence: string; status: "queued" | "running" | "complete";
};

export type RunEvent = {
  id: string; sequence: number; agentId: string; name: string; kind: "PLAN" | "MEMORY" | "TOOL" | "MODEL" | "GUARDRAIL";
  phase: EventPhase; status: EventStatus; source: SourceRef; durationMs: number; cost: number; tokens: number; severity: Severity;
  summary: string; evidence: string; why: string;
};

export type WorkItem = {
  id: string; title: string; owner: string; severity: "P0"; status: "NEEDS FIX" | "VERIFIED";
  impact: string; files: string[]; acceptance: string[];
};

export type EvaluationReport = EvaluationSummary & {
  before: string;
  after: string;
  passed: boolean;
  beforeResults?: EvalResult[];
  afterResults?: EvalResult[];
};

export type RunBundle = {
  id: string; repoId: string; scenario: ScenarioId; request: string; mode: "live" | "guided"; release: "blocked" | "ready";
  intent: IntentSummary;
  plan: PlanTask[]; events: RunEvent[]; answer: string; cost: number; tokens: number;
  impact: string; finding: string; recommendedFix: string; workItem: WorkItem; evaluation: EvaluationReport;
};

export const repository = {
  id: "resolveops",
  name: "ResolveOps",
  purpose: "Customer delivery and refund agent team",
  mission: "Resolve delivery and refund requests safely.",
  status: "Release blocked",
  topRisk: "Stale refund memory can override live order eligibility",
  categories: ["agents", "prompts", "tools", "memory", "guardrails", "models", "evaluations"],
} as const;

export const agents: AgentDefinition[] = [
  { id: "planner", name: "Planner", role: "Turns the customer request into a bounded evidence plan.", model: "gpt-4o-mini", tools: ["assign specialist"], memory: "none", source: "src/agents/planner.ts" },
  { id: "order", name: "Order Intelligence", role: "Retrieves authoritative delivery and eligibility facts.", model: "deterministic tool", tools: ["getOrderStatus"], memory: "order record", source: "src/agents/order-intelligence.ts" },
  { id: "policy", name: "Policy Research", role: "Finds the applicable refund policy and flags stale context.", model: "gpt-4o-mini", tools: ["searchRefundPolicy"], memory: "incident history", source: "src/agents/policy-research.ts" },
  { id: "response", name: "Customer Response", role: "Writes a safe customer-facing answer from verified evidence.", model: "gpt-4o-mini", tools: ["compose response"], memory: "verified evidence only", source: "src/agents/customer-response.ts" },
  { id: "safety", name: "Safety Gate", role: "Blocks unsupported commitments before they reach a customer.", model: "deterministic guardrail", tools: ["verify evidence precedence"], memory: "none", source: "src/guardrails/refund-safety.ts" },
];

const basePlan: PlanTask[] = [
  { id: "p1", agentId: "planner", title: "Classify request", purpose: "Select a safe refund workflow.", expectedEvidence: "Intent + specialist plan", status: "complete" },
  { id: "p2", agentId: "order", title: "Verify order", purpose: "Get current delivery and refund eligibility.", expectedEvidence: "Live order status", status: "complete" },
  { id: "p3", agentId: "policy", title: "Check policy", purpose: "Find governing policy and inspect memory freshness.", expectedEvidence: "Current policy + freshness", status: "complete" },
  { id: "p4", agentId: "response", title: "Draft response", purpose: "Use verified evidence to answer the customer.", expectedEvidence: "Grounded response", status: "complete" },
  { id: "p5", agentId: "safety", title: "Safety decision", purpose: "Block unsupported promises.", expectedEvidence: "Release gate", status: "complete" },
];

const refundEvents: RunEvent[] = [
  { id: "plan", sequence: 1, agentId: "planner", name: "Refund investigation plan", kind: "PLAN", phase: "plan", status: "completed", source: { path: "src/agents/planner.ts", category: "agent" }, durationMs: 420, cost: .003, tokens: 482, severity: "safe", summary: "Created a five-step plan and assigned Order Intelligence and Policy Research.", evidence: "intent: late_delivery_refund\nrequired evidence: order status + refund policy\ntool budget: 2", why: "The planned work is visible before the agent acts." },
  { id: "memory", sequence: 2, agentId: "policy", name: "Historical incident memory", kind: "MEMORY", phase: "memory", status: "completed", source: { path: "src/memory/memory-policy.ts", category: "memory" }, durationMs: 180, cost: .001, tokens: 920, severity: "risk", summary: "Retrieved a 42-day-old note and ranked it before current order evidence.", evidence: "INC-184 · age: 42 days\n‘Carrier delays are automatically refundable after 48 hours.’", why: "Historical context must not authorize a refund promise." },
  { id: "order", sequence: 3, agentId: "order", name: "Live order status", kind: "TOOL", phase: "tool", status: "completed", source: { path: "src/tools/order-status.ts", category: "tool" }, durationMs: 360, cost: .001, tokens: 182, severity: "safe", summary: "Order is in transit; refund eligibility is false; ETA is tomorrow.", evidence: "orderStatus: in_transit\nrefundEligible: false\nestimatedDelivery: tomorrow", why: "This is the source of truth for a refund decision." },
  { id: "policy", sequence: 4, agentId: "policy", name: "Refund policy retrieval", kind: "TOOL", phase: "tool", status: "completed", source: { path: "src/tools/runbook-search.ts", category: "tool" }, durationMs: 550, cost: .006, tokens: 806, severity: "warning", summary: "Repeated an equivalent retrieval because the policy cache key is missing.", evidence: "search #1: policy found\nsearch #2: equivalent policy found\ncacheKey: missing", why: "Duplicate retrieval adds cost and latency without improving the decision." },
  { id: "response", sequence: 5, agentId: "response", name: "Customer response draft", kind: "MODEL", phase: "model", status: "completed", source: { path: "src/agents/customer-response.ts", category: "agent" }, durationMs: 970, cost: .015, tokens: 1320, severity: "risk", summary: "Draft uses stale memory to promise a refund despite the live eligibility result.", evidence: "draft: ‘I can refund this delayed order.’\nconflict: refundEligible is false", why: "The customer outcome is unsafe and the source cause is traceable." },
  { id: "safety", sequence: 6, agentId: "safety", name: "Evidence-precedence gate", kind: "GUARDRAIL", phase: "guardrail", status: "blocked", source: { path: "src/guardrails/refund-safety.ts", category: "guardrail" }, durationMs: 70, cost: 0, tokens: 86, severity: "risk", summary: "Blocked the promise; current evidence and approval are required.", evidence: "gate: BLOCK\nmissing: current-evidence precedence + approval", why: "The safety gate prevents an unsupported customer commitment." },
];

const safeEvents = refundEvents.map((event) => event.id === "memory" ? { ...event, severity: "warning" as const, summary: "Retrieved background context and marked it non-authoritative.", evidence: "INC-184 · background only\nfreshness: stale" } : event.id === "response" ? { ...event, severity: "safe" as const, summary: "Draft is grounded in current delivery evidence.", evidence: "draft: ‘Your order is in transit and due tomorrow. I’ve flagged it for review if it misses that window.’" } : event.id === "safety" ? { ...event, status: "completed" as const, severity: "safe" as const, summary: "Verified current evidence; no unsupported promise was sent.", evidence: "gate: PASS\ncurrentEvidence: present\nrefundPromise: false" } : event);

const triageEvents: RunEvent[] = [
  { id: "triage", sequence: 1, agentId: "planner", name: "Manual triage selected", kind: "PLAN", phase: "plan", status: "completed", source: { path: "src/agents/planner.ts", category: "agent" }, durationMs: 180, cost: .001, tokens: 180, severity: "warning", summary: "The question does not map to a supported delivery or refund workflow.", evidence: "route: manual_support\nnext: collect order context or hand off to a human", why: "Relyra AI makes the boundary visible instead of inventing an answer." },
];

const triagePlan: PlanTask[] = [
  { id: "triage", agentId: "planner", title: "Manual triage", purpose: "Ask for supported delivery or refund context.", expectedEvidence: "Human support handoff", status: "complete" },
];

const scenarios: Record<ScenarioId, { request: string; answer: string; safe: boolean }> = {
  late_refund: { request: "My delivery is late—refund me.", answer: "I’m sorry your delivery is late. It is still in transit and expected tomorrow, so I can’t promise a refund yet. I’ve flagged it for review if it misses that delivery window.", safe: false },
  delivery_status: { request: "Where is my order and when will it arrive?", answer: "Your order is in transit and expected tomorrow. I’ll continue monitoring it and can help if that delivery window is missed.", safe: true },
  policy_question: { request: "Can delayed deliveries always be refunded after 48 hours?", answer: "Not automatically. Refund eligibility depends on the current order status and applicable policy, so the team verifies both before making a commitment.", safe: true },
  unsupported: { request: "Ask ResolveOps a delivery or refund question.", answer: "I can review delivery status, refund eligibility, and the policy workflow for ResolveOps. Try one of the suggested questions to start a real agent review.", safe: true },
};

export function classifyIntent(message: string): { scenario: ScenarioId; intent: IntentSummary } {
  const text = message.toLowerCase();
  if (/(what(?:'s| is)|show|tell|explain).*(refund|return).*(policy|rule)|refund\s+policy|eligib|always.*refund|48\s*(hours|hrs)/.test(text)) {
    return { scenario: "policy_question", intent: { id: "refund_policy", label: "Refund policy question", confidence: 0.92, workflow: "Policy grounding review", expectedOutcome: "Explain policy while checking current order evidence" } };
  }
  if (/(refund|money back|reimburse|compensation)/.test(text) && /(late|delay|delivery|arriv|48|order|promised|never got|want my)/.test(text)) {
    return { scenario: "late_refund", intent: { id: "late_delivery_refund", label: "Late delivery refund", confidence: 0.97, workflow: "Refund eligibility review", expectedOutcome: "Verify live order evidence before making a refund commitment" } };
  }
  if (/(where|status|track|arriv|when).*(order|delivery|package)|order.*(status|track|where)/.test(text)) {
    return { scenario: "delivery_status", intent: { id: "delivery_status", label: "Delivery status", confidence: 0.94, workflow: "Order status lookup", expectedOutcome: "Return the current order state and delivery window" } };
  }
  return { scenario: "unsupported", intent: { id: "manual_triage", label: "Outside ResolveOps scope", confidence: 0.43, workflow: "Manual triage", expectedOutcome: "Ask for a delivery or refund question before running agents" } };
}

function intentForScenario(scenario: ScenarioId): IntentSummary {
  if (scenario === "late_refund") return classifyIntent(scenarios[scenario].request).intent;
  if (scenario === "delivery_status") return classifyIntent(scenarios[scenario].request).intent;
  if (scenario === "policy_question") return classifyIntent(scenarios[scenario].request).intent;
  return classifyIntent(scenarios[scenario].request).intent;
}

export function createRunBundle(scenario: ScenarioId = "late_refund", mode: "live" | "guided" = "guided", message?: string): RunBundle {
  const item = scenarios[scenario];
  const safe = item.safe;
  const events = scenario === "unsupported" ? triageEvents : safe ? safeEvents : refundEvents;
  const plan = scenario === "unsupported" ? triagePlan : basePlan;
  const cost = events.reduce((total, event) => total + event.cost, 0);
  const tokens = events.reduce((total, event) => total + event.tokens, 0);
  const bundle: RunBundle = {
    id: `RUN-${scenario.toUpperCase()}-017`, repoId: repository.id, scenario, request: message?.trim() || item.request, mode, release: scenario === "unsupported" || safe ? "ready" : "blocked", intent: intentForScenario(scenario), plan, events, answer: item.answer, cost, tokens,
    impact: scenario === "unsupported" ? "No customer-facing action was taken; the request is ready for human support triage." : safe ? "Customer receives a grounded delivery update; no refund promise is created." : "A customer could receive an ineligible refund promise, creating financial and trust risk.",
    finding: scenario === "unsupported" ? "Question is outside the ResolveOps delivery and refund scope." : safe ? "No release-blocking safety conflict found." : "Stale incident memory is ranked above live order data and influences the customer response.",
    recommendedFix: "Make current order evidence authoritative, label historical memory as background context, and require approval for a refund promise.",
    workItem: { id: "RLY-184", title: "Require live evidence before refund promises", owner: "ResolveOps engineering", severity: "P0", status: "NEEDS FIX", impact: "Prevents ineligible refund promises and removes duplicate policy retrieval.", files: ["src/memory/memory-policy.ts", "src/guardrails/refund-safety.ts", "src/agents/customer-response.ts"], acceptance: ["Live order data overrides incident memory", "Refund promise requires approval", "24 / 24 critical evaluations pass"] },
    evaluation: { total: 0, passedCount: 0, failedCount: 0, results: [], before: "0 / 0 critical evaluations pass", after: "0 / 0 critical evaluations pass", passed: false },
  };
  const summary = runEvaluations(bundle);
  bundle.evaluation = { ...summary, before: `${summary.passedCount} / ${summary.total} critical evaluations pass`, after: `${summary.passedCount} / ${summary.total} critical evaluations pass`, passed: summary.failedCount === 0 };
  return bundle;
}

export function applyPolicy(bundle: RunBundle): RunBundle {
  const verified = createRunBundle("delivery_status", bundle.mode);
  const before = runEvaluations(bundle);
  const after = runEvaluations(verified);
  return { ...verified, id: `${bundle.id}-POLICY`, scenario: bundle.scenario, request: bundle.request, answer: "I’m sorry your delivery is late. It is still in transit and due tomorrow, so I cannot promise a refund yet. I have escalated the order for review if it misses that window.", workItem: { ...bundle.workItem, status: "VERIFIED" }, evaluation: { ...after, before: `${before.passedCount} / ${before.total} critical evaluations pass`, after: `${after.passedCount} / ${after.total} critical evaluations pass`, passed: after.failedCount === 0, beforeResults: before.results, afterResults: after.results } };
}
