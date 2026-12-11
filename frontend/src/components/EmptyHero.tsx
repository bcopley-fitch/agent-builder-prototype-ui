import React from 'react';
import type { StarterExample } from '../builder/fixtures';
import { Composer } from './Composer';
import { AlertIcon, BrandSparkIcon, DocIcon, PulseIcon, ScaleIcon } from './Icons';

interface EmptyHeroProps {
  starters: StarterExample[];
  busy: boolean;
  onSubmit: (text: string) => void;
  onApplyStarter: (starter: StarterExample) => void;
}

const STARTER_ICONS = [<DocIcon key="d" />, <AlertIcon key="a" size={18} />, <PulseIcon key="p" />, <ScaleIcon key="s" />];

/** First screen: one big prompt box and a gallery of examples. */
export const EmptyHero: React.FC<EmptyHeroProps> = ({ starters, busy, onSubmit, onApplyStarter }) => (
  <div className="hero">
    <div className="hero-inner">
      <div className="hero-mark" aria-hidden="true">
        <BrandSparkIcon size={36} />
      </div>
      <h2 className="hero-title">
        <span className="gradient-text">Build an agent</span> by describing it
      </h2>
      <p className="hero-subtitle">
        Say what it should do. Agent Studio asks only what it needs, drafts a specification you can edit, and builds a
        container image when you are ready.
      </p>

      <Composer
        id="initial-agent-prompt"
        label="Describe the agent you want to build"
        placeholder="e.g. An agent that summarizes credit reports into key metrics and risks for analysts"
        busy={busy}
        size="hero"
        submitLabel="Start building"
        footer={<span className="composer-hint">Short brief? You will get a few quick questions. Detailed brief? It drafts right away.</span>}
        onSubmit={onSubmit}
      />

      <div className="hero-examples">
        <h3 className="hero-examples-title">Start from an example</h3>
        <div className="starter-grid">
          {starters.map((starter, i) => (
            <button key={starter.id} type="button" className="starter-card" onClick={() => onApplyStarter(starter)}>
              <span className="starter-card-icon" aria-hidden="true">
                {STARTER_ICONS[i % STARTER_ICONS.length]}
              </span>
              <span className="starter-card-title">{starter.label}</span>
              <span className="starter-card-preview">{starter.prompt}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  </div>
);
