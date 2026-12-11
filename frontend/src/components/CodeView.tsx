import React, { useState } from 'react';
import type { BuilderConfiguration } from '../builder/types';
import { CheckIcon, CopyIcon } from './Icons';

interface CodeViewProps {
  message: string;
  configuration: BuilderConfiguration;
}

type CodeTab = 'config' | 'prompt' | 'request';

/** "Get code" view: exactly what will be sent to the builder service. */
export const CodeView: React.FC<CodeViewProps> = ({ message, configuration }) => {
  const [tab, setTab] = useState<CodeTab>('config');
  const [copied, setCopied] = useState(false);

  const content =
    tab === 'config'
      ? JSON.stringify(configuration, null, 2)
      : tab === 'prompt'
        ? configuration.systemPrompt
        : JSON.stringify({ message }, null, 2);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    } catch {
      setCopied(false);
    }
  };

  const tabs: Array<{ id: CodeTab; label: string }> = [
    { id: 'config', label: 'configuration.json' },
    { id: 'prompt', label: 'Compiled system prompt' },
    { id: 'request', label: 'Request body' },
  ];

  return (
    <div className="code-view">
      <p className="code-view-intro">
        This is what the builder receives. The intent, workflow and Hub pins on the Specification tab are compiled into
        these service-defined fields.
      </p>
      <div className="code-panel">
        <div className="code-panel-header">
          <div className="code-tabs" role="tablist" aria-label="Compiled output">
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                className={tab === t.id ? 'code-tab code-tab--active' : 'code-tab'}
                onClick={() => setTab(t.id)}
              >
                {t.label}
              </button>
            ))}
          </div>
          <button type="button" className="btn btn--ghost btn--sm" onClick={copy}>
            {copied ? <CheckIcon size={14} /> : <CopyIcon size={14} />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
        </div>
        <pre className="code-panel-body" tabIndex={0}>
          <code>{content}</code>
        </pre>
      </div>
    </div>
  );
};
