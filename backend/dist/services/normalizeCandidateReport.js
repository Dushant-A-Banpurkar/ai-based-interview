"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.normalizeCandidateReport = normalizeCandidateReport;
function asRecord(value) {
    return value !== null && typeof value === "object" && !Array.isArray(value)
        ? value
        : {};
}
function boundedScore(value, minimum, maximum, fallback) {
    return typeof value === "number" && Number.isFinite(value)
        ? Math.min(maximum, Math.max(minimum, value))
        : fallback;
}
function asText(value, fallback) {
    return typeof value === "string" && value.trim()
        ? value.trim()
        : fallback;
}
function asTextArray(value, fallback) {
    return Array.isArray(value)
        ? value.filter((item) => typeof item === "string")
        : fallback;
}
function normalizeCandidateReport(value) {
    const report = asRecord(value);
    const technicalEvaluation = asRecord(report.technicalEvaluation);
    const communicationEvaluation = asRecord(report.communicationEvaluation);
    const recommendations = [
        "Strong Hire",
        "Hire",
        "No Hire",
        "Strong Reject",
    ];
    const questionBreakdown = Array.isArray(report.questionBreakdown)
        ? report.questionBreakdown
            .map(asRecord)
            .filter((question) => typeof question.questionText === "string" &&
            question.questionText.trim().length > 0)
            .map((question) => ({
            questionText: asText(question.questionText, "Interview question"),
            candidateResponseSummary: asText(question.candidateResponseSummary, "No candidate response summary was available."),
            score: boundedScore(question.score, 1, 10, 5),
            keyTakeaway: asText(question.keyTakeaway, "This response was included in the interview evaluation."),
        }))
        : [];
    const recommendation = recommendations.includes(report.recommendation)
        ? report.recommendation
        : "No Hire";
    return {
        overallScore: boundedScore(report.overallScore, 0, 100, 50),
        recommendation,
        executiveSummary: asText(report.executiveSummary, "The interview session was completed."),
        technicalEvaluation: {
            score: boundedScore(technicalEvaluation.score, 1, 100, 50),
            codeAnalysis: asText(technicalEvaluation.codeAnalysis, "No technical analysis was generated."),
            strengths: asTextArray(technicalEvaluation.strengths, [
                "Interview activity was recorded.",
            ]),
            improvements: asTextArray(technicalEvaluation.improvements, [
                "Configure an AI provider for a richer summary.",
            ]),
        },
        communicationEvaluation: {
            score: boundedScore(communicationEvaluation.score, 1, 10, 5),
            clarityAndStructure: asText(communicationEvaluation.clarityAndStructure, "No communication analysis was generated."),
            deliveryAndConfidence: asText(communicationEvaluation.deliveryAndConfidence, "No delivery analysis was generated."),
        },
        redFlags: asTextArray(report.redFlags, []),
        questionBreakdown,
    };
}
