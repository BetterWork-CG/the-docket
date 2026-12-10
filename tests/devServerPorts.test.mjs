import test from "node:test";
import assert from "node:assert/strict";
import { DEV_SERVER_PORT, devServerOrigins, devServerOriginFromUrl, devServerPorts } from "../shared/devServerPorts.mjs";

test("dev server range starts at 5173 and is contiguous", () => {
  const ports = devServerPorts();
  assert.equal(ports[0], DEV_SERVER_PORT);
  assert.deepEqual(ports, ports.map((_, index) => DEV_SERVER_PORT + index));
  assert.ok(devServerOrigins().includes("http://localhost:5174"));
  assert.ok(devServerOrigins().includes("http://127.0.0.1:5174"));
});

test("only loopback http URLs on a dev port are accepted", () => {
  const last = devServerPorts().at(-1);
  for (const [url, expected] of [
    ["http://localhost:5173/", "http://localhost:5173"],
    ["http://localhost:5174/", "http://localhost:5174"],
    [`http://127.0.0.1:${last}/path`, `http://127.0.0.1:${last}`],
    [`http://localhost:${last + 1}/`, null],
    ["https://localhost:5173/", null],
    ["http://user:pass@localhost:5173/", null],
    ["http://evil.test:5173/", null],
    ["http://localhost:5173.evil.test/", null],
    ["not a url", null],
    [undefined, null],
  ]) {
    assert.equal(devServerOriginFromUrl(url), expected, String(url));
  }
});
