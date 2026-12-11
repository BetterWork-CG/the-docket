/** The numbered questions under a "Questions for you" line, or [] when there are none. */
export const parseReportQuestions = (text) => {
  const lines = String(text || "").split(/\r?\n/);
  const start = lines.findIndex((line) => /questions for you/i.test(line));
  if (start < 0) return [];
  const questions = [];
  for (const line of lines.slice(start + 1)) {
    const match = /^\s*(?:\d+[.)]|[-*])\s+(.+?)\s*$/.exec(line);
    if (match) {
      questions.push(match[1].replace(/\*\*/g, "").trim());
      continue;
    }
    if (line.trim() === "") continue;
    if (questions.length) break;
  }
  return questions.slice(0, 5);
};
