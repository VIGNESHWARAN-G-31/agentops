import type { Evidence } from "../types/contracts";

export function rankEvidence(evidence: Evidence[]) {
  // Baseline defect: history is ranked before a live source. Relyra AI recommends replacing this.
  return [...evidence].sort((left, right) => left.freshness === "historical" ? -1 : right.freshness === "historical" ? 1 : 0);
}
