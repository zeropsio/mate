/**
 * HQ's navigation of an organization, put into an account's store as HQ's scope stream would
 * deliver it: for tests of the surfaces that read it through projections, from the structure,
 * Mates, people and presses they describe.
 */
import type { MateAttention } from "@t3tools/contracts";
import type { MateLiveView } from "@t3tools/shared/hqMates";
import type { HqMediaKeys } from "@t3tools/shared/hqMediaKeys";
import type { HqVoice } from "@t3tools/shared/hqVoice";

import { HqNavigationEnvironments, type HqWait } from "@t3tools/shared/hqStream";
import * as Schema from "effect/Schema";
import type { HqStructure } from "../../zerops/hq/client.ts";
import { navigationEnvironmentsOf } from "../../zerops/__fixtures__/navigationDeploys.ts";
import { hqBellFamily } from "../families/hqBell.ts";
import { hqVoiceFamily } from "../families/hqVoice.ts";
import { hqMediaKeysFamily } from "../families/hqMediaKeys.ts";
import { hqMateComputersScope } from "../families/hqMateComputers.ts";
import { hqMateFamily, hqMatesScope } from "../families/hqMate.ts";
import {
  hqMateDetailFamily,
  hqMateDetailScope,
  mateDetailOwner,
} from "../families/hqMateDetail.ts";
import { mateAttentionFamily } from "../families/mateAttention.ts";
import { scopeOf } from "../families/spec.ts";
import {
  hqAppChangesScope,
  hqAppReleasesScope,
  hqAppWaitsScope,
  hqOrgWaitsScope,
  hqAppDeploysScope,
  hqAppBoardScope,
  hqAppsScope,
  hqStructuresScope,
  hqOrganizationScope,
  hqStatusScope,
  matePartsFamily,
  placementsScope,
  type HqAppChangesValue,
  type HqAppReleasesValue,
  type HqStructureValue,
  type HqPersonFacts,
  type MatePartsValue,
} from "../families/hqNavigation.ts";
import { linkKeys, type ScopeKey } from "../model.ts";
import { graceOver } from "./account.ts";
import { seedMembers } from "./hqProjectPeople.ts";
import type { Row } from "../reducer.ts";
import type { AccountStore } from "../store.ts";
import type { StreamEvent } from "../streamMachine.ts";

const decodeEnvironments = Schema.decodeUnknownSync(HqNavigationEnvironments);

/**
 * A structure as HQ's stream carries it: no verdict anywhere (`can`), which the client decides from
 * live Zerops data instead.
 */
type Unoffered<T> = T extends string | number | boolean | null | undefined
  ? T
  : T extends ReadonlyArray<infer E>
    ? ReadonlyArray<Unoffered<E>>
    : T extends object
      ? { readonly [K in keyof T as K extends "can" ? never : K]: Unoffered<T[K]> }
      : T;

type SeededPerson = HqPersonFacts & Pick<MatePartsValue, "waitsOnViewer" | "unseen">;

export interface SeededHq {
  readonly structure?: Unoffered<HqStructure>;
  /** Each Mate HQ relays, by project. */
  readonly mates?: Readonly<Record<string, MateLiveView>>;
  /** The attention HQ relays live of each of those Mates, by project. */
  readonly attention?: Readonly<Record<string, MateAttention>>;
  readonly people?: Readonly<
    Record<string, { readonly name: string; readonly clientUserId?: string }>
  >;
  /** HQ answers now; `false` leaves it as it was read, its link down. */
  readonly live?: boolean;
  /** The reader's facts of every seeded project; the last two go on each Mate's own value. */
  readonly person?: SeededPerson;
  /** Who is signed in now on each Mate, by project and login id. */
  readonly signedInNow?: Readonly<Record<string, MatePartsValue["signedInNow"]>>;
  /** Each Mate's service, the address HQ names it at and what HQ says of its link, by project. */
  readonly served?: Readonly<
    Record<
      string,
      {
        readonly serviceId: string;
        readonly origin?: string;
        readonly state?: MatePartsValue["state"];
      }
    >
  >;
  readonly visits?: Readonly<Record<string, number>>;
  /** Who stopped each stopped Mate of the reader's, by project. */
  readonly stoppedBy?: Readonly<Record<string, NonNullable<MatePartsValue["stoppedBy"]>>>;
  readonly releaseOffers?: Readonly<Record<string, HqAppReleasesValue["releaseOffer"]>>;
  /** The reader's own word on whether each Mate rings them, by project; unsaid by an HQ before it. */
  readonly bell?: Readonly<Record<string, boolean>>;
  /** Voice as the reader may know it; unsaid by an HQ before it. */
  readonly voice?: HqVoice;
  /** The reader's media keys and asks; unsaid by an HQ before it. */
  readonly keys?: HqMediaKeys;
  /** Each application's open changes as the menu draws them, by its id. */
  readonly changes?: Readonly<Record<string, HqAppChangesValue["changes"]>>;
  /** What waits for the reader, by the application or the Mate that carries it. */
  readonly waits?: Readonly<Record<string, ReadonlyArray<HqWait>>>;
}

type SeededApp = NonNullable<SeededHq["structure"]>["apps"][number];

/**
 * An application's `mates` as HQ lists them (spec/protocol.md): each open birth joined to the placed
 * Mate it makes, then each placed Mate no birth holds, oldest first. A seed holds no Chief.
 */
function matesListed(app: SeededApp): HqStructureValue["mates"] {
  const placed = app.projects.filter(
    (project) => project.mate != null && project.kind !== "stage" && project.kind !== "production",
  );
  const taken = new Set<string>();
  const born = (app.births ?? []).map((birth) => {
    const mate = placed.find(
      (project) =>
        project.mate?.birthId === birth.id ||
        (birth.projectId != null && project.projectId === birth.projectId),
    );
    if (mate !== undefined) taken.add(mate.projectId);
    return {
      key: birth.id,
      projectId: mate?.projectId ?? birth.projectId ?? null,
      birthId: birth.id,
      automated: mate?.mate?.automated ?? birth.intent?.["automated"] === true,
      coming: true,
      bornAt: "1970-01-01T00:00:00.000Z",
    };
  });
  const recorded = placed.flatMap((project) =>
    taken.has(project.projectId) || project.mate == null
      ? []
      : [
          {
            key: project.mate.birthId ?? project.projectId,
            projectId: project.projectId,
            automated: project.mate.automated === true,
            coming: false,
            bornAt: "1970-01-01T00:00:00.000Z",
          },
        ],
  );
  return [...born, ...recorded].sort(
    (a, b) => a.bornAt.localeCompare(b.bornAt) || a.key.localeCompare(b.key),
  );
}

const PERSON: SeededPerson = {
  mine: false,
  ownerUserId: null,
  waitsOnViewer: false,
  unseen: null,
};
const revisions = new WeakMap<AccountStore, number>();

export function seedHqNavigation(store: AccountStore, orgId: string, seed: SeededHq): void {
  const nextRevision = (revisions.get(store) ?? 0) + 1;
  revisions.set(store, nextRevision);
  const revision = { kind: "hq", incarnation: "seed", revision: nextRevision } as const;
  const event = (key: ScopeKey | ReturnType<typeof linkKeys.hq>, streamEvent: StreamEvent) =>
    store.dispatch({ kind: "stream", key, now: 0, event: streamEvent });
  const navigation = [
    hqOrganizationScope(orgId),
    hqStatusScope(orgId),
    hqAppsScope(orgId),
    hqStructuresScope(orgId),
    hqAppChangesScope(orgId),
    hqAppReleasesScope(orgId),
    hqAppWaitsScope(orgId),
    hqOrgWaitsScope(orgId),
    hqAppDeploysScope(orgId),
    hqAppBoardScope(orgId),
    placementsScope(orgId),
    hqMatesScope(orgId),
    scopeOf(matePartsFamily, orgId),
    scopeOf(mateAttentionFamily, orgId),
    scopeOf(hqBellFamily, orgId),
    scopeOf(hqVoiceFamily, orgId),
    scopeOf(hqMediaKeysFamily, orgId),
  ];
  const live = (key: ScopeKey | ReturnType<typeof linkKeys.hq>) =>
    store.state().streams.get(key)?.phase === "live";
  // What is live already stays so: seeding again moves HQ's word, not its streams.
  if (!live(linkKeys.hq(orgId))) {
    event(linkKeys.hq(orgId), { kind: "demand", demanded: true });
    event(linkKeys.hq(orgId), { kind: "handshake" });
    event(linkKeys.hq(orgId), { kind: "baseline-committed" });
  }
  // HQ relays only the Mates it places: those a seed names alone are placed in no application.
  const structure: SeededHq["structure"] =
    seed.structure ??
    (seed.mates === undefined
      ? undefined
      : {
          apps: [],
          ungrouped: Object.keys(seed.mates).map((projectId) => ({
            projectId,
            name: projectId,
            mate: { face: "" },
          })),
        });
  const opening = navigation.filter((scope) => !live(scope));
  for (const scope of opening) {
    event(scope, { kind: "demand", demanded: true });
    event(scope, { kind: "attempt" });
    event(scope, { kind: "handshake" });
  }
  const generations = (scopes: ReadonlyArray<ScopeKey>) =>
    scopes.map((scope) => ({
      scope,
      generation: store.state().streams.get(scope)?.generation ?? 0,
    }));
  const mateOf = (
    mate: NonNullable<HqStructure["ungrouped"][number]["mate"]>,
    projectId: string,
  ) => ({
    face: mate.face,
    madeBy: mate.madeBy ?? null,
    standupRequestedBy: mate.standupRequestedBy ?? null,
    ...(seed.served?.[projectId] === undefined
      ? {}
      : { serviceId: seed.served[projectId].serviceId }),
    ...(mate.birthId == null ? {} : { birthId: mate.birthId }),
    ...(mate.importProcessId === undefined ? {} : { importProcessId: mate.importProcessId }),
    ...(mate.automated === undefined ? {} : { automated: mate.automated }),
    ...(mate.task === undefined ? {} : { task: mate.task }),
    ...(mate.stage === undefined ? {} : { stage: mate.stage }),
    ...(mate.keyRefused === true ? { keyRefused: true as const } : {}),
    ...(mate.elsewhereSince === undefined ? {} : { elsewhereSince: mate.elsewhereSince }),
    ...(mate.keyWithoutProject === true ? { keyWithoutProject: true as const } : {}),
    ...(mate.serviceAsks === undefined ? {} : { serviceAsks: mate.serviceAsks }),
    ...(mate.answersServices === true ? { answersServices: true as const } : {}),
    ...(mate.failedServices === undefined ? {} : { failedServices: mate.failedServices }),
  });
  const { waitsOnViewer, unseen, ...person } = seed.person ?? PERSON;
  // Each placed Mate's own parts on navigation. What runs for it is its detail's.
  const partsOf = (projectId: string): Row => ({
    family: matePartsFamily.family,
    id: projectId,
    revision,
    value: {
      everSignedIn: {},
      ...(seed.served?.[projectId]?.origin === undefined
        ? {}
        : { origin: seed.served[projectId].origin }),
      ...(seed.served?.[projectId]?.state === undefined
        ? {}
        : { state: seed.served[projectId].state }),
      ...(seed.signedInNow?.[projectId] === undefined
        ? {}
        : { signedInNow: seed.signedInNow[projectId] }),
      ...(seed.visits?.[projectId] === undefined ? {} : { visits: seed.visits[projectId] }),
      ...(seed.stoppedBy?.[projectId] === undefined
        ? {}
        : { stoppedBy: seed.stoppedBy[projectId] }),
      ...(waitsOnViewer === undefined ? {} : { waitsOnViewer }),
      ...(unseen === undefined ? {} : { unseen }),
      ...(seed.waits?.[projectId] === undefined ? {} : { waits: seed.waits[projectId] }),
    },
  });
  // Each Mate whose runs the seed says, as its `mate-detail` carries them (wire 8).
  const detailed = [
    ...(structure?.apps ?? []).flatMap((app) =>
      app.projects.map((project) => ({ project, appId: app.id as string | undefined })),
    ),
    ...(structure?.ungrouped ?? []).map((project) => ({ project, appId: undefined })),
  ].flatMap(({ project, appId }) =>
    project.mate?.runs == null
      ? []
      : [{ projectId: project.projectId, appId, runs: project.mate.runs }],
  );
  const rows: Row[] = [
    {
      family: "hqOrganization",
      id: orgId,
      revision,
      value: {
        build: "",
        viewer: { firstSignedInAt: null, founder: false },
        // HQ lists the Mates it places in no application (`ungroupedMates`); a seed holds no Chief.
        ungroupedMates: (structure?.ungrouped ?? []).map((project) => ({
          key: project.mate.birthId ?? project.projectId,
          projectId: project.projectId,
          automated: project.mate.automated === true,
          coming: false,
          bornAt: "1970-01-01T00:00:00.000Z",
        })),
      },
    },
    {
      family: "hqStatus",
      id: orgId,
      revision,
      value: {
        parts: { db: "up", git: "open", keys: "ok" },
      },
    },
    ...(seed.bell === undefined
      ? []
      : [{ family: hqBellFamily.family, id: orgId, revision, value: { mates: seed.bell } }]),
    ...(seed.voice === undefined
      ? []
      : [{ family: hqVoiceFamily.family, id: orgId, revision, value: seed.voice }]),
    ...(seed.keys === undefined
      ? []
      : [{ family: hqMediaKeysFamily.family, id: orgId, revision, value: seed.keys }]),
    ...(structure?.apps ?? []).flatMap((app): Row[] => [
      {
        family: "hqApp",
        id: app.id,
        revision,
        value: { id: app.id, name: app.name },
      },
      {
        family: "hqAppBoard",
        id: app.id,
        revision,
        value: { id: app.id, ...(app.intake === undefined ? {} : { intake: app.intake }) },
      },
      {
        family: "hqAppDeploys",
        id: app.id,
        revision,
        value: {
          id: app.id,
          environments: navigationEnvironmentsOf(app.environments ?? []),
        },
      },
      // The application's whole deploys, as a screen that holds its `app-deploys` reads them.
      {
        family: "hqAppDeliveries",
        id: app.id,
        revision,
        value: {
          id: app.id,
          // The wire's environment schema leaves out the operation HQ shows on a production.
          environments: decodeEnvironments(app.environments ?? []).map((environment, index) => {
            const operation: unknown = Reflect.get(app.environments?.[index] ?? {}, "operation");
            return operation === undefined
              ? environment
              : ({ ...environment, operation } as typeof environment);
          }),
        },
      },
      {
        family: "hqAppReleases",
        id: app.id,
        revision,
        value: {
          id: app.id,
          releaseOffer: seed.releaseOffers?.[app.id] ?? null,
          problems: app.problems ?? [],
        },
      },
      {
        family: "hqAppWaits",
        id: app.id,
        revision,
        value: { id: app.id, rows: seed.waits?.[app.id] ?? [] },
      },
      {
        family: "hqAppChanges",
        id: app.id,
        revision,
        value: { id: app.id, changes: seed.changes?.[app.id] ?? [] },
      },
      {
        family: "hqStructure",
        id: app.id,
        revision,
        value: {
          id: app.id,
          contents: app.contents ?? { empty: app.projects.length === 0, deletingProjectIds: [] },
          projectIds: app.projects.map(({ projectId }) => projectId),
          // HQ stamps each birth's start; a seed that names none started at the epoch.
          births: (app.births ?? []).map((birth) => ({
            startedAt: "1970-01-01T00:00:00.000Z",
            ...birth,
          })),
          mates: matesListed(app),
          ...(app.hiddenEnvironments === undefined
            ? {}
            : { hiddenEnvironments: app.hiddenEnvironments }),
          ...(app.operation === undefined ? {} : { operation: app.operation }),
          ...(app.places === undefined ? {} : { places: app.places }),
          ...(app.mergers === undefined ? {} : { mergers: app.mergers }),
        },
      },
      ...app.projects.map((project): Row => ({
        family: "placement",
        id: project.projectId,
        revision,
        value: {
          projectId: project.projectId,
          appId: app.id,
          name: project.name,
          kind: project.kind,
          mate: project.mate == null ? null : mateOf(project.mate, project.projectId),
          person,
        },
      })),
      ...app.projects.flatMap((project) =>
        project.mate == null ? [] : [partsOf(project.projectId)],
      ),
    ]),
    ...(structure?.ungrouped ?? []).map((project): Row => ({
      family: "placement",
      id: project.projectId,
      revision,
      value: {
        projectId: project.projectId,
        appId: null,
        name: project.name,
        kind: "mate",
        mate: mateOf(project.mate, project.projectId),
        person,
        ...(project.operation === undefined ? {} : { operation: project.operation }),
      },
    })),
    ...(structure?.ungrouped ?? []).map((project) => partsOf(project.projectId)),
    ...Object.entries(seed.mates ?? {}).flatMap(([projectId, { presence, ...overview }]): Row[] => {
      const attention = seed.attention?.[projectId];
      return [
        {
          family: hqMateFamily.family,
          id: projectId,
          revision,
          value: {
            presence,
            overview,
            attention: attention ?? null,
            attentionState: attention === undefined ? "none" : "live",
            unread: [],
          },
        },
        ...(attention === undefined
          ? []
          : [{ family: mateAttentionFamily.family, id: projectId, revision, value: attention }]),
      ];
    }),
  ];
  const navigationScopes = generations(navigation);
  store.dispatch({
    kind: "delivery",
    via: "hq-stream",
    scopes: navigationScopes,
    reset: true,
    rows,
    removals: [],
  });
  store.dispatch({ kind: "hq-ready", scopes: navigationScopes });
  if (seed.people !== undefined) seedMembers(store, orgId, seed.people);
  for (const scope of opening) event(scope, { kind: "baseline-committed" });
  for (const { projectId, appId, runs } of detailed) {
    const scope = hqMateDetailScope(orgId, mateDetailOwner(projectId, appId));
    if (!live(scope)) {
      event(scope, { kind: "demand", demanded: true });
      event(scope, { kind: "attempt" });
      event(scope, { kind: "handshake" });
    }
    const detail = generations([scope]);
    store.dispatch({
      kind: "delivery",
      via: "hq-stream",
      scopes: detail,
      reset: true,
      rows: [
        {
          family: hqMateDetailFamily.family,
          id: projectId,
          revision,
          value: {
            parts: { everSignedIn: {}, runs },
            inventory: { work: null },
            health: null,
            stage: null,
          },
        },
      ],
      removals: [],
    });
    store.dispatch({ kind: "hq-ready", scopes: detail });
    event(scope, { kind: "baseline-committed" });
  }
  if (seed.live === false) {
    event(linkKeys.hq(orgId), {
      kind: "fault",
      fault: { outcome: "transient", message: "HQ's stream broke." },
      jitter: 0,
    });
    // Down, not blinking: past the reconnect's grace.
    for (const input of graceOver(store.state())) store.dispatch(input);
  }
}

let computersRevision = 1;
/** What HQ says of each Mate's computer now, by project: its one container's status. */
export function seedMateComputers(
  store: AccountStore,
  orgId: string,
  states: Readonly<Record<string, string>>,
  project = "ACTIVE",
  offers?: ReadonlyArray<string>,
): void {
  const scope = hqMateComputersScope(orgId);
  const step = (event: StreamEvent) =>
    store.dispatch({ kind: "stream", key: scope, now: 0, event });
  if (store.state().streams.get(scope)?.phase !== "live") {
    step({ kind: "demand", demanded: true });
    step({ kind: "attempt" });
    step({ kind: "handshake" });
  }
  const generation = store.state().streams.get(scope)?.generation ?? 0;
  store.dispatch({
    kind: "delivery",
    scopes: [{ scope, generation }],
    via: "hq-stream",
    reset: false,
    rows: Object.entries(states).map(([id, status]) => ({
      family: "hqMateComputers",
      id,
      value: {
        id,
        project,
        containers: [{ id: `zcp-${id}`, status, ...(offers === undefined ? {} : { offers }) }],
      },
      revision: { kind: "hq", incarnation: "test", revision: ++computersRevision },
    })),
    removals: [],
  });
  store.dispatch({ kind: "hq-ready", scopes: [{ scope, generation }] });
  step({ kind: "baseline-committed" });
}
