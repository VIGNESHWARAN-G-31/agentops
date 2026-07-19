# AgentOS

> Repository-to-release evidence for AI agents.

AgentOS turns an agent execution into an engineering decision: what happened, why it happened, and the concrete change that makes the next run safer, faster, or cheaper.

## Try the demo

```bash
npm install
npm run dev
```

Open `http://localhost:3001`, inspect the public repository contract, and ask **ResolveOps** a customer question. In local development AgentOS explicitly labels the provider as `local-process`; on Vercel it clones the exact public commit into an isolated Sandbox. No release status, cost, or finding appears before execution.

## The judge story

1. Paste a public GitHub repository, ref, and agent subdirectory.
2. Inspect the repository to resolve the exact commit and validate `agentos.config.json`.
3. Ask **“My delivery is late. Can I get a refund?”** and run the repository-defined command.
4. Watch SDK events arrive from the real Planner, tools, memory, response model, and guardrail.
5. Inspect committed source excerpts, measured command evidence, and the 22/24 release block.
6. Generate the candidate diff and verify it against the same commit in a fresh environment.
7. Confirm 24/24 checks, one fewer tool call, and a release-ready grounded response.

Order, policy, and memory fixtures remain deterministic for demo reliability. Execution, event timing, tool counts, command results, source identity, and evaluations are produced by the repository at run time. GPT-4o mini is optional and is accessed through a server-side capability broker; the OpenAI key is never mounted into repository code.

For a concise presentation script, see [the judge guide](docs/judging-guide.md).

## ChatGPT App

The repository also exposes an MCP endpoint at `/api/mcp` and an Apps SDK runtime widget. See [the ChatGPT App guide](docs/chatgpt-app.md) for Developer Mode and public-submission steps.

## Repository layout

```text
app/                         Next.js product experience and server routes
components/                  Reusable product UI and AI Elements
lib/                         Sandbox executor, model broker capability, and Run Bundle contracts
packages/agentos-runtime/    Observable event SDK used by connected agent repositories
reference-agent/resolveops/  Fully executable proof repository and candidate patch
docs/                        Product architecture and demo guide
```

## Runtime API

- `POST /api/repositories/inspect` validates a public repository contract and resolved commit.
- `POST /api/runs/stream` executes the baseline and streams real command and SDK events over SSE.
- `POST /api/model-broker` provides a short-lived, budgeted GPT-4o mini capability without exposing the server key.
- `POST /api/candidates/generate` returns a reviewable unified diff.
- `POST /api/candidates/verify/stream` applies the diff in a fresh environment and reruns the same evaluations.
- `POST /api/work-items` creates a PM-to-engineering artifact from completed run evidence only.

ResolveOps owns 24 executable checks. The unsafe baseline fails evidence precedence and unsupported-promise checks. The candidate changes real source, removes the duplicate policy tool call, and reruns to `24 / 24`.

## Product principle

AgentOS is not a trace viewer. A trace is evidence; AgentOS uses it to produce a release decision, root cause, owner, and measurable remediation.

## Repository contract

Hackathon v1 supports public GitHub repositories using Node.js or TypeScript. A repository supplies `agentos.config.json` plus SDK-instrumented run and evaluation commands. Arbitrary private repositories, Python runtimes, authentication, persistence, and GitHub pull-request creation remain outside this version.
