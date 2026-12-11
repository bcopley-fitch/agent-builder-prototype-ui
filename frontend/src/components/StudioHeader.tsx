import React from 'react';
import type { LifecycleState, StudioView, ThemeMode } from '../state/studioStore';
import { ArrowLeftIcon, CodeIcon, MoonIcon, SparkIcon, SunIcon } from './Icons';

interface StudioHeaderProps {
  agentName: string;
  lifecycle: LifecycleState;
  view: StudioView;
  canGoBack: boolean;
  backLabel: string;
  completedSteps: number;
  totalSteps: number;
  builderMode: 'http' | 'mock';
  mockTransport: 'stream' | 'durable';
  theme: ThemeMode;
  showFineGrainPanel: boolean;
  developerOpen: boolean;
  onGoBack: () => void;
  onToggleTheme: () => void;
  onToggleFineGrainPanel: () => void;
  onToggleDeveloper: () => void;
}

export const StudioHeader: React.FC<StudioHeaderProps> = ({
  agentName,
  lifecycle,
  view,
  canGoBack,
  backLabel,
  completedSteps,
  totalSteps,
  builderMode,
  mockTransport,
  theme,
  showFineGrainPanel,
  developerOpen,
  onGoBack,
  onToggleTheme,
  onToggleFineGrainPanel,
  onToggleDeveloper,
}) => {
  const radius = 9;
  const circumference = 2 * Math.PI * radius;
  const ratio = Math.max(0, Math.min(1, completedSteps / Math.max(1, totalSteps)));
  const dashOffset = circumference * (1 - ratio);

  const lifecycleClass =
    lifecycle === 'built'
      ? 'chip chip--success'
      : lifecycle === 'building'
        ? 'chip chip--accent'
        : lifecycle === 'failed'
          ? 'chip chip--danger'
          : 'chip';

  const modeBadgeLabel =
    builderMode === 'http'
      ? 'Live simulator'
      : mockTransport === 'durable'
        ? 'Browser mock (durable)'
        : 'Browser mock';

  return (
    <header className="studio-header">
      <div className="header-left">
        {canGoBack && (
          <>
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={onGoBack}
              aria-label={backLabel}
              title={backLabel}
            >
              <ArrowLeftIcon size={15} />
              <span>{backLabel}</span>
            </button>
            <span className="header-divider" aria-hidden="true" />
          </>
        )}
        <span className="brand-mark">
          <SparkIcon size={17} />
          <span>Agent Studio</span>
        </span>
        <span className="header-divider" aria-hidden="true" />
        <span className="header-agent-title" title={agentName || 'New agent'}>
          {agentName.trim() || 'New agent'}
        </span>
        <span className={lifecycleClass} aria-label={`Lifecycle status: ${lifecycle}`}>
          {lifecycle}
        </span>
      </div>

      <div className="header-right">
        <div
          className="progress-ring-wrap tabular"
          title={`${completedSteps} of ${totalSteps} specification sections ready`}
        >
          <svg
            className="progress-ring-svg"
            width="24"
            height="24"
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <circle
              className="progress-ring-track"
              cx="12"
              cy="12"
              r={radius}
              fill="none"
              strokeWidth="2.5"
            />
            <circle
              className="progress-ring-fill"
              cx="12"
              cy="12"
              r={radius}
              fill="none"
              strokeWidth="2.5"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              strokeLinecap="round"
            />
          </svg>
          <span>
            {completedSteps}/{totalSteps} ready
          </span>
        </div>

        <span
          className={builderMode === 'http' ? 'chip chip--info' : 'chip chip--warning'}
          title={
            builderMode === 'http'
              ? 'Connected to the /agent-builder HTTP simulator'
              : 'Running in-browser deterministic mock'
          }
        >
          {modeBadgeLabel}
        </span>

        {view === 'authoring' && (
          <button
            type="button"
            className={showFineGrainPanel ? 'btn btn--sm chip--accent' : 'btn btn--sm'}
            onClick={onToggleFineGrainPanel}
            aria-pressed={showFineGrainPanel}
          >
            <span>Fine-grain controls</span>
          </button>
        )}

        <button
          type="button"
          className="btn btn--ghost btn--sm"
          onClick={onToggleTheme}
          aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
        >
          {theme === 'dark' ? <SunIcon /> : <MoonIcon />}
          <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
        </button>

        <button
          type="button"
          className={developerOpen ? 'btn btn--sm chip--accent' : 'btn btn--sm'}
          onClick={onToggleDeveloper}
          aria-pressed={developerOpen}
        >
          <CodeIcon />
          <span>Developer</span>
        </button>
      </div>
    </header>
  );
};
