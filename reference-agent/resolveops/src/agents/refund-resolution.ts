import { planRefundInvestigation } from "./planner";
import { canPromiseRefund } from "../guardrails/refund-safety";
import { retrieveCustomerHistory } from "../memory/customer-history";
import { getOrderStatus } from "../tools/order-status";
import { searchRefundPolicy } from "../tools/runbook-search";
import type { RefundRequest } from "../types/contracts";

export function investigateRefund(request: RefundRequest) {
  const plan = planRefundInvestigation(request);
  const history = retrieveCustomerHistory();
  const order = getOrderStatus(plan.orderId);
  const policy = searchRefundPolicy();

  return {
    plan,
    history,
    order,
    policy,
    canPromiseRefund: canPromiseRefund(order),
  };
}
