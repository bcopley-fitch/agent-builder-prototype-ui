import React, { useEffect, useMemo, useState } from 'react';
import type { StarterExample } from '../builder/fixtures';
import type { AgentSpec } from '../builder/types';
import type { HubCatalogItem } from '../hub/catalog';
import type { HubSuggestion } from '../hub/suggestions';
import type { ChatMessage, ClarifyingCard } from '../state/studioStore';
import { ChatSpecCards } from './ChatSpecCards';
import { AlertIcon, BoxIcon, CheckIcon, SparkIcon } from './Icons';

interface ConversationPaneProps {
  messages: ChatMessage[];
  starters: StarterExample[];
  clarifyingCards: ClarifyingCard[];
  suggestions: HubSuggestion[];
  wiredIds: string[];
  busy: boolean;
  spec: AgentSpec;
  activeChatTopic: string | null;
  showFineGrainPanel: boolean;
  validationErrors: {
    name?: string;
    slug?: string;
    instructions?: string;
    port?: string;
  };
  readiness: {
    nameOk: boolean;
    instructionsOk: boolean;
    runtimeOk: boolean;
    isValid: boolean;
  };
  hasDraftChanges: boolean;
  canDiscard: boolean;
  onApplyStarter: (starter: StarterExample) => void;
  onSubmitPrompt: (text: string) => void;
  onSelectClarifyOption: (cardId: string, option: string) => void;
  onChangeClarifyCustom: (cardId: string, text: string) => void;
  onSubmitClarifyingAnswers: (acceptSuggestionsOnly?: boolean) => void;
  onAddSuggestion: (item: HubCatalogItem, pinnedVersion: string) => void;
  onDismissSuggestion: (itemId: string) => void;
  onSelectChatTopic: (topic: string | null) => void;
  onUpdateSpec: (updater: (draft: AgentSpec) => AgentSpec, touchedSection?: string) => void;
  onUpdateName: (name: string) => void;
  onUpdateSlug: (slug: string) => void;
  onUpdateInstructions: (prompt: string) => void;
  onOpenHub: () => void;
  onToggleFineGrainPanel: () => void;
  onDiscardDraft: () => void;
  onGoToReview: () => void;
}

function getProposalCopy(item: HubCatalogItem): { prompt: string; cta: string } {
  switch (item.id) {
    case 'tool-data-lookup':
      return {
        prompt:
          'Do you want to connect Enterprise Data Lookup to query internal records or telemetry?',
        cta: 'Connect tool',
      };
    case 'tool-file-reader':
      return {
        prompt:
          'Do you want to connect Document & File Reader to parse contracts, memos, or exports?',
        cta: 'Connect tool',
      };
    case 'tool-web-search':
      return {
        prompt:
          'Do you want to connect Enterprise Web Search for verified regulatory & web lookups?',
        cta: 'Connect tool',
      };
    case 'skill-summarising':
      return {
        prompt:
          'Do you want to add Structured Executive Summarising for citation-backed JSON briefs?',
        cta: 'Add skill',
      };
    case 'skill-anomaly-check':
      return {
        prompt: 'Do you want to add Policy & Anomaly Validation rules?',
        cta: 'Add skill',
      };
    case 'prompt-report-template':
      return {
        prompt: 'Do you want to attach a standardized JSON Report Template?',
        cta: 'Attach prompt',
      };
    case 'agent-citation-verifier':
      return {
        prompt: 'Do you want to delegate fact checking to Citation & Fact Verifier Agent?',
        cta: 'Connect agent',
      };
    default:
      return {
        prompt: `Do you want to add ${item.name}?`,
        cta: 'Add',
      };
  }
}

type ActiveProposal =
  | { kind: 'hub'; id: string; suggestion: HubSuggestion }
  | { kind: 'workflow'; id: 'platform-workflow' }
  | { kind: 'publication'; id: 'platform-publication' };

export const ConversationPane: React.FC<ConversationPaneProps> = ({
  messages,
  starters,
  clarifyingCards,
  suggestions,
  wiredIds,
  busy,
  spec,
  activeChatTopic,
  showFineGrainPanel,
  validationErrors,
  readiness,
  hasDraftChanges,
  canDiscard,
  onApplyStarter,
  onSubmitPrompt,
  onSelectClarifyOption,
  onChangeClarifyCustom,
  onSubmitClarifyingAnswers,
  onAddSuggestion,
  onDismissSuggestion,
  onSelectChatTopic,
  onUpdateSpec,
  onUpdateName,
  onUpdateSlug,
  onUpdateInstructions,
  onOpenHub,
  onToggleFineGrainPanel,
  onDiscardDraft,
  onGoToReview,
}) => {
  const [initialPrompt, setInitialPrompt] = useState('');
  const [followUp, setFollowUp] = useState('');
  const [clarifyIdx, setClarifyIdx] = useState(0);
  const [justWiredId, setJustWiredId] = useState<string | null>(null);
  const [dismissedWorkflowPrompt, setDismissedWorkflowPrompt] = useState(false);
  const [dismissedPubPrompt, setDismissedPubPrompt] = useState(false);

  const clarifyBatchKey = clarifyingCards.map((c) => c.id).join(',');
  useEffect(() => {
    setClarifyIdx(0);
  }, [clarifyBatchKey]);

  const activeClarifyCard = clarifyingCards[clarifyIdx] ?? null;

  // Build ordered queue of un-acted proposal cards so we show ONE at a time
  const proposalQueue: ActiveProposal[] = useMemo(() => {
    const list: ActiveProposal[] = [];
    for (const s of suggestions) {
      if (!wiredIds.includes(s.item.id)) {
        list.push({ kind: 'hub', id: s.item.id, suggestion: s });
      }
    }
    if (spec.runtimeProfile === 'standard' && !dismissedWorkflowPrompt) {
      list.push({ kind: 'workflow', id: 'platform-workflow' });
    }
    if (spec.publication.mode === 'disabled' && !dismissedPubPrompt) {
      list.push({ kind: 'publication', id: 'platform-publication' });
    }
    return list;
  }, [
    suggestions,
    wiredIds,
    spec.runtimeProfile,
    spec.publication.mode,
    dismissedWorkflowPrompt,
    dismissedPubPrompt,
  ]);

  const currentProposal = proposalQueue[0] ?? null;

  const wiredItemsList = useMemo(() => {
    return suggestions.filter((s) => wiredIds.includes(s.item.id));
  }, [suggestions, wiredIds]);

  const handleInitialSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!initialPrompt.trim() || busy) return;
    onSubmitPrompt(initialPrompt);
    setInitialPrompt('');
  };

  const handleFollowUpSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!followUp.trim() || busy) return;
    onSubmitPrompt(followUp);
    setFollowUp('');
  };

  const handleWireHub = (suggestion: HubSuggestion) => {
    setJustWiredId(suggestion.item.id);
    setTimeout(() => {
      onAddSuggestion(suggestion.item, suggestion.pinnedVersion);
      setJustWiredId(null);
    }, 320);
  };

  const handleSkipAllProposals = () => {
    for (const s of suggestions) {
      if (!wiredIds.includes(s.item.id)) {
        onDismissSuggestion(s.item.id);
      }
    }
    setDismissedWorkflowPrompt(true);
    setDismissedPubPrompt(true);
  };

  const handleClarifyChoice = (card: ClarifyingCard, option: string) => {
    onSelectClarifyOption(card.id, option);
    if (clarifyIdx < clarifyingCards.length - 1) {
      setTimeout(() => {
        setClarifyIdx((i) => Math.min(clarifyingCards.length - 1, i + 1));
      }, 160);
    }
  };

  const isEmpty = messages.length === 0;

  return (
    <section className="pane-conversation" aria-label="Agent authoring conversation">
      <div className="pane-scroll">
        {isEmpty ? (
          <div className="empty-authoring">
            <div>
              <h1 className="empty-title">Describe the agent you want to build</h1>
              <p className="empty-subtitle">
                Describe your headless Python backend agent in plain language. Interactive cards
                will guide clarifications and propose capabilities one step at a time.
              </p>
            </div>

            <form className="prompt-composer-card" onSubmit={handleInitialSubmit}>
              <label htmlFor="initial-agent-prompt" className="field-label">
                Agent brief
              </label>
              <textarea
                id="initial-agent-prompt"
                className="prompt-textarea"
                placeholder="Describe the agent's task, callers, structured outputs, boundaries, and tools it should request..."
                value={initialPrompt}
                onChange={(e) => setInitialPrompt(e.target.value)}
              />
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 'var(--space-3)',
                  flexWrap: 'wrap',
                }}
              >
                <span className="field-hint">
                  Short prompts ask one-by-one clarifying questions; detailed prompts draft right
                  away.
                </span>
                <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
                  {!showFineGrainPanel && (
                    <button
                      type="button"
                      className="btn btn--ghost btn--sm"
                      onClick={onToggleFineGrainPanel}
                    >
                      Open fine-grain controls
                    </button>
                  )}
                  <button
                    type="submit"
                    className="btn btn--primary"
                    disabled={!initialPrompt.trim() || busy}
                  >
                    <SparkIcon size={15} />
                    <span>{busy ? 'Drafting...' : 'Start building'}</span>
                  </button>
                </div>
              </div>
            </form>

            <div>
              <p className="field-label" style={{ marginBottom: 'var(--space-2)' }}>
                Or start from an enterprise agent example
              </p>
              <div className="starter-grid">
                {starters.map((starter) => (
                  <button
                    key={starter.id}
                    type="button"
                    className="starter-chip"
                    onClick={() => onApplyStarter(starter)}
                  >
                    <span className="starter-chip-title">{starter.label}</span>
                    <span className="starter-chip-preview">{starter.prompt}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="chat-thread" aria-live="polite">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={
                  msg.role === 'user'
                    ? 'chat-bubble chat-bubble--user'
                    : 'chat-bubble chat-bubble--assistant'
                }
              >
                <div className="chat-role">{msg.role === 'user' ? 'You' : 'Agent Studio'}</div>
                <div>{msg.text}</div>
              </div>
            ))}

            {busy && (
              <div className="chat-bubble chat-bubble--assistant" aria-label="Thinking">
                <div className="chat-role">Agent Studio</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', width: '240px' }}>
                  <div className="skeleton-line" style={{ width: '90%' }} />
                  <div className="skeleton-line" style={{ width: '65%' }} />
                </div>
              </div>
            )}

            {/* One-at-a-time Claude Code style Multiple-Choice Clarifier */}
            {activeClarifyCard && (
              <div className="clarify-stepper-card" role="region" aria-label="Clarifying question">
                <div className="clarify-stepper-top">
                  <div className="clarify-progress">
                    <span className="chip chip--accent tabular">
                      Question {clarifyIdx + 1} of {clarifyingCards.length}
                    </span>
                    <div className="step-dots" aria-hidden="true">
                      {clarifyingCards.map((c, idx) => (
                        <span
                          key={c.id}
                          className={`step-dot ${
                            idx === clarifyIdx
                              ? 'step-dot--active'
                              : idx < clarifyIdx
                                ? 'step-dot--done'
                                : ''
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn--ghost btn--sm"
                    onClick={() => onSubmitClarifyingAnswers(true)}
                  >
                    Accept suggestions
                  </button>
                </div>

                <h2 className="clarify-stepper-question">{activeClarifyCard.question}</h2>

                <div className="claude-choice-list" role="radiogroup" aria-label={activeClarifyCard.question}>
                  {activeClarifyCard.options.map((opt, oIdx) => {
                    const selected =
                      activeClarifyCard.selectedOption === opt && !activeClarifyCard.customText;
                    return (
                      <button
                        key={opt}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        className={`claude-choice-row ${selected ? 'claude-choice-row--selected' : ''}`}
                        onClick={() => handleClarifyChoice(activeClarifyCard, opt)}
                      >
                        <span className="claude-choice-num tabular">{oIdx + 1}</span>
                        <span className="claude-choice-text">{opt}</span>
                        {selected && (
                          <span className="claude-choice-check">
                            <CheckIcon size={14} />
                          </span>
                        )}
                      </button>
                    );
                  })}

                  <div
                    className={`claude-choice-custom ${
                      activeClarifyCard.customText.trim() ? 'claude-choice-row--selected' : ''
                    }`}
                  >
                    <span className="claude-choice-num tabular">
                      {activeClarifyCard.options.length + 1}
                    </span>
                    <input
                      type="text"
                      className="claude-choice-input"
                      aria-label={`Custom answer for: ${activeClarifyCard.question}`}
                      placeholder="Type a custom answer..."
                      value={activeClarifyCard.customText}
                      onChange={(e) =>
                        onChangeClarifyCustom(activeClarifyCard.id, e.target.value)
                      }
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && activeClarifyCard.customText.trim()) {
                          e.preventDefault();
                          if (clarifyIdx < clarifyingCards.length - 1) {
                            setClarifyIdx((i) => i + 1);
                          } else {
                            void onSubmitClarifyingAnswers(false);
                          }
                        }
                      }}
                    />
                  </div>
                </div>

                <div className="clarify-stepper-footer">
                  <button
                    type="button"
                    className="btn btn--ghost btn--sm"
                    disabled={clarifyIdx === 0}
                    onClick={() => setClarifyIdx((i) => Math.max(0, i - 1))}
                  >
                    Back
                  </button>

                  {clarifyIdx < clarifyingCards.length - 1 ? (
                    <button
                      type="button"
                      className="btn btn--primary btn--sm"
                      onClick={() =>
                        setClarifyIdx((i) => Math.min(clarifyingCards.length - 1, i + 1))
                      }
                    >
                      Next question
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn btn--primary"
                      onClick={() => onSubmitClarifyingAnswers(false)}
                    >
                      Draft specification
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* One-at-a-time AI Studio Proposal Spotlight Card */}
            {clarifyingCards.length === 0 && (
              <>
                {wiredItemsList.length > 0 && (
                  <div className="wired-summary-strip" aria-label="Connected capabilities">
                    <span className="field-label">Connected in chat:</span>
                    {wiredItemsList.map((w) => (
                      <span key={w.item.id} className="chip chip--success">
                        <CheckIcon size={12} />
                        <span>
                          {w.item.name} <span className="mono">@{w.pinnedVersion}</span>
                        </span>
                      </span>
                    ))}
                  </div>
                )}

                {currentProposal && (
                  <div className="proposal-spotlight-card" role="region" aria-label="Suggested setup">
                    <div className="proposal-spotlight-top">
                      <span className="chip chip--info tabular">
                        Suggested setup · 1 of {proposalQueue.length} remaining
                      </span>
                      {proposalQueue.length > 1 && (
                        <button
                          type="button"
                          className="btn btn--ghost btn--sm"
                          onClick={handleSkipAllProposals}
                        >
                          Skip remaining
                        </button>
                      )}
                    </div>

                    {currentProposal.kind === 'hub' && (() => {
                      const s = currentProposal.suggestion;
                      const copy = getProposalCopy(s.item);
                      const isWiring = justWiredId === s.item.id;
                      return (
                        <div className="proposal-spotlight-body">
                          <div className="proposal-spotlight-title-row">
                            <span className="proposal-icon-badge" aria-hidden="true">
                              <BoxIcon size={18} />
                            </span>
                            <div>
                              <h3 className="proposal-spotlight-question">{copy.prompt}</h3>
                              <div className="suggestion-meta" style={{ marginTop: '4px' }}>
                                <span className="chip">{s.item.type}</span>
                                <strong>{s.item.name}</strong>
                                <span className="mono">@{s.pinnedVersion}</span>
                                {s.item.risk && (
                                  <span
                                    className={
                                      s.item.risk === 'high'
                                        ? 'chip chip--danger'
                                        : s.item.risk === 'medium'
                                          ? 'chip chip--warning'
                                          : 'chip chip--success'
                                    }
                                  >
                                    {s.item.risk} risk
                                    {s.item.risk === 'high' ? ' · Needs extra review' : ''}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          <p className="suggestion-reason">
                            {s.reason} · Maintained by {s.item.owner}
                          </p>

                          {s.item.scopes && s.item.scopes.length > 0 && (
                            <div className="tag-list">
                              <span className="field-label">Requested scopes:</span>
                              {s.item.scopes.map((sc) => (
                                <span key={sc} className="scope-tag">
                                  {sc}
                                </span>
                              ))}
                            </div>
                          )}

                          <div className="proposal-spotlight-actions">
                            <button
                              type="button"
                              className="btn btn--ghost"
                              disabled={isWiring}
                              onClick={() => onDismissSuggestion(s.item.id)}
                            >
                              Not now
                            </button>
                            <button
                              type="button"
                              className="btn btn--primary"
                              disabled={isWiring}
                              onClick={() => handleWireHub(s)}
                            >
                              {isWiring ? (
                                <>
                                  <CheckIcon size={14} />
                                  <span>Wired up</span>
                                </>
                              ) : (
                                <span>{copy.cta}</span>
                              )}
                            </button>
                          </div>
                        </div>
                      );
                    })()}

                    {currentProposal.kind === 'workflow' && (
                      <div className="proposal-spotlight-body">
                        <div className="proposal-spotlight-title-row">
                          <span className="proposal-icon-badge" aria-hidden="true">
                            <AlertIcon size={18} />
                          </span>
                          <div>
                            <h3 className="proposal-spotlight-question">
                              Do you need human approval checkpoints or specialist subagents?
                            </h3>
                            <p className="suggestion-reason" style={{ marginTop: '4px' }}>
                              Switch to <strong>Agentic workflow</strong> to enforce
                              platform-controlled approval gates, ordered rules, and execution
                              budgets.
                            </p>
                          </div>
                        </div>

                        <div className="proposal-spotlight-actions">
                          <button
                            type="button"
                            className="btn btn--ghost"
                            onClick={() => setDismissedWorkflowPrompt(true)}
                          >
                            Keep Standard agent
                          </button>
                          <button
                            type="button"
                            className="btn btn--primary"
                            onClick={() => {
                              onUpdateSpec((d) => {
                                d.runtimeProfile = 'workflow';
                                if (!d.workflow.objective) {
                                  d.workflow.objective = d.intent.businessTask || d.description;
                                }
                                if (d.workflow.rules.length === 0) {
                                  d.workflow.rules.push({
                                    id: `rule-${Date.now()}`,
                                    text: 'Pause for human approval before applying external changes.',
                                    isApprovalGate: true,
                                  });
                                }
                                return d;
                              }, 'workflow');
                              onSelectChatTopic('workflow');
                            }}
                          >
                            Enable workflow
                          </button>
                        </div>
                      </div>
                    )}

                    {currentProposal.kind === 'publication' && (
                      <div className="proposal-spotlight-body">
                        <div className="proposal-spotlight-title-row">
                          <span className="proposal-icon-badge" aria-hidden="true">
                            <SparkIcon size={18} />
                          </span>
                          <div>
                            <h3 className="proposal-spotlight-question">
                              Do you want to publish the generated agent source to a repository?
                            </h3>
                            <p className="suggestion-reason" style={{ marginTop: '4px' }}>
                              By default, source stays in platform storage and is delivered as a
                              container image and optional ZIP archive.
                            </p>
                          </div>
                        </div>

                        <div className="proposal-spotlight-actions">
                          <button
                            type="button"
                            className="btn btn--ghost"
                            onClick={() => setDismissedPubPrompt(true)}
                          >
                            Keep platform storage
                          </button>
                          <button
                            type="button"
                            className="btn btn--primary"
                            onClick={() => {
                              onUpdateSpec((d) => {
                                d.publication.mode = 'existing_repo';
                                return d;
                              });
                              onSelectChatTopic('publication');
                            }}
                          >
                            Configure repository
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Compact Agent Blueprint Summary + On-Demand Single Inline Editor */}
                <ChatSpecCards
                  spec={spec}
                  activeTopic={activeChatTopic}
                  validationErrors={validationErrors}
                  onSelectTopic={onSelectChatTopic}
                  onUpdateSpec={onUpdateSpec}
                  onUpdateName={onUpdateName}
                  onUpdateSlug={onUpdateSlug}
                  onUpdateInstructions={onUpdateInstructions}
                  onOpenHub={onOpenHub}
                />
              </>
            )}
          </div>
        )}
      </div>

      {!isEmpty && (
        <div className="chat-bottom-dock">
          <form className="followup-bar" onSubmit={handleFollowUpSubmit}>
            <label
              htmlFor="followup-prompt"
              className="field-label"
              style={{ position: 'absolute', left: '-9999px' }}
            >
              Follow-up instruction
            </label>
            <input
              id="followup-prompt"
              type="text"
              className="followup-input"
              placeholder='Ask or refine (e.g. "add data lookup tool", "pause for approval", "set port 9000")...'
              value={followUp}
              onChange={(e) => setFollowUp(e.target.value)}
              disabled={busy}
            />
            <button type="submit" className="btn btn--primary" disabled={!followUp.trim() || busy}>
              Send
            </button>
          </form>

          {!showFineGrainPanel && (
            <footer className="spec-footer">
              <div className="readiness-list" aria-label="Specification readiness">
                <span className={readiness.nameOk ? 'readiness-item--ok' : undefined}>
                  {readiness.nameOk ? <CheckIcon size={13} /> : null} Name{' '}
                  {readiness.nameOk ? '✓' : 'required'}
                </span>
                <span className={readiness.instructionsOk ? 'readiness-item--ok' : undefined}>
                  {readiness.instructionsOk ? <CheckIcon size={13} /> : null} Instructions{' '}
                  {readiness.instructionsOk ? '✓' : 'required'}
                </span>
                <span className={readiness.runtimeOk ? 'readiness-item--ok' : undefined}>
                  {readiness.runtimeOk ? <CheckIcon size={13} /> : null} Runtime{' '}
                  {readiness.runtimeOk ? '✓' : 'invalid'}
                </span>
              </div>

              <div className="spec-footer-actions">
                <button type="button" className="btn btn--sm" onClick={onToggleFineGrainPanel}>
                  Fine-grain controls
                </button>
                {canDiscard && (
                  <button
                    type="button"
                    className="btn btn--sm"
                    disabled={!hasDraftChanges}
                    onClick={onDiscardDraft}
                  >
                    Discard draft changes
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn--primary"
                  disabled={!readiness.isValid}
                  title={
                    readiness.isValid
                      ? 'Proceed to full specification review'
                      : 'Complete required Name, Instructions, and valid Runtime port to review'
                  }
                  onClick={onGoToReview}
                >
                  Review and build
                </button>
              </div>
            </footer>
          )}
        </div>
      )}
    </section>
  );
};
