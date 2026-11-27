// What a published component is, cut down to the one thing the proof
// asks: a one-file module whose only import is a **bare specifier**.
//
// The page never links this file. It fetches the text, makes a blob,
// and imports the blob URL. `proof-shared` is in neither the blob's
// scope nor its directory, so the import map is the only thing that
// can resolve it.

import { shared, bump, evaluations } from 'proof-shared';

export default {
  api: '1',
  /** The object this module's scope holds. The page compares it. */
  sharedSeen: shared,
  /** The count of evaluations this module's scope read. */
  evaluationsSeen: evaluations,
  /** Change the shared state twice, from inside the blob. */
  bumpTwice() {
    bump();
    return bump();
  },
};
