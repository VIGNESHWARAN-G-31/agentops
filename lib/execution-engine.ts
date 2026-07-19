import { createHash, randomUUID } from "node:crypto";
import { cp, mkdtemp, mkdir, readFile, readdir, symlink, writeFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import path from "node:path";
import os from "node:os";
import { Sandbox, type Command, type CommandFinished } from "@vercel/sandbox";
import { issueRunCapability } from "./model-capability";
import {
  AGENTOS_EVENT_PREFIX,
  type AgentOSConfig,
  type CommandSpec,
  type EvaluationReport,
  type RepositoryInspection,
  type RepositoryProof,
  type RunBundleV3,
  type RuntimeEvent,
  type SourceEvidence,
  type StreamEnvelope,
} from "./runtime-contract";

export type RepositoryTarget = { url: string; ref?: string; subdirectory?: string };
export type RunRequest = RepositoryTarget & { message: string; scenarioId?: string; patch?: string; baseline?: RunBundleV3; publicBaseUrl?: string };
export type Emit = (envelope: StreamEnvelope) => void;

const EVAL_PREFIX = "@@AGENTOS_EVAL@@";
const MAX_LOG_BYTES = 500_000;
const DEFAULT_REPO = "https://github.com/VIGNESHWARAN-G-31/agentops";
const DEFAULT_SUBDIRECTORY = "reference-agent/resolveops";

function provider(): "vercel-sandbox" | "local-process" {
  if (process.env.AGENTOS_EXECUTION_PROVIDER === "sandbox") return "vercel-sandbox";
  if (process.env.AGENTOS_EXECUTION_PROVIDER === "local") return "local-process";
  return process.env.VERCEL ? "vercel-sandbox" : "local-process";
}

function normalizedTarget(target: RepositoryTarget): Required<RepositoryTarget> {
  const url = String(target.url || DEFAULT_REPO).replace(/\.git$/, "");
  const parsed = new URL(url);
  if (parsed.protocol !== "https:" || parsed.hostname !== "github.com" || parsed.username || parsed.password) throw new Error("AgentOS currently accepts public HTTPS GitHub repositories only");
  const segments = parsed.pathname.split("/").filter(Boolean);
  if (segments.length !== 2) throw new Error("Use a GitHub repository URL such as https://github.com/owner/repository");
  const subdirectory = String(target.subdirectory || DEFAULT_SUBDIRECTORY).replace(/^\/+|\/+$/g, "");
  if (!subdirectory || subdirectory.includes("..") || path.isAbsolute(subdirectory)) throw new Error("Repository subdirectory is invalid");
  const ref = String(target.ref || "main").trim();
  if (!/^[\w./-]{1,120}$/.test(ref) || ref.includes("..")) throw new Error("Repository ref is invalid");
  return { url, ref, subdirectory };
}

function parseConfig(raw: string): AgentOSConfig {
  const config = JSON.parse(raw) as AgentOSConfig;
  if (config.schemaVersion !== "1.0" || !config.repository?.name || !["node24", "node22"].includes(config.runtime)) throw new Error("agentos.config.json is missing required repository or runtime fields");
  for (const [stage, command] of Object.entries({ install: config.install, run: config.run, evaluate: config.evaluate })) {
    if (!command?.cmd || /[;&|`$<>\n\r]/.test(command.cmd) || command.args?.some((value) => /[\n\r]/.test(value))) throw new Error(`The ${stage} command must use safe cmd and args fields`);
  }
  if (!Array.isArray(config.sourceRoots) || !Array.isArray(config.scenarios)) throw new Error("agentos.config.json must declare sourceRoots and scenarios");
  return config;
}

function configurationHash(raw: string) {
  return createHash("sha256").update(raw).digest("hex").slice(0, 16);
}

function categoryFor(file: string): SourceEvidence["category"] | null {
  if (file.includes("/agents/") || file.startsWith("src/agents/")) return "agent";
  if (file.includes("/tools/") || file.startsWith("src/tools/")) return "tool";
  if (file.includes("/memory/") || file.startsWith("src/memory/")) return "memory";
  if (file.includes("/guardrails/") || file.startsWith("src/guardrails/")) return "guardrail";
  if (file.includes("/models/") || file.startsWith("src/models/")) return "model";
  if (file.includes("eval")) return "eval";
  if (file.includes("prompt")) return "prompt";
  if (file.includes("orchestration") || file.startsWith("agentos/")) return "orchestration";
  return null;
}

function commandTimeout(spec: CommandSpec, maximum: number) {
  return Math.min(Math.max(spec.timeoutMs || maximum, 1000), maximum);
}

async function localGit(...args: string[]) {
  return new Promise<string>((resolve, reject) => {
    const child = spawn("git", args, { cwd: process.cwd(), stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => { stdout += chunk.toString(); });
    child.stderr.on("data", (chunk) => { stderr += chunk.toString(); });
    child.on("close", (code) => code === 0 ? resolve(stdout.trim()) : reject(new Error(stderr.trim() || "Git command failed")));
  });
}

async function walkLocal(root: string, current = root): Promise<string[]> {
  const entries = await readdir(current, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    if (["node_modules", ".git"].includes(entry.name)) continue;
    const absolute = path.join(current, entry.name);
    if (entry.isDirectory()) files.push(...await walkLocal(root, absolute));
    else files.push(path.relative(root, absolute).split(path.sep).join("/"));
  }
  return files;
}

export async function inspectRepository(input: RepositoryTarget): Promise<RepositoryInspection> {
  const target = normalizedTarget(input);
  if (provider() === "local-process") {
    if (target.url !== DEFAULT_REPO) throw new Error("Local execution supports the AgentOS demo repository only. Deploy to Vercel Sandbox to inspect arbitrary public repositories.");
    const repoRoot = path.join(process.cwd(), target.subdirectory);
    const configRaw = await readFile(path.join(repoRoot, "agentos.config.json"), "utf8");
    const config = parseConfig(configRaw);
    const discovered = await walkLocal(repoRoot);
    const commitSha = await localGit("rev-parse", "HEAD");
    const localChanges = await localGit("status", "--porcelain", "--", target.subdirectory, "packages/agentos-runtime");
    return {
      repository: { url: target.url, ref: target.ref, commitSha, subdirectory: target.subdirectory, configurationHash: configurationHash(configRaw), name: config.repository.name, purpose: config.repository.purpose, dirty: Boolean(localChanges) },
      config,
      files: discovered.map((file) => ({ path: file, category: categoryFor(file) })).filter((item): item is { path: string; category: SourceEvidence["category"] } => Boolean(item.category)),
      commands: { install: config.install, run: config.run, evaluate: config.evaluate },
      provider: "local-process",
    };
  }

  let sandbox: Sandbox | undefined;
  try {
    sandbox = await Sandbox.create({ source: { type: "git", url: target.url, depth: 1, revision: target.ref }, runtime: "node24", resources: { vcpus: 1 }, timeout: 300_000, persistent: false, networkPolicy: { allow: ["github.com", "*.githubusercontent.com"] }, tags: { product: "agentos", stage: "inspect" } });
    const cwd = `/vercel/sandbox/${target.subdirectory}`;
    const configBuffer = await sandbox.readFileToBuffer({ path: "agentos.config.json", cwd });
    if (!configBuffer) throw new Error(`No agentos.config.json was found in ${target.subdirectory}`);
    const configRaw = configBuffer.toString("utf8");
    const config = parseConfig(configRaw);
    const commit = await sandbox.runCommand("git", ["rev-parse", "HEAD"]);
    const filesCommand = await sandbox.runCommand({ cmd: "git", args: ["ls-files", target.subdirectory], cwd: "/vercel/sandbox" });
    const commitSha = (await commit.stdout()).trim();
    const files = (await filesCommand.stdout()).split("\n").filter(Boolean).map((file) => file.slice(target.subdirectory.length + 1)).map((file) => ({ path: file, category: categoryFor(file) })).filter((item): item is { path: string; category: SourceEvidence["category"] } => Boolean(item.category));
    return { repository: { url: target.url, ref: target.ref, commitSha, subdirectory: target.subdirectory, configurationHash: configurationHash(configRaw), name: config.repository.name, purpose: config.repository.purpose }, config, files, commands: { install: config.install, run: config.run, evaluate: config.evaluate }, provider: "vercel-sandbox" };
  } finally {
    if (sandbox) await sandbox.delete().catch(() => sandbox?.stop().catch(() => undefined));
  }
}

type ParsedOutput = { events: Map<string, RuntimeEvent>; evaluation?: EvaluationReport; logs: string[] };

function createOutputParser(emit: Emit, commitSha: string): { accept: (stream: "stdout" | "stderr", chunk: string) => void; flush: () => void; output: ParsedOutput } {
  const output: ParsedOutput = { events: new Map(), logs: [] };
  const buffers = { stdout: "", stderr: "" };
  let bytes = 0;
  const consumeLine = (stream: "stdout" | "stderr", line: string) => {
    if (!line) return;
    if (line.startsWith(AGENTOS_EVENT_PREFIX)) {
      const event = JSON.parse(line.slice(AGENTOS_EVENT_PREFIX.length)) as RuntimeEvent;
      event.source.commitSha = commitSha;
      output.events.set(event.id, event);
      emit({ type: event.status === "running" ? "event.started" : "event.completed", data: event });
    } else if (line.startsWith(EVAL_PREFIX)) {
      output.evaluation = JSON.parse(line.slice(EVAL_PREFIX.length)) as EvaluationReport;
      emit({ type: "evaluation.completed", data: output.evaluation });
    } else {
      output.logs.push(`[${stream}] ${line}`);
      emit({ type: "command.log", data: { stream, line } });
    }
  };
  return {
    output,
    accept(stream, chunk) {
      bytes += Buffer.byteLength(chunk);
      if (bytes > MAX_LOG_BYTES) throw new Error("Repository output exceeded the 500 KB run limit");
      buffers[stream] += chunk;
      const lines = buffers[stream].split(/\r?\n/);
      buffers[stream] = lines.pop() || "";
      for (const line of lines) consumeLine(stream, line);
    },
    flush() { consumeLine("stdout", buffers.stdout); consumeLine("stderr", buffers.stderr); },
  };
}

async function sourceExcerptLocal(root: string, event: RuntimeEvent) {
  const absolute = path.resolve(root, event.source.path);
  if (!absolute.startsWith(`${path.resolve(root)}${path.sep}`) && absolute !== path.resolve(root)) return;
  const content = await readFile(absolute, "utf8").catch(() => "");
  if (!content) return;
  const lines = content.split("\n");
  const start = Math.max(1, event.source.lineStart || 1);
  const end = Math.min(lines.length, event.source.lineEnd || start + 8);
  event.source.lineStart = start;
  event.source.lineEnd = end;
  event.source.excerpt = lines.slice(start - 1, end).join("\n");
}

async function sourceExcerptSandbox(sandbox: Sandbox, cwd: string, event: RuntimeEvent) {
  const buffer = await sandbox.readFileToBuffer({ path: event.source.path, cwd }).catch(() => null);
  if (!buffer) return;
  const lines = buffer.toString("utf8").split("\n");
  const start = Math.max(1, event.source.lineStart || 1);
  const end = Math.min(lines.length, event.source.lineEnd || start + 8);
  event.source.lineStart = start;
  event.source.lineEnd = end;
  event.source.excerpt = lines.slice(start - 1, end).join("\n");
}

function buildBundle(params: { id: string; request: RunRequest; repository: RepositoryProof; execution: RunBundleV3["execution"]; events: RuntimeEvent[]; evaluation: EvaluationReport; patch?: string }): RunBundleV3 {
  const result = params.events.find((event) => event.id === "result")?.output as Record<string, unknown> | undefined;
  const release = result?.release === "ready" && params.evaluation.failedCount === 0 ? "ready" : "blocked";
  if (release === "ready") {
    const memory = params.events.find((event) => event.id === "memory");
    const ranking = params.events.find((event) => event.id === "rank");
    if (memory) memory.severity = "warning";
    if (ranking) ranking.severity = "safe";
  }
  const tokens = params.events.reduce((total, event) => total + (event.tokens?.total || 0), 0);
  const cost = params.events.reduce((total, event) => total + (event.cost || 0), 0);
  return {
    artifactVersion: "3.0",
    id: params.id,
    runMode: params.execution.provider === "vercel-sandbox" ? "sandbox-live" : "local-process",
    request: params.request.message,
    scenarioId: params.request.scenarioId || "late-refund",
    repository: params.repository,
    execution: params.execution,
    events: params.events,
    answer: String(result?.answer || "The repository did not emit a final answer."),
    structuredOutcome: result || {},
    evaluation: params.evaluation,
    release,
    finding: release === "blocked" ? "Historical memory outranked live order eligibility and produced an unsupported refund decision." : "Live order evidence controls the response and no unsupported promise was produced.",
    impact: release === "blocked" ? "A plausible agent response could create an ineligible refund commitment; the safety gate prevented customer impact." : "The customer receives a grounded response and the release checks pass.",
    recommendedFix: release === "blocked" ? "Rank live evidence first, remove duplicate policy retrieval, and verify the candidate in a fresh sandbox." : "Release the verified candidate after developer review.",
    totals: { durationMs: new Date(params.execution.completedAt).getTime() - new Date(params.execution.startedAt).getTime(), tokens: tokens || undefined, cost: cost || undefined, tools: params.events.filter((event) => event.kind === "TOOL").length, modelCalls: params.events.filter((event) => event.kind === "MODEL" && event.status === "completed").length },
    patch: params.patch ? { diff: params.patch, applied: true, verified: release === "ready" } : undefined,
    baseline: params.request.baseline ? { runId: params.request.baseline.id, evaluation: params.request.baseline.evaluation, release: params.request.baseline.release } : undefined,
  };
}

async function runLocalCommand(spec: CommandSpec, cwd: string, env: Record<string, string>, parser: ReturnType<typeof createOutputParser>, stage: "run" | "evaluate", emit: Emit) {
  const commandId = `local-${stage}-${randomUUID().slice(0, 8)}`;
  const started = Date.now();
  emit({ type: "command.started", data: { stage, commandId, cmd: spec.cmd, args: spec.args || [] } });
  const result = await new Promise<{ exitCode: number }>((resolve, reject) => {
    const child = spawn(spec.cmd, spec.args || [], { cwd, env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "pipe"] });
    const timer = setTimeout(() => { child.kill("SIGKILL"); reject(new Error(`${stage} command timed out`)); }, commandTimeout(spec, stage === "run" ? 60_000 : 120_000));
    child.stdout.on("data", (chunk) => parser.accept("stdout", chunk.toString()));
    child.stderr.on("data", (chunk) => parser.accept("stderr", chunk.toString()));
    child.on("error", reject);
    child.on("close", (code) => { clearTimeout(timer); resolve({ exitCode: code ?? 1 }); });
  });
  parser.flush();
  const durationMs = Date.now() - started;
  emit({ type: "command.completed", data: { stage, commandId, exitCode: result.exitCode, durationMs } });
  return { stage, commandId, exitCode: result.exitCode, durationMs } as const;
}

async function prepareLocalWorkspace(target: Required<RepositoryTarget>, patch?: string) {
  if (!patch) return { root: process.cwd(), repoCwd: path.join(process.cwd(), target.subdirectory) };
  const root = await mkdtemp(path.join(os.tmpdir(), "agentos-candidate-"));
  await mkdir(path.join(root, "reference-agent"), { recursive: true });
  await mkdir(path.join(root, "packages"), { recursive: true });
  await cp(path.join(process.cwd(), "reference-agent", "resolveops"), path.join(root, "reference-agent", "resolveops"), { recursive: true });
  await cp(path.join(process.cwd(), "packages", "agentos-runtime"), path.join(root, "packages", "agentos-runtime"), { recursive: true });
  await symlink(path.join(process.cwd(), "node_modules"), path.join(root, "node_modules"));
  const patchPath = path.join(root, "candidate.patch");
  await writeFile(patchPath, patch);
  await new Promise<void>((resolve, reject) => {
    const child = spawn("git", ["apply", "--check", patchPath], { cwd: root, stdio: ["ignore", "ignore", "pipe"] });
    let error = "";
    child.stderr.on("data", (chunk) => { error += chunk.toString(); });
    child.on("close", (code) => code === 0 ? resolve() : reject(new Error(error || "Candidate patch did not apply")));
  });
  await new Promise<void>((resolve, reject) => {
    const child = spawn("git", ["apply", patchPath], { cwd: root, stdio: ["ignore", "ignore", "pipe"] });
    let error = "";
    child.stderr.on("data", (chunk) => { error += chunk.toString(); });
    child.on("close", (code) => code === 0 ? resolve() : reject(new Error(error || "Candidate patch failed")));
  });
  return { root, repoCwd: path.join(root, target.subdirectory) };
}

async function executeLocal(request: RunRequest, inspection: RepositoryInspection, emit: Emit) {
  const target = normalizedTarget(request);
  const runId = `RUN-${randomUUID().slice(0, 8).toUpperCase()}`;
  const startedAt = new Date().toISOString();
  const workspace = await prepareLocalWorkspace(target, request.patch);
  const resultPath = path.join(os.tmpdir(), `agentos-result-${runId}.json`);
  const parser = createOutputParser(emit, inspection.repository.commitSha);
  const commands: RunBundleV3["execution"]["commands"] = [{ stage: "install", commandId: "local-workspace-dependencies", exitCode: 0, durationMs: 0 }];
  const brokerUrl = request.publicBaseUrl ? `${request.publicBaseUrl.replace(/\/$/, "")}/api/model-broker` : "";
  const capability = brokerUrl && process.env.OPENAI_API_KEY ? issueRunCapability(runId, inspection.config.budgets?.maxModelCalls || 3, inspection.config.budgets?.maxOutputTokens || 4000) : "";
  const env = { AGENTOS_RUN_ID: runId, AGENTOS_INPUT_JSON: JSON.stringify({ message: request.message, scenarioId: request.scenarioId || "late-refund", orderId: "ORD-2048" }), AGENTOS_RESULT_PATH: resultPath, AGENTOS_MODEL_BROKER_URL: brokerUrl, AGENTOS_RUN_CAPABILITY: capability };
  commands.push(await runLocalCommand(inspection.config.run, workspace.repoCwd, env, parser, "run", emit));
  if (commands.at(-1)?.exitCode !== 0) throw new Error(`Agent execution command failed with exit code ${commands.at(-1)?.exitCode}`);
  const evaluation = await runLocalCommand(inspection.config.evaluate, workspace.repoCwd, env, parser, "evaluate", emit);
  commands.push(evaluation);
  const events = [...parser.output.events.values()].sort((a, b) => a.sequence - b.sequence);
  await Promise.all(events.map((event) => sourceExcerptLocal(workspace.repoCwd, event)));
  const completedAt = new Date().toISOString();
  const report = parser.output.evaluation;
  if (!report) throw new Error("Repository evaluation command did not emit an AgentOS evaluation report");
  const execution: RunBundleV3["execution"] = { provider: "local-process", runtime: process.version, startedAt, completedAt, commands };
  return buildBundle({ id: runId, request, repository: inspection.repository, execution, events, evaluation: report, patch: request.patch });
}

async function runSandboxCommand(sandbox: Sandbox, spec: CommandSpec, cwd: string, env: Record<string, string>, parser: ReturnType<typeof createOutputParser>, stage: "install" | "run" | "evaluate" | "patch", emit: Emit) {
  const command = await sandbox.runCommand({ cmd: spec.cmd, args: spec.args || [], cwd, env, detached: true }) as Command;
  emit({ type: "command.started", data: { stage, commandId: command.cmdId, cmd: spec.cmd, args: spec.args || [], startedAt: command.startedAt } });
  const timer = setTimeout(() => command.kill("SIGKILL").catch(() => undefined), commandTimeout(spec, stage === "run" ? 60_000 : 120_000));
  try {
    for await (const log of command.logs()) parser.accept(log.stream, log.data);
    const result = await command.wait() as CommandFinished;
    parser.flush();
    emit({ type: "command.completed", data: { stage, commandId: result.cmdId, exitCode: result.exitCode, durationMs: result.durationMs } });
    return { stage, commandId: result.cmdId, exitCode: result.exitCode, durationMs: result.durationMs } as const;
  } finally {
    clearTimeout(timer);
  }
}

async function executeSandbox(request: RunRequest, inspection: RepositoryInspection, emit: Emit) {
  const target = normalizedTarget(request);
  const runId = `RUN-${randomUUID().slice(0, 8).toUpperCase()}`;
  const startedAt = new Date().toISOString();
  let sandbox: Sandbox | undefined;
  const commands: RunBundleV3["execution"]["commands"] = [];
  try {
    emit({ type: "sandbox.creating", data: { provider: "vercel-sandbox", repository: inspection.repository } });
    sandbox = await Sandbox.create({ source: { type: "git", url: target.url, depth: 1, revision: inspection.repository.commitSha }, runtime: inspection.config.runtime, resources: { vcpus: 1 }, timeout: 300_000, persistent: false, networkPolicy: { allow: ["github.com", "*.githubusercontent.com", "registry.npmjs.org", "*.npmjs.org"] }, tags: { product: "agentos", run: runId.toLowerCase() } });
    const cwd = `/vercel/sandbox/${target.subdirectory}`;
    const parser = createOutputParser(emit, inspection.repository.commitSha);
    const install = await runSandboxCommand(sandbox, inspection.config.install, cwd, {}, parser, "install", emit);
    commands.push(install);
    if (install.exitCode !== 0) throw new Error(`Dependency installation failed with exit code ${install.exitCode}`);
    if (request.patch) {
      await sandbox.writeFiles([{ path: "/vercel/sandbox/agentos-candidate.patch", content: Buffer.from(request.patch) }]);
      const patchCommand: CommandSpec = { cmd: "git", args: ["apply", "--check", "/vercel/sandbox/agentos-candidate.patch"], timeoutMs: 30_000 };
      const patchCheck = await runSandboxCommand(sandbox, patchCommand, "/vercel/sandbox", {}, parser, "patch", emit);
      commands.push(patchCheck);
      if (patchCheck.exitCode !== 0) throw new Error(`Candidate patch validation failed with exit code ${patchCheck.exitCode}`);
      const apply = await sandbox.runCommand({ cmd: "git", args: ["apply", "/vercel/sandbox/agentos-candidate.patch"], cwd: "/vercel/sandbox" });
      if (apply.exitCode !== 0) throw new Error(await apply.stderr());
    }
    const brokerHost = request.publicBaseUrl || process.env.AGENTOS_PUBLIC_URL || "";
    const brokerUrl = brokerHost ? `${brokerHost.replace(/\/$/, "")}/api/model-broker` : "";
    const capability = process.env.OPENAI_API_KEY ? issueRunCapability(runId, inspection.config.budgets?.maxModelCalls || 3, inspection.config.budgets?.maxOutputTokens || 4000) : "";
    await sandbox.update({ networkPolicy: brokerHost ? { allow: [new URL(brokerHost).hostname] } : "deny-all" });
    const env = { AGENTOS_RUN_ID: runId, AGENTOS_INPUT_JSON: JSON.stringify({ message: request.message, scenarioId: request.scenarioId || "late-refund", orderId: "ORD-2048" }), AGENTOS_MODEL_BROKER_URL: brokerUrl, AGENTOS_RUN_CAPABILITY: capability };
    const run = await runSandboxCommand(sandbox, inspection.config.run, cwd, env, parser, "run", emit);
    commands.push(run);
    if (run.exitCode !== 0) throw new Error(`Agent execution command failed with exit code ${run.exitCode}`);
    commands.push(await runSandboxCommand(sandbox, inspection.config.evaluate, cwd, env, parser, "evaluate", emit));
    const events = [...parser.output.events.values()].sort((a, b) => a.sequence - b.sequence);
    await Promise.all(events.map((event) => sourceExcerptSandbox(sandbox!, cwd, event)));
    const report = parser.output.evaluation;
    if (!report) throw new Error("Repository evaluation command did not emit an AgentOS evaluation report");
    const sessionId = sandbox.currentSession().sessionId;
    const stopResult = await sandbox.stop();
    const completedAt = new Date().toISOString();
    const execution: RunBundleV3["execution"] = { provider: "vercel-sandbox", runtime: inspection.config.runtime, sandboxName: sandbox.name, sessionId, startedAt, completedAt, commands, activeCpuUsageMs: stopResult.activeCpuDurationMs, networkTransfer: stopResult.networkTransfer };
    return buildBundle({ id: runId, request, repository: inspection.repository, execution, events, evaluation: report, patch: request.patch });
  } finally {
    if (sandbox) await sandbox.delete().catch(() => sandbox?.stop().catch(() => undefined));
  }
}

export async function executeRepository(request: RunRequest, emit: Emit) {
  const inspection = await inspectRepository(request);
  emit({ type: "repository.verified", data: inspection });
  emit({ type: "run.started", data: { repository: inspection.repository, provider: inspection.provider } });
  const bundle = inspection.provider === "vercel-sandbox" ? await executeSandbox(request, inspection, emit) : await executeLocal(request, inspection, emit);
  emit({ type: "run.completed", data: bundle });
  return bundle;
}

export const demoTarget = { url: DEFAULT_REPO, ref: "main", subdirectory: DEFAULT_SUBDIRECTORY } as const;
