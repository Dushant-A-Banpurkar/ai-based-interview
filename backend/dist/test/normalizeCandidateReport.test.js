"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const vitest_1 = require("vitest");
const normalizeCandidateReport_1 = require("../services/normalizeCandidateReport");
(0, vitest_1.describe)("normalizeCandidateReport", () => {
    (0, vitest_1.it)("bounds model scores and supplies fields required by the report schema", () => {
        (0, vitest_1.expect)((0, normalizeCandidateReport_1.normalizeCandidateReport)({
            overallScore: 120,
            recommendation: "Pass",
            executiveSummary: "  ",
            technicalEvaluation: { score: 0 },
            communicationEvaluation: { score: 11 },
            questionBreakdown: [
                {
                    questionText: "  Explain your approach? ",
                    score: 0,
                },
                { questionText: "" },
            ],
        })).toEqual({
            overallScore: 100,
            recommendation: "No Hire",
            executiveSummary: "The interview session was completed.",
            technicalEvaluation: {
                score: 1,
                codeAnalysis: "No technical analysis was generated.",
                strengths: ["Interview activity was recorded."],
                improvements: ["Configure an AI provider for a richer summary."],
            },
            communicationEvaluation: {
                score: 10,
                clarityAndStructure: "No communication analysis was generated.",
                deliveryAndConfidence: "No delivery analysis was generated.",
            },
            redFlags: [],
            questionBreakdown: [
                {
                    questionText: "Explain your approach?",
                    candidateResponseSummary: "No candidate response summary was available.",
                    score: 1,
                    keyTakeaway: "This response was included in the interview evaluation.",
                },
            ],
        });
    });
});
