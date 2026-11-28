// The Solid view layer: one component per shape the walk meets.
//
// The factory is the only file that knows about the DOM. It is
// handed thunks of state and callbacks for events, and it decides
// the widget. A second view layer -- a terminal, a canvas, a
// different design system -- is a second file beside this one, with
// the same walk behind it.
//
// # Why a thunk, and what it buys
//
// Each `render*` is called once, when the editor is built. The JSX
// it returns reads `props.state()` as it draws, so a keystroke
// writes one input's value and touches nothing else. The caret stays
// where it was, which is the whole reason the Solid port changed the
// signature; src/model/veditor.ts says it at length.

import { For, Index, Show, createMemo, createSignal, type JSX } from 'solid-js';
import type * as adlast from '@uireg/adl-runtime/sys/adlast';
import type {
  Factory,
  FieldEditorProps,
  MaybeEditorProps,
  StringMapEditorProps,
  StructEditorProps,
  TableEditorProps,
  UnimplementedProps,
  UnionEditorProps,
  VectorEditorProps,
} from '../model/factory';
import type { CustomContext, VEditorCustomize } from '../model/factory';
import type { FieldFns } from '../model/fields';
import type { OVEditor } from '../model/veditor';
import { typeLabel } from '../model/create';
import styles from './adlui.module.css';

/** What a Solid factory renders. */
export type SolidElement = JSX.Element;

/** The hooks a caller adds to the stock factory. */
export interface SolidFactoryOpts {
  customVEditor?: VEditorCustomize<SolidElement>;
  customField?: (ctx: CustomContext) => FieldFns<unknown> | null;
}

/** The stock Solid factory, with no custom editor registered. */
export function solidFactory(opts: SolidFactoryOpts = {}): Factory<SolidElement> {
  return {
    getCustomVEditor: (ctx): OVEditor<unknown, SolidElement> | null =>
      opts.customVEditor ? opts.customVEditor(ctx) : null,
    getCustomField: (ctx): FieldFns<unknown> | null =>
      opts.customField ? opts.customField(ctx) : null,

    renderFieldEditor: (props) => <FieldEditor {...props} />,
    renderStructEditor: (props) => <StructEditor {...props} />,
    renderUnionEditor: (props) => <UnionEditor {...props} />,
    renderMaybeEditor: (props) => <MaybeEditor {...props} />,
    renderVectorEditor: (props) => <VectorEditor {...props} />,
    renderStringMapEditor: (props) => <StringMapEditor {...props} />,
    renderTableEditor: (props) => <TableEditor {...props} />,
    renderVoidEditor: () => <span class={styles.void}>no value</span>,
    renderUnimplementedEditor: (props) => <Unimplemented {...props} />,
  };
}

// --- the leaf --------------------------------------------------------

/** The widget a type asks for. */
type Widget = 'check' | 'area' | 'text';

function widgetFor(te: adlast.TypeExpr): Widget {
  const name = primitiveName(te);
  if (name === 'Bool') return 'check';
  if (name === 'Json') return 'area';
  return 'text';
}

/**
 * The primitive a type expression is, looking through one layer of
 * `Maybe` and `Nullable`: those two reach a text box as one field,
 * and the widget is the inner type's.
 */
function primitiveName(te: adlast.TypeExpr): string | null {
  if (te.typeRef.kind === 'primitive') {
    if (te.typeRef.value === 'Nullable') return primitiveName(te.parameters[0]);
    return te.typeRef.value;
  }
  if (
    te.typeRef.kind === 'reference' &&
    te.typeRef.value.moduleName === 'sys.types' &&
    te.typeRef.value.name === 'Maybe'
  ) {
    return primitiveName(te.parameters[0]);
  }
  return null;
}

function FieldEditor(props: FieldEditorProps): JSX.Element {
  const error = createMemo(() => props.fieldfns.validate(props.state()));
  const widget = createMemo(() => widgetFor(props.typeExpr));
  return (
    <span class={styles.field} data-invalid={error() !== null ? '' : undefined}>
      <Show when={widget() === 'check'}>
        <input
          class={styles.check}
          type="checkbox"
          checked={props.state() === 'true'}
          onChange={(e) => props.onUpdate(e.currentTarget.checked ? 'true' : 'false')}
        />
      </Show>
      <Show when={widget() === 'area'}>
        <textarea
          class={styles.area}
          rows={4}
          value={props.state()}
          onInput={(e) => props.onUpdate(e.currentTarget.value)}
        />
      </Show>
      <Show when={widget() === 'text'}>
        <input
          class={styles.text}
          type="text"
          value={props.state()}
          placeholder={typeLabel(props.typeExpr)}
          onInput={(e) => props.onUpdate(e.currentTarget.value)}
        />
      </Show>
      <Show when={error()}>{(msg) => <span class={styles.error}>{msg()}</span>}</Show>
    </span>
  );
}

// --- the shapes ------------------------------------------------------

function StructEditor(props: StructEditorProps<SolidElement>): JSX.Element {
  return (
    <div class={styles.struct} data-decl={props.decl?.decl.name}>
      <For each={props.fields}>
        {(f) => (
          <div class={styles.row} data-field={f.name}>
            <label class={styles.label} title={f.doc}>
              {f.label}
            </label>
            <div class={styles.value}>
              {f.render()}
              <Show when={f.doc}>{(doc) => <p class={styles.doc}>{doc()}</p>}</Show>
            </div>
          </div>
        )}
      </For>
    </div>
  );
}

function UnionEditor(props: UnionEditorProps<SolidElement>): JSX.Element {
  const branch = createMemo(() => props.branches.find((b) => b.name === props.current()));
  return (
    <div class={styles.union} data-decl={props.decl?.decl.name}>
      <select
        class={styles.select}
        value={props.current() ?? ''}
        onChange={(e) => props.select(e.currentTarget.value === '' ? null : e.currentTarget.value)}
      >
        <option value="">choose…</option>
        <For each={props.branches}>{(b) => <option value={b.name}>{b.label}</option>}</For>
      </select>
      {/* `keyed` rebuilds the branch's editor when the branch
          changes; the editor instance behind it is kept, so a switch
          away and back shows what was typed. */}
      <Show when={props.current()} keyed>
        {(name) => (
          <Show when={branch()?.isVoid !== true}>
            <div class={styles.branch}>{props.renderBranch(name)}</div>
          </Show>
        )}
      </Show>
    </div>
  );
}

function MaybeEditor(props: MaybeEditorProps<SolidElement>): JSX.Element {
  // The inner editor is built once, and hidden rather than dropped,
  // so clearing and setting the tick does not lose what was typed.
  const inner = props.render();
  return (
    <span class={styles.maybe}>
      <input
        class={styles.check}
        type="checkbox"
        checked={props.isActive()}
        onChange={() => props.toggle()}
      />
      <span class={styles.maybeInner} data-active={props.isActive() ? '' : undefined}>
        <Show when={props.isActive()}>{inner}</Show>
      </span>
    </span>
  );
}

function VectorEditor(props: VectorEditorProps<SolidElement>): JSX.Element {
  return (
    <div class={styles.vector}>
      {/* Add sits in the header, not under the last row: a row
          added under the button would move the button away from the
          pointer. */}
      <div class={styles.listHead}>
        <button class={styles.add} type="button" onClick={() => props.add()}>
          + add
        </button>
      </div>
      <Index each={props.indices()}>
        {(_index, i) => (
          <div class={styles.item}>
            <span class={styles.itemNo}>{i}</span>
            <div class={styles.itemValue}>{props.render(i)}</div>
            <span class={styles.itemButtons}>
              <button type="button" title="move up" onClick={() => props.move(i, i - 1)}>
                ↑
              </button>
              <button type="button" title="move down" onClick={() => props.move(i, i + 1)}>
                ↓
              </button>
              <button type="button" title="remove" onClick={() => props.remove(i)}>
                ✕
              </button>
            </span>
          </div>
        )}
      </Index>
    </div>
  );
}

function StringMapEditor(props: StringMapEditorProps<SolidElement>): JSX.Element {
  return (
    <div class={styles.vector}>
      <div class={styles.listHead}>
        <button class={styles.add} type="button" onClick={() => props.add()}>
          + add
        </button>
      </div>
      <Index each={props.indices()}>
        {(_index, i) => (
          <div class={styles.item}>
            <input
              class={styles.mapKey}
              type="text"
              placeholder="key"
              value={props.key(i)}
              onInput={(e) => props.setKey(i, e.currentTarget.value)}
            />
            <div class={styles.itemValue}>{props.render(i)}</div>
            <span class={styles.itemButtons}>
              <button type="button" title="remove" onClick={() => props.remove(i)}>
                ✕
              </button>
            </span>
          </div>
        )}
      </Index>
    </div>
  );
}

/**
 * A vector as a table: one line per element, and the open row's own
 * form under it.
 *
 * Which row is open is the view's own state and not the editor's: it
 * is where the eye is, not part of the value. A row that holds no
 * value yet shows empty cells and carries its reasons as a tooltip,
 * so the table never hides a fault.
 */
function TableEditor(props: TableEditorProps<SolidElement>): JSX.Element {
  const [open, setOpen] = createSignal<number | null>(null);
  const toggle = (index: number): void => {
    setOpen(open() === index ? null : index);
  };
  return (
    <div class={styles.table} data-decl={props.decl?.decl.name}>
      {/* Add is in the header, for the reason the vector's is. */}
      <div class={styles.listHead}>
        <button class={styles.add} type="button" onClick={() => props.add()}>
          + add
        </button>
      </div>
      <table class={styles.grid}>
        <thead>
          <tr>
            <th class={styles.rowNo}>#</th>
            <For each={props.columns}>{(c) => <th title={c.doc}>{c.label}</th>}</For>
            <th class={styles.itemButtons} />
          </tr>
        </thead>
        <tbody>
          <Index each={props.rows()}>
            {(row, i) => (
              <>
                <tr
                  class={styles.gridRow}
                  data-open={open() === i ? '' : undefined}
                  data-invalid={row().errors.length > 0 ? '' : undefined}
                  title={row().errors.join('; ') || undefined}
                >
                  <td class={styles.rowNo}>
                    <button type="button" title="open the row" onClick={() => toggle(i)}>
                      {open() === i ? '▾' : '▸'} {i}
                    </button>
                  </td>
                  <Index each={row().cells}>{(cell) => <td class={styles.cell}>{cell()}</td>}</Index>
                  <td class={styles.itemButtons}>
                    <button type="button" title="move up" onClick={() => props.move(i, i - 1)}>
                      ↑
                    </button>
                    <button type="button" title="move down" onClick={() => props.move(i, i + 1)}>
                      ↓
                    </button>
                    <button
                      type="button"
                      title="remove"
                      onClick={() => {
                        setOpen(null);
                        props.remove(i);
                      }}
                    >
                      ✕
                    </button>
                  </td>
                </tr>
                <Show when={open() === i}>
                  <tr class={styles.editRow}>
                    <td colSpan={props.columns.length + 2}>{props.render(i)}</td>
                  </tr>
                </Show>
              </>
            )}
          </Index>
        </tbody>
      </table>
    </div>
  );
}

function Unimplemented(props: UnimplementedProps): JSX.Element {
  return (
    <span class={styles.unimplemented}>
      {typeLabel(props.typeExpr)}: {props.reason}
    </span>
  );
}
