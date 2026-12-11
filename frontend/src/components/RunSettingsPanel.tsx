import React from 'react';
import type { AgentSpec, RuntimeProfile } from '../builder/types';
import { CloseIcon } from './Icons';

interface RunSettingsPanelProps {
  spec: AgentSpec;
  touchedSections: Record<string, number>;
  portError?: string;
  onUpdateSpec: (updater: (draft: AgentSpec) => AgentSpec, touchedSection?: string) => void;
  onClose: () => void;
}

const MODELS: Array<{ id: AgentSpec['model']; label: string; note: string }> = [
  { id: 'example-model', label: 'example-model', note: 'Balanced reasoning for multi-step tasks' },
  { id: 'example-model-fast', label: 'example-model-fast', note: 'Lower latency for simple lookups' },
];

const PROFILES: Array<{ id: RuntimeProfile; title: string; desc: string }> = [
  { id: 'standard', title: 'Standard agent', desc: 'One agent loop with tools, checkpoints and bounded execution.' },
  {
    id: 'workflow',
    title: 'Agentic workflow',
    desc: 'A supervisor that follows versioned steps and rules and delegates to specialist subagents.',
  },
];

/** Right-hand "Run settings" column: model tuning and runtime, always one click away. */
export const RunSettingsPanel: React.FC<RunSettingsPanelProps> = ({
  spec,
  touchedSections,
  portError,
  onUpdateSpec,
  onClose,
}) => {
  const flash = (key: string) => {
    const ts = touchedSections[key];
    return ts && Date.now() - ts < 1400 ? ' settings-group--flash' : '';
  };
  const model = MODELS.find((m) => m.id === spec.model) ?? MODELS[0];

  return (
    <aside className="run-settings" aria-label="Run settings">
      <div className="panel-header">
        <h2 className="panel-title">Run settings</h2>
        <button type="button" className="icon-btn icon-btn--sm" onClick={onClose} aria-label="Close run settings">
          <CloseIcon size={16} />
        </button>
      </div>

      <div className="run-settings-body">
        <section className={`settings-group${flash('model')}`}>
          <label htmlFor="rs-model" className="settings-label">
            Model
          </label>
          <div className="model-select">
            <select
              id="rs-model"
              className="select"
              value={spec.model}
              onChange={(e) =>
                onUpdateSpec((d) => {
                  d.model = e.target.value as AgentSpec['model'];
                  return d;
                }, 'model')
              }
            >
              {MODELS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
            <span className="settings-hint">{model.note}</span>
          </div>

          <div className="slider-row">
            <div className="slider-head">
              <label htmlFor="rs-temp" className="settings-label">
                Temperature
              </label>
              <input
                type="number"
                className="slider-value tabular"
                aria-label="Temperature value"
                min={0}
                max={1}
                step={0.05}
                value={spec.temperature}
                onChange={(e) =>
                  onUpdateSpec((d) => {
                    d.temperature = Math.max(0, Math.min(1, Number(e.target.value) || 0));
                    return d;
                  }, 'model')
                }
              />
            </div>
            <input
              id="rs-temp"
              type="range"
              className="slider"
              min={0}
              max={1}
              step={0.05}
              value={spec.temperature}
              style={{ '--fill': `${spec.temperature * 100}%` } as React.CSSProperties}
              onChange={(e) =>
                onUpdateSpec((d) => {
                  d.temperature = Number(e.target.value);
                  return d;
                }, 'model')
              }
            />
            <span className="settings-hint">Lower is more consistent; higher is more varied.</span>
          </div>

          <div className="slider-row">
            <div className="slider-head">
              <label htmlFor="rs-tokens" className="settings-label">
                Output length
              </label>
              <span className="settings-value tabular">{spec.maxTokens.toLocaleString()} tokens</span>
            </div>
            <input
              id="rs-tokens"
              type="range"
              className="slider"
              min={256}
              max={32768}
              step={256}
              value={spec.maxTokens}
              style={{ '--fill': `${((spec.maxTokens - 256) / (32768 - 256)) * 100}%` } as React.CSSProperties}
              onChange={(e) =>
                onUpdateSpec((d) => {
                  d.maxTokens = Number(e.target.value);
                  return d;
                }, 'model')
              }
            />
          </div>
        </section>

        <section className={`settings-group${flash('runtime')}`}>
          <span className="settings-label" id="rs-profile-label">
            Runtime profile
          </span>
          <div className="profile-list" role="radiogroup" aria-labelledby="rs-profile-label">
            {PROFILES.map((p) => {
              const active = spec.runtimeProfile === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  className={active ? 'profile-option profile-option--active' : 'profile-option'}
                  onClick={() =>
                    onUpdateSpec((d) => {
                      d.runtimeProfile = p.id;
                      if (p.id === 'workflow' && !d.workflow.objective) {
                        d.workflow.objective = d.intent.businessTask || d.description;
                      }
                      return d;
                    }, 'runtime')
                  }
                >
                  <span className="profile-radio" aria-hidden="true" />
                  <span>
                    <span className="profile-option-title">{p.title}</span>
                    <span className="profile-option-desc">{p.desc}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        <section className="settings-group">
          <span className="settings-label">Container</span>
          <div className="settings-field">
            <label htmlFor="rs-base" className="settings-sublabel">
              Base image
            </label>
            <input id="rs-base" className="input input--sm" value="Managed by the platform" readOnly />
          </div>
          <div className="settings-field">
            <label htmlFor="rs-port" className="settings-sublabel">
              HTTP port
            </label>
            <input
              id="rs-port"
              type="number"
              min={1}
              max={65535}
              className="input input--sm mono"
              aria-invalid={Boolean(portError)}
              value={Number.isNaN(spec.port) ? '' : spec.port}
              onChange={(e) =>
                onUpdateSpec((d) => {
                  d.port = e.target.value === '' ? Number.NaN : Number(e.target.value);
                  return d;
                }, 'runtime')
              }
            />
            {portError && <span className="field-error">{portError}</span>}
          </div>
          <div className="settings-field">
            <label htmlFor="rs-registry" className="settings-sublabel">
              Target registry
            </label>
            <input
              id="rs-registry"
              className="input input--sm mono"
              value={spec.targetRegistry}
              onChange={(e) =>
                onUpdateSpec((d) => {
                  d.targetRegistry = e.target.value;
                  return d;
                }, 'runtime')
              }
            />
          </div>
        </section>

        <p className="settings-footnote">
          Builds are reproducible from locked inputs, but a model may not make identical choices every run.
        </p>
      </div>
    </aside>
  );
};
