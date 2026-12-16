export interface NormalizedCandidateReport {
  overallScore: number;
  recommendation: "Strong Hire" | "Hire" | "No Hire" | "Strong Reject";
  executiveSummary: string;
  technicalEvaluation: {
    score: number;
    codeAnalysis: string;
    strengths: string[];
    improvements: string[];
  };
  communicationEvaluation: {
    score: number;
    clarityAndStructure: string;
    deliveryAndConfidence: string;
  };
  redFlags: string[];
  questionBreakdown: Array<{
    questionText: string;
    candidateResponseSummary: string;
    score: number;
    keyTakeaway: string;
  }>;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function boundedScore(
  value: unknown,
  minimum: number,
  maximum: number,
  fallback: number,
): number {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.min(maximum, Math.max(minimum, value))
    : fallback;
}

function asText(value: unknown, fallback: string): string {
  return typeof value === "string" && value.trim()
    ? value.trim()
    : fallback;
}

function asTextArray(value: unknown, fallback: string[]): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : fallback;
}

export function normalizeCandidateReport(
  value: unknown,
): NormalizedCandidateReport {
  const report = asRecord(value);
  const technicalEvaluation = asRecord(report.technicalEvaluation);
  const communicationEvaluation = asRecord(report.communicationEvaluation);
  const recommendations = [
    "Strong Hire",
    "Hire",
    "No Hire",
    "Strong Reject",
  ] as const;
  const questionBreakdown = Array.isArray(report.questionBreakdown)
    ? report.questionBreakdown
        .map(asRecord)
        .filter(
          (question) =>
            typeof question.questionText === "string" &&
            question.questionText.trim().length > 0,
        )
        .map((question) => ({
          questionText: asText(question.questionText, "Interview question"),
          candidateResponseSummary: asText(
            question.candidateResponseSummary,
            "No candidate response summary was available.",
          ),
          score: boundedScore(question.score, 1, 10, 5),
          keyTakeaway: asText(
            question.keyTakeaway,
            "This response was included in the interview evaluation.",
          ),
        }))
    : [];
  const recommendation = recommendations.includes(
    report.recommendation as (typeof recommendations)[number],
  )
    ? (report.recommendation as (typeof recommendations)[number])
    : "No Hire";

  return {
    overallScore: boundedScore(report.overallScore, 0, 100, 50),
    recommendation,
    executiveSummary: asText(
      report.executiveSummary,
      "The interview session was completed.",
    ),
    technicalEvaluation: {
      score: boundedScore(technicalEvaluation.score, 1, 100, 50),
      codeAnalysis: asText(
        technicalEvaluation.codeAnalysis,
        "No technical analysis was generated.",
      ),
      strengths: asTextArray(technicalEvaluation.strengths, [
        "Interview activity was recorded.",
      ]),
      improvements: asTextArray(technicalEvaluation.improvements, [
        "Configure an AI provider for a richer summary.",
      ]),
    },
    communicationEvaluation: {
      score: boundedScore(communicationEvaluation.score, 1, 10, 5),
      clarityAndStructure: asText(
        communicationEvaluation.clarityAndStructure,
        "No communication analysis was generated.",
      ),
      deliveryAndConfidence: asText(
        communicationEvaluation.deliveryAndConfidence,
        "No delivery analysis was generated.",
      ),
    },
    redFlags: asTextArray(report.redFlags, []),
    questionBreakdown,
  };
}
