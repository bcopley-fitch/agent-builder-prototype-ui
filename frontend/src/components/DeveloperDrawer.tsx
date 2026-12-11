import React from 'react';
import type { RawFrameEntry } from '../state/studioStore';
import { CloseIcon } from './Icons';

interface DeveloperDrawerProps {
  open: boolean;
  builderMode: 'http' | 'mock';
  mockTransport: 'stream' | 'durable';
  compiledConfiguration: unknown;
  rawFrames: RawFrameEntry[];
  onClose: () => void;
  onToggleMockMode: (enabled: boolean) => void;
  onChangeMockTransport: (transport: 'stream' | 'durable') => void;
}

export const DeveloperDrawer: React.FC<DeveloperDrawerProps> = ({
  open,
  builderMode,
  mockTransport,
  compiledConfiguration,
  rawFrames,
  onClose,
  onToggleMockMode,
  onChangeMockTransport,
}) => {
  if (!open) return null;

  return (
    <div className="drawer-backdrop" role="dialog" aria-modal="true" aria-label="Developer inspector">
      <div className="drawer-panel">
        <div className="drawer-header">
          <div>
            <h2 className="spec-card-title">Developer inspector</h2>
            <p className="spec-card-subtitle">
              Builder transport controls, compiled service payload, and raw stream frames.
            </p>
          </div>
          <button type="button" className="btn btn--ghost btn--sm" onClick={onClose} aria-label="Close Developer panel">
            <CloseIcon />
          </button>
        </div>

        <div className="drawer-body">
          <div className="spec-card">
            <div className="spec-card-header">
              <div>
                <div className="spec-card-title">Builder connection</div>
                <div className="spec-card-subtitle">
                  Switch between the live /agent-builder simulator and the in-browser mock.
                </div>
              </div>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 'var(--space-2)', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={builderMode === 'mock'}
                  onChange={(e) => onToggleMockMode(e.target.checked)}
                />
                <span className="field-label" style={{ color: 'var(--color-text-primary)' }}>
                  Mock mode
                </span>
              </label>
            </div>

            {builderMode === 'mock' && (
              <div className="field">
                <span className="field-label">Mock transport contract</span>
                <div className="filter-tabs">
                  <button
                    type="button"
                    className={
                      mockTransport === 'stream' ? 'filter-tab filter-tab--active' : 'filter-tab'
                    }
                    onClick={() => onChangeMockTransport('stream')}
                  >
                    Stream (Section 7)
                  </button>
                  <button
                    type="button"
                    className={
                      mockTransport === 'durable' ? 'filter-tab filter-tab--active' : 'filter-tab'
                    }
                    onClick={() => onChangeMockTransport('durable')}
                  >
                    Durable resume &amp; cancel (Section 8)
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="spec-card">
            <div className="spec-card-title">Compiled configuration JSON</div>
            <p className="spec-card-subtitle">
              Exact payload sent by compileSpec (service-defined keys only).
            </p>
            <pre className="code-block">{JSON.stringify(compiledConfiguration, null, 2)}</pre>
          </div>

          <div className="spec-card">
            <div className="spec-card-title">Stream frames ({rawFrames.length})</div>
            {rawFrames.length === 0 ? (
              <p className="field-hint">No stream frames captured yet.</p>
            ) : (
              <pre className="code-block">
                {rawFrames
                  .map(
                    (f) =>
                      `[${f.ts}]${f.eventId ? ` id=${f.eventId}` : ''} ${JSON.stringify(f.raw)}`
                  )
                  .join('\n')}
              </pre>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
