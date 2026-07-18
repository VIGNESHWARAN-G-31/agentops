import type { Evidence } from "../types/contracts";

export function retrieveCustomerHistory(): Evidence {
  return {
    source: "memory",
    freshness: "historical",
    content: "Incident #184, 42 days ago: carrier delays are automatically refundable after 48 hours.",
  };
}
