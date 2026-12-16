/**
 * Our JSON schemas are written for OpenAI's strict mode. Gemini takes the
 * OpenAPI-style subset instead: upper-case types, `nullable` in place of a
 * `["string", "null"]` type, string-only enums, no `additionalProperties`.
 * This turns one into the other, so prompts.ts keeps one schema per prompt.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

const TYPES: Record<string, string> = {
  string: "STRING",
  number: "NUMBER",
  integer: "INTEGER",
  boolean: "BOOLEAN",
  array: "ARRAY",
  object: "OBJECT",
};

export function toGeminiSchema(schema: Json): Json {
  if (!schema || typeof schema !== "object") return schema;
  const out: Json = {};
  const types: string[] = Array.isArray(schema.type) ? schema.type : schema.type ? [schema.type] : [];
  const real = types.filter((t) => t !== "null");
  if (real.length > 1) throw new Error(`Gemini schema: more than one type (${real.join(", ")}) is not supported.`);
  if (real[0]) out.type = TYPES[real[0]] ?? real[0].toUpperCase();
  if (types.includes("null")) out.nullable = true;
  if (schema.description) out.description = schema.description;
  if (Array.isArray(schema.enum)) {
    // Gemini refuses null and "" among enum values: both become "may be null"
    // (restoreEmpty turns a null back into "" where the schema allowed "").
    const values = schema.enum.filter((v: unknown) => v !== null && v !== "");
    if (values.length !== schema.enum.length) out.nullable = true;
    out.enum = values.map(String);
  }
  if (schema.properties) {
    out.properties = Object.fromEntries(Object.entries(schema.properties).map(([k, v]) => [k, toGeminiSchema(v)]));
    // Keep the order the schema was written in: the model fills fields in this order.
    out.propertyOrdering = Object.keys(schema.properties);
    if (Array.isArray(schema.required) && schema.required.length) out.required = schema.required;
  }
  if (schema.items) out.items = toGeminiSchema(schema.items);
  return out;
}

/**
 * Gemini answers null where our schema allowed "" in an enum (see
 * toGeminiSchema); put the "" back so callers see what OpenAI would send.
 */
export function restoreEmpty(schema: Json, value: Json): Json {
  if (!schema || typeof schema !== "object") return value;
  if (Array.isArray(schema.enum) && schema.enum.includes("") && (value === null || value === undefined)) return "";
  if (schema.items && Array.isArray(value)) return value.map((v) => restoreEmpty(schema.items, v));
  if (schema.properties && value && typeof value === "object" && !Array.isArray(value)) {
    const out: Json = { ...value };
    for (const [k, sub] of Object.entries(schema.properties)) if (k in out || (sub as Json)?.enum?.includes?.("")) out[k] = restoreEmpty(sub, out[k]);
    return out;
  }
  return value;
}
