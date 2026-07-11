import cors from "cors";
import express from "express";
import { ZodError } from "zod";
import { env } from "./config/env.js";
import { healthRouter } from "./modules/health/healthRoutes.js";
import { applicationsRouter } from "./modules/applications/applicationRoutes.js";
import { resumesRouter } from "./modules/resumes/resumeRoutes.js";
import { jobContextsRouter } from "./modules/jobContexts/jobContextRoutes.js";
import { documentsRouter } from "./modules/documents/documentRoutes.js";
import { calendarEventsRouter } from "./modules/calendarEvents/calendarEventRoutes.js";
import { googleCalendarRouter } from "./modules/googleCalendar/googleCalendarRoutes.js";
import { googleMailRouter } from "./modules/googleMail/googleMailRoutes.js";

export const app = express();

app.use(cors({ origin: env.CORS_ORIGIN }));
app.use(express.json());

app.use("/api/health", healthRouter);
app.use("/api/applications", applicationsRouter);
app.use("/api/resumes", resumesRouter);
app.use("/api/job-contexts", jobContextsRouter);
app.use("/api/documents", documentsRouter);
app.use("/api/calendar-events", calendarEventsRouter);
app.use("/api/google-calendar", googleCalendarRouter);
app.use("/api/google-mail", googleMailRouter);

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
    if (error instanceof ZodError) {
      res.status(400).json({ error: "Invalid request body", issues: error.flatten() });
      return;
    }
    console.error(error);
    res.status(error instanceof Error ? 500 : 500).json({
      error: error instanceof Error ? error.message : "Something went wrong"
    });
  }
);
