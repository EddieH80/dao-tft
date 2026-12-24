import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { schemaText, sha256 } from "../../scripts/assistant-grammar";
import { GRAMMAR_SCHEMA_SHA256, GRAMMAR_XGRAMMAR_VERSION, STATE_UPDATE_GRAMMAR } from "./grammar.generated";

const pkg = (name: string) =>
  JSON.parse(readFileSync(resolve(__dirname, "../../node_modules", name, "package.json"), "utf8")) as {
    version: string;
    dependencies?: Record<string, string>;
  };

describe("the prebuilt constrained-decoding grammar", () => {
  it("was built from the current contract schema (else run npm run assistant:grammar)", () => {
    expect(GRAMMAR_SCHEMA_SHA256).toBe(sha256(schemaText()));
  });

  it("was built by the web-xgrammar version WebLLM bundles, so WebLLM compiles it the same way", () => {
    expect(GRAMMAR_XGRAMMAR_VERSION).toBe(pkg("@mlc-ai/web-xgrammar").version);
    expect(pkg("@mlc-ai/web-llm").dependencies?.["@mlc-ai/web-xgrammar"]).toBe(GRAMMAR_XGRAMMAR_VERSION);
  });

  it("is the compact form: no newlines inside JSON strings, a root rule", () => {
    expect(STATE_UPDATE_GRAMMAR).not.toContain('"\\n');
    expect(STATE_UPDATE_GRAMMAR).toMatch(/^root ::= /m);
  });
});
