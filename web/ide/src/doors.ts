// The three doors of 002 section 2: how a component is born in the
// builder.
//
//   - **blank**: GET ./v1/scaffold.json — the scaffold's sample,
//     rendered server-side by the same templates `uireg new` writes,
//     so the builder's blank and the CLI's are one sample.
//   - **fork**: the bundled examples' sources, built into the page at
//     build time. A published package carries the **built** members —
//     component.js, component.css, the ADL, the manifest — and no
//     src/, so there is no source to fetch back from the registry;
//     the fork door forks the sources this repository ships instead.
//     The day a package carries src/, this door reads the registry.
//   - **paste**: a directory dropped onto the page. The traversal
//     walks the DataTransfer's entries; fileSetFromEntries is the
//     pure half, which keeps the editable kinds and drops the rest.

import type { FileSet } from './vfs';

// The bundled example sources, as text, at build time. The paths
// reach the repository's example/ tree from web/ide/src; the fixture
// gate (test/fixture.test.ts) already ties the page to these files.
import datepickerIndex from '../../../example/datepicker/src/index.tsx?raw';
import datepickerCss from '../../../example/datepicker/src/component.module.css?raw';
import datepickerAdl from '../../../example/datepicker/adl/ui_date.adl?raw';
import datepickerManifest from '../../../example/datepicker/uireg.json?raw';
import geolocIndex from '../../../example/geoloc/src/index.tsx?raw';
import geolocCss from '../../../example/geoloc/src/component.module.css?raw';
import geolocAdl from '../../../example/geoloc/adl/ui_cust_comp.adl?raw';
import geolocManifest from '../../../example/geoloc/uireg.json?raw';

/** What a door came to: a file set, or one loud sentence. */
export type DoorResult =
  | { kind: 'ok'; files: FileSet; opened: string }
  | { kind: 'failed'; message: string };

/** One fork the door offers: a bundled example's editable set. */
export interface Fork {
  /** The component's name, as uireg.json names it. */
  name: string;
  /** The door's label, as "fork ui_date.Date". */
  label: string;
  /** The editable set, in the shape the editor holds. */
  files: FileSet;
}

/** The bundled forks, in the door's order. */
export const forks: Fork[] = [
  {
    name: 'ui_date.Date',
    label: 'fork ui_date.Date',
    files: {
      'src/index.tsx': datepickerIndex,
      'src/component.module.css': datepickerCss,
      'adl/ui_date.adl': datepickerAdl,
      'uireg.json': datepickerManifest,
    },
  },
  {
    name: 'ui_cust_comp.Geoloc',
    label: 'fork ui_cust_comp.Geoloc',
    files: {
      'src/index.tsx': geolocIndex,
      'src/component.module.css': geolocCss,
      'adl/ui_cust_comp.adl': geolocAdl,
      'uireg.json': geolocManifest,
    },
  },
];

/** What the scaffold route answers on the wire. */
interface WireScaffold {
  name?: string;
  files?: Record<string, string>;
}

/**
 * The blank door: the scaffold's sample from the service. It never
 * throws; the service down, or a body that is not the shape, is a
 * failed result the door status shows.
 */
export async function blankDoor(fetchFn: typeof fetch = fetch): Promise<DoorResult> {
  try {
    const res = await fetchFn('./v1/scaffold.json');
    if (!res.ok) {
      const body = (await res.text()).trim();
      return {
        kind: 'failed',
        message: body !== '' ? body : `the scaffold route answered ${res.status}`,
      };
    }
    const data = (await res.json()) as WireScaffold;
    if (data.files === undefined || Object.keys(data.files).length === 0) {
      return { kind: 'failed', message: 'the scaffold route answered no files' };
    }
    return {
      kind: 'ok',
      files: { ...data.files },
      opened: `blank: ${data.name ?? 'the scaffold sample'}`,
    };
  } catch (e) {
    return { kind: 'failed', message: e instanceof Error ? e.message : String(e) };
  }
}

/** One file a traversal read: its path inside the drop, and its text. */
export interface PastedEntry {
  path: string;
  text: string;
}

/** The kinds the paste door keeps: what the editor edits and the
 * build consumes. Everything else in a dropped directory is noise —
 * node_modules, dist, locks. */
function editable(path: string): boolean {
  if (path === 'uireg.json') return true;
  if (path.startsWith('src/') && /\.(tsx|jsx|ts|css)$/.test(path)) return true;
  if (path.startsWith('adl/') && path.endsWith('.adl')) return true;
  return false;
}

/**
 * The paste door's pure half: the entries of a dropped directory,
 * mapped to the editable set. A single dropped directory's name is
 * stripped — a person drops `datepicker/`, and the set starts at
 * `src/` — and a member that is not editable lands in `skipped`.
 */
export function fileSetFromEntries(entries: PastedEntry[]): {
  files: FileSet;
  skipped: string[];
} {
  const files: FileSet = {};
  const skipped: string[] = [];
  // The one top-level directory, when every path shares it.
  const tops = new Set(entries.map((e) => e.path.split('/')[0] ?? ''));
  const strip =
    tops.size === 1 && entries.every((e) => e.path.includes('/'))
      ? [...tops][0].length + 1
      : 0;
  for (const entry of entries) {
    const path = entry.path.slice(strip);
    if (editable(path)) {
      files[path] = entry.text;
    } else {
      skipped.push(path);
    }
  }
  return { files, skipped };
}

/** One directory's reader, as webkitGetAsEntry's shapes carry it. */
interface DirReader {
  readEntries: (ok: (es: EntryLike[]) => void, fail: (e: unknown) => void) => void;
}

/** One FileSystemEntry, as the drop event's items answer it. The lib
 * types name the shapes; the traversal needs this slice of them. */
interface EntryLike {
  isFile: boolean;
  isDirectory: boolean;
  name: string;
  fullPath: string;
  file?: (ok: (f: File) => void, fail: (e: unknown) => void) => void;
  createReader?: () => DirReader;
}

/** One directory listing. readEntries answers in chunks; the loop
 * drains it. */
async function listAll(reader: DirReader): Promise<EntryLike[]> {
  const out: EntryLike[] = [];
  for (;;) {
    const chunk = await new Promise<EntryLike[]>((ok, fail) => reader.readEntries(ok, fail));
    if (chunk.length === 0) return out;
    out.push(...chunk);
  }
}

/** One entry's files, depth-first. */
async function walkEntry(entry: EntryLike, out: PastedEntry[]): Promise<void> {
  if (entry.isFile && entry.file !== undefined) {
    const f = await new Promise<File>((ok, fail) => entry.file?.(ok, fail));
    out.push({
      path: entry.fullPath.replace(/^\//, ''),
      text: await f.text(),
    });
    return;
  }
  if (entry.isDirectory && entry.createReader !== undefined) {
    for (const child of await listAll(entry.createReader())) {
      await walkEntry(child, out);
    }
  }
}

/**
 * The paste door's browser half: every file under what was dropped.
 * jsdom has no FileSystemEntry, so the tests drive
 * fileSetFromEntries and the hand pass drives this.
 */
export async function entriesFromDataTransfer(dt: DataTransfer): Promise<PastedEntry[]> {
  const out: PastedEntry[] = [];
  const entries: EntryLike[] = [];
  for (const item of Array.from(dt.items)) {
    const entry = (
      item as DataTransferItem & { webkitGetAsEntry?: () => EntryLike | null }
    ).webkitGetAsEntry?.();
    if (entry !== null && entry !== undefined) entries.push(entry);
  }
  for (const entry of entries) {
    await walkEntry(entry, out);
  }
  return out;
}
