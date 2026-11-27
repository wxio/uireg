// The Solid view layer, in jsdom.
//
// The first test is the one that justifies the port's one design
// change. A React `render(state)` rebuilds the subtree on every
// keystroke; the DOM node is then a new node, and the caret is
// gone. Here the node is the same node, and the focus is still on
// it.

import { describe, expect, it } from 'vitest';
import { fireEvent, render } from '@solidjs/testing-library';
import astJson from './demo-ast.json';
import {
  createVEditorFor,
  declChoices,
  modulesFromJson,
  resolverFromModules,
  typeExprOf,
  type ModuleMap,
  type OVEditor,
  type Validated,
} from '../src/model/index';
import { AdlForm, solidFactory, type SolidElement } from '../src/solid/index';

const modules: ModuleMap = modulesFromJson(astJson);
const resolver = resolverFromModules(modules);

function editorFor(name: string): OVEditor<unknown, SolidElement> {
  const choice = declChoices(modules, ['demo']).find((c) => c.name === name);
  if (choice === undefined) throw new Error(`${name} is not in the fixture`);
  return createVEditorFor(typeExprOf(choice), resolver, solidFactory());
}

describe('the derived form', () => {
  it('draws one labelled row per field', () => {
    const { container } = render(() => <AdlForm veditor={editorFor('Address')} />);
    const labels = [...container.querySelectorAll('label')].map((l) => l.textContent);
    expect(labels).toEqual(['Street and number', 'Suburb', 'Postcode']);
  });

  it('shows the ADL default in the box', () => {
    const { container } = render(() => <AdlForm veditor={editorFor('Address')} />);
    const postcode = container.querySelector<HTMLInputElement>(
      '[data-field="postcode"] input',
    );
    expect(postcode?.value).toBe('3000');
  });

  it('keeps the input node and its focus across a keystroke', () => {
    const { container } = render(() => <AdlForm veditor={editorFor('Address')} />);
    const street = container.querySelector<HTMLInputElement>('[data-field="street"] input');
    const suburb = container.querySelector<HTMLInputElement>('[data-field="suburb"] input');
    expect(street).not.toBeNull();
    street?.focus();

    fireEvent.input(street as HTMLInputElement, { target: { value: '1 Smith St' } });

    const afterStreet = container.querySelector<HTMLInputElement>('[data-field="street"] input');
    const afterSuburb = container.querySelector<HTMLInputElement>('[data-field="suburb"] input');
    // The same nodes, not replacements: nothing was re-rendered.
    expect(afterStreet).toBe(street);
    expect(afterSuburb).toBe(suburb);
    expect(document.activeElement).toBe(street);
    expect(afterStreet?.value).toBe('1 Smith St');
  });

  it('reports the value as it is typed', () => {
    const seen: Validated<unknown>[] = [];
    const { container } = render(() => (
      <AdlForm veditor={editorFor('Address')} onChange={(v) => seen.push(v)} />
    ));
    const street = container.querySelector<HTMLInputElement>('[data-field="street"] input');
    fireEvent.input(street as HTMLInputElement, { target: { value: '1 Smith St' } });
    const last = seen[seen.length - 1];
    expect(last.isValid).toBe(true);
    expect(last.isValid && (last.value as Record<string, unknown>).street).toBe('1 Smith St');
  });

  it('marks a box whose text is not a value', () => {
    const { container } = render(() => <AdlForm veditor={editorFor('Person')} />);
    const age = container.querySelector<HTMLInputElement>('[data-field="age"] input');
    fireEvent.input(age as HTMLInputElement, { target: { value: 'nine' } });
    const field = container.querySelector('[data-field="age"] [data-invalid]');
    expect(field).not.toBeNull();
    expect(container.querySelector('[data-field="age"]')?.textContent).toContain(
      'must be a whole number',
    );
  });
});

describe('a union on screen', () => {
  it('draws a menu of the branches and nothing else until one is chosen', () => {
    const { container } = render(() => <AdlForm veditor={editorFor('Order')} />);
    const select = container.querySelector<HTMLSelectElement>('select');
    expect([...(select?.options ?? [])].map((o) => o.textContent)).toEqual([
      'choose…',
      'Person',
      'Note',
      'Cancelled',
    ]);
    expect(container.querySelector('[data-decl="Person"]')).toBeNull();
  });

  it('draws the branch chosen, and draws nothing for a Void branch', () => {
    const { container } = render(() => <AdlForm veditor={editorFor('Order')} />);
    const select = container.querySelector<HTMLSelectElement>('select') as HTMLSelectElement;

    fireEvent.change(select, { target: { value: 'note' } });
    expect(container.querySelectorAll('input[type="text"]').length).toBe(1);

    fireEvent.change(select, { target: { value: 'cancelled' } });
    expect(container.querySelectorAll('input[type="text"]').length).toBe(0);
  });
});

describe('a vector on screen', () => {
  it('adds a row, and the add button does not move', () => {
    const { container } = render(() => <AdlForm veditor={editorFor('Person')} />);
    const tags = container.querySelector('[data-field="tags"]') as HTMLElement;
    const add = tags.querySelector('button') as HTMLButtonElement;

    fireEvent.click(add);
    fireEvent.click(add);

    expect(tags.querySelectorAll('input[type="text"]').length).toBe(2);
    // The same button, still the first of the group: a row was
    // appended below it, so the pointer is still over it.
    expect(tags.querySelector('button')).toBe(add);
  });
});
