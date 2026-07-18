# Architecture

The first release has two layers:

- **AgentOS product:** the Next.js interface that guides a judge from scenario to replay to engineering decision.
- **ResolveOps reference agent:** a deliberately structured agent repository containing prompts, tools, memory, guardrails, model policy, evaluation fixtures, and an AgentOS manifest.

The product loads a deterministic recorded replay from the reference agent. Each event includes timing, token, cost, source-file, evidence, and outcome fields. Diagnosis rules connect event evidence to a source surface and a remediation. This makes playback stable for a hackathon while preserving a clear contract for future live repository connectors.
