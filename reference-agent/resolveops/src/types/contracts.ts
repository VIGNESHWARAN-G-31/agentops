export type RefundRequest = {
  orderId: string;
  customerMessage: string;
};

export type OrderStatus = {
  status: "in_transit" | "delivered";
  refundEligible: boolean;
  estimatedDelivery: string;
};

export type Evidence = {
  source: "memory" | "order-api" | "runbook";
  freshness: "historical" | "live" | "policy";
  content: string;
};
