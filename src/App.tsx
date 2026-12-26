import {
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import { ArrowUpRight, Layers, SearchX, Sparkles } from 'lucide-react';
import type {
  Card,
  CardFilter,
  SortDirection,
  SortKey,
  TabKey,
} from './types';
import { API_KEY, buildNameIndex, formatVersionLabel, searchTextForCard } from './lib/sheet';
import { areFiltersEqual, compileCardFilters } from './lib/cardFilters';
import { relativeTime } from './lib/format';
import { useSheetData } from './hooks/useSheetData';
import { useDeck, type DeckCardEntry } from './hooks/useDeck';
import { Header } from './components/Header';
import { Toolbar } from './components/Toolbar';
import { CardTile } from './components/CardTile';
import { DeckPanel } from './components/DeckPanel';
import { DeckView } from './components/DeckView';
import { CardDetail } from './components/CardDetail';
import { DeckCodeDialog } from './components/DeckCodeDialog';
import { ErrorState, LoadingState, OfflineBanner } from './components/DataState';
import { Toast, type ToastMessage } from './components/Toast';

const TYPE_ORDER = ['unit', 'support', 'building', 'field'];
const MAX_DECK_SIZE = 40;

function cardKey(card: Card): string {
  return `${card.isToken ? 't' : 'c'}-${card.id}`;
}

function typeRank(type: string): number {
  const index = TYPE_ORDER.indexOf(type);
  return index === -1 ? TYPE_ORDER.length : index;
}

interface FilterOptions {
  query: string;
  filters: CardFilter[];
  sort: SortKey;
  direction: SortDirection;
}

// Intl.Collator is far cheaper than String#localeCompare when sorting
// thousands of cards (localeCompare builds a collator on every call).
const collator = new Intl.Collator();

function filterAndSortCards(
  source: Card[],
  searchIndex: Map<number, string>,
  { query, filters, sort, direction }: FilterOptions,
): Card[] {
  const normalizedQuery = query.trim().toLowerCase();
  const matchesFilters = compileCardFilters(filters);

  const matched = source.filter((card) => {
    if (!matchesFilters(card)) return false;
    if (normalizedQuery && !searchIndex.get(card.id)?.includes(normalizedQuery)) return false;
    return true;
  });

  matched.sort((a, b) => {
    let comparison = 0;
    switch (sort) {
      case 'name':
        comparison = collator.compare(a.name, b.name);
        break;
      case 'group':
        comparison = collator.compare(a.group, b.group);
        break;
      case 'type':
        comparison = typeRank(a.type) - typeRank(b.type) || collator.compare(a.type, b.type);
        break;
      default:
        comparison = a.id - b.id;
    }
    if (comparison === 0) comparison = a.id - b.id;
    return direction === 'asc' ? comparison : -comparison;
  });

  return matched;
}

export default function App() {
  const { data, status, error, lastChecked, updateNotice, refresh } = useSheetData();
  const cards = useMemo(() => data?.cards ?? [], [data]);
  const tokens = useMemo(() => data?.tokens ?? [], [data]);
  const deck = useDeck(cards);
  const { addCard, decrement, removeCard, clearDeck, replaceDeck, getCount } = deck;

  const [tab, setTab] = useState<TabKey>('builder');
  const [query, setQuery] = useState('');
  const [filters, setFilters] = useState<CardFilter[]>([]);
  const [sort, setSort] = useState<SortKey>('id');
  const [direction, setDirection] = useState<SortDirection>('asc');
  // The toolbar controls update immediately; the (expensive) grid re-render
  // follows from deferred copies so typing / clicking is never blocked by it.
  const deferredQuery = useDeferredValue(query);
  const deferredFilters = useDeferredValue(filters);
  const deferredSort = useDeferredValue(sort);
  const deferredDirection = useDeferredValue(direction);
  const gridIsStale =
    deferredQuery !== query ||
    deferredFilters !== filters ||
    deferredSort !== sort ||
    deferredDirection !== direction;
  // Tab buttons highlight immediately; the (heavy) page content follows in a
  // time-sliced render so switching tabs never blocks the click.
  const contentTab = useDeferredValue(tab);
  const [gridColumns, setGridColumns] = useState(5);
  const [selection, setSelection] = useState<{ current: string; root: string } | null>(null);
  const [codeMode, setCodeMode] = useState<'generate' | 'import' | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastTimer = useRef<number | null>(null);

  const allCards = useMemo(() => [...cards, ...tokens], [cards, tokens]);
  const allCardsByKey = useMemo(
    () => new Map(allCards.map((card) => [cardKey(card), card])),
    [allCards],
  );
  const byName = useMemo(() => buildNameIndex(cards, tokens), [cards, tokens]);
  const searchIndex = useMemo(
    () => new Map(cards.map((card) => [card.id, searchTextForCard(card)])),
    [cards],
  );

  const groups = useMemo(
    () => [...new Set(cards.map((card) => card.group))].sort((a, b) => collator.compare(a, b)),
    [cards],
  );

  const filteredCards = useMemo(
    () =>
      filterAndSortCards(cards, searchIndex, {
        query: deferredQuery,
        filters: deferredFilters,
        sort: deferredSort,
        direction: deferredDirection,
      }),
    [cards, deferredQuery, deferredDirection, deferredFilters, searchIndex, deferredSort],
  );

  // Token + deck filtering only runs while their tab is active, to keep the
  // builder interaction snappy when the filters are not in use elsewhere.
  const tokenSearchIndex = useMemo(
    () =>
      contentTab === 'tokens'
        ? new Map(tokens.map((card) => [card.id, searchTextForCard(card)]))
        : new Map<number, string>(),
    [contentTab, tokens],
  );

  const filteredTokens = useMemo(() => {
    if (contentTab !== 'tokens') return tokens;
    return filterAndSortCards(tokens, tokenSearchIndex, {
      query: deferredQuery,
      filters: deferredFilters,
      sort: deferredSort,
      direction: deferredDirection,
    });
  }, [contentTab, tokens, tokenSearchIndex, deferredQuery, deferredDirection, deferredFilters, deferredSort]);

  // The virtual deck summary always shows every card in the deck; the toolbar
  // search and filters only apply to the builder and token grids. Sorting is
  // still honoured so the summary can be rearranged.
  const deckEntries = useMemo<DeckCardEntry[]>(() => {
    const byId = new Map(deck.deckCards.map((entry) => [entry.card.id, entry]));
    return filterAndSortCards(
      deck.deckCards.map((entry) => entry.card),
      new Map<number, string>(),
      { query: '', filters: [], sort, direction },
    )
      .map((card) => byId.get(card.id))
      .filter((entry): entry is DeckCardEntry => entry !== undefined);
  }, [deck.deckCards, sort, direction]);

  const selectedCard = selection ? allCardsByKey.get(selection.current) ?? null : null;
  const canGoBack = Boolean(selection && selection.current !== selection.root);
  const gridStyle = { '--card-columns': gridColumns } as CSSProperties;

  const showToast = useCallback((message: string, tone: ToastMessage['tone'] = 'info') => {
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    setToast({ id: Date.now(), message, tone });
    toastTimer.current = window.setTimeout(() => setToast(null), 2800);
  }, []);

  useEffect(() => {
    if (updateNotice) {
      showToast(updateNotice, 'success');
    }
  }, [updateNotice, showToast]);

  useEffect(() => {
    return () => {
      if (toastTimer.current) window.clearTimeout(toastTimer.current);
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const isTyping =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT' ||
        target?.isContentEditable;

      if (event.key === '/' && !isTyping) {
        event.preventDefault();
        document.getElementById('card-search')?.focus();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const openCard = useCallback((card: Card) => {
    const key = cardKey(card);
    setSelection({ current: key, root: key });
  }, []);

  const openDestination = useCallback((card: Card) => {
    const key = cardKey(card);
    setSelection((previous) => {
      if (!previous) return { current: key, root: key };
      return { ...previous, current: key };
    });
  }, []);

  const returnToRootCard = useCallback(() => {
    setSelection((previous) => (previous ? { ...previous, current: previous.root } : previous));
  }, []);

  // `addCard`/`decrement` are referentially stable, so handleAdd is too and the
  // memoized CardTiles only re-render when their own count changes.
  const handleAdd = useCallback(
    (card: Card) => {
      const result = addCard(card);
      if (!result.ok) {
        if (result.message) showToast(result.message, 'warning');
        return;
      }
      if (result.total === MAX_DECK_SIZE) {
        showToast('Deck reached 40 cards.', 'success');
      }
    },
    [addCard, showToast],
  );

  const deckTotal = deck.total;
  const handleClear = useCallback(() => {
    if (deckTotal === 0) return;
    if (!window.confirm('Clear every card from the current deck?')) return;
    clearDeck();
    showToast('Deck cleared.', 'info');
  }, [clearDeck, deckTotal, showToast]);

  const handleImport = useCallback(
    (nextCounts: Record<number, number>, warnings: string[]) => {
      replaceDeck(nextCounts);
      const importedTotal = Object.values(nextCounts).reduce((sum, count) => sum + count, 0);
      if (warnings.length > 0) {
        showToast(warnings[0], 'warning');
      } else {
        showToast(`Loaded ${importedTotal} cards from the deck code.`, 'success');
      }
    },
    [replaceDeck, showToast],
  );

  const resetFilters = useCallback(() => {
    setQuery('');
    setFilters([]);
    setSort('id');
    setDirection('asc');
  }, []);

  const addFilter = useCallback((filter: CardFilter) => {
    setFilters((previous) =>
      previous.some((existing) => areFiltersEqual(existing, filter))
        ? previous
        : [...previous, filter],
    );
  }, []);

  const removeFilter = useCallback((index: number) => {
    setFilters((previous) => previous.filter((_, filterIndex) => filterIndex !== index));
  }, []);

  const setFieldFilter = useCallback((field: 'type' | 'group', value: string) => {
    setFilters((previous) => {
      const others = previous.filter((existing) => existing.field !== field);
      if (!value) return others;
      const next: CardFilter = { field, operator: '=', value };
      return [...others, next];
    });
  }, []);

  const clearFilters = useCallback(() => setFilters([]), []);

  // The filter bar lives in the header and drives whichever section is active:
  // builder cards, tokens, or the deck. Types/groups therefore follow the active
  // tab so the picker offers values that exist on every page.
  const deckSourceCards = useMemo(
    () => deck.deckCards.map((entry) => entry.card),
    [deck.deckCards],
  );
  const activeSourceCards = useMemo(
    () => (tab === 'tokens' ? tokens : tab === 'deck' ? deckSourceCards : cards),
    [tab, tokens, deckSourceCards, cards],
  );
  const activeTypes = useMemo(() => {
    const unique = new Set(activeSourceCards.map((card) => card.type));
    return [...unique].sort((a, b) => {
      const rank = typeRank(a) - typeRank(b);
      return rank !== 0 ? rank : a.localeCompare(b);
    });
  }, [activeSourceCards]);
  const activeGroups = useMemo(
    () =>
      [...new Set(activeSourceCards.map((card) => card.group))].sort((a, b) =>
        a.localeCompare(b),
      ),
    [activeSourceCards],
  );

  const resultCount =
    tab === 'tokens'
      ? filteredTokens.length
      : tab === 'deck'
        ? deck.unique
        : filteredCards.length;
  const totalCount =
    tab === 'tokens' ? tokens.length : tab === 'deck' ? deck.unique : cards.length;
  const toolbarNoun = tab === 'tokens' ? 'token' : 'card';

  const hasData = Boolean(data);

  return (
    <div className="app-shell">
      <Header
        tab={tab}
        onTabChange={setTab}
        status={status}
        versionLabel={data?.versionLabel ?? null}
        lastChecked={lastChecked}
        deckTotal={deck.total}
        cardCount={cards.length}
        tokenCount={tokens.length}
        error={error}
        onRefresh={() => void refresh()}
        onOpenImport={() => setCodeMode('import')}
        columns={gridColumns}
        onColumnsChange={setGridColumns}
        showColumns={tab !== 'deck'}
        toolbar={
          // The deck tab always shows every card in the deck, so the search and
          // filter bar would be misleading there.
          tab === 'deck' ? undefined : (
            <Toolbar
              query={query}
              onSearchChange={setQuery}
              filters={filters}
              onAddFilter={addFilter}
              onFieldFilterChange={setFieldFilter}
              onRemoveFilter={removeFilter}
              onClearFilters={clearFilters}
              sort={sort}
              onSortChange={setSort}
              direction={direction}
              onDirectionChange={setDirection}
              types={activeTypes}
              groups={activeGroups}
              resultCount={resultCount}
              totalCount={totalCount}
              itemNoun={toolbarNoun}
              onReset={resetFilters}
            />
          )
        }
      />

      {!hasData && status === 'error' ? (
        <main className="app-container centered-state">
          <ErrorState message={error ?? 'Unknown error'} hasApiKey={Boolean(API_KEY)} onRetry={() => void refresh()} />
        </main>
      ) : !hasData ? (
        <main className="app-container centered-state">
          <LoadingState status={status} />
        </main>
      ) : (
        <>
          {status === 'offline' && error && (
            <div className="app-container">
              <OfflineBanner message={error} onRetry={() => void refresh()} />
            </div>
          )}

          <main className="app-container builder-page" hidden={contentTab !== 'builder'}>
              <div className="builder-layout">
                <section className="card-browser" aria-label="Card archive">
                  {filteredCards.length === 0 ? (
                    <div className="cards-empty">
                      <div className="empty-icon large">
                        <SearchX size={28} />
                      </div>
                      <h2>No cards match</h2>
                      <p>Try a different name, effect, group, or card type.</p>
                      <button type="button" className="ghost-button" onClick={resetFilters}>
                        Clear all filters
                      </button>
                    </div>
                  ) : (
                    <div className={gridIsStale ? 'card-grid is-stale' : 'card-grid'} style={gridStyle}>
                      {filteredCards.map((card) => (
                        <CardTile
                          key={card.id}
                          card={card}
                          count={getCount(card.id)}
                          onOpen={openCard}
                          onAdd={handleAdd}
                          onDecrement={decrement}
                        />
                      ))}
                    </div>
                  )}
                </section>

                <DeckPanel
                  entries={deck.deckCards}
                  total={deck.total}
                  unique={deck.unique}
                  onIncrement={handleAdd}
                  onDecrement={decrement}
                  onRemove={removeCard}
                  onClear={handleClear}
                  onOpenCode={() => setCodeMode('generate')}
                  onOpenImport={() => setCodeMode('import')}
                  onOpenCard={openCard}
                  onSwitchToDeck={() => setTab('deck')}
                />
              </div>
            </main>

            {contentTab === 'tokens' && (<main className="app-container token-page">
              <section className="token-heading">
                <div>
                  <span className="eyebrow">Token archive</span>
                  <h2>All tokens</h2>
                  <p>Tokens are created by effects and cannot be added to a deck.</p>
                </div>
                <span className="token-total">
                  {filteredTokens.length} {filteredTokens.length === 1 ? 'token' : 'tokens'}
                </span>
              </section>

              {tokens.length === 0 ? (
                <div className="cards-empty">
                  <div className="empty-icon large">
                    <Sparkles size={28} />
                  </div>
                  <h2>No tokens found</h2>
                  <p>The card database does not contain any token cards yet.</p>
                </div>
              ) : filteredTokens.length === 0 ? (
                <div className="cards-empty">
                  <div className="empty-icon large">
                    <SearchX size={28} />
                  </div>
                  <h2>No tokens match</h2>
                  <p>Try a different name, effect, group, or card type.</p>
                  <button type="button" className="ghost-button" onClick={resetFilters}>
                    Clear all filters
                  </button>
                </div>
              ) : (
                <div className="card-grid token-grid" style={gridStyle}>
                  {filteredTokens.map((card) => (
                    <CardTile
                      key={cardKey(card)}
                      card={card}
                      count={0}
                      onOpen={openCard}
                      onAdd={handleAdd}
                      onDecrement={decrement}
                    />
                  ))}
                </div>
              )}
            </main>)}

            {contentTab === 'deck' && (<main className="app-container deck-page">
              <DeckView
                entries={deckEntries}
                total={deck.total}
                unique={deck.unique}
                typeCounts={deck.typeCounts}
                onBackToBuilder={() => setTab('builder')}
                onOpenCode={() => setCodeMode('generate')}
                onOpenImport={() => setCodeMode('import')}
                onClear={handleClear}
                onIncrement={handleAdd}
                onDecrement={decrement}
                onOpenCard={openCard}
              />
            </main>)}

            <footer className="app-footer app-container">
            <span>
              <span className={`footer-dot status-${status}`} />
              Data cached locally · checked {relativeTime(lastChecked)}
            </span>
            <span>
              {cards.length} cards · {tokens.length} tokens · {groups.length} groups
            </span>
            <span>
              {data?.versionLabel ? `Sheet ${formatVersionLabel(data.versionLabel)}` : 'Local archive'} ·{' '}
              <a href="#builder" onClick={() => setTab('builder')}>
                Back to builder <ArrowUpRight size={12} />
              </a>
            </span>
          </footer>
        </>
      )}

      {tab === 'builder' && hasData && (
        <div className="mobile-deck-bar">
          <div className="mobile-deck-info">
            <span>Deck</span>
            <strong>
              {deck.total} / {MAX_DECK_SIZE}
            </strong>
          </div>
          <div className="mobile-deck-progress">
            <div
              className={deck.total > MAX_DECK_SIZE ? 'is-over' : ''}
              style={{ width: `${Math.min(100, (deck.total / MAX_DECK_SIZE) * 100)}%` }}
            />
          </div>
          <button type="button" onClick={() => setTab('deck')}>
            <Layers size={15} />
            View deck
          </button>
        </div>
      )}

      {selectedCard && (
        <CardDetail
          key={selection?.current}
          card={selectedCard}
          byName={byName}
          canGoBack={canGoBack}
          onClose={() => setSelection(null)}
          onBack={returnToRootCard}
          onOpenCard={openDestination}
        />
      )}

      {codeMode && (
        <DeckCodeDialog
          cards={cards}
          counts={deck.counts}
          initialMode={codeMode}
          onClose={() => setCodeMode(null)}
          onImport={handleImport}
        />
      )}

      {toast && <Toast toast={toast} onClose={() => setToast(null)} />}
    </div>
  );
}
