import { AiError, type ChatMessage, type ContentPart, type JsonSchema, type ToolCall, type ToolDefinition } from "./llm-common.js";

/**
 * One structured call to OpenAI: a system prompt, a user message and a JSON
 * schema the answer must follow (zadání kap. 2.1: never free text to parse).
 */
export const AI_MODEL = process.env.OPENAI_MODEL || "gpt-4.1-mini";

export async function structuredCompletion<T>({
  system,
  user,
  schema,
  model,
  temperature = 0.4,
}: {
  system: string;
  user: string | ContentPart[];
  schema: JsonSchema;
  model?: string;
  temperature?: number;
}): Promise<T> {
  const key = process.env.OPENAI_API_KEY;
  if (!key) throw new AiError("OPENAI_API_KEY is not configured", 500);

  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: model || AI_MODEL,
      temperature,
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
      response_format: { type: "json_schema", json_schema: { ...schema, strict: true } },
    }),
  });

  if (!response.ok) {
    if (response.status === 429) throw new AiError("Příliš mnoho požadavků, zkuste to znovu za chvíli.", 429);
    if (response.status === 402) throw new AiError("Nedostatek kreditů pro AI generování.", 402);
    console.error("AI error:", response.status, await response.text());
    throw new AiError("AI gateway error", 502);
  }

  const result = await response.json();
  const message = result.choices?.[0]?.message;
  if (message?.refusal) throw new AiError("Model odpověď odmítl.", 502);
  try {
    return JSON.parse(message?.content ?? "") as T;
  } catch {
    throw new AiError("AI returned invalid JSON", 502);
  }
}

/** Speech to text (zadání v3 kap. 5.11) through the transcription endpoint, Czech. */
export async function transcribe({ audio, mimeType }: { audio: Buffer; mimeType: string }): Promise<string> {
  const key = process.env.OPENAI_API_KEY;
  if (!key) throw new AiError("OPENAI_API_KEY is not configured", 500);
  const ext = mimeType.includes("webm") ? "webm" : mimeType.includes("ogg") ? "ogg" : mimeType.includes("wav") ? "wav" : mimeType.includes("mp4") || mimeType.includes("m4a") ? "m4a" : "mp3";
  const form = new FormData();
  form.append("file", new Blob([new Uint8Array(audio)], { type: mimeType }), `nahravka.${ext}`);
  form.append("model", process.env.OPENAI_TRANSCRIBE_MODEL || "gpt-4o-mini-transcribe");
  form.append("language", "cs");
  const response = await fetch("https://api.openai.com/v1/audio/transcriptions", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}` },
    body: form,
  });
  if (!response.ok) {
    if (response.status === 429) throw new AiError("Příliš mnoho požadavků, zkuste to znovu za chvíli.", 429);
    console.error("Transcription error:", response.status, await response.text());
    throw new AiError("AI gateway error", 502);
  }
  const result = await response.json();
  return String(result.text ?? "").trim();
}

// ─── Chat with tools (TinyBuddy) ─────────────────────────────────────────────

/** OpenAI rejects keys it does not know, such as Gemini's signatures. */
function forOpenAi(m: ChatMessage): ChatMessage {
  if (m.role !== "assistant" || !m.tool_calls) return m;
  return { ...m, tool_calls: m.tool_calls.map(({ id, type, function: fn }) => ({ id, type, function: fn })) };
}

/**
 * One streamed round of a chat with tools. Text arrives through `onText` as it
 * is written; tool calls are collected and returned for the caller to run.
 */
export async function chatRound({
  messages,
  tools,
  onText,
  // Buddy's conversation can run on a stronger model than the structured assistants.
  model = process.env.OPENAI_CHAT_MODEL || AI_MODEL,
  temperature = 0.5,
}: {
  messages: ChatMessage[];
  tools: ToolDefinition[];
  onText: (delta: string) => void;
  model?: string;
  temperature?: number;
}): Promise<{ text: string; toolCalls: ToolCall[] }> {
  const key = process.env.OPENAI_API_KEY;
  if (!key) throw new AiError("OPENAI_API_KEY is not configured", 500);

  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model, temperature, messages: messages.map(forOpenAi), tools, stream: true, parallel_tool_calls: true }),
  });
  if (!response.ok || !response.body) {
    if (response.status === 429) throw new AiError("Příliš mnoho požadavků, zkuste to znovu za chvíli.", 429);
    console.error("AI error:", response.status, await response.text().catch(() => ""));
    throw new AiError("AI gateway error", 502);
  }

  let text = "";
  const calls: ToolCall[] = [];
  const decoder = new TextDecoder();
  const reader = response.body.getReader();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      const data = line.trim().replace(/^data:\s*/, "");
      if (!data || data === "[DONE]" || !line.trim().startsWith("data:")) continue;
      let chunk;
      try {
        chunk = JSON.parse(data);
      } catch {
        continue;
      }
      const delta = chunk.choices?.[0]?.delta;
      if (!delta) continue;
      if (delta.content) {
        text += delta.content;
        onText(delta.content);
      }
      for (const tc of delta.tool_calls ?? []) {
        const call = (calls[tc.index] ??= { id: "", name: "", arguments: "" });
        if (tc.id) call.id = tc.id;
        if (tc.function?.name) call.name += tc.function.name;
        if (tc.function?.arguments) call.arguments += tc.function.arguments;
      }
    }
  }
  return { text, toolCalls: calls.filter(Boolean) };
}
