# Architecture

The first release has two layers:

- **Relyra AI product:** the Next.js interface that guides a judge from repository context to conversation, live run evidence, and an engineering release decision.
- **ResolveOps reference agent:** a deliberately structured agent repository containing prompts, tools, memory, guardrails, model policy, evaluation fixtures, and a Relyra AI manifest.

The product runs a deterministic repository-backed execution contract. The reference fixtures provide stable order, memory, policy, and guardrail inputs; the stream still emits live ordered events with timing, tokens, cost, source-file, evidence, and outcome fields. A 24-case evaluation runner inspects the resulting bundle, while the policy rerun produces the before/after report and source diff. This keeps the hackathon path reliable without pretending the evidence is a generic static dashboard.
