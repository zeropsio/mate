/**
 * The overview: the project cards side by side, from made-up projects in the four states the
 * project-page board draws — (a) setting up, (b) needs you, (c) running, (d) release failed.
 * `?page=tea` (or `watchlist`, …) draws that project's own page: its header and its road.
 * A card's name, a place's line and a page's crumbs go where they go in the app — the overview, a
 * project's page, a place's page (its head only here) — so the way among the three can be walked.
 *
 * Served by the dev server at `/design-overview.html` (`?theme=dark`). It stands beside a blank
 * left menu at the owner's 435 px; open it at 1786 × 1000. A place's line opens its panel; a
 * lifted Mate's buttons say what they would do in `window.__overviewHarness.acted`.
 * `?arrival=developer|guest|admin` draws the first visit's welcome for someone just invited.
 *
 * Fixtures only. Nothing here ships — `design-overview.html` is not `index.html`, and no route
 * imports this module.
 */
import {
  flowStandingLine,
  flowChange,
  mostUrgentStanding,
  type FlowPullRequest,
  type GroupFlow,
  type GroupFlowMate,
  type GroupFlowProduction,
  type GroupFlowStop,
  type CanonicalGroup,
} from "@t3tools/client-runtime/zerops";
import { mateParts } from "@t3tools/client-runtime/zerops/mateParts";
import { standingRow } from "@t3tools/client-runtime/zerops/standingTable";
import {
  cutoverChangeLiterals,
  cutoverPreviewBuild,
  navigationStandingLiteral,
  overviewStandingLiterals as boardLiteral,
  standingLiterals,
  taskStandingLiterals,
} from "@t3tools/client-runtime/zerops/standingLiterals";
import { MATE_SHAPE_OF_TINT, type MateMarkState, type MateTintId } from "@t3tools/shared/brand";
import type { HqChange } from "@t3tools/shared/hqChanges";
import type { ThreadStatusKind } from "@t3tools/shared/threadStatus";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
  useRouterState,
} from "@tanstack/react-router";
import { StrictMode } from "react";
import type { AppRouter } from "~/router";
import { createRoot } from "react-dom/client";

import { ArrivalWelcome } from "~/components/zerops/projects/ArrivalWelcome";
import { PutLiveRow } from "~/components/zerops/ProductionRun";
import { NOT_IN_HQ_LINE } from "~/components/zerops/ZeropsProjectRow.logic";
import { ZeropsMateCard, ZeropsMateVerb } from "~/components/zerops/ZeropsMateCard";
import { ZeropsProjectsHeader } from "~/components/zerops/ZeropsProjectsPage";
import { MateFace } from "~/components/zerops/primitives";
import type { MateRowView } from "~/components/zerops/SidebarMateRow.logic";
import type { ProductionChip } from "~/components/zerops/SidebarProductionChip.logic";
import { MateAutomatedMark } from "~/components/zerops/MateAutomatedMark";
import { MateOwnerMark } from "~/components/zerops/MateOwnerMark";
import { ownerMark } from "~/components/zerops/SidebarMateRow.logic";
import { GitPullRequestIcon } from "lucide-react";
import { CardMateLiftActions } from "~/components/zerops/projects/ProjectCards";
import { MateCard } from "~/components/zerops/system/MateCard";
import { PlaceDoors } from "~/components/zerops/place/PlaceDoors";
import { MateRow, MateRowTime } from "~/components/zerops/system/MateRow";
import { PageHeader } from "~/components/ui/page-header";
import { PlaceLine } from "~/components/zerops/system/PlaceLine";
import { PageTrail, usePageTrail } from "~/components/zerops/system/Crumbs";
import { placeLines } from "~/components/zerops/projects/projectCard.logic";
import { Page } from "~/components/ui/page";
import { Skeleton } from "~/components/ui/skeleton";
import { pagesViewTransition } from "~/pageTransitions";
import {
  cardMateReading,
  cardReady,
  projectReleaseWait,
  projectWaits,
} from "~/components/zerops/projects/projectCard.logic";
import { OverviewFilters } from "~/components/zerops/projects/OverviewFilters";
import { OverviewStandingRows } from "~/components/zerops/projects/OverviewStandingRows";
import { overviewStandingRows } from "~/components/zerops/projects/projectsPageRows";
import {
  MATE_CHANGE,
  OWNER_ON_CARD,
  OWNER_ON_ROW,
} from "~/components/zerops/projects/OverviewCardMate";
import { SidebarChiefRow } from "~/components/zerops/chief/SidebarChiefRow";
import {
  ZeropsProjectsFlow,
  type ProjectsFlowGroup,
} from "~/components/zerops/projects/ZeropsProjectsFlow";
import "../index.css";
import { showHarnessPlaces } from "./placeSitesFixtures";
import {
  CROWD_MATES,
  crowdTitle,
  HARNESS_VIEWER,
  HarnessLineMine,
  harnessProjectPage,
} from "./projectPageFixtures";
import { ZeropsProjectMenu } from "~/components/zerops/ZeropsProjectMenu";
import { placeVaults, type PlaceVault } from "~/components/zerops/vault/placeVault.logic";
import { usePlaceVaultDrawer } from "~/components/zerops/vault/StopVault";
import { VaultPanelBody } from "~/components/zerops/vault/VaultPanel";
import { VAULT_FIXTURE, vaultFixtureImpact } from "~/components/zerops/vault/vaultFixture";
import type { WaitingItem } from "~/zerops/waiting.logic";
import { overviewOrder } from "~/components/zerops/projects/projectsView.logic";
import { Button } from "~/components/ui/button";
import { TooltipProvider } from "~/components/ui/tooltip";
import {
  SidebarChromeHeader,
  SidebarCreateButton,
  SidebarOverviewLink,
} from "~/components/sidebar/SidebarChrome";
import type { SharedBirth } from "@t3tools/client-runtime/data";
import { ASK_TO_ADD_MATES, ASK_TO_CREATE_PROJECTS } from "~/zerops/addMateDoor";
import { sharedBirthPresentation } from "~/zerops/sharedBirths";
import { FixedNowContext } from "~/zerops/useNowMs";

import { BoardPageView } from "~/components/zerops/projectAutomation/BoardPage";
import { overviewSections } from "~/components/zerops/projectAutomation/boardChanges.logic";
import type { BoardView } from "~/components/zerops/projectAutomation/boardView";
import { ProjectAutomationView } from "~/components/zerops/projectAutomation/ProjectAutomation";
import { boardOf } from "~/components/zerops/projectAutomation/taskBoard.logic";
import { minutesAgo as ago, NOW } from "./time.fixtures";

const params = new URLSearchParams(location.search);
const standingState = params.get("state");
const WORKS_CANNOT_CREATE = standingState === "works-cannot-create";
/** One Mate HQ holds no record of, for a person HQ offers its record. */
const OUTSIDE_HQ = standingState === "O-outside";
/** Two projects HQ holds with no Mate, beside the drawn ones. */
const KEPT = standingState === "O-kept";
const theme = params.get("theme");
document.documentElement.classList.toggle(
  "dark",
  theme === "dark" || (theme === null && window.matchMedia("(prefers-color-scheme: dark)").matches),
);
const MENU_WIDTH = 435;

const acted: Array<string> = [];
Object.assign(window, { __overviewHarness: { acted } });

interface Person {
  readonly userId: string;
  readonly name: string;
  readonly initials: string;
}
const NOVA: Person = { userId: "nova-dev", name: "Nova Dev", initials: "ND" };
const INES: Person = { userId: "ines", name: "Ines", initials: "IN" };

/** A made-up Mate: what its menu row reads, and whose it is. */
interface Mate {
  readonly id: string;
  readonly name: string;
  readonly tint: MateTintId;
  readonly face: MateMarkState;
  readonly view: Pick<MateRowView, "state" | "ask" | "reply" | "dot">;
  readonly status: ThreadStatusKind;
  readonly time: string;
  readonly owner: Person;
  readonly automated?: boolean;
  readonly flow?: Partial<GroupFlowMate>;
  /** A question's options, answered in place. */
  readonly choices?: ReadonlyArray<string>;
}

const words = (text: string, tone: "muted" | "ink" | "failed" = "muted") =>
  ({ kind: "words", text, tone }) as const;

/** A Mate's parts as the one reader reads them: a dev pool and its stage per part, the runner's unrouted. */
function partsOf(names: ReadonlyArray<string>, host: string): Partial<GroupFlowMate> {
  const { parts } = mateParts({
    services: names.flatMap((name) => [{ hostname: `${name}pool` }, { hostname: `${name}stage` }]),
    routes: names
      .filter((name) => name !== "runner")
      .map((name) => ({ service: `${name}stage`, url: `https://${host}-${name}.prg1.zerops.app` })),
    pools: names.map((name) => `${name}pool`),
  });
  return { parts };
}

function mate(
  id: string,
  name: string,
  tint: MateTintId,
  over: Partial<Omit<Mate, "id" | "name" | "tint">> = {},
): Mate {
  return {
    id,
    name,
    tint,
    face: "idle",
    view: { state: "idle", ask: undefined, reply: words("Done."), dot: undefined },
    status: "idle",
    time: "3h",
    owner: NOVA,
    ...over,
  };
}

const working = (id: string, name: string, tint: MateTintId, line: string, time: string) =>
  mate(id, name, tint, {
    face: "working",
    status: "working",
    time,
    view: { state: "working", ask: line, reply: { kind: "live", words: line }, dot: undefined },
  });

const version = (label: string) => ({
  name: label,
  commit: undefined,
  sha: undefined,
  taggedBy: undefined,
  label,
});

function stop(projectId: string, name: string, over: Partial<GroupFlowStop> = {}): GroupFlowStop {
  return {
    id: projectId,
    name,
    state: "deployed",
    version: undefined,
    source: name === "production" ? "release" : "main",
    addresses: [],
    ...over,
  };
}

/** A project as the harness draws it: its group, its flow, its Mates, its places as the menu reads them. */
interface Project {
  readonly entry: ProjectsFlowGroup<Mate>;
  readonly chip?: ProductionChip;
  readonly since?: string;
  /** This tab's run began releasing then (wall ms). */
  readonly releaseSince?: number;
  readonly canPutLive: boolean;
  readonly merged?: { readonly by: Mate; readonly title: string; readonly at: string };
}

function project(input: {
  readonly id: string;
  readonly name: string;
  readonly mates: ReadonlyArray<Mate>;
  readonly coming?: ReadonlyArray<GroupFlowMate>;
  readonly production: GroupFlowProduction;
  readonly stages?: ReadonlyArray<GroupFlowStop>;
  readonly pullRequests?: GroupFlow["pullRequests"];
  readonly notLive?: number;
  readonly chip?: ProductionChip;
  readonly since?: string;
  readonly releaseSince?: number;
  readonly canPutLive?: boolean;
  readonly merged?: Project["merged"];
}): Project {
  const group: CanonicalGroup = {
    groupId: input.id,
    name: input.name,
    nameSource: "hq",
    environments: [],
    pending: [],
    production: undefined,
  } as unknown as CanonicalGroup;
  const flow: GroupFlow = {
    groupId: input.id,
    mates: [
      ...input.mates.map((entry) => ({
        projectId: entry.id,
        name: entry.name,
        previews: [],
        waiting: entry.view.state === "needs",
        failed: entry.view.state === "failed",
        talked: true,
        working: entry.view.state === "working",
        ...entry.flow,
      })),
      ...(input.coming ?? []),
    ],
    pullRequests: input.pullRequests ?? [],
    main: {
      head: undefined,
      hasCode: true,
      notLive: input.notLive ?? 0,
      notLiveAtLeast: false,
    },
    stages: input.stages ?? [],
    creatingStages: [],
    unreadStages: [],
    production: input.production,
    nextStep: { kind: "none", text: "", verb: undefined, target: undefined },
  };
  return {
    entry: {
      group,
      flow,
      activities: [],
      awaiting: false,
      changesAwaiting: false,
      mates: new Map(input.mates.map((entry) => [entry.id, entry])),
      stops: new Map(),
      others: [],
      lastMerged: undefined,
      line: undefined,
      placeholder: false,
    },
    ...(input.chip === undefined ? {} : { chip: input.chip }),
    ...(input.since === undefined ? {} : { since: input.since }),
    ...(input.releaseSince === undefined ? {} : { releaseSince: input.releaseSince }),
    ...(input.merged === undefined ? {} : { merged: input.merged }),
    canPutLive: input.canPutLive ?? false,
  };
}

const change = (number: number, title: string, mateProjectId: string): FlowPullRequest => ({
  repository: "app",
  number,
  title,
  kind: "code",
  mateProjectId,
  url: undefined,
  merged: false,
  mergedAt: undefined,
  headSha: "abc",
  baseBranch: "main",
  line: `app #${String(number)}`,
  updatedAt: undefined,
  ...standingLiterals.mergeableAuthor,
});

const inReview = (number: number, title: string, mateProjectId: string) => ({
  pull: change(number, title, mateProjectId),
});

/** The Mate of `O-outside`: its container runs, HQ holds no record of its project. */
const OUTSIDE_MATE = mate("outside-hq", "Juniper", "olive");

const JUNO_ASKS = mate("juno", "Juno", "sky", {
  face: "needs",
  status: "input",
  time: "8m",
  choices: ["Email code", "Google"],
  view: {
    state: "needs",
    ask: "Sign-in",
    reply: words("Should players sign in with an email code, or with Google?", "ink"),
    dot: "attention",
  },
});

/** A Mate whose creation stopped at HQ on a role the viewer does not hold (`?page=line-once`). */
const STUCK_BIRTH: SharedBirth = {
  id: "birth-sol",
  appId: "line-once",
  appName: "Kite Post",
  face: "",
  projectId: null,
  importProcessId: null,
  intent: undefined,
  startedAt: NOW - 26 * 60_000 - 1_000,
  progress: { phase: "creating-project", next: { kind: "wait", for: "hq" }, reason: null },
  state: "failed",
  offers: ["delete"],
  failure: {
    step: "create",
    code: "insufficientPermissions",
    at: ago(26),
    origin: "zerops",
    zerops: {
      words: "Cannot manage role 'OWNER' - your role 'ADMIN' has insufficient privileges.",
      status: 403,
      error: {
        code: "insufficientPermissions",
        message: "Cannot manage role 'OWNER' - your role 'ADMIN' has insufficient privileges.",
        meta: [],
      },
      request: { method: "POST", path: "/project" },
    },
  },
};

const standingProject = { groupId: "postcards", name: "Postcards", repo: "web" };
const standingMate = "mate";
const overviewStandingStates: Readonly<
  Record<string, ReadonlyArray<ReturnType<typeof navigationStandingLiteral>> | undefined>
> = {
  "O-preview-not-yet": [cutoverChangeLiterals.author],
  "O-preview-not-yet-colleague": [cutoverChangeLiterals.colleague],
};
const standingChanges = standingState === null ? undefined : overviewStandingStates[standingState];
const standingSummary = mostUrgentStanding(standingChanges ?? []);
const standingRows = overviewStandingRows(standingChanges, standingMate, {
  mateName: "Wren",
  person: () => undefined,
  clock: () => "",
});

const DEFAULT_PROJECTS: ReadonlyArray<Project> = [
  // (a) Setting up: its first Mate on its way, nothing runs.
  project({
    id: "acme",
    name: "Acme Docs",
    mates: [],
    coming: [
      {
        projectId: "juno-new",
        name: "Juno",
        previews: [],
        waiting: false,
        talked: false,
        coming: { face: { tint: "coral", shape: undefined } as never },
      },
    ],
    production: { kind: "absent" },
  }),
  // (b) Needs you: Juno asks, Raya works, Vale is free; merged work waits for production.
  project({
    id: "playwisely",
    name: "PlayWisely",
    mates: [
      JUNO_ASKS,
      working("raya", "Raya", "olive", "Building the weekly leaderboard", "2m"),
      mate("tess-p", "Tess", "rose", {
        face: "needs",
        status: "planReady",
        time: "20m",
        view: {
          state: "needs",
          ask: "Scores",
          reply: words("Plan: weekly scores reset on Monday. Go ahead?", "ink"),
          dot: "attention",
        },
      }),
      mate("vale", "Vale", "violet", { owner: INES, time: "1h" }),
    ],
    production: { kind: "absent" },
    // Not live yet, with a stage whose deploy failed: the card still lists it.
    stages: [stop("play-stage", "stage", { state: "failed" })],
    notLive: 4,
    canPutLive: true,
    merged: {
      by: mate("vale", "Vale", "violet"),
      title: "Share a score with a link",
      at: ago(60),
    },
  }),
  // (c) Running: two in review, three ready, production up six days; two automated Mates.
  project({
    id: "tea",
    name: "Tea Shop",
    mates: [
      {
        ...working("raya-t", "Raya", "olive", "Gift wrapping at checkout", "3m"),
        flow: partsOf(["app"], "raya-teashop"),
      },
      // Seven parts on dev pools, one with no public preview: they wrap inside the card.
      {
        ...working("vale-t", "Vale", "amber", "Tea of the month email", "11m"),
        flow: partsOf(["api", "edge", "embedder", "geo", "runner", "site", "web"], "vale-tea"),
      },
      {
        ...working("odo", "Odo", "slate", "#42 Prices round wrong in the cart", "12m"),
        automated: true,
      },
      { ...mate("tess", "Tess", "rose", { owner: INES }), automated: true },
    ],
    pullRequests: [
      inReview(51, "Gift cards at checkout", "raya-t"),
      {
        pull: {
          ...change(52, "Tea of the month banner", "vale-t"),
          ...(HARNESS_VIEWER === "limited"
            ? { ...standingLiterals.mergeableAuthorHasAsked, asked: { userId: "ada", at: ago(25) } }
            : HARNESS_VIEWER === "asked"
              ? { ...standingLiterals.mergeableMergerAsked, asked: { userId: "ada", at: ago(25) } }
              : standingLiterals.mergeableAuthor),
        },
      },
    ],
    production: {
      kind: "ready-to-release",
      stop: stop("tea-prod", "production", {
        version: version("v0.1.3"),
        addresses: [{ service: "app", url: "https://teashop-a1b2.prg1.zerops.app" }],
      }),
      line: "",
      candidate: { tag: "v0.1.4", waiting: 3 },
    },
    stages: [stop("tea-stage", "stage", { version: version("main") })],
    notLive: 3,
    since: ago(60 * 24 * 6),
    merged: { by: mate("vale-t", "Vale", "amber"), title: "Prices per 100 g", at: ago(25) },
  }),
  // (e) Many places: production runs six services, three stages each follow their own source.
  project({
    id: "acme-store",
    name: "Acme Store",
    mates: [
      { ...JUNO_ASKS, id: "juno-s", view: { ...JUNO_ASKS.view, ask: "Checkout" } },
      mate("toby-s", "Toby", "amber", { time: "2h" }),
      mate("ines-s", "Ines", "olive", { owner: INES, time: "1d" }),
      {
        ...working("odo-s", "Odo", "slate", "#42 Prices round wrong in the cart", "12m"),
        automated: true,
      },
      {
        ...mate("tess-s", "Tess", "rose", {
          time: "5h",
          view: {
            state: "idle",
            ask: undefined,
            reply: words("#39 Prices no longer round down in the cart · merged"),
            dot: undefined,
          },
        }),
        automated: true,
      },
    ],
    pullRequests: [
      inReview(71, "One-page checkout", "juno-s"),
      // A setup change Core held for a person: its merge would change production.
      {
        ...inReview(3, "Add object storage to the setup", "juno-s"),
        pull: {
          ...change(3, "Add object storage to the setup", "juno-s"),
          repository: "group",
          kind: "recipe",
          line: "#3",
        },
      },
    ],
    production: {
      kind: "ready-to-release",
      stop: stop("store-prod", "production", {
        version: version("v0.1.59"),
        addresses: [
          { service: "app", url: "https://shop.acme.example" },
          { service: "api", url: "https://api-acme-e5f6.prg1.zerops.app" },
        ],
      }),
      line: "",
      candidate: { tag: "v0.1.60", waiting: 2 },
    },
    stages: [
      stop("store-stage", "stage", {
        addresses: [{ service: "app", url: "https://app-acme-stage.prg1.zerops.app" }],
      }),
      stop("store-checkout", "stage-checkout", {
        source: "checkout-redesign",
        addresses: [{ service: "app", url: "https://app-acme-checkout.prg1.zerops.app" }],
      }),
      stop("store-perf", "stage-perf", { state: "failed", source: "perf-budget" }),
    ],
    notLive: 2,
    since: ago(60 * 24 * 9),
    merged: {
      by: mate("toby-s", "Toby", "amber"),
      title: "Gift cards at checkout",
      at: ago(60 * 5),
    },
  }),
  // (g) A release on its way, sent by this tab's run: production's line says it once, with its
  // clock; the run draws no second line.
  project({
    id: "ines-bakery",
    name: "Ines Bakery",
    mates: [mate("ines-b", "Ines", "olive", { time: "5m" })],
    production: {
      kind: "releasing",
      stop: stop("bakery-prod", "production", { version: version("v0.1.1") }),
      line: "",
      tag: "v0.1.2",
    },
    stages: [stop("bakery-stage", "stage")],
    chip: { label: "prod", state: "releasing", version: "v0.1.1", next: "v0.1.2" },
    since: ago(60),
    releaseSince: NOW - 42_000,
  }),
  // (f) Nothing released yet, no stage: one Mate at work.
  project({
    id: "juno-notes",
    name: "Juno Notes",
    mates: [working("juno-n", "Juno", "sky", "Sorting notes by tag", "4m")],
    production: { kind: "absent" },
    notLive: 1,
    canPutLive: true,
  }),
  // (g) Production and a stage set up, nothing deployed to either (Larkspur, 2026-10-28): each
  // its title and its word, no services shown as up, no address doors.
  project({
    id: "larkspur",
    name: "Lark Studio",
    mates: [mate("fen", "Fen", "sky", { time: "12m" })],
    production: {
      kind: "empty",
      stop: stop("lark-prod", "production", { state: "empty" }),
      line: "",
    },
    stages: [stop("lark-stage", "stage", { state: "empty" })],
    chip: { label: "prod", state: "empty" },
  }),
  // (h) Production down, and a Mate asks: the most urgent card, first in the grid.
  project({
    id: "harbor",
    name: "Harbor Radio",
    mates: [
      mate("nell", "Nell", "amber", {
        face: "needs",
        status: "input",
        time: "21m",
        view: {
          state: "needs",
          ask: "Region",
          reply: words("Which region should the stream run in, Prague or Frankfurt?", "ink"),
          dot: "attention",
        },
      }),
      mate("pell", "Pell", "olive", { time: "2d" }),
      mate("pim", "Pim", "sky", { owner: INES, time: "3d" }),
    ],
    production: {
      kind: "live",
      stop: stop("harbor-prod", "production", {
        version: version("v2.4.0"),
        addresses: [{ service: "app", url: "https://radio.harbor.example" }],
      }),
      line: "",
    },
    stages: [
      stop("harbor-stage", "stage", {
        version: version("a41c9e2"),
        addresses: [{ service: "app", url: "https://app-harbor-stage.prg1.zerops.app" }],
      }),
    ],
    chip: { label: "prod", state: "down", version: "v2.4.0" },
    since: ago(60 * 24 * 3),
  }),
  // (d) Release failed: production still runs v0.1.2. Raya has a draft ready to review.
  project({
    id: "watchlist",
    name: "Watchlist",
    mates: [
      mate("raya-w", "Raya", "coral", {
        time: "40m",
        view: {
          state: "idle",
          ask: undefined,
          reply: words("Search screenshot Watchlist guide Ready"),
          dot: undefined,
        },
      }),
    ],
    pullRequests: [
      {
        pull: { ...change(13, "Save a search", "raya-w"), ...standingLiterals.ready },
      },
    ],
    production: {
      kind: "deploy-failed",
      stop: stop("watch-prod", "production", { version: version("v0.1.2"), state: "failed" }),
      line: "",
      candidate: undefined,
    },
    stages: [stop("watch-stage", "stage", { version: version("main") })],
    chip: { label: "prod", state: "failed", version: "v0.1.2" },
    since: ago(60 * 24 * 9),
    merged: {
      by: mate("raya-w", "Raya", "coral"),
      title: "Remember where you stopped",
      at: ago(60),
    },
  }),
  // The line's states stand on their own pages (`?page=line-calm`), never among the cards.
  ...(params.get("page")?.startsWith("line-") === true ? lineProjects() : []),
  // What the page says once (`?page=once-full`, `once-bare`).
  ...(params.get("page")?.startsWith("once-") === true ? onceProjects() : []),
  // The Mates section's states stand on their own pages too (`?page=mates-seven`).
  ...(params.get("page")?.startsWith("mates-") === true ? matesProjects() : []),
  // A production deployed outside Mate (`?page=outside-set`, `outside-bare`), and the same
  // project before anybody said so (`outside-before`); `?outsideCards` stands them among the cards.
  ...(params.get("page")?.startsWith("outside-") === true || params.has("outsideCards")
    ? outsideProductionProjects()
    : []),
];

const PROJECTS =
  standingChanges === undefined
    ? DEFAULT_PROJECTS
    : [
        project({
          id: standingProject.groupId,
          name: standingProject.name,
          mates: [mate(standingMate, "Wren", "sky")],
          production: { kind: "absent" },
        }),
      ];

/** A change waiting for the viewer's review, as the flow lists it. */
function toReview(number: number, title: string, mateProjectId: string) {
  return { ...inReview(number, title, mateProjectId), review: true };
}

/** A change that no longer merges cleanly: its Mate's to fix. */
function conflicting(number: number, title: string, mateProjectId: string) {
  const pull: FlowPullRequest = {
    ...change(number, title, mateProjectId),
    ...standingLiterals.conflictAuthor,
  };
  return { ...inReview(number, title, mateProjectId), pull };
}

/**
 * A project that answers at every kind of address — production at two domains of its own and two
 * Zerops subdomains, a stage, three Mates with previews — with changes all along its line (full);
 * and one that answers nowhere (bare).
 */
function onceProjects(): ReadonlyArray<Project> {
  return [
    project({
      id: "once-full",
      name: "Kite Post",
      mates: [
        {
          ...working("juno-o", "Juno", "sky", "Postcards arrive in the order they were sent", "2m"),
          flow: partsOf(["app"], "juno"),
        },
        mate("wren-o", "Wren", "amber", { time: "40m", flow: partsOf(["app", "api"], "wren") }),
        mate("raya-o", "Raya", "olive", { time: "3d", flow: partsOf(["app"], "raya") }),
      ],
      pullRequests: [
        inReview(52, "A stamp picker on the postcard form", "wren-o"),
        conflicting(51, "Kites by the wind they need", "raya-o"),
      ],
      notLive: 2,
      production: {
        kind: "ready-to-release",
        stop: stop("oncefull-prod", "production", {
          version: version("v0.1.7"),
          addresses: [
            { service: "app", url: "https://app-kitepost-4d1a.prg1.zerops.app" },
            { service: "app", url: "https://kitepost.example" },
            { service: "api", url: "https://api-kitepost-4d1a.prg1.zerops.app" },
            { service: "api", url: "https://api.kitepost.example" },
          ],
        }),
        line: "",
        candidate: { tag: "v0.1.8", waiting: 2 },
      },
      stages: [
        stop("oncefull-stage", "stage", {
          addresses: [{ service: "app", url: "https://app-kitepost-9b3c.prg1.zerops.app" }],
        }),
      ],
      chip: { label: "prod", state: "ok", version: "v0.1.7" },
      since: ago(60 * 24 * 3),
    }),
    project({
      id: "once-bare",
      name: "Paper Kites",
      mates: [mate("ines-o", "Ines", "olive", { time: "1d" })],
      production: {
        kind: "live",
        stop: stop("oncebare-prod", "production", { version: version("v0.0.3") }),
        line: "",
      },
      chip: { label: "prod", state: "ok", version: "v0.0.3" },
      since: ago(60 * 24 * 9),
    }),
  ];
}

/** A colleague's Mate nobody has signed in yet: it waits for its person. */
function waitsForSignIn(id: string, name: string, tint: MateTintId, time: string) {
  return mate(id, name, tint, {
    owner: INES,
    time,
    view: { state: "idle", ask: undefined, reply: words("Waiting for sign-in"), dot: undefined },
  });
}

/**
 * The Mates section's states on a project's page: (two) one whose change waits for review and one
 * whose setup stopped; (three) two waiting for a colleague's sign-in and one with long last words;
 * (seven) every state at once; (twelve) a crowd; (none); (coming) one Mate being created.
 */
function matesProjects(): ReadonlyArray<Project> {
  const live = (id: string): GroupFlowProduction => ({
    kind: "live",
    stop: stop(`${id}-prod`, "production", {
      version: version("v0.3.1"),
      addresses: [{ service: "app", url: "https://teashop.example" }],
    }),
    line: "",
  });
  const page = (
    id: string,
    mates: ReadonlyArray<Mate>,
    over: Partial<Parameters<typeof project>[0]> = {},
  ) =>
    project({
      id: `mates-${id}`,
      name: "Tea Shop",
      mates,
      production: live(id),
      chip: { label: "prod", state: "ok", version: "v0.3.1" },
      since: ago(60 * 24 * 5),
      ...over,
    });
  const stopped = (name: string): GroupFlowMate => ({
    projectId: STUCK_BIRTH.id,
    name,
    previews: [],
    waiting: false,
    talked: false,
    coming: { face: { tint: "coral", shape: undefined } as never, failed: true },
  });
  // A colleague's Mate whose change waits for review: its row carries the change's Review.
  const juno = (id: string) =>
    mate(id, "Juno", "sky", {
      owner: INES,
      time: "12m",
      view: {
        state: "idle",
        ask: undefined,
        reply: words("Gift cards at checkout"),
        dot: undefined,
      },
      flow: partsOf(["app"], "tea"),
    });
  const vale = (id: string) =>
    mate(id, "Vale", "violet", {
      time: "3d",
      view: {
        state: "idle",
        ask: undefined,
        reply: words(
          "Done. The price per 100 g now leads on every tea card, the sold-out switch is remembered across visits, and I left the two older cards as they were so you can compare them side by side before I remove them.",
        ),
        dot: undefined,
      },
      flow: partsOf(["app"], "vale"),
    });
  const seven = [
    juno("juno-m7"),
    {
      ...working(
        "wren-m7",
        "Wren",
        "amber",
        "Adding the tea of the month banner to the home page",
        "1m",
      ),
      flow: partsOf(["app"], "wren"),
    },
    mate("raya-m7", "Raya", "olive", {
      face: "needs",
      status: "input",
      time: "26m",
      view: {
        state: "needs",
        ask: "Gift boxes",
        reply: words(
          "Should a gift box cost the same in every size, or go by its weight like the loose tea does?",
          "ink",
        ),
        dot: "attention",
      },
      flow: partsOf(["api", "web"], "raya"),
    }),
    mate("tess-m7", "Tess", "rose", {
      time: "2h",
      view: {
        state: "idle",
        ask: undefined,
        reply: words("Waiting for your sign-in", "ink"),
        dot: "attention",
      },
    }),
    vale("vale-m7"),
    waitsForSignIn("odo-m7", "Odo", "slate", "2d"),
  ];
  return [
    page("two", [juno("juno-m2")], {
      coming: [stopped("Sol")],
      pullRequests: [toReview(71, "Gift cards at checkout", "juno-m2")],
    }),
    page("three", [
      waitsForSignIn("odo-m3", "Odo", "slate", "2d"),
      waitsForSignIn("mira-m3", "Mira", "sand", "5d"),
      vale("vale-m3"),
    ]),
    page("seven", seven, {
      coming: [stopped("Sol")],
      pullRequests: [toReview(71, "Gift cards at checkout", "juno-m7")],
    }),
    page(
      "twelve",
      [
        ...seven,
        mate("pell-m12", "Pell", "olive", { time: "4d" }),
        mate("pim-m12", "Pim", "sky", { time: "6d", owner: INES }),
        mate("nell-m12", "Nell", "amber", { time: "8d" }),
        { ...mate("kara-m12", "Kara", "coral", { time: "9d" }), automated: true },
        mate("milo-m12", "Milo", "violet", { time: "12d" }),
      ],
      {
        coming: [stopped("Sol")],
        pullRequests: [toReview(71, "Gift cards at checkout", "juno-m7")],
      },
    ),
    // Automated Mates among the project's Mates (`?page=mates-automated-one`, `-three`).
    page("automated-one", [
      juno("juno-a1"),
      {
        ...working("odo-a1", "Odo", "slate", "#42 Prices round wrong in the cart", "12m"),
        automated: true,
      },
    ]),
    page("automated-three", [
      juno("juno-a3"),
      {
        ...working("odo-a3", "Odo", "slate", "#42 Prices round wrong in the cart", "12m"),
        automated: true,
      },
      {
        ...mate("tess-a3", "Tess", "rose", {
          time: "5h",
          view: {
            state: "idle",
            ask: undefined,
            reply: words("#39 Prices no longer round down in the cart · merged"),
            dot: undefined,
          },
        }),
        automated: true,
      },
      {
        ...mate("kara-a3", "Kara", "coral", {
          face: "needs",
          status: "input",
          time: "4m",
          view: {
            state: "needs",
            ask: "Gift boxes",
            reply: words("#44 Should a gift box cost the same in every size?", "ink"),
            dot: "attention",
          },
        }),
        automated: true,
      },
    ]),
    page("none", []),
    page("coming", [], {
      coming: [
        {
          projectId: "fen-coming",
          name: "Fen",
          previews: [],
          waiting: false,
          talked: false,
          coming: { face: { tint: "olive", shape: undefined } as never },
        },
      ],
    }),
  ];
}

/**
 * The line's states, its board's four first: (calm) a stage and a production, one change ready;
 * (stuck) a release that did not go live; (busy) ten times the activity, a copy on GitHub behind
 * and three more places, one delivered to a branch; (notlive) no production yet;
 * (nostage) live without a stage; for the line in full (`&picture=full`), (three) three Mates and a
 * release waiting, and (crowd) sixty changes from twelve Mates. `line-mine` draws the busy one compact, for one Mate.
 */
/**
 * Production deployed outside Mate: with the address somebody gave and a
 * change to review; with no address, beside a stage; and the first of them before anybody said so.
 */
function outsideProductionProjects(): ReadonlyArray<Project> {
  const ledger = {
    name: "Tea Ledger",
    mates: [mate("wren-f", "Wren", "amber"), mate("odo-f", "Odo", "slate")],
    pullRequests: [toReview(12, "A month of sales as one sheet", "wren-f")],
  };
  return [
    project({
      ...ledger,
      id: "outside-before",
      production: { kind: "absent" },
      notLive: 3,
      canPutLive: true,
    }),
    project({
      ...ledger,
      id: "outside-set",
      production: { kind: "outside", address: "https://ledger.tea-shop.example" },
    }),
    project({
      id: "outside-bare",
      name: "Acme Press",
      mates: [mate("ines-p", "Ines", "olive")],
      production: { kind: "outside", address: null },
      stages: [
        stop("press-stage", "stage", {
          addresses: [{ service: "app", url: "https://app-press-7c2e.prg1.zerops.app" }],
        }),
      ],
    }),
  ];
}

function lineProjects(): ReadonlyArray<Project> {
  const busy = project({
    id: "line-busy",
    name: "Tea House",
    mates: [
      mate("wren-b", "Wren", "amber"),
      mate("odo-b", "Odo", "slate"),
      mate("raya-b", "Raya", "olive"),
      mate("tess-b", "Tess", "rose"),
      mate("vale-b", "Vale", "sky"),
      mate("juno-b", "Juno", "violet"),
      mate("fen-b", "Fen", "coral"),
      mate("ines-b", "Ines", "sand"),
      mate("mira-b", "Mira", "olive"),
    ],
    pullRequests: [
      toReview(61, "Sold-out switch remembered across visits", "wren-b"),
      toReview(58, "Gift wrap at checkout", "wren-b"),
      toReview(57, "Tea of the month on the home page", "fen-b"),
      conflicting(55, "A tea quiz for new visitors", "tess-b"),
      conflicting(52, "Prices in three currencies", "juno-b"),
      inReview(60, "A steeping timer on each tea", "odo-b"),
      inReview(59, "Reviews under every tea", "raya-b"),
      inReview(56, "Subscriptions for a monthly box", "vale-b"),
      inReview(54, "A map of where each tea grows", "ines-b"),
      inReview(53, "Stock counts from the warehouse", "mira-b"),
      inReview(51, "Pairings: what to eat with each tea", "odo-b"),
      inReview(50, "A darker look for the evening", "raya-b"),
      inReview(36, "Faster images on tea cards", "vale-b"),
      inReview(35, "Weights in grams and ounces", "ines-b"),
    ],
    notLive: 12,
    production: {
      kind: "ready-to-release",
      stop: stop("busy-prod", "production", {
        version: version("v2.4.0"),
        addresses: [{ service: "app", url: "https://teahouse.example" }],
      }),
      line: "",
      candidate: { tag: "v2.5.0", waiting: 12 },
    },
    stages: [
      stop("busy-stage", "stage", {
        state: "deploying",
        addresses: [{ service: "app", url: "https://app-teahouse-stage.prg1.zerops.app" }],
      }),
      stop("busy-perf", "stage-perf", { state: "failed" }),
      stop("busy-demo", "demo", { version: version("v2.3.1") }),
      // A place delivered to a branch, which follows: the line in full hangs it under `main`.
      stop("busy-branch", "release branch", {
        git: {
          kind: "git",
          standing: "pushed",
          line: "Pushed v2.4.0",
          version: "v2.4.0",
          activeVersion: undefined,
          queuedVersion: undefined,
          previousVersion: "v2.3.1",
          repositories: [],
          pushed: 1,
          total: 1,
          lastPushed: new Map(),
          nextActor: "none",
          nextAction: "",
          blocked: false,
          recheck: false,
          release: { allowed: true, reason: undefined, actions: [] },
        },
      }),
    ],
    chip: { label: "prod", state: "ok", version: "v2.4.0" },
    since: ago(60 * 24 * 3),
  });
  // Twenty-six open changes, #35–#60, most of them a few Mates': the first has ten.
  const crowdOpen = [10, 5, 4, 3, 2, 1, 1].flatMap((count, at) =>
    Array.from({ length: count }, () => CROWD_MATES[at]?.id ?? ""),
  );
  const crowd = project({
    id: "line-crowd",
    name: "Tea House",
    mates: CROWD_MATES.map((each) => mate(each.id, each.name, each.tint)),
    pullRequests: crowdOpen.map((mateProjectId, at) => {
      const number = 60 - at;
      const title = crowdTitle(number);
      const made =
        at % 6 === 0
          ? toReview(number, title, mateProjectId)
          : at % 9 === 4
            ? conflicting(number, title, mateProjectId)
            : inReview(number, title, mateProjectId);
      return { ...made, pull: { ...made.pull, updatedAt: ago(20 + at * 35) } };
    }),
    notLive: 34,
    production: {
      kind: "ready-to-release",
      stop: stop("crowd-prod", "production", {
        version: version("v3.1.0"),
        addresses: [{ service: "app", url: "https://teahouse.example" }],
      }),
      line: "",
      candidate: { tag: "v3.2.0", waiting: 34 },
    },
    stages: [
      stop("crowd-stage", "stage", {
        state: "deploying",
        addresses: [{ service: "app", url: "https://app-teahouse-stage.prg1.zerops.app" }],
      }),
    ],
    chip: { label: "prod", state: "ok", version: "v3.1.0" },
    since: ago(60 * 24 * 4),
  });
  const three = project({
    id: "line-three",
    name: "Kite Mail",
    mates: [
      mate("milo-k", "Milo", "violet"),
      mate("kai-k", "Kai", "sky"),
      mate("nell-k", "Nell", "coral"),
    ],
    pullRequests: [
      toReview(14, "Schedule a letter for later", "milo-k"),
      conflicting(12, "Search by sender", "nell-k"),
      inReview(13, "Snooze a thread until Monday", "kai-k"),
      inReview(11, "Labels in colour", "nell-k"),
    ],
    notLive: 4,
    production: {
      kind: "ready-to-release",
      stop: stop("three-prod", "production", {
        version: version("v0.4.2"),
        addresses: [{ service: "app", url: "https://kitemail.example" }],
      }),
      line: "",
      candidate: { tag: "v0.4.3", waiting: 4 },
    },
    stages: [
      stop("three-stage", "stage", {
        state: "deploying",
        addresses: [{ service: "app", url: "https://app-kitemail-stage.prg1.zerops.app" }],
      }),
    ],
    chip: { label: "prod", state: "ok", version: "v0.4.2" },
    since: ago(60 * 24 * 3),
  });
  return [
    three,
    crowd,
    project({
      id: "line-calm",
      name: "Pear Studio",
      mates: [mate("milo-c", "Milo", "violet"), mate("kai-c", "Kai", "sky")],
      notLive: 1,
      production: {
        kind: "ready-to-release",
        stop: stop("calm-prod", "production", {
          version: version("v0.1.5"),
          addresses: [{ service: "app", url: "https://pear.studio.example" }],
        }),
        line: "",
        candidate: { tag: "v0.1.6", waiting: 1 },
      },
      stages: [
        stop("calm-stage", "stage", {
          // `&stage=empty` (or `deploying`, `checking`, `failed`): what its place says of it, and the picture of it.
          state: (params.get("stage") ?? "deployed") as GroupFlowStop["state"],
          addresses: [{ service: "app", url: "https://app-pear-7c2e.prg1.zerops.app" }],
        }),
      ],
      chip: { label: "prod", state: "ok", version: "v0.1.5" },
      since: ago(60 * 24 * 2),
    }),
    project({
      id: "line-stuck",
      name: "Relay Bot",
      mates: [mate("pia-r", "Pia", "rose")],
      pullRequests: [
        inReview(36, "Answer in the thread it was asked in", "pia-r"),
        inReview(35, "Remember each person's last question", "pia-r"),
        inReview(34, "A daily digest of what was asked", "pia-r"),
        inReview(33, "Quiet hours for the whole team", "pia-r"),
      ],
      notLive: 3,
      production: {
        kind: "deploy-failed",
        stop: stop("stuck-prod", "production", {
          version: version("v0.1.3"),
          state: "failed",
          addresses: [{ service: "bot", url: "https://relay.acme.example" }],
        }),
        line: "",
        candidate: { tag: "v0.1.6", waiting: 3 },
      },
      chip: { label: "prod", state: "failed", version: "v0.1.3" },
      since: ago(60 * 24 * 8),
    }),
    busy,
    // One merged change waits, one Mate works, one Mate's creation stopped at HQ.
    project({
      id: "line-once",
      name: "Kite Post",
      mates: [
        working("juno-k", "Juno", "sky", "Postcards arrive in the order they were sent", "2m"),
        mate("ravi-k", "Ravi", "olive", { time: "3d" }),
      ],
      coming: [
        {
          projectId: STUCK_BIRTH.id,
          name: "Sol",
          previews: [],
          waiting: false,
          talked: false,
          coming: { face: { tint: "coral", shape: undefined } as never, failed: true },
        },
      ],
      notLive: 1,
      production: {
        kind: "ready-to-release",
        stop: stop("once-prod", "production", {
          version: version("v0.1.7"),
          addresses: [
            { service: "app", url: "https://kitepost.example" },
            { service: "app", url: "https://www.kitepost.example" },
            { service: "api", url: "https://api-kitepost-4d1a.prg1.zerops.app" },
            { service: "app", url: "https://app-kitepost-4d1a.prg1.zerops.app" },
          ],
        }),
        line: "",
        candidate: { tag: "v0.1.8", waiting: 1 },
      },
      stages: [
        stop("once-stage", "stage", {
          addresses: [{ service: "app", url: "https://app-kitepost-9b3c.prg1.zerops.app" }],
        }),
      ],
      chip: { label: "prod", state: "ok", version: "v0.1.7" },
      since: ago(60 * 24 * 3),
    }),
    project({
      id: "line-notlive",
      name: "Swarm Lab",
      mates: [mate("kara-l", "Kara", "coral")],
      pullRequests: [toReview(5, "Agents hand work to each other", "kara-l")],
      production: { kind: "absent" },
      canPutLive: true,
    }),
    project({
      id: "line-nostage",
      name: "Field Notes",
      mates: [mate("ines-f", "Ines", "olive"), mate("toby-f", "Toby", "amber")],
      pullRequests: [
        conflicting(21, "Notes shared with a link", "toby-f"),
        inReview(20, "Voice notes, written out", "ines-f"),
      ],
      notLive: 2,
      production: {
        kind: "ready-to-release",
        stop: stop("field-prod", "production", {
          version: version("v1.2.0"),
          addresses: [{ service: "app", url: "https://fieldnotes.example" }],
        }),
        line: "",
        candidate: { tag: "v1.3.0", waiting: 2 },
      },
      chip: { label: "prod", state: "ok", version: "v1.2.0" },
      since: ago(60 * 24 * 4),
    }),
  ];
}

const byId = new Map(PROJECTS.map((entry) => [entry.entry.group.groupId, entry]));

// Each project's places as the menu would have drawn them: a place's Sites opens from them.
for (const { entry } of PROJECTS) {
  const { production, stages } = entry.flow;
  // Each Mate's parts as its Sites list reads them: a pool and its stage per part.
  const sitesMates = entry.flow.mates.flatMap((each) => {
    const parts = each.parts ?? [];
    const tint = entry.mates.get(each.projectId)?.tint;
    return parts.length === 0 || tint === undefined
      ? []
      : [
          {
            projectId: each.projectId,
            name: each.name,
            tint,
            hostnames: parts.flatMap((part) => [
              part.devService,
              ...(part.preview === undefined ? [] : [part.preview.service]),
            ]),
            pools: parts.filter((part) => part.pooled).map((part) => part.devService),
            routes: parts.flatMap((part) =>
              part.preview?.url === undefined
                ? []
                : [{ service: part.preview.service, url: part.preview.url }],
            ),
          },
        ];
  });
  showHarnessPlaces(
    entry.group.groupId,
    entry.group.name,
    [
      ...("stop" in production
        ? [
            {
              kind: "production" as const,
              projectId: production.stop.id,
              name: production.stop.name,
              version: production.stop.version?.label,
              addresses: production.stop.addresses,
            },
          ]
        : []),
      ...stages.map((stage) => ({
        kind: "stage" as const,
        projectId: stage.id,
        name: stage.name,
        version: stage.version?.label,
        addresses: stage.addresses,
      })),
    ],
    sitesMates,
    production.kind === "outside" ? production.address : null,
  );
}
const overviewViewer = standingState === "O-preview-not-yet-colleague" ? INES : NOVA;
const mineOf = (entry: Mate) => entry.owner === overviewViewer;

/**
 * What waits on the viewer in a project, as the menu's Waiting on you list holds it: each of their
 * Mates that asks, and each with a change in review.
 */
function waitingOf(entry: ProjectsFlowGroup<Mate>): ReadonlyArray<WaitingItem> {
  return [...entry.mates.values()].filter(mineOf).flatMap((each): ReadonlyArray<WaitingItem> => {
    const waiting = {
      projectId: each.id,
      name: each.name,
      tint: each.tint,
      shape: MATE_SHAPE_OF_TINT[each.tint],
      face: each.face,
    };
    const asks = each.view.state === "needs";
    const pulls = entry.flow.pullRequests.filter(({ pull }) => pull.mateProjectId === each.id);
    const pull = pulls[0]?.pull;
    if (asks)
      return [
        {
          kind: each.status === "planReady" ? "plan" : "question",
          key: `m:${each.id}`,
          mate: {
            ...waiting,
            kind: each.status === "planReady" ? "plan" : "question",
            ...(each.view.reply?.kind === "words" ? { text: each.view.reply.text } : {}),
          },
        },
      ];
    if (pull === undefined) return [];
    const change = {
      groupId: entry.group.groupId,
      repository: pull.repository,
      number: pull.number,
      title: pull.title,
    };
    const drafts = pulls.filter(({ pull }) => standingRow(pull)?.draft === true).length;
    return [
      {
        kind: "change",
        key: `m:${each.id}`,
        mate: {
          ...waiting,
          kind: "change",
          change,
          reviewCounts: { drafts, changes: pulls.length - drafts },
        },
      },
    ];
  });
}

/** Who has just arrived, by `?arrival=`: their membership as Zerops stores it. */
const ARRIVAL =
  (
    {
      developer: { roleCode: "NO_ACCESS", canCreateProjects: true },
      guest: { roleCode: "NO_ACCESS", canCreateProjects: false },
    } as Record<string, { roleCode: string; canCreateProjects: boolean }>
  )[params.get("arrival") ?? ""] ?? null;

/**
 * Everything that waits on the viewer, the one list both the menu's count and the overview's tab
 * read: their Mates' asks and changes, then each release a project offers.
 */
const ALL_WAITS: ReadonlyArray<WaitingItem> = [
  ...PROJECTS.flatMap(({ entry }) => waitingOf(entry)),
  ...PROJECTS.flatMap(({ entry }) =>
    cardReady(entry.flow) === undefined
      ? []
      : [
          {
            kind: "release" as const,
            key: `r:${entry.group.groupId}`,
            release: {
              groupId: entry.group.groupId,
              name: entry.group.name,
              ahead: cardReady(entry.flow)?.count,
            },
          },
        ],
  ),
];

/** `?page=tea` (or another project's id) opens on that project's own page instead. */
const FIRST_PAGE = params.get("page");

/**
 * Which of the three pages the harness's router is on: the page its matches hold, which the
 * router commits inside the pages' transition as the app's routes are (its location moves first).
 */
function useHarnessPage(): {
  readonly project: string | null;
  readonly place: string | null;
} {
  const pathname = useRouterState({
    select: (state) => state.matches.at(-1)?.pathname ?? "/zerops",
  });
  const [, at, groupId, last] = pathname.split("/");
  if (at !== "group" || groupId === undefined || last === undefined) {
    return { project: null, place: null };
  }
  return { project: groupId, place: last === "flow" ? null : last };
}

/**
 * A place's page as far as its head — the trail, the title, its line — so the way there and back
 * can be walked; its body is `design-detail.html`'s.
 */
function HarnessPlacePage({
  groupId,
  projectId,
}: {
  readonly groupId: string;
  readonly projectId: string;
}) {
  const entry = PROJECTS.find((each) => each.entry.group.groupId === groupId)?.entry;
  const line =
    entry === undefined
      ? undefined
      : placeLines({ flow: entry.flow, nowMs: NOW }).find((each) => each.projectId === projectId);
  const title = line?.kind === "production" ? "Production" : (line?.name ?? "Stage");
  const trail = usePageTrail({ project: { groupId, name: entry?.group.name }, here: title });
  return (
    <>
      <PageHeader
        summary={line === undefined ? undefined : <PlaceLine density="header" line={line} />}
        title={title}
        trail={<PageTrail trail={trail} />}
      />
      <Skeleton className="h-40 w-full" />
      <Skeleton className="h-24 w-full" />
    </>
  );
}

/** A place's vault, its values the vault fixture's whichever place opened it. */
function harnessVault(place: PlaceVault) {
  return (
    <VaultPanelBody
      actor="environment"
      impactOf={(scope, write) => vaultFixtureImpact(VAULT_FIXTURE, scope, write)}
      onRestart={() => Promise.resolve()}
      onWrite={() => Promise.resolve({ ok: true })}
      pending={new Map()}
      restarting={new Set()}
      view={VAULT_FIXTURE}
      who={{ kind: "environment", name: place.name }}
    />
  );
}

const automatedChange = taskStandingLiterals.mergeableMerger;
const boardMates = [
  ...boardLiteral.mates,
  { projectId: automatedChange.mateProjectId, name: "Pax", owner: null },
  { projectId: "r2-d2", name: "R2-D2", owner: "karlos-two" },
  { projectId: "junior", name: "Junior", owner: "bex-reader" },
];
const boardTints: Readonly<Record<string, MateTintId>> = {
  wren: "sky",
  finch: "rose",
  lark: "olive",
  "r2-d2": "sky",
  junior: "olive",
  [automatedChange.mateProjectId]: "sky",
};
const boardPeople = new Map([
  ["dana", "Dana"],
  ["ada", "Ada K."],
  ["sam", "Sam R."],
  ["ari", "Ari"],
  ["lee", "Lee"],
  ["karlos-two", "Karlos Two"],
]);
const boardNoop = () => {};

const mateWebProject = { groupId: "mate-web", name: "Mate Web", repo: "mate" };
const mateWebUpdatedAt = ago(6 * 60);
const mateWebChanges = [
  {
    number: 69,
    pullRequest: 579,
    title: "Thinking steps end on whole lines; design kit pages scroll",
    mateProjectId: "r2-d2",
    authorUserId: "karlos-two",
    at: ago(48 * 60),
    answer: standingLiterals.rebuildFailedReader,
    authorAnswer: standingLiterals.rebuildFailedAuthor,
  },
  {
    number: 72,
    pullRequest: 582,
    title: "Sidebar and project setup layout tweaks",
    mateProjectId: "junior",
    authorUserId: "bex-reader",
    at: ago(34 * 60),
    answer: standingLiterals.conflictReader,
    authorAnswer: standingLiterals.conflictAuthor,
  },
] as const;

function mateWebBoard(userId: string): BoardState {
  const template = boardLiteral.readers.author[0]!;
  return {
    project: mateWebProject,
    userId,
    changes: mateWebChanges.map((record) => ({
      ...template,
      ...(userId === record.authorUserId ? record.authorAnswer : record.answer),
      appId: mateWebProject.groupId,
      repo: mateWebProject.repo,
      number: record.number,
      title: record.title,
      mateProjectId: record.mateProjectId,
      authorUserId: record.authorUserId,
      openedAt: record.at,
      updatedAt: mateWebUpdatedAt,
      ...(template.acceptedVersion === undefined
        ? {}
        : {
            acceptedVersion: {
              ...template.acceptedVersion,
              title: record.title,
              acceptedAt: record.at,
            },
          }),
      ...(record.number === 69
        ? {
            previewBuild: {
              ...cutoverPreviewBuild,
              appId: mateWebProject.groupId,
              repo: mateWebProject.repo,
              number: record.number,
              state: "failed",
              reason: "A part did not answer",
            },
          }
        : {}),
      pullRequest: {
        number: record.pullRequest,
        url: `https://github.com/zeropsio/mate/pull/${record.pullRequest}`,
        state: "open",
      },
    })),
  };
}

interface BoardState {
  readonly userId: string;
  readonly project?: typeof standingProject;
  readonly changes: ReadonlyArray<HqChange>;
}

const boardStates: Readonly<Record<string, BoardState>> = {
  "O-mateweb": mateWebBoard("karlos-two"),
  "O-mateweb-bex": mateWebBoard("bex-reader"),
  "O-mateweb-other": mateWebBoard("lee"),
  "O-merger": { userId: "ada", changes: boardLiteral.merger },
  "O-stuck": { userId: "lee", changes: boardLiteral.stuck },
  "O-automated": {
    userId: "lee",
    changes: [{ ...automatedChange, appId: standingProject.groupId, repo: standingProject.repo }],
  },
  "O-empty": { userId: "lee", changes: boardLiteral.empty },
  "O-legend": { userId: "dana", changes: boardLiteral.legend },
  "O-author": { userId: "dana", changes: boardLiteral.author },
  "O-colleague": { userId: "lee", changes: boardLiteral.colleague },
};

function boardChangesState(state: string | null): BoardState | undefined {
  const board = state === null ? undefined : boardStates[state];
  if (board === undefined || board.project !== undefined) return board;
  // The shared standing cases use fixed timestamps. Give the displayed changes a recent history.
  const changes = board.changes
    .toSorted((left, right) => right.number - left.number)
    .map((change, index) => {
      const age = 24 + index * 8 * 60;
      const updatedAt = ago(age);
      return {
        ...change,
        openedAt: ago(age + 4 * 60),
        updatedAt,
        mergedAt: change.mergedAt === null ? null : updatedAt,
        closedAt: change.closedAt === null ? null : updatedAt,
        ...(change.acceptedVersion === undefined
          ? {}
          : { acceptedVersion: { ...change.acceptedVersion, acceptedAt: ago(age + 60) } }),
        ...(change.asked === undefined ? {} : { asked: { ...change.asked, at: updatedAt } }),
      };
    });
  return { ...board, changes };
}

function BoardChangesFixture({
  state,
  unread,
  failed,
}: {
  readonly state: BoardState;
  readonly unread: boolean;
  readonly failed: boolean;
}) {
  const { userId } = state;
  const person = (id: string) => boardPeople.get(id);
  const mateOf = (projectId: string) => {
    const mate = boardMates.find((mate) => mate.projectId === projectId);
    return mate === undefined
      ? undefined
      : {
          name: mate.name,
          mine: mate.owner === userId,
          tint: boardTints[projectId],
          shape: MATE_SHAPE_OF_TINT[boardTints[projectId] ?? "sky"],
        };
  };
  const sections = overviewSections({
    changes: unread
      ? undefined
      : state.changes.map((change) => flowChange(change, "https://hq.example")),
    mateOf,
    reader: { userId, person, clock: (at) => at },
  });
  const board: BoardView = {
    read: { state: "known", board: boardOf([], NOW, { viewerId: userId }) },
    spend: null,
    onReadAgain: boardNoop,
    onOpen: boardNoop,
  };
  const changes = {
    sections,
    failure: failed ? "Could not read changes" : undefined,
    mateOf,
    onOpenChange: boardNoop,
  };
  const trail = usePageTrail({ project: state.project ?? standingProject, here: "Board" });
  return (
    <Page width="full">
      <BoardPageView
        board={board}
        list={<ProjectAutomationView board={board} changes={changes} />}
        onClose={boardNoop}
        trail={<PageTrail trail={trail} />}
      />
    </Page>
  );
}

const boardState = boardChangesState(standingState);

function HarnessSidebar() {
  return (
    <aside
      className="shrink-0 border-e border-border bg-sidebar max-md:hidden"
      style={{ width: MENU_WIDTH }}
    >
      {/* The menu's top. */}
      {WORKS_CANNOT_CREATE ? (
        <TooltipProvider delay={0}>
          <SidebarChromeHeader
            actions={
              <span className="inline-flex">
                <SidebarCreateButton why={ASK_TO_CREATE_PROJECTS} />
              </span>
            }
            brand={<SidebarOverviewLink current />}
            isElectron={false}
          />
        </TooltipProvider>
      ) : (
        <SidebarChiefRow current={false} onOpen={() => {}} />
      )}
    </aside>
  );
}

function HarnessPage() {
  const placeVault = usePlaceVaultDrawer("harness", harnessVault);
  const { project: PAGE, place } = useHarnessPage();
  const projects =
    WORKS_CANNOT_CREATE || OUTSIDE_HQ
      ? PROJECTS.filter(({ entry }) => entry.group.groupId === "tea")
      : PROJECTS;
  const busy = FIRST_PAGE === "line-mine" ? byId.get("line-busy")?.entry : undefined;
  if (busy !== undefined)
    return (
      <div className="min-h-dvh bg-background text-foreground">
        <HarnessLineMine
          entry={busy}
          mine="wren-b"
          tintOf={(projectId) => busy.mates.get(projectId)?.tint}
        />
      </div>
    );
  if (boardState !== undefined)
    return (
      <div
        className="flex h-dvh bg-background text-foreground"
        data-kit-state={`overview/${standingState}`}
      >
        <HarnessSidebar />
        <main className="min-w-0 flex-1 overflow-y-auto bg-background" data-slot="sidebar-inset">
          <BoardChangesFixture
            failed={params.has("failed")}
            state={boardState}
            unread={params.has("reading")}
          />
        </main>
      </div>
    );
  return (
    <div
      className="flex h-dvh bg-background text-foreground"
      data-kit-state={
        WORKS_CANNOT_CREATE || OUTSIDE_HQ || KEPT || standingChanges !== undefined
          ? `overview/${standingState}`
          : undefined
      }
    >
      <HarnessSidebar />
      {/* The page's content region, as the app's frame marks it (`SidebarInset`). */}
      <main className="min-w-0 flex-1 overflow-y-auto bg-background" data-slot="sidebar-inset">
        <Page width={PAGE === null ? "full" : "page"}>
          {PAGE !== null && place !== null ? (
            <HarnessPlacePage groupId={PAGE} projectId={place} />
          ) : null}
          {PAGE === null ? (
            <ZeropsProjectsHeader
              newProject={
                WORKS_CANNOT_CREATE
                  ? { kind: "off", why: ASK_TO_CREATE_PROJECTS }
                  : { kind: "offered" }
              }
              noMateCount={KEPT ? 2 : 0}
            />
          ) : null}
          {/* The overview's body, as the app's stands it under its head (`ZeropsProjectsContent`). */}
          <div className="space-y-6">
            {PAGE === null ? (
              <OverviewFilters
                mine={projects.filter(({ entry }) => [...entry.mates.values()].some(mineOf)).length}
                onShow={() => {}}
                ownsMates={!WORKS_CANNOT_CREATE}
                show={undefined}
                waiting={ALL_WAITS.length}
              />
            ) : null}
            {ARRIVAL === null ? null : (
              <ArrivalWelcome
                apps={PROJECTS.slice(0, 1).map(({ entry }) => ({
                  groupId: entry.group.groupId,
                  name: entry.group.name,
                  mine: false,
                  addMate: ARRIVAL.canCreateProjects !== false,
                }))}
                onStart={() => {}}
                gateOf={() => null}
                orgId="harness"
                organizationName="Acme"
                painted
                settled
                viewer={ARRIVAL}
              />
            )}
            {place !== null ? null : (
              <ZeropsProjectsFlow<Mate>
                cardPlaces={(entry) => {
                  const found = byId.get(entry.group.groupId);
                  return {
                    chip: found?.chip,
                    since: found?.since,
                    releaseSince: found?.releaseSince,
                  };
                }}
                getKey={(entry) => entry.id}
                groups={overviewOrder(
                  projects.map((entry) => entry.entry),
                  (entry) => ({
                    broken: ["down", "failed"].includes(
                      byId.get(entry.group.groupId)?.chip?.state ?? "",
                    ),
                    asks: waitingOf(entry).some((item) => item.kind !== "change"),
                    reviews:
                      waitingOf(entry).some((item) => item.kind === "change") ||
                      entry.flow.production.kind === "ready-to-release",
                  }),
                )}
                hqCard={null}
                isMate={() => true}
                onRetryContainers={() => {}}
                openMate={() => () => {}}
                page={
                  PAGE === null
                    ? undefined
                    : {
                        groupId: PAGE,
                        render: harnessProjectPage(
                          PAGE,
                          () => acted.push(`add-mate:${PAGE}`),
                          [...(byId.get(PAGE)?.entry.mates.values() ?? [])].filter(
                            (entry) => entry.automated === true,
                          ),
                          () => acted.push(`add-automated-mate:${PAGE}`),
                        ),
                        unread: () => null,
                      }
                }
                renderProductionRun={(entry) =>
                  entry.group.groupId === "tea" ? (
                    <PutLiveRow
                      onAgain={() => acted.push("run-again")}
                      onContinue={undefined}
                      onReview={() => acted.push("run-review")}
                      project="Tea Shop"
                      standing={{ kind: "going", releasing: true, since: NOW - 42_000 }}
                    />
                  ) : null
                }
                renderEnvironment={() => null}
                renderGroupMenu={(entry) => (
                  // Its places' vaults, as the app's card menu offers them.
                  <ZeropsProjectMenu
                    actions={placeVaults(entry.flow, NOW).map((vault) => ({
                      id: `vault:${vault.projectId}`,
                      label: `${vault.name} vault`,
                      onSelect: () => placeVault.open?.(vault),
                    }))}
                    label="Project menu"
                  />
                )}
                renderMate={(entry, options) => {
                  // Among the containers of no project, as the page draws it (`renderMate`).
                  if (options.layout === "card")
                    return (
                      <ZeropsMateCard
                        face={entry.face}
                        line={
                          <>
                            <span className="min-w-0 truncate" data-zerops-surface="mate-subject">
                              {NOT_IN_HQ_LINE}
                            </span>
                            <ZeropsMateVerb
                              label="Set up Mate"
                              onClick={() => acted.push(`set-up-mate:${entry.id}`)}
                            />
                          </>
                        }
                        menu={
                          <ZeropsProjectMenu
                            actions={[
                              {
                                id: "open-in-platform",
                                label: "Open in Platform",
                                onSelect: () => acted.push(`open-in-platform:${entry.id}`),
                              },
                            ]}
                            label={`More for ${entry.name}`}
                          />
                        }
                        name={entry.name}
                        tint={entry.tint}
                      />
                    );
                  const row =
                    options.review === undefined
                      ? undefined
                      : flowStandingLine(options.review, {
                          mateName: entry.name,
                          userId: HARNESS_VIEWER === "asked" ? "ada" : "dana",
                          person: (id) =>
                            id === "ada" ? "Ada K." : id === "dana" ? "Dana L." : undefined,
                          clock: (at) => at,
                        });
                  const read = cardMateReading({
                    view: entry.view,
                    status: entry.status,
                    mine: mineOf(entry),
                  });
                  // On a card its wait stands in Waiting on you: the row is never lifted.
                  const reading = options.quiet === true ? { ...read, lift: undefined } : read;
                  // A change waiting for review that is not lifted carries its own Review, at the
                  // change's end, as the app's row has it (`OverviewCardMate`).
                  const review =
                    row?.button === undefined ||
                    options.quiet === true ||
                    reading.lift !== undefined ? null : (
                      <Button
                        data-zerops-surface="card-mate-review"
                        onClick={() => acted.push(`review:${entry.id}`)}
                        size="xs"
                        variant={row.tone === "asks" ? "secondary" : "ghost"}
                      >
                        {row.button}
                      </Button>
                    );
                  const lifted =
                    reading.lift === undefined ? null : (
                      <CardMateLiftActions
                        lift={reading.lift}
                        name={entry.name}
                        onApprove={() => acted.push(`approve:${entry.id}`)}
                        onFix={() => acted.push(`fix:${entry.id}`)}
                        onReply={(text) => acted.push(`reply:${entry.id}:${text}`)}
                        choices={(entry.choices ?? []).map((choice) => ({
                          label: choice,
                          primary: false,
                          onPick: () => acted.push(`pick:${entry.id}:${choice}`),
                        }))}
                      />
                    );
                  const card = options.layout === "page-card";
                  const face = (
                    <>
                      <MateFace size={card ? 64 : 32} state={entry.face} tint={entry.tint} />
                      {mineOf(entry) ? null : (
                        <MateOwnerMark
                          className={card ? OWNER_ON_CARD : OWNER_ON_ROW}
                          seat={{
                            kind: "person",
                            mark: ownerMark({
                              name: entry.owner.name,
                              initials: entry.owner.initials,
                              avatarUrl: null,
                            }),
                          }}
                        />
                      )}
                    </>
                  );
                  const mark = entry.automated === true ? <MateAutomatedMark /> : undefined;
                  const time = <MateRowTime dot={entry.view.dot}>{entry.time}</MateRowTime>;
                  // On its project's page a Mate is a card, from the same reading (`MateCard`): its
                  // previews behind its Sites door, its vault beside it, and a change that waits
                  // said as a line. Its own change is its line; a colleague's Mate says its own
                  // words and, under them, that a change of its waits (`OverviewCardMate`).
                  if (card) {
                    const waits = review !== null;
                    const own = waits && !mineOf(entry);
                    const said = own
                      ? cardMateReading({
                          view: entry.view,
                          status: entry.status,
                          mine: false,
                        })
                      : reading;
                    return (
                      <MateCard
                        changes={
                          own
                            ? {
                                count: 1,
                                mine: row?.tone === "asks",
                                ...(row?.words === undefined ? {} : { says: row.words }),
                              }
                            : undefined
                        }
                        doors={
                          <PlaceDoors
                            look="card"
                            name={entry.name}
                            sites={
                              options.parts.length === 0
                                ? undefined
                                : { groupId: PAGE ?? "", mateProjectId: entry.id }
                            }
                            vault={{
                              onOpen: () =>
                                placeVault.open?.({ projectId: entry.id, name: entry.name }),
                            }}
                          />
                        }
                        face={face}
                        key={entry.id}
                        line={
                          waits && !own ? (
                            <span data-zerops-surface="card-mate-change">
                              <GitPullRequestIcon
                                aria-hidden="true"
                                className="relative top-0.5 me-1 inline-block size-3.5"
                              />
                              {reading.text}
                            </span>
                          ) : undefined
                        }
                        mark={mark}
                        name={entry.name}
                        onOpen={() => acted.push(`open:${entry.id}`)}
                        // The card lifts nothing: its conversation and the Board answer.
                        reading={{ ...said, lift: undefined }}
                        spent={entry.automated === true ? options.spent : undefined}
                        standing={entry.id === standingMate ? standingSummary : undefined}
                        time={time}
                      />
                    );
                  }
                  return (
                    <>
                      <MateRow
                        actions={lifted}
                        face={face}
                        key={entry.id}
                        line={
                          review === null ? undefined : (
                            <span className={MATE_CHANGE} data-zerops-surface="card-mate-change">
                              <GitPullRequestIcon
                                aria-hidden="true"
                                className="size-3.5 flex-none"
                              />
                              <span className="min-w-0 flex-1 truncate">{reading.text}</span>
                              {review}
                            </span>
                          )
                        }
                        mark={mark}
                        name={entry.name}
                        onOpen={() => acted.push(`open:${entry.id}`)}
                        parts={options.parts}
                        reading={reading}
                        time={time}
                      />
                      {entry.id === standingMate ? (
                        <OverviewStandingRows
                          groupId={standingProject.groupId}
                          rows={standingRows}
                        />
                      ) : null}
                    </>
                  );
                }}
                renderComingBirth={(projectId) =>
                  projectId !== STUCK_BIRTH.id
                    ? undefined
                    : {
                        line: sharedBirthPresentation(STUCK_BIRTH).row,
                        stopped: sharedBirthPresentation(STUCK_BIRTH).attention,
                        onOpen: () => acted.push("open-birth"),
                        menu: (
                          <ZeropsProjectMenu
                            actions={[
                              {
                                id: "delete",
                                label: "Delete",
                                onSelect: () => acted.push("birth-delete"),
                              },
                            ]}
                            label="More for Sol"
                          />
                        ),
                      }
                }
                mateTint={(entry) => entry.tint}
                renderMateFace={(entry) => <MateFace size={16} state="idle" tint={entry.tint} />}
                renderReleaseVerb={(entry) =>
                  projectReleaseWait(ALL_WAITS, entry.group.groupId) === undefined ? null : (
                    <Button size="sm">Review release</Button>
                  )
                }
                // `?viewer=owner`: an Owner who owns no Mate in these projects — each release is
                // offered to them and is its people's to make (`releaseWaitsOnViewer`).
                releaseOnViewer={() => HARNESS_VIEWER !== "owner"}
                // Harbor Radio's production is down and Nell, the viewer's, would fix it; Watchlist's
                // failed release has no Mate of theirs, so its wait opens the place.
                placeFix={(entry) => ({
                  fixer: entry.group.groupId === "harbor" ? "Nell" : undefined,
                  onVerb: () => acted.push(`fix-place:${entry.group.groupId}`),
                })}
                cardWaits={(entry) =>
                  projectWaits({ items: waitingOf(entry), flow: entry.flow }).map((wait) => ({
                    wait,
                    face: <MateFace size={24} state={wait.mate.face} tint={wait.mate.tint} />,
                    onVerb: () => acted.push(`wait:${wait.key}`),
                  }))
                }
                setUpProduction={(entry) =>
                  byId.get(entry.group.groupId)?.canPutLive === true
                    ? () => acted.push(`put-live:${entry.group.groupId}`)
                    : undefined
                }
                addMate={(entry) => ({
                  onAdd: () => acted.push(`add-mate:${entry.group.groupId}`),
                  why: WORKS_CANNOT_CREATE ? ASK_TO_ADD_MATES : null,
                })}
                openPlaceVault={placeVault.open}
                ungrouped={
                  OUTSIDE_HQ ? [{ item: OUTSIDE_MATE, action: "set-up-mate", outsideHq: true }] : []
                }
              />
            )}
            {placeVault.drawer}
          </div>
        </Page>
      </main>
    </div>
  );
}

// A router of its own with the app's three pages, so a card's name, a place's line and a crumb go
// where they go in the app, by the app's own transition (`pagesViewTransition`).
const rootRoute = createRootRoute({ component: HarnessPage });
const router = createRouter({
  routeTree: rootRoute.addChildren(
    ["/zerops", "/group/$groupId/flow", "/group/$groupId/$projectId"].map((path) =>
      createRoute({ getParentRoute: () => rootRoute, path }),
    ),
  ),
  history: createMemoryHistory({
    initialEntries: [FIRST_PAGE === null ? "/zerops" : `/group/${FIRST_PAGE}/flow`],
  }),
  ...pagesViewTransition(),
}) as unknown as AppRouter;
Object.assign(window, { __overviewRouter: router });
createRoot(document.getElementById("design")!).render(
  <StrictMode>
    <FixedNowContext value={NOW}>
      <RouterProvider router={router} />
    </FixedNowContext>
  </StrictMode>,
);
