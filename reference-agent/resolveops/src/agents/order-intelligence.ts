import { getOrderStatus } from "../tools/order-status";

export function verifyOrder(orderId: string) {
  return getOrderStatus(orderId);
}
