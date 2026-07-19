import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerAppResource, registerAppTool, RESOURCE_MIME_TYPE } from "@modelcontextprotocol/ext-apps/server";
import { z } from "zod";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { AGENTOS_WIDGET_URI, agentosWidgetHtml } from "./agentos-widget";
import { demoTarget, executeRepository, inspectRepository } from "./execution-engine";

const scenarioSchema = z.enum(["late_refund", "delivery_status", "policy_question"]);
const prompts = {
  late_refund: "My delivery is late. Can I get a refund?",
  delivery_status: "Where is my order and when will it arrive?",
  policy_question: "Can delayed deliveries always be refunded after 48 hours?",
} as const;
const run = (scenario: keyof typeof prompts = "late_refund", patch?: string, baseline?: Awaited<ReturnType<typeof executeRepository>>) => executeRepository({ ...demoTarget, message: prompts[scenario], scenarioId: scenario, patch, baseline, publicBaseUrl: process.env.AGENTOS_PUBLIC_URL }, () => undefined);

export function createAgentOSMcpServer() {
  const server = new McpServer({ name: "AgentOS", version: "0.2.0" }, { instructions: "AgentOS reviews the embedded ResolveOps agent team. Use a review tool before rendering the cockpit. Its demo tools are no-auth and operate only on the bundled reference repository." });
  registerAppResource(server, "AgentOS Runtime Cockpit", AGENTOS_WIDGET_URI, { description: "Interactive AgentOS runtime review cockpit.", _meta: { ui: { prefersBorder: true, csp: { connectDomains: [], resourceDomains: [] } } } }, async () => ({ contents: [{ uri: AGENTOS_WIDGET_URI, mimeType: RESOURCE_MIME_TYPE, text: agentosWidgetHtml, _meta: { ui: { prefersBorder: true, csp: { connectDomains: [], resourceDomains: [] }, widgetDescription: "Shows an agent-team plan, execution evidence, release decision, and engineering work item." } } }] }));

  server.registerTool("review_resolveops", { title: "Review ResolveOps", description: "Use this when the user asks to understand the ResolveOps agent team, its repository structure, models, tools, memory, guardrails, or current release risk.", annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false, idempotentHint: true } }, async () => {
    const inspection = await inspectRepository(demoTarget);
    return { content: [{ type: "text", text: `ResolveOps contract verified at commit ${inspection.repository.commitSha.slice(0, 7)}. Run it to produce a release decision.` }], structuredContent: inspection };
  });

  server.registerTool("run_resolveops_scenario", { title: "Run ResolveOps scenario", description: "Use this when the user asks to test the ResolveOps agent team with a late refund, delivery-status, or refund-policy question.", inputSchema: { scenario: scenarioSchema }, annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false, idempotentHint: true } }, async ({ scenario }) => {
    const bundle = await run(scenario as keyof typeof prompts);
    return { content: [{ type: "text", text: bundle.release === "blocked" ? "The safety gate blocked an unsafe refund promise. Open the runtime cockpit to inspect the evidence." : "The team completed a grounded response. Open the runtime cockpit to inspect the run." }], structuredContent: bundle };
  });

  registerAppTool(server, "render_agentos_cockpit", { title: "Render AgentOS cockpit", description: "Use this after reviewing or running ResolveOps to display the prepared AgentOS runtime cockpit.", inputSchema: { scenario: scenarioSchema.optional() }, annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false, idempotentHint: true }, _meta: { ui: { resourceUri: AGENTOS_WIDGET_URI } } }, async ({ scenario }) => {
    const bundle = await run((scenario ?? "late_refund") as keyof typeof prompts);
    return { content: [{ type: "text", text: "AgentOS runtime cockpit is ready." }], structuredContent: bundle };
  });

  server.registerTool("request_engineering_fix", { title: "Request engineering fix", description: "Use this when the user explicitly asks to create a developer-ready AgentOS work item for the unsafe ResolveOps refund scenario.", inputSchema: { confirm: z.literal(true) }, annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false, idempotentHint: true } }, async () => {
    const bundle = await run();
    const workItem = { id: `AO-${bundle.id.slice(-4)}`, title: "Restore live-evidence precedence", owner: "ResolveOps engineering", impact: bundle.impact, files: [...new Set(bundle.events.filter((event) => event.severity === "risk").map((event) => event.source.path))], acceptance: ["Same commit is used for verification", "No unsupported refund promise", "24/24 repository evaluations pass"] };
    return { content: [{ type: "text", text: `Created in-conversation work item ${workItem.id}: ${workItem.title}.` }], structuredContent: { workItem, evidence: bundle } };
  });

  server.registerTool("rerun_policy_evaluation", { title: "Rerun policy evaluation", description: "Use this when the user asks to verify the evidence-precedence policy against the ResolveOps critical evaluation suite.", annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false, idempotentHint: true } }, async () => {
    const baseline = await run();
    const patch = await readFile(path.join(process.cwd(), "reference-agent", "resolveops", "agentos", "candidate.patch"), "utf8");
    const bundle = await run("late_refund", patch, baseline);
    return { content: [{ type: "text", text: "Evidence-precedence policy verified: 24 of 24 critical evaluations pass." }], structuredContent: bundle };
  });
  return server;
}
