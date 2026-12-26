import { useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import type { Card } from '../types';
import { CardArt } from './CardArt';

interface DeckStackProps {
  card: Card;
  count: number;
  onOpen: (card: Card) => void;
  onAdd: (card: Card) => void;
  onDecrement: (card: Card) => void;
}

const MAX_COPIES = 3;

/**
 * One square slot of the virtual deck. The first copy sits upright in the
 * normal vertical position; the 2nd and 3rd copies unfold to the sides like
 * leaves. Hovering the card field reveals a − / count / + control.
 */
export function DeckStack({ card, count, onOpen, onAdd, onDecrement }: DeckStackProps) {
  const [open, setOpen] = useState(false);
  const copies = Math.max(1, Math.min(MAX_COPIES, count));

  return (
    <div
      className={`deck-stack ${open ? 'is-open' : ''}`}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={(event) => {
        const next = event.relatedTarget;
        if (!next || !event.currentTarget.contains(next as Node)) setOpen(false);
      }}
    >
      <div className="deck-stack-cards" aria-hidden="true">
        {Array.from({ length: copies }, (_, index) => (
          <div
            key={index}
            className="deck-stack-card"
            style={{
              transform: `translate(-50%, -50%) translateX(${index * -14}%) rotate(${index * -8}deg)`,
              zIndex: copies - index,
            }}
          >
            <CardArt card={card} className="deck-stack-art" eager={index === 0} />
          </div>
        ))}
      </div>

      <button
        type="button"
        className="deck-stack-hit"
        onClick={() => onOpen(card)}
        title={card.name}
        aria-label={`View ${card.name}`}
      />

      <div className="deck-stack-controls" role="group" aria-label={`${card.name} copies`}>
        <button
          type="button"
          onClick={() => onDecrement(card)}
          aria-label={`Remove one copy of ${card.name}`}
        >
          <Minus size={12} />
        </button>
        <span>{count}</span>
        <button
          type="button"
          onClick={() => onAdd(card)}
          disabled={count >= MAX_COPIES}
          aria-label={`Add one copy of ${card.name}`}
        >
          <Plus size={12} />
        </button>
      </div>
    </div>
  );
}
