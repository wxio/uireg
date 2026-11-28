// The samples the picker offers.
//
// Each sample is a raw `.adl` source under samples/adl, compiled in
// the browser tab by `@uireg/adl-ui/compiler`. The committed
// `*-ast.json` files beside them stay as golden `adlc` fixtures for
// the compiler parity suite and are not imported into the runtime
// bundle.

import geolocSource from '../samples/adl/ui_cust_comp.adl?raw';
import dateSource from '../samples/adl/ui_date.adl?raw';
import demoSource from '../samples/adl/demo.adl?raw';

export interface Sample {
  /** The picker's label. */
  title: string;
  /** The ADL text that seeds the editable source pane. */
  source: string;
  /** The primary declaration to draw first, as "module.Name". */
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
    decl: 'ui_cust_comp.Geoloc',
  },
  {
    title: 'ui_date.Date — the datepicker example’s type',
    source: dateSource,
    decl: 'ui_date.Date',
  },
  {
    title: 'demo.Order — vectors, unions and Maybe',
    source: demoSource,
    decl: 'demo.Order',
  },
];
