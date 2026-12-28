import { compareSemverVersions, parseSemver } from "@t3tools/shared/semver";

/**
 * The oldest Mate server the client supports. When dropping compatibility gates, set this
 * floor to the current Mate release. Verify the fleet before landing as described in
 * `docs/operations/release-and-deploy.md`.
 */
export const MINIMUM_MATE_SERVER_VERSION = "0.16.1185";

/**
 * Whether this client supports a Mate server version: a rule over values that reads no record, so
 * no object's door owns it. The connect (`identityExchange.ts`) refuses a too-old server and the
 * environment machine (`environments/reachability.ts`) offers its update by it, and the data layer
 * reads both, so it stays in `zerops/` (`t3code/no-upward-data-import`).
 */
export function mateServerCompatibility(
  serverVersion: string,
): "supported" | "too-old" | "unknown" {
  // Build metadata does not affect precedence. An unrecognized development version
  // is not evidence of incompatibility; the actual protocol still has to succeed.
  const version = serverVersion.trim().split("+", 1)[0]!;
  if (!parseSemver(version)) return "unknown";
  return compareSemverVersions(version, MINIMUM_MATE_SERVER_VERSION) < 0 ? "too-old" : "supported";
}
