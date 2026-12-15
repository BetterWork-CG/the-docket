// Config snippets for Settings > Connect an AI tool.

export const MCP_KEY_PLACEHOLDER = "<your key>";

export const MCP_CLIENTS = [
  { id: "claude-code", label: "Claude Code", where: "Run this in a terminal:" },
  { id: "claude-desktop", label: "Claude Desktop", where: "Claude Desktop > Settings > Developer > Edit config, then add this to claude_desktop_config.json and restart Claude Desktop:" },
  { id: "vscode", label: "VS Code (Copilot)", where: "Add this to .vscode/mcp.json in your project (or run MCP: Open User Configuration):" },
  { id: "cursor", label: "Cursor", where: "Add this to ~/.cursor/mcp.json (or .cursor/mcp.json in a project):" },
];

const quoteArg = (value) => (/[\s"]/.test(value) ? `"${value.replace(/"/g, '\\"')}"` : value);

export const buildMcpConfig = (clientId, { serverPath, apiUrl, key }) => {
  const env = { DOCKET_MCP_KEY: key || MCP_KEY_PLACEHOLDER, DOCKET_API_URL: apiUrl };
  const stdio = { command: "node", args: [serverPath], env };
  if (clientId === "claude-code") {
    return `claude mcp add the-docket --env DOCKET_MCP_KEY=${env.DOCKET_MCP_KEY} --env DOCKET_API_URL=${apiUrl} -- node ${quoteArg(serverPath)}`;
  }
  if (clientId === "vscode") return JSON.stringify({ servers: { "the-docket": { type: "stdio", ...stdio } } }, null, 2);
  return JSON.stringify({ mcpServers: { "the-docket": stdio } }, null, 2);
};

