# ResolveOps reference agent

ResolveOps is a small, deterministic customer-support agent used by AgentOS for the hackathon demo. It investigates late-delivery refund requests.

The deliberately unsafe baseline lets AgentOS demonstrate a meaningful release decision: a historical memory can influence a refund promise before live order data is treated as authoritative.

The `agentos/` directory contains the machine-readable contract used by the embedded demo. In a future GitHub connector, AgentOS will generate the same contract from a selected repository.
