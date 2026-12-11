import React, { useEffect, useState } from 'react';
import type { ClarifyingCard } from '../state/studioStore';
import { CheckIcon } from './Icons';

interface ClarifyCardProps {
  cards: ClarifyingCard[];
  onSelectOption: (cardId: string, option: string) => void;
  onChangeCustom: (cardId: string, text: string) => void;
  onSubmit: (useRecommended?: boolean) => void;
}

/** One question at a time, each with a recommended answer and a free-text escape hatch. */
export const ClarifyCard: React.FC<ClarifyCardProps> = ({ cards, onSelectOption, onChangeCustom, onSubmit }) => {
  const [idx, setIdx] = useState(0);
  const batchKey = cards.map((c) => c.id).join(',');
  useEffect(() => setIdx(0), [batchKey]);

  const card = cards[idx];
  if (!card) return null;
  const isLast = idx === cards.length - 1;
  const answered = card.customText.trim().length > 0 || card.selected.length > 0;

  const next = () => (isLast ? onSubmit(false) : setIdx((i) => i + 1));

  const pick = (label: string) => {
    onSelectOption(card.id, label);
    // Single-choice questions advance on their own, like a quick survey.
    if (!card.multiSelect && !isLast) setTimeout(() => setIdx((i) => Math.min(cards.length - 1, i + 1)), 180);
  };

  return (
    <div className="clarify-card" role="region" aria-label={`Question ${idx + 1} of ${cards.length}`}>
      <div className="clarify-top">
        <div className="clarify-progress" aria-hidden="true">
          {cards.map((c, i) => (
            <span
              key={c.id}
              className={i === idx ? 'clarify-bar clarify-bar--active' : i < idx ? 'clarify-bar clarify-bar--done' : 'clarify-bar'}
            />
          ))}
        </div>
        <span className="clarify-count tabular">
          {idx + 1} of {cards.length}
        </span>
      </div>

      <h3 className="clarify-question">{card.question}</h3>
      <p className="clarify-hint">
        {card.hint}
        {card.multiSelect && card.options.length > 0 ? ' Choose any that apply.' : ''}
      </p>

      {card.options.length > 0 && (
        <div
          className="clarify-options"
          role={card.multiSelect ? 'group' : 'radiogroup'}
          aria-label={card.question}
        >
          {card.options.map((opt, i) => {
            const selected = card.selected.includes(opt.label) && !(!card.multiSelect && card.customText.trim());
            return (
              <button
                key={opt.label}
                type="button"
                role={card.multiSelect ? 'checkbox' : 'radio'}
                aria-checked={selected}
                className={selected ? 'clarify-option clarify-option--selected' : 'clarify-option'}
                onClick={() => pick(opt.label)}
              >
                <span className={card.multiSelect ? 'clarify-check clarify-check--box' : 'clarify-check'} aria-hidden="true">
                  {selected && <CheckIcon size={12} />}
                </span>
                <span className="clarify-option-text">
                  <span className="clarify-option-label">
                    {opt.label}
                    {i === card.recommendedIndex && <span className="recommended-tag">Recommended</span>}
                  </span>
                  {opt.detail && <span className="clarify-option-detail">{opt.detail}</span>}
                </span>
              </button>
            );
          })}
        </div>
      )}

      <input
        type="text"
        className="clarify-custom"
        aria-label={`Your own answer to: ${card.question}`}
        placeholder={card.options.length > 0 ? 'Or type your own answer…' : 'Type your answer…'}
        value={card.customText}
        onChange={(e) => onChangeCustom(card.id, e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && card.customText.trim()) {
            e.preventDefault();
            next();
          }
        }}
      />

      <div className="clarify-footer">
        <button type="button" className="btn btn--ghost btn--sm" disabled={idx === 0} onClick={() => setIdx((i) => i - 1)}>
          Back
        </button>
        <div className="clarify-footer-right">
          <button type="button" className="btn btn--text btn--sm" onClick={() => onSubmit(true)}>
            Use recommended for all
          </button>
          <button type="button" className="btn btn--primary btn--pill btn--sm" onClick={next}>
            {isLast ? 'Draft specification' : answered ? 'Next' : 'Skip'}
          </button>
        </div>
      </div>
    </div>
  );
};
