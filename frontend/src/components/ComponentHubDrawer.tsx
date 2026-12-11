import React, { useMemo, useState } from 'react';
import { HUB_CATALOG, type HubCatalogItem, type HubComponentType } from '../hub/catalog';
import { AlertIcon, CheckIcon, CloseIcon } from './Icons';

interface ComponentHubDrawerProps {
  open: boolean;
  selectedIds: string[];
  onClose: () => void;
  onSelectComponent: (item: HubCatalogItem, pinnedVersion: string) => void;
}

export const ComponentHubDrawer: React.FC<ComponentHubDrawerProps> = ({
  open,
  selectedIds,
  onClose,
  onSelectComponent,
}) => {
  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState<'all' | HubComponentType>('all');
  const [chosenVersions, setChosenVersions] = useState<Record<string, string>>({});

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return HUB_CATALOG.filter((item) => {
      if (filterType !== 'all' && item.type !== filterType) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.owner.toLowerCase().includes(q) ||
        item.id.toLowerCase().includes(q)
      );
    });
  }, [search, filterType]);

  const resolvedList = useMemo(() => {
    return HUB_CATALOG.filter((item) => selectedIds.includes(item.id)).map((item) => ({
      id: item.id,
      name: item.name,
      type: item.type,
      version: chosenVersions[item.id] ?? item.defaultVersion,
    }));
  }, [selectedIds, chosenVersions]);

  if (!open) return null;

  return (
    <div className="drawer-backdrop" role="dialog" aria-modal="true" aria-label="Component Hub (sample data)">
      <div className="drawer-panel">
        <div className="drawer-header">
          <div>
            <h2 className="spec-card-title">Component Hub (sample data)</h2>
            <p className="spec-card-subtitle">
              Selected components are pinned to an exact semantic version, never latest.
            </p>
          </div>
          <button type="button" className="btn btn--ghost btn--sm" onClick={onClose} aria-label="Close Component Hub">
            <CloseIcon />
          </button>
        </div>

        <div className="drawer-body">
          <div className="field">
            <label htmlFor="hub-search" className="field-label">
              Search components
            </label>
            <input
              id="hub-search"
              type="search"
              className="input"
              placeholder="Search tools, skills, helper agents, prompts..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <div className="filter-tabs" role="tablist" aria-label="Filter component type">
            {(['all', 'tool', 'skill', 'agent', 'prompt'] as const).map((t) => (
              <button
                key={t}
                type="button"
                role="tab"
                aria-selected={filterType === t}
                className={filterType === t ? 'filter-tab filter-tab--active' : 'filter-tab'}
                onClick={() => setFilterType(t)}
              >
                {t === 'all' ? 'All' : `${t[0].toUpperCase()}${t.slice(1)}s`}
              </button>
            ))}
          </div>

          {resolvedList.length > 0 && (
            <div className="spec-card">
              <div className="spec-card-title">Resolved at build</div>
              <div className="tag-list">
                {resolvedList.map((r) => (
                  <span key={r.id} className="scope-tag">
                    {r.id}@{r.version}
                  </span>
                ))}
              </div>
            </div>
          )}

          <div className="item-list">
            {filtered.map((item) => {
              const version = chosenVersions[item.id] ?? item.defaultVersion;
              const isSelected = selectedIds.includes(item.id);
              return (
                <div key={item.id} className="item-row">
                  <div className="item-row-top">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
                      <span className="chip">{item.type}</span>
                      <strong>{item.name}</strong>
                      {item.status === 'deprecated' && (
                        <span className="chip chip--warning">
                          <AlertIcon size={12} />
                          <span>Deprecated</span>
                        </span>
                      )}
                      {item.risk && (
                        <span
                          className={
                            item.risk === 'high'
                              ? 'chip chip--danger'
                              : item.risk === 'medium'
                                ? 'chip chip--warning'
                                : 'chip chip--success'
                          }
                        >
                          {item.risk} risk
                        </span>
                      )}
                    </div>
                    <span className="field-hint">{item.owner}</span>
                  </div>

                  <p className="field-hint">{item.description}</p>

                  {item.scopes && item.scopes.length > 0 && (
                    <div className="tag-list">
                      {item.scopes.map((sc) => (
                        <span key={sc} className="scope-tag">
                          {sc}
                        </span>
                      ))}
                    </div>
                  )}

                  {item.status === 'deprecated' && (
                    <div className="notice-box notice-box--warning">
                      <AlertIcon size={14} />
                      <span>
                        This component is deprecated by {item.owner}. Prefer active alternatives for new agents.
                      </span>
                    </div>
                  )}

                  <div className="item-row-top">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
                      <label htmlFor={`ver-${item.id}`} className="field-label">
                        Pinned version
                      </label>
                      <select
                        id={`ver-${item.id}`}
                        className="select"
                        style={{ width: 'auto' }}
                        value={version}
                        onChange={(e) =>
                          setChosenVersions((prev) => ({ ...prev, [item.id]: e.target.value }))
                        }
                      >
                        {item.versions.map((v) => (
                          <option key={v} value={v}>
                            {v}
                          </option>
                        ))}
                      </select>
                    </div>

                    <button
                      type="button"
                      className={isSelected ? 'btn btn--sm' : 'btn btn--primary btn--sm'}
                      onClick={() => onSelectComponent(item, version)}
                    >
                      {isSelected ? (
                        <>
                          <CheckIcon size={13} />
                          <span>Update pin (@{version})</span>
                        </>
                      ) : (
                        <span>Pin &amp; add @{version}</span>
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
