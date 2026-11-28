// The manifest pane's model: uireg.json as fields, not raw JSON —
// 002 section 1. The text in the file set is the one truth; the pane
// reads fields out of it and writes a whole new text back per edit,
// so the editor's uireg.json tab and the form cannot disagree.

/** uireg.TypeName in the manifest's renders. */
interface WireTypeName {
  moduleName: string;
  name: string;
}

/** The manifest's editable fields. renders is flattened to
 * "module.Name" strings — the shape a person types. */
export interface ManifestFields {
  name: string;
  version: string;
  summary: string;
  api: string;
  renders: string[];
  keys: string[];
  peers: string[];
}

/** What a read came to: the fields, or why the text is not a manifest. */
export type ManifestState =
  | { kind: 'ok'; fields: ManifestFields }
  | { kind: 'bad'; message: string };

/** A type name, dotted. */
function dotted(t: unknown): string {
  const tn = t as Partial<WireTypeName>;
  return `${tn.moduleName ?? ''}.${tn.name ?? ''}`;
}

/** A dotted name, split at its last dot — the registry's own split. */
function typeName(s: string): WireTypeName {
  const dot = s.lastIndexOf('.');
  if (dot <= 0) {
    return { moduleName: '', name: s };
  }
  return { moduleName: s.slice(0, dot), name: s.slice(dot + 1) };
}

/** The strings of a field that is a string array on the wire. */
function strings(v: unknown): string[] {
  return Array.isArray(v) ? v.map((s) => String(s)) : [];
}

/** The fields of one uireg.json text. A text that does not parse, or
 * is not an object, is a bad state with the parser's sentence. */
export function readManifest(text: string): ManifestState {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (e) {
    return { kind: 'bad', message: e instanceof Error ? e.message : String(e) };
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    return { kind: 'bad', message: 'uireg.json is not an object' };
  }
  const m = data as Record<string, unknown>;
  return {
    kind: 'ok',
    fields: {
      name: typeof m.name === 'string' ? m.name : '',
      version: typeof m.version === 'string' ? m.version : '',
      summary: typeof m.summary === 'string' ? m.summary : '',
      api: typeof m.api === 'string' ? m.api : '',
      renders: Array.isArray(m.renders) ? m.renders.map(dotted) : [],
      keys: strings(m.keys),
      peers: strings(m.peers),
    },
  };
}

/** The types a manifest renders, for the picker. Empty where the text
 * does not parse. */
export function rendersOf(text: string): string[] {
  const state = readManifest(text);
  return state.kind === 'ok' ? state.fields.renders.filter((r) => !r.startsWith('.')) : [];
}

/**
 * One field's edit, written back as the whole text. The unknown keys
 * — the scaffold's `"//"` note among them — survive the round trip.
 * null where the current text does not parse: the pane then points at
 * the editor rather than writing over a person's half-typed JSON.
 */
export function writeManifest(
  text: string,
  patch: Partial<ManifestFields>,
): string | null {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    return null;
  }
  const m = { ...(data as Record<string, unknown>) };
  if (patch.name !== undefined) m.name = patch.name;
  if (patch.version !== undefined) m.version = patch.version;
  if (patch.summary !== undefined) m.summary = patch.summary;
  if (patch.api !== undefined) m.api = patch.api;
  if (patch.renders !== undefined) m.renders = patch.renders.map(typeName);
  if (patch.keys !== undefined) m.keys = [...patch.keys];
  if (patch.peers !== undefined) m.peers = [...patch.peers];
  return JSON.stringify(m, null, 2) + '\n';
}

/** A comma-separated box's list: trimmed, the empties dropped. */
export function listOf(raw: string): string[] {
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s !== '');
}
