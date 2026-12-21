import { expect, it } from "vite-plus/test";

import { signInIntentAt } from "./signUpAddress";

// witness: apps/web/src/zerops/signUpAddress.ts |   return own.replace(/\/+$/u, "").toLowerCase() === SIGN_UP_PATH ? "register" : undefined; →   return own.replace(/\/+$/u, "") === SIGN_UP_PATH ? "register" : undefined;
it("CDS-SIGN-UP-ADDRESS: A signed-out tab at Mate's sign-up address opens Zerops' sign-up, whatever the address's case or trailing slash, and at any other address its sign-in; breaks: a sign-up link shared as /SignUp/ lands on the sign-in, or a returning person anywhere else is asked to make an account", () => {
  expect(signInIntentAt("/signup")).toBe("register");
  expect(signInIntentAt("/SignUp/")).toBe("register");
  expect(signInIntentAt("/")).toBeUndefined();
  expect(signInIntentAt("/signup/later")).toBeUndefined();
  expect(signInIntentAt("/settings/billing")).toBeUndefined();
});
