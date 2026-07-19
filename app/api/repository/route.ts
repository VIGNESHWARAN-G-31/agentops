import { demoTarget, inspectRepository } from "../../../lib/execution-engine";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET() {
  try {
    return Response.json(await inspectRepository(demoTarget));
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Repository inspection failed" }, { status: 400 });
  }
}
