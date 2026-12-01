"use client";

import CodeSandbox from "@/src/components/editor/CodeSandbox";
import AudioVisualizer from "@/src/components/interview/AudioVisualizer";
import { useInterviewStatus } from "@/src/hooks/useInterviewStatus";
import { useMeydaTelemetry } from "@/src/hooks/useMeydaTelemetry";
import {
  selectCandidateDraft,
  selectCodingCompletionReason,
  selectCodingResultStatus,
  selectCodingStatus,
  selectCodingTestSummary,
  selectCodingUnavailableMessage,
  selectInterviewPhase,
  selectTranscript,
} from "@/src/store/selectors/interviewSelectors";
import {
  setCodingStartRequested,
  setTargetSession,
} from "@/src/store/slices/interviewSlice";
import { useEndInterview } from "@/src/hooks/useEndInterview";
import { useRouter } from "next/navigation";
import React, { use, useEffect, useRef, useState } from "react";
import { useDispatch, useSelector } from "react-redux";

interface PageProps {
  params: Promise<{ id: string }>;
}

export default function LiveInterviewPage({ params }: PageProps) {
  const { id: interviewId } = use(params);

  const { data: interviewData } = useInterviewStatus(interviewId);
  const endInterview = useEndInterview();
  const endInterviewMutation = endInterview.mutate;
  const router = useRouter();
  const dispatch = useDispatch();
  const phase = useSelector(selectInterviewPhase);
  const transcript = useSelector(selectTranscript);
  const candidateDraft = useSelector(selectCandidateDraft);
  const codingStatus = useSelector(selectCodingStatus);
  const codingCompletionReason = useSelector(selectCodingCompletionReason);
  const codingResultStatus = useSelector(selectCodingResultStatus);
  const codingTestSummary = useSelector(selectCodingTestSummary);
  const codingUnavailableMessage = useSelector(
    selectCodingUnavailableMessage,
  );
  const [now, setNow] = useState<number | null>(null);
  const endAttempted = useRef(false);

  useEffect(() => {
    const initialTimerId = setTimeout(() => setNow(Date.now()), 0);
    const intervalId = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      clearTimeout(initialTimerId);
      clearInterval(intervalId);
    };
  }, []);

  useEffect(() => {
    if (interviewId) {
      dispatch(setTargetSession({ interviewId }));
      dispatch({ type: "socket/connect", payload: { interviewId } });
    }
    return () => {
      dispatch({ type: "socket/disconnect" });
    };
  }, [dispatch, interviewId]);

  const startedAt = interviewData?.interviewStartedAt
    ? Date.parse(interviewData.interviewStartedAt)
    : null;
  const remainingSeconds =
    now !== null &&
    startedAt !== null &&
    Number.isFinite(startedAt) &&
    interviewData
      ? Math.max(
          0,
          interviewData.durationMinutes * 60 -
            Math.floor((now - startedAt) / 1000),
        )
      : null;
  const interviewEnded =
    interviewData?.status === "processing" ||
    interviewData?.status === "completed";

  const { isListening, error: micError } = useMeydaTelemetry({
    enabled: remainingSeconds !== 0 && !interviewEnded,
  });

  useEffect(() => {
    if (
      remainingSeconds === 0 &&
      interviewData?.status === "live" &&
      !endAttempted.current
    ) {
      endAttempted.current = true;
      endInterviewMutation(interviewId);
    }
  }, [
    endInterviewMutation,
    interviewData?.status,
    interviewId,
    remainingSeconds,
  ]);

  useEffect(() => {
    if (interviewEnded || endInterview.isSuccess) {
      router.replace(`/interview/${interviewId}/report`);
    }
  }, [endInterview.isSuccess, interviewEnded, interviewId, router]);

  const formattedRemainingTime =
    remainingSeconds === null
      ? "Waiting to start"
      : `${String(Math.floor(remainingSeconds / 60)).padStart(2, "0")}:${String(
          remainingSeconds % 60,
        ).padStart(2, "0")}`;

  return (
    <div className="flex min-h-dvh w-full flex-col overflow-x-hidden bg-slate-950 text-slate-100 selection:bg-blue-500/20 lg:h-dvh lg:flex-row lg:overflow-hidden">
      <div className="flex w-full flex-col bg-slate-950 p-3 sm:p-5 lg:h-full lg:min-h-0 lg:w-1/2 lg:border-r lg:border-slate-800 lg:p-6">
        <header className="mb-4 flex flex-col gap-3 sm:mb-6 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
          <h2 className="min-w-0 text-lg font-semibold bg-linear-to-r from-white to-slate-400 bg-clip-text text-transparent sm:text-xl">
            Session ID:{" "}
            <span className="mt-1 block break-all font-mono text-sm text-slate-400 sm:break-normal">
              {interviewId}
            </span>
          </h2>
          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <div
              aria-live="off"
              aria-label={`Interview time remaining: ${formattedRemainingTime}`}
              className={`rounded-full border px-3 py-1.5 font-mono text-xs font-medium tabular-nums ${
                remainingSeconds !== null && remainingSeconds <= 5 * 60
                  ? "border-red-500/40 bg-red-950/30 text-red-300"
                  : "border-slate-800 bg-slate-900/60 text-slate-300"
              }`}
            >
              Time left: {formattedRemainingTime}
            </div>
            <div className="flex min-h-10 items-center gap-2 rounded-full border border-slate-800 bg-slate-900/60 px-3 py-1.5 shadow-inner sm:gap-3">
              <span
                className={`h-2.5 w-2.5 rounded-full shadow-lg transition-all duration-300 ${
                  isListening
                    ? "bg-emerald-500 animate-pulse shadow-emerald-500/50"
                    : "bg-red-500 shadow-red-500/50"
                }`}
              />
              <span className="text-xs font-mono text-slate-300 font-medium">
                {isListening ? "Mic Live (Meyda Active)" : "Mic Inactive"}
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                endAttempted.current = true;
                endInterviewMutation(interviewId, {
                  onSuccess: () => {
                    router.replace(`/interview/${interviewId}/report`);
                  },
                });
              }}
              disabled={interviewEnded || endInterview.isPending}
              className="whitespace-nowrap rounded-xl border border-red-500/40 bg-red-950/30 px-3 py-2 text-xs font-semibold uppercase tracking-wide text-red-300 transition hover:bg-red-900/40 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {endInterview.isPending ? "Ending..." : "End Interview"}
            </button>
          </div>
        </header>

        {micError && (
          <div className="mb-4 rounded-xl bg-red-950/30 border border-red-500/30 p-4 text-sm text-red-400 shadow-lg leading-relaxed">
            {micError}
          </div>
        )}
        {endInterview.isError && (
          <div
            role="alert"
            className="mb-4 rounded-xl border border-red-500/30 bg-red-950/30 p-4 text-sm text-red-300"
          >
            <p>
              {endInterview.error.message ||
                "Could not end the interview automatically."}
            </p>
            <button
              type="button"
              onClick={() => {
                endAttempted.current = true;
                endInterviewMutation(interviewId, {
                  onSuccess: () => {
                    router.replace(`/interview/${interviewId}/report`);
                  },
                });
              }}
              className="mt-2 font-semibold underline underline-offset-2"
            >
              Retry ending interview
            </button>
          </div>
        )}

        <div className="mb-4 h-[52dvh] min-h-72 flex-none overflow-y-auto rounded-xl border border-slate-800/80 bg-slate-900/40 p-3 shadow-inner backdrop-blur-sm sm:p-5 lg:mb-6 lg:h-auto lg:min-h-0 lg:flex-1">
          <div className="space-y-4" aria-live="polite">
            {transcript.length === 0 && !candidateDraft ? (
              <p className="text-slate-500 text-xs tracking-wide italic animate-pulse">
                Waiting for the interviewer and candidate to speak...
              </p>
            ) : (
              <>
                {transcript.map((message, index) => (
                  <div
                    key={`${message.role}-${message.timestamp}-${index}`}
                    className={`max-w-[85%] rounded-xl p-3 ${
                      message.role === "ai"
                        ? "bg-blue-950/50 text-blue-100"
                        : "ml-auto bg-slate-800 text-slate-100"
                    }`}
                  >
                    <p className="mb-1 text-xs font-semibold uppercase tracking-wide opacity-70">
                      {message.role === "ai" ? "Interviewer" : "You"}
                    </p>
                    <p className="whitespace-pre-wrap text-sm leading-relaxed">
                      {message.text}
                    </p>
                  </div>
                ))}
                {candidateDraft && (
                  <div className="ml-auto max-w-[85%] rounded-xl bg-slate-800/70 p-3 text-slate-300">
                    <p className="mb-1 text-xs font-semibold uppercase tracking-wide opacity-70">
                      You · listening
                    </p>
                    <p className="whitespace-pre-wrap text-sm leading-relaxed">
                      {candidateDraft}
                    </p>
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        <div className="space-y-3 rounded-xl border border-slate-900 bg-slate-900/20 p-3 shadow-inner sm:p-4">
          <p className="text-xs text-slate-400 font-semibold uppercase tracking-widest">
            Real-Time Acoustic Telemetry
          </p>
          <AudioVisualizer />
        </div>
      </div>

      <div className="flex h-[80dvh] min-h-[30rem] w-full flex-col border-t border-slate-800 bg-slate-950 lg:h-full lg:min-h-0 lg:w-1/2 lg:border-l lg:border-t-0">
        {codingStatus === "active" || phase === "live_coding" ? (
          <CodeSandbox />
        ) : codingStatus === "completed" ? (
          <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-emerald-500/30 bg-emerald-950/40 text-emerald-300">
              ✓
            </div>
            <h2 className="mb-2 text-lg font-semibold text-slate-200">
              Coding submission complete
            </h2>
            <p className="max-w-sm text-sm leading-relaxed text-slate-400">
              {codingCompletionReason === "timed_out"
                ? "Time expired. Your latest saved code was submitted."
                : codingCompletionReason === "interview_ended"
                  ? "Your interview ended and the coding submission was saved."
                  : "Your final code was saved. The interviewer will continue with a follow-up."}
            </p>
            {codingResultStatus && (
              <p className="mt-3 text-xs text-slate-500">
                Result: {codingResultStatus}
                {codingTestSummary
                  ? ` · ${codingTestSummary.passed}/${codingTestSummary.total} private tests passed`
                  : ""}
              </p>
            )}
          </div>
        ) : codingStatus === "unavailable" ? (
          <div
            role="status"
            className="flex flex-1 flex-col items-center justify-center p-8 text-center"
          >
            <h2 className="mb-2 text-lg font-semibold text-slate-200">
              Coding assignment unavailable
            </h2>
            <p className="max-w-sm text-sm leading-relaxed text-slate-400">
              {codingUnavailableMessage}
            </p>
          </div>
        ) : codingStatus === "starting" ? (
          <div
            role="status"
            className="flex flex-1 items-center justify-center text-sm text-slate-400"
          >
            Waiting for the interviewer to start the coding assignment…
          </div>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center text-slate-500 p-8 text-center bg-radial from-slate-900/40 via-transparent to-transparent">
            <div className="h-12 w-12 rounded-2xl border border-slate-800 bg-slate-900/50 flex items-center justify-center text-slate-400 font-mono text-lg font-bold shadow-md mb-4">
              {"</>"}
            </div>
            <p className="text-lg font-semibold text-slate-300 mb-2 tracking-tight">
              Coding Workspace
            </p>
            <p className="text-sm text-slate-500 max-w-xs leading-relaxed mx-auto">
              Your coding workspace is ready when you are. Start the coding
              phase to open the editor and run code in the sandbox.
            </p>
            <button
              type="button"
              onClick={() => {
                dispatch(setCodingStartRequested());
                dispatch({
                  type: "socket/emit",
                  payload: {
                    event: "start_coding",
                    data: { interviewId },
                  },
                });
              }}
              className="mt-6 rounded-xl border border-blue-500 bg-blue-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-400"
            >
              Start coding exercise
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
