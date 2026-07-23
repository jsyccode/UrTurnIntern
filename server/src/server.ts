import { app } from "./app.js";
import { env } from "./config/env.js";

const server = app.listen(env.PORT, () => {
  console.log(`Backend running on http://localhost:${env.PORT}`);
});

server.on("error", (error: NodeJS.ErrnoException) => {
  if (error.code === "EADDRINUSE") {
    console.error(
      `[server] Port ${env.PORT} is already in use. Stop the existing process or free the port before starting the backend.`
    );
    process.exit(1);
  }

  console.error("[server] Unexpected server startup error:", error);
  process.exit(1);
});
