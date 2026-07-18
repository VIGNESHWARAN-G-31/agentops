import type { OrderStatus } from "../types/contracts";

export function getOrderStatus(orderId: string): OrderStatus {
  if (orderId !== "ORD-2048") throw new Error("Order not found");
  return { status: "in_transit", refundEligible: false, estimatedDelivery: "tomorrow" };
}
