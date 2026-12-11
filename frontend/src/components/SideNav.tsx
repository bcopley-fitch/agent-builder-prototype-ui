import React from 'react';
import type { ThemeMode } from '../state/studioStore';
import {
  BeakerIcon,
  BrandSparkIcon,
  CodeIcon,
  GridIcon,
  MenuIcon,
  MoonIcon,
  PlusIcon,
  PulseIcon,
  RocketIcon,
  ScaleIcon,
  ShieldIcon,
  SunIcon,
} from './Icons';

interface SideNavProps {
  collapsed: boolean;
  theme: ThemeMode;
  builderMode: 'http' | 'mock';
  mockTransport: 'stream' | 'durable';
  developerOpen: boolean;
  onToggleCollapsed: () => void;
  onNewAgent: () => void;
  onOpenHub: () => void;
  onToggleTheme: () => void;
  onToggleDeveloper: () => void;
}

const LATER = 'Available in a later release';

/** Left rail: Build is the only live pillar; the rest are visible but disabled. */
export const SideNav: React.FC<SideNavProps> = ({
  collapsed,
  theme,
  builderMode,
  mockTransport,
  developerOpen,
  onToggleCollapsed,
  onNewAgent,
  onOpenHub,
  onToggleTheme,
  onToggleDeveloper,
}) => {
  const pillars = [
    { label: 'Test', icon: <BeakerIcon /> },
    { label: 'Deploy', icon: <RocketIcon /> },
    { label: 'Monitor', icon: <PulseIcon /> },
    { label: 'Security', icon: <ShieldIcon /> },
    { label: 'Governance', icon: <ScaleIcon /> },
  ];
  const modeLabel =
    builderMode === 'http' ? 'Live simulator' : mockTransport === 'durable' ? 'Browser mock · durable' : 'Browser mock';

  return (
    <nav className={collapsed ? 'sidenav sidenav--collapsed' : 'sidenav'} aria-label="Studio navigation">
      <div className="sidenav-top">
        <button
          type="button"
          className="icon-btn"
          onClick={onToggleCollapsed}
          aria-label={collapsed ? 'Expand navigation' : 'Collapse navigation'}
          aria-expanded={!collapsed}
        >
          <MenuIcon />
        </button>
        <span className="sidenav-brand">
          <BrandSparkIcon size={20} />
          <span className="sidenav-label">Agent Studio</span>
        </span>
      </div>

      <button type="button" className="sidenav-new" onClick={onNewAgent} title="New agent">
        <PlusIcon size={18} />
        <span className="sidenav-label">New agent</span>
      </button>

      <div className="sidenav-group">
        <span className="sidenav-heading sidenav-label">Build</span>
        <button type="button" className="sidenav-item sidenav-item--active" aria-current="page" title="Agent builder">
          <BrandSparkIcon size={18} />
          <span className="sidenav-label">Agent builder</span>
        </button>
        <button type="button" className="sidenav-item" onClick={onOpenHub} title="Component Hub">
          <GridIcon />
          <span className="sidenav-label">Component Hub</span>
        </button>
      </div>

      <div className="sidenav-group">
        <span className="sidenav-heading sidenav-label">Lifecycle</span>
        {pillars.map((p) => (
          <button
            key={p.label}
            type="button"
            className="sidenav-item"
            disabled
            title={LATER}
            aria-label={`${p.label} (${LATER})`}
          >
            {p.icon}
            <span className="sidenav-label">{p.label}</span>
            <span className="sidenav-soon sidenav-label">Soon</span>
          </button>
        ))}
      </div>

      <div className="sidenav-bottom">
        <span className={builderMode === 'http' ? 'mode-pill mode-pill--live' : 'mode-pill'} title={modeLabel}>
          <span className="mode-dot" aria-hidden="true" />
          <span className="sidenav-label">{modeLabel}</span>
        </span>
        <button
          type="button"
          className={developerOpen ? 'sidenav-item sidenav-item--active' : 'sidenav-item'}
          onClick={onToggleDeveloper}
          aria-pressed={developerOpen}
          title="Developer"
        >
          <CodeIcon size={18} />
          <span className="sidenav-label">Developer</span>
        </button>
        <button
          type="button"
          className="sidenav-item"
          onClick={onToggleTheme}
          title={theme === 'dark' ? 'Light theme' : 'Dark theme'}
        >
          {theme === 'dark' ? <SunIcon size={18} /> : <MoonIcon size={18} />}
          <span className="sidenav-label">{theme === 'dark' ? 'Light theme' : 'Dark theme'}</span>
        </button>
      </div>
    </nav>
  );
};
