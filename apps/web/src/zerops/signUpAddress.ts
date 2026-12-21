/**
 * Mate's sign-up address, the link to hand someone new to Zerops: signed out at `/signup`, the
 * landing opens Zerops' sign-up where it would open the sign-in, and once signed in the address
 * goes home (`routes/signup.tsx`), as a sign-up has nothing more to say there.
 */
import { appBasePath } from "../basePath";

const SIGN_UP_PATH = "/signup";

/**
 * What HQ's page opens for a signed-out tab at `pathname`, the browser's whole path with the app's
 * base: Zerops' sign-up at the sign-up address, whatever its case or trailing slash, else its
 * sign-in (undefined).
 */
export function signInIntentAt(pathname: string): "register" | undefined {
  const base = appBasePath();
  const own = pathname.startsWith(base) ? pathname.slice(base.length) : pathname;
  return own.replace(/\/+$/u, "").toLowerCase() === SIGN_UP_PATH ? "register" : undefined;
}
