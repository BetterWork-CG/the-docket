// Starts the Vite dev server, then launches Electron pointed at whichever port
// Vite actually bound (5173, or the next free port when 5173 is taken).
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { createServer } from "vite";

const require = createRequire(import.meta.url);
const electronBinary = require("electron");

const server = await createServer();
await server.listen();
server.printUrls();

const devServerUrl = server.resolvedUrls?.local?.[0];
if (!devServerUrl) {
  console.error("[desktop:dev] Vite started but reported no local URL.");
  await server.close();
  process.exit(1);
}

console.log(`[desktop:dev] Launching Electron at ${devServerUrl}`);
const electron = spawn(electronBinary, ["."], {
  stdio: "inherit",
  env: { ...process.env, DOCKET_DEV_SERVER_URL: devServerUrl },
});

let shuttingDown = false;
const shutdown = async (code) => {
  if (shuttingDown) return;
  shuttingDown = true;
  if (electron.exitCode === null && !electron.killed) electron.kill("SIGTERM");
  await server.close().catch(() => {});
  process.exit(code);
};

electron.on("exit", (code) => void shutdown(code ?? 0));
electron.on("error", (error) => {
  console.error(`[desktop:dev] Could not start Electron: ${error.message}`);
  void shutdown(1);
});
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => void shutdown(0));
