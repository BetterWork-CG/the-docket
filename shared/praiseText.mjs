// Text for praise and feedback received, shared by the server (reports) and the UI (Add to chat).

export const PRAISE_REPORT_LIMIT = 60;

export const formatPraiseText = (entries = [], { title = "Praise and feedback received", from = "", to = "", limit = PRAISE_REPORT_LIMIT } = {}) => {
  const lines = [`## ${title}`];
  if (from || to) lines.push(`Received from ${from || "the start"} to ${to || "today"}.`);
  if (!entries.length) {
    lines.push("", "None logged in this range.");
    return lines.join("\n");
  }
  const sorted = [...entries].sort((a, b) => a.receivedDate.localeCompare(b.receivedDate) || a.id - b.id);
  lines.push("");
  for (const entry of sorted.slice(0, limit)) {
    const who = entry.fromName ? ` from ${entry.fromName}` : "";
    const goal = entry.goalTitle ? ` [goal: ${entry.goalTitle}]` : "";
    const link = entry.link ? ` (${entry.link})` : "";
    const quote = entry.text.replace(/\s*\r?\n\s*/g, " ");
    lines.push(`- ${entry.receivedDate}, ${entry.typeName}${who}${goal}: "${quote}"${link}`);
  }
  if (sorted.length > limit) lines.push(`- …and ${sorted.length - limit} more`);
  return lines.join("\n");
};
