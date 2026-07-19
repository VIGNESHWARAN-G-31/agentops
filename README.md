# Relyra AI

> Verify every AI agent before release.

Relyra AI is an agent release-verification platform. It executes the exact code from a public agent repository, captures observable runtime evidence, connects failures to their source, and verifies a candidate fix in a fresh environment before recommending release.

**Product category:** Agent Release Verification

**Hackathon proof repository:** ResolveOps, a customer delivery and refund agent team

## The problem

An AI agent can return a convincing answer while stale memory, duplicate tools, unsafe prompts, or weak guardrails create a harmful outcome. Product managers usually see only the final answer, while developers investigate scattered traces and source files. Neither gets a complete, reviewable answer to the release question:

> Is this exact agent commit safe to ship, and what evidence proves it?

## What Relyra AI does

1. **Connects a repository** — accepts a public GitHub URL, ref, and optional agent subdirectory.
2. **Pins the source** — resolves the exact commit and validates `relyra.config.json`.
3. **Executes the real workflow** — runs repository-owned commands locally or inside an isolated Vercel Sandbox.
4. **Captures observable evidence** — streams agent assignments, tool calls, memory retrievals, model usage, guardrail decisions, command logs, and evaluations.
5. **Explains the release risk** — translates technical evidence into customer impact, source locations, ownership, and a release recommendation.
6. **Generates a candidate patch** — creates a reviewable diff without modifying GitHub.
7. **Verifies the fix** — applies the diff to the same commit in a fresh environment and reruns the identical evaluation suite.

Relyra AI is not another trace viewer. Traces describe what happened; Relyra AI turns runtime evidence into a release decision and a measurable remediation path.

## Hackathon demo

The default ResolveOps scenario asks:

> “My delivery is late. Can I get a refund?”

The unsafe baseline contains three real defects:

- historical refund memory is ranked above current order evidence;
- the refund policy tool runs twice;
- the response attempts an unsupported refund promise.

The Safety Gate blocks the response and two of the repository’s 24 executable checks fail. Relyra AI then connects the failure to the responsible files, generates a candidate diff, and verifies that the new run:

- ranks live order evidence first;
- removes the duplicate policy retrieval;
- requires current eligibility and approval before promising a refund;
- passes all `24 / 24` evaluations.

Order, policy, and memory fixtures are deterministic so the demo remains reliable. Repository execution, event timing, tool counts, command results, source identity, and evaluation results are produced at run time. GPT-4o mini is optional and is used only through the server-side model broker for customer-facing wording.

See [the judging guide](docs/judging-guide.md) for the presentation sequence.

## Run locally

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). If port 3000 is occupied, Next.js will print the selected local port.

The local demo executes the bundled ResolveOps repository with the `local-process` provider. The Vercel deployment uses an isolated sandbox for supported public repositories. The interface does not claim a release status, finding, cost, or token count before a real run reports it.

## Repository structure

```text
app/                         Next.js product interface and server routes
components/                  Product UI and AI interaction components
lib/                         Execution engine, broker capability, MCP server, contracts
packages/relyra-runtime/     Observable NDJSON runtime SDK for agent repositories
reference-agent/resolveops/  Executable ResolveOps proof repository and evaluations
docs/                        Architecture, ChatGPT App, demo, and judging guides
```

## Repository contract

Hackathon v1 supports public Node.js and TypeScript repositories that adopt the Relyra contract. A supported repository includes a `relyra.config.json` file with separate `cmd` and `args` fields for installation, execution, and evaluation.

```json
{
  "schemaVersion": "1.0",
  "runtime": "node24",
  "install": { "cmd": "npm", "args": ["install", "--ignore-scripts"] },
  "run": { "cmd": "npm", "args": ["run", "relyra:run"] },
  "evaluate": { "cmd": "npm", "args": ["run", "relyra:eval"] },
  "sourceRoots": ["src", "prompts", "evals"]
}
```

The `@relyra/runtime` SDK emits versioned NDJSON events for structured plans, agent assignments, tools, memory, models, guardrails, and final outcomes. It records observable inputs, outputs, decisions, and evidence—not hidden chain-of-thought.

## Server interfaces

- `POST /api/repositories/inspect` — validates the repository contract and resolves the commit.
- `POST /api/runs/stream` — executes the baseline and streams command and SDK events over SSE.
- `POST /api/model-broker` — provides a short-lived, budgeted GPT-4o mini capability.
- `POST /api/candidates/generate` — creates a reviewable unified diff from completed evidence.
- `POST /api/candidates/verify/stream` — applies the diff in a fresh environment and reruns evaluations.
- `POST /api/work-items` — creates a PM-to-engineering work item from real run evidence.
- `GET | POST /api/mcp` — exposes the connected ChatGPT App tools and runtime widget.

## Security model

- The OpenAI API key remains server-side and is never mounted into untrusted repository code.
- A sandbox receives only a short-lived, run-scoped model capability.
- The broker permits only the configured model and enforces call and output-token budgets.
- Repository commands use validated `cmd` and `args` arrays rather than host shell strings.
- Candidate patches are applied only in a verification workspace; Relyra AI does not modify the connected GitHub repository.
- Run artifacts are session-scoped and downloadable for independent review.

## Current scope

The hackathon release supports public GitHub repositories and Node.js/TypeScript runtimes. Private repositories, Python, authentication, persistent team history, and automatic pull-request creation are future integrations.

## Documentation

- [Architecture](docs/architecture.md)
- [Judge demo story](docs/demo-story.md)
- [Judging guide](docs/judging-guide.md)
- [ChatGPT App](docs/chatgpt-app.md)
- [ResolveOps proof repository](reference-agent/resolveops/README.md)

## Brand

**Relyra AI** combines reliability with the new era of production AI systems.

> Execute the repository. Inspect the evidence. Verify the fix. Decide whether to ship.
