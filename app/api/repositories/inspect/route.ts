import { inspectRepository } from "../../../../lib/execution-engine";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(request: Request) {
  try {
    const body = await request.json() as { url?: string; ref?: string; subdirectory?: string };
    return Response.json(await inspectRepository({ url: String(body.url || ""), ref: body.ref, subdirectory: body.subdirectory }));
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Repository inspection failed" }, { status: 400 });
  }
}
