import express from "express";
import cors from "cors";
import "dotenv/config";

const app = express();

app.use(cors({ origin: process.env.CLIENT_ORIGIN }));
app.use(express.json());

app.get("/", (_req, res) => {
  res.json({ service: "intershiptracker-api", health: "/health" });
});

app.get("/health", (_req, res) => {
  res.json({ ok: true });
});

const port = Number(process.env.PORT) || 8000;
app.listen(port, () => {
  console.log(`api on :${port}`);
});
