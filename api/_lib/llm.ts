import * as gemini from "./llm-gemini.js";
import * as openai from "./llm-openai.js";
import type { ChatMessage, ContentPart, JsonSchema, ToolCall, ToolDefinition } from "./llm-common.js";

/**
 * The one way the endpoints talk to a language model (zadání v3, kap. 4.2).
 * LLM_PROVIDER picks the provider: `openai` (default until the Gemini project
 * is ready) or `gemini` (Vertex AI in the EU). Both take the same prompts and
 * schemas; pupils reach either only by nickname (src/lib/pseudonym.ts).
 */
export * from "./llm-common.js";

export type LlmProvider = "openai" | "gemini";

export function llmProvider(): LlmProvider {
  return process.env.LLM_PROVIDER === "gemini" ? "gemini" : "openai";
}

export function structuredCompletion<T>(args: {
  system: string;
  user: string | ContentPart[];
  schema: JsonSchema;
  temperature?: number;
  /** A quick check that a smaller, cheaper model handles (OPENAI_SMALL_MODEL, GEMINI_SMALL_MODEL). */
  small?: boolean;
}): Promise<T> {
  const { small, ...rest } = args;
  if (llmProvider() === "gemini") return gemini.structuredCompletion<T>({ ...rest, model: small ? process.env.GEMINI_SMALL_MODEL || undefined : undefined });
  return openai.structuredCompletion<T>({ ...rest, model: small ? process.env.OPENAI_SMALL_MODEL || "gpt-4.1-nano" : undefined });
}

export function chatRound(args: {
  messages: ChatMessage[];
  tools: ToolDefinition[];
  onText: (delta: string) => void;
  temperature?: number;
}): Promise<{ text: string; toolCalls: ToolCall[] }> {
  return llmProvider() === "gemini" ? gemini.chatRound(args) : openai.chatRound(args);
}

/** Speech to text, Czech. The transcript may contain names the teacher spoke; pseudonymise it right away. */
export function transcribe(args: { audio: Buffer; mimeType: string }): Promise<string> {
  return llmProvider() === "gemini" ? gemini.transcribe(args) : openai.transcribe(args);
}
