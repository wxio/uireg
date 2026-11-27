// The samples the picker offers.
//
// Each sample is an ADL module under samples/adl, compiled by `adlc`
// at build time: `pnpm samples` runs samples/generate.sh, and the
// AST JSON is committed beside the source, so a checkout on a
// platform without `adlc` still builds. The source pane shows the
// `.adl` text as it is, and the form is drawn from the AST alone, so
// the two cannot drift further than the last `pnpm samples` run.

import geolocSource from '../samples/adl/ui_cust_comp.adl?raw';
import geolocAst from '../samples/ui_cust_comp-ast.json';
import dateSource from '../samples/adl/ui_date.adl?raw';
import dateAst from '../samples/ui_date-ast.json';
import demoSource from '../samples/adl/demo.adl?raw';
import demoAst from '../samples/demo-ast.json';

export interface Sample {
  /** The picker's label. */
  title: string;
  /** The ADL text the source pane shows, read-only. */
  source: string;
  /** The combined AST `adlc ast --combined-output` wrote. */
  ast: unknown;
  /** The declaration the form draws, as "module.Name". */
  decl: string;
}

/**
 * The first two name the types the bundled examples render, so a
 * registry seeded with them answers a sample's type on the first
 * paint. The third is the wide one: every shape the walk draws.
 */
export const samples: Sample[] = [
  {
    title: 'ui_cust_comp.Geoloc — the geoloc example’s type',
    source: geolocSource,
    ast: geolocAst,
    decl: 'ui_cust_comp.Geoloc',
  },
  {
    title: 'ui_date.Date — the datepicker example’s type',
    source: dateSource,
    ast: dateAst,
    decl: 'ui_date.Date',
  },
  {
    title: 'demo.Order — vectors, unions and Maybe',
    source: demoSource,
    ast: demoAst,
    decl: 'demo.Order',
  },
];
