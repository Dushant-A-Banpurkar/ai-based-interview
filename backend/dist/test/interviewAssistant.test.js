"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const interviewAssistant_service_1 = require("../services/interviewAssistant.service");
const interviewContext = {
    roleTitle: "Backend Engineer",
    targetSkills: ["  MongoDB  ", "Redis"],
    jobDescription: "Build reliable services.",
    difficultyMode: "medium",
    resumeText: "",
    codingExerciseAvailable: true,
};
(0, vitest_1.describe)("interviewer follow-up guard", () => {
    (0, vitest_1.it)("replaces premature closing responses with a target-skill question", () => {
        const response = {
            text: "That covers our questions for today!",
            action: "continue",
        };
        (0, vitest_1.expect)((0, interviewAssistant_service_1.ensureFollowUpQuestion)(response, 398, interviewContext)).toEqual({
            text: "How would you apply MongoDB to solve a practical problem in this role?",
            action: "continue",
        });
    });
    (0, vitest_1.it)("adds a fallback question when a continue response has no question", () => {
        (0, vitest_1.expect)((0, interviewAssistant_service_1.ensureFollowUpQuestion)({ text: "Consider the production trade-offs.", action: "continue" }, 600)).toEqual({
            text: "What trade-offs would you consider when solving a challenging problem in this role?",
            action: "continue",
        });
    });
    (0, vitest_1.it)("preserves questions and coding transitions", () => {
        const question = {
            text: "How would you optimize that query? Explain your indexing strategy.",
            action: "continue",
        };
        const transition = {
            text: "Let's move to the coding exercise.",
            action: "start_coding",
        };
        (0, vitest_1.expect)((0, interviewAssistant_service_1.ensureFollowUpQuestion)(question, 600, interviewContext)).toEqual(question);
        (0, vitest_1.expect)((0, interviewAssistant_service_1.ensureFollowUpQuestion)({ text: "No question here.", action: "continue" }, 600, interviewContext, 1).text).toContain("Redis");
        (0, vitest_1.expect)((0, interviewAssistant_service_1.ensureFollowUpQuestion)(transition, 600, interviewContext)).toEqual(transition);
    });
});
