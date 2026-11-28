// The builder page, in jsdom: the four panes stand, the bar names the
// registry the service put in /config.json, the picker lists the
// draft's renders and the bound types — and the whole fork→edit→
// preview-follows loop runs at the logic level, with the real
// transform and the blob import injected (jsdom cannot import a blob
// URL; the browser hand pass covers that last step).

import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, waitFor } from '@solidjs/testing-library';
import { App } from '../src/App';
import { TypePicker } from '../src/TypePicker';
import type { WireBinding } from '../src/registry';
import type { PreviewDeps } from '../src/preview';

const geoloc: WireBinding = {
  selector: { everyone: null },
  typeName: { moduleName: 'ui_cust_comp', name: 'Geoloc' },
  component: 'ui_cust_comp.geoloc',
  versionRange: '^1.0.0',
};

const date: WireBinding = {
  selector: { everyone: null },
  typeName: { moduleName: 'ui_date', name: 'Date' },
  component: 'ui_date.datepicker',
  versionRange: '*',
};

/** The hash the build route would write, for a stub that tells the truth. */
function sha256(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}

/** What the stubbed build route answers; a test swaps it. */
type BuildAnswer = Record<string, unknown> | (() => Record<string, unknown>);

/** The service, as the page sees it: config, the binding table, the
 * build route and the blank door's scaffold. */
function stubService(
  registry: string,
  bindings: WireBinding[],
  build: BuildAnswer = { js: 'export default 1;', jsHash: 'x', css: '', cssHash: '' },
): void {
  vi.stubGlobal('fetch', async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.endsWith('config.json')) {
      return new Response(JSON.stringify({ registry }), {
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (url.endsWith('v1/bindings.json')) {
      return new Response(JSON.stringify(bindings), {
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (url.endsWith('v1/build')) {
      const body = typeof build === 'function' ? build() : build;
      return new Response(JSON.stringify(body), {
        headers: { 'Content-Type': 'application/json' },
      });
    }
    // The draft routes the publish door walks: a fresh store (the
    // read is a 404), the create, the draft's build — the same answer
    // as /v1/build — and the publish.
    if (url.includes('v1/drafts/') && url.endsWith('/files.json')) {
      return new Response('the draft is not here', { status: 404 });
    }
    if (url.endsWith('v1/drafts.json')) {
      return new Response(JSON.stringify({ id: 'ui_hello.Hello', counter: 1 }), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (url.includes('v1/drafts/') && url.endsWith('/build')) {
      const body = typeof build === 'function' ? build() : build;
      return new Response(JSON.stringify(body), {
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (url.includes('v1/drafts/') && url.endsWith('/publish')) {
      return new Response(
        JSON.stringify({
          manifest: { name: 'ui_hello.Hello', version: '0.1.0' },
          bindings: [{}],
        }),
        { headers: { 'Content-Type': 'application/json' } },
      );
    }
    if (url.endsWith('v1/scaffold.json')) {
      return new Response(
        JSON.stringify({
          name: 'ui_sample.Sample',
          files: {
            'src/index.tsx': 'const sample = 1;',
            'src/component.module.css': '.root {}',
            'adl/ui_sample.adl': 'module ui_sample {};',
            'uireg.json': JSON.stringify({
              name: 'ui_sample.Sample',
              version: '1.0.0',
              summary: 's',
              api: '1',
              renders: [{ moduleName: 'ui_sample', name: 'Sample' }],
              keys: ['sample'],
              peers: [],
            }),
          },
        }),
        { headers: { 'Content-Type': 'application/json' } },
      );
    }
    return new Response('nothing here', { status: 404 });
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the builder page', () => {
  it('stands the four panes of 002 section 1, the doors, the picker and the bar', () => {
    stubService('http://127.0.0.1:8099', []);
    const { container } = render(() => <App />);
    expect(container.querySelector('[data-pane="editor"]')).not.toBeNull();
    expect(container.querySelector('[data-pane="preview"]')).not.toBeNull();
    expect(container.querySelector('[data-pane="manifest"]')).not.toBeNull();
    expect(container.querySelector('[data-pane="build"]')).not.toBeNull();
    expect(container.querySelector('[data-part="type-picker"]')).not.toBeNull();
    expect(container.querySelector('[data-part="bar"]')).not.toBeNull();
    expect(container.querySelector('[data-door="blank"]')).not.toBeNull();
    expect(container.querySelector('[data-door="fork-ui_date.Date"]')).not.toBeNull();
    expect(container.querySelector('[data-part="warning"]')?.textContent).toContain(
      'not a sandbox',
    );
  });

  it('names the registry the service speaks to', async () => {
    stubService('http://reg.test:8099', []);
    const { container } = render(() => <App />);
    await waitFor(() => {
      expect(
        container.querySelector('[data-part="registry-base"]')?.textContent,
      ).toContain('http://reg.test:8099');
    });
  });

  it("offers the draft's renders first, then the bound types", async () => {
    stubService('http://127.0.0.1:8099', [geoloc, date]);
    const { container } = render(() => <App />);
    let select: HTMLSelectElement | null = null;
    // The extras stand the select up at once; the bound types join
    // when the table answers.
    await waitFor(() => {
      select = container.querySelector('[data-part="picker-select"]');
      expect(select).not.toBeNull();
      expect((select as unknown as HTMLSelectElement).options).toHaveLength(3);
    });
    const el = select as unknown as HTMLSelectElement;
    // The seed's manifest renders ui_hello.Hello; the bound follow.
    expect([...el.options].map((o) => o.value)).toEqual([
      'ui_hello.Hello',
      'ui_cust_comp.Geoloc',
      'ui_date.Date',
    ]);
    expect(el.value).toBe('ui_hello.Hello');
    fireEvent.change(el, { target: { value: 'ui_date.Date' } });
    await waitFor(() => {
      expect(el.value).toBe('ui_date.Date');
    });
  });

  it("offers the draft's renders where the registry binds nothing", async () => {
    stubService('http://127.0.0.1:8099', []);
    const { container } = render(() => <App />);
    await waitFor(() => {
      const select = container.querySelector<HTMLSelectElement>('[data-part="picker-select"]');
      expect(select).not.toBeNull();
      expect([...(select as HTMLSelectElement).options].map((o) => o.value)).toEqual([
        'ui_hello.Hello',
      ]);
    });
  });

  it('shows the manifest as a form, and a form edit lands in the file set', async () => {
    stubService('http://127.0.0.1:8099', []);
    const { container } = render(() => <App />);
    const name = container.querySelector<HTMLInputElement>('[data-manifest-field="name"]');
    expect(name).not.toBeNull();
    await waitFor(() => {
      expect(name?.value).toBe('ui_hello.Hello');
    });
    fireEvent.input(name as HTMLInputElement, { target: { value: 'ui_mine.Mine' } });
    // The picker's extras follow the manifest's renders, which did not
    // change; the name did. The uireg.json tab holds the new name.
    fireEvent.click(container.querySelector('[data-tab="uireg.json"]') as Element);
    await waitFor(() => {
      expect(container.querySelector('.cm-content')?.textContent).toContain('ui_mine.Mine');
    });
  });
});

describe('the doors', () => {
  it('fork replaces the set: the tabs follow, and the pick lands on the forked type', async () => {
    stubService('http://127.0.0.1:8099', [geoloc, date]);
    const { container } = render(() => <App />);
    fireEvent.click(container.querySelector('[data-door="fork-ui_date.Date"]') as Element);
    await waitFor(() => {
      expect(container.querySelector('[data-tab="adl/ui_date.adl"]')).not.toBeNull();
      expect(container.querySelector('[data-part="door-status"]')?.textContent).toContain(
        'forked ui_date.Date',
      );
    });
    await waitFor(() => {
      const select = container.querySelector<HTMLSelectElement>('[data-part="picker-select"]');
      expect(select?.value).toBe('ui_date.Date');
    });
  });

  it('blank opens the scaffold the service renders', async () => {
    stubService('http://127.0.0.1:8099', []);
    const { container } = render(() => <App />);
    fireEvent.click(container.querySelector('[data-door="blank"]') as Element);
    await waitFor(() => {
      expect(container.querySelector('[data-tab="adl/ui_sample.adl"]')).not.toBeNull();
      expect(container.querySelector('[data-part="door-status"]')?.textContent).toContain(
        'ui_sample.Sample',
      );
    });
  });
});

describe('the build loop', () => {
  // The loop waits out the debounce, loads Babel once, transforms the
  // set, and posts to the stubbed route — so these waits are long.
  it('builds the seed and says what it built, hashes beside it', async () => {
    stubService('http://127.0.0.1:8099', [], {
      js: 'export default 1;',
      jsHash: 'x'.repeat(64),
      css: '.a{}',
      cssHash: 'y'.repeat(64),
    });
    const { container } = render(() => <App />);
    await waitFor(
      () => {
        expect(container.querySelector('[data-part="build-status"]')?.textContent).toContain(
          'built: component.js',
        );
        expect(container.querySelector('[data-part="build-hashes"]')?.textContent).toContain(
          'x'.repeat(12),
        );
      },
      { timeout: 20000 },
    );
  }, 25000);

  it('shows a failed build as the error list, in the one shape', async () => {
    stubService('http://127.0.0.1:8099', [], {
      errors: [{ file: 'src/index.js', line: 3, column: 7, message: 'something is off' }],
    });
    const { container } = render(() => <App />);
    await waitFor(
      () => {
        expect(container.querySelector('[data-part="build-status"]')?.textContent).toContain(
          '1 error',
        );
        expect(container.querySelector('[data-part="build-error"]')?.textContent).toContain(
          'src/index.js:3:7 something is off',
        );
      },
      { timeout: 20000 },
    );
  }, 25000);
});

describe('the preview loop: fork, build, draw; edit, and it follows', () => {
  // One component per build, numbered: the stub's js carries a mark,
  // the injected import reads it back out of the checked text, and
  // the fake component renders it — so the DOM says which build the
  // preview holds.
  function markedService(bindings: WireBinding[]): void {
    let builds = 0;
    stubService('http://127.0.0.1:8099', bindings, () => {
      builds += 1;
      const js = `export default c; /* MARK:${builds} */`;
      return { js, jsHash: sha256(js), css: '', cssHash: '' };
    });
  }

  const previewDeps: PreviewDeps = {
    importModule: async (text: string) => ({
      default: {
        api: '1',
        renders: [
          { moduleName: 'ui_date', name: 'Date' },
          { moduleName: 'ui_hello', name: 'Hello' },
        ],
        keys: ['datepicker', 'hello'],
        veditor: () => ({
          initialState: {},
          stateFromValue: () => ({}),
          valueFromState: () => ({ isValid: false, errors: ['empty'] }),
          update: (s: unknown) => s,
          render: () => {
            const el = document.createElement('div');
            el.dataset.part = 'fake-remote';
            el.textContent = text.match(/MARK:(\d+)/)?.[1] ?? 'none';
            return el;
          },
        }),
      },
    }),
    addStyles: () => {},
  };

  it('runs the whole loop at the logic level', async () => {
    markedService([date]);
    const { container } = render(() => <App previewDeps={previewDeps} />);

    // The fork door: the set is the datepicker's source, the pick its
    // type.
    fireEvent.click(container.querySelector('[data-door="fork-ui_date.Date"]') as Element);
    await waitFor(() => {
      expect(container.querySelector('[data-tab="adl/ui_date.adl"]')).not.toBeNull();
    });

    // The build runs (real transform, stubbed route), the preview
    // follows: the picked type's form, with the component plugged in.
    await waitFor(
      () => {
        expect(
          container.querySelector('[data-part="preview-status"]')?.getAttribute('data-state'),
        ).toBe('form');
        expect(container.querySelector('[data-part="fake-remote"]')).not.toBeNull();
      },
      { timeout: 20000 },
    );
    const first = container.querySelector('[data-part="fake-remote"]')?.textContent;

    // The edit: a keystroke in the source re-arms the loop; the next
    // build's mark lands in the preview.
    let content: Element | null = null;
    await waitFor(() => {
      content = container.querySelector('.cm-content');
      expect(content).not.toBeNull();
    });
    fireEvent.input(content as unknown as Element, {
      target: { textContent: 'const edited = 1; export default edited;' },
    });
    await waitFor(
      () => {
        const mark = container.querySelector('[data-part="fake-remote"]')?.textContent;
        expect(mark).not.toBe(first);
        expect(Number(mark)).toBeGreaterThan(Number(first));
      },
      { timeout: 20000 },
    );
  }, 60000);

  it('keeps the last good preview while a build fails, and says it is stale', async () => {
    let fail = false;
    let builds = 0;
    stubService('http://127.0.0.1:8099', [date], () => {
      if (fail) {
        return {
          errors: [{ file: 'src/index.js', line: 1, column: 1, message: 'broken now' }],
        };
      }
      builds += 1;
      const js = `export default c; /* MARK:${builds} */`;
      return { js, jsHash: sha256(js), css: '', cssHash: '' };
    });
    const { container } = render(() => <App previewDeps={previewDeps} />);
    fireEvent.click(container.querySelector('[data-door="fork-ui_date.Date"]') as Element);
    await waitFor(
      () => {
        expect(container.querySelector('[data-part="fake-remote"]')).not.toBeNull();
      },
      { timeout: 20000 },
    );

    // The next build fails; the form stays, marked stale.
    fail = true;
    let content: Element | null = null;
    await waitFor(() => {
      content = container.querySelector('.cm-content');
      expect(content).not.toBeNull();
    });
    fireEvent.input(content as unknown as Element, {
      target: { textContent: 'const broken = (;' },
    });
    await waitFor(
      () => {
        expect(container.querySelector('[data-part="preview-stale"]')).not.toBeNull();
        expect(container.querySelector('[data-part="fake-remote"]')).not.toBeNull();
      },
      { timeout: 20000 },
    );
  }, 60000);
});

describe('the publish door', () => {
  // The button walks the whole flow against the stub service: save
  // (create, on a fresh store), build on the draft (real transform),
  // publish — and the status line says what landed.
  it('publishes the draft and says what landed', async () => {
    stubService('http://127.0.0.1:8099', []);
    const { container } = render(() => <App />);
    expect(container.querySelector('[data-part="publish-status"]')?.textContent).toContain(
      'explicit',
    );
    fireEvent.click(container.querySelector('[data-part="publish-button"]') as Element);
    await waitFor(
      () => {
        expect(container.querySelector('[data-part="publish-status"]')?.textContent).toBe(
          'published ui_hello.Hello@0.1.0; 1 binding written',
        );
      },
      { timeout: 20000 },
    );
  }, 25000);
});

describe('the picker alone', () => {
  it('shows a refusal loudly', () => {
    const { container } = render(() => (
      <TypePicker
        state={{ kind: 'failed', message: 'the registry is down' }}
        picked={null}
        onPick={() => {}}
      />
    ));
    expect(container.querySelector('[data-part="picker-refusal"]')?.textContent).toContain(
      'the registry is down',
    );
  });

  it('says there is nothing to draw where nothing binds and nothing renders', () => {
    const { container } = render(() => (
      <TypePicker state={{ kind: 'ok', bindings: [] }} picked={null} onPick={() => {}} />
    ));
    expect(container.querySelector('[data-part="no-bindings"]')?.textContent).toContain(
      'nothing to draw yet',
    );
  });

  it('says it is reading while nothing answered yet', () => {
    const { container } = render(() => (
      <TypePicker picked={null} onPick={() => {}} />
    ));
    expect(container.textContent).toContain('reading the binding table');
  });
});
