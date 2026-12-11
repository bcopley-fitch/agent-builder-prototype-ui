import React from 'react';
import type { AgentSpec } from '../builder/types';
import type { SpecDiffItem } from '../state/studioStore';
import { AlertIcon, ArrowLeftIcon, BoxIcon } from './Icons';

interface ReviewStepProps {
  spec: AgentSpec;
  previousRevision: number;
  diffs: SpecDiffItem[];
  onBackToEdit: () => void;
  onConfirmBuild: () => void;
}

export const ReviewStep: React.FC<ReviewStepProps> = ({
  spec,
  previousRevision,
  diffs,
  onBackToEdit,
  onConfirmBuild,
}) => {
  const pinnedComponents = [
    ...spec.tools.map((t) => ({
      type: 'tool',
      id: t.id,
      version: t.hubVersion ?? 'manual',
      name: t.name,
    })),
    ...spec.skills.map((s) => ({
      type: 'skill',
      id: s.id,
      version: s.hubVersion ?? 'manual',
      name: s.name,
    })),
    ...spec.collaboratorAgents.map((a) => ({
      type: 'agent',
      id: a.id,
      version: a.hubVersion ?? `v${a.version}`,
      name: a.name,
    })),
    ...spec.prompts.map((p) => ({
      type: 'prompt',
      id: p.id,
      version: p.hubVersion ?? 'manual',
      name: p.name,
    })),
  ];

  const publicationSummary =
    spec.publication.mode === 'disabled'
      ? 'Disabled (source archive kept in platform storage)'
      : spec.publication.mode === 'existing_repo'
        ? `Publish to ${spec.publication.repository} (${spec.publication.branch})`
        : `Create repository ${spec.publication.newRepoName || spec.slug}`;

  return (
    <main className="review-page" aria-label="Review agent specification">
      <div className="review-header">
        <div>
          <h1>Review specification before building</h1>
          <p className="empty-subtitle">
            Verify capability declarations, pinned versions, and runtime configuration for revision{' '}
            <span className="tabular">{previousRevision + 1}</span>.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
          <button type="button" className="btn" onClick={onBackToEdit}>
            <ArrowLeftIcon size={15} />
            <span>Back to edit</span>
          </button>
          <button type="button" className="btn btn--primary" onClick={onConfirmBuild}>
            <BoxIcon size={15} />
            <span>Build agent</span>
          </button>
        </div>
      </div>

      {/* Honest about AI & Capability Notice */}
      <div className="notice-box">
        <AlertIcon size={16} />
        <div>
          <div>
            <strong>A conversation is not permission.</strong> Requested capabilities are reviewed
            before use. Adding one here does not grant runtime access.
          </div>
          <div style={{ marginTop: '4px' }}>
            Builds are reproducible from locked inputs, but a model may not make identical choices
            every run.
          </div>
        </div>
      </div>

      {previousRevision > 0 && (
        <div className="spec-card">
          <h2 className="spec-card-title">What changed since revision {previousRevision}</h2>
          {diffs.length === 0 ? (
            <p className="field-hint">No draft changes detected since revision {previousRevision}.</p>
          ) : (
            <table className="data-table">
              <thead>
                <tr>
                  <th>Section</th>
                  <th>Change summary</th>
                </tr>
              </thead>
              <tbody>
                {diffs.map((d) => (
                  <tr key={d.label}>
                    <td>
                      <strong>{d.label}</strong>
                    </td>
                    <td>{d.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      <div className="review-grid">
        <div className="spec-card">
          <h2 className="spec-card-title">Identity &amp; runtime</h2>
          <table className="data-table">
            <tbody>
              <tr>
                <th>Name</th>
                <td>{spec.name}</td>
              </tr>
              <tr>
                <th>Slug</th>
                <td className="mono">{spec.slug}</td>
              </tr>
              <tr>
                <th>Model</th>
                <td className="mono">{spec.model}</td>
              </tr>
              <tr>
                <th>Runtime profile</th>
                <td>
                  {spec.runtimeProfile === 'workflow' ? 'Agentic workflow' : 'Standard agent'}
                </td>
              </tr>
              <tr>
                <th>Base image</th>
                <td>Managed by the platform</td>
              </tr>
              <tr>
                <th>Target registry &amp; port</th>
                <td className="mono">
                  {spec.targetRegistry} · :{spec.port}
                </td>
              </tr>
              <tr>
                <th>Source publication</th>
                <td>
                  {publicationSummary}
                  {spec.publication.mode !== 'disabled' && (
                    <div className="field-hint">
                      Saved with your specification; publishing is not available in this builder yet.
                    </div>
                  )}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div className="spec-card">
          <h2 className="spec-card-title">Intent &amp; instructions</h2>
          <div className="item-list">
            <div>
              <div className="field-label">Task</div>
              <p>{spec.intent.businessTask || '—'}</p>
            </div>
            <div>
              <div className="field-label">Audience</div>
              <p>{spec.intent.audience || '—'}</p>
            </div>
            <div>
              <div className="field-label">Expected outputs</div>
              <p>{spec.intent.expectedOutputs || '—'}</p>
            </div>
            <div>
              <div className="field-label">Boundaries</div>
              <p>{spec.intent.boundaries || '—'}</p>
            </div>
            <div>
              <div className="field-label">Instructions</div>
              <pre className="code-block">{spec.systemPrompt}</pre>
            </div>
          </div>
        </div>
      </div>

      {/* Capability Declarations */}
      <div className="spec-card">
        <h2 className="spec-card-title">Capability declarations</h2>
        <p className="spec-card-subtitle">
          Every tool and requested access scope submitted for governance review.
        </p>
        {spec.tools.length === 0 ? (
          <p className="field-hint">No external tools requested.</p>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>Tool</th>
                <th>MCP server</th>
                <th>Requested scopes</th>
                <th>Risk level</th>
              </tr>
            </thead>
            <tbody>
              {spec.tools.map((tool, i) => (
                <tr key={`${tool.id}-${i}`}>
                  <td>
                    <strong>{tool.name || tool.id}</strong>
                  </td>
                  <td className="mono">{tool.mcpServer || '—'}</td>
                  <td>
                    <div className="tag-list">
                      {tool.scopes.map((sc) => (
                        <span key={sc} className="scope-tag">
                          {sc}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td>
                    <span
                      className={
                        tool.risk === 'high'
                          ? 'chip chip--danger'
                          : tool.risk === 'medium'
                            ? 'chip chip--warning'
                            : 'chip chip--success'
                      }
                    >
                      {tool.risk}
                      {tool.risk === 'high' ? ' · Needs extra review' : ''}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Resolved Component Versions */}
      <div className="spec-card">
        <h2 className="spec-card-title">Resolved component versions</h2>
        {pinnedComponents.length === 0 ? (
          <p className="field-hint">No external components attached.</p>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>Type</th>
                <th>Component</th>
                <th>Pinned version</th>
              </tr>
            </thead>
            <tbody>
              {pinnedComponents.map((c, idx) => (
                <tr key={`${c.id}-${idx}`}>
                  <td>{c.type}</td>
                  <td>{c.name || c.id}</td>
                  <td className="mono">{c.version}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 'var(--space-2)' }}>
        <button type="button" className="btn" onClick={onBackToEdit}>
          <ArrowLeftIcon size={15} />
          <span>Back to edit</span>
        </button>
        <button type="button" className="btn btn--primary" onClick={onConfirmBuild}>
          <BoxIcon size={15} />
          <span>Build agent</span>
        </button>
      </div>
    </main>
  );
};
