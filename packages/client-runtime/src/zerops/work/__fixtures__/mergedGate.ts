/**
 * Gate states the design harness draws, and what the product makes of each: the Release button
 * (`mateBarRelease` over `mergedGateView`) and the card's said line, so a harness state cannot say
 * what production does not.
 *
 * @module zerops/work/__fixtures__/mergedGate
 *
 * The harness's clock stands at `FIXTURE_NOW` (2026-12-20 14:00 UTC), so a state reads the same
 * on every run.
 */
import { mateBarRelease, type MateBarRelease } from "../../mateBar.ts";
import {
  mergedGateView,
  releaseCardLine,
  type FirstReleaser,
  type MergedGateState,
  type MergedGateView,
  type ReleaseCardLine,
} from "../mergedGate.ts";

/** The harness's clock: 2026-12-20 14:00 UTC. */
export const FIXTURE_NOW = 1_797_775_200_000;

function fixtureView(gate: MergedGateState) {
  const count = "count" in gate ? gate.count : 0;
  const line = count === 0 ? "" : `${count} merged.`;
  const label =
    gate.g === "releasing"
      ? `Releasing ${gate.version}`
      : gate.g === "failed"
        ? `${gate.version} didn't go live`
        : gate.g === "ready" || gate.g === "unknown"
          ? `Ready to release ${gate.next}`
          : gate.g === "noProduction"
            ? gate.first.kind === "waits"
              ? "Not ready to put live"
              : "Ready to put live"
            : gate.g === "noRelease" || gate.g === "noReleaser"
              ? "Waiting for a release"
              : "Nothing new to release";
  return mergedGateView(
    {
      ...gate,
      headline: {
        label,
        line,
        tone: gate.g === "failed" ? "danger" : "neutral",
        moving: gate.g === "releasing",
      },
    },
    FIXTURE_NOW,
    "24-hour",
  );
}

/**
 * The Release button for one gate state, as the bar draws it now. `rollbacks`: by the tag each
 * roll back made, the release it goes back to.
 */
export function gateRelease(
  gate: MergedGateState,
  rollbacks: Readonly<Record<string, string>> = {},
): MateBarRelease {
  const release = mateBarRelease(gate, fixtureView(gate), rollbacks);
  if (release === null) throw new Error(`gate ${gate.g} draws no Release button`);
  return release;
}

/** What the card says of a gate state with no release to show, and its one press's label. */
export function gateSaid(
  gate: MergedGateState,
): Pick<MergedGateView, "head" | "detail"> & { readonly setUp: string | undefined } {
  const view = fixtureView(gate);
  if (view === null) throw new Error(`gate ${gate.g} says nothing`);
  return {
    head: view.head,
    detail: view.detail,
    setUp: view.presses.find((each) => each.press === "setUp")?.label,
  };
}

/** The line under the Release card's title for a gate state, as the card draws it. */
export const gateLine = (gate: MergedGateState): ReleaseCardLine | null =>
  releaseCardLine(gate, { clock: "24-hour", nowMs: FIXTURE_NOW });

/** Nothing merged that Production, running `runs`, lacks. */
export const nothingGate = (runs: string | null): MergedGateState => ({ g: "nothing", runs });

/**
 * No Production yet, `count` changes merged; `first`: who makes the first release, by default the
 * reader wherever something is merged.
 */
export const noProductionGate = (
  count: number,
  first: FirstReleaser = count > 0
    ? { kind: "yours", empty: false }
    : { kind: "waits", empty: true },
): MergedGateState => ({ g: "noProduction", count, first });

/** The reader may release `next`, carrying `count` changes. */
export const readyGate = (count: number, next: string): MergedGateState => ({
  g: "ready",
  next,
  count,
  runs: "v0.4.1",
  halves: null,
});

/** `version` on its way to Production, which runs `runs`. */
export const releasingGate = (version: string, runs = "v0.4.1"): MergedGateState => ({
  g: "releasing",
  version,
  count: 3,
  runs,
});

/** `version` landed at noon, two hours before the harness's clock, carrying `count` changes. */
export const releasedGate = (version: string, count = 2): MergedGateState => ({
  g: "released",
  version,
  count,
  at: "2026-12-20T12:00:00.000Z",
});

/** `version` ended without landing; Production still runs v0.4.1 and its three changes wait. */
export const failedGate = (version: string): MergedGateState => ({
  g: "failed",
  version,
  runs: "v0.4.1",
  next: null,
  count: 3,
});

/** Three changes wait for Ana's release; the reader can't release. */
export const teamGate: MergedGateState = {
  g: "noRelease",
  count: 3,
  runs: "v0.4.1",
  says: null,
  releasers: [{ id: "ana", name: "Ana", you: false }],
};
