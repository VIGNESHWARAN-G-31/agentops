import { demoTarget, executeRepository } from "../../../lib/execution-engine";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({})) as { message?: string; url?: string; ref?: string; subdirectory?: string };
    const bundle = await executeRepository({ url: body.url || demoTarget.url, ref: body.ref || demoTarget.ref, subdirectory: body.subdirectory || demoTarget.subdirectory, message: String(body.message || "My delivery is late. Can I get a refund?"), publicBaseUrl: new URL(request.url).origin }, () => undefined);
    return Response.json(bundle);
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Repository execution failed" }, { status: 400 });
  }
}
