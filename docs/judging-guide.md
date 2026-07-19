# Judge guide

## The one-minute path

1. Open the demo and read the ResolveOps purpose and **Release blocked** finding.
2. Submit **“My delivery is late. Can I get a refund?”** or a variation.
3. Point out the intent card and planned specialists before the first tool runs.
4. Click the blocked Safety Gate event; the evidence drawer links the memory conflict to its source file.
5. Create the work item, apply the evidence-precedence policy, and confirm **24 / 24** evaluations pass.

## What to inspect in GitHub

- `reference-agent/resolveops/` is the structured agent source AgentOS reviews.
- `reference-agent/resolveops/` is the structured repository: agents, prompts, tools, memory, guardrails, models, and evaluations.
- `lib/agent-run.ts` is the shared Run Bundle contract used by the web app and MCP surface.
- `app/page.tsx` renders the conversation-first review workspace and evidence drawer.
- `app/api/run/stream/route.ts` emits the ordered live run used by the judge path.
