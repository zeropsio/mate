/**
 * When a change's Accepted version was accepted, the one time every surface says for it: the press
 * of Accept, which started the build that made the version, while the change's latest build is
 * that build (HQ's `previewBuild`, `origin` `accept`); else HQ's `acceptedAt`, when that build
 * passed and HQ recorded the version, a check's length after the press.
 */
import type { HqChange } from "@t3tools/shared/hqChanges";

export function acceptedTime(change: {
  /** Its number where HQ says it: a build is matched to the version by it. */
  readonly acceptedVersion: { readonly number?: number | undefined; readonly acceptedAt: string };
  readonly previewBuild?:
    | Pick<NonNullable<HqChange["previewBuild"]>, "origin" | "version" | "at">
    | undefined;
}): string {
  const { acceptedVersion: version, previewBuild: build } = change;
  return build?.origin === "accept" &&
    version.number !== undefined &&
    build.version === version.number
    ? build.at
    : version.acceptedAt;
}
