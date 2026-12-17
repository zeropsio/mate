import type { FlowReleaseRow } from "@t3tools/client-runtime/zerops";
import type { RunningLine } from "@t3tools/client-runtime/zerops/activity/runningNow";

import {
  PlaceRouteOffers,
  PlaceServiceWork,
  routeOffer,
} from "~/components/settingsNext/places/PlaceServiceWork";
import {
  PlaceReleaseHistory,
  type PlaceWorkParts,
} from "~/components/settingsNext/places/PlaceWork";
import { Button } from "~/components/ui/button";
import { Failure } from "~/components/ui/failure";
import { Text } from "~/components/ui/text";
import { PlaceNextCard } from "~/components/zerops/place/PlaceNext";
import { RunningNow } from "~/components/zerops/system/RunningLine";

import { placeRowsWhen } from "./project-places.fixtures";

/**
 * What slice 6b put on a place's page, as each state shows it: its next step, what runs now, its
 * releases with the way back, its failure with the verbs that fix it, a service the setup declares
 * and Zerops lacks, a port that answers only inside, and a production placed with no deploy key
 * (`stopVerdict`'s key gap), the reader's own to set up.
 */
export type PlaceWorkKey = "releases" | "deploy-failed" | "stage-running" | "inside" | "no-key";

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
  failedEntries: [],
  ...over,
});

/** Ten releases, v0.1.4 live: Roll back on the ones before it, the oldest behind *N earlier*. */
const RELEASES: ReadonlyArray<FlowReleaseRow> = [
  release(4, { standing: "live", word: "Live", rollBack: false, by: "pavel" }),
  ...[3, 2, 1, 0].map((n) => release(n)),
  ...[9, 8, 7, 6, 5].map((n) => ({ ...release(n), tag: `v0.0.${String(n)}` })),
];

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

const noRoutes = () => null;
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

export const placeWorkFixtures: Readonly<Record<PlaceWorkKey, PlaceWorkParts>> = {
  releases: {
    verdict: null,
    next: (
      <PlaceNextCard
        facts={["2 changes", "from Stage"]}
        state="production"
        title="v0.1.5 is ready to go live"
        verb={<Button size="sm">Release v0.1.5</Button>}
      />
    ),
    history: (
      <PlaceReleaseHistory
        groupId="nursery"
        liveBy="Pavel"
        onRollBack={() => undefined}
        pending={NOTHING}
        releases={RELEASES}
        when={(at) => placeRowsWhen(at)}
      />
    ),
    routeOf: none,
    routes: noRoutes,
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
    routeOf: none,
    routes: noRoutes,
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
    routeOf: none,
    routes: noRoutes,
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
    routeOf: none,
    routes: noRoutes,
    services: services(["worker"]),
  },
  inside: {
    verdict: null,
    next: null,
    history: null,
    routeOf: (serviceId) =>
      routeOffer({
        offer: { service: serviceId, serviceId, port: 3000 },
        enablingServiceId: null,
        onEnableRoute: () => undefined,
      }),
    routes: () => (
      <PlaceRouteOffers
        enablingServiceId={null}
        offers={[{ service: "admin", serviceId: "admin", port: 8080 }]}
        onEnableRoute={() => undefined}
        projectId="flow"
      />
    ),
    services: null,
  },
};
