import type { ZeropsSessionStatus } from "../zerops/ZeropsSessionProvider";

export type ZeropsAccountGateSurface = "app" | "auth-only" | "pre-account";
/** Pages that read no account, project or Mate: the component kit and how to get the Mac app. */
const PRE_ACCOUNT_PATH_PATTERN = /^\/(?:kit|mac)$/iu;

/**
 * Account verification precedes all product routes, including historical
 * pairing links. Two pages run before the account exists: the component kit,
 * which shows fixtures only, and how to get the Mac app.
 */
export function resolveZeropsAccountGate(input: {
  readonly pathname: string;
  readonly status: ZeropsSessionStatus;
}): ZeropsAccountGateSurface {
  const pathname = input.pathname.replace(/\/+$/u, "") || "/";
  if (PRE_ACCOUNT_PATH_PATTERN.test(pathname)) {
    return "pre-account";
  }
  return input.status === "signed-in" ? "app" : "auth-only";
}
