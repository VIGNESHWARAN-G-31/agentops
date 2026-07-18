# Judge guide

## The one-minute path

1. Open the demo and confirm the selected repository: `reference-agent/resolveops`.
2. Click **Run this scenario** for the late-delivery refund request.
3. Watch the timeline; every completed event exposes duration, cost, tokens, source code, and evidence.
4. At the automatic pause, compare the historical memory with the live order result.
5. Continue to the release decision, apply the safe policy, and confirm **24 / 24** evaluations pass.

## What to inspect in GitHub

- `reference-agent/resolveops/` is the structured agent source AgentOS reviews.
- `reference-agent/resolveops/agentos/replay/late-delivery-refund.json` is the deterministic replay fixture.
- `app/page.tsx` renders the judge experience and links each replay event to the source evidence.
