import React, { useEffect, useRef } from 'react';
import type { AgentSpec, BuilderConfiguration } from '../builder/types';
import type { SpecSection, WorkspaceTab } from '../state/studioStore';
import { CodeView } from './CodeView';
import { CodeIcon, DocIcon, GridIcon } from './Icons';
import { SpecPane } from './SpecPane';

interface WorkspaceProps {
  spec: AgentSpec;
  tab: WorkspaceTab;
  touchedSections: Record<string, number>;
  focusRequest: { section: SpecSection; ts: number } | null;
  validationErrors: { name?: string; slug?: string; instructions?: string; port?: string };
  compiled: { message: string; configuration: BuilderConfiguration };
  onChangeTab: (tab: WorkspaceTab) => void;
  onUpdateSpec: (updater: (draft: AgentSpec) => AgentSpec, touchedSection?: string) => void;
  onUpdateName: (name: string) => void;
  onUpdateSlug: (slug: string) => void;
  onUpdateInstructions: (prompt: string) => void;
  onOpenHub: () => void;
}

type IndexEntry = { id: SpecSection; label: string; done: boolean };

/** Centre column: the live, editable specification (or the compiled code). */
export const Workspace: React.FC<WorkspaceProps> = ({
  spec,
  tab,
  touchedSections,
  focusRequest,
  validationErrors,
  compiled,
  onChangeTab,
  onUpdateSpec,
  onUpdateName,
  onUpdateSlug,
  onUpdateInstructions,
  onOpenHub,
}) => {
  const scrollRef = useRef<HTMLDivElement>(null);

  // Bring the section the conversation just changed into view.
  useEffect(() => {
    if (!focusRequest || tab !== 'spec') return;
    const target = document.getElementById(`spec-section-${focusRequest.section}`);
    if (target && scrollRef.current) {
      const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      target.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    }
  }, [focusRequest, tab]);

  const index: IndexEntry[] = [
    {
      id: 'intent',
      label: 'Intent',
      done: Boolean(spec.intent.businessTask && spec.intent.audience && spec.intent.expectedOutputs),
    },
    { id: 'basics', label: 'Basics', done: Boolean(spec.name && spec.slug && !validationErrors.slug) },
    { id: 'instructions', label: 'Instructions', done: Boolean(spec.systemPrompt.trim()) },
    ...(spec.runtimeProfile === 'workflow'
      ? [{ id: 'workflow' as SpecSection, label: 'Workflow', done: spec.workflow.rules.length > 0 }]
      : []),
    { id: 'tools', label: 'Tools', done: spec.tools.length > 0 },
    {
      id: 'components',
      label: 'Components',
      done: spec.skills.length + spec.collaboratorAgents.length + spec.prompts.length > 0,
    },
    { id: 'publication', label: 'Publication', done: spec.publication.mode !== 'disabled' },
  ];

  const jump = (id: SpecSection) => {
    document.getElementById(`spec-section-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <section className="workspace" aria-label="Agent specification">
      <div className="workspace-header">
        <div className="seg-tabs" role="tablist" aria-label="Workspace view">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'spec'}
            className={tab === 'spec' ? 'seg-tab seg-tab--active' : 'seg-tab'}
            onClick={() => onChangeTab('spec')}
          >
            <DocIcon size={16} />
            Specification
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'code'}
            className={tab === 'code' ? 'seg-tab seg-tab--active' : 'seg-tab'}
            onClick={() => onChangeTab('code')}
          >
            <CodeIcon size={16} />
            Code
          </button>
        </div>
        <button type="button" className="btn btn--tonal btn--sm" onClick={onOpenHub}>
          <GridIcon size={16} />
          <span>Browse components</span>
        </button>
      </div>

      {tab === 'spec' && (
        <nav className="section-index" aria-label="Specification sections">
          {index.map((e) => (
            <button key={e.id} type="button" className="section-pill" onClick={() => jump(e.id)}>
              <span className={e.done ? 'section-dot section-dot--done' : 'section-dot'} aria-hidden="true" />
              {e.label}
              <span className="visually-hidden">{e.done ? ' (filled in)' : ' (not filled in yet)'}</span>
            </button>
          ))}
        </nav>
      )}

      <div className="workspace-scroll" ref={scrollRef}>
        {tab === 'spec' ? (
          <SpecPane
            spec={spec}
            touchedSections={touchedSections}
            validationErrors={validationErrors}
            onUpdateSpec={onUpdateSpec}
            onUpdateName={onUpdateName}
            onUpdateSlug={onUpdateSlug}
            onUpdateInstructions={onUpdateInstructions}
            onOpenHub={onOpenHub}
          />
        ) : (
          <CodeView message={compiled.message} configuration={compiled.configuration} />
        )}
      </div>
    </section>
  );
};
