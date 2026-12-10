import { test } from "node:test";
import assert from "node:assert/strict";
import { buildMcpConfig, MCP_CLIENTS } from "../src/Pages/Settings/components/mcpConfig.js";

const options = { serverPath: "C:\\Users\\Pat Doe\\the-docket\\mcp\\docket-mcp.mjs", apiUrl: "http://127.0.0.1:8787", key: "dkt_abc" };

test("config snippets for each AI tool point at the MCP server with the key", () => {
  assert.deepEqual(MCP_CLIENTS.map((client) => client.id), ["claude-code", "claude-desktop", "vscode", "cursor"]);
  const desktop = JSON.parse(buildMcpConfig("claude-desktop", options));
  assert.deepEqual(desktop.mcpServers["the-docket"], { command: "node", args: [options.serverPath], env: { DOCKET_MCP_KEY: "dkt_abc", DOCKET_API_URL: "http://127.0.0.1:8787" } });
  const vscode = JSON.parse(buildMcpConfig("vscode", options));
  assert.equal(vscode.servers["the-docket"].type, "stdio");
  assert.deepEqual(JSON.parse(buildMcpConfig("cursor", options)), desktop);
  const command = buildMcpConfig("claude-code", options);
  assert.match(command, /^claude mcp add the-docket --env DOCKET_MCP_KEY=dkt_abc --env DOCKET_API_URL=http:\/\/127\.0\.0\.1:8787 -- node "C:\\Users\\Pat Doe/);
  assert.match(buildMcpConfig("claude-code", { ...options, key: "" }), /DOCKET_MCP_KEY=<your key>/);
});
