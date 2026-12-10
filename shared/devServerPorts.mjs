// Vite dev server port range. The UI prefers 5173 and falls back to the next free
// port in this range when something else already holds it. The API's allowed
// origins and Electron's dev URL check both use this same range.
export const DEV_SERVER_PORT = 5173;
export const DEV_SERVER_PORT_ATTEMPTS = 10;

export function devServerPorts() {
  return Array.from({ length: DEV_SERVER_PORT_ATTEMPTS }, (_, index) => DEV_SERVER_PORT + index);
}

export function devServerOrigins() {
  return devServerPorts().flatMap((port) => [`http://localhost:${port}`, `http://127.0.0.1:${port}`]);
}

// Returns the origin of a loopback http URL on a dev server port, or null.
export function devServerOriginFromUrl(url) {
  try {
    const parsed = new URL(String(url || ""));
    if (parsed.protocol !== "http:" || parsed.username || parsed.password) return null;
    return devServerOrigins().includes(parsed.origin) ? parsed.origin : null;
  } catch {
    return null;
  }
}
