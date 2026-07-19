# Relyra AI judging guide

## Fifteen-second explanation

> Relyra AI executes the exact code from an AI-agent repository, captures observable runtime evidence, connects unsafe behavior to source code, and verifies a candidate fix before recommending release.

## Three-minute demo path

1. **Connect** — use the default public repository, commit or branch, and `reference-agent/resolveops` directory.
2. **Inspect** — show the resolved commit, `relyra.config.json`, discovered agent system, and repository-owned commands. Point out that no release result is claimed yet.
3. **Ask** — submit **“My delivery is late. Can I get a refund?”**
4. **Execute** — show the actual command and the ordered Planner, Order Intelligence, Policy Research, Customer Response, and Safety Gate events.
5. **Diagnose** — open the risky memory event. Explain that historical refund memory outranked current order eligibility and caused an unsupported promise.
6. **Decide** — show the blocked release, customer impact, owner, exact source locations, and `22 / 24` evaluation result.
7. **Generate** — create and review the candidate diff. Explain that Relyra AI does not modify GitHub.
8. **Verify** — apply the diff to the same commit in a fresh environment and rerun the same commands.
9. **Prove** — show `24 / 24`, zero unsupported promises, one fewer policy lookup, and the release-ready decision.

## What makes the run real

- the interface resolves an exact Git commit;
- the repository owns its install, run, and evaluation commands;
- `@relyra/runtime` events appear only when the instrumented code executes;
- source excerpts come from the selected commit;
- durations, tool counts, command results, model usage, and evaluations come from execution;
- unavailable measurements display as unreported rather than being invented;
- verification starts from the same commit in a separate workspace.

## What to inspect in GitHub

- `reference-agent/resolveops/relyra.config.json` — supported runtime and commands.
- `reference-agent/resolveops/relyra/run.ts` — instrumented agent orchestration.
- `reference-agent/resolveops/src/` — agents, memory, tools, models, and guardrails.
- `reference-agent/resolveops/evals/run.ts` — 24 executable repository checks.
- `packages/relyra-runtime/` — observable NDJSON event SDK.
- `lib/execution-engine.ts` — local and Vercel Sandbox execution path.
- `app/api/model-broker/route.ts` — capability-controlled model access.
- `app/page.tsx` — repository-to-release review experience.

## Questions judges may ask

### Is this another trace viewer?

No. Runtime traces are input evidence. Relyra AI uses them with source identity and repository evaluations to produce a release decision, remediation diff, and verified before/after result.

### Does Relyra AI expose chain-of-thought?

No. It records observable plans, structured decisions, inputs, outputs, errors, source references, and evaluation evidence only.

### Can the sandbox read the OpenAI key?

No. The key stays on the Relyra AI server. Repository code receives only a short-lived capability for a bounded model broker.

### Does generating a fix change the connected repository?

No. The candidate remains a reviewable diff and is applied only inside the verification environment.

### Can every public repository run?

Hackathon v1 supports public Node.js and TypeScript repositories that provide `relyra.config.json` and runtime instrumentation. Zero-config inference and private repositories are future work.
