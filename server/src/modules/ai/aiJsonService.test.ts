// Unit tests for the AI response parsing helpers — no AI or DB calls.
// Run with the built-in Node test runner: `npm test`.
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { z } from "zod";
import { AiFormatError, parseAiJson, parseAiResponse } from "./aiJsonService.js";

describe("parseAiJson", () => {
  test("parses a clean JSON object", () => {
    assert.deepEqual(parseAiJson('{"a":1}'), { a: 1 });
  });

  test("trims surrounding whitespace before parsing", () => {
    assert.deepEqual(parseAiJson('  \n {"a":1} \n '), { a: 1 });
  });

  test("extracts JSON from a ```json fenced code block", () => {
    const content = '```json\n{"a":1}\n```';
    assert.deepEqual(parseAiJson(content), { a: 1 });
  });

  test("extracts JSON from a bare ``` fenced code block (no language tag)", () => {
    const content = '```\n{"a":1}\n```';
    assert.deepEqual(parseAiJson(content), { a: 1 });
  });

  test("extracts a JSON object embedded in surrounding prose", () => {
    const content = 'Sure, here is the JSON:\n{"a":1}\nHope that helps!';
    assert.deepEqual(parseAiJson(content), { a: 1 });
  });

  test("extracts the outermost braces when the object contains nested objects", () => {
    const content = 'noise {"a":{"b":2}} trailing';
    assert.deepEqual(parseAiJson(content), { a: { b: 2 } });
  });

  test("throws when there is no JSON object at all", () => {
    assert.throws(() => parseAiJson("not json at all"), /AI did not return valid JSON/);
  });

  test("throws when the braces don't contain valid JSON", () => {
    assert.throws(() => parseAiJson("{not valid json}"), /AI did not return valid JSON/);
  });

  test("throws when the closing brace appears before the opening brace", () => {
    assert.throws(() => parseAiJson("} some text {"), /AI did not return valid JSON/);
  });
});

describe("parseAiResponse", () => {
  const schema = z.object({ name: z.string() });

  test("returns the parsed data when it matches the schema", () => {
    const result = parseAiResponse(schema, { name: "Jane" }, "test label");
    assert.deepEqual(result, { name: "Jane" });
  });

  test("throws an AiFormatError (not a raw ZodError) on a shape mismatch", () => {
    assert.throws(() => parseAiResponse(schema, { name: 42 }, "test label"), AiFormatError);
  });

  test("the thrown AiFormatError's message names the label, not a stack trace", () => {
    try {
      parseAiResponse(schema, { wrong: "shape" }, "job description");
      assert.fail("expected parseAiResponse to throw");
    } catch (err) {
      assert.ok(err instanceof AiFormatError);
      assert.match((err as Error).message, /job description/);
    }
  });

  test("carries a truncated (<=300 char) detail describing the mismatch", () => {
    try {
      parseAiResponse(schema, { name: 42 }, "test label");
      assert.fail("expected parseAiResponse to throw");
    } catch (err) {
      assert.ok(err instanceof AiFormatError);
      assert.ok((err as AiFormatError).detail !== undefined);
      assert.ok((err as AiFormatError).detail!.length <= 300);
    }
  });
});

describe("AiFormatError", () => {
  test("builds a user-facing message naming the label", () => {
    const err = new AiFormatError("email classification");
    assert.equal(err.name, "AiFormatError");
    assert.match(err.message, /email classification/);
  });

  test("stores an optional detail separately from the message", () => {
    const err = new AiFormatError("résumé", "some raw zod detail");
    assert.equal(err.detail, "some raw zod detail");
  });

  test("detail is undefined when omitted", () => {
    const err = new AiFormatError("résumé");
    assert.equal(err.detail, undefined);
  });
});
