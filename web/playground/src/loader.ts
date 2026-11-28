// The loader: resolve, fetch, digest, blob, import — the proof
// page's chain (proof/proof.js in this repository), with the hash
// check kept. PRD section 5 is the argument.
//
// The chain, per hit the registry answers:
//
//   1. resolve: one GET /v1/resolve, every type of the sample's AST;
//   2. fetch:   the component's module bytes, under Answer.base;
//   3. digest:  SHA-256 of the bytes against the manifest's sha256.
//      A mismatch **refuses the component**, loudly, and loads
//      nothing of it;
//   4. blob:    a blob URL over the checked bytes;
//   5. import:  the module; its default export is the component.
//
// A stylesheet member takes the same fetch and the same digest check,
// and lands in the page's own document.
//
// The network and the import are injectable, so a test drives the
// chain with no server and no blob support, and the live hand pass
// (test/handpass.sh, which runs test/live.test.ts) drives it against
// a seeded registry.

import { HOST_API, type RemoteComponent } from '@uireg/adl-ui/model';

// --- the wire, as adl/uireg.adl declares it --------------------------

/** uireg.TypeName on the wire. */
export interface WireTypeName {
  moduleName: string;
  name: string;
}

/** uireg.FileRef on the wire. */
export interface WireFileRef {
  path: string;
  sha256: string;
  size: number;
}

/** sys.types.Maybe<T> as ADL JSON writes it. */
export type WireMaybe<T> = { just: T } | { nothing: null };

/** uireg.Manifest on the wire. */
export interface WireManifest {
  name: string;
  version: string;
  summary: string;
  api: string;
  renders: WireTypeName[];
  keys: string[];
  peers: string[];
  jsModule: WireFileRef;
  styles: WireMaybe<WireFileRef>;
  adl: WireFileRef[];
}

/** uireg.Hit on the wire. */
export interface WireHit {
  typeName: WireTypeName;
  key: string;
  component: string;
  version: string;
  manifest: WireManifest;
}

/** uireg.Answer on the wire. */
export interface WireAnswer {
  base: string;
  hits: WireHit[];
}

/**
 * One entry of GET /v1/index.json. `stores` is parallel to
 * `versions` where the registry writes it; an index that predates
 * the field reads the same way, and the store cell is then blank.
 */
export interface WireIndexEntry {
  name: string;
  versions: string[];
  stores?: string[];
}

// --- the digest -------------------------------------------------------

/** The SHA-256 of some bytes, as the manifest writes it: lower hex. */
export async function sha256Hex(bytes: ArrayBuffer | Uint8Array): Promise<string> {
  const buf = bytes instanceof Uint8Array ? (bytes.slice().buffer as ArrayBuffer) : bytes;
  const digest = await crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * The hash check of the chain's step 3. It throws on a mismatch,
 * naming the member and both hashes, so the refusal is loud and says
 * what differed. Nothing of a refused member is used.
 */
export async function checkDigest(
  bytes: ArrayBuffer | Uint8Array,
  want: string,
  what: string,
): Promise<void> {
  const got = await sha256Hex(bytes);
  if (got !== want.toLowerCase()) {
    throw new Error(`${what}: the bytes hash to ${got}, the manifest says ${want}`);
  }
}

// --- the chain's pieces ----------------------------------------------

/** What a test may inject. Every member has the page's default. */
export interface LoaderDeps {
  /** The network. Defaults to the page's fetch. */
  fetch?: typeof fetch;
  /** Step 4 and 5: the checked text, run as a module. */
  importModule?: (text: string) => Promise<unknown>;
  /** Where a checked stylesheet lands. Defaults to the document. */
  addStyles?: (css: string, name: string) => void;
}

/** One loaded component: a line of the registry bar. */
export interface LoadedComponent<R = unknown> {
  /** The type the hit answered, as "module.Name". */
  typeName: string;
  component: string;
  version: string;
  /** The store that answered, or '' against an index without it. */
  store: string;
  /** The module's default export, checked and imported. */
  module: RemoteComponent<R>;
}

/** What one load did. The bar renders both lists. */
export interface LoadResult<R = unknown> {
  loaded: LoadedComponent<R>[];
  /** One line per component refused, loud in the bar. */
  refusals: string[];
}

/** The URL of one member of one version, under Answer.base. */
export function memberUrl(base: string, name: string, version: string, path: string): string {
  const parts = path.split('/').map(encodeURIComponent).join('/');
  return base + encodeURIComponent(name) + '/' + encodeURIComponent(version) + '/' + parts;
}

/** One GET /v1/resolve, every type in one ask. */
export async function resolveTypes(
  base: string,
  types: string[],
  fetchFn: typeof fetch = fetch,
): Promise<WireAnswer> {
  const q = types.map((t) => 'type=' + encodeURIComponent(t)).join('&');
  const res = await fetchFn(`${base.replace(/\/$/, '')}/v1/resolve?${q}`);
  if (!res.ok) {
    throw new Error(`GET /v1/resolve answered ${res.status}`);
  }
  return (await res.json()) as WireAnswer;
}

/**
 * The store of one version, from the index: Stores[i] holds
 * Versions[i]. '' where the index has no field, or does not hold the
 * version — blank, not wrong.
 */
export function storeOf(index: WireIndexEntry[], component: string, version: string): string {
  const entry = index.find((e) => e.name === component);
  if (entry === undefined || entry.stores === undefined) return '';
  const at = entry.versions.indexOf(version);
  return at >= 0 ? (entry.stores[at] ?? '') : '';
}

/** The index, for the bar's store column. A failure is an empty one. */
async function indexOf(base: string, fetchFn: typeof fetch): Promise<WireIndexEntry[]> {
  try {
    const res = await fetchFn(`${base.replace(/\/$/, '')}/v1/index.json`);
    if (!res.ok) return [];
    const body = (await res.json()) as { components?: WireIndexEntry[] };
    return body.components ?? [];
  } catch {
    return [];
  }
}

/** Step 4 and 5 by default: a blob URL over the checked text. */
async function importBlob(text: string): Promise<unknown> {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/javascript' }));
  try {
    return await import(/* @vite-ignore */ url);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** A checked stylesheet lands in the page's own document, once. */
function addStylesToDocument(css: string, name: string): void {
  if (document.querySelector(`style[data-component="${name}"]`) !== null) return;
  const el = document.createElement('style');
  el.dataset.component = name;
  el.textContent = css;
  document.head.append(el);
}

/** The module.Name a hit names. */
function dotted(t: WireTypeName): string {
  return `${t.moduleName}.${t.name}`;
}

/** Fetch one member and keep the hash check. */
async function member(
  base: string,
  hit: WireHit,
  ref: WireFileRef,
  fetchFn: typeof fetch,
): Promise<ArrayBuffer> {
  const url = memberUrl(base, hit.component, hit.version, ref.path);
  const res = await fetchFn(url);
  if (!res.ok) {
    throw new Error(`GET ${ref.path} answered ${res.status}`);
  }
  const bytes = await res.arrayBuffer();
  await checkDigest(bytes, ref.sha256, ref.path);
  return bytes;
}

/** Steps 2 to 5 for one hit: the checked, imported component. */
async function moduleOf<R>(
  answer: WireAnswer,
  hit: WireHit,
  fetchFn: typeof fetch,
  importModule: (text: string) => Promise<unknown>,
  addStyles: (css: string, name: string) => void,
): Promise<RemoteComponent<R>> {
  const m = hit.manifest;
  const bytes = await member(answer.base, hit, m.jsModule, fetchFn);
  if ('just' in m.styles) {
    const css = await member(answer.base, hit, m.styles.just, fetchFn);
    addStyles(new TextDecoder().decode(css), `${hit.component}@${hit.version}`);
  }
  const mod = (await importModule(new TextDecoder().decode(bytes))) as {
    default?: RemoteComponent<R>;
  };
  const component = mod?.default;
  if (component === undefined || typeof component.veditor !== 'function') {
    throw new Error('the module has no component as its default export');
  }
  if (component.api !== HOST_API) {
    throw new Error(`the component's api is ${component.api}; this page implements ${HOST_API}`);
  }
  return component;
}

/** Pick the highest semver version in a list, falling back to the last entry. */
function latestVersion(versions: string[]): string | undefined {
  if (versions.length === 0) return undefined;
  let best = versions[0];
  for (let i = 1; i < versions.length; i += 1) {
    if (compareVersions(versions[i], best) >= 0) {
      best = versions[i];
    }
  }
  return best;
}

function compareVersions(a: string, b: string): number {
  const pa = a.split('-')[0].split('.').map(Number);
  const pb = b.split('-')[0].split('.').map(Number);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i += 1) {
    const na = Number.isFinite(pa[i]) ? pa[i] : 0;
    const nb = Number.isFinite(pb[i]) ? pb[i] : 0;
    if (na !== nb) return na - nb;
  }
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Fetch one component version's manifest.json, or null when absent. */
async function fetchManifest(
  answerBase: string,
  name: string,
  version: string,
  fetchFn: typeof fetch,
): Promise<WireManifest | null> {
  try {
    const res = await fetchFn(memberUrl(answerBase, name, version, 'manifest.json'));
    if (!res.ok) return null;
    return (await res.json()) as WireManifest;
  } catch {
    return null;
  }
}

/**
 * The whole chain, for every type given, against one registry base.
 *
 * It never throws: a type nothing answers is simply not in `loaded`,
 * and the form draws it with the built-in widgets; a component that
 * fails a step — the fetch, the digest, the api — is one line of
 * `refusals`, and the bar says so loudly.
 *
 * When `rendererKeys` names `@CustomRenderer` keys not already answered
 * by a resolved type hit, the loader scans the registry's index and
 * checks each component's latest manifest for matching `keys`, applying
 * the same digest and API checks before loading.
 */
export async function loadComponents<R = unknown>(
  base: string,
  types: string[],
  deps: LoaderDeps = {},
  rendererKeys: string[] = [],
): Promise<LoadResult<R>> {
  const fetchFn = deps.fetch ?? ((...args: Parameters<typeof fetch>) => fetch(...args));
  const importModule = deps.importModule ?? importBlob;
  const addStyles = deps.addStyles ?? addStylesToDocument;
  const out: LoadResult<R> = { loaded: [], refusals: [] };

  if (types.length === 0 && rendererKeys.length === 0) return out;

  let answer: WireAnswer = { base: `${base.replace(/\/$/, '')}/v1/c/`, hits: [] };
  if (types.length > 0) {
    try {
      answer = await resolveTypes(base, types, fetchFn);
    } catch (e) {
      out.refusals.push(`resolve against ${base}: ${e instanceof Error ? e.message : String(e)}`);
      return out;
    }
  }

  const remainingKeys = new Set(rendererKeys);
  if (answer.hits.length === 0 && remainingKeys.size === 0) return out;

  const index = await indexOf(base, fetchFn);

  // One import per component@version: two hits may name one module,
  // and the second must reuse the first's import, not run it twice.
  const held = new Map<string, Promise<RemoteComponent<R>>>();
  for (const hit of answer.hits) {
    const key = `${hit.component}@${hit.version}`;
    let pending = held.get(key);
    if (pending === undefined) {
      pending = moduleOf<R>(answer, hit, fetchFn, importModule, addStyles);
      held.set(key, pending);
    }
    try {
      const mod = await pending;
      for (const k of mod.keys) remainingKeys.delete(k);
      out.loaded.push({
        typeName: dotted(hit.typeName),
        component: hit.component,
        version: hit.version,
        store: storeOf(index, hit.component, hit.version),
        module: mod,
      });
    } catch (e) {
      out.refusals.push(
        `${dotted(hit.typeName)} from ${key}: ${e instanceof Error ? e.message : String(e)}`,
      );
    }
  }

  if (remainingKeys.size === 0 || index.length === 0) return out;

  const answerBase = answer.base !== '' ? answer.base : `${base.replace(/\/$/, '')}/v1/c/`;
  const answerForBase: WireAnswer = { base: answerBase, hits: answer.hits };

  for (const entry of index) {
    if (remainingKeys.size === 0) break;
    const version = latestVersion(entry.versions);
    if (version === undefined) continue;
    const manifest = await fetchManifest(answerBase, entry.name, version, fetchFn);
    if (manifest === null || !Array.isArray(manifest.keys)) continue;
    const matched = manifest.keys.filter((k) => remainingKeys.has(k));
    if (matched.length === 0) continue;

    const compKey = `${manifest.name}@${manifest.version}`;
    const syntheticHit: WireHit = {
      typeName: manifest.renders[0] ?? { moduleName: 'common.ui', name: 'CustomRenderer' },
      key: `@CustomRenderer "${matched[0]}"`,
      component: manifest.name,
      version: manifest.version,
      manifest,
    };
    let pending = held.get(compKey);
    if (pending === undefined) {
      pending = moduleOf<R>(answerForBase, syntheticHit, fetchFn, importModule, addStyles);
      held.set(compKey, pending);
    }
    try {
      const mod = await pending;
      for (const k of matched) {
        remainingKeys.delete(k);
        out.loaded.push({
          typeName: `@CustomRenderer "${k}"`,
          component: manifest.name,
          version: manifest.version,
          store: storeOf(index, manifest.name, manifest.version),
          module: mod,
        });
      }
    } catch (e) {
      for (const k of matched) {
        remainingKeys.delete(k);
        out.refusals.push(
          `@CustomRenderer "${k}" from ${compKey}: ${e instanceof Error ? e.message : String(e)}`,
        );
      }
    }
  }

  return out;
}
