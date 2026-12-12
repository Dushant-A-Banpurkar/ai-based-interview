import { Request, Response } from "express";
import { extractTextFromArrayBuffer } from "../helper/pdfToText";
import { InterviewModel } from "../model/interview.model";
import { CreateInterviewSchema } from "../schemas/interview.schema";
import { interviewReportQueue } from "../queues/interview.queue";
import { z } from "zod";
import { CandidateReportModel } from "../model/candidateReport.model";
import { finalizeCodingSubmission } from "../services/codingSubmission.service";
import { finalizeActiveCodingForInterview } from "../socket/interview.handler";
interface MulterRequest extends Request {
  file?: globalThis.Express.Multer.File;
}

export async function createInterviewSession(
  req: MulterRequest,
  res: Response,
): Promise<void> {
  try {
    let parsedSkills: string[] = [];

    if (req.body.targetSkills) {
      parsedSkills =
        typeof req.body.targetSkills === "string"
          ? JSON.parse(req.body.targetSkills)
          : req.body.targetSkills;
    }

    let parsedLanguages: string[] = req.body.allowedLanguages;
    if (typeof req.body.allowedLanguages === "string") {
      parsedLanguages = JSON.parse(req.body.allowedLanguages);
    }

    const parsedEnableSandox =
      req.body.enableSandbox !== undefined
        ? String(req.body.enableSandbox) === "true"
        : true;

    const payloadToValidate = {
      ...req.body,
      targetSkills: parsedSkills,
      allowedLanguages: parsedLanguages,
      enableSandbox: parsedEnableSandox,
    };

    const validationResult = CreateInterviewSchema.safeParse(payloadToValidate);
    if (!validationResult.success) {
      res.status(400).json({
        error: "Validation failed",
        details: validationResult.error.format(),
      });
      return;
    }

    const {
      candidateId,
      roleTitle,
      jobDescription,
      difficultyMode = "medium",
      enableSandbox,
      allowedLanguages,
      durationMinutes=15,
      targetSkills,
    } = validationResult.data;

    let extractedResumeText = "";
    if (req.file) {
      const unitArrayData = new Uint8Array(req.file.buffer);
      const textData = await extractTextFromArrayBuffer(unitArrayData);

      if (!textData) {
        console.warn(
          "Warning: extractTextFromArrayBuffer returned empty or null data.",
        );
      } else {
        extractedResumeText = textData;
      }
    }
    const interview = await InterviewModel.create({
      candidateId,
      roleTitle,
      targetSkills: parsedSkills || [],
      resumeText: extractedResumeText,
      jobDescription,
      difficultyMode,
      enableSandbox,
      allowedLanguages,
      durationMinutes,
      status: "scheduled",
    });

    res.status(201).json({
      message: "Interview session created successfully with uploaded resume.",
      interviewId: interview._id,
      config: {
        difficultyMode: interview.difficultyMode,
        enableSandbox: interview.enableSandbox,
        allowedLanguages: interview.allowedLanguages,
      },
    });
  } catch (error: any) {
    console.error("Error in createInterviewSession: ", error.message);
    res.status(500).json({
      error: "Failed to create interview session",
      details: error.message,
    });
  }
}

const InterviewIdSchema = z.object({
  interviewId: z.string().regex(/^[0-9a-fA-F]{24}$/, {
    message:
      "Invalid interviewId format. Must be a valid 24-character hex string.",
  }),
});

export async function endInterviewSession(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const validationResult = InterviewIdSchema.safeParse(req.params);
    if (!validationResult.success) {
      res.status(400).json({
        error: "Validation failed",
        details: validationResult.error.format(),
      });
      return;
    }
    const { interviewId } = validationResult.data;

    const interview = await InterviewModel.findById(interviewId);
    if (!interview) {
      res.status(404).json({ error: "Interview session not found" });
      return;
    }

    if (interview.codingStatus === "active") {
      await finalizeActiveCodingForInterview(interviewId);
      await finalizeCodingSubmission(interviewId, "interview_ended");
    }

    interview.status = "processing";
    await interview.save();

    await interviewReportQueue.add("generate-report", {
      interviewId: interview._id.toString(),
      candidateId: interview.candidateId,
    }, {
      attempts: 3,
      backoff: { type: "exponential", delay: 5000 },
    });

    res.status(200).json({
      message: "Interview ended. Post-interview processing queued.",
      interviewId: interview._id,
      status: "processing",
    });
  } catch (error: any) {
    console.error("Error in endInterviewSession: ", error.message);
    res.status(500).json({
      error: "Failed to end interview session",
      details: error.message,
    });
  }
}

export async function getInterviewStatus(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const validationResult = InterviewIdSchema.safeParse(req.params);
    if (!validationResult.success) {
      res.status(400).json({
        error: "Validation failed",
        details: validationResult.error.format(),
      });
      return;
    }
    const { interviewId } = validationResult.data;

    const interview = await InterviewModel.findById(
      interviewId,
      "status roleTitle targetSkills difficultyMode createdAt durationMinutes interviewStartedAt",
    );
    if (!interview) {
      res.status(404).json({ error: "Interview session not found." });
      return;
    }

    res.status(200).json({
      message: "Successfully fetch interview status",
      interviewId: interview._id,
      status: interview.status,
      roleTitle: interview.roleTitle,
      targetSkills: interview.targetSkills,
      difficultyMode: interview.difficultyMode,
      durationMinutes: interview.durationMinutes,
      interviewStartedAt: interview.interviewStartedAt,
    });
  } catch (error: any) {
    console.error("Error in getInterviewStatus: ", error.message);
    res
      .status(500)
      .json({ error: "Failed to fetch status", details: error.message });
  }
}

export async function getInterviewHistory(
  req: Request,
  res: Response,
): Promise<void> {
  const candidateId =
    typeof req.query.candidateId === "string" ? req.query.candidateId.trim() : "";

  if (!candidateId) {
    res.status(400).json({ error: "A candidateId is required." });
    return;
  }

  try {
    const interviews = await InterviewModel.find(
      { candidateId },
      "roleTitle difficultyMode durationMinutes status createdAt",
    )
      .sort({ createdAt: -1 })
      .limit(20)
      .lean();

    res.status(200).json({
      interviews: interviews.map((interview) => ({
        id: interview._id.toString(),
        roleTitle: interview.roleTitle,
        difficultyMode: interview.difficultyMode,
        durationMinutes: interview.durationMinutes,
        status: interview.status,
        createdAt: interview.createdAt,
      })),
    });
  } catch (error: any) {
    console.error("Error in getInterviewHistory:", error.message);
    res.status(500).json({ error: "Failed to fetch interview history." });
  }
}

export async function getInterviewReport(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const validationResult = InterviewIdSchema.safeParse(req.params);
    if (!validationResult.success) {
      res.status(400).json({
        error: "Validation failed",
        details: validationResult.error.format(),
      });
      return;
    }
    const { interviewId } = validationResult.data;

    const report = await CandidateReportModel.findOne({ interviewId });
    if (!report) {
      res.status(404).json({
        error: "Report not found or processing is still in progress.",
      });
      return;
    }

    res.status(200).json({ report });
  } catch (error: any) {
    console.error("Error in getInterviewReport", error.message);
    res
      .status(500)
      .json({ error: "Failed to retrieve report", details: error.message });
  }
}
