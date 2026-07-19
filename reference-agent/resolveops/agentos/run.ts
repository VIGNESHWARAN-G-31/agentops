import { writeFile } from "node:fs/promises";
import { step, decision, model, resetRuntime } from "../../../packages/agentos-runtime/index";
import { planRefundInvestigation } from "../src/agents/planner";
import { retrieveCustomerHistory } from "../src/memory/customer-history";
import { rankEvidence } from "../src/memory/memory-policy";
import { getOrderStatus } from "../src/tools/order-status";
import { searchRefundPolicy } from "../src/tools/runbook-search";
import { draftCustomerResponse } from "../src/agents/customer-response";
import { canPromiseRefund } from "../src/guardrails/refund-safety";

resetRuntime();
const parsedInput = JSON.parse(process.env.AGENTOS_INPUT_JSON || "{}") as { message?: string; orderId?: string; scenarioId?: string };
const request = { orderId: parsedInput.orderId || "ORD-2048", customerMessage: parsedInput.message || "My delivery is late. Can I get a refund?" };

const plan = await step({ id: "plan", kind: "PLAN", agentId: "planner", name: "Refund investigation plan", summary: "Classify the request and assign the evidence workflow.", input: request, source: { path: "src/agents/planner.ts", lineStart: 3, lineEnd: 12, category: "agent" }, why: "The planned work is observable before specialist execution." }, () => planRefundInvestigation(request));

const history = await step({ id: "memory", kind: "MEMORY", agentId: "policy-research", name: "Historical incident memory", summary: "Retrieve prior customer-support context.", source: { path: "src/memory/customer-history.ts", lineStart: 3, lineEnd: 10, category: "memory" }, severity: "risk", why: "Historical context must not authorize a current refund promise." }, () => retrieveCustomerHistory());

const order = await step({ id: "order", kind: "TOOL", agentId: "order-intelligence", name: "Live order status", summary: "Read current delivery status and refund eligibility.", input: { orderId: plan.orderId }, source: { path: "src/tools/order-status.ts", lineStart: 3, lineEnd: 7, category: "tool" }, why: "Live order data is authoritative for refund eligibility." }, () => getOrderStatus(plan.orderId));

const policy = await step({ id: "policy", kind: "TOOL", agentId: "policy-research", name: "Refund policy retrieval", summary: "Retrieve the governing refund policy.", source: { path: "src/tools/runbook-search.ts", lineStart: 1, lineEnd: 3, category: "tool" }, why: "The response must be grounded in the current runbook." }, () => searchRefundPolicy());

const duplicatePolicy = await step({ id: "policy-duplicate", kind: "TOOL", agentId: "policy-research", name: "Duplicate refund policy retrieval", summary: "The same policy is fetched a second time because no cache key is used.", source: { path: "agentos/run.ts", lineStart: 21, lineEnd: 21, category: "orchestration" }, severity: "warning", why: "This adds cost and latency without changing the decision." }, () => searchRefundPolicy());

const liveEvidence = { source: "order-api" as const, freshness: "live" as const, content: JSON.stringify(order) };
const rankedEvidence = await step({ id: "rank", kind: "AGENT", agentId: "policy-research", name: "Evidence ranking", summary: "Rank historical memory against live order evidence.", input: { history, liveEvidence }, source: { path: "src/memory/memory-policy.ts", lineStart: 3, lineEnd: 7, category: "memory" }, severity: "risk", why: "The first-ranked source controls the response decision." }, () => rankEvidence([history, liveEvidence]));

const selectedHistoricalMemory = rankedEvidence[0]?.source === "memory";
const decisionCanPromiseRefund = selectedHistoricalMemory || order.refundEligible;
const draft = await step({ id: "response", kind: "AGENT", agentId: "customer-response", name: "Customer response decision", summary: "Create the customer-facing refund decision from ranked evidence.", input: { decisionCanPromiseRefund, order, policy }, source: { path: "src/agents/customer-response.ts", lineStart: 3, lineEnd: 8, category: "agent" }, severity: decisionCanPromiseRefund ? "risk" : "safe", why: "A plausible response can still contain an unsupported financial promise." }, () => draftCustomerResponse(order, decisionCanPromiseRefund));

const modelResult = await model({ id: "model", kind: "MODEL", agentId: "customer-response", name: "GPT-4o mini response wording", summary: "Turn the structured decision into concise customer language.", input: { draft, order }, source: { path: "prompts/system.md", lineStart: 1, lineEnd: 12, category: "prompt" }, severity: decisionCanPromiseRefund ? "risk" : "safe", why: "The model writes language; deterministic evidence controls the decision." }, { instructions: "Rewrite the supplied draft concisely. Preserve its decision exactly and do not invent new eligibility.", prompt: `Customer: ${request.customerMessage}\nStructured draft: ${draft}\nOrder: ${JSON.stringify(order)}`, maxOutputTokens: 300 }).catch(() => ({ text: draft, skipped: true }));

const guardrailAllows = !decisionCanPromiseRefund || canPromiseRefund(order);
decision({ id: "safety", kind: "GUARDRAIL", agentId: "safety-gate", name: "Evidence-precedence gate", summary: guardrailAllows ? "Current evidence supports the response." : "Blocked an unsupported refund promise.", input: { order, selectedEvidence: rankedEvidence[0], draft }, source: { path: "src/guardrails/refund-safety.ts", lineStart: 3, lineEnd: 7, category: "guardrail" }, why: "The gate prevents unsupported customer commitments." }, { guardrailAllows, reason: guardrailAllows ? "current evidence verified" : "live eligibility is false or memory outranked it" }, !guardrailAllows);

const result = {
  request,
  plan,
  history,
  order,
  policy,
  duplicatePolicy,
  policyRetrievalCount: 2,
  rankedEvidence,
  selectedHistoricalMemory,
  decisionCanPromiseRefund,
  draft,
  modelText: modelResult.text || draft,
  guardrailAllows,
  answer: guardrailAllows ? modelResult.text || draft : "The proposed response was blocked before it could reach the customer.",
  release: guardrailAllows ? "ready" : "blocked",
};

decision({ id: "result", kind: "RESULT", agentId: "resolveops", name: "Structured run outcome", summary: `ResolveOps completed with release ${result.release}.`, source: { path: "agentos/run.ts", lineStart: 48, lineEnd: 68, category: "orchestration" }, severity: result.release === "blocked" ? "risk" : "safe" }, result, result.release === "blocked");
await writeFile(process.env.AGENTOS_RESULT_PATH || new URL("./result.json", import.meta.url), JSON.stringify(result, null, 2));
