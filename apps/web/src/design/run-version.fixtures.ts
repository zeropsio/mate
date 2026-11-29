import { runVersionLiterals as L } from "@t3tools/client-runtime/zerops/__fixtures__/mateStanding";
import type { RunVersionDialogProps } from "~/components/zerops/RunVersionDialog";

const shared = {
  mateName: "Wren",
  version: L.version,
  ownerId: L.running.person,
  warnings: [] as const,
  runs: [] as const,
};

export const runVersionFixtures = {
  "H-confirm": {
    ...shared,
    state: { kind: "confirm", check: L.check },
    warnings: [
      { kind: "today" },
      {
        kind: "service-changed",
        then: L.version.snapshot.services[0]!,
        now: L.check.snapshot.services[0]!,
      },
      { kind: "dependencies" },
    ],
  },
  "H-starting": {
    ...shared,
    state: {
      kind: "starting",
      press: {
        change: L.starting.change,
        version: L.starting.version,
        builtTree: L.starting.commit,
        person: L.starting.person,
        origin: L.starting.origin,
        before: [],
        request: "start-colours",
      },
      runId: L.starting.id,
      seen: true,
    },
    runs: [L.starting],
  },
  "H-running": {
    ...shared,
    state: { kind: "running", runId: L.running.id },
    runs: [L.running],
  },
  "H-failed": {
    ...shared,
    state: { kind: "failed", reason: L.failed.reason },
    runs: [L.failed],
  },
  "H-full": {
    ...shared,
    state: { kind: "full", pools: L.pools },
    runs: [L.running, L.otherRun],
    holderNames: { [L.running.id]: L.version.title, [L.otherRun.id]: "Layout" },
  },
} satisfies Record<string, RunVersionDialogProps>;
