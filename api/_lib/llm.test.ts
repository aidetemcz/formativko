// @vitest-environment node
/**
 * The model adapter (zadání v3, kap. 4.2): OpenAI stays the default, Gemini
 * is picked with LLM_PROVIDER=gemini and gets the same prompts, schemas, tools
 * and images, translated to what Vertex AI accepts.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const generateContent = vi.fn();
const generateContentStream = vi.fn();
const constructed: unknown[] = [];

vi.mock("@google/genai", () => ({
  GoogleGenAI: class {
    models = { generateContent, generateContentStream };
    constructor(options: unknown) {
      constructed.push(options);
    }
  },
}));

import { BUDDY_TOOLS } from "./buddy.js";
import { chatRound, llmProvider, structuredCompletion } from "./llm.js";
import { toContents, toFunctionDeclarations, toParts } from "./llm-gemini.js";
import { restoreEmpty, toGeminiSchema } from "./llm-schema.js";
import * as prompts from "./prompts.js";
import type { JsonSchema } from "./llm.js";

const GEMINI_ENV = {
  LLM_PROVIDER: "gemini",
  GEMINI_MODEL: "gemini-test",
  GOOGLE_CLOUD_PROJECT: "formativko",
  GOOGLE_CLOUD_LOCATION: "europe-west4",
  GOOGLE_SERVICE_ACCOUNT_KEY: JSON.stringify({ type: "service_account", client_email: "x@y", private_key: "k" }),
};

const saved = { ...process.env };
beforeEach(() => {
  generateContent.mockReset();
  generateContentStream.mockReset();
});
afterEach(() => {
  process.env = { ...saved };
  vi.unstubAllGlobals();
});

describe("schemas for Gemini", () => {
  const schemas = Object.values(prompts).filter(
    (v): v is JsonSchema => !!v && typeof v === "object" && "name" in v && "schema" in v,
  );

  it("converts every prompt schema and every Tiny tool", () => {
    expect(schemas.length).toBeGreaterThanOrEqual(6);
    const all = JSON.stringify([...schemas.map((s) => toGeminiSchema(s.schema)), ...toFunctionDeclarations(BUDDY_TOOLS)]);
    expect(all).not.toContain("additionalProperties");
    expect(all).not.toContain('"null"');
    // Gemini refuses an empty enum value ("response_schema.* cannot be empty").
    expect(all).not.toContain('""');
    expect(all).not.toMatch(/"type":"(string|object|array|number|boolean)"/);
  });

  it("turns nullable types and enums into Gemini's form", () => {
    expect(toGeminiSchema({ type: ["string", "null"], enum: ["září", null] })).toEqual({ type: "STRING", nullable: true, enum: ["září"] });
    expect(toGeminiSchema({ type: "object", properties: { b: { type: "number" }, a: { type: "string" } }, required: ["b", "a"], additionalProperties: false })).toEqual({
      type: "OBJECT",
      properties: { b: { type: "NUMBER" }, a: { type: "STRING" } },
      propertyOrdering: ["b", "a"],
      required: ["b", "a"],
    });
  });

  it("drops an empty enum value and gives it back in the answer", () => {
    const schema = { type: "object", properties: { month: { type: "string", enum: ["září", ""] }, rows: { type: "array", items: { type: "object", properties: { level: { type: "string", enum: ["T", ""] } } } } } };
    expect(toGeminiSchema(schema).properties.month).toEqual({ type: "STRING", nullable: true, enum: ["září"] });
    expect(restoreEmpty(schema, { month: null, rows: [{ level: null }, { level: "T" }] })).toEqual({ month: "", rows: [{ level: "" }, { level: "T" }] });
  });

  it("leaves out parameters of a tool that takes none", () => {
    const decl = toFunctionDeclarations(BUDDY_TOOLS).find((d) => d.name === "list_plans")!;
    expect(decl).not.toHaveProperty("parameters");
  });
});

describe("provider choice", () => {
  it("defaults to OpenAI", async () => {
    delete process.env.LLM_PROVIDER;
    process.env.OPENAI_API_KEY = "test";
    expect(llmProvider()).toBe("openai");
    const fetchMock = vi.fn(async (_url: string, _init?: unknown) => new Response(JSON.stringify({ choices: [{ message: { content: '{"ok":true}' } }] })));
    vi.stubGlobal("fetch", fetchMock);
    await expect(structuredCompletion({ system: "s", user: "u", schema: prompts.GOAL_SCHEMA })).resolves.toEqual({ ok: true });
    expect(String(fetchMock.mock.calls[0][0])).toContain("api.openai.com");
    expect(generateContent).not.toHaveBeenCalled();
  });

  it("sends a structured call to Vertex AI in the EU", async () => {
    Object.assign(process.env, GEMINI_ENV);
    generateContent.mockResolvedValue({ text: '{"goals":[]}' });
    const out = await structuredCompletion({ system: "Systém", user: "Dotaz", schema: prompts.GOAL_SCHEMA });
    expect(out).toEqual({ goals: [] });
    const call = generateContent.mock.calls[0][0];
    expect(call.model).toBe("gemini-test");
    expect(call.contents).toEqual([{ role: "user", parts: [{ text: "Dotaz" }] }]);
    expect(call.config.systemInstruction).toBe("Systém");
    expect(call.config.responseMimeType).toBe("application/json");
    expect(call.config.responseSchema.type).toBe("OBJECT");
    expect(constructed.at(-1)).toMatchObject({ vertexai: true, project: "formativko", location: "europe-west4" });
  });

  it("refuses a region outside the EU and a missing configuration", async () => {
    Object.assign(process.env, GEMINI_ENV, { GOOGLE_CLOUD_LOCATION: "us-central1" });
    await expect(structuredCompletion({ system: "s", user: "u", schema: prompts.GOAL_SCHEMA })).rejects.toThrow(/EU region/);
    Object.assign(process.env, GEMINI_ENV);
    delete process.env.GEMINI_MODEL;
    await expect(structuredCompletion({ system: "s", user: "u", schema: prompts.GOAL_SCHEMA })).rejects.toThrow(/not configured/);
  });

  it("reports rate limits as such", async () => {
    Object.assign(process.env, GEMINI_ENV);
    generateContent.mockRejectedValue(Object.assign(new Error("quota"), { status: 429 }));
    await expect(structuredCompletion({ system: "s", user: "u", schema: prompts.GOAL_SCHEMA })).rejects.toMatchObject({ status: 429 });
  });
});

describe("Gemini messages", () => {
  it("sends each call's thought signature back, and a placeholder when the first has none", () => {
    const { contents } = toContents([
      { role: "user", content: "Ahoj" },
      {
        role: "assistant",
        content: null,
        tool_calls: [
          { id: "a", type: "function", function: { name: "get_lesson", arguments: "{}" } },
          { id: "b", type: "function", function: { name: "list_plans", arguments: "{}" }, signature: "sig-b" },
        ],
      },
    ]);
    const parts = contents.flatMap((c) => c.parts ?? []).filter((p) => p.functionCall);
    expect(parts.map((p) => p.thoughtSignature)).toEqual(["skip_thought_signature_validator", "sig-b"]);
  });

  it("sends images and PDFs inline, fetching signed URLs", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(new Uint8Array([1, 2, 3]), { headers: { "content-type": "image/png" } })));
    const parts = await toParts([
      { type: "text", text: "Přečti" },
      { type: "image_url", image_url: { url: "https://db.test/sign/a.png?token=x" } },
      { type: "file", file: { filename: "plan.pdf", file_data: "data:application/pdf;base64,AAAA" } },
    ]);
    expect(parts).toEqual([
      { text: "Přečti" },
      { inlineData: { mimeType: "image/png", data: "AQID" } },
      { inlineData: { mimeType: "application/pdf", data: "AAAA" } },
    ]);
  });

  it("maps a chat with tool calls, answers in one turn and keeps signatures", () => {
    const { system, contents } = toContents([
      { role: "system", content: "Jsi Tiny." },
      { role: "user", content: "Najdi zlomky" },
      {
        role: "assistant",
        content: null,
        tool_calls: [
          { id: "c1", type: "function", function: { name: "search", arguments: '{"query":"zlom"}' }, signature: "sig" },
          { id: "c2", type: "function", function: { name: "list_plans", arguments: "{}" } },
        ],
      },
      { role: "tool", tool_call_id: "c1", content: "[1,2]" },
      { role: "tool", tool_call_id: "c2", content: '{"plans":[]}' },
    ]);
    expect(system).toBe("Jsi Tiny.");
    expect(contents).toEqual([
      { role: "user", parts: [{ text: "Najdi zlomky" }] },
      {
        role: "model",
        parts: [
          { functionCall: { id: "c1", name: "search", args: { query: "zlom" } }, thoughtSignature: "sig" },
          { functionCall: { id: "c2", name: "list_plans", args: {} } },
        ],
      },
      {
        role: "user",
        parts: [
          { functionResponse: { id: "c1", name: "search", response: { result: [1, 2] } } },
          { functionResponse: { id: "c2", name: "list_plans", response: { plans: [] } } },
        ],
      },
    ]);
  });

  it("streams text and collects function calls", async () => {
    Object.assign(process.env, GEMINI_ENV);
    generateContentStream.mockResolvedValue(
      (async function* () {
        yield { candidates: [{ content: { parts: [{ text: "Hledám", thought: true }, { text: "Ahoj " }] } }] };
        yield { candidates: [{ content: { parts: [{ text: "Jano." }, { functionCall: { name: "search", args: { query: "x" } }, thoughtSignature: "s1" }] } }] };
      })(),
    );
    const deltas: string[] = [];
    const out = await chatRound({ messages: [{ role: "user", content: "Ahoj" }], tools: BUDDY_TOOLS, onText: (d) => deltas.push(d) });
    expect(deltas).toEqual(["Ahoj ", "Jano."]);
    expect(out).toEqual({ text: "Ahoj Jano.", toolCalls: [{ id: "call_1", name: "search", arguments: '{"query":"x"}', signature: "s1" }] });
    expect(generateContentStream.mock.calls[0][0].config.tools[0].functionDeclarations.length).toBe(BUDDY_TOOLS.length);
  });

  it("falls back to GEMINI_MODEL when the chat model does not exist", async () => {
    Object.assign(process.env, GEMINI_ENV, { GEMINI_CHAT_MODEL: "gemini-missing" });
    vi.spyOn(console, "error").mockImplementation(() => {});
    generateContentStream
      .mockRejectedValueOnce(Object.assign(new Error('{"error":{"code":404,"status":"NOT_FOUND","message":"not found"}}'), { status: 404 }))
      .mockResolvedValueOnce(
        (async function* () {
          yield { candidates: [{ content: { parts: [{ text: "Ahoj" }] } }] };
        })(),
      );
    const out = await chatRound({ messages: [{ role: "user", content: "Ahoj" }], tools: BUDDY_TOOLS, onText: () => {} });
    expect(out.text).toBe("Ahoj");
    expect(generateContentStream.mock.calls.map((c) => c[0].model)).toEqual(["gemini-missing", "gemini-test"]);
  });
});
