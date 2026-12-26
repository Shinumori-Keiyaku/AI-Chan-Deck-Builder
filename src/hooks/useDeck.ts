import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Card } from '../types';

const STORAGE_KEY = 'deckforge.deck.v1';

interface StoredDeck {
  schema: 1;
  counts: Record<string, number>;
  names?: Record<string, string>;
}

function loadDeckCounts(): Record<number, number> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};

    const parsed = JSON.parse(raw) as Partial<StoredDeck>;
    if (parsed.schema !== 1 || !parsed.counts || typeof parsed.counts !== 'object') {
      return {};
    }

    const counts: Record<number, number> = {};
    for (const [id, count] of Object.entries(parsed.counts)) {
      const numericId = Number(id);
      const numericCount = Number(count);
      if (Number.isInteger(numericId) && numericCount > 0) {
        counts[numericId] = Math.min(3, Math.floor(numericCount));
      }
    }
    return counts;
  } catch {
    return {};
  }
}

function saveDeckCounts(counts: Record<number, number>, cards: Card[]): void {
  try {
    const cardById = new Map(cards.map((card) => [card.id, card]));
    const names: Record<string, string> = {};
    for (const id of Object.keys(counts)) {
      const card = cardById.get(Number(id));
      if (card) names[id] = card.name;
    }

    const payload: StoredDeck = {
      schema: 1,
      counts: Object.fromEntries(
        Object.entries(counts).filter(([, count]) => count > 0),
      ),
      names,
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Storage can be disabled or full.
  }
}

export interface DeckCardEntry {
  card: Card;
  count: number;
}

export interface AddCardResult {
  ok: boolean;
  message?: string;
  /** Deck size after a successful add. */
  total?: number;
}

const SAVE_DEBOUNCE_MS = 400;

export function useDeck(cards: Card[] | undefined) {
  const [counts, setCounts] = useState<Record<number, number>>(() => loadDeckCounts());

  // Mirror of `counts` that is always up to date, so every mutator below can be
  // referentially stable (no `counts` dependency). That keeps the memoized card
  // grid from re-rendering every tile on each +/- click.
  const countsRef = useRef(counts);
  const cardsRef = useRef(cards);
  cardsRef.current = cards;

  const update = useCallback(
    (producer: (previous: Record<number, number>) => Record<number, number>) => {
      const next = producer(countsRef.current);
      if (next === countsRef.current) return;
      countsRef.current = next;
      setCounts(next);
    },
    [],
  );

  useEffect(() => {
    if (!cards || cards.length === 0) return;
    const availableIds = new Set(cards.map((card) => card.id));
    update((previous) => {
      let changed = false;
      const next: Record<number, number> = {};
      for (const [id, count] of Object.entries(previous)) {
        if (availableIds.has(Number(id))) {
          next[Number(id)] = count;
        } else {
          changed = true;
        }
      }
      return changed ? next : previous;
    });
  }, [cards, update]);

  // Persisting serialises the deck and builds a lookup over every card, so keep
  // it out of the click handler: debounce it, and flush when the page goes away.
  useEffect(() => {
    const flush = () => saveDeckCounts(countsRef.current, cardsRef.current ?? []);
    const timer = window.setTimeout(flush, SAVE_DEBOUNCE_MS);

    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', flush);

    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', flush);
    };
  }, [counts, cards]);

  const cardById = useMemo(
    () => new Map((cards ?? []).map((card) => [card.id, card])),
    [cards],
  );

  const deckCards = useMemo<DeckCardEntry[]>(() => {
    return Object.entries(counts)
      .map(([id, count]) => {
        const card = cardById.get(Number(id));
        return card ? { card, count } : null;
      })
      .filter((entry): entry is DeckCardEntry => Boolean(entry))
      .sort((a, b) => a.card.id - b.card.id);
  }, [cardById, counts]);

  const total = useMemo(
    () => deckCards.reduce((sum, entry) => sum + entry.count, 0),
    [deckCards],
  );

  const unique = deckCards.length;

  const typeCounts = useMemo(() => {
    const result: Record<string, number> = {};
    for (const entry of deckCards) {
      result[entry.card.type] = (result[entry.card.type] ?? 0) + entry.count;
    }
    return result;
  }, [deckCards]);

  const getCount = useCallback(
    (cardId: number) => counts[cardId] ?? 0,
    [counts],
  );

  const addCard = useCallback(
    (card: Card): AddCardResult => {
      if (card.isToken) {
        return { ok: false, message: 'Token cards cannot be added to a deck.' };
      }

      if ((countsRef.current[card.id] ?? 0) >= 3) {
        return { ok: false, message: 'Maximum 3 copies of a card.' };
      }

      update((previous) => {
        const current = previous[card.id] ?? 0;
        if (current >= 3) return previous;
        return { ...previous, [card.id]: current + 1 };
      });

      const nextTotal = Object.values(countsRef.current).reduce((sum, count) => sum + count, 0);
      return { ok: true, total: nextTotal };
    },
    [update],
  );

  const increment = addCard;

  const decrement = useCallback((card: Card) => {
    update((previous) => {
      const current = previous[card.id] ?? 0;
      if (current === 0) return previous;
      if (current <= 1) {
        const next = { ...previous };
        delete next[card.id];
        return next;
      }
      return { ...previous, [card.id]: current - 1 };
    });
  }, [update]);

  const removeCard = useCallback((card: Card) => {
    update((previous) => {
      if (!(card.id in previous)) return previous;
      const next = { ...previous };
      delete next[card.id];
      return next;
    });
  }, [update]);

  const setCardCount = useCallback((card: Card, value: number) => {
    const nextValue = Math.max(0, Math.min(3, Math.floor(value)));
    update((previous) => {
      if (nextValue === 0) {
        if (!(card.id in previous)) return previous;
        const next = { ...previous };
        delete next[card.id];
        return next;
      }
      if (previous[card.id] === nextValue) return previous;
      return { ...previous, [card.id]: nextValue };
    });
  }, [update]);

  const clearDeck = useCallback(() => update(() => ({})), [update]);

  const replaceDeck = useCallback((nextCounts: Record<number, number>) => {
    const cleaned: Record<number, number> = {};
    for (const [id, count] of Object.entries(nextCounts)) {
      const numericId = Number(id);
      if (Number.isInteger(numericId) && count > 0) {
        cleaned[numericId] = Math.min(3, Math.floor(count));
      }
    }
    update(() => cleaned);
  }, [update]);

  // Keep a referentially stable API object so that memoized consumers
  // (e.g. the memoized CardTile grid) are not re-rendered when unrelated
  // App state (selection, tab, …) changes.
  return useMemo(
    () => ({
      counts,
      deckCards,
      total,
      unique,
      typeCounts,
      getCount,
      addCard,
      increment,
      decrement,
      removeCard,
      setCardCount,
      clearDeck,
      replaceDeck,
    }),
    [
      counts,
      deckCards,
      total,
      unique,
      typeCounts,
      getCount,
      addCard,
      increment,
      decrement,
      removeCard,
      setCardCount,
      clearDeck,
      replaceDeck,
    ],
  );
}
