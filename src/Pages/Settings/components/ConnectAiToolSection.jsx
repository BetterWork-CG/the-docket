import React from "react";
import { Button, Message } from "semantic-ui-react";
import SettingsSection from "./SettingsSection";
import { createMcpKey, fetchMcpStatus, revokeMcpKey } from "../../../services/jiraClient.js";
import { buildMcpConfig, MCP_CLIENTS as CLIENTS, MCP_KEY_PLACEHOLDER as KEY_PLACEHOLDER } from "./mcpConfig.js";
import "./connectAiTool.css";

const formatWhen = (value) => {
  if (!value) return "";
  const date = new Date(/Z$|[+-]\d\d:?\d\d$/.test(value) ? value : `${value.replace(" ", "T")}Z`);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
};

const ConnectAiToolSection = () => {
  const [status, setStatus] = React.useState(null);
  const [error, setError] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [newKey, setNewKey] = React.useState("");
  const [clientId, setClientId] = React.useState(CLIENTS[0].id);
  const [copied, setCopied] = React.useState("");

  const load = React.useCallback(async () => {
    try {
      setStatus(await fetchMcpStatus());
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load the AI tool connection.");
    }
  }, []);

  React.useEffect(() => { void load(); }, [load]);

  const run = async (action) => {
    setBusy(true);
    setError("");
    try {
      await action();
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "That did not work. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const turnOn = () => run(async () => { setNewKey((await createMcpKey())?.key || ""); });
  const turnOff = () => run(async () => { await revokeMcpKey(); setNewKey(""); });

  const copy = async (label, text) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(label);
      setTimeout(() => setCopied(""), 2000);
    } catch {
      setError("Copy failed. Select the text and copy it yourself.");
    }
  };

  const client = CLIENTS.find((item) => item.id === clientId) || CLIENTS[0];
  const config = status ? buildMcpConfig(client.id, { serverPath: status.serverPath, apiUrl: status.apiUrl, key: newKey }) : "";

  return (
    <SettingsSection
      title="Connect an AI tool"
      description="Let Claude, Copilot or Cursor read your open work and queue task updates for your review."
    >
      <div className="connect-ai-tool">
        <p>
          The Docket MCP server lets an AI tool on this computer read your open Jira work, goals and week, and add
          to-dos, My Tracker time and praise. It can <strong>queue</strong> a task update, but it can never post to Jira:
          queued updates wait on that issue's row in the Task Management results table until you edit them and click Post.
        </p>

        {error ? <Message negative size="small" content={error} /> : null}

        {status ? (
          <>
            <div className="connect-ai-tool__status" role="status">
              <span className={`connect-ai-tool__dot${status.enabled ? " is-on" : ""}`} aria-hidden="true" />
              {status.enabled
                ? <span>On{status.keyCreatedAt ? ` since ${formatWhen(status.keyCreatedAt)}` : ""}</span>
                : <span>Off. No AI tool can use The Docket.</span>}
            </div>

            <div className="connect-ai-tool__actions">
              <Button primary size="small" onClick={turnOn} loading={busy} disabled={busy}>
                {status.enabled ? "Create a new key" : "Turn on and create a key"}
              </Button>
              {status.enabled ? (
                <Button size="small" basic onClick={turnOff} disabled={busy}>Turn off</Button>
              ) : null}
            </div>
            {status.enabled ? (
              <p className="connect-ai-tool__hint">
                A new key replaces the old one, so AI tools set up with the old key stop working until you update them.
              </p>
            ) : null}

            {newKey ? (
              <Message warning size="small">
                <Message.Header>Copy your key now</Message.Header>
                <p>The Docket shows it only once. It is already filled in below.</p>
                <div className="connect-ai-tool__key">
                  <code>{newKey}</code>
                  <Button size="mini" onClick={() => copy("key", newKey)}>{copied === "key" ? "Copied" : "Copy key"}</Button>
                </div>
              </Message>
            ) : null}

            {status.enabled ? (
              <>
                <div className="connect-ai-tool__tabs" role="tablist" aria-label="AI tool">
                  {CLIENTS.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      role="tab"
                      aria-selected={item.id === client.id}
                      className={`connect-ai-tool__tab${item.id === client.id ? " is-active" : ""}`}
                      onClick={() => setClientId(item.id)}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
                <p className="connect-ai-tool__hint">{client.where}</p>
                <div className="connect-ai-tool__config">
                  <pre>{config}</pre>
                  <Button size="mini" onClick={() => copy("config", config)}>{copied === "config" ? "Copied" : "Copy"}</Button>
                </div>
                {!newKey ? (
                  <p className="connect-ai-tool__hint">Replace {KEY_PLACEHOLDER} with your key, or create a new key to fill it in.</p>
                ) : null}
                {!status.serverPathExists ? (
                  <Message info size="small" content="The MCP server file was not found next to this copy of The Docket. It runs from a source checkout of The Docket (with npm install done)." />
                ) : null}
                <p className="connect-ai-tool__hint">
                  Keep The Docket open while you use the AI tool. Try asking: “What's on my plate this week?” or
                  “Summarize what I just changed and queue an update on ABC-123.”
                </p>

                <h4 className="connect-ai-tool__subhead">Recent AI tool activity</h4>
                {status.activity?.length ? (
                  <ul className="connect-ai-tool__activity">
                    {status.activity.map((item) => (
                      <li key={item.id} className={item.ok ? "" : "is-failed"}>
                        <span className="connect-ai-tool__when">{formatWhen(item.at)}</span>
                        <code>{item.tool}</code>
                        <span>{item.ok ? item.detail : `Failed: ${item.detail}`}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="connect-ai-tool__hint">Nothing yet.</p>
                )}
              </>
            ) : null}
          </>
        ) : null}
      </div>
    </SettingsSection>
  );
};

export default ConnectAiToolSection;
