// The preview, 002 section 3: the latest successful build, loaded the
// way a published component is loaded — the hash check kept, a blob
// URL, one Solid through the import map — and drawn against the
// picked type with the same host object the playground builds. The
// digest and blob steps restate web/playground/src/loader.ts, cut to
// one module that never leaves the page.
//
// The preview runs unreviewed code with the page's authority. That is
// the point of the pane, and the page's warning says so on its face.
//
// **The preview can only draw a type whose compiled AST ships with
// the page.** The page has no ADL compiler and the registry never
// compiles ADL, so samples/ holds the ASTs: the seed's, the blank
// door's, the two bundled examples', and the wide demo. A picked type
// outside them is a named state, not a guess.

import {
  CustomRegistry,
  createVEditorFor,
  declChoices,
  HOST_API,
  makeHost,
  modulesFromJson,
  resolverFromModules,
  typeExprOf,
  type ModuleMap,
  type OVEditor,
  type RemoteComponent,
} from '@uireg/adl-ui/model';
import { solidFactory, type SolidElement } from '@uireg/adl-ui/solid';

import uiHelloAst from '../samples/ui_hello-ast.json';
import uiSampleAst from '../samples/ui_sample-ast.json';
import uiDateAst from '../samples/ui_date-ast.json';
import uiCustCompAst from '../samples/ui_cust_comp-ast.json';
import demoAst from '../samples/demo-ast.json';

/** The members a successful build answered. */
export interface BuiltModule {
  js: string;
  jsHash: string;
  css: string;
  cssHash: string;
}

/** What a test may inject. Every member has the page's default. */
export interface PreviewDeps {
  /** The blob import. jsdom cannot import a blob; a test fakes this. */
  importModule?: (text: string) => Promise<unknown>;
  /** Where the built stylesheet lands. Defaults to the document. */
  addStyles?: (css: string) => void;
}

/** What the preview pane draws. */
export type PreviewState =
  | { kind: 'idle' }
  | { kind: 'no-type' }
  | { kind: 'no-ast'; type: string }
  | { kind: 'refused'; message: string }
  | { kind: 'form'; type: string; veditor: OVEditor<unknown, SolidElement> };

// --- the digest, as the playground's loader holds it -------------------

/** The SHA-256 of some text, lower hex, as the build route hashes it. */
export async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * The loader's hash check, kept though the bytes made one round trip:
 * it keeps one loader between the preview and the page (002 section
 * 3). It throws on a mismatch, naming both hashes.
 */
export async function checkDigest(text: string, want: string, what: string): Promise<void> {
  const got = await sha256Hex(text);
  if (got !== want.toLowerCase()) {
    throw new Error(`${what}: the text hashes to ${got}, the build says ${want}`);
  }
}

// --- the bundled ASTs ---------------------------------------------------

/** The compiled samples the page carries, each a combined AST. */
const sampleAsts: unknown[] = [uiHelloAst, uiSampleAst, uiDateAst, uiCustCompAst, demoAst];

/** decl key, as "module.Name", to the modules that declare it. Built
 * once, on the first ask. */
let declMap: Map<string, ModuleMap> | null = null;

function declsOf(): Map<string, ModuleMap> {
  if (declMap !== null) return declMap;
  declMap = new Map();
  for (const ast of sampleAsts) {
    const modules = modulesFromJson(ast);
    for (const choice of declChoices(modules)) {
      if (choice.moduleName.startsWith('sys.') || choice.moduleName === 'sys') continue;
      if (!declMap.has(choice.key)) declMap.set(choice.key, modules);
    }
  }
  return declMap;
}

/** The modules that declare one picked type, or null: the preview
 * then says the AST is not bundled. */
export function modulesForType(picked: string): ModuleMap | null {
  return declsOf().get(picked) ?? null;
}

// --- the chain ----------------------------------------------------------

/** Step 4 and 5 by default: a blob URL over the checked text. */
async function importBlob(text: string): Promise<unknown> {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/javascript' }));
  try {
    return await import(/* @vite-ignore */ url);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** The built stylesheet lands in one style element, replaced per
 * build: a draft's styles change, where a published component's are
 * immutable. */
function replaceStyles(css: string): void {
  let el = document.querySelector<HTMLStyleElement>('style[data-part="ide-preview-styles"]');
  if (el === null) {
    el = document.createElement('style');
    el.dataset.part = 'ide-preview-styles';
    document.head.append(el);
  }
  el.textContent = css;
}

/** The checked, imported component: the playground loader's contract
 * checks, kept word for word. */
async function moduleOf(
  built: BuiltModule,
  importModule: (text: string) => Promise<unknown>,
  addStyles: (css: string) => void,
): Promise<RemoteComponent<SolidElement>> {
  await checkDigest(built.js, built.jsHash, 'component.js');
  if (built.css !== '') {
    await checkDigest(built.css, built.cssHash, 'component.css');
  }
  addStyles(built.css);
  const mod = (await importModule(built.js)) as {
    default?: RemoteComponent<SolidElement>;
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

/**
 * The form the preview draws: the picked type's walk, with the built
 * component registered the way the playground registers a loaded one
 * — byType for every entry of its renders, byAnnotation on
 * common.ui.CustomRenderer for every entry of its keys. A type the
 * component does not match draws with the built-in widgets, which is
 * the truthful answer.
 */
function formOf(
  picked: string,
  modules: ModuleMap,
  component: RemoteComponent<SolidElement>,
): PreviewState {
  const resolver = resolverFromModules(modules);
  const dot = picked.lastIndexOf('.');
  const moduleName = dot > 0 ? picked.slice(0, dot) : '';
  const choice = declChoices(modules, [moduleName]).find((c) => c.key === picked);
  if (choice === undefined) {
    return { kind: 'no-ast', type: picked };
  }
  const typeExpr = typeExprOf(choice);
  const custom = new CustomRegistry<SolidElement>();
  const factory = solidFactory({
    customVEditor: custom.veditorHook,
    customField: custom.fieldHook,
  });
  const host = makeHost(resolver, factory);
  for (const t of component.renders) {
    custom.byType(t.moduleName, t.name, (ctx) => component.veditor(ctx, host));
  }
  for (const key of component.keys) {
    custom.byAnnotation('common.ui', 'CustomRenderer', (ctx, value) =>
      value === key ? component.veditor(ctx, host) : null,
    );
  }
  return {
    kind: 'form',
    type: picked,
    veditor: createVEditorFor(typeExpr, resolver, factory),
  };
}

/**
 * One preview, from one successful build and one picked type. It
 * never throws: a step that fails — the digest, the import, the
 * contract — is a refused state the pane shows loudly.
 */
export async function previewStateOf(
  picked: string | null,
  built: BuiltModule,
  deps: PreviewDeps = {},
): Promise<PreviewState> {
  const importModule = deps.importModule ?? importBlob;
  const addStyles = deps.addStyles ?? replaceStyles;
  if (picked === null) {
    return { kind: 'no-type' };
  }
  const modules = modulesForType(picked);
  if (modules === null) {
    return { kind: 'no-ast', type: picked };
  }
  try {
    const component = await moduleOf(built, importModule, addStyles);
    return formOf(picked, modules, component);
  } catch (e) {
    return { kind: 'refused', message: e instanceof Error ? e.message : String(e) };
  }
}
