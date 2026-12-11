import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { AgentSpec } from '../builder/types';
import type { NextStep } from '../conversation/nextSteps';
import type { HubCatalogItem } from '../hub/catalog';
import type { HubSuggestion } from '../hub/suggestions';
import type { ChatMessage, ClarifyingCard, SpecSection } from '../state/studioStore';
import { ClarifyCard } from './ClarifyCard';
import { Composer } from './Composer';
import { BoxIcon, BrandSparkIcon, CheckIcon, UndoIcon } from './Icons';

interface ConversationPaneProps {
  messages: ChatMessage[];
  clarifyingCards: ClarifyingCard[];
  suggestions: HubSuggestion[];
  wiredIds: string[];
  nextSteps: NextStep[];
  busy: boolean;
  spec: AgentSpec;
  onSubmitPrompt: (text: string) => void;
  onSelectClarifyOption: (cardId: string, option: string) => void;
  onChangeClarifyCustom: (cardId: string, text: string) => void;
  onSubmitClarifyingAnswers: (useRecommended?: boolean) => void;
  onAddSuggestion: (item: HubCatalogItem, pinnedVersion: string) => void;
  onDismissSuggestion: (itemId: string) => void;
  onUndo: (messageId: string) => void;
  onFocusSection: (section: SpecSection) => void;
  onEnableWorkflow: () => void;
}

const RISK_CLASS = { low: 'chip chip--success', medium: 'chip chip--warning', high: 'chip chip--danger' } as const;

/** Left column: the conversation that drives the specification. */
export const ConversationPane: React.FC<ConversationPaneProps> = ({
  messages,
  clarifyingCards,
  suggestions,
  wiredIds,
  nextSteps,
  busy,
  spec,
  onSubmitPrompt,
  onSelectClarifyOption,
  onChangeClarifyCustom,
  onSubmitClarifyingAnswers,
  onAddSuggestion,
  onDismissSuggestion,
  onUndo,
  onFocusSection,
  onEnableWorkflow,
}) => {
  const [justWiredId, setJustWiredId] = useState<string | null>(null);
  const [workflowDismissed, setWorkflowDismissed] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  const pending = useMemo(
    () => suggestions.filter((s) => !wiredIds.includes(s.item.id)),
    [suggestions, wiredIds]
  );
  const current = pending[0] ?? null;

  // Offer the workflow profile only when the conversation points at approvals.
  const offerWorkflow =
    !workflowDismissed &&
    spec.runtimeProfile === 'standard' &&
    /approv|human|sign[- ]?off/i.test(`${spec.intent.boundaries} ${spec.intent.businessTask}`);

  useEffect(() => {
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    endRef.current?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'end' });
  }, [messages.length, clarifyingCards.length, busy, current?.item.id]);

  const wire = (s: HubSuggestion) => {
    setJustWiredId(s.item.id);
    setTimeout(() => {
      onAddSuggestion(s.item, s.pinnedVersion);
      setJustWiredId(null);
    }, 360);
  };

  // Don't repeat the suggestion card as a chip.
  const chips = current ? nextSteps.filter((s) => !s.label.startsWith('Add ')) : nextSteps;

  const lastAssistantId = [...messages].reverse().find((m) => m.role === 'assistant')?.id;

  return (
    <section className="chat" aria-label="Conversation">
      <div className="chat-scroll">
        <div className="chat-thread" aria-live="polite">
          {messages.map((msg) =>
            msg.role === 'user' ? (
              <div key={msg.id} className="msg msg--user">
                <div className="msg-bubble">
                  {msg.text}
                  {msg.recap && msg.recap.length > 0 && (
                    <dl className="recap">
                      {msg.recap.map((r) => (
                        <div key={r.label} className="recap-row">
                          <dt>{r.label}</dt>
                          <dd>{r.value}</dd>
                        </div>
                      ))}
                    </dl>
                  )}
                </div>
              </div>
            ) : (
              <div key={msg.id} className={msg.undone ? 'msg msg--assistant msg--undone' : 'msg msg--assistant'}>
                <span className="msg-avatar" aria-hidden="true">
                  <BrandSparkIcon size={18} />
                </span>
                <div className="msg-body">
                  <p className="msg-text">{msg.text}</p>
                  {msg.changes && msg.changes.length > 0 && (
                    <div className="change-list" aria-label="Changes in this step">
                      {msg.changes.map((c, i) => (
                        <button
                          key={`${c.label}-${i}`}
                          type="button"
                          className="change-chip"
                          onClick={() => onFocusSection(c.section)}
                          title="Show in specification"
                        >
                          <CheckIcon size={12} />
                          <span>{c.label}</span>
                        </button>
                      ))}
                    </div>
                  )}
                  {msg.undoSpec && (
                    <div className="msg-actions">
                      {msg.undone ? (
                        <span className="msg-undone-note">Undone</span>
                      ) : (
                        msg.id === lastAssistantId && (
                          <button type="button" className="btn btn--text btn--sm" onClick={() => onUndo(msg.id)}>
                            <UndoIcon size={14} />
                            <span>Undo</span>
                          </button>
                        )
                      )}
                    </div>
                  )}
                </div>
              </div>
            )
          )}

          {busy && (
            <div className="msg msg--assistant" aria-label="Thinking">
              <span className="msg-avatar msg-avatar--thinking" aria-hidden="true">
                <BrandSparkIcon size={18} />
              </span>
              <div className="msg-body thinking">
                <div className="skeleton-line" style={{ width: '82%' }} />
                <div className="skeleton-line" style={{ width: '56%' }} />
              </div>
            </div>
          )}

          {clarifyingCards.length > 0 && (
            <ClarifyCard
              cards={clarifyingCards}
              onSelectOption={onSelectClarifyOption}
              onChangeCustom={onChangeClarifyCustom}
              onSubmit={onSubmitClarifyingAnswers}
            />
          )}

          {clarifyingCards.length === 0 && current && (
            <div className="suggest-card" role="region" aria-label="Suggested component">
              <div className="suggest-top">
                <span className="suggest-eyebrow">
                  Suggested from Component Hub
                  {pending.length > 1 ? ` · ${pending.length - 1} more` : ''}
                </span>
                {pending.length > 1 && (
                  <button
                    type="button"
                    className="btn btn--text btn--sm"
                    onClick={() => pending.forEach((s) => onDismissSuggestion(s.item.id))}
                  >
                    Skip all
                  </button>
                )}
              </div>
              <div className="suggest-main">
                <span className="suggest-icon" aria-hidden="true">
                  <BoxIcon size={18} />
                </span>
                <div className="suggest-text">
                  <div className="suggest-name">
                    {current.item.name}
                    <span className="mono suggest-version">@{current.pinnedVersion}</span>
                  </div>
                  <p className="suggest-reason">{current.reason}</p>
                  <div className="suggest-meta">
                    <span className="chip">{current.item.type}</span>
                    {current.item.risk && (
                      <span className={RISK_CLASS[current.item.risk]}>
                        {current.item.risk} risk{current.item.risk === 'high' ? ' · needs extra review' : ''}
                      </span>
                    )}
                    <span className="suggest-owner">by {current.item.owner}</span>
                  </div>
                  {current.item.scopes && current.item.scopes.length > 0 && (
                    <div className="tag-list">
                      {current.item.scopes.map((sc) => (
                        <span key={sc} className="scope-tag">
                          {sc}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
              <div className="suggest-actions">
                <button
                  type="button"
                  className="btn btn--ghost btn--sm"
                  disabled={justWiredId === current.item.id}
                  onClick={() => onDismissSuggestion(current.item.id)}
                >
                  Not now
                </button>
                <button
                  type="button"
                  className={justWiredId === current.item.id ? 'btn btn--primary btn--pill btn--sm is-wired' : 'btn btn--primary btn--pill btn--sm'}
                  disabled={justWiredId === current.item.id}
                  onClick={() => wire(current)}
                >
                  {justWiredId === current.item.id ? (
                    <>
                      <CheckIcon size={14} />
                      <span>Wired up</span>
                    </>
                  ) : (
                    <span>Add</span>
                  )}
                </button>
              </div>
              <p className="suggest-note">Adding requests access; it is reviewed before use.</p>
            </div>
          )}

          {clarifyingCards.length === 0 && !current && offerWorkflow && (
            <div className="suggest-card" role="region" aria-label="Suggested runtime">
              <div className="suggest-top">
                <span className="suggest-eyebrow">Suggested runtime</span>
              </div>
              <div className="suggest-text">
                <div className="suggest-name">Enforce approvals with an Agentic workflow?</div>
                <p className="suggest-reason">
                  Your boundaries mention human approval. An Agentic workflow pauses at approval points that the
                  platform enforces, not the model.
                </p>
              </div>
              <div className="suggest-actions">
                <button type="button" className="btn btn--ghost btn--sm" onClick={() => setWorkflowDismissed(true)}>
                  Keep Standard agent
                </button>
                <button type="button" className="btn btn--primary btn--pill btn--sm" onClick={onEnableWorkflow}>
                  Switch to workflow
                </button>
              </div>
            </div>
          )}
          <div ref={endRef} />
        </div>
      </div>

      <div className="chat-dock">
        {clarifyingCards.length === 0 && chips.length > 0 && (
          <div className="next-steps" aria-label="Suggested next steps">
            {chips.map((s) => (
              <button key={s.label} type="button" className="next-chip" disabled={busy} onClick={() => onSubmitPrompt(s.prompt)} title={s.prompt}>
                {s.label}
              </button>
            ))}
          </div>
        )}
        <Composer
          id="followup-prompt"
          label="Ask for a change"
          placeholder={
            clarifyingCards.length > 0
              ? 'Answer above, or describe the agent in more detail…'
              : 'Ask for a change: "add web search", "never give advice", "return JSON"…'
          }
          busy={busy}
          onSubmit={onSubmitPrompt}
        />
        <p className="chat-disclaimer">Chat drafts the specification. Nothing is built until you review it.</p>
      </div>
    </section>
  );
};
