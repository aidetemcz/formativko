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
    const values = schema.enum.filter((v: unknown) => v !== null);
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
