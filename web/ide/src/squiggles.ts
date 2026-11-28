// The build's error shape, turned into CodeMirror diagnostics. Apart
// from Editor.tsx so a test can drive it over a document with no view.

import type { Text } from '@codemirror/state';
import type { Diagnostic } from '@codemirror/lint';
import type { BuildError } from './build';

/**
 * The diagnostics one file's errors draw. The shape counts line and
 * column from 1; a count of 0 means "no place", and the defect anchors
 * at the document's start. A place past the document clamps to its
 * end, so a stale error still draws.
 */
export function diagnosticsFor(doc: Text, path: string, errors: BuildError[]): Diagnostic[] {
  const out: Diagnostic[] = [];
  for (const e of errors) {
    if (e.file !== path) continue;
    const lineNo = Math.min(Math.max(e.line, 1), doc.lines);
    const line = doc.line(lineNo);
    const from = Math.min(line.from + Math.max(e.column - 1, 0), line.to);
    const to = Math.min(from + 1, line.to);
    out.push({
      from,
      to: Math.max(to, from),
      severity: 'error',
      message: e.message,
    });
  }
  return out;
}
