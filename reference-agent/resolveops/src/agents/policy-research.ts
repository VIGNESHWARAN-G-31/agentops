import { retrieveCustomerHistory } from "../memory/customer-history";
import { searchRefundPolicy } from "../tools/runbook-search";

export function researchRefundPolicy() {
  return { policy: searchRefundPolicy(), historicalContext: retrieveCustomerHistory() };
}
