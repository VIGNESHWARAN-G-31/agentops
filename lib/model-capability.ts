import { createHmac, timingSafeEqual } from "node:crypto";

type Capability = {
  runId: string;
  exp: number;
  maxCalls: number;
  maxOutputTokens: number;
};

const callCounts = new Map<string, number>();

function secret() {
  const value = process.env.AGENTOS_SIGNING_SECRET || process.env.OPENAI_API_KEY;
  if (!value) throw new Error("Server model credentials are not configured");
  return value;
}

function sign(value: string) {
  return createHmac("sha256", secret()).update(value).digest("base64url");
}

export function issueRunCapability(runId: string, maxCalls = 3, maxOutputTokens = 4000) {
  const payload: Capability = { runId, exp: Date.now() + 5 * 60_000, maxCalls, maxOutputTokens };
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${encoded}.${sign(encoded)}`;
}

export function consumeRunCapability(token: string): Capability {
  const [encoded, signature] = token.split(".");
  if (!encoded || !signature) throw new Error("Invalid run capability");
  const expected = sign(encoded);
  const suppliedBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expected);
  if (suppliedBuffer.length !== expectedBuffer.length || !timingSafeEqual(suppliedBuffer, expectedBuffer)) throw new Error("Invalid run capability");
  const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as Capability;
  if (payload.exp < Date.now()) throw new Error("Run capability expired");
  const calls = callCounts.get(token) || 0;
  if (calls >= payload.maxCalls) throw new Error("Model call budget exceeded");
  callCounts.set(token, calls + 1);
  setTimeout(() => callCounts.delete(token), Math.max(1000, payload.exp - Date.now())).unref?.();
  return payload;
}
