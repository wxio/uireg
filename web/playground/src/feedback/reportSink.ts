// Upload and local download sink for playground feedback reports.
//
// Posts report.md to POST /api/feedback and each part (recording.json and
// screenshot PNGs) to POST /api/feedback/part?report=<name>&name=<file>.
// Provides a flat-file local download fallback when the server is absent
// or refuses the save.

import type { FeedbackKind, FeedbackRecording } from './recording';
import {
  renderReport,
  reportBaseName,
  serializeRecording,
  type ScreenshotReportMeta,
} from './report';
import { textsOf, type ShotEdit } from './shotEdit';
import type { CaptureMode } from './windowShot';

/** Endpoint that creates a new report folder and writes report.md. */
export const FEEDBACK_URL = '/api/feedback';

/** Endpoint that uploads one validated part file into a report folder. */
export const FEEDBACK_PART_URL = '/api/feedback/part';

/** Part filename for the serialized state-change recording. */
export const RECORDING_FILE = 'recording.json';

/** One captured screenshot held in memory during a feedback session. */
export interface CapturedShot {
  readonly id: string;
  readonly at: number;
  readonly mode: CaptureMode;
  readonly width: number;
  readonly height: number;
  readonly scale: number;
  readonly png: Blob;
  readonly caption: string;
  readonly edit?: ShotEdit;
  readonly editedPng?: Blob;
}

/** Link mapping for one screenshot inside a report folder. */
export interface ShotFilePlan {
  readonly link: string;
  readonly original?: string;
}

/** Error thrown when POST /api/feedback fails to create the report. */
export class NotSavedError extends Error {
  readonly status?: number;

  constructor(message: string, status?: number) {
    super(message);
    this.name = 'NotSavedError';
    this.status = status;
  }
}

/** One part file that failed to upload after report.md succeeded. */
export interface NotSent {
  readonly name: string;
  readonly reason: string;
}

/** Result returned by saveFeedback or downloadFeedback. */
export type Saved =
  | {
      readonly where: 'server';
      readonly name: string;
      readonly path: string;
      readonly parts: string;
      readonly shots: number;
      readonly notSent?: readonly NotSent[];
    }
  | {
      readonly where: 'download';
      readonly baseName: string;
      readonly files: readonly string[];
    };

/** Inputs to saveFeedback and downloadFeedback. */
export interface SaveFeedbackOptions {
  readonly title: string;
  readonly kind: FeedbackKind;
  readonly description: string;
  readonly recording: FeedbackRecording;
  readonly shots: readonly CapturedShot[];
  readonly now?: Date;
}

/** Injectable network and download dependencies for tests. */
export interface SinkDeps {
  readonly fetch?: typeof fetch;
  readonly download?: (blob: Blob, filename: string) => void;
  readonly apiBase?: string;
}

/** Map each captured screenshot to its report filename and optional original filename. */
export function shotFiles(shots: readonly CapturedShot[]): ShotFilePlan[] {
  return shots.map((shot, idx) => {
    const n = idx + 1;
    if (shot.editedPng !== undefined) {
      return {
        link: `shot-${n}-edited.png`,
        original: `shot-${n}.png`,
      };
    }
    return {
      link: `shot-${n}.png`,
    };
  });
}

function triggerBrowserDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.append(a);
  try {
    a.click();
  } finally {
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}

/** Default browser implementations of fetch and local file download. */
export function browserSinkDeps(): Required<Pick<SinkDeps, 'fetch' | 'download'>> {
  return {
    fetch: (...args) => globalThis.fetch(...args),
    download: triggerBrowserDownload,
  };
}

async function readErrorMessage(res: Response): Promise<string> {
  try {
    const text = (await res.text()).trim();
    if (text.length > 0) {
      try {
        const parsed = JSON.parse(text) as { error?: unknown; message?: unknown };
        if (typeof parsed.error === 'string' && parsed.error.length > 0) {
          return parsed.error;
        }
        if (typeof parsed.message === 'string' && parsed.message.length > 0) {
          return parsed.message;
        }
      } catch {
        // Plain-text error body.
      }
      return text;
    }
  } catch {
    // Ignore body read failures.
  }
  return `HTTP ${res.status}`;
}

interface ServerSavedResponse {
  name?: unknown;
  path?: unknown;
  parts?: unknown;
}

/**
 * Save a feedback report to the playground server, then upload recording.json
 * and each screenshot PNG as parts. Throws NotSavedError if the initial
 * report POST fails; reports any per-part upload failures in `notSent`.
 */
export async function saveFeedback(
  opts: SaveFeedbackOptions,
  deps: SinkDeps = {},
): Promise<Extract<Saved, { where: 'server' }>> {
  const defaults = browserSinkDeps();
  const fetchFn = deps.fetch ?? defaults.fetch;
  const apiBase = (deps.apiBase ?? '').replace(/\/$/, '');

  const plans = shotFiles(opts.shots);
  const screenshots: ScreenshotReportMeta[] = opts.shots.map((shot, i) => ({
    mode: shot.mode,
    caption: shot.caption,
    link: plans[i].link,
    original: plans[i].original,
    texts: textsOf(shot.edit),
  }));

  const markdown = renderReport({
    title: opts.title,
    kind: opts.kind,
    description: opts.description,
    recording: opts.recording,
    screenshots,
  });

  const partNames: string[] = [RECORDING_FILE];
  const partPayloads: Array<{ name: string; contentType: string; body: BodyInit }> = [
    {
      name: RECORDING_FILE,
      contentType: 'application/json',
      body: serializeRecording(opts.recording),
    },
  ];

  opts.shots.forEach((shot, i) => {
    const n = i + 1;
    const origName = `shot-${n}.png`;
    partNames.push(origName);
    partPayloads.push({
      name: origName,
      contentType: 'image/png',
      body: shot.png,
    });
    if (shot.editedPng !== undefined) {
      const editedName = `shot-${n}-edited.png`;
      partNames.push(editedName);
      partPayloads.push({
        name: editedName,
        contentType: 'image/png',
        body: shot.editedPng,
      });
    }
  });

  let reportRes: Response;
  try {
    reportRes = await fetchFn(`${apiBase}${FEEDBACK_URL}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: opts.title,
        kind: opts.kind,
        markdown,
        partNames,
      }),
    });
  } catch (err) {
    throw new NotSavedError(
      `could not reach ${FEEDBACK_URL}: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  if (!reportRes.ok) {
    const detail = await readErrorMessage(reportRes);
    throw new NotSavedError(
      `POST ${FEEDBACK_URL} failed (${reportRes.status}): ${detail}`,
      reportRes.status,
    );
  }

  let saved: ServerSavedResponse;
  try {
    saved = (await reportRes.json()) as ServerSavedResponse;
  } catch {
    throw new NotSavedError(`POST ${FEEDBACK_URL} returned invalid JSON`, reportRes.status);
  }

  if (
    typeof saved.name !== 'string' ||
    saved.name.length === 0 ||
    typeof saved.path !== 'string' ||
    saved.path.length === 0 ||
    typeof saved.parts !== 'string'
  ) {
    throw new NotSavedError(`POST ${FEEDBACK_URL} returned an incomplete response`, reportRes.status);
  }

  const notSent: NotSent[] = [];
  for (const part of partPayloads) {
    const url =
      `${apiBase}${FEEDBACK_PART_URL}` +
      `?report=${encodeURIComponent(saved.name)}&name=${encodeURIComponent(part.name)}`;
    try {
      const res = await fetchFn(url, {
        method: 'POST',
        headers: { 'Content-Type': part.contentType },
        body: part.body,
      });
      if (!res.ok) {
        const detail = await readErrorMessage(res);
        notSent.push({ name: part.name, reason: `HTTP ${res.status}: ${detail}` });
      }
    } catch (err) {
      notSent.push({
        name: part.name,
        reason: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return {
    where: 'server',
    name: saved.name,
    path: saved.path,
    parts: saved.parts,
    shots: opts.shots.length,
    ...(notSent.length > 0 ? { notSent } : {}),
  };
}

/**
 * Download the feedback report, recording JSON, and every screenshot PNG
 * as flat local files.
 */
export function downloadFeedback(
  opts: SaveFeedbackOptions,
  deps: SinkDeps = {},
): Extract<Saved, { where: 'download' }> {
  const download = deps.download ?? browserSinkDeps().download;
  const baseName = reportBaseName(opts.title, opts.now ?? new Date());
  const plans = shotFiles(opts.shots);

  const screenshots: ScreenshotReportMeta[] = opts.shots.map((shot, i) => ({
    mode: shot.mode,
    caption: shot.caption,
    link: `${baseName}.${plans[i].link}`,
    original: plans[i].original ? `${baseName}.${plans[i].original}` : undefined,
    texts: textsOf(shot.edit),
  }));

  const markdown = renderReport({
    title: opts.title,
    kind: opts.kind,
    description: opts.description,
    recording: opts.recording,
    screenshots,
  });

  const files: string[] = [];

  const mdFile = `${baseName}.md`;
  download(new Blob([markdown], { type: 'text/markdown;charset=utf-8' }), mdFile);
  files.push(mdFile);

  const recFile = `${baseName}.${RECORDING_FILE}`;
  download(
    new Blob([serializeRecording(opts.recording)], { type: 'application/json' }),
    recFile,
  );
  files.push(recFile);

  opts.shots.forEach((shot, i) => {
    const n = i + 1;
    const origFile = `${baseName}.shot-${n}.png`;
    download(shot.png, origFile);
    files.push(origFile);
    if (shot.editedPng !== undefined) {
      const editedFile = `${baseName}.shot-${n}-edited.png`;
      download(shot.editedPng, editedFile);
      files.push(editedFile);
    }
  });

  return {
    where: 'download',
    baseName,
    files,
  };
}
