import { checkDatabricksAccess, cleanHostInput } from "../lib/databricksCheck.mjs";
import { HOST_INVALID_MESSAGE, tokenPageUrl } from "../../shared/databricksSetupGuide.mjs";

const readEnv = (name) => String(process.env[name] ?? "").trim();

export const registerDatabricksRoutes = (
  app,
  { withSiteOperation = (handler) => handler, check = checkDatabricksAccess } = {},
) => {
  // Credentials come only from process.env; nothing is read from the request.
  app.get(
    "/api/databricks/status",
    withSiteOperation((_req, res) => {
      const rawHost = readEnv("DATABRICKS_HOST");
      const cleaned = rawHost ? cleanHostInput(rawHost) : null;
      res.json({
        tokenSet: Boolean(readEnv("DATABRICKS_TOKEN")),
        hostConfigured: Boolean(rawHost),
        endpointConfigured: Boolean(readEnv("DATABRICKS_ENDPOINT")),
        // The workspace address is not secret; the token never leaves the server.
        tokenPageUrl: cleaned?.ok ? tokenPageUrl(cleaned.host) : null,
      });
    }),
  );

  app.post(
    "/api/databricks/test",
    withSiteOperation(async (_req, res) => {
      const rawHost = readEnv("DATABRICKS_HOST");
      const cleaned = rawHost ? cleanHostInput(rawHost) : { ok: true, host: "" };
      if (!cleaned.ok) {
        res.json({ ok: false, user: null, code: "host_invalid", message: HOST_INVALID_MESSAGE, checks: [] });
        return;
      }
      res.json(
        await check({
          host: cleaned.host,
          token: readEnv("DATABRICKS_TOKEN"),
          endpoint: readEnv("DATABRICKS_ENDPOINT"),
        }),
      );
    }),
  );
};
