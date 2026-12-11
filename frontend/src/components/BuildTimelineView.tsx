import React, { useMemo, useState } from 'react';
import { getBackendFileTree } from '../builder/fixtures';
import type { AgentSpec, BuildResult, BuildStage, PublicationSpec } from '../builder/types';
import type { BuildState } from '../state/studioStore';
import {
  AlertIcon,
  ArrowLeftIcon,
  BoxIcon,
  CheckIcon,
  ChevronIcon,
  CopyIcon,
  DownloadIcon,
  FileTextIcon,
  FolderIcon,
} from './Icons';

interface BuildTimelineViewProps {
  agentName: string;
  slug: string;
  spec: AgentSpec;
  revision: number;
  buildState: BuildState;
  currentStage: BuildStage | null;
  completedStages: BuildStage[];
  elapsedSeconds: number;
  reconnecting: boolean;
  builderMode: 'http' | 'mock';
  mockTransport: 'stream' | 'durable';
  buildResult: BuildResult | null;
  buildError: { code: string; message: string; status: number | null } | null;
  midBuildQuestions: string[];
  publication: PublicationSpec;
  hasPreviousBuild: boolean;
  onCancelBuild: () => void;
  onAnswerMidBuild: (text: string) => void;
  onRetryBuild: () => void;
  onEditSpec: () => void;
  onBackToReview: () => void;
  onBuildAnotherChange: () => void;
  onResetAgents: () => void;
  onDownloadZip: () => Promise<void> | void;
}

const TIMELINE_STAGES: Array<{ id: BuildStage; label: string }> = [
  { id: 'queued', label: 'Queued' },
  { id: 'resolving_inputs', label: 'Resolving inputs' },
  { id: 'generating_code', label: 'Generating code' },
  { id: 'generating_config', label: 'Generating config' },
  { id: 'validating', label: 'Validating' },
  { id: 'building_image', label: 'Building container' },
  { id: 'publishing_image', label: 'Publishing image' },
  { id: 'packaging', label: 'Packaging traceable source' },
  { id: 'done', label: 'Done' },
];

function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const BuildTimelineView: React.FC<BuildTimelineViewProps> = ({
  agentName,
  slug,
  revision,
  buildState,
  currentStage,
  completedStages,
  elapsedSeconds,
  reconnecting,
  builderMode,
  mockTransport,
  buildResult,
  buildError,
  midBuildQuestions,
  publication,
  hasPreviousBuild,
  onCancelBuild,
  onAnswerMidBuild,
  onRetryBuild,
  onEditSpec,
  onBackToReview,
  onBuildAnotherChange,
  onResetAgents,
  onDownloadZip,
}) => {
  const [midAnswer, setMidAnswer] = useState('');
  const [copiedUri, setCopiedUri] = useState(false);
  const [showDevDetails, setShowDevDetails] = useState(false);
  const [downloadingZip, setDownloadingZip] = useState(false);
  const [collapsedDirs, setCollapsedDirs] = useState<Record<string, boolean>>({});

  const isActive = buildState === 'streaming' || buildState === 'cancelling';
  const isDurable = builderMode === 'mock' && mockTransport === 'durable';
  const safeSlug = slug || 'custom-agent';
  const fileTree = getBackendFileTree(safeSlug);

  const groupedTree = useMemo(() => {
    const rootFiles: Array<{ name: string; description: string }> = [];
    const folderMap = new Map<string, Array<{ name: string; description: string }>>();

    for (const entry of fileTree) {
      const slashIdx = entry.path.indexOf('/');
      if (slashIdx === -1) {
        rootFiles.push({ name: entry.path, description: entry.description });
      } else {
        const dir = entry.path.slice(0, slashIdx);
        const fileName = entry.path.slice(slashIdx + 1);
        const list = folderMap.get(dir) ?? [];
        list.push({ name: fileName, description: entry.description });
        folderMap.set(dir, list);
      }
    }

    return {
      rootFiles,
      folders: Array.from(folderMap.entries()).map(([name, files]) => ({ name, files })),
    };
  }, [fileTree]);

  const toggleDir = (dir: string) => {
    setCollapsedDirs((prev) => ({ ...prev, [dir]: !prev[dir] }));
  };

  const handleDownloadClick = async (e: React.MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    if (downloadingZip) return;
    setDownloadingZip(true);
    try {
      await onDownloadZip();
    } finally {
      setDownloadingZip(false);
    }
  };

  const copyImageUri = async () => {
    if (!buildResult?.imageUri) return;
    try {
      await navigator.clipboard.writeText(buildResult.imageUri);
      setCopiedUri(true);
      setTimeout(() => setCopiedUri(false), 1600);
    } catch {
      setCopiedUri(false);
    }
  };

  return (
    <main
      className={`build-view ${isActive ? 'build-view--active' : ''}`}
      aria-live="polite"
      aria-label="Agent build progress"
    >
      <div className="build-container">
        <div className="build-status-bar">
          <div>
            <h1>{agentName || 'Agent Build'}</h1>
            <p className="field-hint">
              {buildState === 'ready'
                ? `Revision ${revision} container image ready`
                : buildState === 'cancelling'
                  ? 'Cancelling build… awaiting confirmation'
                  : buildState === 'cancelled'
                    ? 'Build cancelled'
                    : buildState === 'timeout'
                      ? 'Build stream timed out'
                      : buildState === 'failed'
                        ? 'Build did not complete'
                        : buildState === 'needs_input'
                          ? 'Additional input required to continue build'
                          : 'Building headless Python agent container image'}
            </p>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
            <button type="button" className="btn btn--sm" onClick={onBackToReview}>
              <ArrowLeftIcon size={14} />
              <span>Back to review</span>
            </button>
            <span className="chip mono tabular">Elapsed {formatDuration(elapsedSeconds)}</span>
            {(buildState === 'streaming' || buildState === 'cancelling') && (
              <button
                type="button"
                className="btn btn--danger btn--sm"
                disabled={buildState === 'cancelling'}
                onClick={onCancelBuild}
              >
                {buildState === 'cancelling' ? 'Cancelling…' : 'Cancel build'}
              </button>
            )}
          </div>
        </div>

        {/* Reconnecting notice (never looks like a failure) */}
        {reconnecting && (
          <div className="notice-box" role="status">
            <div className="spinner" aria-hidden="true" />
            <span>Reconnecting… resuming stream from last received event cursor.</span>
          </div>
        )}

        {/* Reassurance & 2-minute tab hint */}
        {isActive && (
          <div className="notice-box">
            <span>
              Container builds can take up to 20 minutes while dependencies resolve and layers
              compile.{' '}
              {elapsedSeconds >= 120
                ? isDurable
                  ? 'This durable build continues on the server—closing this tab is safe.'
                  : 'Keep this tab open until the stream completes.'
                : isDurable
                  ? 'Durable mode active: build progress can resume cleanly if interrupted.'
                  : 'Keep this tab open while the build stream is active.'}
            </span>
          </div>
        )}

        {/* Vertical Timeline */}
        <div className="timeline">
          {TIMELINE_STAGES.map((stage) => {
            const isDone =
              buildState === 'ready' ||
              completedStages.includes(stage.id) ||
              (currentStage === 'done' && stage.id === 'done');
            const isCurrent =
              isActive && !isDone && (currentStage === stage.id || (stage.id === 'queued' && !currentStage));

            return (
              <div
                key={stage.id}
                className={`timeline-step ${
                  isCurrent
                    ? 'timeline-step--active'
                    : isDone
                      ? 'timeline-step--done'
                      : 'timeline-step--pending'
                }`}
              >
                {isDone ? (
                  <span style={{ color: 'var(--color-success)', display: 'inline-flex' }}>
                    <CheckIcon size={16} />
                  </span>
                ) : isCurrent ? (
                  <span className="spinner" aria-hidden="true" />
                ) : (
                  <span
                    aria-hidden="true"
                    style={{
                      width: '14px',
                      height: '14px',
                      borderRadius: 'var(--radius-full)',
                      border: '1px solid var(--color-border-strong)',
                      display: 'inline-block',
                    }}
                  />
                )}
                <span style={{ fontWeight: isCurrent ? 600 : 400 }}>{stage.label}</span>
              </div>
            );
          })}
        </div>

        {/* Mid-build needs_input */}
        {buildState === 'needs_input' && (
          <div className="spec-card">
            <h2 className="spec-card-title">Clarification needed during build</h2>
            <p className="spec-card-subtitle">{buildResult?.message}</p>
            <ul style={{ margin: '0 0 var(--space-2) var(--space-4)', padding: 0 }}>
              {midBuildQuestions.map((q) => (
                <li key={q} style={{ marginBottom: '4px' }}>
                  {q}
                </li>
              ))}
            </ul>
            <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
              <input
                type="text"
                className="input"
                placeholder="Provide answers to continue..."
                value={midAnswer}
                onChange={(e) => setMidAnswer(e.target.value)}
              />
              <button
                type="button"
                className="btn btn--primary"
                disabled={!midAnswer.trim()}
                onClick={() => {
                  onAnswerMidBuild(midAnswer);
                  setMidAnswer('');
                }}
              >
                Continue build
              </button>
            </div>
          </div>
        )}

        {/* Cancelled / Timeout / Failed */}
        {(buildState === 'failed' || buildState === 'timeout' || buildState === 'cancelled') && (
          <div className="spec-card">
            <div className="spec-card-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
                <AlertIcon size={18} />
                <h2 className="spec-card-title">
                  {buildState === 'cancelled'
                    ? 'Build cancelled'
                    : buildState === 'timeout'
                      ? 'Build timed out'
                      : 'Build failed'}
                </h2>
              </div>
              {hasPreviousBuild && (
                <span className="chip chip--success">Previous revision remains available</span>
              )}
            </div>

            <p>{buildError?.message || buildResult?.message || 'The build was interrupted.'}</p>

            {buildError && (
              <div>
                <button
                  type="button"
                  className="btn btn--ghost btn--sm"
                  onClick={() => setShowDevDetails((s) => !s)}
                >
                  {showDevDetails ? 'Hide details for developers' : 'Details for developers'}
                </button>
                {showDevDetails && (
                  <pre className="code-block" style={{ marginTop: 'var(--space-2)' }}>
                    {JSON.stringify(buildError, null, 2)}
                  </pre>
                )}
              </div>
            )}

            <div style={{ display: 'flex', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
              <button type="button" className="btn btn--primary" onClick={onRetryBuild}>
                Try again
              </button>
              <button type="button" className="btn" onClick={onEditSpec}>
                Edit specification
              </button>
            </div>
          </div>
        )}

        {/* Ready Success Deliverables */}
        {buildState === 'ready' && buildResult && (
          <>
            <div className="spec-card spec-card--flash">
              <div className="spec-card-header">
                <div>
                  <h2 className="spec-card-title">
                    Container deliverable ready · Revision {revision}
                  </h2>
                  <p className="spec-card-subtitle">{buildResult.message}</p>
                </div>
                <span className="chip chip--success">built</span>
              </div>

              <div className="deliverable-grid">
                {/* Primary Container Image Card */}
                <div className="item-row">
                  <div className="item-row-top">
                    <span className="field-label">Primary deliverable · Container image</span>
                    <button type="button" className="btn btn--sm" onClick={copyImageUri}>
                      <CopyIcon size={13} />
                      <span>{copiedUri ? 'Copied' : 'Copy URI'}</span>
                    </button>
                  </div>
                  <div className="mono" style={{ fontSize: 'var(--text-sm)', wordBreak: 'break-all' }}>
                    {buildResult.imageUri}
                  </div>
                  <div className="field-hint mono">Digest: {buildResult.digest}</div>
                </div>

                {/* Traceability & Publication */}
                <div className="item-row">
                  <span className="field-label">Traceable source &amp; publication</span>
                  <div className="field-hint">
                    Source publication status: <strong className="mono">{publication.status}</strong>
                  </div>
                  {buildResult.downloadUrl ? (
                    <div style={{ marginTop: 'var(--space-1)' }}>
                      <a
                        href={buildResult.downloadUrl}
                        download={buildResult.zipFile ?? `${safeSlug}.zip`}
                        className="btn btn--sm"
                        style={{ textDecoration: 'none' }}
                        onClick={handleDownloadClick}
                      >
                        <DownloadIcon size={14} />
                        <span>{downloadingZip ? 'Preparing ZIP...' : 'Download source (ZIP)'}</span>
                      </a>
                    </div>
                  ) : (
                    <span className="field-hint">No source ZIP link returned by builder.</span>
                  )}
                </div>
              </div>

              {/* Backend-only Visual File Tree Preview */}
              <div>
                <div className="field-label" style={{ marginBottom: 'var(--space-2)' }}>
                  Packaged Python backend structure
                </div>
                <div className="file-tree" role="tree" aria-label="Packaged Python backend structure">
                  <div className="file-tree-root">
                    <span className="file-tree-icon file-tree-icon--folder">
                      <FolderIcon size={15} />
                    </span>
                    <span className="mono file-tree-folder-name">{safeSlug}/</span>
                  </div>

                  <div className="file-tree-children" role="group">
                    {groupedTree.rootFiles.map((file) => (
                      <div key={file.name} className="file-tree-row" role="treeitem">
                        <div className="file-tree-name-cell">
                          <span className="file-tree-icon file-tree-icon--file">
                            <FileTextIcon size={14} />
                          </span>
                          <span className="mono file-tree-file-name">{file.name}</span>
                        </div>
                        <span className="file-tree-desc">{file.description}</span>
                      </div>
                    ))}

                    {groupedTree.folders.map((folder) => {
                      const isCollapsed = Boolean(collapsedDirs[folder.name]);
                      return (
                        <div key={folder.name} className="file-tree-folder-block" role="treeitem" aria-expanded={!isCollapsed}>
                          <button
                            type="button"
                            className="file-tree-folder-toggle"
                            onClick={() => toggleDir(folder.name)}
                          >
                            <ChevronIcon size={13} rotated={isCollapsed} />
                            <span className="file-tree-icon file-tree-icon--folder">
                              <FolderIcon size={15} />
                            </span>
                            <span className="mono file-tree-folder-name">{folder.name}/</span>
                            <span className="file-tree-count tabular">
                              {folder.files.length} {folder.files.length === 1 ? 'file' : 'files'}
                            </span>
                          </button>

                          {!isCollapsed && (
                            <div className="file-tree-children" role="group">
                              {folder.files.map((file) => (
                                <div key={`${folder.name}/${file.name}`} className="file-tree-row" role="treeitem">
                                  <div className="file-tree-name-cell">
                                    <span className="file-tree-icon file-tree-icon--file">
                                      <FileTextIcon size={14} />
                                    </span>
                                    <span className="mono file-tree-file-name">{file.name}</span>
                                  </div>
                                  <span className="file-tree-desc">{file.description}</span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Next Lifecycle Pillar Hand-offs (Disabled per spec) */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: 'var(--space-3)',
                  paddingTop: 'var(--space-2)',
                  borderTop: '1px solid var(--color-divider)',
                }}
              >
                <div style={{ display: 'flex', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
                  <span className="tooltip-wrap" title="Available in a later release">
                    <button
                      type="button"
                      className="btn"
                      disabled
                      title="Available in a later release"
                    >
                      Test in playground
                    </button>
                  </span>
                  <span className="tooltip-wrap" title="Available in a later release">
                    <button
                      type="button"
                      className="btn"
                      disabled
                      title="Available in a later release"
                    >
                      Submit for review
                    </button>
                  </span>
                </div>

                <div style={{ display: 'flex', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
                  <button type="button" className="btn" onClick={onResetAgents}>
                    Back to agents
                  </button>
                  <button type="button" className="btn btn--primary" onClick={onBuildAnotherChange}>
                    <BoxIcon size={15} />
                    <span>Build another change</span>
                  </button>
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </main>
  );
};
