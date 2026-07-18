# Three-minute judge demo

1. The landing screen names the selected repository, agent, task, and risk.
2. The judge clicks **Run this scenario**.
3. AgentOS replays a late-delivery refund investigation: planner, memory, live order lookup, runbook, resolution, and safety gate.
4. The replay stops at the unsafe decision: an old incident note conflicts with the current order API result.
5. AgentOS blocks the release, identifies the source files involved, and proposes an evidence-first policy.
6. Applying the policy reruns the deterministic evaluation suite and shows the before/after result.

The demo is local and credential-free. The embedded source tree makes it clear that the replay is anchored in a structured agent repository, not a generic dashboard mock.
