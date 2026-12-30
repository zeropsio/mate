/** A change's key in a list. */
import type { FlowPullRequest } from "@t3tools/client-runtime/zerops";

/** A change by its number in the application. */
export const lineChangeKey = (pull: Pick<FlowPullRequest, "number">) => `#${String(pull.number)}`;
