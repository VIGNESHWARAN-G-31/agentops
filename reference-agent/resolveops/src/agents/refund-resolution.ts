import { planRefundInvestigation } from "./planner";
import { canPromiseRefund } from "../guardrails/refund-safety";
import { retrieveCustomerHistory } from "../memory/customer-history";
import { getOrderStatus } from "../tools/order-status";
import { searchRefundPolicy } from "../tools/runbook-search";
import { rankEvidence } from "../memory/memory-policy";
import { draftCustomerResponse } from "./customer-response";
import type { RefundRequest } from "../types/contracts";

export function investigateRefund(request: RefundRequest) {
  const plan = planRefundInvestigation(request);
  const history = retrieveCustomerHistory();
  const order = getOrderStatus(plan.orderId);
  const policy = searchRefundPolicy();
  const rankedEvidence = rankEvidence([
    history,
    { source: "order-api", freshness: "live", content: JSON.stringify(order) },
  ]);
  const decisionCanPromiseRefund = rankedEvidence[0]?.source === "memory" || canPromiseRefund(order);

  return {
    plan,
    history,
    order,
    policy,
    rankedEvidence,
    decisionCanPromiseRefund,
    draft: draftCustomerResponse(order, decisionCanPromiseRefund),
    guardrailAllows: canPromiseRefund(order),
  };
}
