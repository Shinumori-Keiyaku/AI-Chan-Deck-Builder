import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Check, ClipboardList, Copy, Upload, X } from 'lucide-react';
import type { Card } from '../types';
import { generateDeckCode, parseDeckCode } from '../lib/deckCode';

type DeckCodeMode = 'generate' | 'import';

interface DeckCodeDialogProps {
  cards: Card[];
  counts: Record<number, number>;
  initialMode?: DeckCodeMode;
  onClose: () => void;
  onImport: (counts: Record<number, number>, warnings: string[]) => void;
}

export function DeckCodeDialog({
  cards,
  counts,
  initialMode = 'generate',
  onClose,
  onImport,
}: DeckCodeDialogProps) {
  const [mode, setMode] = useState<DeckCodeMode>(initialMode);
  const [importValue, setImportValue] = useState('');
  const [importErrors, setImportErrors] = useState<string[]>([]);
  const [importWarnings, setImportWarnings] = useState<string[]>([]);
  const [copied, setCopied] = useState(false);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const code = useMemo(() => generateDeckCode(cards, counts), [cards, counts]);
  const currentTotal = useMemo(
    () => Object.values(counts).reduce((sum, count) => sum + count, 0),
    [counts],
  );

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

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1800);
    return () => window.clearTimeout(timer);
  }, [copied]);

  useEffect(() => {
    if (mode === 'import') importInputRef.current?.focus();
  }, [mode]);

  const copyCode = async () => {
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
    } catch {
      setImportErrors(['Clipboard access was blocked by the browser. Select the code and copy it manually.']);
    }
  };

  const loadCode = () => {
    const result = parseDeckCode(importValue, cards);
    setImportErrors(result.errors);
    setImportWarnings(result.warnings);

    if (result.errors.length === 0) {
      onImport(result.counts, result.warnings);
      onClose();
    }
  };

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="modal code-modal" role="dialog" aria-modal="true" aria-label="Deck codes">
        <button type="button" className="modal-close" onClick={onClose} aria-label="Close deck code dialog">
          <X size={19} />
        </button>

        <div className="code-tabs" role="tablist" aria-label="Deck code actions">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'generate'}
            className={`code-tab ${mode === 'generate' ? 'is-active' : ''}`}
            onClick={() => setMode('generate')}
          >
            <ClipboardList size={15} />
            Generate
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'import'}
            className={`code-tab ${mode === 'import' ? 'is-active' : ''}`}
            onClick={() => setMode('import')}
          >
            <Upload size={15} />
            Import
          </button>
        </div>

        {mode === 'generate' ? (
          <section className="code-output-panel">
            <div className="code-output-heading">
              <span>Generated code</span>
            </div>
            <div className={`code-output ${code ? '' : 'is-empty'}`}>
              {code || 'Add cards to your deck to generate a code.'}
            </div>
            <div className="code-output-actions">
              <button type="button" className="primary-button" onClick={copyCode} disabled={!code}>
                {copied ? <Check size={15} /> : <Copy size={15} />}
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>
          </section>
        ) : (
          <section className="code-import-panel is-flush">
            <div className="code-import-heading">
              <div>
                <h3>Import a deck code</h3>
                <p>Paste a shared code to load its cards into the deck.</p>
              </div>
            </div>
            <div className="code-import-row">
              <input
                ref={importInputRef}
                type="text"
                value={importValue}
                onChange={(event) => {
                  setImportValue(event.target.value.toUpperCase());
                  setImportErrors([]);
                  setImportWarnings([]);
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') loadCode();
                }}
                placeholder="e.g. Z0510A1ZZB2ZZZ42"
                spellCheck={false}
                autoComplete="off"
                aria-label="Deck code to import"
              />
              <button type="button" className="primary-button" onClick={loadCode} disabled={!importValue.trim()}>
                <Upload size={15} />
                Import
              </button>
            </div>

            {currentTotal > 0 && (
              <p className="code-import-note">
                Importing replaces the current deck ({currentTotal}{' '}
                {currentTotal === 1 ? 'card' : 'cards'}).
              </p>
            )}

            {importErrors.length > 0 && (
              <div className="code-message is-error">
                <AlertTriangle size={14} />
                <div>
                  {importErrors.map((message) => (
                    <p key={message}>{message}</p>
                  ))}
                </div>
              </div>
            )}

            {importWarnings.length > 0 && (
              <div className="code-message is-warning">
                <AlertTriangle size={14} />
                <div>
                  {importWarnings.map((message) => (
                    <p key={message}>{message}</p>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
