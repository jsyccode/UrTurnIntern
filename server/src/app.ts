import cors from "cors";
import express from "express";
import { ZodError } from "zod";
import { env } from "./config/env.js";
import { AiServiceError, AI_ERROR_HTTP_STATUS } from "./modules/ai/aiRetryService.js";
import { AiFormatError } from "./modules/ai/aiJsonService.js";
import { healthRouter } from "./modules/health/healthRoutes.js";
import { applicationsRouter } from "./modules/applications/applicationRoutes.js";
import { resumesRouter } from "./modules/resumes/resumeRoutes.js";
import { jobContextsRouter } from "./modules/jobContexts/jobContextRoutes.js";
import { documentsRouter } from "./modules/documents/documentRoutes.js";
import { calendarEventsRouter } from "./modules/calendarEvents/calendarEventRoutes.js";
import { googleCalendarRouter } from "./modules/googleCalendar/googleCalendarRoutes.js";
import { googleMailRouter } from "./modules/googleMail/googleMailRoutes.js";
import { googleBootstrapRouter } from "./modules/google/googleBootstrapRoutes.js";
import { interviewPracticeRouter } from "./modules/interviewPractice/interviewPracticeRoutes.js";

export const app = express();

app.use(cors({ origin: env.CORS_ORIGIN }));
app.use(express.json());

app.get("/", (_req, res) => {
  res.json({
    service: "urturnintern-backend",
    status: "ok",
    docs: "This is a REST API backend, not a browsable site. See /api/health for a liveness check.",
    endpoints: [
      "/api/health",
      "/api/applications",
      "/api/resumes",
      "/api/job-contexts",
      "/api/documents",
      "/api/calendar-events",
      "/api/google-calendar",
      "/api/google-mail",
      "/api/google",
      "/api/interview-practice"
    ]
  });
});

app.use("/api/health", healthRouter);
app.use("/api/applications", applicationsRouter);
app.use("/api/resumes", resumesRouter);
app.use("/api/job-contexts", jobContextsRouter);
app.use("/api/documents", documentsRouter);
app.use("/api/calendar-events", calendarEventsRouter);
app.use("/api/google-calendar", googleCalendarRouter);
app.use("/api/google-mail", googleMailRouter);
app.use("/api/google", googleBootstrapRouter);
app.use("/api/interview-practice", interviewPracticeRouter);

app.use((req, res) => {
  res.status(404).json({ error: `Route not found: ${req.method} ${req.path}` });
});

app.use(
  (
    error: unknown,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction
  ) => {
    // A ZodError here is a genuine REQUEST-body validation failure — AI-output validation throws
    // AiFormatError instead (see parseAiResponse), so this branch no longer mislabels a model
    // formatting slip as the client's fault.
    if (error instanceof ZodError) {
      console.error("ZodError:", JSON.stringify(error.flatten(), null, 2));
      res.status(400).json({ error: "Invalid request body", issues: error.flatten() });
      return;
    }
    // The AI parsed but returned an unexpected shape — a transient model fumble, not a client error.
    // Report it as the same machine-readable "bad response" class the retry layer uses, so the client
    // shows one consistent reason (502 = bad upstream response) instead of a shape-specific message.
    if (error instanceof AiFormatError) {
      console.error("AiFormatError:", error.message, error.detail ?? "");
      res.status(AI_ERROR_HTTP_STATUS.ai_bad_response).json({ error: error.message, code: "ai_bad_response" });
      return;
    }
    // Any classified AI failure (quota, overload, timeout, upstream, bad response). `code` is
    // machine-readable so the client can pick the right message AND call-to-action — e.g. hide the
    // useless "Try again" button on a daily-quota hit, which won't recover until the quota resets.
    if (error instanceof AiServiceError) {
      res.status(AI_ERROR_HTTP_STATUS[error.code]).json({ error: error.message, code: error.code });
      return;
    }
    // Full detail stays server-side only. Any error reaching this fallback
    // hasn't been classified into one of the safe-to-share types above, so
    // its raw message could carry internal detail (a Supabase error message,
    // a file path, a stray stack fragment) that shouldn't reach the client.
    console.error(error);
    res.status(500).json({ error: "Something went wrong. Please try again." });
  }
);
