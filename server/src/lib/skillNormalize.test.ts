import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { normalize, canonical } from "./skillNormalize.js";

// Unit tests for the pure, deterministic skill-name normalizer. No imports,
// no side effects, no AI/DB calls.

describe("normalize", () => {
  it("lowercases input", () => {
    assert.equal(normalize("React"), "react");
  });

  it("protects punctuated tech names before stripping punctuation", () => {
    assert.equal(normalize("Node.js"), "nodejs");
    assert.equal(normalize("C++"), "cplusplus");
    assert.equal(normalize("C#"), "csharp");
    assert.equal(normalize(".NET"), "dotnet");
    assert.equal(normalize("ASP.NET"), "aspnet");
    assert.equal(normalize("CI/CD"), "cicd");
  });

  it("prefers the longer protected pattern (asp.net over .net)", () => {
    assert.equal(normalize("ASP.NET Core"), "aspnet core");
  });

  it("strips remaining punctuation and collapses whitespace", () => {
    assert.equal(normalize("  Java,   Spring-Boot!! "), "java spring boot");
  });

  it("is idempotent for already-clean strings", () => {
    assert.equal(normalize("python"), "python");
  });

  it("handles unicode via NFKC normalization", () => {
    // Fullwidth "React" (unicode fullwidth latin letters) should fold to ascii.
    const fullwidth = "Ｒｅａｃｔ"; // "React" fullwidth
    assert.equal(normalize(fullwidth), "react");
  });
});

describe("canonical", () => {
  it("maps common abbreviations to their canonical form", () => {
    assert.equal(canonical("k8s"), "kubernetes");
    assert.equal(canonical("pg"), "postgresql");
    assert.equal(canonical("postgres"), "postgresql");
    assert.equal(canonical("ts"), "typescript");
    assert.equal(canonical("js"), "javascript");
    assert.equal(canonical("py"), "python");
    assert.equal(canonical("gql"), "graphql");
  });

  it("maps protected-punctuation frameworks to their un-suffixed canonical form", () => {
    assert.equal(canonical("Node.js"), "node");
    assert.equal(canonical("React.js"), "react");
    assert.equal(canonical("Vue.js"), "vue");
  });

  it("leaves unmapped terms as their normalized form", () => {
    assert.equal(canonical("Java"), "java");
    assert.equal(canonical("Rust"), "rust");
  });

  it("is idempotent: canonical(canonical(x)) === canonical(x)", () => {
    for (const input of ["k8s", "Node.js", "postgres", "Java", "CI/CD"]) {
      const once = canonical(input);
      const twice = canonical(once);
      assert.equal(twice, once, `expected idempotence for ${input}`);
    }
  });

  it("maps long-form CI/CD phrasing to the same canonical bucket as the abbreviation", () => {
    assert.equal(canonical("continuous integration"), canonical("CI/CD"));
    assert.equal(canonical("continuous delivery"), canonical("CI/CD"));
  });

  it("is case-insensitive", () => {
    assert.equal(canonical("K8S"), "kubernetes");
    assert.equal(canonical("Postgres"), "postgresql");
  });
});
