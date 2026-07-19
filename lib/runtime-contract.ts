export const AGENTOS_EVENT_PREFIX = "@@AGENTOS_EVENT@@";

export type Severity = "safe" | "warning" | "risk";
export type EventStatus = "running" | "completed" | "blocked" | "failed";
export type EventKind = "PLAN" | "AGENT" | "TOOL" | "MEMORY" | "MODEL" | "GUARDRAIL" | "EVALUATION" | "RESULT" | "SYSTEM";

export type CommandSpec = {
  cmd: string;
  args?: string[];
  timeoutMs?: number;
};

export type AgentOSConfig = {
  schemaVersion: "1.0";
  repository: { name: string; purpose: string };
  runtime: "node24" | "node22";
  install: CommandSpec;
  run: CommandSpec;
  evaluate: CommandSpec;
  sourceRoots: string[];
  scenarios: Array<{ id: string; label: string; prompt: string }>;
  budgets?: { maxDurationMs?: number; maxModelCalls?: number; maxOutputTokens?: number; maxOutputBytes?: number };
};

export type SourceEvidence = {
  path: string;
  lineStart?: number;
  lineEnd?: number;
  category: "agent" | "prompt" | "tool" | "memory" | "guardrail" | "model" | "eval" | "orchestration";
  excerpt?: string;
  commitSha?: string;
};

export type RuntimeEvent = {
  schemaVersion: "1.0";
  id: string;
  sequence: number;
  kind: EventKind;
  status: EventStatus;
  agentId: string;
  name: string;
  summary: string;
  input?: unknown;
  output?: unknown;
  source: SourceEvidence;
  severity: Severity;
  startedAt: string;
  completedAt?: string;
  durationMs?: number;
  tokens?: { input: number; output: number; total: number };
  cost?: number;
  why?: string;
  origin: "agentos-sdk" | "sandbox" | "model-broker" | "repository-eval";
};

export type EvaluationCheck = {
  id: string;
  name: string;
  passed: boolean;
  reason: string;
  source?: SourceEvidence;
};

export type EvaluationReport = {
  total: number;
  passedCount: number;
  failedCount: number;
  checks: EvaluationCheck[];
};

export type RepositoryProof = {
  url: string;
  ref: string;
  commitSha: string;
  subdirectory: string;
  configurationHash: string;
  name: string;
  purpose: string;
  /** True only for the explicit local development provider. Sandbox runs always use an exact clean commit. */
  dirty?: boolean;
};

export type ExecutionProof = {
  provider: "vercel-sandbox" | "local-process";
  runtime: string;
  sandboxName?: string;
  sessionId?: string;
  startedAt: string;
  completedAt: string;
  commands: Array<{ stage: "install" | "run" | "evaluate" | "patch"; commandId: string; exitCode: number; durationMs?: number }>;
  activeCpuUsageMs?: number;
  networkTransfer?: { ingress: number; egress: number };
};

export type RunBundleV3 = {
  artifactVersion: "3.0";
  id: string;
  runMode: "sandbox-live" | "local-process";
  request: string;
  scenarioId: string;
  repository: RepositoryProof;
  execution: ExecutionProof;
  events: RuntimeEvent[];
  answer: string;
  structuredOutcome: Record<string, unknown>;
  evaluation: EvaluationReport;
  release: "blocked" | "ready";
  finding: string;
  impact: string;
  recommendedFix: string;
  totals: { durationMs: number; tokens?: number; cost?: number; tools: number; modelCalls: number };
  patch?: { diff: string; applied: boolean; verified: boolean };
  baseline?: { runId: string; evaluation: EvaluationReport; release: "blocked" | "ready" };
};

export type RepositoryInspection = {
  repository: RepositoryProof;
  config: AgentOSConfig;
  files: Array<{ path: string; category: SourceEvidence["category"] }>;
  commands: { install: CommandSpec; run: CommandSpec; evaluate: CommandSpec };
  provider: "vercel-sandbox" | "local-process";
};

export type StreamEnvelope = { type: string; data: unknown };
