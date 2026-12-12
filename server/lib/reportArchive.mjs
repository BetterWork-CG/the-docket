// Everything Task Management saves, including the personal reports (1:1 Prep, PWB Review,
// Week in review). Past Reports lists these under Task Management.
const WORK_WEEK_TYPES = new Set(["work_week_project_report", "work_week_one_on_one", "work_week_pwb_review", "week_in_review", "week_plan"]);
const sqlList = (values) => [...values].map((value) => `'${value}'`).join(", ");
const DASHBOARD_TYPES = new Set(["dashboard_report", "flow_report", "gantt_report"]);
const AD_HOC_TYPES = new Set(["chat_response"]);

export const REPORT_SOURCES = {
  WORK_WEEK: "work_week",
  DASHBOARD: "dashboard",
  ADHOC: "adhoc",
};

// Past Reports tabs. These are views over the stored rows, not stored values:
// "my_metrics" is what a person generates about their own work (My Metrics project
// reports, 1:1 Prep, PWB Review, Week in review, and the My Flow report saved from
// My Metrics); "task_management" is the rest of Task Management (week plans etc.).
export const ARCHIVE_VIEWS = {
  MY_METRICS: "my_metrics",
  TASK_MANAGEMENT: "task_management",
  ALL: "all",
};
const MY_METRICS_TYPES = new Set(["work_week_project_report", "work_week_one_on_one", "work_week_pwb_review", "week_in_review"]);
const MY_METRICS_FLOW_SQL = "(report_type = 'flow_report' AND COALESCE(json_extract(meta_json, '$.savedFrom'), '') = 'my_metrics')";
export const MY_METRICS_FLOW_SOURCE = "my_metrics";

const parseMeta = (value) => {
  try {
    const parsed = JSON.parse(String(value || "{}"));
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
};

export const mapGeneratedReportRow = (row, { includeContent = false } = {}) => {
  if (!row) {
    return null;
  }

  const meta = parseMeta(row.meta_json);
  // Full structured report data can be large; list rows only say that it exists.
  if (!includeContent && (meta.flowReport || meta.ganttReport)) {
    delete meta.flowReport;
    delete meta.ganttReport;
    meta.hasReportData = true;
  }
  const item = {
    id: Number(row.id),
    source: String(row.source || "").trim(),
    reportType: String(row.report_type || "").trim(),
    label: String(row.label || "").trim(),
    createdAt: row.created_at,
    meta,
  };

  if (includeContent) {
    item.content = String(row.content || "");
    item.report = item.content;
  }

  return item;
};

const normalizeCreatedAt = (value) => {
  const timestamp = String(value || "").trim();
  if (!timestamp) {
    return new Date().toISOString();
  }

  const parsed = new Date(timestamp);
  return Number.isNaN(parsed.getTime()) ? new Date().toISOString() : timestamp;
};

export const insertGeneratedReport = (
  db,
  { source, reportType, label, content, meta = {}, createdAt }
) => {
  const stmt = db.prepare(`
    INSERT INTO generated_reports (source, report_type, label, content, meta_json, created_at)
    VALUES (@source, @reportType, @label, @content, @metaJson, @createdAt)
  `);

  const result = stmt.run({
    source: String(source || "").trim(),
    reportType: String(reportType || "").trim(),
    label: String(label || "Report").trim(),
    content: String(content || ""),
    metaJson: JSON.stringify(meta && typeof meta === "object" ? meta : {}),
    createdAt: normalizeCreatedAt(createdAt),
  });

  return Number(result.lastInsertRowid);
};

const buildSourceWhereClause = (source) => {
  const normalizedSource = String(source || "").trim();
  if (normalizedSource === REPORT_SOURCES.WORK_WEEK) {
    // Everything Task Management stores, including types added later.
    return { whereSql: `WHERE (source = 'work_week' OR report_type IN (${sqlList(WORK_WEEK_TYPES)}))`, params: [] };
  }
  if (normalizedSource === ARCHIVE_VIEWS.MY_METRICS) {
    return { whereSql: `WHERE (report_type IN (${sqlList(MY_METRICS_TYPES)}) OR ${MY_METRICS_FLOW_SQL})`, params: [] };
  }
  if (normalizedSource === ARCHIVE_VIEWS.TASK_MANAGEMENT) {
    return { whereSql: `WHERE (source = 'work_week' OR report_type IN (${sqlList(WORK_WEEK_TYPES)})) AND report_type NOT IN (${sqlList(MY_METRICS_TYPES)})`, params: [] };
  }
  if (normalizedSource === REPORT_SOURCES.DASHBOARD) {
    return { whereSql: `WHERE (source = 'dashboard' OR report_type IN (${sqlList(DASHBOARD_TYPES)})) AND NOT ${MY_METRICS_FLOW_SQL}`, params: [] };
  }
  if (normalizedSource === REPORT_SOURCES.ADHOC) {
    return { whereSql: "WHERE source = 'adhoc' OR report_type = 'chat_response'", params: [] };
  }
  return { whereSql: "", params: [] };
};

export const listGeneratedReports = (db, { source, limit = 100 } = {}) => {
  const { whereSql } = buildSourceWhereClause(source);
  const rows = db
    .prepare(
      `SELECT id, source, report_type, label, meta_json, created_at
       FROM generated_reports
       ${whereSql}
       ORDER BY datetime(created_at) DESC, id DESC
       LIMIT ?`
    )
    .all(limit);

  return rows.map((row) => mapGeneratedReportRow(row));
};

/** Newest report of a type whose meta fields all equal `metaMatch` (full meta included). */
export const findLatestGeneratedReport = (db, { reportType, metaMatch = {}, scanLimit = 50 } = {}) => {
  const rows = db
    .prepare(
      `SELECT id, source, report_type, label, content, meta_json, created_at
       FROM generated_reports
       WHERE report_type = ?
       ORDER BY datetime(created_at) DESC, id DESC
       LIMIT ?`
    )
    .all(String(reportType || ""), scanLimit);
  for (const candidate of rows) {
    const item = mapGeneratedReportRow(candidate, { includeContent: true });
    if (Object.entries(metaMatch).every(([key, value]) => item.meta?.[key] === value)) return item;
  }
  return null;
};

export const getGeneratedReportById = (db, id) => {
  const row = db
    .prepare(
      `SELECT id, source, report_type, label, content, meta_json, created_at
       FROM generated_reports
       WHERE id = ?`
    )
    .get(Number(id));

  return mapGeneratedReportRow(row, { includeContent: true });
};

export const REPORT_LABEL_MAX = 200;
export const REPORT_CONTENT_MAX = 100000;

/**
 * Rename, edit and/or mark a saved report as kept ("Save report"). Only the fields given change.
 * Returns the updated item (with content), or null when the id does not exist.
 */
export const updateGeneratedReport = (db, id, { label, content, saved } = {}) => {
  const existing = db.prepare("SELECT id, meta_json FROM generated_reports WHERE id = ?").get(Number(id));
  if (!existing) return null;
  const sets = [];
  const params = [];
  if (label !== undefined) {
    sets.push("label = ?");
    params.push(String(label).trim().slice(0, REPORT_LABEL_MAX));
  }
  if (content !== undefined) {
    sets.push("content = ?");
    params.push(String(content));
  }
  if (saved !== undefined || content !== undefined) {
    const meta = parseMeta(existing.meta_json);
    if (saved !== undefined) {
      if (saved) meta.savedByUser = true;
      else delete meta.savedByUser;
      meta.savedAt = saved ? new Date().toISOString() : undefined;
    }
    if (content !== undefined) meta.editedAt = new Date().toISOString();
    sets.push("meta_json = ?");
    params.push(JSON.stringify(meta));
  }
  if (sets.length) db.prepare(`UPDATE generated_reports SET ${sets.join(", ")} WHERE id = ?`).run(...params, Number(id));
  return getGeneratedReportById(db, id);
};

export const deleteGeneratedReportById = (db, id) => {
  const result = db.prepare("DELETE FROM generated_reports WHERE id = ?").run(Number(id));
  return result.changes > 0;
};

// "Delete all" keeps what the person chose to keep: reports marked Saved and Week in review notes.
const KEEP_ON_BULK_DELETE_SQL = "COALESCE(json_extract(meta_json, '$.savedByUser'), 0) = 1 OR report_type = 'week_in_review'";

export const deleteGeneratedReportsBySource = (db, { source } = {}) => {
  const { whereSql } = buildSourceWhereClause(source);
  const scoped = whereSql ? `${whereSql.replace(/^WHERE /, "WHERE (")}) AND NOT (${KEEP_ON_BULK_DELETE_SQL})` : `WHERE NOT (${KEEP_ON_BULK_DELETE_SQL})`;
  const result = db.prepare(`DELETE FROM generated_reports ${scoped}`).run();
  return result.changes;
};

export const isWorkWeekReportType = (reportType) => WORK_WEEK_TYPES.has(reportType);
export const isDashboardReportType = (reportType) => DASHBOARD_TYPES.has(reportType);
export const isAdHocReportType = (reportType) => AD_HOC_TYPES.has(reportType);
