import React, { useMemo, useState } from 'react';
import { MOCK_REPOSITORIES } from '../builder/fixtures';
import type { AgentSpec, PublicationMode, RiskLevel, RuntimeProfile } from '../builder/types';
import { AlertIcon, CloseIcon } from './Icons';

interface ChatSpecCardsProps {
  spec: AgentSpec;
  activeTopic: string | null;
  validationErrors: {
    name?: string;
    slug?: string;
    instructions?: string;
    port?: string;
  };
  onSelectTopic: (topic: string | null) => void;
  onUpdateSpec: (updater: (draft: AgentSpec) => AgentSpec, touchedSection?: string) => void;
  onUpdateName: (name: string) => void;
  onUpdateSlug: (slug: string) => void;
  onUpdateInstructions: (prompt: string) => void;
  onOpenHub: () => void;
}

export const ChatSpecCards: React.FC<ChatSpecCardsProps> = ({
  spec,
  activeTopic,
  validationErrors,
  onSelectTopic,
  onUpdateSpec,
  onUpdateName,
  onUpdateSlug,
  onUpdateInstructions,
  onOpenHub,
}) => {
  const [newScopeByTool, setNewScopeByTool] = useState<Record<number, string>>({});
  const variableNames = useMemo(() => Object.keys(spec.promptVariables), [spec.promptVariables]);

  const selectedRepo =
    MOCK_REPOSITORIES.find((r) => r.name === spec.publication.repository) ?? MOCK_REPOSITORIES[0];

  const topicChips: Array<{ id: string; label: string; hasError?: boolean }> = [
    {
      id: 'intent-basics',
      label: 'Identity & intent',
      hasError: Boolean(validationErrors.name || validationErrors.slug),
    },
    {
      id: 'instructions',
      label: `Instructions${variableNames.length > 0 ? ` (${variableNames.length} vars)` : ''}`,
      hasError: Boolean(validationErrors.instructions),
    },
    {
      id: 'model-runtime',
      label: 'Model & runtime',
      hasError: Boolean(validationErrors.port),
    },
    {
      id: 'workflow',
      label: spec.runtimeProfile === 'workflow' ? 'Workflow & approvals' : 'Enable workflow',
    },
    {
      id: 'capabilities',
      label: `Tools & skills (${spec.tools.length + spec.skills.length + spec.collaboratorAgents.length + spec.prompts.length})`,
    },
    {
      id: 'publication',
      label: 'Publication',
    },
  ];

  return (
    <div className="chat-blueprint-wrap" aria-label="Agent specification summary">
      {/* Compact Blueprint Card inside chat */}
      <div className="chat-blueprint-card">
        <div className="chat-blueprint-top">
          <div>
            <div className="chat-blueprint-name">{spec.name || 'Untitled agent'}</div>
            <div className="chat-blueprint-meta">
              <span className="mono">{spec.slug || '—'}</span>
              <span aria-hidden="true">·</span>
              <span>{spec.model}</span>
              <span aria-hidden="true">·</span>
              <span>
                {spec.runtimeProfile === 'workflow' ? 'Agentic workflow' : 'Standard agent'}
              </span>
              <span aria-hidden="true">·</span>
              <span className="mono">:{Number.isFinite(spec.port) ? spec.port : '—'}</span>
            </div>
          </div>
        </div>

        {spec.intent.businessTask && (
          <p className="chat-blueprint-task">{spec.intent.businessTask}</p>
        )}

        <div className="chat-blueprint-actions" role="group" aria-label="Adjust specification section">
          {topicChips.map((chip) => {
            const isOpen = activeTopic === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                className={`option-btn ${isOpen ? 'option-btn--selected' : ''}`}
                onClick={() => {
                  if (chip.id === 'workflow' && spec.runtimeProfile !== 'workflow') {
                    onUpdateSpec((d) => {
                      d.runtimeProfile = 'workflow';
                      return d;
                    }, 'profile');
                  }
                  onSelectTopic(isOpen ? null : chip.id);
                }}
              >
                {chip.label}
                {chip.hasError ? ' !' : ''}
              </button>
            );
          })}
        </div>
      </div>

      {/* Focused Inline Editor Card — appears ONLY for the topic the user chose or asked about */}
      {activeTopic && (
        <div className="chat-inline-editor">
          <div className="chat-inline-editor-header">
            <span className="chat-spec-card-title">
              {topicChips.find((t) => t.id === activeTopic)?.label ?? 'Configure'}
            </span>
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={() => onSelectTopic(null)}
            >
              <CloseIcon size={14} />
              <span>Done</span>
            </button>
          </div>

          <div className="chat-spec-card-body">
            {activeTopic === 'intent-basics' && (
              <div className="field-grid">
                <div className="field">
                  <label htmlFor="chat-spec-name" className="field-label">
                    Agent name
                  </label>
                  <input
                    id="chat-spec-name"
                    type="text"
                    className="input"
                    value={spec.name}
                    onChange={(e) => onUpdateName(e.target.value)}
                  />
                  {validationErrors.name && (
                    <span className="field-error">{validationErrors.name}</span>
                  )}
                </div>
                <div className="field">
                  <label htmlFor="chat-spec-slug" className="field-label">
                    Slug (kebab-case)
                  </label>
                  <input
                    id="chat-spec-slug"
                    type="text"
                    className="input mono"
                    value={spec.slug}
                    onChange={(e) => onUpdateSlug(e.target.value)}
                  />
                  {validationErrors.slug && (
                    <span className="field-error">{validationErrors.slug}</span>
                  )}
                </div>
                <div className="field field--full">
                  <label htmlFor="chat-spec-desc" className="field-label">
                    Description
                  </label>
                  <input
                    id="chat-spec-desc"
                    type="text"
                    className="input"
                    value={spec.description}
                    onChange={(e) =>
                      onUpdateSpec((d) => {
                        d.description = e.target.value;
                        return d;
                      })
                    }
                  />
                </div>
                <div className="field field--full">
                  <label htmlFor="chat-intent-task" className="field-label">
                    Business task
                  </label>
                  <textarea
                    id="chat-intent-task"
                    className="textarea"
                    value={spec.intent.businessTask}
                    onChange={(e) =>
                      onUpdateSpec((d) => {
                        d.intent.businessTask = e.target.value;
                        return d;
                      })
                    }
                  />
                </div>
                <div className="field">
                  <label htmlFor="chat-intent-audience" className="field-label">
                    Audience / caller
                  </label>
                  <input
                    id="chat-intent-audience"
                    type="text"
                    className="input"
                    value={spec.intent.audience}
                    onChange={(e) =>
                      onUpdateSpec((d) => {
                        d.intent.audience = e.target.value;
                        return d;
                      })
                    }
                  />
                </div>
                <div className="field">
                  <label htmlFor="chat-intent-outputs" className="field-label">
                    Expected outputs
                  </label>
                  <input
                    id="chat-intent-outputs"
                    type="text"
                    className="input"
                    value={spec.intent.expectedOutputs}
                    onChange={(e) =>
                      onUpdateSpec((d) => {
                        d.intent.expectedOutputs = e.target.value;
                        return d;
                      })
                    }
                  />
                </div>
                <div className="field field--full">
                  <label htmlFor="chat-intent-boundaries" className="field-label">
                    Boundaries
                  </label>
                  <input
                    id="chat-intent-boundaries"
                    type="text"
                    className="input"
                    value={spec.intent.boundaries}
                    onChange={(e) =>
                      onUpdateSpec((d) => {
                        d.intent.boundaries = e.target.value;
                        return d;
                      })
                    }
                  />
                </div>
              </div>
            )}

            {activeTopic === 'instructions' && (
              <div className="field">
                <div className="clarify-options" style={{ marginBottom: '4px' }}>
                  <button
                    type="button"
                    className="option-btn"
                    onClick={() =>
                      onUpdateInstructions(
                        `${spec.systemPrompt}\n\nRespond in strict JSON matching the caller's output contract.`.trim()
                      )
                    }
                  >
                    + Strict JSON output
                  </button>
                  <button
                    type="button"
                    className="option-btn"
                    onClick={() =>
                      onUpdateInstructions(
                        `${spec.systemPrompt}\n\nCite only verified evidence returned by approved tools.`.trim()
                      )
                    }
                  >
                    + Cite verified sources only
                  </button>
                  <button
                    type="button"
                    className="option-btn"
                    onClick={() =>
                      onUpdateInstructions(
                        `${spec.systemPrompt}\n\nUse concise, formal enterprise tone.`.trim()
                      )
                    }
                  >
                    + Formal tone
                  </button>
                </div>
                <label htmlFor="chat-spec-instructions" className="field-label">
                  System prompt (supports {'{{variable}}'} placeholders)
                </label>
                <textarea
                  id="chat-spec-instructions"
                  className="textarea textarea--tall mono"
                  value={spec.systemPrompt}
                  onChange={(e) => onUpdateInstructions(e.target.value)}
                />
                {validationErrors.instructions && (
                  <span className="field-error">{validationErrors.instructions}</span>
                )}

                {variableNames.length > 0 && (
                  <div className="field" style={{ marginTop: 'var(--space-2)' }}>
                    <span className="field-label">Prompt variables</span>
                    <div className="field-grid">
                      {variableNames.map((v) => (
                        <div key={v} className="field">
                          <label htmlFor={`chat-var-${v}`} className="field-label mono">
                            {`{{${v}}}`}
                          </label>
                          <input
                            id={`chat-var-${v}`}
                            type="text"
                            className="input"
                            placeholder="Default value..."
                            value={spec.promptVariables[v] ?? ''}
                            onChange={(e) =>
                              onUpdateSpec((d) => {
                                d.promptVariables[v] = e.target.value;
                                return d;
                              })
                            }
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {activeTopic === 'model-runtime' && (
              <div className="field">
                <div className="profile-grid" role="radiogroup" aria-label="Runtime profile">
                  {(
                    [
                      {
                        id: 'standard' as RuntimeProfile,
                        title: 'Standard agent',
                        desc: 'Single agent loop with tools, checkpoints, and bounded execution.',
                      },
                      {
                        id: 'workflow' as RuntimeProfile,
                        title: 'Agentic workflow',
                        desc: 'Supervisor that follows versioned skills and rules and delegates to specialist subagents.',
                      },
                    ] as const
                  ).map((profile) => {
                    const active = spec.runtimeProfile === profile.id;
                    return (
                      <button
                        key={profile.id}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        className={active ? 'profile-card profile-card--active' : 'profile-card'}
                        onClick={() =>
                          onUpdateSpec((d) => {
                            d.runtimeProfile = profile.id;
                            return d;
                          }, 'profile')
                        }
                      >
                        <span className="profile-card-title">{profile.title}</span>
                        <span className="profile-card-desc">{profile.desc}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="field-grid" style={{ marginTop: 'var(--space-2)' }}>
                  <div className="field">
                    <label htmlFor="chat-spec-model" className="field-label">
                      Model
                    </label>
                    <select
                      id="chat-spec-model"
                      className="select"
                      value={spec.model}
                      onChange={(e) =>
                        onUpdateSpec((d) => {
                          d.model = e.target.value as AgentSpec['model'];
                          return d;
                        })
                      }
                    >
                      <option value="example-model">example-model</option>
                      <option value="example-model-fast">example-model-fast</option>
                    </select>
                  </div>
                  <div className="field">
                    <label htmlFor="chat-spec-port" className="field-label">
                      HTTP port
                    </label>
                    <input
                      id="chat-spec-port"
                      type="number"
                      min={1}
                      max={65535}
                      className="input mono"
                      value={Number.isNaN(spec.port) ? '' : spec.port}
                      onChange={(e) =>
                        onUpdateSpec((d) => {
                          d.port = e.target.value === '' ? Number.NaN : Number(e.target.value);
                          return d;
                        })
                      }
                    />
                    {validationErrors.port && (
                      <span className="field-error">{validationErrors.port}</span>
                    )}
                  </div>
                  <div className="field">
                    <label htmlFor="chat-spec-temp" className="field-label">
                      Temperature
                    </label>
                    <input
                      id="chat-spec-temp"
                      type="number"
                      step="0.1"
                      min={0}
                      max={1}
                      className="input tabular"
                      value={spec.temperature}
                      onChange={(e) =>
                        onUpdateSpec((d) => {
                          d.temperature = Number(e.target.value);
                          return d;
                        })
                      }
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="chat-spec-tokens" className="field-label">
                      Max tokens
                    </label>
                    <input
                      id="chat-spec-tokens"
                      type="number"
                      step="256"
                      min={256}
                      max={32768}
                      className="input tabular"
                      value={spec.maxTokens}
                      onChange={(e) =>
                        onUpdateSpec((d) => {
                          d.maxTokens = Number(e.target.value);
                          return d;
                        })
                      }
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="chat-spec-registry" className="field-label">
                      Target registry
                    </label>
                    <input
                      id="chat-spec-registry"
                      type="text"
                      className="input mono"
                      value={spec.targetRegistry}
                      onChange={(e) =>
                        onUpdateSpec((d) => {
                          d.targetRegistry = e.target.value;
                          return d;
                        })
                      }
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="chat-spec-base-img" className="field-label">
                      Base image
                    </label>
                    <input
                      id="chat-spec-base-img"
                      type="text"
                      className="input"
                      value="Managed by the platform"
                      readOnly
                    />
                  </div>
                </div>
              </div>
            )}

            {activeTopic === 'workflow' && (
              <div className="field">
                <div className="notice-box">
                  <AlertIcon size={14} />
                  <span>
                    Approvals and protected actions are enforced by the platform, not by the model.
                  </span>
                </div>
                <div className="field-grid">
                  <div className="field field--full">
                    <label htmlFor="chat-wf-obj" className="field-label">
                      Orchestrator objective
                    </label>
                    <input
                      id="chat-wf-obj"
                      type="text"
                      className="input"
                      value={spec.workflow.objective}
                      onChange={(e) =>
                        onUpdateSpec((d) => {
                          d.workflow.objective = e.target.value;
                          return d;
                        })
                      }
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="chat-wf-in" className="field-label">
                      Input contract
                    </label>
                    <input
                      id="chat-wf-in"
                      type="text"
                      className="input"
                      value={spec.workflow.inputContract}
                      onChange={(e) =>
                        onUpdateSpec((d) => {
                          d.workflow.inputContract = e.target.value;
                          return d;
                        })
                      }
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="chat-wf-out" className="field-label">
                      Output contract
                    </label>
                    <input
                      id="chat-wf-out"
                      type="text"
                      className="input"
                      value={spec.workflow.outputContract}
                      onChange={(e) =>
                        onUpdateSpec((d) => {
                          d.workflow.outputContract = e.target.value;
                          return d;
                        })
                      }
                    />
                  </div>
                  <div className="field field--full">
                    <label htmlFor="chat-wf-comp" className="field-label">
                      Completion criteria
                    </label>
                    <input
                      id="chat-wf-comp"
                      type="text"
                      className="input"
                      value={spec.workflow.completionCriteria}
                      onChange={(e) =>
                        onUpdateSpec((d) => {
                          d.workflow.completionCriteria = e.target.value;
                          return d;
                        })
                      }
                    />
                  </div>
                </div>

                <div className="spec-card-header" style={{ marginTop: 'var(--space-2)' }}>
                  <span className="field-label">Steps &amp; approval checkpoints</span>
                  <div style={{ display: 'flex', gap: '6px' }}>
                    <button
                      type="button"
                      className="btn btn--sm"
                      onClick={() =>
                        onUpdateSpec((d) => {
                          d.workflow.rules.push({
                            id: `rule-${Date.now()}`,
                            text: '',
                            isApprovalGate: false,
                          });
                          return d;
                        })
                      }
                    >
                      + Step
                    </button>
                    <button
                      type="button"
                      className="btn btn--sm"
                      onClick={() =>
                        onUpdateSpec((d) => {
                          d.workflow.rules.push({
                            id: `rule-${Date.now()}`,
                            text: 'Pause for human approval before applying changes',
                            isApprovalGate: true,
                          });
                          return d;
                        })
                      }
                    >
                      + Approval gate
                    </button>
                  </div>
                </div>

                <div className="item-list">
                  {spec.workflow.rules.map((rule, idx) => (
                    <div key={rule.id} className="item-row">
                      <div className="item-row-top">
                        <label
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '6px',
                            fontSize: 'var(--text-xs)',
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={rule.isApprovalGate}
                            onChange={(e) =>
                              onUpdateSpec((d) => {
                                d.workflow.rules[idx].isApprovalGate = e.target.checked;
                                return d;
                              })
                            }
                          />
                          <span>Approval checkpoint</span>
                        </label>
                        <button
                          type="button"
                          className="btn btn--ghost btn--sm"
                          onClick={() =>
                            onUpdateSpec((d) => {
                              d.workflow.rules.splice(idx, 1);
                              return d;
                            })
                          }
                        >
                          Remove
                        </button>
                      </div>
                      <input
                        type="text"
                        className="input"
                        value={rule.text}
                        onChange={(e) =>
                          onUpdateSpec((d) => {
                            d.workflow.rules[idx].text = e.target.value;
                            return d;
                          })
                        }
                      />
                    </div>
                  ))}
                </div>

                <div className="spec-card-header" style={{ marginTop: 'var(--space-2)' }}>
                  <span className="field-label">Specialist subagents</span>
                  <button
                    type="button"
                    className="btn btn--sm"
                    onClick={() =>
                      onUpdateSpec((d) => {
                        d.workflow.subagents.push({
                          id: `sa-${Date.now()}`,
                          name: '',
                          responsibility: '',
                          instructions: '',
                          allowedTools: [],
                          allowedSkills: [],
                        });
                        return d;
                      })
                    }
                  >
                    + Subagent
                  </button>
                </div>
                <div className="item-list">
                  {spec.workflow.subagents.map((sa, idx) => (
                    <div key={sa.id} className="item-row">
                      <div className="item-row-top">
                        <span className="field-label">Subagent {idx + 1}</span>
                        <button
                          type="button"
                          className="btn btn--ghost btn--sm"
                          onClick={() =>
                            onUpdateSpec((d) => {
                              d.workflow.subagents.splice(idx, 1);
                              return d;
                            })
                          }
                        >
                          Remove
                        </button>
                      </div>
                      <div className="field-grid">
                        <input
                          type="text"
                          className="input"
                          placeholder="Name"
                          value={sa.name}
                          onChange={(e) =>
                            onUpdateSpec((d) => {
                              d.workflow.subagents[idx].name = e.target.value;
                              return d;
                            })
                          }
                        />
                        <input
                          type="text"
                          className="input"
                          placeholder="Responsibility"
                          value={sa.responsibility}
                          onChange={(e) =>
                            onUpdateSpec((d) => {
                              d.workflow.subagents[idx].responsibility = e.target.value;
                              return d;
                            })
                          }
                        />
                      </div>
                    </div>
                  ))}
                </div>

                <div className="field-grid" style={{ marginTop: 'var(--space-2)' }}>
                  <div className="field">
                    <label htmlFor="chat-wf-depth" className="field-label">
                      Max delegation depth
                    </label>
                    <input
                      id="chat-wf-depth"
                      type="number"
                      min={1}
                      className="input tabular"
                      value={spec.workflow.budgets.maxDelegationDepth}
                      onChange={(e) =>
                        onUpdateSpec((d) => {
                          d.workflow.budgets.maxDelegationDepth = Number(e.target.value) || 1;
                          return d;
                        })
                      }
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="chat-wf-conc" className="field-label">
                      Max concurrency
                    </label>
                    <input
                      id="chat-wf-conc"
                      type="number"
                      min={1}
                      className="input tabular"
                      value={spec.workflow.budgets.concurrency}
                      onChange={(e) =>
                        onUpdateSpec((d) => {
                          d.workflow.budgets.concurrency = Number(e.target.value) || 1;
                          return d;
                        })
                      }
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="chat-wf-time" className="field-label">
                      Time limit (s)
                    </label>
                    <input
                      id="chat-wf-time"
                      type="number"
                      min={10}
                      className="input tabular"
                      value={spec.workflow.budgets.timeLimitSeconds}
                      onChange={(e) =>
                        onUpdateSpec((d) => {
                          d.workflow.budgets.timeLimitSeconds = Number(e.target.value) || 60;
                          return d;
                        })
                      }
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="chat-wf-spend" className="field-label">
                      Spend limit ($)
                    </label>
                    <input
                      id="chat-wf-spend"
                      type="number"
                      step="0.25"
                      min={0.25}
                      className="input tabular"
                      value={spec.workflow.budgets.spendLimitUsd}
                      onChange={(e) =>
                        onUpdateSpec((d) => {
                          d.workflow.budgets.spendLimitUsd = Number(e.target.value) || 1;
                          return d;
                        })
                      }
                    />
                  </div>
                </div>
              </div>
            )}

            {activeTopic === 'capabilities' && (
              <div className="field">
                <div className="notice-box">
                  <AlertIcon size={14} />
                  <span>
                    Requested capabilities are reviewed before use. Adding one here does not grant
                    access.
                  </span>
                </div>

                <div style={{ display: 'flex', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
                  <button type="button" className="btn btn--primary btn--sm" onClick={onOpenHub}>
                    Browse Component Hub
                  </button>
                  <button
                    type="button"
                    className="btn btn--sm"
                    onClick={() =>
                      onUpdateSpec((d) => {
                        d.tools.push({
                          id: `custom-tool-${d.tools.length + 1}`,
                          name: '',
                          mcpServer: 'mcp://custom.internal/tool',
                          scopes: ['read'],
                          risk: 'medium',
                        });
                        return d;
                      })
                    }
                  >
                    + Manual tool
                  </button>
                  <button
                    type="button"
                    className="btn btn--sm"
                    onClick={() =>
                      onUpdateSpec((d) => {
                        d.skills.push({
                          id: `custom-skill-${d.skills.length + 1}`,
                          name: 'Custom Skill',
                          instructions: '',
                          resources: [],
                        });
                        return d;
                      })
                    }
                  >
                    + Manual skill
                  </button>
                </div>

                <div className="item-list">
                  {spec.tools.map((tool, idx) => (
                    <div key={`${tool.id}-${idx}`} className="item-row">
                      <div className="item-row-top">
                        <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
                          <span
                            className={
                              tool.risk === 'high'
                                ? 'chip chip--danger'
                                : tool.risk === 'medium'
                                  ? 'chip chip--warning'
                                  : 'chip chip--success'
                            }
                          >
                            {tool.risk} risk{tool.risk === 'high' ? ' · Needs extra review' : ''}
                          </span>
                          {tool.hubVersion && <span className="chip mono">@{tool.hubVersion}</span>}
                        </div>
                        <button
                          type="button"
                          className="btn btn--ghost btn--sm"
                          onClick={() =>
                            onUpdateSpec((d) => {
                              d.tools.splice(idx, 1);
                              return d;
                            })
                          }
                        >
                          Remove
                        </button>
                      </div>
                      <div className="field-grid">
                        <input
                          type="text"
                          className="input"
                          placeholder="Tool name"
                          value={tool.name}
                          onChange={(e) =>
                            onUpdateSpec((d) => {
                              d.tools[idx].name = e.target.value;
                              return d;
                            })
                          }
                        />
                        <select
                          className="select"
                          aria-label="Tool risk"
                          value={tool.risk}
                          onChange={(e) =>
                            onUpdateSpec((d) => {
                              d.tools[idx].risk = e.target.value as RiskLevel;
                              return d;
                            })
                          }
                        >
                          <option value="low">Low risk</option>
                          <option value="medium">Medium risk</option>
                          <option value="high">High risk</option>
                        </select>
                      </div>
                      <div className="tag-list">
                        {tool.scopes.map((sc, sIdx) => (
                          <span key={`${sc}-${sIdx}`} className="scope-tag">
                            {sc}
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateSpec((d) => {
                                  d.tools[idx].scopes.splice(sIdx, 1);
                                  return d;
                                })
                              }
                            >
                              ×
                            </button>
                          </span>
                        ))}
                        <input
                          type="text"
                          className="input"
                          style={{ width: '150px', padding: '4px 8px' }}
                          placeholder="Add scope + Enter"
                          value={newScopeByTool[idx] ?? ''}
                          onChange={(e) =>
                            setNewScopeByTool((prev) => ({ ...prev, [idx]: e.target.value }))
                          }
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              const val = (newScopeByTool[idx] ?? '').trim();
                              if (!val) return;
                              onUpdateSpec((d) => {
                                if (!d.tools[idx].scopes.includes(val)) {
                                  d.tools[idx].scopes.push(val);
                                }
                                return d;
                              });
                              setNewScopeByTool((prev) => ({ ...prev, [idx]: '' }));
                            }
                          }}
                        />
                      </div>
                    </div>
                  ))}

                  {spec.skills.map((skill, idx) => (
                    <div key={`${skill.id}-${idx}`} className="item-row">
                      <div className="item-row-top">
                        <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                          <span className="chip">skill</span>
                          <strong>{skill.name}</strong>
                          {skill.hubVersion && <span className="chip mono">@{skill.hubVersion}</span>}
                        </div>
                        <button
                          type="button"
                          className="btn btn--ghost btn--sm"
                          onClick={() =>
                            onUpdateSpec((d) => {
                              d.skills.splice(idx, 1);
                              return d;
                            })
                          }
                        >
                          Remove
                        </button>
                      </div>
                      <textarea
                        className="textarea"
                        value={skill.instructions}
                        onChange={(e) =>
                          onUpdateSpec((d) => {
                            d.skills[idx].instructions = e.target.value;
                            return d;
                          })
                        }
                      />
                    </div>
                  ))}

                  {spec.collaboratorAgents.map((agent, idx) => (
                    <div key={`${agent.id}-${idx}`} className="item-row">
                      <div className="item-row-top">
                        <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                          <span className="chip">helper agent</span>
                          <strong>{agent.name}</strong>
                          <span className="chip mono">v{agent.version}</span>
                        </div>
                        <button
                          type="button"
                          className="btn btn--ghost btn--sm"
                          onClick={() =>
                            onUpdateSpec((d) => {
                              d.collaboratorAgents.splice(idx, 1);
                              return d;
                            })
                          }
                        >
                          Remove
                        </button>
                      </div>
                      <div className="field-hint mono">{agent.endpoint}</div>
                    </div>
                  ))}

                  {spec.prompts.map((prompt, idx) => (
                    <div key={`${prompt.id}-${idx}`} className="item-row">
                      <div className="item-row-top">
                        <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                          <span className="chip">prompt</span>
                          <strong>{prompt.name}</strong>
                        </div>
                        <button
                          type="button"
                          className="btn btn--ghost btn--sm"
                          onClick={() =>
                            onUpdateSpec((d) => {
                              d.prompts.splice(idx, 1);
                              return d;
                            })
                          }
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {activeTopic === 'publication' && (
              <div className="field">
                <div className="item-list">
                  {(
                    [
                      {
                        mode: 'disabled' as PublicationMode,
                        label: 'Disabled (default) — keep source in platform storage',
                      },
                      {
                        mode: 'existing_repo' as PublicationMode,
                        label: 'Publish to an existing repository',
                      },
                      {
                        mode: 'create_repo' as PublicationMode,
                        label: 'Create a repository and publish (Needs separate permission)',
                      },
                    ] as const
                  ).map((opt) => (
                    <label
                      key={opt.mode}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 'var(--space-2)',
                        fontSize: 'var(--text-sm)',
                        cursor: 'pointer',
                      }}
                    >
                      <input
                        type="radio"
                        name="chat-publication-mode"
                        checked={spec.publication.mode === opt.mode}
                        onChange={() =>
                          onUpdateSpec((d) => {
                            d.publication.mode = opt.mode;
                            return d;
                          })
                        }
                      />
                      <span>{opt.label}</span>
                    </label>
                  ))}
                </div>

                {spec.publication.mode === 'existing_repo' && (
                  <div className="field-grid">
                    <div className="field">
                      <label htmlFor="chat-pub-repo" className="field-label">
                        Repository
                      </label>
                      <select
                        id="chat-pub-repo"
                        className="select"
                        value={spec.publication.repository}
                        onChange={(e) =>
                          onUpdateSpec((d) => {
                            const repo = MOCK_REPOSITORIES.find((r) => r.name === e.target.value);
                            d.publication.repository = e.target.value;
                            d.publication.branch = repo?.branches[0] ?? 'main';
                            return d;
                          })
                        }
                      >
                        {MOCK_REPOSITORIES.map((r) => (
                          <option key={r.name} value={r.name}>
                            {r.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="field">
                      <label htmlFor="chat-pub-branch" className="field-label">
                        Branch
                      </label>
                      <select
                        id="chat-pub-branch"
                        className="select"
                        value={spec.publication.branch}
                        onChange={(e) =>
                          onUpdateSpec((d) => {
                            d.publication.branch = e.target.value;
                            return d;
                          })
                        }
                      >
                        {selectedRepo.branches.map((b) => (
                          <option key={b} value={b}>
                            {b}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}

                {spec.publication.mode === 'create_repo' && (
                  <div className="field">
                    <label htmlFor="chat-pub-new" className="field-label">
                      New repository name
                    </label>
                    <input
                      id="chat-pub-new"
                      type="text"
                      className="input mono"
                      placeholder={`platform-agents/${spec.slug || 'custom-agent'}`}
                      value={spec.publication.newRepoName}
                      onChange={(e) =>
                        onUpdateSpec((d) => {
                          d.publication.newRepoName = e.target.value;
                          return d;
                        })
                      }
                    />
                  </div>
                )}

                {spec.publication.mode !== 'disabled' && (
                  <div className="notice-box notice-box--warning">
                    <AlertIcon size={14} />
                    <span>
                      Saved with your specification; publishing is not available in this builder yet.
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
