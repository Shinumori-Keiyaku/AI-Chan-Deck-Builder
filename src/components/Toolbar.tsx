import { useState, type FormEvent } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Plus,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import type {
  CardFilter,
  FilterField,
  FilterOperator,
  SortDirection,
  SortKey,
} from '../types';
import { titleCase } from '../lib/format';
import {
  FILTER_FIELD_LABELS,
  FILTER_OPERATORS,
  FILTER_OPERATOR_LABELS,
  NUMERIC_FILTER_FIELDS,
  createCardFilter,
  filterKey,
  formatCardFilter,
} from '../lib/cardFilters';

interface ToolbarProps {
  query: string;
  onSearchChange: (value: string) => void;
  filters: CardFilter[];
  onAddFilter: (filter: CardFilter) => void;
  onFieldFilterChange: (field: 'type' | 'group', value: string) => void;
  onRemoveFilter: (index: number) => void;
  onClearFilters: () => void;
  sort: SortKey;
  onSortChange: (value: SortKey) => void;
  direction: SortDirection;
  onDirectionChange: (value: SortDirection) => void;
  types: string[];
  groups: string[];
  resultCount: number;
  totalCount: number;
  itemNoun?: 'card' | 'token';
  onReset: () => void;
}

const SORT_LABELS: Record<SortKey, string> = {
  id: 'Card ID',
  name: 'Name',
  group: 'Group',
  type: 'Card type',
};

export function Toolbar({
  query,
  onSearchChange,
  filters,
  onAddFilter,
  onFieldFilterChange,
  onRemoveFilter,
  onClearFilters,
  sort,
  onSortChange,
  direction,
  onDirectionChange,
  types,
  groups,
  resultCount,
  totalCount,
  itemNoun = 'card',
  onReset,
}: ToolbarProps) {
  const [field, setField] = useState<FilterField>('cost');
  const [operator, setOperator] = useState<FilterOperator>('=');
  const [pickerValue, setPickerValue] = useState('');

  const selectedType = filters.find((filter) => filter.field === 'type')?.value ?? '';
  const selectedGroup = filters.find((filter) => filter.field === 'group')?.value ?? '';
  const pickerFilter = createCardFilter(field, operator, pickerValue);
  const hasFilters = filters.length > 0;
  const canReset = hasFilters || Boolean(query.trim());

  function handleFieldChange(nextField: FilterField) {
    setField(nextField);
    setOperator('=');
    setPickerValue('');
  }

  function handlePickerAdd(event?: FormEvent) {
    event?.preventDefault();
    const filter = createCardFilter(field, operator, pickerValue);
    if (!filter) return;
    onAddFilter(filter);
    setPickerValue('');
  }

  return (
    <section className="toolbar" aria-label="Card filters">
      <div className="toolbar-top">
        <form className="filter-builder" onSubmit={handlePickerAdd}>
          <div className="filter-value-section">
            <span className="filter-value-title">Type</span>
            <select
              className="filter-select filter-type-select"
              value={selectedType}
              onChange={(event) => onFieldFilterChange('type', event.target.value)}
              aria-label="Filter by card type"
            >
              <option value="">All</option>
              {types.map((type) => (
                <option value={type} key={type}>
                  {titleCase(type)}
                </option>
              ))}
            </select>
          </div>

          <div className="filter-value-section">
            <span className="filter-value-title">Group</span>
            <select
              className="filter-select filter-group-select"
              value={selectedGroup}
              onChange={(event) => onFieldFilterChange('group', event.target.value)}
              aria-label="Filter by group"
            >
              <option value="">All</option>
              {groups.map((group) => (
                <option value={group} key={group}>
                  {group}
                </option>
              ))}
            </select>
          </div>

          <div className="filter-value-section">
            <span className="filter-value-title">Value</span>
            <div className="filter-value-controls">
              <select
                className="filter-select filter-field-select"
                value={field}
                onChange={(event) => handleFieldChange(event.target.value as FilterField)}
                aria-label="Filter field"
              >
                {NUMERIC_FILTER_FIELDS.map((filterField) => (
                  <option value={filterField} key={filterField}>
                    {FILTER_FIELD_LABELS[filterField]}
                  </option>
                ))}
              </select>

              <select
                className="filter-select filter-operator-select"
                value={operator}
                onChange={(event) => setOperator(event.target.value as FilterOperator)}
                aria-label="Filter operator"
              >
                {FILTER_OPERATORS.map((filterOperator) => (
                  <option value={filterOperator} key={filterOperator}>
                    {FILTER_OPERATOR_LABELS[filterOperator]}
                  </option>
                ))}
              </select>
              <input
                className="filter-number-input"
                type="number"
                inputMode="numeric"
                value={pickerValue}
                onChange={(event) => setPickerValue(event.target.value)}
                placeholder="0"
                aria-label={`${FILTER_FIELD_LABELS[field]} filter value`}
              />

              <button type="submit" className="add-filter-button" disabled={!pickerFilter}>
                <Plus size={14} />
                Add filter
              </button>
            </div>
          </div>
        </form>

        <div className="toolbar-search">
          <label className="search-field">
            <Search size={18} />
            <input
              id="card-search"
              type="search"
              value={query}
              onChange={(event) => onSearchChange(event.target.value)}
              placeholder="Search names, effects, groups, destinations…"
              autoComplete="off"
            />
            {query && (
              <button
                type="button"
                className="search-clear"
                onClick={() => onSearchChange('')}
                aria-label="Clear search"
              >
                <X size={15} />
              </button>
            )}
            <kbd>/</kbd>
          </label>
        </div>

        <div className="toolbar-selects">
          <label className="select-field">
            <span>Sort</span>
            <select value={sort} onChange={(event) => onSortChange(event.target.value as SortKey)}>
              {(Object.keys(SORT_LABELS) as SortKey[]).map((key) => (
                <option value={key} key={key}>
                  {SORT_LABELS[key]}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            className="direction-button"
            onClick={() => onDirectionChange(direction === 'asc' ? 'desc' : 'asc')}
            title={`Sort ${direction === 'asc' ? 'descending' : 'ascending'}`}
            aria-label={`Sort ${direction === 'asc' ? 'descending' : 'ascending'}`}
          >
            {direction === 'asc' ? <ArrowUp size={17} /> : <ArrowDown size={17} />}
          </button>
        </div>
      </div>

      {hasFilters && (
        <div className="toolbar-bottom">
          <div className="active-filters" role="group" aria-label="Active filters">
            {filters.map((filter, index) => {
              const label = formatCardFilter(filter);
              return (
                <span className="filter-chip" key={filterKey(filter)}>
                  <span>{label}</span>
                  <button
                    type="button"
                    onClick={() => onRemoveFilter(index)}
                    aria-label={`Remove filter ${label}`}
                    title="Remove filter"
                  >
                    <X size={12} />
                  </button>
                </span>
              );
            })}
            <button type="button" className="clear-filters-button" onClick={onClearFilters}>
              Clear all
            </button>
          </div>

          <div className="results-summary">
            <span>
              <strong>{resultCount}</strong>
              {hasFilters || query.trim() ? ` of ${totalCount}` : ''}{' '}
              {resultCount === 1 ? itemNoun : `${itemNoun}s`}
            </span>
            {canReset && (
              <button type="button" className="reset-button" onClick={onReset}>
                <RotateCcw size={13} />
                Reset
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
