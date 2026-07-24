import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { classifyEligibility } from "./eligibility.js";

// Unit tests for the deterministic eligibility-knockout classifier. Pure
// regex matching — no AI/DB calls.

describe("classifyEligibility", () => {
  it("classifies work authorization phrasing", () => {
    assert.equal(
      classifyEligibility("Must have authorization to work in the US"),
      "Work authorization"
    );
  });

  it("classifies visa/sponsorship phrasing", () => {
    assert.equal(
      classifyEligibility("We are unable to provide visa sponsorship for this role"),
      "Visa / sponsorship"
    );
  });

  it("classifies citizenship/clearance phrasing", () => {
    assert.equal(classifyEligibility("Must be a U.S. citizen"), "Citizenship / clearance");
  });

  it("classifies GPA cutoff phrasing", () => {
    assert.equal(
      classifyEligibility("Minimum GPA of 3.5 required"),
      "GPA cutoff"
    );
  });

  it("classifies graduation window phrasing", () => {
    assert.equal(
      classifyEligibility("Expected graduation between Dec 2026 and June 2027"),
      "Graduation window"
    );
  });

  it("classifies enrollment status phrasing", () => {
    assert.equal(
      classifyEligibility("Must be currently enrolled in a full-time degree program"),
      "Enrollment status"
    );
  });

  it("classifies onsite/location phrasing", () => {
    assert.equal(
      classifyEligibility("This is an on-site role; must relocate to Austin"),
      "Onsite / location"
    );
  });

  it("classifies availability/commitment phrasing", () => {
    assert.equal(
      classifyEligibility("Able to commit to a full-time 3-month internship"),
      "Availability / commitment"
    );
  });

  it("returns null for a plain skill requirement", () => {
    assert.equal(classifyEligibility("Proficiency in React and TypeScript"), null);
  });

  it("does not false-positive on 'high availability systems' (a technical phrase)", () => {
    assert.equal(classifyEligibility("Experience building high-availability systems"), null);
  });

  it("does not false-positive on 'communication skills'", () => {
    assert.equal(classifyEligibility("Excellent communication and commitment to quality"), null);
  });

  it("does not false-positive on 'able to work in a team' (soft skill, not a schedule)", () => {
    assert.equal(classifyEligibility("Able to work in a team environment"), null);
  });

  it("returns null for an empty string", () => {
    assert.equal(classifyEligibility(""), null);
  });
});
