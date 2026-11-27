// The registry wiring, PRD section 3: `?registry=` first, then the
// service's /config.json, then the fallback. The functions are pure,
// so the precedence is tested without a window.

import { describe, expect, it } from 'vitest';
import {
  configuredRegistry,
  fallbackRegistry,
  registryBase,
  registryOverride,
} from '../src/registry';

describe('the registry base', () => {
  it('?registry= wins over everything', () => {
    expect(
      registryBase('?registry=http://other.example:9', 'http://cfg.example:8'),
    ).toBe('http://other.example:9');
  });

  it('the config answers where the URL names nothing', () => {
    expect(registryBase('', 'http://cfg.example:8')).toBe('http://cfg.example:8');
    expect(registryBase('?sample=2', 'http://cfg.example:8')).toBe(
      'http://cfg.example:8',
    );
  });

  it('the fallback stands where nothing names a base', () => {
    expect(registryBase('', null)).toBe(fallbackRegistry);
  });

  it('an empty ?registry= is no override', () => {
    expect(registryOverride('?registry=')).toBeNull();
    expect(registryBase('?registry=', null)).toBe(fallbackRegistry);
  });
});

describe('the config fetch', () => {
  it('answers null where there is no service behind the page', async () => {
    // jsdom has no server, and the relative fetch refuses to resolve;
    // the page then stands on the fallback, as the Vite dev server
    // case does.
    expect(await configuredRegistry()).toBeNull();
  });
});
