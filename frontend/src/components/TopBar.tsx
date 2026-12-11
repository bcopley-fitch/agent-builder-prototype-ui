import React from 'react';
import type { LifecycleState, StudioView } from '../state/studioStore';
import { ArrowLeftIcon, PanelRightIcon, UndoIcon } from './Icons';

interface TopBarProps {
  agentName: string;
  lifecycle: LifecycleState;
  revision: number;
  view: StudioView;
  hasStarted: boolean;
  backLabel: string | null;
  completedSteps: number;
  totalSteps: number;
  readyToReview: boolean;
  reviewBlockedReason: string;
  hasDraftChanges: boolean;
  canDiscard: boolean;
  runSettingsOpen: boolean;
  onGoBack: () => void;
  onDiscardDraft: () => void;
  onToggleRunSettings: () => void;
  onGoToReview: () => void;
}

const LIFECYCLE_LABEL: Record<LifecycleState, string> = {
  in_process: 'Draft',
  building: 'Building',
  built: 'Built',
  failed: 'Failed',
};

export const TopBar: React.FC<TopBarProps> = ({
  agentName,
  lifecycle,
  revision,
  view,
  hasStarted,
  backLabel,
  completedSteps,
  totalSteps,
  readyToReview,
  reviewBlockedReason,
  hasDraftChanges,
  canDiscard,
  runSettingsOpen,
  onGoBack,
  onDiscardDraft,
  onToggleRunSettings,
  onGoToReview,
}) => {
  const radius = 8;
  const circumference = 2 * Math.PI * radius;
  const ratio = Math.max(0, Math.min(1, completedSteps / Math.max(1, totalSteps)));

  const chipClass =
    lifecycle === 'built'
      ? 'chip chip--success'
      : lifecycle === 'building'
        ? 'chip chip--accent'
        : lifecycle === 'failed'
          ? 'chip chip--danger'
          : 'chip';

  const steps: Array<{ id: StudioView; label: string }> = [
    { id: 'authoring', label: 'Describe' },
    { id: 'review', label: 'Review' },
    { id: 'build', label: 'Build' },
  ];
  const activeIdx = steps.findIndex((s) => s.id === view);

  return (
    <header className="topbar">
      <div className="topbar-left">
        {backLabel && (
          <button type="button" className="icon-btn" onClick={onGoBack} aria-label={backLabel} title={backLabel}>
            <ArrowLeftIcon size={18} />
          </button>
        )}
        <h1 className="topbar-title" title={agentName || 'New agent'}>
          {agentName.trim() || 'New agent'}
        </h1>
        <span className={chipClass} aria-label={`Lifecycle status: ${lifecycle}`}>
          {LIFECYCLE_LABEL[lifecycle]}
        </span>
        {revision > 0 && <span className="chip mono">rev {revision}</span>}
      </div>

      {hasStarted && (
        <ol className="topbar-steps" aria-label="Progress">
          {steps.map((s, i) => (
            <li
              key={s.id}
              className={i === activeIdx ? 'topbar-step topbar-step--active' : i < activeIdx ? 'topbar-step topbar-step--done' : 'topbar-step'}
              aria-current={i === activeIdx ? 'step' : undefined}
            >
              <span className="topbar-step-num tabular">{i + 1}</span>
              {s.label}
            </li>
          ))}
        </ol>
      )}

      <div className="topbar-right">
        {view === 'authoring' && hasStarted && (
          <>
            <span
              className="progress-ring-wrap tabular"
              title={`${completedSteps} of ${totalSteps} sections ready: basics, instructions, tools, components`}
            >
              <svg className="progress-ring-svg" width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
                <circle className="progress-ring-track" cx="10" cy="10" r={radius} fill="none" strokeWidth="2.5" />
                <circle
                  className="progress-ring-fill"
                  cx="10"
                  cy="10"
                  r={radius}
                  fill="none"
                  strokeWidth="2.5"
                  strokeDasharray={circumference}
                  strokeDashoffset={circumference * (1 - ratio)}
                  strokeLinecap="round"
                />
              </svg>
              {completedSteps}/{totalSteps}
            </span>
            {canDiscard && (
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                disabled={!hasDraftChanges}
                onClick={onDiscardDraft}
                title="Restore the last built revision"
              >
                <UndoIcon size={15} />
                <span>Discard draft changes</span>
              </button>
            )}
            <button
              type="button"
              className={runSettingsOpen ? 'icon-btn icon-btn--active' : 'icon-btn'}
              onClick={onToggleRunSettings}
              aria-pressed={runSettingsOpen}
              aria-label="Run settings"
              title="Run settings"
            >
              <PanelRightIcon />
            </button>
            <button
              type="button"
              className="btn btn--primary btn--pill"
              disabled={!readyToReview}
              title={readyToReview ? 'Review the full specification before building' : reviewBlockedReason}
              onClick={onGoToReview}
            >
              Review and build
            </button>
          </>
        )}
      </div>
    </header>
  );
};
