import * as Schema from "effect/Schema";

import { storedValue } from "~/lib/storedState";

/** Whether a project with no design shows the way to its first one, or folds it to its heading. */
export const noDesignsShown = storedValue("mate:no-designs-shown", Schema.Boolean, true);
