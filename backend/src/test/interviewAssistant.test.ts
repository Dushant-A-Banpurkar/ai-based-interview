import { describe, expect, it } from "vitest";
import {
  ensureFollowUpQuestion,
  type InterviewerResponse,
} from "../services/interviewAssistant.service";

const interviewContext = {
  roleTitle: "Backend Engineer",
  targetSkills: ["  MongoDB  ", "Redis"],
  jobDescription: "Build reliable services.",
  difficultyMode: "medium" as const,
  resumeText: "",
  codingExerciseAvailable: true,
};

describe("interviewer follow-up guard", () => {
  it("replaces premature closing responses with a target-skill question", () => {
    const response: InterviewerResponse = {
      text: "That covers our questions for today!",
      action: "continue",
    };

    expect(
      ensureFollowUpQuestion(response, 398, interviewContext),
    ).toEqual({
      text: "How would you apply MongoDB to solve a practical problem in this role?",
      action: "continue",
    });
  });

  it("adds a fallback question when a continue response has no question", () => {
    expect(
      ensureFollowUpQuestion(
        { text: "Consider the production trade-offs.", action: "continue" },
        600,
      ),
    ).toEqual({
      text: "What trade-offs would you consider when solving a challenging problem in this role?",
      action: "continue",
    });
  });

  it("preserves questions and coding transitions", () => {
    const question: InterviewerResponse = {
      text: "How would you optimize that query? Explain your indexing strategy.",
      action: "continue",
    };
    const transition: InterviewerResponse = {
      text: "Let's move to the coding exercise.",
      action: "start_coding",
    };

    expect(ensureFollowUpQuestion(question, 600, interviewContext)).toEqual(
      question,
    );
    expect(
      ensureFollowUpQuestion(
        { text: "No question here.", action: "continue" },
        600,
        interviewContext,
        1,
      ).text,
    ).toContain("Redis");
    expect(ensureFollowUpQuestion(transition, 600, interviewContext)).toEqual(
      transition,
    );
  });
});
