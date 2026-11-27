// Where the page's registry base comes from, PRD section 3.
//
// Three sources, strongest first:
//
//   1. `?registry=<url>` in the page's own URL;
//   2. the service's /config.json, which carries `--registry`;
//   3. the fallback, which is where `uireg serve` listens by default.
//
// The fetch is relative, so the page does not care which path it is
// served under. A server with no config.json — the Vite dev server,
// or a plain static host — leaves the fallback standing.

/** The base the page asks when nothing names one. */
export const fallbackRegistry = 'http://127.0.0.1:8099';

/** The `?registry=` override of the page's URL, or null. */
export function registryOverride(search: string): string | null {
  const q = new URLSearchParams(search).get('registry');
  return q === null || q === '' ? null : q;
}

/**
 * The base the page asks: the URL's override first, then the
 * service's config, then the fallback.
 */
export function registryBase(search: string, configured: string | null): string {
  return registryOverride(search) ?? configured ?? fallbackRegistry;
}

/**
 * The `--registry` base the service put in /config.json, or null
 * where there is no service, no config, or no readable body.
 */
export async function configuredRegistry(): Promise<string | null> {
  try {
    const res = await fetch('./config.json');
    if (!res.ok) return null;
    const data: unknown = await res.json();
    if (typeof data !== 'object' || data === null) return null;
    const r = (data as { registry?: unknown }).registry;
    return typeof r === 'string' && r !== '' ? r : null;
  } catch {
    return null;
  }
}
