import { GoogleGenAI, type Content, type Part } from "@google/genai";
import { AiError, type ChatMessage, type ContentPart, type JsonSchema, type ToolCall, type ToolDefinition } from "./llm-common.js";
import { restoreEmpty, toGeminiSchema } from "./llm-schema.js";

/**
 * Gemini through Vertex AI in an EU region (zadání v3, kap. 4.2). Chosen with
 * LLM_PROVIDER=gemini; needs GEMINI_MODEL, GOOGLE_CLOUD_PROJECT,
 * GOOGLE_CLOUD_LOCATION (e.g. europe-west4) and the service account key in
 * GOOGLE_SERVICE_ACCOUNT_KEY (the JSON, or the JSON in base64). Tiny's chat
 * may use GEMINI_CHAT_MODEL instead of GEMINI_MODEL.
 */

let client: GoogleGenAI | null = null;
let clientKey = "";

export function isEuLocation(location: string): boolean {
  return location === "eu" || location.startsWith("europe-");
}

function config() {
  const model = process.env.GEMINI_MODEL;
  const project = process.env.GOOGLE_CLOUD_PROJECT;
  const location = process.env.GOOGLE_CLOUD_LOCATION;
  const key = process.env.GOOGLE_SERVICE_ACCOUNT_KEY;
  if (!model || !project || !location || !key) {
    throw new AiError("Gemini is not configured (GEMINI_MODEL, GOOGLE_CLOUD_PROJECT, GOOGLE_CLOUD_LOCATION, GOOGLE_SERVICE_ACCOUNT_KEY)", 500);
  }
  if (!isEuLocation(location)) {
    // Pupils' data is processed in the EU only: an EU region or the EU multi-region ("eu").
    throw new AiError(`GOOGLE_CLOUD_LOCATION must be an EU region, not ${location}`, 500);
  }
  return { model, project, location, key };
}

export function parseServiceAccountKey(raw: string): Record<string, unknown> {
  const text = raw.trim().startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8");
  try {
    return JSON.parse(text);
  } catch {
    throw new AiError("GOOGLE_SERVICE_ACCOUNT_KEY is not valid JSON", 500);
  }
}

function genai(): { ai: GoogleGenAI; model: string } {
  const { model, project, location, key } = config();
  const id = `${project}|${location}|${key.length}`;
  if (!client || clientKey !== id) {
    client = new GoogleGenAI({
      vertexai: true,
      project,
      location,
      googleAuthOptions: { credentials: parseServiceAccountKey(key), scopes: ["https://www.googleapis.com/auth/cloud-platform"] },
    });
    clientKey = id;
  }
  return { ai: client, model };
}

function aiError(e: unknown): AiError {
  if (e instanceof AiError) return e;
  const status = (e as { status?: number })?.status;
  if (status === 429) return new AiError("Příliš mnoho požadavků, zkuste to znovu za chvíli.", 429);
  console.error("Gemini error:", e);
  return new AiError(`Gemini: ${geminiReason(e)}`, 502);
}

/**
 * Why Vertex AI refused, in a line the teacher can pass on ("403
 * PERMISSION_DENIED: …", "404 NOT_FOUND: Publisher Model … was not found").
 * Never the key: the SDK's messages carry the API's error, not credentials.
 */
export function geminiReason(e: unknown): string {
  const status = (e as { status?: number })?.status;
  const raw = e instanceof Error ? e.message : String(e ?? "");
  let text = raw;
  try {
    const parsed = JSON.parse(raw.slice(raw.indexOf("{")));
    const err = parsed?.error ?? parsed;
    text = [err?.status, err?.message].filter(Boolean).join(": ") || raw;
  } catch {
    // Not JSON: keep the message as it is.
  }
  return `${status ? `${status} ` : ""}${text}`.replace(/\s+/g, " ").trim().slice(0, 300) || "neznámá chyba";
}

function dataUrl(url: string): { mimeType: string; data: string } | null {
  const m = url.match(/^data:([^;,]+);base64,(.*)$/s);
  return m ? { mimeType: m[1], data: m[2] } : null;
}

/** Our message parts as Gemini parts. Images behind a signed URL are fetched and sent inline. */
export async function toParts(user: string | ContentPart[]): Promise<Part[]> {
  if (typeof user === "string") return [{ text: user }];
  const parts: Part[] = [];
  for (const p of user) {
    if (p.type === "text") parts.push({ text: p.text });
    else if (p.type === "file") {
      const inline = dataUrl(p.file.file_data);
      if (!inline) throw new AiError("File part must be a data URL", 400);
      parts.push({ inlineData: inline });
    } else {
      const inline = dataUrl(p.image_url.url);
      if (inline) {
        parts.push({ inlineData: inline });
      } else {
        const res = await fetch(p.image_url.url);
        if (!res.ok) throw new AiError("Obrázek se nepodařilo načíst.", 400);
        const mimeType = res.headers.get("content-type")?.split(";")[0] || "image/jpeg";
        parts.push({ inlineData: { mimeType, data: Buffer.from(await res.arrayBuffer()).toString("base64") } });
      }
    }
  }
  return parts;
}

export async function structuredCompletion<T>({
  system,
  user,
  schema,
  temperature = 0.4,
  model: override,
}: {
  system: string;
  user: string | ContentPart[];
  schema: JsonSchema;
  temperature?: number;
  /** Another model of the same project, e.g. a smaller one for a quick check. */
  model?: string;
}): Promise<T> {
  const { ai, model: configured } = genai();
  const model = override || configured;
  let text: string | undefined;
  try {
    const res = await ai.models.generateContent({
      model,
      contents: [{ role: "user", parts: await toParts(user) }],
      config: {
        systemInstruction: system,
        temperature,
        responseMimeType: "application/json",
        responseSchema: toGeminiSchema(schema.schema),
      },
    });
    text = res.text;
  } catch (e) {
    throw aiError(e);
  }
  try {
    return restoreEmpty(schema.schema, JSON.parse(text ?? "")) as T;
  } catch {
    throw new AiError("AI returned invalid JSON", 502);
  }
}

/** Speech to text (zadání v3 kap. 5.11): Czech, as spoken, no summary. */
export async function transcribe({ audio, mimeType }: { audio: Buffer; mimeType: string }): Promise<string> {
  const { ai, model } = genai();
  try {
    const res = await ai.models.generateContent({
      model,
      contents: [
        {
          role: "user",
          parts: [
            { inlineData: { mimeType, data: audio.toString("base64") } },
            { text: "Přepiš tuto nahrávku učitele doslovně v češtině. Nic nevynechávej ani neshrnuj, nepřidávej komentáře. Když je nahrávka prázdná nebo nesrozumitelná, vrať prázdný text." },
          ],
        },
      ],
      config: { temperature: 0 },
    });
    return (res.text ?? "").trim();
  } catch (e) {
    throw aiError(e);
  }
}

/**
 * Our chat history as Gemini contents. System messages become the system
 * instruction; tool results answer the calls of the turn before, in one turn.
 */
export function toContents(messages: ChatMessage[]): { system: string; contents: Content[] } {
  const system: string[] = [];
  const contents: Content[] = [];
  const names = new Map<string, string>();
  const push = (role: "user" | "model", part: Part) => {
    const last = contents[contents.length - 1];
    if (last && last.role === role) last.parts!.push(part);
    else contents.push({ role, parts: [part] });
  };
  for (const m of messages) {
    if (m.role === "system") system.push(m.content);
    else if (m.role === "user") push("user", { text: m.content });
    else if (m.role === "assistant") {
      if (m.content) push("model", { text: m.content });
      for (const [i, call] of (m.tool_calls ?? []).entries()) {
        names.set(call.id, call.function.name);
        let args: Record<string, unknown> = {};
        try {
          args = call.function.arguments ? JSON.parse(call.function.arguments) : {};
        } catch {
          args = {};
        }
        push("model", {
          functionCall: { id: call.id, name: call.function.name, args },
          // The first call of a step must carry a signature; when none came back
          // (an older turn, another provider), Google's documented placeholder skips the check.
          ...(call.signature ? { thoughtSignature: call.signature } : i === 0 ? { thoughtSignature: "skip_thought_signature_validator" } : {}),
        });
      }
    } else if (m.role === "tool") {
      let response: Record<string, unknown>;
      try {
        const parsed = JSON.parse(m.content);
        response = parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : { result: parsed };
      } catch {
        response = { result: m.content };
      }
      push("user", { functionResponse: { id: m.tool_call_id, name: names.get(m.tool_call_id) ?? "tool", response } });
    }
  }
  return { system: system.join("\n\n"), contents };
}

export function toFunctionDeclarations(tools: ToolDefinition[]) {
  return tools.map((t) => {
    const params = t.function.parameters as { properties?: Record<string, unknown> };
    const hasParams = params?.properties && Object.keys(params.properties).length > 0;
    return {
      name: t.function.name,
      description: t.function.description,
      ...(hasParams ? { parameters: toGeminiSchema(params) } : {}),
    };
  });
}

export async function chatRound({
  messages,
  tools,
  onText,
  temperature = 0.5,
}: {
  messages: ChatMessage[];
  tools: ToolDefinition[];
  onText: (delta: string) => void;
  temperature?: number;
}): Promise<{ text: string; toolCalls: ToolCall[] }> {
  const { ai, model: main } = genai();
  // Tiny's chat can run on its own model, like OPENAI_CHAT_MODEL.
  const model = process.env.GEMINI_CHAT_MODEL || main;
  const { system, contents } = toContents(messages);
  let text = "";
  const toolCalls: ToolCall[] = [];
  let pendingSignature = "";
  const run = async (model: string) => {
    const stream = await ai.models.generateContentStream({
      model,
      contents,
      config: { systemInstruction: system, temperature, tools: [{ functionDeclarations: toFunctionDeclarations(tools) }] },
    });
    for await (const chunk of stream) {
      for (const part of chunk.candidates?.[0]?.content?.parts ?? []) {
        if (part.text && !part.thought) {
          text += part.text;
          onText(part.text);
        }
        if (part.functionCall?.name) {
          const signature = part.thoughtSignature || pendingSignature;
          pendingSignature = "";
          toolCalls.push({
            id: part.functionCall.id || `call_${toolCalls.length + 1}`,
            name: part.functionCall.name,
            arguments: JSON.stringify(part.functionCall.args ?? {}),
            ...(signature ? { signature } : {}),
          });
        } else if (part.thoughtSignature) {
          // A signature may stream on its own part just before the call it belongs to.
          pendingSignature = part.thoughtSignature;
        }
      }
    }
  };
  try {
    await run(model);
  } catch (e) {
    // GEMINI_CHAT_MODEL may not exist for the project or region (404 NOT_FOUND):
    // Tiny answers on GEMINI_MODEL instead of failing, if nothing streamed yet.
    const status = (e as { status?: number })?.status;
    if (model !== main && status === 404 && !text && !toolCalls.length) {
      console.error(`Gemini chat model ${model} not found, using ${main}:`, geminiReason(e));
      try {
        await run(main);
      } catch (e2) {
        throw aiError(e2);
      }
    } else {
      throw aiError(e);
    }
  }
  return { text, toolCalls };
}
