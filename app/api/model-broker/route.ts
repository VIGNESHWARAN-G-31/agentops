import { consumeRunCapability } from "../../../lib/model-capability";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type ResponsesPayload = {
  output?: Array<{ content?: Array<{ type?: string; text?: string }> }>;
  output_text?: string;
  usage?: { input_tokens?: number; output_tokens?: number; total_tokens?: number };
};

function outputText(payload: ResponsesPayload) {
  if (payload.output_text) return payload.output_text;
  return payload.output?.flatMap((item) => item.content || []).filter((item) => item.type === "output_text").map((item) => item.text || "").join("").trim() || "";
}

export async function POST(request: Request) {
  try {
    const authorization = request.headers.get("authorization") || "";
    const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
    const capability = consumeRunCapability(token);
    const body = await request.json() as { instructions?: string; prompt?: string; maxOutputTokens?: number };
    const maxOutputTokens = Math.min(Math.max(Number(body.maxOutputTokens) || 600, 1), capability.maxOutputTokens);
    const key = process.env.OPENAI_API_KEY;
    if (!key) return Response.json({ error: "OpenAI is not configured on the Relyra AI server" }, { status: 503 });

    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        instructions: String(body.instructions || "Return a concise answer grounded only in the supplied evidence."),
        input: String(body.prompt || ""),
        max_output_tokens: maxOutputTokens,
      }),
    });
    const payload = await response.json() as ResponsesPayload & { error?: { message?: string } };
    if (!response.ok) return Response.json({ error: payload.error?.message || "OpenAI request failed" }, { status: response.status });
    const input = payload.usage?.input_tokens || 0;
    const output = payload.usage?.output_tokens || 0;
    const total = payload.usage?.total_tokens || input + output;
    const cost = (input * 0.15 + output * 0.60) / 1_000_000;
    return Response.json({ runId: capability.runId, model: "gpt-4o-mini", text: outputText(payload), usage: { input, output, total }, cost });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Model broker rejected the request";
    return Response.json({ error: message }, { status: /budget/i.test(message) ? 429 : 401 });
  }
}
