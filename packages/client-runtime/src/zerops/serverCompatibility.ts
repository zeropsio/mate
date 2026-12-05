import { compareSemverVersions, parseSemver } from "@t3tools/shared/semver";

/**
 * The oldest Mate server the client supports. When dropping compatibility gates, set this
 * floor to the current Mate release. Verify the fleet before landing as described in
 * `docs/operations/release-and-deploy.md`.
 */
export const MINIMUM_MATE_SERVER_VERSION = "0.16.467";

export function mateServerCompatibility(
  serverVersion: string,
): "supported" | "too-old" | "unknown" {
  // Build metadata does not affect precedence. An unrecognized development version
  // is not evidence of incompatibility; the actual protocol still has to succeed.
  const version = serverVersion.trim().split("+", 1)[0]!;
  if (!parseSemver(version)) return "unknown";
  return compareSemverVersions(version, MINIMUM_MATE_SERVER_VERSION) < 0 ? "too-old" : "supported";
}
