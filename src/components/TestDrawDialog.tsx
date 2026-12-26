import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Dices, Layers, RefreshCw, X } from 'lucide-react';
import type { Card } from '../types';
import type { DeckCardEntry } from '../hooks/useDeck';
import { DRAW_CATEGORIES, cardCost, probabilityAtLeastOne } from '../lib/deckStats';
import { CardArt } from './CardArt';

interface TestDrawDialogProps {
  entries: DeckCardEntry[];
  onClose: () => void;
}

interface DrawnCard {
  uid: string;
  card: Card;
}

const HAND_SIZE = 5;
const MAX_MULLIGAN = 3;

function shuffle<T>(items: T[]): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

function buildDeck(entries: DeckCardEntry[]): DrawnCard[] {
  const cards: DrawnCard[] = [];
  for (const { card, count } of entries) {
    for (let copy = 0; copy < count; copy += 1) {
      cards.push({ uid: `${card.id}-${copy}`, card });
    }
  }
  return cards;
}

function deal(entries: DeckCardEntry[]) {
  const library = shuffle(buildDeck(entries));
  return { hand: library.slice(0, HAND_SIZE), library: library.slice(HAND_SIZE) };
}

export function TestDrawDialog({ entries, onClose }: TestDrawDialogProps) {
  const deckSize = useMemo(() => entries.reduce((sum, entry) => sum + entry.count, 0), [entries]);
  const [state, setState] = useState(() => deal(entries));
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [mulliganUsed, setMulliganUsed] = useState(false);

  const { hand, library } = state;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [onClose]);

  const stats = useMemo(
    () =>
      DRAW_CATEGORIES.map((category) => {
        const inDeck = entries.reduce(
          (sum, entry) => sum + (category.test(entry.card) ? entry.count : 0),
          0,
        );
        const inHand = hand.filter((drawn) => category.test(drawn.card)).length;
        return {
          key: category.key,
          label: category.label,
          inHand,
          inDeck,
          chance: probabilityAtLeastOne(deckSize, inDeck, hand.length) * 100,
        };
      }),
    [entries, hand, deckSize],
  );

  const toggle = (uid: string) => {
    if (mulliganUsed) return;
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(uid)) next.delete(uid);
      else if (next.size < MAX_MULLIGAN) next.add(uid);
      return next;
    });
  };

  const mulligan = () => {
    if (selected.size === 0 || mulliganUsed) return;
    const replaced = hand.filter((drawn) => selected.has(drawn.uid));
    const incoming = library.slice(0, replaced.length);
    const rest = library.slice(replaced.length);
    let cursor = 0;
    const nextHand = hand.map((drawn) =>
      selected.has(drawn.uid) && cursor < incoming.length ? incoming[cursor++] : drawn,
    );
    // Returned cards go back into the library only after the new ones were drawn.
    setState({ hand: nextHand, library: shuffle([...rest, ...replaced]) });
    setSelected(new Set());
    setMulliganUsed(true);
  };

  const drawOne = () => {
    if (library.length === 0) return;
    setState({ hand: [...hand, library[0]], library: library.slice(1) });
  };

  const newHand = () => {
    setState(deal(entries));
    setSelected(new Set());
    setMulliganUsed(false);
  };

  return createPortal(
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="modal test-draw-modal" role="dialog" aria-modal="true" aria-label="Test draw">
        <button type="button" className="modal-close" onClick={onClose} aria-label="Close test draw">
          <X size={19} />
        </button>

        <div className="test-draw-header">
          <div className="test-draw-title">
            <span className="eyebrow">Test draw</span>
            <h2>Hand</h2>
          </div>
          <div className="test-draw-stats" aria-label="Draw probabilities">
            {stats.map((stat) => (
              <div key={stat.key} className="test-draw-stat">
                <span className="test-draw-stat-label">{stat.label}</span>
                <strong>{stat.chance.toFixed(0)}%</strong>
              </div>
            ))}
          </div>
          <p className="test-draw-note">
            Percentages show the chance of drawing at least one such card in a hand of {hand.length}.
          </p>
        </div>

        <div className="test-draw-hand">
          {hand.map((drawn) => {
            const isSelected = selected.has(drawn.uid);
            return (
              <button
                key={drawn.uid}
                type="button"
                className={`test-draw-card ${isSelected ? 'is-selected' : ''}`}
                onClick={() => toggle(drawn.uid)}
                aria-pressed={isSelected}
                aria-label={`${drawn.card.name}, cost ${cardCost(drawn.card)}`}
                title={drawn.card.name}
              >
                <CardArt card={drawn.card} className="test-draw-art" eager />
                <span className="test-draw-card-cost">{cardCost(drawn.card)}</span>
                {isSelected && <span className="test-draw-card-mark">Mulligan</span>}
              </button>
            );
          })}
        </div>

        <div className="test-draw-footer">
          <button type="button" className="ghost-button" onClick={newHand}>
            <RefreshCw size={15} />
            New hand
          </button>
          <span className="test-draw-hint">
            {mulliganUsed
              ? 'Mulligan used'
              : `Select up to ${MAX_MULLIGAN} cards to mulligan (${selected.size}/${MAX_MULLIGAN})`}
          </span>
          <div className="test-draw-footer-actions">
            <button
              type="button"
              className="ghost-button"
              onClick={mulligan}
              disabled={selected.size === 0 || mulliganUsed}
            >
              <Layers size={15} />
              Mulligan
            </button>
            <button type="button" className="primary-button" onClick={drawOne} disabled={library.length === 0}>
              <Dices size={15} />
              Draw
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
