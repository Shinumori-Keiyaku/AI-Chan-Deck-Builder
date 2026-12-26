import type { Card, CardFilter, FilterField, FilterOperator } from '../types';

export const FILTER_FIELDS: FilterField[] = [
  'type',
  'group',
  'cost',
  'regular',
  'gold',
  'atk',
  'hp',
];

export const FILTER_OPERATORS: FilterOperator[] = ['=', '<', '<=', '>', '>='];

export const FILTER_FIELD_LABELS: Record<FilterField, string> = {
  type: 'Type',
  group: 'Group',
  cost: 'Cost',
  regular: 'Regular cost',
  gold: 'Gold cost',
  atk: 'ATK',
  hp: 'HP',
};

export const FILTER_OPERATOR_LABELS: Record<FilterOperator, string> = {
  '=': '=',
  '<': '<',
  '<=': '≤',
  '>': '>',
  '>=': '≥',
};

const TEXT_FIELDS = new Set<FilterField>(['type', 'group']);

export function isTextField(field: FilterField): boolean {
  return TEXT_FIELDS.has(field);
}

/**
 * Fields offered by the value picker. Type and group have their own dedicated
 * selects, so the value picker only needs the numeric fields.
 */
export const NUMERIC_FILTER_FIELDS: FilterField[] = FILTER_FIELDS.filter(
  (field) => !isTextField(field),
);

function normalizeText(value: string): string {
  return value.trim().toLowerCase();
}

function normalizeNumber(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const numeric = Number(trimmed);
  return Number.isFinite(numeric) ? numeric : null;
}

/** Builds a normalized filter, or null when the value is not valid for the field. */
export function createCardFilter(
  field: FilterField,
  operator: FilterOperator,
  rawValue: string,
): CardFilter | null {
  if (isTextField(field)) {
    const value = rawValue.trim();
    return value ? { field, operator: '=', value } : null;
  }

  const numeric = normalizeNumber(rawValue);
  if (numeric === null) return null;
  return { field, operator, value: String(numeric) };
}

/**
 * Parses a typed filter such as `cost:<2`, `type:unit`, or `group:"two words"`.
 * Field names and text values are case-insensitive.
 */
export function parseCardFilter(input: string): CardFilter | null {
  const match = input.trim().match(/^([a-zA-Z]+)\s*:\s*(.*)$/);
  if (!match) return null;

  const field = match[1].toLowerCase() as FilterField;
  if (!FILTER_FIELDS.includes(field)) return null;

  const rawValue = match[2].trim();

  if (isTextField(field)) {
    let value = rawValue;
    if (value.startsWith('"') || value.startsWith("'")) {
      const quote = value[0];
      const end = value.indexOf(quote, 1);
      if (end === -1) return null;
      value = value.slice(1, end);
    }
    return createCardFilter(field, '=', value);
  }

  const numeric = rawValue.match(/^(>=|<=|=|<|>)?\s*(-?\d+(?:\.\d+)?)$/);
  if (!numeric) return null;
  return createCardFilter(field, (numeric[1] as FilterOperator | undefined) ?? '=', numeric[2]);
}

/** Stable identity used to ignore duplicate filters. */
export function filterKey(filter: CardFilter): string {
  const value = isTextField(filter.field)
    ? normalizeText(filter.value)
    : String(normalizeNumber(filter.value) ?? filter.value);
  return `${filter.field}:${filter.operator}:${value}`;
}

export function areFiltersEqual(a: CardFilter, b: CardFilter): boolean {
  return filterKey(a) === filterKey(b);
}

export function formatCardFilter(filter: CardFilter): string {
  if (isTextField(filter.field)) {
    const value = /\s/.test(filter.value) ? `"${filter.value}"` : filter.value;
    return `${filter.field}:${value}`;
  }
  return `${filter.field}:${filter.operator}${filter.value}`;
}

export function cardValueForFilter(card: Card, field: FilterField): number {
  switch (field) {
    case 'cost':
      return card.normalCost + card.goldCost;
    case 'regular':
      return card.normalCost;
    case 'gold':
      return card.goldCost;
    case 'atk':
      return card.atk;
    case 'hp':
      return card.hp;
    default:
      return 0;
  }
}

function matchesNumericFilter(card: Card, filter: CardFilter): boolean {
  const target = Number(filter.value);
  if (!Number.isFinite(target)) return true;
  const value = cardValueForFilter(card, filter.field);

  switch (filter.operator) {
    case '=':
      return value === target;
    case '<':
      return value < target;
    case '<=':
      return value <= target;
    case '>':
      return value > target;
    case '>=':
      return value >= target;
    default:
      return true;
  }
}

/**
 * Applies the stacked filter rules:
 * - every field must match (AND)
 * - type and group filters match any value (OR)
 * - every filter on a numeric field must match (range support)
 */
export function matchesCardFilters(card: Card, filters: CardFilter[]): boolean {
  return compileCardFilters(filters)(card);
}

/**
 * Pre-processes the filter list once and returns a cheap per-card predicate.
 * Use this when testing many cards against the same filters so the Map/Set
 * bookkeeping is not rebuilt for every card (hot path of search/filter input).
 */
export function compileCardFilters(filters: CardFilter[]): (card: Card) => boolean {
  if (filters.length === 0) return () => true;

  const textFilters = new Map<FilterField, Set<string>>();
  const numericFilters: CardFilter[] = [];

  for (const filter of filters) {
    if (isTextField(filter.field)) {
      const values = textFilters.get(filter.field) ?? new Set<string>();
      values.add(normalizeText(filter.value));
      textFilters.set(filter.field, values);
    } else {
      numericFilters.push(filter);
    }
  }

  const textChecks = [...textFilters];

  return (card) => {
    for (const [field, values] of textChecks) {
      const cardValue = field === 'type' ? card.type : card.group;
      if (!values.has(normalizeText(cardValue))) return false;
    }

    for (const filter of numericFilters) {
      if (!matchesNumericFilter(card, filter)) return false;
    }
    return true;
  };
}
