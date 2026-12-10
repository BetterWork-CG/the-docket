import React, { useMemo, useState } from 'react';
import { IssueRef } from './parts.jsx';

/**
 * Suggestions tab of the Flow report: advisory nudges to change status, escalate,
 * add a blocker or clear one. Read-only: every action happens in Jira, by the person.
 */
const KIND_TONE = { status: 'fr-ip', escalate: 'fr-stl', blocker: 'fr-bl', unblock: 'fr-ok' };
const SEVERITY_LABEL = { high: 'High', medium: 'Medium', low: 'Low' };

export default function SuggestionsPanel({ suggestions, link, titleFor = () => '' }) {
  const [filter, setFilter] = useState('all');
  const items = suggestions?.items || [];
  const kinds = suggestions?.kinds || {};
  const visible = useMemo(() => (filter === 'all' ? items : items.filter((s) => s.kind === filter)), [items, filter]);

  if (!suggestions) {
    return (
      <div className="fr-card">
        <h2>Suggested actions</h2>
        <p className="fr-note">This report was made before suggestions were available. Regenerate it to see them.</p>
      </div>
    );
  }

  const filters = [['all', 'All', suggestions.total], ...Object.entries(kinds).map(([k, label]) => [k, label, suggestions.counts?.[k] || 0])];

  return (
    <div className="fr-card fr-suggestions">
      <h2>Suggested actions</h2>
      <p className="fr-sub">
        Open issues where the status, the comments and the recorded blockers don't agree, or that may need someone else's help.{' '}
        {suggestions.disclaimer}
      </p>
      <div className="fr-filters">
        {filters.map(([f, label, n]) => (
          <button key={f} className={filter === f ? 'on' : ''} onClick={() => setFilter(f)} disabled={f !== 'all' && n === 0}>
            {label} ({n})
          </button>
        ))}
      </div>
      {visible.length === 0 ? (
        <p className="fr-note">
          {items.length === 0 ? 'No status, escalation or blocker changes are suggested right now.' : 'Nothing matches this filter.'}
        </p>
      ) : (
        <ul className="fr-sugg-list">
          {visible.map((s, i) => (
            <li key={`${s.key}-${s.kind}-${i}`} className={`fr-sugg fr-sugg-${s.severity}`}>
              <div className="fr-sugg-head">
                <IssueRef issueKey={s.key} link={link} title={s.title || titleFor(s.key)} max={90} />
                <span className="fr-pill fr-bl">{s.status}</span>
                <span className={`fr-pill ${KIND_TONE[s.kind] || 'fr-bl'}`}>{s.action}</span>
                <span className="fr-sugg-sev">{SEVERITY_LABEL[s.severity] || ''}</span>
              </div>
              {s.about && <p className="fr-sugg-about"><span>What it is:</span> {s.about}</p>}
              <p className="fr-sugg-why">
                {s.reason}
              </p>
              {s.links?.length > 0 && (
                <ul className="fr-ref-list">
                  {s.links.map((k) => <li key={k}><IssueRef issueKey={k} link={link} title={titleFor(k)} /></li>)}
                </ul>
              )}
              {(s.evidence || []).map((e, j) => (
                <blockquote key={j} className="fr-sugg-quote">
                  “{e.snippet}”
                  <cite>{e.author}{e.day ? `, ${e.day}` : ''}{e.ago !== null && e.ago !== undefined ? ` (${e.ago === 0 ? 'today' : `${e.ago} d ago`})` : ''}</cite>
                </blockquote>
              ))}
            </li>
          ))}
        </ul>
      )}
      {suggestions.total > items.length && <p className="fr-note">Showing the {items.length} most pressing of {suggestions.total} suggestions.</p>}
      {suggestions.coverage && <p className="fr-note">{suggestions.coverage}</p>}
    </div>
  );
}
