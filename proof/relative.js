// The companion limit, from the same blob path: a **relative**
// specifier. The page loads this file the same way it loads
// component.js, and the import must fail.
//
// A blob URL is not a hierarchical base, so './sibling.js' has
// nothing to resolve against. This is why a published bundle is one
// file: a bundle that splits into chunks cannot run from a blob.
// docs/kb/remote-ui-components.md section 3 is the page.

import './shared.js';

export default {
  api: '1',
};
