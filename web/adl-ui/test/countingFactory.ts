// A factory whose render result is a plain record, not a DOM node.
//
// It is the test's own view layer, and it is the proof that the walk
// is view-layer generic: the same `createVEditorFor` drives this and
// the Solid factory, and `R` is the only difference.

import type {
  CustomContext,
  Factory,
  FieldFns,
  OVEditor,
  VEditorCustomize,
} from '../src/model/index';

/** What a render produced, as data. */
export interface Note {
  kind: 'field' | 'struct' | 'union' | 'maybe' | 'vector' | 'stringmap' | 'void' | 'unimplemented' | 'custom';
  labels: string[];
  docs: (string | undefined)[];
  children?: { name: string; note: Note }[];
  /** The branches of a union, by name. */
  branches?: string[];
  /** Why the walk stopped, for the unimplemented note. */
  reason?: string;
}

export interface CountingOpts {
  customVEditor?: VEditorCustomize<Note>;
  customField?: (ctx: CustomContext) => FieldFns<unknown> | null;
}

export function countingFactory(opts: CountingOpts = {}): Factory<Note> {
  return {
    getCustomVEditor: (ctx): OVEditor<unknown, Note> | null =>
      opts.customVEditor ? opts.customVEditor(ctx) : null,
    getCustomField: (ctx): FieldFns<unknown> | null =>
      opts.customField ? opts.customField(ctx) : null,

    renderFieldEditor: () => ({ kind: 'field', labels: [], docs: [] }),

    renderStructEditor: (props) => ({
      kind: 'struct',
      labels: props.fields.map((f) => f.label),
      docs: props.fields.map((f) => f.doc),
      children: props.fields.map((f) => ({ name: f.name, note: f.render() })),
    }),

    renderUnionEditor: (props) => ({
      kind: 'union',
      labels: props.branches.map((b) => b.label),
      docs: props.branches.map((b) => b.doc),
      branches: props.branches.map((b) => b.name),
    }),

    renderMaybeEditor: (props) => ({
      kind: 'maybe',
      labels: [],
      docs: [],
      children: [{ name: 'just', note: props.render() }],
    }),

    renderVectorEditor: (props) => ({
      kind: 'vector',
      labels: props.indices().map((i) => `${i}`),
      docs: [],
    }),

    renderStringMapEditor: (props) => ({
      kind: 'stringmap',
      labels: props.indices().map((i) => props.key(i)),
      docs: [],
    }),

    renderVoidEditor: () => ({ kind: 'void', labels: [], docs: [] }),

    renderUnimplementedEditor: (props) => ({
      kind: 'unimplemented',
      labels: [],
      docs: [],
      reason: props.reason,
    }),
  };
}
