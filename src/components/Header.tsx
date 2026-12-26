import {
  AlertTriangle,
  Layers,
  LayoutGrid,
  Loader2,
  Minus,
  Plus,
  RefreshCw,
  Sparkles,
  Upload,
  WifiOff,
} from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';
import type { SyncStatus, TabKey } from '../types';
import { relativeTime } from '../lib/format';
import { formatVersionLabel } from '../lib/sheet';

const MIN_COLUMNS = 5;
const MAX_COLUMNS = 8;

interface HeaderProps {
  tab: TabKey;
  onTabChange: (tab: TabKey) => void;
  status: SyncStatus;
  versionLabel: string | null;
  lastChecked: string | null;
  deckTotal: number;
  cardCount: number;
  tokenCount: number;
  error: string | null;
  onRefresh: () => void;
  onOpenImport?: () => void;
  columns: number;
  onColumnsChange: (value: number) => void;
  showColumns?: boolean;
  toolbar?: ReactNode;
}

function statusCopy(status: SyncStatus, versionLabel: string | null): { title: string; detail: string } {
  switch (status) {
    case 'checking':
      return { title: 'Checking for updates', detail: versionLabel ? 'Comparing P1…' : 'Connecting to Google Sheets…' };
    case 'updating':
      return { title: 'Updating archive', detail: 'Downloading N:P…' };
    case 'offline':
      return { title: 'Offline copy', detail: versionLabel ? `Saved ${formatVersionLabel(versionLabel)}` : 'Using saved data' };
    case 'error':
      return { title: 'Connection error', detail: 'No saved copy available' };
    default:
      return {
        title: 'Archive synced',
        detail: versionLabel ? `Updated ${formatVersionLabel(versionLabel)}` : 'Data is current',
      };
  }
}

export function Header({
  tab,
  onTabChange,
  status,
  versionLabel,
  lastChecked,
  deckTotal,
  cardCount,
  tokenCount,
  error,
  onRefresh,
  onOpenImport,
  columns,
  onColumnsChange,
  showColumns = true,
  toolbar,
}: HeaderProps) {
  const copy = statusCopy(status, versionLabel);
  const busy = status === 'checking' || status === 'updating';
  const StatusIcon =
    status === 'offline' ? WifiOff : status === 'error' ? AlertTriangle : null;

  const headerRef = useRef<HTMLElement | null>(null);

  // Publish the real height of the sticky header (incl. the integrated filter
  // toolbar) as --header-h so sticky panels below it (e.g. the deck panel) can
  // stop right underneath it instead of sliding under it while scrolling.
  useEffect(() => {
    const header = headerRef.current;
    if (!header) return;
    const update = () => {
      document.documentElement.style.setProperty('--header-h', `${header.offsetHeight}px`);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(header);
    return () => observer.disconnect();
  }, []);

  return (
    <header className="topbar" ref={headerRef}>
      <div className="topbar-inner">
        <div className="brand">
          <div className="logo-mark" aria-hidden="true">
            <Layers size={21} />
            <span className="logo-spark">✦</span>
          </div>
          <div className="brand-copy">
            <h1>Ai-Chan Deck Building</h1>
            <p>Card archive · deck builder</p>
          </div>
        </div>

        <nav className="main-tabs" aria-label="Main navigation">
          <button
            type="button"
            className={tab === 'builder' ? 'is-active' : ''}
            onClick={() => onTabChange('builder')}
          >
            <LayoutGrid size={16} />
            Builder
            <span className="tab-count">{cardCount}</span>
          </button>
          <button
            type="button"
            className={tab === 'deck' ? 'is-active' : ''}
            onClick={() => onTabChange('deck')}
          >
            <Layers size={16} />
            Deck
            <span className="tab-count">{deckTotal}</span>
          </button>
          <button
            type="button"
            className={tab === 'tokens' ? 'is-active' : ''}
            onClick={() => onTabChange('tokens')}
          >
            <Sparkles size={16} />
            Token
            <span className="tab-count">{tokenCount}</span>
          </button>
        </nav>

        <div className="topbar-actions">
          {showColumns && (
            <div className="grid-size-control" title="Card grid columns">
              <span className="grid-size-label">Columns</span>
              <div className="grid-size-stepper">
                <button
                  type="button"
                  onClick={() => onColumnsChange(Math.max(MIN_COLUMNS, columns - 1))}
                  disabled={columns <= MIN_COLUMNS}
                  aria-label="Show fewer columns"
                >
                  <Minus size={11} />
                </button>
                <span>{columns}</span>
                <button
                  type="button"
                  onClick={() => onColumnsChange(Math.min(MAX_COLUMNS, columns + 1))}
                  disabled={columns >= MAX_COLUMNS}
                  aria-label="Show more columns"
                >
                  <Plus size={11} />
                </button>
              </div>
            </div>
          )}

          <div
            className={`sync-pill status-${status}`}
            title={error ?? `${copy.title}. Last checked ${relativeTime(lastChecked)}.`}
          >
            <span className="sync-indicator">
              {busy ? (
                <Loader2 size={14} className="spin" />
              ) : StatusIcon ? (
                <StatusIcon size={14} />
              ) : (
                <span className="sync-dot" />
              )}
            </span>
            <span className="sync-copy">
              <span className="sync-title">{copy.title}</span>
              <span className="sync-detail">{copy.detail}</span>
            </span>
          </div>

          {onOpenImport && (
            <button
              type="button"
              className="icon-button import-button"
              onClick={onOpenImport}
              title="Import a deck code"
              aria-label="Import a deck code"
            >
              <Upload size={17} />
            </button>
          )}

          <button
            type="button"
            className="icon-button refresh-button"
            onClick={onRefresh}
            disabled={busy}
            title="Check P1 and refresh if needed"
            aria-label="Check for sheet updates"
          >
            <RefreshCw size={17} className={busy ? 'spin' : ''} />
          </button>
        </div>
      </div>

      {toolbar && <div className="topbar-filter">{toolbar}</div>}
    </header>
  );
}
