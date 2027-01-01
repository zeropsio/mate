import { CHANGE_PRESS_WORDS } from "@t3tools/client-runtime/zerops/work/changePress";

import { HQ_UNFOLLOWED } from "~/zerops/accountOperations";

const nothing = () => undefined;

/** What a change's card says of its last press, in the product's own words. */
export const PRESS_SAID = {
  checking: { line: CHANGE_PRESS_WORDS.checking, failed: false },
  unanswered: { line: HQ_UNFOLLOWED, failed: true, onAskAgain: nothing },
} as const;
