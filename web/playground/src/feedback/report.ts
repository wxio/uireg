// Agent-ready Markdown report renderer and JSON recording serializer.
//
// Produces aligned Markdown tables with escaped pipe characters, backtick-safe
// fenced blocks, screenshot sections, chronological state changes, opening and
// ending snapshots, faults, gaps, and a repository reading list.

import type {
  CompileSnapshot,
  FeedbackKind,
  FeedbackRecording,
  FormValueSnapshot,
  PlaygroundSnapshot,
  StateChange,
} from './recording';
import { MODE_WORDS, type CaptureMode } from './windowShot';

/** Maximum character length of a generated report slug (matches Go backend). */
export const MAX_SLUG_LEN = 40;

/** Repository files relevant to investigating a playground feedback report. */
export const READING_LIST: readonly string[] = [
  'web/playground/src/App.tsx',
  'web/playground/src/SourceEditor.tsx',
  'web/playground/src/adlLang.ts',
  'web/playground/src/modules.ts',
  'web/playground/src/form.ts',
  'web/playground/src/loader.ts',
  'web/adl-ui/src/compiler/index.ts',
  'cmd/playgroundcmd/feedback.go',
];

/** Metadata for one screenshot rendered into a Markdown report. */
export interface ScreenshotReportMeta {
  readonly mode: CaptureMode;
  readonly caption: string;
  readonly link: string;
  readonly original?: string;
  readonly texts?: readonly string[];
}

/** Inputs to renderReport. */
export interface RenderReportOptions {
  readonly title: string;
  readonly kind: FeedbackKind;
  readonly description: string;
  readonly recording: FeedbackRecording;
  readonly screenshots?: readonly ScreenshotReportMeta[];
}

/**
 * Convert a report title into a lowercase [a-z0-9-] slug capped at 40
 * characters, falling back to "feedback". Matches cmd/playgroundcmd/feedback.go.
 */
export function slug(title: string): string {
  const lower = title.toLowerCase();
  let out = '';
  let dash = false;
  for (let i = 0; i < lower.length; i += 1) {
    const code = lower.charCodeAt(i);
    const isAlpha = code >= 97 && code <= 122;
    const isDigit = code >= 48 && code <= 57;
    if (isAlpha || isDigit) {
      if (dash && out.length > 0) {
        out += '-';
      }
      dash = false;
      out += lower[i];
    } else {
      dash = true;
    }
  }
  if (out.length > MAX_SLUG_LEN) {
    out = out.slice(0, MAX_SLUG_LEN).replace(/-+$/, '');
  }
  return out.length === 0 ? 'feedback' : out;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/** Build a local-time report base name: YYYYMMDD-HHMM__<slug>. */
export function reportBaseName(title: string, at: Date = new Date()): string {
  const yyyy = at.getFullYear();
  const mm = pad2(at.getMonth() + 1);
  const dd = pad2(at.getDate());
  const hh = pad2(at.getHours());
  const min = pad2(at.getMinutes());
  return `${yyyy}${mm}${dd}-${hh}${min}__${slug(title)}`;
}

/** Build a one-line prompt pointing an agent at a saved feedback report. */
export function promptLine(kind: FeedbackKind, path: string): string {
  switch (kind) {
    case 'bug':
      return `Read ${path} and investigate the bug it describes.`;
    case 'idea':
      return `Read ${path} and evaluate the idea it describes.`;
    case 'question':
      return `Read ${path} and answer the question it describes.`;
  }
}

/** Serialize a FeedbackRecording as formatted JSON with a trailing newline. */
export function serializeRecording(recording: FeedbackRecording): string {
  return `${JSON.stringify(recording, null, 2)}\n`;
}

function escapeCell(text: string): string {
  return text.replaceAll('|', '¦').replace(/[\r\n\t]+/g, ' ').trim();
}

function alignedTable(
  headers: readonly string[],
  rows: readonly (readonly string[])[],
): string {
  const escHeaders = headers.map(escapeCell);
  const escRows = rows.map((row) => headers.map((_, i) => escapeCell(row[i] ?? '')));
  const widths = escHeaders.map((h, i) => {
    let w = Math.max(3, h.length);
    for (const row of escRows) {
      if (row[i].length > w) {
        w = row[i].length;
      }
    }
    return w;
  });

  const formatRow = (cells: readonly string[]): string =>
    `| ${cells.map((c, i) => c.padEnd(widths[i])).join(' | ')} |`;

  const sepRow = `|${widths.map((w) => '-'.repeat(w + 2)).join('|')}|`;

  return [formatRow(escHeaders), sepRow, ...escRows.map(formatRow)].join('\n');
}

function fencedBlock(lang: string, body: string): string {
  let maxRun = 0;
  let cur = 0;
  for (let i = 0; i < body.length; i += 1) {
    if (body[i] === '`') {
      cur += 1;
      if (cur > maxRun) maxRun = cur;
    } else {
      cur = 0;
    }
  }
  const fence = '`'.repeat(Math.max(3, maxRun + 1));
  const content = body.endsWith('\n') ? body.slice(0, -1) : body;
  return `${fence}${lang}\n${content}\n${fence}`;
}

function describeCompile(c: CompileSnapshot): string {
  switch (c.kind) {
    case 'waiting':
      return 'waiting';
    case 'failed':
      return `failed: ${c.message}`;
    case 'compiled':
      return c.decls.length > 0 ? `compiled (${c.decls.join(', ')})` : 'compiled (0 decls)';
  }
}

function describeFormValue(v: FormValueSnapshot): string {
  switch (v.kind) {
    case 'none':
      return 'none';
    case 'valid':
      return 'valid';
    case 'invalid':
      return `invalid (${v.errors.length} ${v.errors.length === 1 ? 'error' : 'errors'})`;
  }
}

function describeLoaded(snap: PlaygroundSnapshot): string {
  if (snap.loaded.length === 0) return 'none';
  return snap.loaded
    .map((item) => {
      const storeSuffix = item.store ? ` [${item.store}]` : '';
      return `${item.typeName} -> ${item.component}@${item.version}${storeSuffix}`;
    })
    .join(', ');
}

function describeChange(change: StateChange): string {
  switch (change.kind) {
    case 'module-create':
      return `created ${change.title} (${change.id}), decl=${change.decl ?? 'none'}`;
    case 'module-select':
      return `${change.fromId} -> ${change.toId} (${change.title})`;
    case 'module-reset':
      return `reset ${change.title} (${change.id})`;
    case 'module-delete':
      return `deleted ${change.title} (${change.id}), next=${change.nextId ?? 'none'}`;
    case 'source-edit':
      return `${change.moduleId}: ${change.chars} chars, ${change.lines} lines`;
    case 'compile':
      return change.outcome === 'compiled'
        ? `${change.moduleId}: compiled (${change.decls.join(', ') || 'no decls'})`
        : `${change.moduleId}: failed — ${change.message}`;
    case 'decl-select':
      return `${change.moduleId}: ${change.from ?? 'none'} -> ${change.to ?? 'none'}`;
    case 'form-value':
      return change.status === 'valid'
        ? `valid: ${change.summary}`
        : `invalid (${change.errorCount}): ${change.errors.join('; ')}`;
    case 'registry-load': {
      const loadedCount = change.loaded.length;
      const refusalCount = change.refusals.length;
      return `${change.registry}: ${change.types.length} types, ${change.rendererKeys.length} keys -> ${loadedCount} loaded, ${refusalCount} refused`;
    }
    case 'screenshot':
      return `shot-${change.index} (${MODE_WORDS[change.mode]}, ${change.width}x${change.height})`;
    case 'fault':
      return `${change.source}: ${change.message}`;
  }
}

function activeModuleLabel(snap: PlaygroundSnapshot): string {
  const active = snap.modules.find((m) => m.id === snap.activeModuleId);
  if (active === undefined) {
    return snap.activeModuleId || '(none)';
  }
  return `${active.title} (${active.id})`;
}

function renderSnapshot(snap: PlaygroundSnapshot): string {
  const parts: string[] = [];

  parts.push(
    alignedTable(
      ['field', 'value'],
      [
        ['active module', activeModuleLabel(snap)],
        ['declaration', snap.activeDecl ?? '(none)'],
        ['compile', describeCompile(snap.compile)],
        ['form state', `${snap.formKind} (${describeFormValue(snap.formValue)})`],
        ['loaded components', describeLoaded(snap)],
        ['refusals', snap.refusals.length === 0 ? 'none' : snap.refusals.join('; ')],
      ],
    ),
  );

  if (snap.formValue.kind === 'valid') {
    parts.push('### Form value\n\n' + fencedBlock('json', JSON.stringify(snap.formValue.json, null, 2)));
  } else if (snap.formValue.kind === 'invalid') {
    const lines = snap.formValue.errors.map((err) => `- ${err}`).join('\n');
    parts.push(`### Form value errors\n\n${lines || '- (invalid with no error details)'}`);
  }

  if (snap.modules.length > 0) {
    const modSections = snap.modules.map((mod) => {
      const kindTag = mod.builtIn ? 'built-in' : 'custom';
      const activeTag = mod.id === snap.activeModuleId ? ', active' : '';
      return `### Module: ${mod.title} (${mod.id}, ${kindTag}${activeTag})\n\n${fencedBlock('adl', mod.source)}`;
    });
    parts.push(modSections.join('\n\n'));
  }

  return parts.join('\n\n');
}

function renderScreenshots(screenshots: readonly ScreenshotReportMeta[]): string {
  const blocks = screenshots.map((shot, i) => {
    const num = i + 1;
    const caption = shot.caption.trim();
    const alt = caption.length > 0 ? caption.replaceAll(']', '\\]') : `Screenshot ${num}`;
    const lines: string[] = [
      `### Screenshot ${num} (${MODE_WORDS[shot.mode]})`,
      '',
      `![${alt}](${shot.link})`,
    ];
    if (caption.length > 0) {
      lines.push('', caption);
    }
    const texts = (shot.texts ?? []).map((t) => t.trim()).filter((t) => t.length > 0);
    if (texts.length > 0) {
      lines.push('', `On the screenshot: ${texts.map((t) => `"${t}"`).join(', ')}`);
    }
    if (shot.original) {
      lines.push('', `Original capture: [${shot.original}](${shot.original})`);
    }
    return lines.join('\n');
  });
  return `## Screenshots\n\n${blocks.join('\n\n')}`;
}

/** Render an agent-ready Markdown feedback report with aligned tables. */
export function renderReport(opts: RenderReportOptions): string {
  const title = opts.title.trim() || 'Untitled feedback';
  const summarySnap = opts.recording.ending ?? opts.recording.opening;
  const sections: string[] = [];

  sections.push(
    `# ${title}\n\n` +
      alignedTable(
        ['field', 'value'],
        [
          ['kind', opts.kind],
          ['recorded', opts.recording.recorded],
          ['active module', activeModuleLabel(summarySnap)],
          ['declaration', summarySnap.activeDecl ?? '(none)'],
          ['registry', summarySnap.registry],
          ['viewport', `${summarySnap.viewport.width}x${summarySnap.viewport.height}`],
          ['url', summarySnap.url],
          ['state changes', String(opts.recording.steps.length)],
        ],
      ),
  );

  const desc = opts.description.trim();
  sections.push(`## What the user says\n\n${desc.length > 0 ? desc : '(no description provided)'}`);

  if (opts.screenshots && opts.screenshots.length > 0) {
    sections.push(renderScreenshots(opts.screenshots));
  }

  if (opts.recording.steps.length === 0) {
    sections.push('## State changes\n\nNo state changes were recorded.');
  } else {
    const rows = opts.recording.steps.map((step) => [
      String(step.at),
      step.change.kind,
      describeChange(step.change),
    ]);
    sections.push(`## State changes\n\n${alignedTable(['at (ms)', 'kind', 'detail'], rows)}`);
  }

  sections.push(`## Opening state\n\n${renderSnapshot(opts.recording.opening)}`);

  if (opts.recording.ending === null) {
    sections.push('## Ending state\n\nNo ending snapshot was captured.');
  } else {
    sections.push(`## Ending state\n\n${renderSnapshot(opts.recording.ending)}`);
  }

  const faults = opts.recording.steps.filter(
    (s): s is { readonly at: number; readonly change: Extract<StateChange, { kind: 'fault' }> } =>
      s.change.kind === 'fault',
  );
  if (faults.length > 0) {
    const faultBlocks = faults.map((f, i) => {
      const header = `### Fault ${i + 1} at ${f.at} ms (${f.change.source})`;
      const msg = f.change.message;
      if (f.change.stack) {
        return `${header}\n\n${msg}\n\n${fencedBlock('text', f.change.stack)}`;
      }
      return `${header}\n\n${msg}`;
    });
    sections.push(`## Faults\n\n${faultBlocks.join('\n\n')}`);
  }

  if (opts.recording.gaps.length === 0) {
    sections.push('## Gaps\n\nnone');
  } else {
    sections.push(`## Gaps\n\n${opts.recording.gaps.map((g) => `- ${g}`).join('\n')}`);
  }

  sections.push(`## Reading list\n\n${READING_LIST.map((file) => `- \`${file}\``).join('\n')}`);

  return `${sections.join('\n\n')}\n`;
}
