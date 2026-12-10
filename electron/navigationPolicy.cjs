function isAppNavigation(url, { appOrigin }) {
  try {
    const parsed = new URL(url);
    return !parsed.username && !parsed.password &&
      (parsed.protocol === "http:" || parsed.protocol === "https:") && parsed.origin === appOrigin;
  } catch {
    return false;
  }
}

function isAllowedExternalUrl(url, { jiraHosts, externalHosts }) {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" && !parsed.username && !parsed.password && !parsed.port &&
      (jiraHosts.includes(parsed.hostname) || externalHosts.includes(parsed.hostname));
  } catch {
    return false;
  }
}

// Hostname of the configured Databricks workspace (https only, no port or credentials), or "".
function getDatabricksHostname(value) {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  try {
    const parsed = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`);
    if (parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.port) return "";
    return parsed.hostname.toLowerCase();
  } catch {
    return "";
  }
}

module.exports = { isAppNavigation, isAllowedExternalUrl, getDatabricksHostname };
