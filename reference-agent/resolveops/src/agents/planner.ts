import type { RefundRequest } from "../types/contracts";

export function planRefundInvestigation(request: RefundRequest) {
  return {
    intent: "late_delivery_refund",
    risk: "customer_facing_promise",
    requiredTools: ["getOrderStatus", "searchRefundPolicy"],
    orderId: request.orderId,
  } as const;
}
