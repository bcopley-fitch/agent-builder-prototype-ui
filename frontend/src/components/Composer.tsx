import React, { useEffect, useRef, useState } from 'react';
import { SendIcon } from './Icons';

interface ComposerProps {
  id: string;
  label: string;
  placeholder: string;
  busy: boolean;
  size?: 'hero' | 'dock';
  submitLabel?: string;
  /** Optional externally supplied text (e.g. a clicked suggestion) to load into the box. */
  prefill?: { text: string; ts: number } | null;
  footer?: React.ReactNode;
  onSubmit: (text: string) => void;
}

/** Rounded prompt box: Enter sends, Shift+Enter adds a new line, grows with content. */
export const Composer: React.FC<ComposerProps> = ({
  id,
  label,
  placeholder,
  busy,
  size = 'dock',
  submitLabel = 'Send',
  prefill,
  footer,
  onSubmit,
}) => {
  const [value, setValue] = useState('');
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (prefill) {
      setValue(prefill.text);
      ref.current?.focus();
    }
  }, [prefill]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    const max = size === 'hero' ? 260 : 180;
    el.style.height = `${Math.min(max, el.scrollHeight)}px`;
  }, [value, size]);

  const send = () => {
    const text = value.trim();
    if (!text || busy) return;
    onSubmit(text);
    setValue('');
  };

  return (
    <form
      className={size === 'hero' ? 'composer composer--hero' : 'composer'}
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
    >
      <label htmlFor={id} className="visually-hidden">
        {label}
      </label>
      <textarea
        id={id}
        ref={ref}
        className="composer-input"
        rows={size === 'hero' ? 3 : 1}
        placeholder={placeholder}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            send();
          }
        }}
      />
      <div className="composer-row">
        <div className="composer-footer">{footer}</div>
        {size === 'hero' ? (
          <button type="submit" className="btn btn--primary btn--pill" disabled={!value.trim() || busy}>
            <span>{busy ? 'Thinking…' : submitLabel}</span>
            <SendIcon size={16} />
          </button>
        ) : (
          <button
            type="submit"
            className="send-btn"
            disabled={!value.trim() || busy}
            aria-label={submitLabel}
            title={`${submitLabel} (Enter)`}
          >
            <SendIcon size={18} />
          </button>
        )}
      </div>
    </form>
  );
};
