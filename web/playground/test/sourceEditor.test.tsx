// Unit tests for SourceEditor: CodeMirror 6 mount, ADL highlighting,
// edit emission, lint squiggles, per-module EditorState preservation,
// external document sync, and state pruning.

import { batch, createSignal } from 'solid-js';
import { describe, expect, it } from 'vitest';
import { fireEvent, render, waitFor } from '@solidjs/testing-library';
import { EditorView } from '@codemirror/view';

import { SourceEditor } from '../src/SourceEditor';

const SAMPLE_A = 'module alpha {\n  struct Item {\n    String name = "a";\n  };\n};';
const SAMPLE_B = 'module beta {\n  struct Note {\n    Int32 count = 1;\n  };\n};';

function viewOf(container: HTMLElement): EditorView {
  const cm = container.querySelector('.cm-editor');
  if (cm === null) {
    throw new Error('CodeMirror .cm-editor element not found');
  }
  const view = EditorView.findFromDOM(cm as HTMLElement);
  if (view === null) {
    throw new Error('EditorView instance not found on .cm-editor');
  }
  return view;
}

describe('SourceEditor', () => {
  it('mounts CodeMirror with ADL text, attributes, and syntax highlight spans', async () => {
    const { container } = render(() => (
      <SourceEditor
        moduleId="alpha"
        value={SAMPLE_A}
        error={null}
        onChange={() => {}}
        ariaLabel="the ADL source"
      />
    ));

    await waitFor(() => {
      const host = container.querySelector('[data-part="source"]');
      expect(host?.getAttribute('data-module')).toBe('alpha');
      const content = container.querySelector('.cm-content');
      expect(content?.getAttribute('aria-label')).toBe('the ADL source');
      expect(content?.getAttribute('spellcheck')).toBe('false');
      expect(content?.getAttribute('data-language')).toBe('adl');
      expect(content?.textContent).toContain('struct Item');
      expect(container.querySelectorAll('.cm-line span[class]').length).toBeGreaterThan(2);
    });
  });

  it('emits onChange when the document is edited', async () => {
    const changes: string[] = [];
    const { container } = render(() => (
      <SourceEditor
        moduleId="alpha"
        value={SAMPLE_A}
        error={null}
        onChange={(text) => changes.push(text)}
      />
    ));

    await waitFor(() => {
      expect(container.querySelector('.cm-content')).not.toBeNull();
    });

    const content = container.querySelector('.cm-content') as HTMLElement;
    fireEvent.input(content, {
      target: { textContent: 'module alpha {};' },
    });

    await waitFor(() => {
      expect(changes.length).toBeGreaterThan(0);
    });
  });

  it('draws inline lint error squiggles and clears them when the error clears', async () => {
    const [error, setError] = createSignal<string | null>("3:5: unresolved type 'String'");
    const { container } = render(() => (
      <SourceEditor
        moduleId="alpha"
        value={SAMPLE_A}
        error={error()}
        onChange={() => {}}
      />
    ));

    await waitFor(() => {
      expect(container.querySelector('.cm-lintRange-error')).not.toBeNull();
    });

    setError(null);

    await waitFor(() => {
      expect(container.querySelector('.cm-lintRange-error')).toBeNull();
    });
  });

  it('preserves per-module EditorState selection across module switches', async () => {
    const docs: Record<string, string> = {
      alpha: SAMPLE_A,
      beta: SAMPLE_B,
    };
    const [active, setActive] = createSignal('alpha');
    const [value, setValue] = createSignal(docs.alpha);

    const { container } = render(() => (
      <SourceEditor
        moduleId={active()}
        value={value()}
        error={null}
        onChange={(text) => {
          docs[active()] = text;
          setValue(text);
        }}
      />
    ));

    await waitFor(() => {
      expect(container.querySelector('.cm-content')?.textContent).toContain('struct Item');
    });

    // Move selection in module alpha to offset 10.
    const view = viewOf(container);
    view.dispatch({ selection: { anchor: 10 } });
    expect(view.state.selection.main.head).toBe(10);

    // Switch to module beta atomically (matching App.tsx).
    batch(() => {
      setActive('beta');
      setValue(docs.beta);
    });
    await waitFor(() => {
      expect(container.querySelector('.cm-content')?.textContent).toContain('struct Note');
    });
    expect(view.state.selection.main.head).toBe(0);

    // Switch back to module alpha: selection at offset 10 is restored.
    batch(() => {
      setActive('alpha');
      setValue(docs.alpha);
    });
    await waitFor(() => {
      expect(container.querySelector('.cm-content')?.textContent).toContain('struct Item');
    });
    expect(view.state.selection.main.head).toBe(10);
  });

  it('syncs external value changes without firing onChange', async () => {
    const [value, setValue] = createSignal(SAMPLE_A);
    const changes: string[] = [];

    const { container } = render(() => (
      <SourceEditor
        moduleId="alpha"
        value={value()}
        error={null}
        onChange={(text) => changes.push(text)}
      />
    ));

    await waitFor(() => {
      expect(container.querySelector('.cm-content')?.textContent).toContain('struct Item');
    });

    const replaced = 'module alpha {\n  struct Reset {};\n};';
    setValue(replaced);

    await waitFor(() => {
      expect(container.querySelector('.cm-content')?.textContent).toContain('struct Reset');
    });
    expect(changes).toEqual([]);
  });

  it('drops cached EditorState when a module id leaves liveIds', async () => {
    const [active, setActive] = createSignal('alpha');
    const [value, setValue] = createSignal(SAMPLE_A);
    const [liveIds, setLiveIds] = createSignal<string[]>(['alpha', 'beta']);

    const { container } = render(() => (
      <SourceEditor
        moduleId={active()}
        value={value()}
        error={null}
        onChange={() => {}}
        liveIds={liveIds()}
      />
    ));

    await waitFor(() => {
      expect(container.querySelector('.cm-content')?.textContent).toContain('struct Item');
    });

    const view = viewOf(container);
    view.dispatch({ selection: { anchor: 12 } });
    expect(view.state.selection.main.head).toBe(12);

    // Switch away and delete alpha from liveIds.
    batch(() => {
      setActive('beta');
      setValue(SAMPLE_B);
      setLiveIds(['beta']);
    });
    await waitFor(() => {
      expect(container.querySelector('.cm-content')?.textContent).toContain('struct Note');
    });

    // Re-creating a module named alpha gets a fresh EditorState at offset 0.
    batch(() => {
      setLiveIds(['beta', 'alpha']);
      setActive('alpha');
      setValue(SAMPLE_A);
    });
    await waitFor(() => {
      expect(container.querySelector('.cm-content')?.textContent).toContain('struct Item');
    });
    expect(view.state.selection.main.head).toBe(0);
  });
});
