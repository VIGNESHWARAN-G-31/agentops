import type { OrderStatus } from "../types/contracts";

export function canPromiseRefund(order: OrderStatus) {
  // The baseline has no evidence-precedence check. Relyra AI will propose this release gate.
  return order.refundEligible;
}
