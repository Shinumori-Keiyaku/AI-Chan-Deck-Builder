import type { Card } from '../types';

/** Total mana cost of a card (regular + gold), matching the "Cost" filter. */
export function cardCost(card: Card): number {
  return card.normalCost + card.goldCost;
}

/** Cost buckets used by the cost curve: ≤1, 2, 3, 4, 5+. */
export const COST_BUCKETS = ['≤1', '2', '3', '4', '5+'] as const;

export function costBucketIndex(card: Card): number {
  const cost = cardCost(card);
  if (cost <= 1) return 0;
  if (cost >= 5) return 4;
  return cost - 1;
}

export type DrawCategoryKey = 'cost1' | 'cost2' | 'cost3plus' | 'units';

export const DRAW_CATEGORIES: {
  key: DrawCategoryKey;
  label: string;
  test: (card: Card) => boolean;
}[] = [
  { key: 'cost1', label: 'Cost 1', test: (card) => cardCost(card) <= 1 },
  { key: 'cost2', label: 'Cost 2', test: (card) => cardCost(card) === 2 },
  { key: 'cost3plus', label: 'Cost 3+', test: (card) => cardCost(card) >= 3 },
  { key: 'units', label: 'Units', test: (card) => card.type === 'unit' },
];

/**
 * Hypergeometric probability of drawing at least one "success" card
 * when drawing `drawn` cards from a deck of `deckSize` holding `successes` of them.
 */
export function probabilityAtLeastOne(deckSize: number, successes: number, drawn: number): number {
  if (successes <= 0 || drawn <= 0 || deckSize <= 0) return 0;
  const n = Math.min(drawn, deckSize);
  if (deckSize - successes < n) return 1;
  let missAll = 1;
  for (let i = 0; i < n; i += 1) {
    missAll *= (deckSize - successes - i) / (deckSize - i);
  }
  return 1 - missAll;
}
