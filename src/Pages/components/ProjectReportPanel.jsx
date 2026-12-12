import { COMBINED_REPORT_CONTEXT, combinedReportRunKey, buildCombinedReportSummary, loadCombinedReportHistory } from "../combinedWorkReports.js";
import { FiFileText } from "react-icons/fi";
import { buildSummaryFromIssues, monthsAgoDateString } from "../reportSummary.js";
import { getSiteContext } from "../../utils/siteContextStore.js";
import React from "react";
import { usePersistedState } from "../hooks/usePersistedState.js";
import { Link } from "react-router-dom";
import { Button, Checkbox, Form } from "semantic-ui-react";
import CollapsibleSection from "../../Components/CollapsibleSection";
import ReportOutput from "../../Components/ReportOutput";
import GoalsEditor from "./goals/GoalsEditor";
import { parseReportQuestions, ReportAddNotes, ReportQuestions, ReportSaveBar, SavedReviewsList } from "./review/CareerReportResult";
import "./goals/goals.css";
import { useApiConnection, OFFLINE_REASON } from "../../hooks/useApiConnection.jsx";
import { useReportClipboard } from "../../hooks/useReportClipboard";
import {
  fetchAppSettings,
  fetchChatStatus,
  fetchGoals,
  fetchJiraSearchAll,
  fetchLatestJiraCommentsBulk,
  fetchRecentlyNotedIssueKeys,
  generateProjectReport,
  saveAppSettings,
} from "../../services/jiraClient";
import { saveChatSessionArtifact } from "../../utils/chatSessionContext";
import { buildParentMostRecentDoneDateMap } from "../../utils/jiraIssueDoneDates.js";
import {
  runBackgroundJob,
  useAttachBackgroundJob,
  useBackgroundJobRunning,
  workWeekProjectReportJobId,
} from "../../hooks/useBackgroundJobs.js";
import {
  clearWorkWeekProjectReport,
  getWorkWeekRunKey,
  loadWorkWeekProjectReport,
  saveWorkWeekProjectReport,
} from "../../utils/pageReportPersistence";

const REPORT_TYPE_OPTIONS = [
  {
    value: "status",
    label: "Status Report",
    description: "How this project is tracking — completion, what needs attention, next steps.",
  },
  {
    value: "one_on_one",
    label: "1:1 Prep",
    description: "Short talking points for your weekly or biweekly 1:1 with your manager.",
  },
  {
    value: "pwb",
    label: "PWB Review",
    description: "Self-assessment language for a quarterly, mid-year, or yearly PWB review.",
  },
];

const PWB_PERIOD_OPTIONS = [
  { value: "quarterly", label: "Quarterly" },
  { value: "mid_year", label: "Mid-Year" },
  { value: "yearly", label: "Yearly" },
];

const ALL_WORK_MONTHS_OPTIONS = [3, 6, 12];

const STORY_CHIPS = [
  { label: "Ready for the next level", text: "I want to show I'm ready for the next level." },
  { label: "Cross-team impact", text: "I want to highlight impact beyond my own team." },
  { label: "Explain a tough stretch", text: "I want to explain a tough stretch honestly and what I did about it." },
  { label: "Growth in a new skill", text: "I want to show growth in a new skill." },
  { label: "Steady, reliable delivery", text: "I want to show steady, reliable delivery." },
];

const USER_GOALS_SETTINGS_KEY = "work_week_report_user_goals";
const COMPANY_GOALS_SETTINGS_KEY = "work_week_report_company_goals";

const ProjectReportPanel = ({ run, jiraRowPriorities, jqlRuns = [], scope, combinedSites = [] }) => {
  const combined = scope === "combined-work";
  const siteContext = React.useRef(combined ? COMBINED_REPORT_CONTEXT : getSiteContext()).current;
  const instanceId = combined ? siteContext : siteContext?.instanceId;
  const { online } = useApiConnection();
  const [reportType, setReportType] = usePersistedState("project-report-type", "status", { siteScoped: true });
  const [pwbPeriod, setPwbPeriod] = usePersistedState("project-report-pwb-period", "quarterly", { siteScoped: true });
  const [includeStrengthsGrowth, setIncludeStrengthsGrowth] = usePersistedState("project-report-strengths-growth", false, { siteScoped: true });
  // Personal tracker data is site-independent, so this choice is too. Off by default because
  // ticking it sends tracked hours (including time off) to the AI provider with the report.
  const [includeTracker, setIncludeTracker] = usePersistedState("project-report-include-tracker", false);
  // PWB Review / 1:1 Prep: build the report around my own Jira work and my Quick log praise.
  const [includeMyWork, setIncludeMyWork] = usePersistedState("project-report-include-my-work", true);
  const [includePraise, setIncludePraise] = usePersistedState("project-report-include-praise", true);
  const [savedListKey, setSavedListKey] = React.useState(0);
  const outputRef = React.useRef(null);
  const [reportScope, setReportScope] = usePersistedState("project-report-scope", "current", { siteScoped: true });
  const [allWorkMonths, setAllWorkMonths] = usePersistedState("project-report-all-work-months", 3, { siteScoped: true });
  const runKey = combined ? combinedReportRunKey(combinedSites, { reportScope, allWorkMonths, reportType, pwbPeriod }) : getWorkWeekRunKey(run);
  const jobId = workWeekProjectReportJobId(runKey, siteContext);
  const currentJob = React.useRef(jobId);
  currentJob.current = jobId;
  const persisted = loadWorkWeekProjectReport(runKey, instanceId);
  const coverageNotices = combined ? buildCombinedReportSummary(combinedSites).notices : [];

  const [reportPending, setReportPending] = React.useState(false);
  const bgReportRunning = useBackgroundJobRunning(jobId);
  const loading = reportPending || bgReportRunning;
  const [report, setReport] = React.useState(persisted?.report ?? null);
  const [error, setError] = React.useState("");
  const [chatStatus, setChatStatus] = React.useState(null);

  React.useEffect(() => {
    fetchChatStatus().then(setChatStatus).catch(() => {});
  }, []);
  const { copied, handleCopy, handleDownload } = useReportClipboard(report);

  const [userGoals, setUserGoals] = usePersistedState("project-report-user-goals", "", { siteScoped: true });
  const [includeCompanyGoals, setIncludeCompanyGoals] = usePersistedState("project-report-include-company-goals", false, { siteScoped: true });
  const [companyGoals, setCompanyGoals] = usePersistedState("project-report-company-goals", "", { siteScoped: true });
  const [goalsLoaded, setGoalsLoaded] = React.useState(false);

  React.useEffect(() => {
    let cancelled = false;
    fetchAppSettings({ siteContext })
      .then((settings) => {
        if (cancelled) return;
        const savedUserGoals = String(settings?.[USER_GOALS_SETTINGS_KEY] || "");
        const savedCompanyGoals = String(settings?.[COMPANY_GOALS_SETTINGS_KEY] || "");
        if (savedUserGoals) setUserGoals((prev) => prev || savedUserGoals);
        if (savedCompanyGoals) {
          setCompanyGoals((prev) => prev || savedCompanyGoals);
          setIncludeCompanyGoals((prev) => prev || true);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setGoalsLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleClearSavedUserGoals = () => {
    setUserGoals("");
    saveAppSettings({ [USER_GOALS_SETTINGS_KEY]: "" }, { siteContext }).catch(() => {});
  };

  const handleClearSavedCompanyGoals = () => {
    setCompanyGoals("");
    saveAppSettings({ [COMPANY_GOALS_SETTINGS_KEY]: "" }, { siteContext }).catch(() => {});
  };

  const isCareerReport = reportType === "one_on_one" || reportType === "pwb";

  // Saved goals (My Tracker → My goals) are site-independent. All are included unless unticked here.
  const [savedGoals, setSavedGoals] = React.useState([]);
  const [excludedGoalIds, setExcludedGoalIds] = usePersistedState("project-report-excluded-goal-ids", [], {
    sanitize: (value, fallback) => (Array.isArray(value) ? value.filter(Number.isInteger) : fallback),
  });
  const [goalsEditorOpen, setGoalsEditorOpen] = React.useState(false);
  const loadSavedGoals = React.useCallback(() => {
    fetchGoals().then((items) => setSavedGoals(Array.isArray(items) ? items : [])).catch(() => setSavedGoals([]));
  }, []);
  React.useEffect(() => {
    if (isCareerReport) loadSavedGoals();
  }, [isCareerReport, loadSavedGoals]);
  const selectedGoalIds = savedGoals.filter((goal) => !excludedGoalIds.includes(goal.id)).map((goal) => goal.id);
  // How the person wants the career report told. Site-independent, like goals.
  const [story, setStory] = usePersistedState("project-report-story", "");
  const [reportLength, setReportLength] = usePersistedState("project-report-length", "standard");
  const [audience, setAudience] = usePersistedState("project-report-audience", "manager");
  const [pwbAudience, setPwbAudience] = usePersistedState("project-report-pwb-audience", "manager");
  const [tone, setTone] = usePersistedState("project-report-tone", "professional");
  // Let the AI end the draft with follow-up questions, and revise with my answers.
  const [askQuestions, setAskQuestions] = usePersistedState("project-report-ask-questions", true);
  const [clarifications, setClarifications] = React.useState([]);
  // "Anything else to add or point out?" notes typed after a draft; kept across revisions.
  const [addedNotes, setAddedNotes] = React.useState([]);
  const [includeEvidenceGaps, setIncludeEvidenceGaps] = usePersistedState("project-report-evidence-gaps", true);
  const [includeSavedWeeks, setIncludeSavedWeeks] = usePersistedState("project-report-saved-weeks", true, { siteScoped: true });
  const addStoryChip = (text) => setStory((prev) => (prev.trim() ? `${prev.trim()} ${text}` : text));
  const toggleSavedGoal = (id) => setExcludedGoalIds((prev) => (prev.includes(id) ? prev.filter((value) => value !== id) : [...prev, id]));

  const otherRuns = React.useMemo(() => {
    if (combined) return [];
    return (jqlRuns || []).filter(
      (r) =>
        r.index !== run.index &&
        !r.isDrillDown &&
        !r.isPendingDrillDown &&
        String(r.jql || "").trim() &&
        String(r.label || "").trim()
    );
  }, [jqlRuns, run.index, combined]);

  React.useEffect(() => {
    const saved = loadWorkWeekProjectReport(runKey, instanceId);
    setReport(saved?.report ?? null);
    setError("");
    setReportPending(false);
  }, [runKey]);

  const applyReport = React.useCallback((result, completedJobId = jobId) => {
    if (!result || currentJob.current !== completedJobId) return;
    setReport(result);
    setSavedListKey((value) => value + 1);
    // Bring the finished report into view; it sits below a long form.
    window.requestAnimationFrame?.(() => outputRef.current?.scrollIntoView?.({ behavior: "smooth", block: "start" }));
  }, [jobId]);

  const showReport = React.useCallback((next) => {
    setReport(next);
    setError("");
    saveWorkWeekProjectReport(runKey, { report: next, runLabel: next.label, jql: "" }, instanceId);
    window.requestAnimationFrame?.(() => outputRef.current?.scrollIntoView?.({ behavior: "smooth", block: "start" }));
  }, [runKey, instanceId]);

  const handleReportSaved = React.useCallback((next) => {
    setReport(next);
    saveWorkWeekProjectReport(runKey, { report: next, runLabel: next.label, jql: "" }, instanceId);
    setSavedListKey((value) => value + 1);
  }, [runKey, instanceId]);

  useAttachBackgroundJob(jobId, {
    onSuccess: applyReport,
    onError: (err, completedJobId) => {
      if (currentJob.current !== completedJobId) return;
      setError(err instanceof Error ? err.message : "Report generation failed");
    },
    onFinally: (completedJobId) => {
      if (currentJob.current === completedJobId) setReportPending(false);
    },
  });

  const handleGenerate = (event, answers = null, note = "") => {
    // A fresh Generate starts over; a revision keeps earlier answers and notes and adds the new ones.
    const revising = Array.isArray(answers) || Boolean(note);
    const nextClarifications = revising ? [...clarifications, ...(answers || [])].slice(-5) : [];
    const nextNotes = revising ? [...addedNotes, ...(note ? [note] : [])].slice(-5) : [];
    setClarifications(nextClarifications);
    setAddedNotes(nextNotes);
    setReportPending(true);
    setError("");
    setReport(null);

    const jobLabel =
      reportType === "one_on_one"
        ? "Generating 1:1 prep"
        : reportType === "pwb"
          ? "Generating PWB review draft"
          : "Generating project report";

    runBackgroundJob(jobId, {
      label: jobLabel,
      siteContext,
      run: async (signal) => {
        if (isCareerReport) {
          const toSave = {};
          if (userGoals.trim()) toSave[USER_GOALS_SETTINGS_KEY] = userGoals.trim();
          if (includeCompanyGoals && companyGoals.trim()) {
            toSave[COMPANY_GOALS_SETTINGS_KEY] = companyGoals.trim();
          }
          if (Object.keys(toSave).length > 0) {
            if (combined) await saveAppSettings(toSave, { siteContext });
            else saveAppSettings(toSave, { siteContext }).catch(() => {});
          }
        }

        let scopeLabel = run.label || `Run ${(run.index || 0) + 1}`;
        let scopeJql = run.jql || "";
        let summary;

        const { dueFieldId, mrdFieldId } = run;

        if (combined) {
          scopeLabel = reportScope === "all_work" ? `Combined Work — past ${allWorkMonths} months` : "Combined Work";
          scopeJql = reportScope === "all_work" ? `Assigned work history, past ${allWorkMonths} months, across selected saved entries` : "Unfinished assigned work across selected saved entries";
          summary = reportScope === "all_work"
            ? await loadCombinedReportHistory({ sites: combinedSites, months: allWorkMonths, signal })
            : buildCombinedReportSummary(combinedSites);
        } else if (reportScope === "all_work") {
          scopeLabel = `All my assigned work — past ${allWorkMonths} months`;
          const cutoff = monthsAgoDateString(allWorkMonths);
          // Jira `updated` includes automated field bumps; use status/assignee changelog instead.
          scopeJql = `assignee = currentUser() AND (status changed after "${cutoff}" OR assignee changed after "${cutoff}") ORDER BY updated DESC`;

          // Notes/comments are not changelog fields; pull assigned issues and match locally.
          const [{ issues: changedIssues }, notedKeys, { issues: allAssignedIssues }] =
            await Promise.all([
              fetchJiraSearchAll({ jql: scopeJql, maxTotal: 500 }),
              fetchRecentlyNotedIssueKeys(cutoff).catch(() => []),
              fetchJiraSearchAll({ jql: "assignee = currentUser()", maxTotal: 500 }),
            ]);

          const issues = changedIssues || [];
          const knownKeys = new Set(issues.map((iss) => iss.key));
          const notedKeySet = new Set(notedKeys);

          for (const iss of allAssignedIssues || []) {
            if (!knownKeys.has(iss.key) && notedKeySet.has(iss.key)) {
              issues.push(iss);
              knownKeys.add(iss.key);
            }
          }

          const remainingCandidates = (allAssignedIssues || []).filter(
            (iss) => !knownKeys.has(iss.key)
          );
          if (remainingCandidates.length > 0) {
            const latestComments = await fetchLatestJiraCommentsBulk(
              remainingCandidates.map((iss) => iss.key)
            ).catch(() => ({}));
            for (const iss of remainingCandidates) {
              const created = String(latestComments?.[iss.key]?.created || "");
              if (created && created.slice(0, 10) >= cutoff) {
                issues.push(iss);
                knownKeys.add(iss.key);
              }
            }
          }

          const parentMostRecentDoneDateByKey = await buildParentMostRecentDoneDateMap(
            issues,
            mrdFieldId
          );
          summary = buildSummaryFromIssues(issues, jiraRowPriorities, {
            dueFieldId,
            mrdFieldId,
            parentMostRecentDoneDateByKey,
          });
        } else if (reportScope !== "current") {
          const otherRun = otherRuns.find((r) => r.index === reportScope);
          if (otherRun) {
            scopeLabel = otherRun.label || scopeLabel;
            scopeJql = otherRun.jql || "";
            if (otherRun.issues?.length) {
              const parentMostRecentDoneDateByKey =
                otherRun.parentMostRecentDoneDateByKey ||
                (await buildParentMostRecentDoneDateMap(otherRun.issues, mrdFieldId));
              summary = buildSummaryFromIssues(otherRun.issues, jiraRowPriorities, {
                dueFieldId,
                mrdFieldId,
                parentMostRecentDoneDateByKey,
              });
            } else {
              const { issues } = await fetchJiraSearchAll({ jql: scopeJql, maxTotal: 500 });
              const parentMostRecentDoneDateByKey = await buildParentMostRecentDoneDateMap(
                issues || [],
                mrdFieldId
              );
              summary = buildSummaryFromIssues(issues || [], jiraRowPriorities, {
                dueFieldId,
                mrdFieldId,
                parentMostRecentDoneDateByKey,
              });
            }
          }
        }

        if (!summary) {
          summary = buildSummaryFromIssues(run.issues || [], jiraRowPriorities, {
            dueFieldId,
            mrdFieldId,
            parentMostRecentDoneDateByKey: run.parentMostRecentDoneDateByKey,
          });
        }

        const result = await generateProjectReport({
          label: scopeLabel,
          jql: scopeJql,
          summary,
          reportType,
          pwbPeriod: reportType === "pwb" ? pwbPeriod : undefined,
          userGoals: isCareerReport ? userGoals.trim() : undefined,
          companyGoals: isCareerReport && includeCompanyGoals ? companyGoals.trim() : undefined,
          includeStrengthsGrowth,
          includeTracker: isCareerReport && includeTracker,
          goalIds: isCareerReport && savedGoals.length ? selectedGoalIds : undefined,
          story: isCareerReport ? story.trim() || undefined : undefined,
          reportLength: isCareerReport ? reportLength : undefined,
          audience: reportType === "one_on_one" ? audience : undefined,
          pwbAudience: reportType === "pwb" ? pwbAudience : undefined,
          tone: isCareerReport ? tone : undefined,
          askQuestions: isCareerReport ? askQuestions : undefined,
          clarifications: isCareerReport && nextClarifications.length ? nextClarifications : undefined,
          addedNotes: isCareerReport && nextNotes.length ? nextNotes : undefined,
          includeEvidenceGaps: isCareerReport && includeEvidenceGaps,
          includeSavedWeeks: isCareerReport && includeSavedWeeks,
          includeMyWork: isCareerReport ? includeMyWork : undefined,
          includePraise: isCareerReport ? includePraise : undefined,
          combinedSources: combined ? combinedSites.map(site => ({ instanceId: site.instanceId, displayName: site.displayName, siteHost: site.siteHost, status: site.status, message: site.message, sourceContext: site.sourceContext })) : undefined,
          reportQueryScope: combined ? { reportScope, months: reportScope === "all_work" ? allWorkMonths : undefined } : undefined,
        }, { siteContext, signal });
        saveWorkWeekProjectReport(runKey, {
          report: result,
          runLabel: scopeLabel,
          jql: scopeJql,
        }, instanceId);
        saveChatSessionArtifact({
          type: "work_week_project_report",
          label: result.label || scopeLabel,
          content: result.report,
          meta: { jql: scopeJql, ...(combined ? { scope: "combined-work", sources: summary.sources.map(({instanceId, displayName, siteHost}) => ({instanceId, displayName, siteHost})), notices: summary.notices } : {}) },
        }, instanceId);
        return result;
      },
    })
      .then(applyReport)
      .catch((err) => {
        if (currentJob.current === jobId) setError(err instanceof Error ? err.message : "Report generation failed");
      })
      .finally(() => { if (currentJob.current === jobId) setReportPending(false); });
  };

  const handleClearReport = () => {
    clearWorkWeekProjectReport(runKey, instanceId);
    setReport(null);
    setError("");
  };

  return (
    <CollapsibleSection title={combined ? "Combined Work Report" : "Project Report"} icon={<FiFileText />}>
      {coverageNotices.length > 0 ? (
        <p role="status">Incomplete coverage: {coverageNotices.join("; ")}. Reports retain these notices.</p>
      ) : null}
      <p className="app-report-type-label">Report scope</p>
      <div className="app-report-type-grid">
        <button
          type="button"
          className={`app-report-type-btn${reportScope === "current" ? " app-report-type-btn--active" : ""}`}
          onClick={() => setReportScope("current")}
        >
          <span className="app-report-type-btn-label">Current query results</span>
          <span className="app-report-type-btn-desc">
            {run.label || `Run ${(run.index || 0) + 1}`} — what's already loaded above.
          </span>
        </button>
        <button
          type="button"
          className={`app-report-type-btn${reportScope === "all_work" ? " app-report-type-btn--active" : ""}`}
          onClick={() => setReportScope("all_work")}
        >
          <span className="app-report-type-btn-label">All my assigned work</span>
          <span className="app-report-type-btn-desc">
            Open and closed — status changes, reassignments, or notes in the window.
          </span>
        </button>
        {otherRuns.map((r) => (
          <button
            key={r.index}
            type="button"
            className={`app-report-type-btn${reportScope === r.index ? " app-report-type-btn--active" : ""}`}
            onClick={() => setReportScope(r.index)}
          >
            <span className="app-report-type-btn-label">{r.label}</span>
            <span className="app-report-type-btn-desc">Another query slot on this page.</span>
          </button>
        ))}
      </div>

      {reportScope === "all_work" ? (
        <Form.Group inline className="app-report-pwb-period-group">
          {ALL_WORK_MONTHS_OPTIONS.map((months) => (
            <Form.Radio
              key={months}
              label={`Past ${months} months`}
              checked={allWorkMonths === months}
              onChange={() => setAllWorkMonths(months)}
            />
          ))}
        </Form.Group>
      ) : null}

      <p className="app-report-type-label">Report type</p>
      <div className="app-report-type-grid">
        {REPORT_TYPE_OPTIONS.map((opt) => (
          <button
            key={opt.value}
            type="button"
            className={`app-report-type-btn${reportType === opt.value ? " app-report-type-btn--active" : ""}`}
            onClick={() => setReportType(opt.value)}
          >
            <span className="app-report-type-btn-label">{opt.label}</span>
            <span className="app-report-type-btn-desc">{opt.description}</span>
          </button>
        ))}
      </div>

      {reportType === "pwb" ? (
        <Form.Group inline className="app-report-pwb-period-group">
          {PWB_PERIOD_OPTIONS.map((opt) => (
            <Form.Radio
              key={opt.value}
              label={opt.label}
              checked={pwbPeriod === opt.value}
              onChange={() => setPwbPeriod(opt.value)}
            />
          ))}
        </Form.Group>
      ) : null}

      <Checkbox
        label="Call out strengths & growth areas"
        checked={includeStrengthsGrowth}
        onChange={(_e, { checked }) => setIncludeStrengthsGrowth(Boolean(checked))}
        className="app-report-strengths-growth-toggle"
      />

      {isCareerReport ? (
        <Form className="app-report-goals-form">
          <div className="report-story">
            <label htmlFor="report-story-text" className="report-story-label">What story do you want to tell? (optional)</label>
            <div className="report-story-chips" role="group" aria-label="Story ideas">
              {STORY_CHIPS.map((chip) => (
                <button key={chip.label} type="button" className="report-story-chip" onClick={() => addStoryChip(chip.text)}>{chip.label}</button>
              ))}
            </div>
            <textarea
              id="report-story-text"
              rows={2}
              maxLength={1500}
              value={story}
              placeholder="For example: I'm ready for the next level because I led the migration end to end and mentored two new teammates."
              onChange={(e) => setStory(e.target.value)}
            />
            <div className="report-story-options">
              <label>
                Length
                <select value={reportLength} onChange={(e) => setReportLength(e.target.value)}>
                  <option value="short">Short</option>
                  <option value="standard">Standard</option>
                  <option value="detailed">Detailed</option>
                </select>
              </label>
              {reportType === "pwb" ? (
                <label>
                  Written for
                  <select value={pwbAudience} onChange={(e) => setPwbAudience(e.target.value)}>
                    <option value="manager">My manager</option>
                    <option value="technical">A technical reader</option>
                    <option value="executive">An executive</option>
                    <option value="peer">Peers and teammates</option>
                  </select>
                </label>
              ) : null}
              <label>
                Tone
                <select value={tone} onChange={(e) => setTone(e.target.value)}>
                  <option value="polished">Very professional</option>
                  <option value="professional">Professional, plain</option>
                  <option value="conversational">Conversational</option>
                </select>
              </label>
              {reportType === "one_on_one" ? (
                <label>
                  Meeting with
                  <select value={audience} onChange={(e) => setAudience(e.target.value)}>
                    <option value="manager">My manager</option>
                    <option value="skip_level">A skip-level leader</option>
                  </select>
                </label>
              ) : null}
              <label className="report-story-check">
                <input type="checkbox" checked={includeEvidenceGaps} onChange={(e) => setIncludeEvidenceGaps(e.target.checked)} />
                List evidence gaps at the end (for you, not for submission)
              </label>
            </div>
          </div>
          <div className="goals-report-picker">
            <div className="goals-report-heading">
              <span>Your goals</span>
              <button type="button" className="mt-link" onClick={() => setGoalsEditorOpen(true)}>
                {savedGoals.length ? "Edit goals" : "Add your goals and success criteria"}
              </button>
            </div>
            {savedGoals.length ? (
              savedGoals.map((goal) => (
                <label key={goal.id}>
                  <input type="checkbox" checked={!excludedGoalIds.includes(goal.id)} onChange={() => toggleSavedGoal(goal.id)} />
                  {goal.title}
                </label>
              ))
            ) : (
              <p className="goals-hint">Saved goals let the report show progress against each goal's criteria. They also appear on My Tracker.</p>
            )}
          </div>
          <Form.TextArea
            label={savedGoals.length ? "Other goals or notes for this report (optional)" : "Your goals (optional)"}
            placeholder="What are you trying to grow into or accomplish? This helps the report connect your work to what you actually care about."
            value={userGoals}
            onChange={(_e, { value }) => setUserGoals(value)}
          />
          {userGoals ? (
            <Button
              type="button"
              size="mini"
              basic
              disabled={!goalsLoaded}
              onClick={handleClearSavedUserGoals}
              style={{ marginTop: "-0.5rem", marginBottom: "0.75rem" }}
            >
              Clear
            </Button>
          ) : null}
          <Checkbox
            label="Include my saved Week in review notes for this period"
            checked={includeSavedWeeks}
            onChange={(_e, { checked }) => setIncludeSavedWeeks(Boolean(checked))}
            className="app-report-include-weeks-toggle"
            style={{ display: "block", marginBottom: "0.5rem" }}
          />
          <Checkbox
            label="Build it from my own Jira work: what I completed, moved forward and commented on in this period (recommended)"
            checked={includeMyWork}
            disabled={combined}
            onChange={(_e, { checked }) => setIncludeMyWork(Boolean(checked))}
            className="app-report-include-my-work-toggle"
            style={{ display: "block", marginBottom: "0.5rem" }}
          />
          <Checkbox
            label="Let the AI ask me follow-up questions where the data is thin, then revise with my answers"
            checked={askQuestions}
            onChange={(_e, { checked }) => setAskQuestions(Boolean(checked))}
            className="app-report-ask-questions-toggle"
            style={{ display: "block", marginBottom: "0.5rem" }}
          />
          <Checkbox
            label="Include my Quick log wins and praise (emails, chats, feedback, awards)"
            checked={includePraise}
            onChange={(_e, { checked }) => setIncludePraise(Boolean(checked))}
            className="app-report-include-praise-toggle"
            style={{ display: "block", marginBottom: "0.5rem" }}
          />
          <Checkbox
            label="Include My Tracker hours (training, time off and other tracked items)"
            checked={includeTracker}
            onChange={(_e, { checked }) => setIncludeTracker(Boolean(checked))}
            className="app-report-include-tracker-toggle"
            style={{ display: "block", marginBottom: "0.75rem" }}
          />
          <Checkbox
            label="Also compare against company/team goals"
            checked={includeCompanyGoals}
            onChange={(_e, { checked }) => setIncludeCompanyGoals(Boolean(checked))}
          />
          {includeCompanyGoals ? (
            <>
              <Form.TextArea
                label="Company / team goals"
                placeholder="Paste in your team's or company's current priorities/OKRs."
                value={companyGoals}
                onChange={(_e, { value }) => setCompanyGoals(value)}
                style={{ marginTop: "0.5rem" }}
              />
              {companyGoals ? (
                <Button
                  type="button"
                  size="mini"
                  basic
                  disabled={!goalsLoaded}
                  onClick={handleClearSavedCompanyGoals}
                  style={{ marginTop: "-0.5rem" }}
                >
                  Clear
                </Button>
              ) : null}
            </>
          ) : null}
          <p className="app-report-goals-hint">
            Goals you enter here are saved automatically so you don't have to retype them next time — use Clear to remove a saved value.
          </p>
          <GoalsEditor
            open={goalsEditorOpen}
            onClose={() => setGoalsEditorOpen(false)}
            onSaved={({ imported } = {}) => {
              loadSavedGoals();
              if (imported) handleClearSavedUserGoals();
            }}
            importText={userGoals}
          />
        </Form>
      ) : null}

      <div className="app-report-controls">
        <Button size="small" primary onClick={handleGenerate} loading={loading} disabled={loading || !online} title={online ? undefined : OFFLINE_REASON}>
          Generate Report
        </Button>
        {chatStatus?.displayLabel ? (
          <span style={{ fontSize: "0.82rem", color: "var(--color-muted)", marginLeft: "0.75rem" }}>
            Using {chatStatus.displayLabel} · <Link to="/settings">Settings</Link>
          </span>
        ) : null}
      </div>
      {error ? <p className="ww-jira-status ww-jira-error">{error}</p> : null}
      {loading && isCareerReport ? (
        <p className="career-report-pending" role="status">
          Writing your {reportType === "pwb" ? "PWB review" : "1:1 prep"} from your Jira work, goals and praise. This can take a minute.
          You can leave this page; it is kept in Past Reports when it finishes.
        </p>
      ) : null}
      <div ref={outputRef}>
        {isCareerReport && report?.report ? (
          <ReportSaveBar
            report={report}
            reportType={reportType}
            pwbPeriod={pwbPeriod}
            siteContext={siteContext}
            combined={combined}
            onSaved={handleReportSaved}
          />
        ) : null}
        <ReportOutput
          report={report}
          copied={copied}
          onCopy={handleCopy}
          onDownload={handleDownload}
          onClear={report ? handleClearReport : undefined}
        />
      </div>
      {isCareerReport && report?.report ? (
        <ReportQuestions
          questions={parseReportQuestions(report.report)}
          disabled={loading || !online}
          onRevise={(answers) => handleGenerate(null, answers)}
        />
      ) : null}
      {isCareerReport && report?.report ? (
        <ReportAddNotes
          reportType={reportType}
          earlierNotes={addedNotes}
          disabled={loading || !online}
          onRevise={(note) => handleGenerate(null, null, note)}
        />
      ) : null}
      {isCareerReport ? (
        <SavedReviewsList
          reportType={reportType}
          siteContext={siteContext}
          combined={combined}
          refreshKey={savedListKey}
          activeId={report?.archiveId}
          onOpen={showReport}
        />
      ) : null}
    </CollapsibleSection>
  );
};

export default ProjectReportPanel;
