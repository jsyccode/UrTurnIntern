import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  answerSchema,
  evaluateInterviewPracticeSchema,
  interviewPracticeFeedbackSchema,
  interviewPracticeSessionSchema,
  interviewQuestionSchema,
} from "./interviewPracticeSchema.js";

// Unit tests for the zod schemas guarding both the request body
// (evaluateInterviewPracticeSchema) and the AI-generated response shapes
// (interviewPracticeSessionSchema / interviewPracticeFeedbackSchema). No AI/DB calls.

function makeQuestion(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: "q1",
    type: "behavioral",
    question: "Tell me about a time...",
    whyAsked: "Assesses teamwork",
    suggestedStructure: ["Situation", "Task", "Action", "Result"],
    skillSignals: ["teamwork"],
    ...overrides,
  };
}

describe("interviewQuestionSchema", () => {
  it("accepts a well-formed question and defaults skillSignals to []", () => {
    const { skillSignals, ...rest } = makeQuestion();
    const result = interviewQuestionSchema.parse(rest);
    assert.deepEqual(result.skillSignals, []);
  });

  it("rejects an invalid type", () => {
    assert.throws(() => interviewQuestionSchema.parse(makeQuestion({ type: "trivia" })));
  });

  it("rejects an empty suggestedStructure array", () => {
    assert.throws(() =>
      interviewQuestionSchema.parse(makeQuestion({ suggestedStructure: [] }))
    );
  });
});

describe("interviewPracticeSessionSchema", () => {
  const baseApplication = { id: "app-1", company: "Acme", role: "SWE Intern" };

  it("accepts a session with 5-8 questions", () => {
    const questions = Array.from({ length: 6 }, (_, i) => makeQuestion({ id: `q${i}` }));
    const result = interviewPracticeSessionSchema.parse({
      application: baseApplication,
      focusAreas: ["System design"],
      questions,
    });
    assert.equal(result.questions.length, 6);
  });

  it("rejects fewer than 5 questions", () => {
    const questions = Array.from({ length: 4 }, (_, i) => makeQuestion({ id: `q${i}` }));
    assert.throws(() =>
      interviewPracticeSessionSchema.parse({
        application: baseApplication,
        focusAreas: ["System design"],
        questions,
      })
    );
  });

  it("rejects more than 8 questions", () => {
    const questions = Array.from({ length: 9 }, (_, i) => makeQuestion({ id: `q${i}` }));
    assert.throws(() =>
      interviewPracticeSessionSchema.parse({
        application: baseApplication,
        focusAreas: ["System design"],
        questions,
      })
    );
  });

  it("rejects an empty focusAreas array", () => {
    const questions = Array.from({ length: 5 }, (_, i) => makeQuestion({ id: `q${i}` }));
    assert.throws(() =>
      interviewPracticeSessionSchema.parse({
        application: baseApplication,
        focusAreas: [],
        questions,
      })
    );
  });
});

describe("evaluateInterviewPracticeSchema (request body)", () => {
  it("accepts at least one answer", () => {
    const result = evaluateInterviewPracticeSchema.parse({
      answers: [{ questionId: "q1", question: "Why us?", answer: "Because..." }],
    });
    assert.equal(result.answers.length, 1);
  });

  it("rejects an empty answers array", () => {
    assert.throws(() => evaluateInterviewPracticeSchema.parse({ answers: [] }));
  });

  it("rejects an answer missing a required field", () => {
    assert.throws(() =>
      answerSchema.parse({ questionId: "q1", question: "Why us?" })
    );
  });

  it("rejects an empty answer string", () => {
    assert.throws(() =>
      answerSchema.parse({ questionId: "q1", question: "Why us?", answer: "" })
    );
  });
});

describe("interviewPracticeFeedbackSchema", () => {
  const validFeedback = {
    overallScore: 4,
    summary: "Solid overall",
    strengths: ["Clear communication"],
    improvements: ["More specific metrics"],
    nextPracticePlan: ["Practice STAR structure"],
    questionFeedback: [
      { questionId: "q1", score: 4, feedback: "Good", strongerAnswer: "Add metrics" },
    ],
  };

  it("accepts a well-formed feedback object", () => {
    const result = interviewPracticeFeedbackSchema.parse(validFeedback);
    assert.equal(result.overallScore, 4);
  });

  it("rejects an overallScore outside 1-5", () => {
    assert.throws(() =>
      interviewPracticeFeedbackSchema.parse({ ...validFeedback, overallScore: 6 })
    );
    assert.throws(() =>
      interviewPracticeFeedbackSchema.parse({ ...validFeedback, overallScore: 0 })
    );
  });

  it("rejects an empty strengths/improvements/nextPracticePlan array", () => {
    assert.throws(() =>
      interviewPracticeFeedbackSchema.parse({ ...validFeedback, strengths: [] })
    );
    assert.throws(() =>
      interviewPracticeFeedbackSchema.parse({ ...validFeedback, improvements: [] })
    );
    assert.throws(() =>
      interviewPracticeFeedbackSchema.parse({ ...validFeedback, nextPracticePlan: [] })
    );
  });

  it("rejects a questionFeedback entry with score outside 1-5", () => {
    assert.throws(() =>
      interviewPracticeFeedbackSchema.parse({
        ...validFeedback,
        questionFeedback: [{ questionId: "q1", score: 10, feedback: "x", strongerAnswer: "y" }],
      })
    );
  });
});
