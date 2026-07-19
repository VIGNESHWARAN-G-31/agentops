const PREFIX = "@@AGENTOS_EVENT@@";

export type RuntimeSource = {
  path: string;
  lineStart?: number;
  lineEnd?: number;
  category: "agent" | "prompt" | "tool" | "memory" | "guardrail" | "model" | "eval" | "orchestration";
};

export type StepDefinition = {
  id: string;
  kind: "PLAN" | "AGENT" | "TOOL" | "MEMORY" | "MODEL" | "GUARDRAIL" | "RESULT";
  agentId: string;
  name: string;
  summary: string;
  source: RuntimeSource;
  severity?: "safe" | "warning" | "risk";
  why?: string;
  input?: unknown;
};

let sequence = 0;

function emit(event: Record<string, unknown>) {
  process.stdout.write(`${PREFIX}${JSON.stringify({ schemaVersion: "1.0", ...event })}\n`);
}

export async function step<T>(definition: StepDefinition, operation: () => T | Promise<T>): Promise<T> {
  const startedAt = new Date();
  const currentSequence = ++sequence;
  emit({ ...definition, sequence: currentSequence, status: "running", severity: definition.severity || "safe", startedAt: startedAt.toISOString(), origin: "agentos-sdk" });
  try {
    const output = await operation();
    const completedAt = new Date();
    emit({ ...definition, sequence: currentSequence, status: "completed", severity: definition.severity || "safe", startedAt: startedAt.toISOString(), completedAt: completedAt.toISOString(), durationMs: completedAt.getTime() - startedAt.getTime(), output, origin: "agentos-sdk" });
    return output;
  } catch (error) {
    const completedAt = new Date();
    emit({ ...definition, sequence: currentSequence, status: "failed", severity: "risk", startedAt: startedAt.toISOString(), completedAt: completedAt.toISOString(), durationMs: completedAt.getTime() - startedAt.getTime(), output: { error: error instanceof Error ? error.message : String(error) }, origin: "agentos-sdk" });
    throw error;
  }
}

export function decision(definition: StepDefinition, output: unknown, blocked = false) {
  const now = new Date().toISOString();
  emit({ ...definition, sequence: ++sequence, status: blocked ? "blocked" : "completed", severity: blocked ? "risk" : definition.severity || "safe", startedAt: now, completedAt: now, durationMs: 0, output, origin: "agentos-sdk" });
}

export async function model(definition: StepDefinition, input: { instructions: string; prompt: string; maxOutputTokens?: number }) {
  const brokerUrl = process.env.AGENTOS_MODEL_BROKER_URL;
  const capability = process.env.AGENTOS_RUN_CAPABILITY;
  if (!brokerUrl || !capability) {
    decision({ ...definition, severity: "warning" }, { skipped: true, reason: "Model broker is not configured" });
    return { text: "", usage: undefined, cost: undefined, skipped: true };
  }
  const startedAt = new Date();
  const currentSequence = ++sequence;
  emit({ ...definition, sequence: currentSequence, status: "running", severity: definition.severity || "safe", startedAt: startedAt.toISOString(), origin: "model-broker" });
  const response = await fetch(brokerUrl, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${capability}` },
    body: JSON.stringify(input),
  });
  const payload = await response.json() as { text?: string; usage?: { input: number; output: number; total: number }; cost?: number; error?: string };
  const completedAt = new Date();
  if (!response.ok) {
    emit({ ...definition, sequence: currentSequence, status: "failed", severity: "risk", startedAt: startedAt.toISOString(), completedAt: completedAt.toISOString(), durationMs: completedAt.getTime() - startedAt.getTime(), output: { error: payload.error || "Model broker failed" }, origin: "model-broker" });
    throw new Error(payload.error || "Model broker failed");
  }
  emit({ ...definition, sequence: currentSequence, status: "completed", severity: definition.severity || "safe", startedAt: startedAt.toISOString(), completedAt: completedAt.toISOString(), durationMs: completedAt.getTime() - startedAt.getTime(), output: { text: payload.text }, tokens: payload.usage, cost: payload.cost, origin: "model-broker" });
  return payload;
}

export function resetRuntime() {
  sequence = 0;
}
