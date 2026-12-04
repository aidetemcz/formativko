/**
 * What every model provider shares (zadání v3, kap. 4.2): the error type, the
 * shapes of a structured call and of a chat with tools, and schema helpers.
 * The providers live in llm-openai.ts and llm-gemini.ts; endpoints import
 * llm.ts only.
 */

export class AiError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

export interface JsonSchema {
  name: string;
  schema: Record<string, unknown>;
}

/** A part of a user message: text, an image, or a PDF (as a data URL). */
export type ContentPart =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string } }
  | { type: "file"; file: { filename: string; file_data: string } };

/** Shorthand for an object schema in strict mode: every property required. */
export function objectSchema(properties: Record<string, unknown>): Record<string, unknown> {
  return {
    type: "object",
    properties,
    required: Object.keys(properties),
    additionalProperties: false,
  };
}

export const stringSchema = { type: "string" } as const;

export const stringArraySchema = { type: "array", items: { type: "string" } } as const;

export interface ToolCall {
  id: string;
  name: string;
  arguments: string;
  /** Gemini's thought signature, which must travel back with the call. */
  signature?: string;
}

export type ChatMessage =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string | null; tool_calls?: { id: string; type: "function"; function: { name: string; arguments: string }; signature?: string }[] }
  | { role: "tool"; tool_call_id: string; content: string };

export interface ToolDefinition {
  type: "function";
  function: { name: string; description: string; parameters: Record<string, unknown>; strict?: boolean };
}
