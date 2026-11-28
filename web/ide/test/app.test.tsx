// The shell, in jsdom: the regions stand, the bar names the registry
// the service put in /config.json, and the picker lists what the
// binding table binds — through a stubbed fetch, as the page's own
// reads are relative and the service is not here.

import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, waitFor } from '@solidjs/testing-library';
import { App } from '../src/App';
import { TypePicker } from '../src/TypePicker';
import type { WireBinding } from '../src/registry';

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

/** The service, as the page sees it: config and the binding table. */
function stubService(registry: string, bindings: WireBinding[]): void {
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
    return new Response('nothing here', { status: 404 });
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the shell', () => {
  it('stands its regions: the editor pane, the preview pane, the picker, the bar', () => {
    stubService('http://127.0.0.1:8099', []);
    const { container } = render(() => <App />);
    expect(container.querySelector('[data-pane="editor"]')).not.toBeNull();
    expect(container.querySelector('[data-pane="preview"]')).not.toBeNull();
    expect(container.querySelector('[data-part="type-picker"]')).not.toBeNull();
    expect(container.querySelector('[data-part="bar"]')).not.toBeNull();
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

  it('lists the bound types, and the pick lands in the preview line', async () => {
    stubService('http://127.0.0.1:8099', [geoloc, date]);
    const { container } = render(() => <App />);
    let select: HTMLSelectElement | null = null;
    await waitFor(() => {
      select = container.querySelector('[data-part="picker-select"]');
      expect(select).not.toBeNull();
    });
    const options = [...(select as unknown as HTMLSelectElement).options].map((o) => o.value);
    expect(options).toEqual(['ui_cust_comp.Geoloc', 'ui_date.Date']);
    // The first bound type stands until a pick.
    expect(container.querySelector('[data-part="preview-note"]')?.textContent).toContain(
      'ui_cust_comp.Geoloc',
    );
    fireEvent.change(select as unknown as HTMLSelectElement, {
      target: { value: 'ui_date.Date' },
    });
    await waitFor(() => {
      expect(container.querySelector('[data-part="preview-note"]')?.textContent).toContain(
        'ui_date.Date',
      );
    });
  });

  it('says so where the registry binds nothing', async () => {
    stubService('http://127.0.0.1:8099', []);
    const { container } = render(() => <App />);
    await waitFor(() => {
      expect(container.querySelector('[data-part="no-bindings"]')?.textContent).toContain(
        'binds nothing yet',
      );
    });
  });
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

  it('says it is reading while nothing answered yet', () => {
    const { container } = render(() => (
      <TypePicker picked={null} onPick={() => {}} />
    ));
    expect(container.textContent).toContain('reading the binding table');
  });
});
