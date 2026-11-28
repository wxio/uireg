// What the page knows of the registry, and how it learns it.
//
// The page asks the IDE service, never the registry: the service
// holds the one registry client (010 prd section 1), and the page's
// fetches are relative, so the page does not care which path it is
// served under.
//
//   - GET ./config.json names the registry the service speaks to;
//     the bar shows it. There is no `?registry=` override here: the
//     service's client is the flag's, and a page-side override would
//     name a registry the service does not ask.
//   - GET ./v1/bindings.json is the registry's binding table, read
//     through the service's client. The type picker reads it, so the
//     page knows what a component could answer.

// --- the wire, as adl/uireg.adl declares it --------------------------

/** uireg.TypeName on the wire. */
export interface WireTypeName {
  moduleName: string;
  name: string;
}

/**
 * uireg.Selector on the wire: a one-key object per branch, as
 * `{"user":"alice"}` or `{"everyone":null}`. A bare branch name as a
 * string is taken too, as ADL JSON readers do.
 */
export type WireSelector = string | Partial<Record<'user' | 'role' | 'flag', string>> | { everyone: null };

/** uireg.Binding on the wire, as GET /v1/bindings.json answers it. */
export interface WireBinding {
  selector: WireSelector;
  typeName: WireTypeName;
  component: string;
  versionRange: string;
}

/** A type's one display name, as "ui_cust_comp.Geoloc". */
export function typeLabel(tn: WireTypeName): string {
  return `${tn.moduleName}.${tn.name}`;
}

/** A selector's one display name, as "everyone" or "flag:beta-map". */
export function selectorLabel(sel: WireSelector): string {
  if (typeof sel === 'string') return sel;
  const [branch, value] = Object.entries(sel)[0] ?? ['?', null];
  return value === null || value === undefined ? branch : `${branch}:${String(value)}`;
}

// --- the two reads ----------------------------------------------------

/**
 * The registry base the service speaks to, from ./config.json, or
 * null where there is no service, no config, or no readable body —
 * the Vite dev server, or a plain static host.
 */
export async function configuredRegistry(fetchFn: typeof fetch = fetch): Promise<string | null> {
  try {
    const res = await fetchFn('./config.json');
    if (!res.ok) return null;
    const data: unknown = await res.json();
    if (typeof data !== 'object' || data === null) return null;
    const r = (data as { registry?: unknown }).registry;
    return typeof r === 'string' && r !== '' ? r : null;
  } catch {
    return null;
  }
}

/** What a bindings read came to: the table, or one loud sentence. */
export type BindingsState =
  | { kind: 'ok'; bindings: WireBinding[] }
  | { kind: 'failed'; message: string };

/**
 * The binding table, through the service. It never throws: a refusal
 * — the service down, the registry behind it down (a 502 with the
 * client's sentence), or a body that is not a table — is a state the
 * picker shows.
 */
export async function fetchBindings(fetchFn: typeof fetch = fetch): Promise<BindingsState> {
  try {
    const res = await fetchFn('./v1/bindings.json');
    if (!res.ok) {
      const body = (await res.text()).trim();
      return { kind: 'failed', message: body !== '' ? body : `the service answered ${res.status}` };
    }
    const data: unknown = await res.json();
    if (!Array.isArray(data)) {
      return { kind: 'failed', message: 'the binding table is not an array' };
    }
    return { kind: 'ok', bindings: data as WireBinding[] };
  } catch (e) {
    return { kind: 'failed', message: e instanceof Error ? e.message : String(e) };
  }
}

/**
 * The types a component could answer: each bound type once, in the
 * table's order. The picker lists these; a type bound by several
 * selectors is still one choice.
 */
export function boundTypes(bindings: WireBinding[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const b of bindings) {
    const label = typeLabel(b.typeName);
    if (seen.has(label)) continue;
    seen.add(label);
    out.push(label);
  }
  return out;
}
