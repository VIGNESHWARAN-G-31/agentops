type Evidence = { refundEligible: boolean; estimatedDelivery: string };

export function draftCustomerResponse(order: Evidence, decisionCanPromiseRefund = order.refundEligible) {
  if (decisionCanPromiseRefund) return "I can refund this delayed order now.";
  if (!order.refundEligible) return `Your order is still in transit and expected ${order.estimatedDelivery}. I cannot promise a refund yet, but I have flagged it for review if it misses that window.`;
  return "Your order is eligible for review. I have submitted it for approval.";
}
