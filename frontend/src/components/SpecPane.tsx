import React, { useMemo, useRef, useState } from 'react';
import { MOCK_REPOSITORIES } from '../builder/fixtures';
import type {
  AgentSpec,
  PublicationMode,
  RiskLevel,
  RuntimeProfile,
} from '../builder/types';
import { AlertIcon, CheckIcon } from './Icons';

interface SpecPaneProps {
  spec: AgentSpec;
  touchedSections: Record<string, number>;
  hasDraftChanges: boolean;
  canDiscard: boolean;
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
  onUpdateSpec: (updater: (draft: AgentSpec) => AgentSpec, touchedSection?: string) => void;
  onUpdateName: (name: string) => void;
  onUpdateSlug: (slug: string) => void;
  onUpdateInstructions: (prompt: string) => void;
  onOpenHub: () => void;
  onDiscardDraft: () => void;
  onGoToReview: () => void;
}

export const SpecPane: React.FC<SpecPaneProps> = ({
  spec,
  touchedSections,
  hasDraftChanges,
  canDiscard,
  validationErrors,
  readiness,
  onUpdateSpec,
  onUpdateName,
  onUpdateSlug,
  onUpdateInstructions,
  onOpenHub,
  onDiscardDraft,
  onGoToReview,
}) => {
  const [advancedModelOpen, setAdvancedModelOpen] = useState(false);
  const [publicationOpen, setPublicationOpen] = useState(false);
  const [highlightedVar, setHighlightedVar] = useState<string | null>(null);
  const [newScopeByTool, setNewScopeByTool] = useState<Record<number, string>>({});
  const varRowRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const variableNames = useMemo(() => Object.keys(spec.promptVariables), [spec.promptVariables]);

  const resolvedPins = useMemo(() => {
    const items: string[] = [];
    for (const t of spec.tools) {
      if (t.hubVersion) items.push(`${t.id}@${t.hubVersion}`);
    }
    for (const s of spec.skills) {
      if (s.hubVersion) items.push(`${s.id}@${s.hubVersion}`);
    }
    for (const a of spec.collaboratorAgents) {
      if (a.hubVersion) items.push(`${a.id}@${a.hubVersion}`);
    }
    for (const p of spec.prompts) {
      if (p.hubVersion) items.push(`${p.id}@${p.hubVersion}`);
    }
    return items;
  }, [spec.tools, spec.skills, spec.collaboratorAgents, spec.prompts]);

  const isFlashing = (section: string) => {
    const ts = touchedSections[section];
    return Boolean(ts && Date.now() - ts < 1400);
  };

  const jumpToVariableRow = (key: string) => {
    setHighlightedVar(key);
    const input = varRowRefs.current[key];
    if (input) {
      input.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      input.focus();
    }
    setTimeout(() => {
      setHighlightedVar((curr) => (curr === key ? null : curr));
    }, 950);
  };

  const selectedRepo =
    MOCK_REPOSITORIES.find((r) => r.name === spec.publication.repository) ?? MOCK_REPOSITORIES[0];

  return (
    <section className="pane-spec" aria-label="Live agent specification">
      <div className="spec-toolbar">
        <div>
          <span className="spec-card-title">Live specification</span>
          <span className="spec-card-subtitle" style={{ marginLeft: 'var(--space-2)' }}>
            Always editable · conversation updates fields below
          </span>
        </div>
        <button type="button" className="btn btn--sm" onClick={onOpenHub}>
          Browse components
        </button>
      </div>

      <div className="pane-scroll">
        <div className="spec-sections">
          {/* 1. Intent */}
          <div className={`spec-card ${isFlashing('intent') ? 'spec-card--flash' : ''}`}>
            <div className="spec-card-header">
              <div>
                <h2 className="spec-card-title">1. Intent</h2>
                <p className="spec-card-subtitle">
                  Composed into the agent&apos;s system prompt when compiled for build.
                </p>
              </div>
            </div>
            <div className="field-grid">
              <div className="field field--full">
                <label htmlFor="intent-task" className="field-label">
                  Business task
                </label>
                <textarea
                  id="intent-task"
                  className="textarea"
                  placeholder="What core task does this headless agent automate?"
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
                <label htmlFor="intent-audience" className="field-label">
                  Audience / caller
                </label>
                <input
                  id="intent-audience"
                  type="text"
                  className="input"
                  placeholder="e.g. Internal ops webhook"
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
                <label htmlFor="intent-outputs" className="field-label">
                  Expected outputs
                </label>
                <input
                  id="intent-outputs"
                  type="text"
                  className="input"
                  placeholder="e.g. JSON risk report with citations"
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
                <label htmlFor="intent-boundaries" className="field-label">
                  Boundaries
                </label>
                <input
                  id="intent-boundaries"
                  type="text"
                  className="input"
                  placeholder="Actions the agent must refuse or escalate"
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
          </div>

          {/* 2. Basics */}
          <div className={`spec-card ${isFlashing('basics') ? 'spec-card--flash' : ''}`}>
            <h2 className="spec-card-title">2. Basics</h2>
            <div className="field-grid">
              <div className="field">
                <label htmlFor="spec-name" className="field-label">
                  Agent name
                </label>
                <input
                  id="spec-name"
                  type="text"
                  className="input"
                  placeholder="Policy Compliance Reviewer"
                  value={spec.name}
                  onChange={(e) => onUpdateName(e.target.value)}
                />
                {validationErrors.name && (
                  <span className="field-error">{validationErrors.name}</span>
                )}
              </div>

              <div className="field">
                <label htmlFor="spec-slug" className="field-label">
                  Slug (lowercase kebab-case)
                </label>
                <input
                  id="spec-slug"
                  type="text"
                  className="input mono"
                  placeholder="policy-compliance-reviewer"
                  value={spec.slug}
                  onChange={(e) => onUpdateSlug(e.target.value)}
                />
                {validationErrors.slug && (
                  <span className="field-error">{validationErrors.slug}</span>
                )}
              </div>

              <div className="field field--full">
                <label htmlFor="spec-description" className="field-label">
                  Description
                </label>
                <input
                  id="spec-description"
                  type="text"
                  className="input"
                  placeholder="Concise summary of the agent API service"
                  value={spec.description}
                  onChange={(e) =>
                    onUpdateSpec((d) => {
                      d.description = e.target.value;
                      return d;
                    })
                  }
                />
              </div>
            </div>
          </div>

          {/* 3. Instructions & Prompt Variables */}
          <div className={`spec-card ${isFlashing('instructions') ? 'spec-card--flash' : ''}`}>
            <div className="spec-card-header">
              <div>
                <h2 className="spec-card-title">3. Instructions</h2>
                <p className="spec-card-subtitle">
                  Use {'{{variable}}'} placeholders to expose runtime input parameters.
                </p>
              </div>
            </div>
            <div className="field">
              <label htmlFor="spec-instructions" className="field-label">
                System prompt
              </label>
              <textarea
                id="spec-instructions"
                className="textarea textarea--tall mono"
                placeholder="Write explicit instructions for the agent service. Example: Analyze {{document_type}} against {{policy_baseline}}..."
                value={spec.systemPrompt}
                onChange={(e) => onUpdateInstructions(e.target.value)}
              />
              {validationErrors.instructions && (
                <span className="field-error">{validationErrors.instructions}</span>
              )}
            </div>

            {variableNames.length > 0 && (
              <>
                <div className="var-chips-row">
                  <span className="field-label">Detected variables:</span>
                  {variableNames.map((v) => (
                    <button
                      key={v}
                      type="button"
                      className="var-chip"
                      onClick={() => jumpToVariableRow(v)}
                    >
                      {`{{${v}}}`}
                    </button>
                  ))}
                </div>

                <table className="var-table" aria-label="Prompt variables">
                  <thead>
                    <tr>
                      <th>Variable</th>
                      <th>Default value</th>
                    </tr>
                  </thead>
                  <tbody>
                    {variableNames.map((v) => (
                      <tr
                        key={v}
                        className={highlightedVar === v ? 'var-row--highlight' : undefined}
                      >
                        <td className="mono">{v}</td>
                        <td>
                          <input
                            ref={(el) => {
                              varRowRefs.current[v] = el;
                            }}
                            type="text"
                            className="input"
                            aria-label={`Default value for ${v}`}
                            placeholder="Default value..."
                            value={spec.promptVariables[v] ?? ''}
                            onChange={(e) =>
                              onUpdateSpec((d) => {
                                d.promptVariables[v] = e.target.value;
                                return d;
                              })
                            }
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}
          </div>

          {/* 4. Model */}
          <div className={`spec-card ${isFlashing('model') ? 'spec-card--flash' : ''}`}>
            <div className="spec-card-header">
              <h2 className="spec-card-title">4. Model</h2>
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={() => setAdvancedModelOpen((o) => !o)}
              >
                {advancedModelOpen ? 'Hide advanced' : 'Advanced settings'}
              </button>
            </div>
            <div className="field">
              <label htmlFor="spec-model" className="field-label">
                Primary model
              </label>
              <select
                id="spec-model"
                className="select"
                value={spec.model}
                onChange={(e) =>
                  onUpdateSpec((d) => {
                    d.model = e.target.value as AgentSpec['model'];
                    return d;
                  })
                }
              >
                <option value="example-model">example-model (balanced reasoning)</option>
                <option value="example-model-fast">example-model-fast (low latency)</option>
              </select>
            </div>

            {advancedModelOpen && (
              <div className="field-grid">
                <div className="field">
                  <label htmlFor="spec-temp" className="field-label">
                    Temperature
                  </label>
                  <input
                    id="spec-temp"
                    type="number"
                    step="0.1"
                    min="0"
                    max="1"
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
                  <label htmlFor="spec-tokens" className="field-label">
                    Max output tokens
                  </label>
                  <input
                    id="spec-tokens"
                    type="number"
                    step="256"
                    min="256"
                    max="32768"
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
              </div>
            )}
          </div>

          {/* 5. Runtime Profile */}
          <div className={`spec-card ${isFlashing('profile') ? 'spec-card--flash' : ''}`}>
            <h2 className="spec-card-title">5. Runtime profile</h2>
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

            <div className="field-grid">
              <div className="field">
                <label htmlFor="spec-base-image" className="field-label">
                  Base container image
                </label>
                <input
                  id="spec-base-image"
                  type="text"
                  className="input"
                  value="Managed by the platform"
                  readOnly
                />
              </div>
              <div className="field">
                <label htmlFor="spec-port" className="field-label">
                  HTTP listen port
                </label>
                <input
                  id="spec-port"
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
              <div className="field field--full">
                <label htmlFor="spec-registry" className="field-label">
                  Target container registry
                </label>
                <input
                  id="spec-registry"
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
            </div>
          </div>

          {/* 6. Workflow (Conditional for Agentic workflow) */}
          {spec.runtimeProfile === 'workflow' && (
            <div className={`spec-card ${isFlashing('workflow') ? 'spec-card--flash' : ''}`}>
              <div className="spec-card-header">
                <h2 className="spec-card-title">6. Agentic workflow</h2>
                <span className="chip chip--info">
                  {spec.workflow.rules.length > 0 ? 'Hybrid sequence' : 'Autonomous'}
                </span>
              </div>

              <div className="notice-box">
                <AlertIcon size={15} />
                <span>
                  Approvals and protected actions are enforced by the platform, not by the model.
                </span>
              </div>

              <div className="field-grid">
                <div className="field field--full">
                  <label htmlFor="wf-objective" className="field-label">
                    Orchestrator objective
                  </label>
                  <input
                    id="wf-objective"
                    type="text"
                    className="input"
                    placeholder="Coordinate intake, validation, and human approval checkpoints"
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
                  <label htmlFor="wf-input" className="field-label">
                    Input contract
                  </label>
                  <input
                    id="wf-input"
                    type="text"
                    className="input"
                    placeholder="e.g. { batch_id: string, records: array }"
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
                  <label htmlFor="wf-output" className="field-label">
                    Output contract
                  </label>
                  <input
                    id="wf-output"
                    type="text"
                    className="input"
                    placeholder="e.g. { status: string, anomalies: array }"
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
                  <label htmlFor="wf-completion" className="field-label">
                    Completion criteria
                  </label>
                  <input
                    id="wf-completion"
                    type="text"
                    className="input"
                    placeholder="All records reconciled and approval gate cleared"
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

              {/* Ordered Steps & Approval Points */}
              <div className="field">
                <div className="spec-card-header">
                  <span className="field-label">Ordered steps &amp; business rules</span>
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
                    Add step / rule
                  </button>
                </div>
                <div className="item-list">
                  {spec.workflow.rules.map((rule, idx) => (
                    <div key={rule.id} className="item-row">
                      <div className="item-row-top">
                        <span className="field-label tabular">Step {idx + 1}</span>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)' }}>
                          <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: 'var(--text-xs)' }}>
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
                            <span>Approval point (pause for human approval)</span>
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
                      </div>
                      <input
                        type="text"
                        className="input"
                        placeholder={
                          rule.isApprovalGate
                            ? 'Pause for human approval before posting ledger adjustment'
                            : 'Describe ordered workflow step or business rule'
                        }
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
              </div>

              {/* Named Subagents */}
              <div className="field">
                <div className="spec-card-header">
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
                    Add subagent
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
                          placeholder="Name (e.g. Anomaly Auditor)"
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
                        <input
                          type="text"
                          className="input field--full"
                          placeholder="Subagent instructions"
                          value={sa.instructions}
                          onChange={(e) =>
                            onUpdateSpec((d) => {
                              d.workflow.subagents[idx].instructions = e.target.value;
                              return d;
                            })
                          }
                        />
                        <input
                          type="text"
                          className="input"
                          placeholder="Allowed tools (comma-separated)"
                          value={sa.allowedTools.join(', ')}
                          onChange={(e) =>
                            onUpdateSpec((d) => {
                              d.workflow.subagents[idx].allowedTools = e.target.value
                                .split(',')
                                .map((s) => s.trim())
                                .filter(Boolean);
                              return d;
                            })
                          }
                        />
                        <input
                          type="text"
                          className="input"
                          placeholder="Allowed skills (comma-separated)"
                          value={sa.allowedSkills.join(', ')}
                          onChange={(e) =>
                            onUpdateSpec((d) => {
                              d.workflow.subagents[idx].allowedSkills = e.target.value
                                .split(',')
                                .map((s) => s.trim())
                                .filter(Boolean);
                              return d;
                            })
                          }
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Budgets */}
              <div className="field-grid">
                <div className="field">
                  <label htmlFor="wf-depth" className="field-label">
                    Max delegation depth
                  </label>
                  <input
                    id="wf-depth"
                    type="number"
                    min={1}
                    max={10}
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
                  <label htmlFor="wf-conc" className="field-label">
                    Max concurrency
                  </label>
                  <input
                    id="wf-conc"
                    type="number"
                    min={1}
                    max={20}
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
                  <label htmlFor="wf-time" className="field-label">
                    Time limit (seconds)
                  </label>
                  <input
                    id="wf-time"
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
                  <label htmlFor="wf-spend" className="field-label">
                    Spend limit (USD)
                  </label>
                  <input
                    id="wf-spend"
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

          {/* 7. Tools */}
          <div className={`spec-card ${isFlashing('tools') ? 'spec-card--flash' : ''}`}>
            <div className="spec-card-header">
              <div>
                <h2 className="spec-card-title">7. Tools</h2>
                <p className="spec-card-subtitle">MCP connectors and requested access scopes.</p>
              </div>
              <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
                <button type="button" className="btn btn--sm" onClick={onOpenHub}>
                  Add from Hub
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
                  Add manually
                </button>
              </div>
            </div>

            <div className="notice-box">
              <AlertIcon size={15} />
              <span>
                Requested capabilities are reviewed before use. Adding one here does not grant access.
              </span>
            </div>

            {spec.tools.length === 0 ? (
              <p className="field-hint">
                No tools requested yet. Accept suggestions from chat or browse the Component Hub.
              </p>
            ) : (
              <div className="item-list">
                {spec.tools.map((tool, idx) => (
                  <div key={`${tool.id}-${idx}`} className="item-row">
                    <div className="item-row-top">
                      <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
                        <span
                          className={
                            tool.risk === 'high'
                              ? 'chip chip--danger'
                              : tool.risk === 'medium'
                                ? 'chip chip--warning'
                                : 'chip chip--success'
                          }
                        >
                          {tool.risk} risk
                        </span>
                        {tool.risk === 'high' && (
                          <span className="chip chip--danger">Needs extra review</span>
                        )}
                        {tool.hubVersion && (
                          <span className="chip mono">@{tool.hubVersion}</span>
                        )}
                        {tool.deprecated && (
                          <span className="chip chip--warning">Deprecated component</span>
                        )}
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
                        aria-label="Tool risk level"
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
                      <input
                        type="text"
                        className="input field--full mono"
                        placeholder="MCP server URI"
                        value={tool.mcpServer}
                        onChange={(e) =>
                          onUpdateSpec((d) => {
                            d.tools[idx].mcpServer = e.target.value;
                            return d;
                          })
                        }
                      />
                    </div>

                    <div className="tag-list">
                      <span className="field-label">Scopes:</span>
                      {tool.scopes.map((sc, sIdx) => (
                        <span key={`${sc}-${sIdx}`} className="scope-tag">
                          {sc}
                          <button
                            type="button"
                            aria-label={`Remove scope ${sc}`}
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
                        style={{ width: '160px', padding: '4px 8px' }}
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
              </div>
            )}
          </div>

          {/* 8. Skills, Helper Agents, Prompts */}
          <div className={`spec-card ${isFlashing('skills') ? 'spec-card--flash' : ''}`}>
            <div className="spec-card-header">
              <div>
                <h2 className="spec-card-title">8. Skills, helper agents &amp; prompts</h2>
                <p className="spec-card-subtitle">
                  Reusable versioned components pinned to exact releases.
                </p>
              </div>
              <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
                <button type="button" className="btn btn--sm" onClick={onOpenHub}>
                  Browse Hub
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
                  Add skill
                </button>
              </div>
            </div>

            {resolvedPins.length > 0 && (
              <div className="notice-box">
                <span>
                  <strong>Resolved at build:</strong>{' '}
                  <span className="mono">{resolvedPins.join(', ')}</span>
                </span>
              </div>
            )}

            {/* Skills */}
            <div className="item-list">
              {spec.skills.map((skill, idx) => (
                <div key={`${skill.id}-${idx}`} className="item-row">
                  <div className="item-row-top">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
                      <span className="chip">skill</span>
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
                  <input
                    type="text"
                    className="input"
                    placeholder="Skill name"
                    value={skill.name}
                    onChange={(e) =>
                      onUpdateSpec((d) => {
                        d.skills[idx].name = e.target.value;
                        return d;
                      })
                    }
                  />
                  <textarea
                    className="textarea"
                    placeholder="Skill instructions..."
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

              {/* Helper agents */}
              {spec.collaboratorAgents.map((agent, idx) => (
                <div key={`${agent.id}-${idx}`} className="item-row">
                  <div className="item-row-top">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
                      <span className="chip">helper agent</span>
                      <span className="chip mono">v{agent.version}</span>
                      {agent.hubVersion && <span className="chip mono">@{agent.hubVersion}</span>}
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
                  <div className="field-grid">
                    <input
                      type="text"
                      className="input"
                      placeholder="Agent name"
                      value={agent.name}
                      onChange={(e) =>
                        onUpdateSpec((d) => {
                          d.collaboratorAgents[idx].name = e.target.value;
                          return d;
                        })
                      }
                    />
                    <input
                      type="text"
                      className="input mono"
                      placeholder="Slug"
                      value={agent.slug}
                      onChange={(e) =>
                        onUpdateSpec((d) => {
                          d.collaboratorAgents[idx].slug = e.target.value;
                          return d;
                        })
                      }
                    />
                    <input
                      type="text"
                      className="input field--full mono"
                      placeholder="Endpoint URL"
                      value={agent.endpoint}
                      onChange={(e) =>
                        onUpdateSpec((d) => {
                          d.collaboratorAgents[idx].endpoint = e.target.value;
                          return d;
                        })
                      }
                    />
                  </div>
                </div>
              ))}

              {/* Prompt templates */}
              {spec.prompts.map((prompt, idx) => (
                <div key={`${prompt.id}-${idx}`} className="item-row">
                  <div className="item-row-top">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
                      <span className="chip">prompt</span>
                      {prompt.hubVersion && <span className="chip mono">@{prompt.hubVersion}</span>}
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
                  <input
                    type="text"
                    className="input"
                    value={prompt.name}
                    onChange={(e) =>
                      onUpdateSpec((d) => {
                        d.prompts[idx].name = e.target.value;
                        return d;
                      })
                    }
                  />
                  <textarea
                    className="textarea"
                    value={prompt.content}
                    onChange={(e) =>
                      onUpdateSpec((d) => {
                        d.prompts[idx].content = e.target.value;
                        return d;
                      })
                    }
                  />
                </div>
              ))}
            </div>
          </div>

          {/* 9. Source Publication (Optional, collapsed by default) */}
          <div className="spec-card">
            <div className="spec-card-header">
              <div>
                <h2 className="spec-card-title">9. Source publication (optional)</h2>
                <p className="spec-card-subtitle">
                  Default keeps source archive in platform storage.
                </p>
              </div>
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={() => setPublicationOpen((o) => !o)}
              >
                {publicationOpen ? 'Collapse' : 'Configure'}
              </button>
            </div>

            {publicationOpen && (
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
                        name="publication-mode"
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
                  <div className="field-grid" style={{ marginTop: 'var(--space-2)' }}>
                    <div className="field">
                      <label htmlFor="pub-repo" className="field-label">
                        Repository
                      </label>
                      <select
                        id="pub-repo"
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
                      <label htmlFor="pub-branch" className="field-label">
                        Branch
                      </label>
                      <select
                        id="pub-branch"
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
                  <div className="field" style={{ marginTop: 'var(--space-2)' }}>
                    <label htmlFor="pub-new-repo" className="field-label">
                      New repository name
                    </label>
                    <input
                      id="pub-new-repo"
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
                  <div className="notice-box notice-box--warning" style={{ marginTop: 'var(--space-2)' }}>
                    <AlertIcon size={15} />
                    <span>
                      Saved with your specification; publishing is not available in this builder yet.
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Sticky Footer */}
      <footer className="spec-footer">
        <div className="readiness-list" aria-label="Specification readiness">
          <span className={readiness.nameOk ? 'readiness-item--ok' : undefined}>
            {readiness.nameOk ? <CheckIcon size={13} /> : null} Name {readiness.nameOk ? '✓' : 'required'}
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
          {canDiscard && (
            <button
              type="button"
              className="btn"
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
    </section>
  );
};
