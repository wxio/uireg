// The editor pane, in jsdom: the tabs stand over the file set, the
// view holds the active file's text, and the build's error shape turns
// into squiggle data. test/setup.ts answers CodeMirror's measuring
// with zeros; the squiggle mapping is proven on the pure function
// beside a DOM check.

import { describe, expect, it } from 'vitest';
import { fireEvent, render, waitFor } from '@solidjs/testing-library';
import { Text } from '@codemirror/state';

import { Editor } from '../src/Editor';
import { diagnosticsFor } from '../src/squiggles';
import { seedFiles, EDITABLE_PATHS } from '../src/vfs';
import type { BuildError } from '../src/build';

function renderEditor(errors: BuildError[] = []) {
  const files = seedFiles();
  const edits: [string, string][] = [];
  const result = render(() => (
    <Editor
      files={files}
      paths={[...EDITABLE_PATHS]}
      active={EDITABLE_PATHS[0]}
      errors={errors}
      onPick={() => {}}
      onEdit={(path, text) => edits.push([path, text])}
    />
  ));
  return { ...result, edits };
}

describe('the editor pane', () => {
  it('stands a tab per editable file, the active one marked', () => {
    const { container } = renderEditor();
    const tabs = [...container.querySelectorAll('[data-tab]')].map((el) =>
      el.getAttribute('data-tab'),
    );
    expect(tabs).toEqual([...EDITABLE_PATHS]);
    expect(
      container.querySelector(`[data-tab="${EDITABLE_PATHS[0]}"]`)?.getAttribute('data-active'),
    ).toBe('yes');
  });

  it('holds the active file in the view', async () => {
    const { container } = renderEditor();
    await waitFor(() => {
      const content = container.querySelector('.cm-content');
      expect(content?.textContent).toContain('ui_hello.Hello');
    });
  });

  it('draws the active file errors as lint marks', async () => {
    const { container } = renderEditor([
      {
        file: EDITABLE_PATHS[0],
        line: 2,
        column: 10,
        message: 'something is off here',
      },
    ]);
    await waitFor(() => {
      expect(container.querySelector('.cm-lintRange-error')).not.toBeNull();
    });
  });

  it('sends an edit back as the file set change', async () => {
    const { container, edits } = renderEditor();
    let content: Element | null = null;
    await waitFor(() => {
      content = container.querySelector('.cm-content');
      expect(content).not.toBeNull();
    });
    fireEvent.input(content as unknown as Element, {
      target: { textContent: 'edited' },
    });
    await waitFor(() => {
      expect(edits.length).toBeGreaterThan(0);
      expect(edits[0][0]).toBe(EDITABLE_PATHS[0]);
    });
  });
});

describe('the squiggle mapping', () => {
  const doc = Text.of(['const a = 1;', 'const b = (a +;', 'export default b;']);

  it('maps a 1-based place onto the document', () => {
    const diags = diagnosticsFor(doc, 'src/index.js', [
      { file: 'src/index.js', line: 2, column: 15, message: 'unexpected ;' },
    ]);
    expect(diags).toHaveLength(1);
    // Line 2 starts after "const a = 1;\n" (13 chars); column 15 is
    // offset 14 into the line.
    expect(diags[0].from).toBe(13 + 14);
    expect(diags[0].severity).toBe('error');
    expect(diags[0].message).toBe('unexpected ;');
  });

  it('keeps another file errors off this document', () => {
    const diags = diagnosticsFor(doc, 'src/index.js', [
      { file: 'src/other.js', line: 1, column: 1, message: 'elsewhere' },
    ]);
    expect(diags).toHaveLength(0);
  });

  it('clamps a place past the document, and anchors a placeless one at the start', () => {
    const past = diagnosticsFor(doc, 'src/index.js', [
      { file: 'src/index.js', line: 99, column: 99, message: 'past the end' },
    ]);
    expect(past[0].from).toBeLessThanOrEqual(doc.length);
    expect(past[0].to).toBeLessThanOrEqual(doc.length);
    const placeless = diagnosticsFor(doc, 'src/index.js', [
      { file: 'src/index.js', line: 0, column: 0, message: 'no place' },
    ]);
    expect(placeless[0].from).toBe(0);
  });
});
