import type { FlowReleaseRow } from "@t3tools/client-runtime/zerops";
import type { RunningLine } from "@t3tools/client-runtime/zerops/activity/runningNow";

import type { BandServiceRow } from "~/components/settingsNext/places/places.logic";
import { PlaceServiceWork } from "~/components/settingsNext/places/PlaceServiceWork";
import { PlaceVerdictRow, type PlaceWorkParts } from "~/components/settingsNext/places/PlaceWork";
import {
  NextReleaseRow,
  ReleaseRunRow,
  type PlaceRunsRead,
} from "~/components/settingsNext/places/PlaceRuns";
import { Button } from "~/components/ui/button";
import { OpenApp } from "~/components/zerops/addresses/OpenApp";
import { PlaceChangesWait } from "~/components/zerops/place/PlaceNext";
import { RunningNow } from "~/components/zerops/system/RunningLine";
import type { ZeropsReviewMate } from "~/zerops/useZeropsReviewMates";
import type { PlaceLine } from "~/components/zerops/projects/projectCard.logic";

/**
 * What slice 6b put on a place's page, as each state shows it: its next step, what runs now, its
 * releases with the way back, its failure with the verbs that fix it, a service the setup declares
 * and Zerops lacks, a part with no public address and the press that turns its Zerops address on
 * (alone, and among many parts), and a production placed with no deploy key (`stopVerdict`'s key
 * gap), the reader's own to set up.
 */
export type PlaceWorkKey =
  | "releases"
  | "releases-stage"
  | "deploy-failed"
  | "stage-running"
  | "stage-failed"
  | "stage-down"
  | "by-hand-failed"
  | "inside"
  | "many-parts"
  | "no-key"
  | "stage-being-created"
  | "stage-being-removed";

const SHA = (digit: string) => digit.repeat(40);
const NOTHING = new Set<string>();
const NO_ANSWERS = new Map();
const none = () => undefined;

const release = (n: number, over: Partial<FlowReleaseRow> = {}): FlowReleaseRow => ({
  tag: `v0.1.${String(n)}`,
  verdict: "approved",
  detail: undefined,
  line: `app ${String(n)}a1b2c3 · db ${String(n)}a1b2c3`,
  entries: [
    { service: "app", commit: SHA(String(n % 10)) },
    { service: "db", commit: SHA(String(n % 10)) },
  ],
  taggedAt: `2026-12-0${String(Math.max(1, n - 5))}T10:00:00Z`,
  standing: "was_live",
  parts: [],
  word: "Was live",
  rollBack: true,
  effects: [],
  tags: [],
  failedEntries: [],
  ...over,
});

/** Ten releases, v0.1.4 live: Roll back on the ones before it, the oldest behind *N earlier*. */
const RELEASES: ReadonlyArray<FlowReleaseRow> = [
  release(4, { standing: "live", word: "Live", rollBack: false, by: "pavel" }),
  release(3, { rollbackOf: "v0.1.1", by: "dana" }),
  ...[2, 1, 0].map((n) => release(n)),
  ...[9, 8, 7, 6, 5].map((n) => ({ ...release(n), tag: `v0.0.${String(n)}` })),
  // Newest first, one every other day back from Dec 19.
].map((entry, index) => ({
  ...entry,
  taggedAt: `2026-12-${String(19 - 2 * index).padStart(2, "0")}T10:19:00Z`,
}));

const mate = (name: string, tint: ZeropsReviewMate["tint"]): ZeropsReviewMate => ({
  mateProjectId: `nursery-${name.toLowerCase()}`,
  name,
  tint,
  shape: "gem",
});
const axel = mate("Axel", "sky");
const willa = mate("Willa", "violet");
const juno = mate("Juno", "coral");
const odin = mate("Odin", "amber");
const mira = mate("Mira", "olive");
/** The Mates who made the nursery's changes. */
const MATES = [axel, willa, juno, odin, mira];
/**
 * What each release held, as `makersOf` says it: how many changes, and each Mate who made one
 * once; no face where a change's maker is not known (v0.1.1, v0.0.8), never a sample.
 */
const SUMMARIES: Readonly<
  Record<string, { count: number; faces: ReadonlyArray<ZeropsReviewMate> }>
> = {
  "v0.1.4": { count: 3, faces: [axel, willa] },
  "v0.1.3": { count: 1, faces: [juno] },
  "v0.1.2": { count: 1, faces: [juno] },
  "v0.1.1": { count: 2, faces: [] },
  "v0.1.0": { count: 4, faces: [willa, juno, odin, mira] },
  "v0.0.9": { count: 1, faces: [odin] },
  "v0.0.8": { count: 3, faces: [] },
  "v0.0.7": { count: 2, faces: [axel, willa] },
  "v0.0.6": { count: 2, faces: [juno] },
  "v0.0.5": { count: 1, faces: [willa] },
};
const summaryOf = (entry: FlowReleaseRow) => SUMMARIES[entry.tag] ?? { count: 0, faces: [] };

/** Production's next release, as its list's first row. */
const nextRelease = (many: boolean) => (
  <NextReleaseRow
    count={many ? 15 : 3}
    faces={many ? MATES : MATES.slice(0, 2)}
    key="next"
    ready={{
      count: many ? 15 : 3,
      changeCount: many ? 15 : 3,
      atLeast: false,
      stage: "Stage",
      from: "v0.1.4",
    }}
    release={{
      offered: true,
      releasing: false,
      failed: undefined,
      tag: "v0.1.5",
      carries: many ? 15 : 3,
      reason: undefined,
      onReview: none,
    }}
  />
);

// The organization's members, as HQ names them.
const nameOf = (by: string) => ({ dana: "Dana", pavel: "Pavel" })[by];
// As `formatReleaseMoment` says them on the day v0.1.4 went out.
const when = (at: string | undefined) =>
  at === undefined
    ? undefined
    : at.startsWith("2026-12-19")
      ? "Today 10:19"
      : `Dec ${String(Number(at.slice(8, 10)))}`;

const history: PlaceRunsRead = {
  kind: "rows",
  rows: RELEASES.map((entry) => (
    <ReleaseRunRow
      groupId="nursery"
      key={entry.tag}
      nameOf={nameOf}
      onOpen={none}
      onRollBack={none}
      pending={NOTHING}
      release={entry}
      backTo={entry.tag !== "v0.1.4"}
      summary={summaryOf(entry)}
      when={when}
    />
  )),
  older: { kind: "more", onShow: none },
};

const running = (over: Partial<RunningLine>): RunningLine => ({
  id: "build-app",
  service: "app",
  words: "Building v0.1.5",
  doing: "is building v0.1.5",
  trail: undefined,
  waiting: false,
  behind: undefined,
  since: new Date(Date.now() - 95_000).toISOString(),
  version: "v0.1.5",
  kind: "build",
  versionId: undefined,
  rank: 1,
  ...over,
});

const NO_TIER_STOPS: PlaceWorkParts["tierStops"] = [];

/** A row's *Delete*, as the page offers it on a service HQ stopped that its setup no longer has. */
export const placeServiceAction = ({ tierStop }: BandServiceRow) =>
  tierStop?.deletable === true
    ? {
        press: (
          <Button size="sm" variant="secondary">
            Delete
          </Button>
        ),
      }
    : undefined;
const services = (slots: ReadonlyArray<string>) => (
  <PlaceServiceWork
    absentVerb={(hostname) => (
      <Button size="sm" variant="secondary">
        Add {hostname}
      </Button>
    )}
    answered={NO_ANSWERS}
    byRelease={false}
    deployAgain={undefined}
    projectId="flow"
    rows={[]}
    said={undefined}
    slots={slots}
  />
);

/** A Stage under way, as its row says it: its list's one row, and nothing else runs. */
const underWay = (line: Pick<PlaceLine, "words" | "run" | "clock">): PlaceWorkParts => ({
  top: [],
  runs: undefined,
  notes: null,
  tierStops: NO_TIER_STOPS,
  services: null,
  run: {
    projectId: "nursery-stage",
    kind: "stage",
    name: "Stage",
    dot: "releasing",
    trouble: false,
    addresses: [],
    nothingDeployed: true,
    ...line,
  },
});
// A run started a minute ago, as the running line above counts.
const RUN_SINCE = Date.now() - 64_000;

/** Nothing of a place's work but what a state shows. */
/** What opens there, from the page's top: the app at the domain its page names, then the rest. */
const OPENS = (
  <OpenApp
    parts={["app", "api", "admin", "docs", "help"].map((name) => {
      const made = `${name}-616b-3000.prg1.zerops.app`;
      const all = (name === "app" ? ["shop.example", made] : [made]).map((host) => ({
        url: `https://${host}`,
        host,
      }));
      return {
        key: `nursery-production-${name}`,
        name,
        mark: "running",
        address: { url: all[0]!.url, host: all[0]!.host, groupId: "nursery" },
        addresses: { projectId: "nursery-production", all },
      };
    })}
    place="production"
  />
);

const calm = (over: Partial<PlaceWorkParts>): PlaceWorkParts => ({
  opens: OPENS,
  top: [],
  runs: undefined,
  notes: null,
  tierStops: NO_TIER_STOPS,
  services: null,
  ...over,
});

export const placeWorkFixtures: Readonly<Record<PlaceWorkKey, PlaceWorkParts>> = {
  "stage-being-created": underWay({
    words: ["Being created"],
    run: { done: 2, total: 4 },
    clock: { since: RUN_SINCE },
  }),
  "stage-being-removed": underWay({ words: ["Being removed"], clock: { since: RUN_SINCE } }),
  releases: calm({ top: [nextRelease(false)], runs: history }),
  "releases-stage": calm({ top: [nextRelease(true)], runs: history }),
  "deploy-failed": calm({
    top: [
      <PlaceVerdictRow
        key="verdict"
        line="npm run build exited with code 1"
        log={undefined}
        presses={
          <>
            <Button size="sm">Ask Lark to fix it</Button>
            <Button size="sm" variant="ghost">
              Deploy again
            </Button>
          </>
        }
        refusals={[]}
        text="app's deploy failed"
        tone="failed"
      />,
    ],
  }),
  "no-key": calm({
    top: [
      <PlaceVerdictRow
        key="verdict"
        line="Nothing can be deployed here."
        log={undefined}
        presses={<Button size="sm">Renew the key</Button>}
        refusals={[]}
        text="No deploy key"
        tone="failed"
      />,
    ],
  }),
  "stage-running": calm({
    notes: <RunningNow lines={[running({})]} />,
    top: [
      <PlaceChangesWait
        faces={MATES.slice(0, 2)}
        key="next"
        onReview={none}
        title="3 changes wait for you"
      >
        {null}
      </PlaceChangesWait>,
    ],
    services: services(["worker"]),
  }),
  "stage-failed": calm({
    top: [
      <PlaceVerdictRow
        key="verdict"
        line="Build failed: Cannot find module ./footer"
        log={undefined}
        presses={
          <>
            <Button size="sm">Ask Lark to fix it</Button>
            <Button size="sm" variant="ghost">
              Run again
            </Button>
          </>
        }
        refusals={[]}
        text="Tagline under the shop name in the footer"
        tone="failed"
      />,
    ],
  }),
  "stage-down": calm({
    top: [
      <PlaceVerdictRow
        key="verdict"
        line="app failed. The deploy of 4a1b2c3 failed on app. Port 3000 never opened. Its deploy key was refused: nothing new can be deployed here."
        log={undefined}
        presses={
          <>
            <Button size="sm">Ask Lark to fix it</Button>
            <Button size="sm" variant="secondary">
              Renew the key
            </Button>
          </>
        }
        refusals={[]}
        text="Stage is down."
        tone="failed"
      />,
    ],
  }),
  "by-hand-failed": calm({
    top: [
      <PlaceVerdictRow
        key="verdict"
        line="app runs v2, not what Mate last put there. The deploy of 4a1b2c3 failed on app. npm ci exited with code 1."
        log={{ projectId: "flow", service: "app", target: { jobId: "2" } as never }}
        presses={
          <>
            <Button size="sm">Ask Lark to fix it</Button>
            <Button size="sm" variant="ghost">
              Run again
            </Button>
          </>
        }
        refusals={[]}
        text="Changed by hand"
        tone="attention"
      />,
    ],
    services: (
      <PlaceServiceWork
        absentVerb={none}
        answered={NO_ANSWERS}
        byRelease={false}
        deployAgain={{ running: () => false, onDeployAgain: none }}
        projectId="flow"
        rows={[
          {
            hostname: "app",
            code: {
              drift: {
                line: "app runs v2, not what Mate last put there",
                redeploy: undefined,
              },
              job: {
                state: "failed",
                line: "4a1b2c3 failed 5 min ago",
                reason: "npm ci exited with code 1",
              },
            },
          } as never,
        ]}
        said="npm ci exited with code 1"
        slots={[]}
      />
    ),
  }),
  inside: calm({}),
  "many-parts": calm({}),
};
