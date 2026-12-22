import type { FlowReleaseRow } from "@t3tools/client-runtime/zerops";
import type { RunningLine } from "@t3tools/client-runtime/zerops/activity/runningNow";

import { ServiceRowPress } from "~/components/settingsNext/places/PlaceServiceList";
import type { BandServiceRow } from "~/components/settingsNext/places/places.logic";
import {
  PlaceServiceWork,
  zeropsAddressPress,
} from "~/components/settingsNext/places/PlaceServiceWork";
import {
  PlaceReleaseHistory,
  type PlaceWorkParts,
} from "~/components/settingsNext/places/PlaceWork";
import { Button } from "~/components/ui/button";
import { Failure } from "~/components/ui/failure";
import { Text } from "~/components/ui/text";
import { ChangeSiteTiles } from "~/components/zerops/addresses/ChangeSiteTiles";
import { PartsOnOne, type ReadyAskState } from "~/components/zerops/place/ContainerNotes";
import { PlaceNextCard } from "~/components/zerops/place/PlaceNext";
import { ReleaseCount } from "~/components/zerops/place/ReleaseSummary";
import { STAGE_SEAT_WORDS } from "~/components/zerops/place/StageSeat";
import { StageMissing } from "~/components/zerops/place/StageMissing";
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
  | "inside"
  | "many-parts"
  | "no-key"
  | "first-release"
  | "parts-offer"
  | "parts-working"
  | "parts-signed-out"
  | "parts-unknown"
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
  standing: undefined,
  word: "Approved",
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

/** Production's next release: Stage's tiles under Stage's name, or the missing Stage. */
const nextRelease = (stage: boolean) => (
  <PlaceNextCard
    seat={
      stage ? (
        <span className="flex min-w-0 flex-wrap items-center gap-2">
          <Text variant="label">{STAGE_SEAT_WORDS.stage}</Text>
          <ChangeSiteTiles
            parts={["app", "api", "admin", "docs", "worker"].map((name) => ({
              key: `nursery-stage-${name}`,
              name,
              mark: "running",
              address: {
                url: `https://${name}-616b-3000.prg1.zerops.app`,
                host: `${name}-616b-3000.prg1.zerops.app`,
                groupId: "nursery",
              },
            }))}
            place="stage"
          />
        </span>
      ) : (
        <StageMissing onAdd={none} />
      )
    }
    state="ready"
    summary={<ReleaseCount count={stage ? 15 : 3} faces={stage ? MATES : MATES.slice(0, 2)} />}
    title="Release v0.1.5"
    verb={
      <Button size="md" variant="primary">
        Review release
      </Button>
    }
  />
);

const history = (
  <PlaceReleaseHistory
    groupId="nursery"
    // The organization's members, as HQ names them.
    nameOf={(by) => ({ dana: "Dana", pavel: "Pavel" })[by]}
    onOpen={none}
    onRollBack={none}
    pending={NOTHING}
    releases={RELEASES}
    summaryOf={summaryOf}
    // As `formatReleaseMoment` says them on the day v0.1.4 went out.
    when={(at) =>
      at === undefined
        ? undefined
        : at.startsWith("2026-12-19")
          ? "Today 10:19"
          : `Dec ${String(Number(at.slice(8, 10)))}`
    }
  />
);

/** Production after its first release: nothing next, one release live, and what `services` says. */
const firstRelease = (services: PlaceWorkParts["services"]): PlaceWorkParts => ({
  verdict: null,
  next: null,
  history: (
    <PlaceReleaseHistory
      groupId="nursery"
      nameOf={() => "Dana"}
      onOpen={none}
      onRollBack={none}
      pending={NOTHING}
      releases={[
        release(0, {
          standing: "live",
          word: "Live",
          rollBack: false,
          by: "dana",
          taggedAt: "2026-12-19T10:19:00Z",
        }),
      ]}
      summaryOf={() => ({ count: 1, faces: [axel] })}
      when={() => "Today 10:19"}
    />
  ),
  turnOn: none,
  tierStops: NO_TIER_STOPS,
  services,
});
const partsOnOne = (state: ReadyAskState) => (
  <PartsOnOne
    mate="Lark"
    onAsk={none}
    onSignIn={none}
    parts={[
      { hostname: "chat", why: "On several, people would miss each other's messages." },
      { hostname: "jobs", why: "Not known yet whether it can run on more." },
    ]}
    state={state}
  />
);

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

/** *Turn on Zerops address* on every part that has none. */
const turnOn = (serviceId: string) =>
  zeropsAddressPress({
    offer: { service: serviceId, serviceId, port: 3000 },
    enablingServiceId: null,
    onEnableRoute: () => undefined,
  });
const NO_TIER_STOPS: PlaceWorkParts["tierStops"] = [];

/** A row's *Delete*, as the page offers it on a service HQ stopped that its setup no longer has. */
export const placeServiceAction = ({ tierStop }: BandServiceRow) =>
  tierStop?.deletable === true ? (
    <ServiceRowPress>
      <Button size="sm" variant="secondary">
        Delete
      </Button>
    </ServiceRowPress>
  ) : undefined;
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

/** A Stage under way, as its row says it: the page's head draws that line, and nothing else runs. */
const underWay = (line: Pick<PlaceLine, "words" | "run" | "clock">): PlaceWorkParts => ({
  verdict: null,
  next: null,
  history: null,
  turnOn: none,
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

export const placeWorkFixtures: Readonly<Record<PlaceWorkKey, PlaceWorkParts>> = {
  "stage-being-created": underWay({
    words: ["Being created"],
    run: { done: 2, total: 4 },
    clock: { since: RUN_SINCE },
  }),
  "stage-being-removed": underWay({ words: ["Being removed"], clock: { since: RUN_SINCE } }),
  "first-release": firstRelease(null),
  "parts-offer": firstRelease(partsOnOne("offer")),
  "parts-working": firstRelease(partsOnOne("working")),
  "parts-signed-out": firstRelease(partsOnOne("signed-out")),
  "parts-unknown": {
    verdict: null,
    next: nextRelease(false),
    history,
    turnOn: none,
    tierStops: NO_TIER_STOPS,
    services: (
      <PartsOnOne
        mate="Lark"
        onAsk={none}
        onSignIn={none}
        parts={[{ hostname: "app", why: "Not known yet whether it can run on more." }]}
        state="offer"
      />
    ),
  },
  releases: {
    verdict: null,
    next: nextRelease(false),
    history,
    turnOn: none,
    tierStops: NO_TIER_STOPS,
    services: null,
  },
  "releases-stage": {
    verdict: null,
    next: nextRelease(true),
    history,
    turnOn: none,
    tierStops: NO_TIER_STOPS,
    services: null,
  },
  "deploy-failed": {
    verdict: (
      <Failure
        action={
          <>
            <Button size="sm" variant="secondary">
              Ask a Mate to fix
            </Button>
            <Button size="sm" variant="secondary">
              Deploy again
            </Button>
          </>
        }
        cause="app's deploy failed"
        details={
          <Text render={<pre />} variant="code">
            {"npm ERR! code ELIFECYCLE\nnpm ERR! errno 1\nnpm ERR! app@0.1.2 build: `vite build`"}
          </Text>
        }
        size="inline"
      />
    ),
    next: null,
    history: null,
    turnOn: none,
    tierStops: NO_TIER_STOPS,
    services: null,
  },
  "no-key": {
    verdict: (
      <Failure
        action={
          <Button size="sm" variant="secondary">
            Renew the key
          </Button>
        }
        cause="It has no deploy key yet."
        size="inline"
      >
        Renewing makes one for this project only.
      </Failure>
    ),
    next: null,
    history: null,
    turnOn: none,
    tierStops: NO_TIER_STOPS,
    services: null,
  },
  "stage-running": {
    verdict: null,
    next: (
      <>
        <RunningNow lines={[running({})]} />
        <PlaceNextCard facts={["3 changes"]} state="stage" title="3 changes wait for Stage" />
      </>
    ),
    history: null,
    turnOn: none,
    tierStops: NO_TIER_STOPS,
    services: services(["worker"]),
  },
  inside: {
    verdict: null,
    next: null,
    history: null,
    turnOn,
    tierStops: NO_TIER_STOPS,
    services: null,
  },
  "many-parts": {
    verdict: null,
    next: null,
    history: null,
    turnOn,
    tierStops: NO_TIER_STOPS,
    services: null,
  },
};
