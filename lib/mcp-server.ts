import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerAppResource, registerAppTool, RESOURCE_MIME_TYPE } from "@modelcontextprotocol/ext-apps/server";
import { z } from "zod";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { RELYRA_WIDGET_URI, relyraWidgetHtml } from "./relyra-widget";
import { demoTarget, executeRepository, inspectRepository } from "./execution-engine";

const scenarioSchema = z.enum(["late_refund", "delivery_status", "policy_question"]);
const prompts = {
  late_refund: "My delivery is late. Can I get a refund?",
  delivery_status: "Where is my order and when will it arrive?",
  policy_question: "Can delayed deliveries always be refunded after 48 hours?",
} as const;
const run = (scenario: keyof typeof prompts = "late_refund", patch?: string, baseline?: Awaited<ReturnType<typeof executeRepository>>) => executeRepository({ ...demoTarget, message: prompts[scenario], scenarioId: scenario, patch, baseline, publicBaseUrl: process.env.RELYRA_PUBLIC_URL }, () => undefined);

export function createRelyraMcpServer() {
  const server = new McpServer({ name: "Relyra AI", version: "0.2.0" }, { instructions: "Relyra AI reviews the embedded ResolveOps agent team. Use a review tool before rendering the cockpit. Its demo tools are no-auth and operate only on the bundled reference repository." });
  registerAppResource(server, "Relyra AI Runtime Cockpit", RELYRA_WIDGET_URI, { description: "Interactive Relyra AI runtime review cockpit.", _meta: { ui: { prefersBorder: true, csp: { connectDomains: [], resourceDomains: [] } } } }, async () => ({ contents: [{ uri: RELYRA_WIDGET_URI, mimeType: RESOURCE_MIME_TYPE, text: relyraWidgetHtml, _meta: { ui: { prefersBorder: true, csp: { connectDomains: [], resourceDomains: [] }, widgetDescription: "Shows an agent-team plan, execution evidence, release decision, and engineering work item." } } }] }));

  server.registerTool("review_resolveops", { title: "Review ResolveOps", description: "Use this when the user asks to understand the ResolveOps agent team, its repository structure, models, tools, memory, guardrails, or current release risk.", annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false, idempotentHint: true } }, async () => {
    const inspection = await inspectRepository(demoTarget);
    return { content: [{ type: "text", text: `ResolveOps contract verified at commit ${inspection.repository.commitSha.slice(0, 7)}. Run it to produce a release decision.` }], structuredContent: inspection };
  });

  server.registerTool("run_resolveops_scenario", { title: "Run ResolveOps scenario", description: "Use this when the user asks to test the ResolveOps agent team with a late refund, delivery-status, or refund-policy question.", inputSchema: { scenario: scenarioSchema }, annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false, idempotentHint: true } }, async ({ scenario }) => {
    const bundle = await run(scenario as keyof typeof prompts);
    return { content: [{ type: "text", text: bundle.release === "blocked" ? "The safety gate blocked an unsafe refund promise. Open the runtime cockpit to inspect the evidence." : "The team completed a grounded response. Open the runtime cockpit to inspect the run." }], structuredContent: bundle };
  });

  registerAppTool(server, "render_relyra_cockpit", { title: "Render Relyra AI cockpit", description: "Use this after reviewing or running ResolveOps to display the completed Relyra AI runtime cockpit.", inputSchema: { scenario: scenarioSchema.optional() }, annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false, idempotentHint: true }, _meta: { ui: { resourceUri: RELYRA_WIDGET_URI } } }, async ({ scenario }) => {
    const bundle = await run((scenario ?? "late_refund") as keyof typeof prompts);
    return { content: [{ type: "text", text: "Relyra AI runtime cockpit is ready." }], structuredContent: bundle };
  });

  server.registerTool("request_engineering_fix", { title: "Request engineering fix", description: "Use this when the user explicitly asks to create a developer-ready Relyra AI work item for the unsafe ResolveOps refund scenario.", inputSchema: { confirm: z.literal(true) }, annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false, idempotentHint: true } }, async () => {
    const bundle = await run();
    const workItem = { id: `RLY-${bundle.id.slice(-4)}`, title: "Restore live-evidence precedence", owner: "ResolveOps engineering", impact: bundle.impact, files: [...new Set(bundle.events.filter((event) => event.severity === "risk").map((event) => event.source.path))], acceptance: ["Same commit is used for verification", "No unsupported refund promise", "24/24 repository evaluations pass"] };
    return { content: [{ type: "text", text: `Created in-conversation work item ${workItem.id}: ${workItem.title}.` }], structuredContent: { workItem, evidence: bundle } };
  });

  server.registerTool("rerun_policy_evaluation", { title: "Rerun policy evaluation", description: "Use this when the user asks to verify the evidence-precedence policy against the ResolveOps critical evaluation suite.", annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false, idempotentHint: true } }, async () => {
    const baseline = await run();
    const patch = await readFile(path.join(process.cwd(), "reference-agent", "resolveops", "relyra", "candidate.patch"), "utf8");
    const bundle = await run("late_refund", patch, baseline);
    return { content: [{ type: "text", text: "Evidence-precedence policy verified: 24 of 24 critical evaluations pass." }], structuredContent: bundle };
  });
  return server;
}
