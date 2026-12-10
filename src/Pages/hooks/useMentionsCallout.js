import React from "react";
import { fetchJiraMentions, setJiraMentionsSeen } from "../../services/jiraClient.js";

const AUTO_REFRESH_MS = 15 * 60 * 1000;

/** Loads Jira @-mentions of the current user and tracks which ones are marked seen. */
export const useMentionsCallout = (enabled, lookbackDays) => {
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState("");
  const [data, setData] = React.useState(null);
  const [reloadToken, setReloadToken] = React.useState(0);

  React.useEffect(() => {
    if (!enabled) {
      return undefined;
    }
    let cancelled = false;
    setLoading(true);
    setError("");
    fetchJiraMentions({ days: lookbackDays })
      .then((result) => {
        if (!cancelled) setData(result || null);
      })
      .catch((fetchError) => {
        if (!cancelled) {
          setError(fetchError instanceof Error ? fetchError.message : "Failed to load mentions");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [enabled, lookbackDays, reloadToken]);

  React.useEffect(() => {
    if (!enabled) return undefined;
    const timer = window.setInterval(() => setReloadToken((token) => token + 1), AUTO_REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [enabled]);

  const refresh = React.useCallback(() => setReloadToken((token) => token + 1), []);

  const setSeen = React.useCallback(async (ids, seen = true) => {
    const list = (Array.isArray(ids) ? ids : [ids]).filter(Boolean);
    if (!list.length) return;
    const idSet = new Set(list);
    // Optimistic: flip locally, roll back if the save fails.
    setData((prev) => prev && ({
      ...prev,
      items: prev.items.map((item) => (idSet.has(item.id) ? { ...item, seen } : item)),
    }));
    try {
      await setJiraMentionsSeen(list, seen);
    } catch (saveError) {
      setData((prev) => prev && ({
        ...prev,
        items: prev.items.map((item) => (idSet.has(item.id) ? { ...item, seen: !seen } : item)),
      }));
      setError(saveError instanceof Error ? saveError.message : "Could not save seen mentions");
    }
  }, []);

  const items = React.useMemo(() => (Array.isArray(data?.items) ? data.items : []), [data]);
  const newCount = React.useMemo(() => items.filter((item) => !item.seen).length, [items]);

  return {
    loading,
    error,
    items,
    newCount,
    days: data?.days || lookbackDays,
    truncated: Boolean(data?.truncated),
    failedIssues: Number(data?.failedIssues || 0),
    refreshedAt: data?.refreshedAt || "",
    refresh,
    setSeen,
  };
};
