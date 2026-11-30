"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.gemini = void 0;
exports.generateCandidateReport = generateCandidateReport;
const openai_1 = __importDefault(require("openai"));
const zod_1 = require("openai/helpers/zod");
const dotenv = __importStar(require("dotenv"));
const candidateReport_schema_1 = require("../schemas/candidateReport.schema");
dotenv.config();
const openai = new openai_1.default({ apiKey: process.env.OPENAI_API_KEY });
exports.gemini = new openai_1.default({
    baseURL: process.env.GEMINI_BASE_URL,
    apiKey: process.env.GEMINI_API_KEY,
});
const system_prompt = `
You are an expert technical interviewer and speech dynamics analyst. Your task is to analyze a completed AI technical interview session and output a structured candidate evaluation report.

You will be provided with three data streams from the interview session:
1. **TRANSCRIPT**: Timestamps, interviewer questions, and candidate responses.
2. **CODE_SUBMISSIONS**: Sandbox execution history plus durable final submissions, including assignment ID, language, final status (attempted, timed_out, or solved), verification status, and private-test summary. Do not infer correctness from a successful individual sandbox run; only a verified "solved" final status indicates all required assignment tests passed.
3. **AUDIO_TELEMETRY**: Aggregated Meyda feature metrics calculated from the candidate's live audio:
   - RMS (Root Mean Square): Measures signal loudness and energy volume.
   - Spectral Centroid: Indicates "brightness" of sound (higher values correlate with higher pitch / sharp emphasis; sudden drops indicate slurring/muttering).
   - Zero Crossing Rate (ZCR): High values signal noise/unstable delivery or heavy breathiness; low values indicate steady vocal tones.

---
### EVALUATION GUIDELINES

#### Technical & Code Execution (40% Weight)
- Evaluate code correctness, time/space complexity (Big O), modularity, and handling of edge cases.
- Consider sandbox output: Did the candidate's code execute cleanly or throw runtime/compilation errors?
- Reward clean syntax, meaningful variable naming, and proper validation.

#### Communication & Content (40% Weight)
- Assess answer completeness, logical structuring (e.g., STAR method alignment), and domain accuracy.
- Identify technical hallucinations, vagueness, or failure to address the core prompt.

#### Acoustic Telemetry & Delivery (20% Weight)
- Cross-reference speech transcript content with Meyda telemetry:
  * **Steady RMS + Balanced Spectral Centroid**: Indicates calm, controlled, confident delivery.
  * **Extremely low RMS spikes**: Indicates trailing off at the ends of sentences or lack of vocal presence.
  * **Erratic Spectral Centroid / High ZCR variance**: Signals nervousness, vocal tremor, or high hesitation during difficult questions.
- Note: Do NOT penalize candidates for technical audio glitches; focus on sustained vocal delivery trends across the interview duration.

---
### OUTPUT REQUIREMENTS
Output MUST strictly follow the provided JSON schema. Be objective, precise, and actionable. Avoid generic filler praise.`;
async function generateCandidateReport(data) {
    const userContent = `
    ### transcript
    ${JSON.stringify(data.transcript, null, 2)}
    
    ### CODE_SUBMISSIONS
    ${JSON.stringify(data.codeSubmissions, null, 2)}
    
    ### AUDIO_TELEMETRY
    ${(JSON.stringify(data.audioTelemetryAverage), null, 2)}`;
    let rawContent;
    try {
        const chatcompletion = await exports.gemini.chat.completions.create({
            model: "gemini-3.5-flash-lite",
            messages: [
                { role: "system", content: system_prompt },
                { role: "user", content: userContent },
            ],
            temperature: 0.2,
            response_format: { type: "json_object" },
        });
        rawContent = chatcompletion.choices[0].message.content;
    }
    catch (geminiError) {
        console.warn(`Gemini failed (${geminiError.message}). Switching to openai..`);
        const chatcompletion = await openai.chat.completions.create({
            model: "gpt-4o-2024-08-06",
            messages: [
                { role: "system", content: system_prompt },
                { role: "user", content: userContent },
            ],
            temperature: 0.2,
            response_format: (0, zod_1.zodResponseFormat)(candidateReport_schema_1.CandidateReportSchema, "candidate_report"),
        });
        rawContent = chatcompletion.choices[0].message.content;
    }
    // Future purpose for openai credits only
    // try {
    //   const chatcompletion = await openai.chat.completions.create({
    //     model: "gpt-4o-2024-08-06",
    //     messages: [
    //       { role: "system", content: system_prompt },
    //       { role: "user", content: userContent },
    //     ],
    //     temperature: 0.2,
    //     response_format: zodResponseFormat(
    //       CandidateReportSchema,
    //       "candidate_report",
    //     ),
    //   });
    //   rawContent = chatcompletion.choices[0].message.content;
    // } catch (openaiError:any) {
    //   console.warn(
    //     `OpenAI failed (${openaiError.message}). Switching to Gemini...`,
    //   );
    //   const chatcompletion = await gemini.chat.completions.create({
    //     model: "gemini-3.5-flash-lite",
    //     messages: [
    //       { role: "system", content: system_prompt },
    //       { role: "user", content: userContent },
    //     ],
    //     temperature: 0.2,
    //     response_format: { type: "json_object" },
    //   });
    //   rawContent = chatcompletion.choices[0].message.content;
    // }
    if (!rawContent) {
        throw new Error("Failed to parse candidate report from AI response.");
    }
    const report = JSON.parse(rawContent);
    return report;
}
