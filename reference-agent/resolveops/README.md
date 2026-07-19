# ResolveOps reference agent

ResolveOps is the first repository that implements the real AgentOS execution contract. It is a small customer-support agent that investigates late-delivery refund requests.

The deliberately unsafe baseline lets AgentOS demonstrate a meaningful release decision: a historical memory can influence a refund promise before live order data is treated as authoritative.

`agentos.config.json` declares the install, run, and evaluation commands. `agentos/run.ts` instruments the actual Planner, Order Intelligence, Policy Research, Customer Response, and Safety Gate functions with `@agentos/runtime`-compatible NDJSON events. `evals/run.ts` executes 24 repository-owned checks.

The unsafe baseline fails exactly two checks. `agentos/candidate.patch` is reviewable and is applied only to a fresh verification workspace; it does not modify GitHub.
