# AgentOS

> The engineering operating system for AI agents.

AgentOS turns an agent execution into an engineering decision: what happened, why it happened, and the concrete change that makes the next run safer, faster, or cheaper.

## Try the demo

```bash
npm install
npm run dev
```

Open `http://localhost:3001` and run the built-in **ResolveOps** scenario. No account, API key, GitHub connection, or installation beyond this local app is required.

## The judge story

1. Inspect the built-in `reference-agent/resolveops` customer-support agent.
2. Run **Late-delivery refund**.
3. Watch the recorded execution replay, step by step.
4. See stale memory conflict with current order data.
5. Apply the evidence-first policy and compare the evaluation outcome.

This is deliberately a deterministic recorded run: the demo remains reliable while showing the same repository contracts that a future GitHub-connected workflow will analyze.

For a concise presentation script, see [the judge guide](docs/judging-guide.md).

## Repository layout

```text
app/                         Next.js product experience
components/                  Reusable product UI
lib/                         Parser, replay, diagnosis, and demo-data modules
reference-agent/resolveops/  Built-in agent repository AgentOS analyzes
docs/                        Product architecture and demo guide
```

## Product principle

AgentOS is not a trace viewer. A trace is evidence; AgentOS uses it to produce a release decision, root cause, owner, and measurable remediation.

## Future GitHub flow

The demo opens the embedded reference repository instantly. The same repository manifest and replay contract are designed to support a later **Connect GitHub repository** flow without changing the judge experience.
