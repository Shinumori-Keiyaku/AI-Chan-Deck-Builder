// Generates locally hosted WebP thumbnails for every card and token image.
//
// Usage:  npm run thumbs
//
// - Reads the card list from the same public Google Sheet the app uses.
// - Downloads each image, resizes to 400px wide, saves WebP (quality 75) to
//   public/thumbs/<card.code>.webp (Vite copies public/ into dist/ on build).
// - Existing files are skipped, so the script is safe to re-run.
// - Failures are written to scripts/thumbs-failed.log.
//
// NOTE: the sheet parsing below mirrors parseCard() in src/lib/sheet.ts and
// encodeBase35() in src/lib/deckCode.ts. Keep them in sync if those change.

import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const SHEET_ID = (process.env.VITE_SHEET_ID || '1TDHBWj79saP6by70vFLPOMoUwoLMxdX19eYfD6eJXSY').trim();
const SHEET_TAB = (process.env.VITE_SHEET_TAB || 'NewDataBase').trim();

const THUMB_WIDTH = 400;
const WEBP_QUALITY = 75;
const BATCH_SIZE = 5;
const MAX_ATTEMPTS = 3;
const RETRY_DELAY_MS = 1000;
const REQUEST_TIMEOUT_MS = 30_000;

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(rootDir, 'public', 'thumbs');
const failLogPath = path.join(rootDir, 'scripts', 'thumbs-failed.log');

const BASE35_ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXY';

function encodeBase35(value, width = 2) {
  let remainder = value;
  let result = '';
  do {
    result = BASE35_ALPHABET[remainder % 35] + result;
    remainder = Math.floor(remainder / 35);
  } while (remainder > 0);
  return result.padStart(width, '0');
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function fetchWithTimeout(url) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(url, { signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchSheetRows() {
  const params = new URLSearchParams({ tqx: 'out:json', sheet: SHEET_TAB, range: 'N:P' });
  const url = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?${params}`;
  const response = await fetchWithTimeout(url);
  if (!response.ok) throw new Error(`Sheet request failed: ${response.status} ${response.statusText}`);

  const text = await response.text();
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end < start) throw new Error('Unexpected response from Google Sheets.');

  const payload = JSON.parse(text.slice(start, end + 1));
  if (payload.status && payload.status !== 'ok') {
    throw new Error(`Google Sheets returned status "${payload.status}".`);
  }

  return (payload.table?.rows ?? []).map((row) =>
    (row.c ?? []).map((cell) => {
      if (!cell) return '';
      if (typeof cell.f === 'string' && cell.f.length > 0) return cell.f;
      if (cell.v === null || cell.v === undefined) return '';
      return String(cell.v);
    }),
  );
}

// Returns [{ code, name, url }] for every card (column N) and token (column O).
function extractImages(rows) {
  const entries = new Map();

  const add = (raw, rowIndex, isToken) => {
    if (!raw || !raw.trim()) return;
    const parts = raw.split('|');
    const name = (parts[0] ?? '').trim();
    const url = (parts[8] ?? '').trim();
    if (!name || !url) return;

    const id = rowIndex + 1;
    const code = isToken ? `T${encodeBase35(id, 2)}` : encodeBase35(id, 2);
    entries.set(code, { code, name, url });
  };

  rows.forEach((row, rowIndex) => {
    add(row[0], rowIndex, false);
    add(row[1], rowIndex, true);
  });

  return [...entries.values()];
}

async function downloadThumb(entry) {
  const target = path.join(outDir, `${entry.code}.webp`);
  let lastError;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    try {
      const response = await fetchWithTimeout(entry.url);
      if (!response.ok) throw new Error(`HTTP ${response.status} ${response.statusText}`);

      const input = Buffer.from(await response.arrayBuffer());
      const output = await sharp(input)
        .resize({ width: THUMB_WIDTH, withoutEnlargement: true })
        .webp({ quality: WEBP_QUALITY })
        .toBuffer();

      await writeFile(target, output);
      return;
    } catch (error) {
      lastError = error;
      if (attempt < MAX_ATTEMPTS) await sleep(RETRY_DELAY_MS * attempt);
    }
  }

  throw lastError;
}

async function main() {
  await mkdir(outDir, { recursive: true });

  console.log(`Reading card list from sheet "${SHEET_TAB}"...`);
  const entries = extractImages(await fetchSheetRows());
  const pending = entries.filter((entry) => !existsSync(path.join(outDir, `${entry.code}.webp`)));
  const skipped = entries.length - pending.length;

  console.log(`${entries.length} images found, ${skipped} already exist, ${pending.length} to download.`);

  const failures = [];
  let done = 0;

  for (let i = 0; i < pending.length; i += BATCH_SIZE) {
    const batch = pending.slice(i, i + BATCH_SIZE);
    await Promise.all(
      batch.map(async (entry) => {
        try {
          await downloadThumb(entry);
        } catch (error) {
          failures.push({ ...entry, reason: error instanceof Error ? error.message : String(error) });
        }
        done += 1;
        process.stdout.write(`\r${done}/${pending.length} processed`);
      }),
    );
  }
  if (pending.length > 0) process.stdout.write('\n');

  if (failures.length > 0) {
    const lines = failures.map((f) => `${f.code}\t${f.name}\t${f.url}\t${f.reason}`);
    await writeFile(failLogPath, `${lines.join('\n')}\n`, 'utf8');
    console.log(`${failures.length} failed. See ${path.relative(rootDir, failLogPath)}. Re-run to retry them.`);
  } else {
    console.log('No failures.');
    await writeFile(failLogPath, '', 'utf8');
  }

  console.log(`Done: ${pending.length - failures.length} created, ${skipped} skipped, ${failures.length} failed.`);
  if (failures.length > 0) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
