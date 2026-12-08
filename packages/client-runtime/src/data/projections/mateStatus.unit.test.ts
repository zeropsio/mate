import { expect, it } from "vite-plus/test";

import { UNKNOWN_MATE_SIGN_IN } from "../../zerops/mateSignIn.ts";
import { mateStateChip, mateStoppedLine } from "./mateStatus.ts";

const auto = {
  name: "Auto",
  operation: undefined,
  stop: undefined,
  running: true,
  working: false,
  needsInput: false,
  signIn: UNKNOWN_MATE_SIGN_IN,
} as const;

// witness: packages/client-runtime/src/data/projections/mateStatus.ts | return words === error ? "its conversation holds the error" : words; → return words;
it("PJ230: A Mate whose run broke off says one line on its menu row and its card, a spent provider budget apart from other errors and never a provider's raw error; breaks: the menu shows Payment Required: … where the card says out of credit", () => {
  const spent =
    "Payment Required: You have exhausted your budget. Please add funds to continue using the API.";
  const unknown = "The requested model is unavailable for this account.";
  for (const error of [spent, unknown, undefined]) {
    const line = mateStoppedLine(error, auto.name);
    expect(mateStateChip({ ...auto, failedRun: { errorLine: error } }).row?.text).toBe(line);
    if (error !== undefined) expect(line).not.toContain(error);
  }
  expect(mateStoppedLine(spent, auto.name)).not.toBe(mateStoppedLine(unknown, auto.name));
});
