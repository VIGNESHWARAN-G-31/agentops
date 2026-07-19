# Three-minute judge demo

1. The workspace names the selected repository, its purpose, agent team, and release-blocking risk.
2. The judge asks a customer question and sees the normalized intent and planned workflow immediately.
3. AgentOS runs the specialist team: planner, memory, live order lookup, policy retrieval, response drafting, and safety gate.
4. The run blocks the unsafe decision: historical memory conflicts with current order eligibility.
5. The evidence drawer explains the causal chain and opens the responsible repository file.
6. A PM creates the engineering work item; applying the policy reruns evaluations and shows the before/after release result.

The demo is deterministic by default and can use a server-only OpenAI key for customer-response phrasing. The embedded source tree, repository scanner, evaluation results, and code diff make it clear that the review is anchored in a structured agent repository, not a generic dashboard mock.
