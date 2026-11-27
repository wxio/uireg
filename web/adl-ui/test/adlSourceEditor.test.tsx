// The ADL source editor, in jsdom, with no compiler.
//
// The compile is a prop, so every test here hands the component a
// stub: a map from a source to an answer, and a record of how many
// times it was asked. **That is the whole point of the prop**: this
// run never fetches `adlc.wasm`, and the debounce is testable with
// fake timers.
//
// The fixture's AST stands in for a compile's output. It holds
// `demo`, a module of ten declarations, which is enough for the
// picker and the preview.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render } from '@solidjs/testing-library';
import astJson from './demo-ast.json';
import { modulesFromJson, type ModuleMap } from '../src/model/index';
import {
  AdlSourceEditor,
  openingText,
  QUIET_MS,
  statusText,
  type AdlTypeValue,
  type CompileAnswer,
  type CompileFn,
  type EditorStatus,
  type ValueTypeValue,
} from '../src/solid/index';

const modules: ModuleMap = modulesFromJson(astJson);

/** The AST of one module, as `AdlType.ast` stores it. */
function astOf(names: string[]): string {
  const out: Record<string, unknown> = {};
  for (const n of names) out[n] = astJson[n as keyof typeof astJson];
  return JSON.stringify(out);
}

/** A compile that always answers with the fixture, and counts its calls. */
function stub(answer?: CompileAnswer): { compile: CompileFn; calls: string[] } {
  const calls: string[] = [];
  const good: CompileAnswer = {
    ok: true,
    compiled: { ast: astOf(['demo']), modules, requested: ['demo'] },
  };
  return {
    calls,
    compile: (source) => {
      calls.push(source);
      return Promise.resolve(answer ?? good);
    },
  };
}

const NONE: ValueTypeValue = { kind: 'none' };

function adl(value: Partial<AdlTypeValue>): ValueTypeValue {
  return {
    kind: 'adl',
    value: { source: '', decl: 'demo.Address', ast: astOf(['demo']), ...value },
  };
}

function sourceBox(container: HTMLElement): HTMLTextAreaElement {
  const el = container.querySelector<HTMLTextAreaElement>('[data-part="source"]');
  if (el === null) throw new Error('the source field is not drawn');
  return el;
}

function statusLine(container: HTMLElement): string {
  return container.querySelector('[data-part="status"]')?.textContent ?? '';
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

// --- what the editor opens on -----------------------------------------

describe('what the editor opens on', () => {
  it('opens on the stored source', () => {
    const { compile } = stub();
    const { container } = render(() => (
      <AdlSourceEditor value={adl({ source: 'module m {\nstruct A {};\n};' })} compile={compile} />
    ));
    expect(sourceBox(container).value).toBe('module m {\nstruct A {};\n};');
  });

  it('opens on the pretty printer when there is an AST and no source', () => {
    const { compile } = stub();
    const { container } = render(() => (
      <AdlSourceEditor value={adl({ source: '' })} compile={compile} />
    ));
    const text = sourceBox(container).value;
    expect(text).toContain('module demo {');
    expect(text).toContain('struct Address {');
    expect(text).toContain('/// A street address.');
  });

  it('opens empty on a value of none', () => {
    const { compile } = stub();
    const { container } = render(() => <AdlSourceEditor value={NONE} compile={compile} />);
    expect(sourceBox(container).value).toBe('');
  });

  it('openingText is the printer when a stored type has no source', () => {
    const stored: AdlTypeValue = { source: '', decl: 'demo.Address', ast: astOf(['demo']) };
    expect(openingText(stored)).toContain('struct Address');
    expect(openingText({ ...stored, source: 'x' })).toBe('x');
    expect(openingText(null)).toBe('');
  });
});

// --- the status line ---------------------------------------------------

describe('the status line', () => {
  it('writes the four states of prd section 5.2', () => {
    expect(statusText({ kind: 'loading' })).toBe('the compiler is loading…');
    expect(statusText({ kind: 'compiling' })).toBe('compiling…');
    expect(statusText({ kind: 'compiled', declarations: 1 })).toBe('compiled · 1 declaration');
    expect(statusText({ kind: 'compiled', declarations: 3 })).toBe('compiled · 3 declarations');
    expect(statusText({ kind: 'failed', message: 'line 2: no such type' })).toBe(
      'line 2: no such type',
    );
  });

  it('says the compiler is loading, and compiles nothing, until it is there', async () => {
    const { compile, calls } = stub();
    const { container } = render(() => (
      <AdlSourceEditor value={NONE} compile={compile} compilerReady={false} />
    ));
    fireEvent.input(sourceBox(container), { target: { value: 'module m { struct A {}; };' } });
    await vi.advanceTimersByTimeAsync(QUIET_MS * 2);
    expect(statusLine(container)).toBe('the compiler is loading…');
    expect(calls).toEqual([]);
  });

  it('says compiling while the quiet period runs, then what compiled', async () => {
    const { compile } = stub();
    const { container } = render(() => <AdlSourceEditor value={NONE} compile={compile} />);
    fireEvent.input(sourceBox(container), { target: { value: 'module demo { };' } });
    expect(statusLine(container)).toBe('compiling…');

    await vi.advanceTimersByTimeAsync(QUIET_MS);
    // The fixture's `demo` has ten declarations, one of them generic,
    // and a generic has no form of its own, so nine are offered.
    expect(statusLine(container)).toBe('compiled · 9 declarations');
  });

  it("says the compiler's own message when the source does not compile", async () => {
    const { compile } = stub({ ok: false, error: 'demo.adl:3: expected a ;' });
    const { container } = render(() => <AdlSourceEditor value={NONE} compile={compile} />);
    fireEvent.input(sourceBox(container), { target: { value: 'module m {' } });
    await vi.advanceTimersByTimeAsync(QUIET_MS);
    expect(statusLine(container)).toBe('demo.adl:3: expected a ;');
  });
});

// --- the debounce -------------------------------------------------------

describe('the compile', () => {
  it('runs once per quiet period, however many keys were pressed', async () => {
    const { compile, calls } = stub();
    const { container } = render(() => <AdlSourceEditor value={NONE} compile={compile} />);
    const box = sourceBox(container);

    fireEvent.input(box, { target: { value: 'm' } });
    await vi.advanceTimersByTimeAsync(QUIET_MS - 100);
    fireEvent.input(box, { target: { value: 'mo' } });
    await vi.advanceTimersByTimeAsync(QUIET_MS - 100);
    fireEvent.input(box, { target: { value: 'mod' } });
    expect(calls).toEqual([]);

    await vi.advanceTimersByTimeAsync(QUIET_MS);
    expect(calls).toEqual(['mod']);
  });

  it('does not run on the opening text', async () => {
    const { compile, calls } = stub();
    render(() => <AdlSourceEditor value={adl({ source: 'module m {};' })} compile={compile} />);
    await vi.advanceTimersByTimeAsync(QUIET_MS * 2);
    expect(calls).toEqual([]);
  });

  it('does not run on an empty source', async () => {
    const { compile, calls } = stub();
    const { container } = render(() => (
      <AdlSourceEditor value={adl({ source: 'module m {};' })} compile={compile} />
    ));
    fireEvent.input(sourceBox(container), { target: { value: '  ' } });
    await vi.advanceTimersByTimeAsync(QUIET_MS * 2);
    expect(calls).toEqual([]);
  });
});

// --- what goes out ------------------------------------------------------

describe('what the editor reports', () => {
  it('reports null while the source does not compile', async () => {
    const { compile } = stub({ ok: false, error: 'no' });
    const seen: (ValueTypeValue | null)[] = [];
    const { container } = render(() => (
      <AdlSourceEditor value={NONE} compile={compile} onChange={(v) => seen.push(v)} />
    ));
    fireEvent.input(sourceBox(container), { target: { value: 'module m {' } });
    await vi.advanceTimersByTimeAsync(QUIET_MS);
    expect(seen.at(-1)).toBeNull();
  });

  it('reports the source, the declaration and the AST after a good compile', async () => {
    const { compile } = stub();
    const seen: (ValueTypeValue | null)[] = [];
    const { container } = render(() => (
      <AdlSourceEditor value={NONE} compile={compile} onChange={(v) => seen.push(v)} />
    ));
    fireEvent.input(sourceBox(container), { target: { value: 'module demo { };' } });
    await vi.advanceTimersByTimeAsync(QUIET_MS);

    const last = seen.at(-1);
    expect(last?.kind).toBe('adl');
    if (last?.kind !== 'adl') return;
    expect(last.value.source).toBe('module demo { };');
    expect(last.value.decl).toBe('demo.Address');
    expect(JSON.parse(last.value.ast)).toHaveProperty('demo');
  });

  it('reports every status change to its caller', async () => {
    const { compile } = stub();
    const seen: EditorStatus[] = [];
    const { container } = render(() => (
      <AdlSourceEditor value={NONE} compile={compile} onStatus={(s) => seen.push(s)} />
    ));
    fireEvent.input(sourceBox(container), { target: { value: 'module demo { };' } });
    await vi.advanceTimersByTimeAsync(QUIET_MS);
    expect(seen.map((s) => s.kind)).toContain('compiling');
    expect(seen.at(-1)?.kind).toBe('compiled');
  });
});

// --- the picker and the preview -----------------------------------------

describe('the declaration picker and the preview', () => {
  it('lists the declarations a source with several declares', () => {
    const { compile } = stub();
    const { container } = render(() => (
      <AdlSourceEditor value={adl({ source: 'module demo {};' })} compile={compile} />
    ));
    const picker = container.querySelector<HTMLSelectElement>('[data-part="picker"]');
    expect(picker).not.toBeNull();
    const options = [...(picker?.options ?? [])].map((o) => o.value);
    // A generic has no form of its own, so `demo.Pair` is not offered.
    expect(options).toContain('demo.Address');
    expect(options).toContain('demo.Person');
    expect(options).not.toContain('demo.Pair');
  });

  it('draws the form of the declaration picked', () => {
    const { compile } = stub();
    const { container } = render(() => (
      <AdlSourceEditor value={adl({ source: 'module demo {};', decl: 'demo.Address' })} compile={compile} />
    ));
    const preview = container.querySelector('[data-part="preview"]');
    const labels = [...(preview?.querySelectorAll('[data-field] label') ?? [])].map(
      (l) => l.textContent,
    );
    expect(labels).toEqual(['Street and number', 'Suburb', 'Postcode']);
  });

  it('draws the other form when the picker changes, and reports the new decl', async () => {
    const { compile } = stub();
    const seen: (ValueTypeValue | null)[] = [];
    const { container } = render(() => (
      <AdlSourceEditor
        value={adl({ source: 'module demo {};', decl: 'demo.Address' })}
        compile={compile}
        onChange={(v) => seen.push(v)}
      />
    ));
    const picker = container.querySelector<HTMLSelectElement>('[data-part="picker"]');
    fireEvent.change(picker as HTMLSelectElement, { target: { value: 'demo.Temperature' } });

    const last = seen.at(-1);
    expect(last?.kind === 'adl' ? last.value.decl : null).toBe('demo.Temperature');
    // Temperature is an enum, so the form is one menu and no field rows.
    const preview = container.querySelector('[data-part="preview"]');
    expect(preview?.querySelectorAll('[data-field]').length).toBe(0);
    expect(preview?.querySelector('select')).not.toBeNull();
  });

  it('has no picker when the source declares one type', () => {
    const one = {
      demo: {
        ...astJson.demo,
        decls: { Address: astJson.demo.decls.Address },
      },
    };
    const value: ValueTypeValue = {
      kind: 'adl',
      value: { source: 'module demo {};', decl: 'demo.Address', ast: JSON.stringify(one) },
    };
    const { compile } = stub();
    const { container } = render(() => <AdlSourceEditor value={value} compile={compile} />);
    expect(container.querySelector('[data-part="picker"]')).toBeNull();
    expect(statusLine(container)).toBe('compiled · 1 declaration');
  });
});
