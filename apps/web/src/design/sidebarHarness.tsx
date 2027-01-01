import { HqEnvironmentId, ZeropsUserId } from "@t3tools/contracts";
/**
 * The sidebar, in every state it has, at the width it really gets — the thing
 * a string assertion cannot show you.
 *
 * Served by the dev server at `/design.html`. It renders the real components
 * with made-up data and no session, so there is no door to get through and
 * nothing live to disturb; both themes stand side by side because a sidebar
 * that reads well in one and badly in the other is a sidebar nobody checked.
 * Beside the menu stands the open Mate's conversation as far as its top bar,
 * so the logo row and the header read as the one line they share
 * (`?menu=closed` folds the menu into its corner mark).
 *
 * ## The states are the point
 *
 * A fixture that shows one pull request, one route and one deploy proves the
 * happy path and hides every way the menu falls over. So the roster below is
 * written to be *hostile*: a service with ten public routes, a Mate with six
 * open pull requests, a production twelve changes behind, a name too long for
 * any of the three widths, a deploy nobody named, a production that failed
 * with nothing running, a project with no stops at all. Each one is a state
 * the product really reaches, and each one broke something the first time it
 * was drawn (the owner, 2026-09-19: "I still don't see you having simulated
 * states with open prs, unreleased prod etc., so how can you judge the
 * detail?").
 *
 * Fixtures only. Nothing here ships in the app bundle — `design.html` is not
 * `index.html`, and no route imports this module.
 */
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import {
  StrictMode,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  type CSSProperties,
} from "react";
import { createRoot } from "react-dom/client";
import { RegistryContext } from "@effect/atom-react";
import { AtomRegistry } from "effect/reactivity";

import {
  type AccountReads,
  accountReadsAtom,
  makeAccountStore,
  rowAgentActivity,
} from "@t3tools/client-runtime/data";
import { mateStoppedLine } from "@t3tools/client-runtime/data/mateStatus";
import {
  fixtureOrganization,
  seedHqNavigation,
  type SeededHq,
} from "@t3tools/client-runtime/data/fixtures";
import type { CandidateRow } from "@t3tools/client-runtime/zerops/projections";
import {
  placedMenuRows,
  placedNames,
  placementsOf,
  type HqPlacement,
  type HqStructure,
} from "@t3tools/client-runtime/zerops/hq";
import {
  mateTintOf,
  deployedVersion,
  mateShapeOf,
  readZeropsMembership,
  type CanonicalEnvironmentRow as EnvironmentRow,
  type FlowPullRequest,
  isPlatformSubdomain,
} from "@t3tools/client-runtime/zerops";
import { scopeProjectRef, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { crewSnapshotFixture } from "@t3tools/client-runtime/zerops/crew/testing/fixtures";
import {
  navigationStandingLiteral,
  standingLiterals,
} from "@t3tools/client-runtime/zerops/standingLiterals";
import {
  ConversationId,
  type ConversationRow,
  type ConversationStands,
  EnvironmentId,
  ProjectId,
  RunId,
  ThreadId,
} from "@t3tools/contracts";
import type { MateTintId } from "@t3tools/shared/brand";
import { changeUrl } from "@t3tools/shared/hqChanges";
import { messagePreviewText } from "@t3tools/shared/messagePreview";
import type { MateThreadKind } from "@t3tools/shared/mateLink";
import { PanelLeftCloseIcon, PanelLeftOpenIcon } from "lucide-react";

import { COMMAND_PALETTE_ID, onOpenCommandPalette } from "~/commandPaletteBus";
import { AppBarView } from "~/components/chat/appBar/AppBar";
import { PanelLayoutControls } from "~/components/chat/PanelLayoutControls";
import { SidebarChromeHeader } from "~/components/sidebar/SidebarChrome";
import { SidebarNewProjectRow, SidebarProjectsRow } from "~/components/zerops/SidebarProjectsRow";
import { SidebarOrderButton } from "~/components/zerops/SidebarOrderButton";
import { SidebarScopeButton, SidebarScopeToggle } from "~/components/zerops/SidebarScopeButton";
import { RailNewProject, SidebarRail, useRailTiles } from "~/components/zerops/SidebarRail";
import type {
  WaitingCrew,
  WaitingItem,
  WaitingMate,
  WaitingKind,
  WaitingRelease,
  WaitingTask,
} from "~/zerops/waiting.logic";
import { Button } from "~/components/ui/button";
import { WorkspacePageHeader } from "~/components/WorkspacePageHeader";
import { ZeropsProjectLink } from "~/components/zerops/ZeropsProjectLink";
import { CommandDialog, CommandDialogPopup } from "~/components/ui/command";
import {
  chooseJumpItem,
  JumpBoxView,
  useJumpBoxModel,
  useJumpBoxState,
} from "~/components/zerops/JumpBox";
import {
  jumpActions as offeredJumpActions,
  jumpChangesOf,
  jumpWritePlan,
  type SidebarMenuIndex,
} from "~/components/zerops/JumpBox.logic";
import { SidebarJumpButton } from "~/components/zerops/SidebarJumpButton";
import { useWaitingNext } from "~/components/zerops/useSidebarWaiting";
import type { MateDecision } from "~/zerops/mateDecision.logic";
import type { SidebarCrewRead } from "~/components/zerops/crew/SidebarCrewMinis.logic";
import { SidebarAccountLine, SidebarHqStatus } from "~/components/zerops/SidebarHqStatus";
import { SidebarZeropsTree } from "~/components/zerops/SidebarZeropsTree";
import {
  Sidebar,
  SidebarContent,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from "~/components/ui/sidebar";
import { SidebarStage } from "~/components/zerops/SidebarStage";
import { useComposerDraftStore } from "~/composerDraftStore";
import { DraftId } from "~/composerDraftId";
import { setLocalStorageItem } from "~/hooks/useLocalStorage";
import { liveStepWords } from "~/zerops/liveStep";
import { useMenuFolds } from "~/zerops/menuFolds";
import { openAccountLifetime } from "~/zerops/accountLifetime";
import { shownInScope, useMateScope } from "~/zerops/mateScope";
import { cn, isMacPlatform } from "~/lib/utils";
import { resolveInitialThreadSidebarWidth } from "~/lib/threadSidebarWidth";
import { spokenUpcomingTimestamp } from "~/timestampFormat";
import { slashKeyOpensJumpBox } from "~/components/zerops/jumpSlash";
import { useSidebarJump } from "~/components/zerops/sidebarJump";
import type { PublicAddress } from "@t3tools/client-runtime/data/projections/place";
import type { ZeropsAgentActivity } from "@t3tools/client-runtime/data";
import type { BoardWait } from "~/zerops/waiting.logic";
import { PROJECT_ORDER_STORAGE_KEY, ProjectOrderSchema } from "~/zerops/projectOrderPreference";
import type { ZeropsMateOwner } from "~/zerops/useZeropsMateOwners";
import type { CrewDigest } from "@t3tools/shared/mateLink";
import type { MateLiveView } from "@t3tools/shared/hqMates";
import { AccountDataContext, type AccountData } from "~/zerops/accountData";
import { AccountFixture, CHIEF } from "./account-panel.fixtures";
import { harnessAppBar, readyBar } from "./app-bar.fixtures";
import { emptyInventoryRegistry } from "./mount";
import { ZeropsSessionContext } from "~/zerops/sessionContext";
import { menuTreeAtom } from "~/zerops/menuRows";
import type { ZeropsSessionValue } from "~/zerops/ZeropsSessionProvider";
import type { AppRouter } from "~/router";

import "../index.css";
import { COMING_PHASES, comingMenu, type ComingMenu, type ComingPhase } from "./comingMenuFixtures";
import {
  PLAN_ACTIVE,
  PLAN_ACTIVITY,
  PLAN_CANDIDATES,
  PLAN_COLLAPSED,
  PLAN_FLOWS,
  applicationFlowOfFixture,
  placeLineOfFixture,
  projectSitesOfFixture,
  type FlowFixture,
  PLAN_OWNERS,
} from "./sidebarPlanFixtures";

/** The harness's HQ: an address no browser resolves. */
const HARNESS_HQ = "https://hq.example.test";

const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();

/** A full sha, as a version name written before 2026-09-30 spells it. */
const sha = (seed: string) => seed.padEnd(40, "0").slice(0, 40);

function routes(
  ...specs: ReadonlyArray<[service: string, host: string, port?: number]>
): ReadonlyArray<PublicAddress> {
  return specs.map(([service, host, port = 80]) => ({
    service,
    serviceId: service,
    port,
    host,
    url: `https://${host}`,
    ownDomain: !isPlatformSubdomain(host),
    state: "live",
    answers: "serves",
    open: true,
  }));
}

/** The Mates a colleague signed in: they wait on their owner, never on the viewer. */
const COLLEAGUES_MATES: ReadonlySet<string> = new Set([
  "links-theo",
  "shop-otto",
  "shop-mira",
  "notes-iris",
  "notes-kai",
  "todo-nils",
]);

function candidate(
  id: string,
  name: string,
  hq: HqPlacement,
  options: {
    readonly connected?: boolean;
    readonly container?: boolean;
    readonly routes?: ReadonlyArray<PublicAddress>;
  } = {},
): CandidateRow {
  const { connected = true, container = true, routes: theRoutes } = options;
  // Every Mate here has its agent signed in (D6), as HQ's overview of it names them — by the
  // viewer, or by a colleague where its owner is not the viewer; the plan set's Hollin holds the
  // ones nobody has.
  const signer = ZeropsUserId.make(COLLEAGUES_MATES.has(id) ? "u-colleague" : "u-harness");
  const signed: HqPlacement =
    hq.kind !== "mate" || hq.mate === null
      ? hq
      : {
          ...hq,
          mate: {
            ...hq.mate,
            logins: { "claude-code": { signedInBy: signer, present: true, token: false } },
          },
        };
  const tagList = hq.kind === "mate" ? ["mate"] : [];
  const base = {
    key: `${id}:zcp`,
    presence: "known" as const,
    project: { id, name, status: "ACTIVE" as const, tagList, hq: signed },
    group: connected ? ("connected" as const) : ("ready" as const),
    // Where its conversation lives: what the jump box searches.
    ...(connected && container ? { environmentId: EnvironmentId.make(`env-${id}`) } : {}),
  };
  const withRoutes = theRoutes === undefined ? base : { ...base, addresses: theRoutes };
  // A stop's services, as the platform reads them: up, so its chip settles.
  const read = container
    ? withRoutes
    : {
        ...withRoutes,
        services: {
          hostnames: ["app"],
          deployedAt: hoursAgo(3),
          deployable: [],
          statuses: [{ hostname: "app", status: "ACTIVE" as const, runtime: true }],
        },
      };
  return container
    ? { ...withRoutes, service: { id: "zcp", name: "zcp", status: "ACTIVE" as const } }
    : {
        ...read,
        group: "unavailable",
        reason: "no Zerops Mate container in this project",
        missingContainer: true,
      };
}

function activity(input: {
  readonly id?: string;
  readonly subject?: string;
  readonly snippet?: string;
  readonly hours: number;
  readonly face: ZeropsAgentActivity["face"];
  readonly kind?: ZeropsAgentActivity["kind"];
  readonly unread?: boolean;
  readonly pausedUntil?: string;
  readonly task?: string;
}): ZeropsAgentActivity {
  const id = input.id ?? "thread";
  return {
    threadId: ThreadId.make(`thread-${id}`),
    kind: input.kind ?? "idle",
    status: null,
    face: input.face,
    subject: input.subject,
    snippet: input.snippet,
    at: hoursAgo(input.hours),
    hasWork: true,
    unread: input.unread ?? false,
    pausedUntil: input.pausedUntil,
    threadKey: `env-${id}:thread-${id}`,
    task: input.task ?? input.subject,
  };
}

/** A project of the harness — an application in its HQ — placing a Mate or a stop in it. */
const group = (appId: string, appName: string) => ({
  mate: (): HqPlacement => ({ appId, appName, kind: "mate", mate: { face: "" } }),
  stop: (kind: "stage" | "production"): HqPlacement => ({ appId, appName, kind, mate: null }),
});

/** What a waiting Mate's thread says it waits on, as the jump box reads it. */
const DECISIONS = new Map<string, MateDecision>([
  [
    "links-theo",
    {
      kind: "approval",
      requestId: "req-theo",
      title: "Theo wants to run",
      detail: "psql \"$DATABASE_URL\" -c 'DROP TABLE link_previews_legacy;'",
      choices: [
        { label: "Approve", value: "accept", primary: true },
        { label: "Deny", value: "decline", primary: false },
      ],
    },
  ],
  [
    "todo-vera",
    {
      kind: "question",
      requestId: "req-vera",
      questionId: "finished",
      question: "Should finished items sink to the bottom, or hide behind a toggle?",
      choices: [
        { label: "Sink to the bottom", value: "sink", primary: false },
        { label: "Hide behind a toggle", value: "hide", primary: false },
        { label: "Both, the toggle off by default", value: "both", primary: false },
      ],
      allowText: true,
    },
  ],
  [
    "todo-fen",
    { kind: "failure", message: "The deploy to stage failed: the build timed out after 120 s." },
  ],
]);

/** An application's automated Mate, on the task it names, or waiting for one. */
const automated = (
  appId: string,
  appName: string,
  task: {
    readonly number?: number;
    readonly title: string;
    readonly waiting?: true;
    readonly stopping?: true;
    /** It ended, hours ago: the Mate is free, its row says its last task. */
    readonly ended?: "merged" | "closed" | "done" | "failed" | "stopped";
    readonly endedHours?: number;
    readonly why?: "budget" | "unanswered";
  } | null,
): HqPlacement => ({
  appId,
  appName,
  kind: "mate",
  mate: {
    face: "",
    automated: true,
    task:
      task === null
        ? null
        : task.number === undefined
          ? {
              id: `task-${task.title}`,
              title: task.title,
              url: "https://acme.slack.com/archives/C042/p1",
              label: "#support on Slack",
              ...(task.waiting === true ? { waiting: true as const } : {}),
            }
          : {
              id: `task-${String(task.number)}`,
              repo: "acme/tea-shop",
              number: task.number,
              title: task.title,
              url: `https://github.com/acme/tea-shop/issues/${String(task.number)}`,
              ...(task.stopping === true ? { stopping: true as const } : {}),
              ...(task.ended === undefined ? {} : { ended: task.ended }),
              ...(task.endedHours === undefined
                ? {}
                : {
                    endedAt: new Date(Date.now() - task.endedHours * 3_600_000).toISOString(),
                  }),
              ...(task.why === undefined ? {} : { why: task.why }),
            },
  },
});

const LINKS = group("links", "Links");
const SHOP = group("shop", "Shop");
const NOTES = group("notes", "Notes");
const TODO = group("todo", "Todo");
const LONG = group("design-tokens", "Design system tokens and primitives");

const CANDIDATES: ReadonlyArray<CandidateRow> = [
  // A busy, healthy project: three Mates, a change of each kind waiting.
  candidate("links-enzo", "Enzo", LINKS.mate()),
  candidate("links-theo", "Theo", LINKS.mate()),
  candidate("links-wren", "Wren", LINKS.mate()),
  candidate("links-stage", "Links - stage", LINKS.stop("stage"), {
    container: false,
    routes: routes(["app", "links-stage.zerops.app"]),
  }),
  candidate("links-prod", "Links - production", LINKS.stop("production"), {
    container: false,
    routes: routes(["app", "links.example.com"]),
  }),

  // The hostile one: a Mate buried in pull requests, a production ten routes
  // wide and twelve changes behind, a stage mid-deploy.
  candidate("shop-mira", "Mira", SHOP.mate()),
  candidate("shop-otto", "Otto", SHOP.mate()),
  candidate("shop-stage", "Shop - stage", SHOP.stop("stage"), {
    container: false,
    routes: routes(["app", "shop-stage.zerops.app"], ["api", "api-shop-stage.zerops.app"]),
  }),
  candidate("shop-prod", "Shop - production", SHOP.stop("production"), {
    container: false,
    routes: routes(
      ["api", "api.shop.example.com"],
      ["api", "api.shop.example.com", 8443],
      ["admin", "admin.shop.example.com"],
      ["app", "shop.example.com"],
      ["app", "www.shop.example.com"],
      ["app", "shop.example.de"],
      ["app", "shop.example.co.uk"],
      ["assets", "static.shop.example.com"],
      ["docs", "docs.shop.example.com"],
      ["webhooks", "hooks.shop.example.com"],
    ),
  }),

  // A production somebody deployed by hand, and a stage that does not exist.
  candidate("notes-iris", "Iris", NOTES.mate()),
  candidate("notes-kai", "Kai", NOTES.mate()),
  candidate("notes-lena", "Lena", NOTES.mate()),
  candidate("notes-nora", "Nora", NOTES.mate()),
  // Signed in, and nobody has asked either anything yet: one says so, one holds a draft.
  candidate("notes-juno", "Juno", NOTES.mate()),
  candidate("notes-rhea", "Rhea", NOTES.mate()),
  // Its turn over, its own background checks running, its change still marked (Eli, 2026-10-14).
  candidate("notes-eli", "Eli", NOTES.mate()),
  candidate("notes-prod", "Notes - production", NOTES.stop("production"), {
    container: false,
    routes: routes(["app", "notes.example.com"], ["app", "www.notes.example.com"]),
  }),

  // The dead end: a production whose last deploy failed, running nothing.
  candidate("todo-vera", "Vera", TODO.mate()),
  candidate("todo-fen", "Fen", TODO.mate()),
  // A colleague's Mate asking its owner, beside Vera asking the viewer.
  candidate("todo-nils", "Nils", TODO.mate()),
  candidate("todo-stage", "Todo - stage", TODO.stop("stage"), {
    container: false,
    routes: routes(["app", "todo-stage.zerops.app"]),
  }),
  candidate("todo-prod", "Todo - production", TODO.stop("production"), { container: false }),

  // An application's automated Mates: one at work on a task from GitHub, one whose tasks' changes
  // wait for review (two, `FLOWS`), one free after its last task merged, one HQ stopped for the
  // spent budget, one that never had a task.
  candidate(
    "tea-nova",
    "Nova",
    automated("tea-shop", "Tea Shop", { number: 12, title: "Fix the checkout total" }),
  ),
  candidate(
    "tea-rio",
    "Rio",
    automated("tea-shop", "Tea Shop", { number: 7, title: "Show the tea's origin" }),
  ),
  candidate(
    "tea-sol",
    "Sol",
    automated("tea-shop", "Tea Shop", {
      number: 4,
      title: "Prices per 100 g",
      ended: "merged",
      endedHours: 3,
    }),
  ),
  candidate(
    "tea-kai",
    "Kai",
    automated("tea-shop", "Tea Shop", {
      number: 5,
      title: "Translate the menu",
      ended: "stopped",
      why: "budget",
      endedHours: 26,
    }),
  ),
  candidate("tea-ivo", "Ivo", automated("tea-shop", "Tea Shop", null)),
  // One whose task a person stopped, its Mate not stopped yet.
  candidate(
    "tea-raya",
    "Raya",
    automated("tea-shop", "Tea Shop", { number: 9, title: "Rename the shop", stopping: true }),
  ),
  // One whose task from Slack waits for a person's answer.
  candidate(
    "tea-lea",
    "Lea",
    automated("tea-shop", "Tea Shop", { title: "Update the price list", waiting: true }),
  ),
  candidate("tea-ida", "Ida", group("tea-shop", "Tea Shop").mate()),

  // A name longer than any width here, and a project that is only a Mate:
  // nothing has been set up for it to travel to yet.
  candidate("tokens-ada", "Ada", LONG.mate()),
];

const ACTIVITY = new Map<string, ZeropsAgentActivity>([
  [
    "tea-nova",
    {
      // On its task: the brief it got is never its line; the task is.
      ...activity({
        id: "tea-nova",
        task: "Work issue #12 in the project, check it, then open a change for review.",
        subject: "Work issue #12 in the project, check it, then open a change for review.",
        hours: 0.05,
        face: "working",
        kind: "working",
      }),
      runSince: hoursAgo(0.05),
      liveStep: { words: "Run the checkout tests" },
    },
  ],
  [
    "tea-rio",
    activity({
      id: "tea-rio",
      task: "Work issue #7 in the project, check it, then open a change for review.",
      subject: "Work issue #7 in the project, check it, then open a change for review.",
      snippet: "Opened a change for review: Show the tea's origin on its page.",
      hours: 1,
      face: "idle",
    }),
  ],
  [
    "tea-sol",
    activity({
      id: "tea-sol",
      task: "Work issue #9 in the project, check it, then open a change for review.",
      subject: "Work issue #9 in the project, check it, then open a change for review.",
      snippet: "Opened a change for review: Prices per 100 g.",
      hours: 3,
      face: "done",
    }),
  ],
  [
    "tea-lea",
    activity({
      id: "tea-lea",
      task: "Work the ask from #support in the project, check it, then open a change for review.",
      subject:
        "Work the ask from #support in the project, check it, then open a change for review.",
      snippet: "Which currency should the new prices use?",
      hours: 0.5,
      face: "idle",
    }),
  ],
  [
    "links-enzo",
    {
      // Working: the step it is on, as the server relays it (D5).
      ...activity({
        id: "links-enzo",
        task: "Add a search box above the list that filters the saved links",
        subject: "Run the build",
        snippet: "The search box filters as you type. Running the build now.",
        hours: 0.053,
        face: "working",
        kind: "working",
      }),
      runSince: hoursAgo(0.053),
      liveStep: { words: "Bundle the search box" },
    },
  ],
  [
    "links-theo",
    activity({
      id: "links-theo",
      subject: "Drop the old previews table once the cache is live",
      snippet: "The cache holds every preview. Dropping the old table needs your OK.",
      hours: 0.05,
      face: "needs",
      kind: "approval",
    }),
  ],
  [
    "shop-mira",
    activity({
      id: "shop-mira",
      subject: "Split the checkout into a two-step flow with a saved basket",
      snippet: "Mira hit the usage limit. Work can continue when it resets.",
      hours: 1,
      face: "sleep",
      pausedUntil: new Date(Date.now() + 2.5 * 3_600_000).toISOString(),
    }),
  ],
  [
    "shop-otto",
    activity({
      id: "shop-otto",
      subject: "Why does the VAT come out wrong for Irish orders?",
      snippet: "Because the rate table is keyed by country and Ireland has…",
      hours: 30,
      face: "done",
      unread: true,
    }),
  ],
  [
    "notes-iris",
    activity({
      id: "notes-iris",
      subject: "Show a live character count under the body field of the note form",
      snippet: 'Healthy, and the rendered body confirms "0 characters"…',
      hours: 20,
      face: "idle",
    }),
  ],
  [
    "todo-vera",
    {
      // Needs you: the question itself, as the server relays it (D6).
      ...activity({
        id: "todo-vera",
        subject: "Move finished items out of the way",
        snippet: "I looked at how the list sorts today.",
        hours: 0.2,
        face: "needs",
        kind: "input",
      }),
      question: "Should finished items sink to the bottom, or hide behind a toggle?",
    },
  ],
  [
    "todo-nils",
    {
      // A colleague's Mate asking its owner: its question at rest, nothing on the viewer.
      ...activity({
        id: "todo-nils",
        subject: "Sort the list by due date",
        snippet: "The items have no due date yet.",
        hours: 0.1,
        face: "needs",
        kind: "input",
      }),
      question: "Should an item without a due date go first or last?",
    },
  ],
  [
    "todo-fen",
    {
      // Stopped on an error: its first line.
      ...activity({
        id: "todo-fen",
        subject: "Rename the app in the page title and the main heading",
        snippet: "Renamed it in the title; deploying to stage now.",
        hours: 0.3,
        face: "needs",
        kind: "failed",
      }),
      errorLine: "The deploy to stage failed: the build timed out after 120 s.",
    },
  ],
  [
    "notes-eli",
    {
      ...activity({
        id: "notes-eli",
        subject: "Check every page of the release in the browser",
        snippet: "Captures are coming in. I'll report once the final check is done.",
        hours: 0.2,
        face: "working",
        kind: "working",
      }),
      waitsOnHelpers: true,
      backgroundWork: {
        items: [
          { title: "Final batched browser check", of: "mate", since: Date.now() - 900_000 },
          { title: "Wait for the final check to finish", of: "mate", since: Date.now() - 600_000 },
          {
            title: "Wait for the final check to complete",
            of: "mate",
            since: Date.now() - 300_000,
          },
        ],
        count: 4,
      },
    },
  ],
  [
    "notes-kai",
    // Asked, and no answer yet: the row is simply shorter.
    activity({
      id: "notes-kai",
      subject: "Add a dark mode to the note editor",
      hours: 3,
      face: "idle",
    }),
  ],
  [
    "notes-lena",
    {
      // Sent a moment ago, its run not started: the dots hold the line.
      ...activity({
        id: "notes-lena",
        subject: "Why is the export to PDF so slow?",
        hours: 0.01,
        face: "idle",
      }),
      awaitingWords: true,
    },
  ],
  [
    "notes-nora",
    {
      // A Board task reads as working before its run's start arrives. Its previous result is old.
      ...activity({
        id: "notes-nora",
        subject: "Say how many notes there are",
        hours: 8 * 24,
        face: "working",
        kind: "working",
      }),
      awaitingWords: true,
      askedByTask: true,
    },
  ],
  [
    "tokens-ada",
    activity({
      subject: "Pull the spacing scale out of the components into one file",
      snippet: "There were four scales. They are one now, and nothing moved…",
      // Untouched for more than a week: it folds into its project's quiet Mates.
      hours: 9 * 24,
      face: "idle",
    }),
  ],
]);

function pull(
  input: Partial<FlowPullRequest> & { number: number; mateProjectId: string },
): FlowPullRequest {
  const repos = input.repos ?? [{ repo: "appdev" }];
  // Its application, which a Mate's id here begins with.
  const appId = input.mateProjectId.split("-")[0] ?? input.mateProjectId;
  return {
    repos,
    title: "Change",
    kind: "code",
    url: changeUrl(HARNESS_HQ, appId, input.number),
    merged: false,
    mergedAt: undefined,
    baseBranch: "main",
    line: `appdev #${input.number}`,
    updatedAt: hoursAgo(2),
    ...standingLiterals.mergeableAuthor,
    ...input,
  };
}

/** A change whose branch has fallen behind `main` and conflicts with it: HQ will not merge it. */
const behindPull = (input: Partial<FlowPullRequest> & { number: number; mateProjectId: string }) =>
  pull({ ...standingLiterals.conflictAuthor, ...input });

function environment(
  input: Partial<Omit<EnvironmentRow, "version" | "versionRepository">> & {
    projectId: string;
    /** The Zerops app-version name, parsed the way the product parses it. */
    appVersionName?: string | undefined;
    versionRepository?: string | undefined;
  },
): EnvironmentRow {
  const { appVersionName, projectId, versionRepository = "appdev", ...rest } = input;
  const version = deployedVersion(appVersionName);
  const source = rest.source ?? "main";
  return {
    kind: "environment",
    name: "stage",
    tier: "stage",
    source,
    commit: version.commit,
    version,
    versionRepository,
    line: version.label === undefined ? source : `${source} · ${version.label}`,
    tone: "good",
    deploys: [],
    keyGap: false,
    ...rest,
    id: HqEnvironmentId.make(projectId),
    target: { kind: "zerops", projectId: ProjectId.make(projectId) },
  };
}

/** What a release would put live, as `releaseContents` carries it: one comparison of `appdev`. */
const changes = (...subjects: ReadonlyArray<string>) => [
  {
    repository: "appdev",
    services: ["app"],
    commits: subjects.map((subject, index) => ({
      sha: `c${index}`,
      subject,
      authorName: "Juno",
      at: "2026-10-02T10:00:00.000Z",
      change: null,
    })),
    total: subjects.length,
    truncated: false,
  },
];

const FLOWS = new Map<string, FlowFixture>([
  [
    "links",
    {
      pullRequests: [
        pull({
          number: 4,
          title: "Add a search box above the list",
          mateProjectId: "links-enzo",
          ...standingLiterals.conflictAuthor,
          merged: false,
          mergedAt: undefined,
        }),
        // Enzo's #4 in a second repository: each of its rows names its own.
        pull({
          number: 4,
          repos: [{ repo: "apidev" }],
          title: "Rebuild the API on the new schema",
          mateProjectId: "links-enzo",
        }),
        pull({
          number: 5,
          title: "Cache the link previews",
          mateProjectId: "links-theo",
          ...standingLiterals.conflictAuthor,
          merged: false,
          mergedAt: undefined,
        }),
      ],
      environments: new Map([
        ["links-stage", environment({ projectId: "links-stage", appVersionName: sha("3f9c1b2e") })],
        [
          "links-prod",
          environment({
            projectId: "links-prod",
            name: "production",
            tier: "production",
            source: "release",
            appVersionName: `${sha("77ab0e1f")} v1.4.0 ada`,
          }),
        ],
      ]),
      releaseOffered: true,
      releaseWaits: { count: 0 },
      releasesRead: "answered",
      releaseContents: changes(
        "Add a search box above the list",
        "Rename the app in the page title",
        "Cache the link previews",
      ),
    },
  ],
  [
    "shop",
    {
      pullRequests: [
        // Six on one Mate: past the fold, which is the state the fold exists for.
        pull({
          number: 41,
          title: "Two-step checkout: the basket step",
          mateProjectId: "shop-mira",
        }),
        pull({
          number: 42,
          title: "Two-step checkout: the payment step",
          mateProjectId: "shop-mira",
          ...standingLiterals.conflictAuthor,
          merged: false,
          mergedAt: undefined,
        }),
        behindPull({
          number: 38,
          title: "Keep the basket in local storage across a reload",
          mateProjectId: "shop-mira",
        }),
        pull({
          number: 39,
          title: "Tidy the order confirmation email template",
          mateProjectId: "shop-mira",
          ...standingLiterals.conflictAuthor,
          merged: false,
          mergedAt: undefined,
        }),
        pull({ number: 40, title: "Extract the price formatter", mateProjectId: "shop-mira" }),
        behindPull({
          number: 31,
          title: "Add an index on orders.created_at",
          mateProjectId: "shop-mira",
        }),
        pull({
          number: 44,
          title: "Fix the VAT rate table for Ireland",
          mateProjectId: "shop-otto",
        }),
        pull({
          number: 45,
          repos: [{ repo: "group" }],
          kind: "recipe",
          title: "Give the stage a bigger database",
          mateProjectId: "shop-otto",
        }),
      ],
      environments: new Map([
        [
          "shop-stage",
          environment({
            projectId: "shop-stage",
            appVersionName: sha("b21d904c"),
            tone: "pending",
          }),
        ],
        [
          "shop-prod",
          environment({
            projectId: "shop-prod",
            name: "production",
            tier: "production",
            source: "release",
            appVersionName: `${sha("5c3ea18b")} v2.11.0 mira`,
          }),
        ],
      ]),
      releaseOffered: true,
      releaseWaits: { count: 0 },
      releasesRead: "answered",
      // Twelve behind: the number a production reaches when nobody released
      // for a fortnight, and the list a hover cannot hold.
      releaseContents: changes(
        "Two-step checkout: the basket step",
        "Extract the price formatter",
        "Fix the VAT rate table for Ireland",
        "Tidy the order confirmation email template",
        "Add an index on orders.created_at",
        "Keep the basket in local storage across a reload",
        "Retry the payment webhook three times",
        "Stop logging the full card token",
        "Move the sitemap to the CDN",
        "Bump the image resizer",
        "Add a health check to the worker",
        "Drop the unused coupons table",
      ),
    },
  ],
  [
    "notes",
    {
      pullRequests: [
        pull({ number: 7, title: "Release checks for every page", mateProjectId: "notes-eli" }),
      ],
      environments: new Map([
        [
          "notes-prod",
          environment({
            projectId: "notes-prod",
            name: "production",
            tier: "production",
            source: "release",
            // Nobody tagged this: somebody pushed it by hand during an outage.
            appVersionName: "hotfix-cache-headers",
          }),
        ],
      ]),
      releaseOffered: false,
      releasesRead: "answered",
    },
  ],
  [
    "todo",
    {
      pullRequests: [
        pull({ number: 9, title: "Rename the app in the page title", mateProjectId: "todo-fen" }),
      ],
      environments: new Map([
        [
          "todo-stage",
          environment({
            projectId: "todo-stage",
            appVersionName: sha("3f9c1b2e"),
            tone: "pending",
          }),
        ],
        [
          "todo-prod",
          environment({
            projectId: "todo-prod",
            name: "production",
            tier: "production",
            source: "release",
            // Never deployed, and the last attempt failed: the dead end.
            tone: "bad",
          }),
        ],
      ]),
      releaseOffered: false,
      releasesRead: "answered",
    },
  ],
  [
    "design-tokens",
    {
      pullRequests: [],
      environments: new Map(),
      releaseOffered: false,
      releasesRead: "answered",
    },
  ],
  [
    // Rio's changes, one per task, both waiting for review: its line says how many.
    "tea-shop",
    {
      pullRequests: [
        pull({ number: 7, title: "Show the tea's origin", mateProjectId: "tea-rio" }),
        pull({ number: 8, title: "Sort teas by strength", mateProjectId: "tea-rio" }),
      ],
      environments: new Map(),
      releaseOffered: false,
      releasesRead: "answered",
    },
  ],
]);

/** A picture that needs no network: a flat disc standing in for a photo. */
const PORTRAIT = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect width="16" height="16" fill="#3b5b7a"/><circle cx="8" cy="6" r="3" fill="#e8c4a8"/><ellipse cx="8" cy="15" rx="6" ry="5" fill="#e8c4a8"/></svg>',
)}`;

/**
 * Whose each Mate is: a picture, initials where the account has none, and a
 * Mate whose owner the member list could not name — which wears no badge.
 * Fen's crew is the viewer's own and Otto's a colleague's, so their menus
 * differ by *Crew*.
 */
const OWNERS = new Map<string, ZeropsMateOwner>([
  [
    "links-enzo",
    { name: "Petra Malá", called: "Petra", initials: "PM", avatarUrl: PORTRAIT, isViewer: true },
  ],
  [
    "links-theo",
    { name: "Jan Beneš", called: "Jan", initials: "JB", avatarUrl: null, isViewer: false },
  ],
  [
    "todo-fen",
    { name: "Petra Malá", called: "Petra", initials: "PM", avatarUrl: PORTRAIT, isViewer: true },
  ],
  [
    "shop-otto",
    { name: "Jan Beneš", called: "Jan", initials: "JB", avatarUrl: null, isViewer: false },
  ],
  [
    "shop-mira",
    { name: "Petra Malá", called: "Petra", initials: "PM", avatarUrl: PORTRAIT, isViewer: false },
  ],
  [
    "notes-iris",
    { name: "Eva Dvořák", called: "Eva", initials: "ED", avatarUrl: null, isViewer: false },
  ],
  [
    "notes-kai",
    { name: "Jan Beneš", called: "Jan", initials: "JB", avatarUrl: null, isViewer: false },
  ],
  [
    "notes-lena",
    { name: "Petra Malá", called: "Petra", initials: "PM", avatarUrl: PORTRAIT, isViewer: true },
  ],
  [
    "notes-nora",
    { name: "Petra Malá", called: "Petra", initials: "PM", avatarUrl: PORTRAIT, isViewer: true },
  ],
  [
    "todo-vera",
    { name: "Petra Malá", called: "Petra", initials: "PM", avatarUrl: PORTRAIT, isViewer: true },
  ],
  [
    "todo-nils",
    { name: "Jan Beneš", called: "Jan", initials: "JB", avatarUrl: null, isViewer: false },
  ],
]);

/**
 * `?set=coming`: one project while its new Mate comes up (`comingMenuFixtures.ts`), its phase
 * from `&phase=` and `window.__comingMenu.go(phase)`; `&alone=1` makes it the project's only Mate.
 */
const COMING_SET = new URLSearchParams(location.search).get("set") === "coming";
const COMING_ALONE = new URLSearchParams(location.search).get("alone") === "1";
const COMING_PHASE: ComingPhase =
  COMING_PHASES.find((phase) => phase === new URLSearchParams(location.search).get("phase")) ??
  "coming";
/**
 * Who looks at it: the person who signed in the fixture set's own Mates — only theirs wait on
 * them. In `?set=coming`, the person who added Quinn, so it waits for their sign-in — or with
 * `&viewer=colleague` anybody else, who reads that nobody has signed it in yet.
 */
const COMING_VIEWER: ZeropsSessionValue | null = !COMING_SET
  ? ({ user: { id: "u-harness" }, activeOrganization: null } as unknown as ZeropsSessionValue)
  : ({
      activeOrganization: null,
      user: {
        id:
          new URLSearchParams(location.search).get("viewer") === "colleague"
            ? "u-other"
            : "u-harness",
      },
    } as unknown as ZeropsSessionValue);

function stageComingSet() {
  const harbor = group("harbor", "Harbor");
  const stage = candidate("harbor-stage", "stage", harbor.stop("stage"), { container: false });
  return {
    candidates: [
      candidate("harbor-juno", "Juno", harbor.mate()),
      {
        ...stage,
        project: { ...stage.project, status: "CREATING" as const },
        services: { hostnames: [], statuses: [] },
      },
    ],
    activity: new Map<string, ZeropsAgentActivity>(),
    flows: new Map<string, FlowFixture>([
      [
        "harbor",
        {
          pullRequests: [],
          environments: new Map([
            ["harbor-stage", environment({ projectId: "harbor-stage", tone: "pending" })],
          ]),
          releaseOffered: false,
          releasesRead: "answered",
        },
      ],
    ]),
    owners: new Map<string, ZeropsMateOwner>(),
    active: "harbor-juno",
    collapsed: [],
  };
}

/**
 * `?state=release-first`: a merged change waits for the project's first production, which has none
 * yet: the project row's mark says so, as every waiting release's does.
 */
function releaseFirstSet() {
  const groupId = "harbor";
  const mateProjectId = "harbor-wren";
  const harbor = group(groupId, "Harbor");
  const stageId = `${groupId}-stage`;
  return {
    candidates: [
      candidate(mateProjectId, "Wren", harbor.mate()),
      candidate(stageId, "stage", harbor.stop("stage"), { container: false }),
    ],
    activity: new Map([
      [mateProjectId, activity({ id: mateProjectId, hours: 26 / 60, face: "idle" })],
    ]),
    flows: new Map<string, FlowFixture>([
      [
        groupId,
        {
          pullRequests: [],
          environments: new Map([
            [
              stageId,
              environment({
                projectId: stageId,
                name: "stage",
                tier: "stage",
                source: "main",
                appVersionName: `main ${sha("5c0ffee1")}`,
              }),
            ],
          ]),
          releasesRead: "answered",
          releaseWaits: { count: 1, first: true },
          releaseSummary: { total: 1, changeCount: 1, atLeast: false },
        },
      ],
    ]),
    owners: new Map<string, ZeropsMateOwner>(),
    active: mateProjectId,
    collapsed: [],
  };
}

/** `?state=release-mark-stopped`: the same mark on a row whose stopped operation offers both presses. */
const STOPPED_PRESSES = (["End", "Continue"] as const).map((word) => ({
  id: word,
  word,
  label: `${word} Wren's setup`,
  onSelect: () => {},
}));

/** `?state=release-mark`: six merged changes wait for production, the project row's one mark. */
function releaseMarkSet() {
  const groupId = "harbor";
  const mateProjectId = "harbor-wren";
  const harbor = group(groupId, "Harbor");
  const productionId = `${groupId}-prod`;
  return {
    candidates: [
      candidate(mateProjectId, "Wren", harbor.mate()),
      candidate(productionId, "production", harbor.stop("production"), { container: false }),
    ],
    activity: new Map([
      [mateProjectId, activity({ id: mateProjectId, hours: 26 / 60, face: "idle" })],
    ]),
    flows: new Map<string, FlowFixture>([
      [
        groupId,
        {
          pullRequests: [],
          environments: new Map([
            [
              productionId,
              environment({
                projectId: productionId,
                name: "production",
                tier: "production",
                source: "release",
                appVersionName: `${sha("77ab0e1f")} v1.4.0 ada`,
              }),
            ],
          ]),
          releaseOffered: true,
          releasesRead: "answered",
          releaseWaits: { count: 6 },
          releaseSummary: { total: 6, changeCount: 6, atLeast: false },
        },
      ],
    ]),
    owners: new Map<string, ZeropsMateOwner>(),
    active: mateProjectId,
    collapsed: [],
  };
}

/**
 * `?state=release-marks`: six projects whose release is ready, some beside an unseen answer, then
 * one whose release somebody asked the reader for and one whose release failed. HQ seeds the waits.
 */
function releaseMarksSet() {
  const projects = [
    { id: "harbor", name: "Harbor", mate: "Wren", count: 6, unread: false },
    { id: "orbit", name: "Orbit", mate: "Ugo", count: 1, unread: true },
    { id: "beacon", name: "Beacon", mate: "Red", count: 3, unread: false },
    { id: "kiln", name: "Kiln", mate: "Hal", count: 3, unread: true },
    { id: "loom", name: "Loom", mate: "Vira", count: 12, unread: true },
    { id: "atlas", name: "Atlas", mate: "Noor", count: 2, unread: false },
    { id: "quarry", name: "Quarry", mate: "Ada", count: 2, unread: false },
    { id: "meadow", name: "Meadow", mate: "Pim", count: 1, unread: false, failed: "v0.4.2" },
  ];
  const mateOf = (project: { readonly id: string }) => `${project.id}-mate`;
  const productionOf = (project: { readonly id: string }) => `${project.id}-prod`;
  return {
    candidates: projects.flatMap((project) => {
      const placed = group(project.id, project.name);
      return [
        candidate(mateOf(project), project.mate, placed.mate()),
        candidate(productionOf(project), "production", placed.stop("production"), {
          container: false,
        }),
      ];
    }),
    activity: new Map(
      projects.map((project, index) => [
        mateOf(project),
        activity({
          id: mateOf(project),
          subject: "Tidy the opening hours",
          snippet: "The opening hours now stand under the address.",
          hours: index + 1,
          face: project.unread ? "done" : "idle",
          unread: project.unread,
        }),
      ]),
    ),
    flows: new Map<string, FlowFixture>(
      projects.map((project) => [
        project.id,
        {
          pullRequests: [],
          environments: new Map([
            [
              productionOf(project),
              environment({
                projectId: productionOf(project),
                name: "production",
                tier: "production",
                source: "release",
                appVersionName: `${sha("77ab0e1f")} v1.4.0 ada`,
              }),
            ],
          ]),
          releaseOffered: true,
          releasesRead: "answered",
          releaseWaits: { count: project.count },
          releaseSummary: { total: project.count, changeCount: project.count, atLeast: false },
          releaseFailed: project.failed !== undefined,
        },
      ]),
    ),
    owners: new Map<string, ZeropsMateOwner>(),
    person: { mine: true, ownerUserId: "u-harness", waitsOnViewer: false, unseen: null },
    waits: {
      quarry: [{ kind: "release-asked", key: "release", since: hoursAgo(1) }],
      meadow: [{ kind: "release-failed", key: "release:v0.4.2", since: hoursAgo(2) }],
    },
    active: "harbor-mate",
    collapsed: [],
  };
}

/**
 * `?state=row-room`: what ends a menu row's title line, each in its own room. Orbit's one Mate
 * offers its settings and its project's page; Harbor's head its page and each of its Mates its
 * settings; Beacon's one Mate has an unseen result beside a failed production's tag; Lighthouse's
 * name is long enough that its failed production's tag folds to its dot before the name gives way.
 */
function rowRoomSet() {
  const orbit = group("orbit", "Orbit");
  const harbor = group("harbor", "Harbor");
  const beacon = group("beacon", "Beacon");
  const lighthouse = group("lighthouse", "Lighthouse inventory ledger");
  // Production down: its one serving runtime failed (`stopServing`).
  const down = (id: string, placement: HqPlacement): CandidateRow => {
    const stop = candidate(id, "production", placement, { container: false });
    return {
      ...stop,
      services: {
        hostnames: ["app"],
        deployedAt: hoursAgo(3),
        deployable: [],
        statuses: [{ hostname: "app", status: "ACTION_FAILED" as const, runtime: true }],
      },
    } as CandidateRow;
  };
  const calm = {
    pullRequests: [],
    environments: new Map(),
    releaseOffered: false,
    releasesRead: "answered" as const,
  };
  return {
    candidates: [
      candidate("orbit-ugo", "Ugo", orbit.mate()),
      candidate("harbor-ada", "Ada", harbor.mate()),
      candidate("harbor-ben", "Ben", harbor.mate()),
      candidate("harbor-cy", "Cy", harbor.mate()),
      candidate("beacon-red", "Red", beacon.mate()),
      down("beacon-prod", beacon.stop("production")),
      candidate("lighthouse-kim", "Kim", lighthouse.mate()),
      down("lighthouse-prod", lighthouse.stop("production")),
    ],
    activity: new Map([
      [
        "orbit-ugo",
        activity({
          id: "orbit-ugo",
          subject: "The weather board is a Draft",
          face: "idle",
          hours: 50,
        }),
      ],
      [
        "harbor-ada",
        activity({ id: "harbor-ada", subject: "Ports listed", face: "idle", hours: 3 }),
      ],
      [
        "harbor-ben",
        activity({ id: "harbor-ben", subject: "Tide tables", face: "idle", hours: 30 }),
      ],
      ["harbor-cy", activity({ id: "harbor-cy", subject: "Berth map", face: "idle", hours: 52 })],
      [
        "beacon-red",
        activity({
          id: "beacon-red",
          subject: "Should the red stay?",
          face: "idle",
          hours: 96,
          unread: true,
        }),
      ],
      [
        "lighthouse-kim",
        activity({
          id: "lighthouse-kim",
          subject: "Stock counts",
          face: "idle",
          hours: 5,
          unread: true,
        }),
      ],
    ]),
    flows: new Map<string, FlowFixture>([
      ["orbit", calm],
      ["harbor", calm],
      ["beacon", calm],
      ["lighthouse", calm],
    ]),
    owners: new Map<string, ZeropsMateOwner>(),
    active: "harbor-ada",
    collapsed: [],
  };
}

/**
 * `?state=crew-waits`: crews standing idle on the viewer. Fen's own Draft is ready and four of its
 * crew of seven hold a finished piece for the viewer's review; Gus's crew has one question; Hal's
 * crew has a check that fails. Their faces wear their marks; each Mate's line stays its last
 * message.
 */
function crewWaitsSet() {
  const fen = "kiln-fen";
  const gus = "kiln-gus";
  const hal = "kiln-hal";
  const base = {
    pullRequests: [],
    environments: new Map(),
    releaseOffered: false,
    releasesRead: "answered" as const,
  };
  const draft = (mateProjectId: string, number: number, title: string) => ({
    ...navigationStandingLiteral(number, title, standingLiterals.ready),
    mateProjectId,
  });
  const resting = (id: string, subject: string) =>
    activity({ id, subject, snippet: "The crew is on it.", face: "idle", hours: 58 / 60 });
  const crewOf = (
    size: number,
    attention: ReadonlyArray<readonly [kind: string, handle: string]>,
  ): SidebarCrewRead => {
    const ready = attention.filter(([kind]) => kind === "ready-to-land");
    return {
      status: "applied",
      crew: {
        crewmates: CREW_WAITS_NAMES.slice(0, size).map(([name, tint], index) => ({
          handle: name.toLowerCase(),
          displayName: name,
          tint,
          lead: index === 0,
          threadId: ThreadId.make(`thread-crew-${name.toLowerCase()}`),
          threadKind: "idle" as const,
          loginKey: null,
        })),
        attention: attention.map(([kind, handle], index) => ({
          id: `${kind}:task-${String(index)}`,
          kind,
          handle,
        })),
        readyTasks: ready.map(([, handle], index) => ({
          id: `task-${String(index)}`,
          owner: handle,
        })),
        personLands: true,
      },
    };
  };
  return {
    candidates: [
      candidate(fen, "Fen", group("kiln", "Kiln").mate()),
      candidate(gus, "Gus", group("kiln", "Kiln").mate()),
      candidate(hal, "Hal", group("kiln", "Kiln").mate()),
    ],
    activity: new Map<string, ZeropsAgentActivity>([
      [fen, resting(fen, "Build the booking calendar")],
      [gus, resting(gus, "Move the uploads to object storage")],
      [hal, resting(hal, "Split the checkout into steps")],
    ]),
    flows: new Map<string, FlowFixture>([
      [
        "kiln",
        {
          ...base,
          changeStandings: [
            draft(fen, 2, "Booking calendar"),
            draft(gus, 3, "Uploads in object storage"),
            draft(hal, 4, "Checkout in steps"),
          ],
        },
      ],
    ]),
    owners: new Map<string, ZeropsMateOwner>(),
    person: { mine: true, ownerUserId: "u-harness", waitsOnViewer: true, unseen: null },
    crews: new Map<string, SidebarCrewRead>([
      [
        fen,
        crewOf(7, [
          ["ready-to-land", "bo"],
          ["ready-to-land", "cy"],
          ["ready-to-land", "dee"],
          ["ready-to-land", "eve"],
        ]),
      ],
      [gus, crewOf(3, [["question", "cy"]])],
      [hal, crewOf(3, [["check-failed", "bo"]])],
    ]),
    active: hal,
    collapsed: [],
  };
}

/**
 * `?state=mate-lines`: what each Mate's line says, its main conversation's last message: the
 * Mate's own words, the person's led by "You" while the Mate works on them, a colleague's led by
 * their name, a long message in markdown said as plain words with its password masked, and a
 * question in ink. A sign-in reads the account this page does not mount: `design-mate-sign-in`.
 */
function mateLinesSet() {
  const orchard = group("orchard", "Orchard");
  const viewer = {
    name: "Petra Malá",
    called: "Petra",
    initials: "PM",
    avatarUrl: PORTRAIT,
    isViewer: true,
  };
  const markdown = [
    "**Done.** I split `checkout.ts` into [three steps](https://example.app/pull/12):",
    "",
    "1. the basket",
    "2. the address — the staging password is Plum-42-tree",
    "3. the payment, with a summary above the *Pay* button",
  ].join("\n");
  return {
    candidates: [
      candidate("orchard-finch", "Finch", orchard.mate()),
      candidate("orchard-lark", "Lark", orchard.mate()),
      candidate("orchard-wren", "Wren", orchard.mate()),
      candidate("orchard-dove", "Dove", orchard.mate()),
      candidate("orchard-ida", "Ida", orchard.mate()),
    ],
    activity: new Map<string, ZeropsAgentActivity>([
      [
        "orchard-finch",
        activity({
          id: "orchard-finch",
          subject: "Make the catalogue load faster",
          snippet: "I moved the filters above the list. The page loads in 0.4 s now.",
          hours: 0.3,
          face: "idle",
        }),
      ],
      [
        "orchard-lark",
        {
          ...activity({
            id: "orchard-lark",
            subject: "Make the header sticky on small screens",
            hours: 0.02,
            face: "working",
            kind: "working",
          }),
          runSince: hoursAgo(0.02),
          liveStep: { words: "Editing a file" },
        },
      ],
      [
        "orchard-wren",
        activity({
          id: "orchard-wren",
          subject: "Split the checkout into steps",
          snippet: messagePreviewText(markdown) ?? "",
          hours: 1.5,
          face: "done",
          unread: true,
        }),
      ],
      [
        "orchard-dove",
        {
          ...activity({
            id: "orchard-dove",
            subject: "Add a filter for archived items",
            snippet: "Should the filter include archived items?",
            hours: 0.5,
            face: "needs",
            kind: "input",
          }),
          question: "Should the filter include archived items?",
        },
      ],
      [
        "orchard-ida",
        activity({
          id: "orchard-ida",
          subject: "Add the opening hours to the footer",
          hours: 2,
          face: "idle",
        }),
      ],
    ]),
    flows: new Map<string, FlowFixture>(),
    owners: new Map<string, ZeropsMateOwner>([
      ["orchard-finch", viewer],
      ["orchard-lark", viewer],
      ["orchard-wren", viewer],
      ["orchard-dove", viewer],
      [
        "orchard-ida",
        { name: "Fia Novak", called: "Fia", initials: "FN", avatarUrl: null, isViewer: false },
      ],
    ]),
    // Its project open, as the conversation open in it leaves it.
    active: "orchard-finch",
    collapsed: [],
  };
}

/** One conversation as the engine's row tells it: what it says of where it stands, and its state. */
function standingRow(
  id: string,
  subject: string,
  says: readonly [word: string, label: string, turn: ConversationStands["turn"], now: boolean],
  acts: ReadonlyArray<string>,
  row: Pick<ConversationRow, "state"> & Partial<ConversationRow>,
): ConversationRow {
  const since = Date.now() - 4 * 60_000;
  const [word, label, turn, now] = says;
  const run = RunId.make(`${id}/r/2`);
  const over = row.latestRun !== undefined;
  return {
    conversationId: ConversationId.make(`thread-${id}`),
    agent: null,
    revision: { environmentId: `env-${id}`, epoch: 1, seq: 9 },
    activeRunId: over ? null : run,
    runStatus: over ? "ready" : "running",
    latestRun: { id: run, end: null, endedAt: null, turnState: "running" },
    subject,
    snippet: null,
    at: since,
    askedAt: null,
    stands: {
      says: { word, label, line: "", tone: "neutral", moving: now, since: null, seen: null },
      by: null,
      turn,
      runsOn: now ? { now: true, until: null } : null,
      may: acts.map((act) => ({ act, basis: run })),
      about: [],
    },
    ...row,
  };
}

/**
 * `?state=stands`: each Mate's row and its menu's Stop as the engine's own answer gives them
 * (`ConversationStands`): the person's own message starting (its words are taken back in the
 * conversation, so the menu offers no Stop), a task's brief starting (Stop), an approval over its
 * work (Stop), a turn silent for a while (Stop), a Stop in force, and a turn just stopped.
 */
function standsSet() {
  const since = Date.now() - 4 * 60_000;
  const { mate } = group("orchard", "Orchard");
  const viewer = {
    name: "Petra Malá",
    called: "Petra",
    initials: "PM",
    avatarUrl: PORTRAIT,
    isViewer: true,
  };
  const works = { state: { kind: "working", since, waitsOnHelpers: false } } as const;
  const ended = (end: NonNullable<ConversationRow["latestRun"]>["end"]) => ({
    latestRun: {
      id: RunId.make("ended/r/2"),
      end,
      endedAt: since,
      turnState: "interrupted" as const,
    },
  });
  const rows: ReadonlyArray<readonly [name: string, row: ConversationRow]> = [
    [
      "Finch",
      standingRow(
        "finch",
        "Make the catalogue load faster",
        ["starting", "Starting…", "mate", true],
        ["withdraw"],
        {
          state: { kind: "queued", since },
        },
      ),
    ],
    [
      "Lark",
      standingRow(
        "lark",
        "Add a filter for archived items",
        ["starting", "Starting…", "mate", true],
        ["stop"],
        {
          state: { kind: "queued", since },
          subjectTask: true,
        },
      ),
    ],
    [
      "Wren",
      standingRow(
        "wren",
        "Clean the old previews",
        ["approval", "Needs approval", "person", false],
        ["approve", "stop"],
        {
          state: {
            kind: "waiting",
            on: "approval",
            words: "May I drop the table of old previews?",
          },
        },
      ),
    ],
    [
      "Dove",
      standingRow(
        "dove",
        "Split the checkout into steps",
        ["silent", "No word for a while", "mate", true],
        ["stop"],
        {
          ...works,
        },
      ),
    ],
    [
      "Juno",
      standingRow(
        "juno",
        "Move the footer links",
        ["stopping", "Stopping…", "nobody", false],
        ["stop-again"],
        {
          state: { ...works.state, stopping: true },
        },
      ),
    ],
    [
      "Max",
      standingRow(
        "max",
        "Count the orders of last week",
        ["stopped", "Stopped", "nobody", false],
        [],
        {
          state: { kind: "idle" },
          ...ended({ kind: "stopped", by: { kind: "person", subject: "design-author" } }),
        },
      ),
    ],
  ];
  const idOf = (name: string) => `orchard-${name.toLowerCase()}`;
  return {
    candidates: rows.map(([name]) => candidate(idOf(name), name, mate())),
    activity: new Map<string, ZeropsAgentActivity>(
      rows.map(([name, row]) => [
        idOf(name),
        rowAgentActivity(
          row,
          EnvironmentId.make(row.revision.environmentId),
          new Date().toISOString(),
          { nowMs: Date.now(), liveStepWords },
        ),
      ]),
    ),
    flows: new Map<string, FlowFixture>(),
    owners: new Map<string, ZeropsMateOwner>(rows.map(([name]) => [idOf(name), viewer])),
    active: "orchard-finch",
    collapsed: [],
  };
}

/**
 * `?state=crew-glance`: Mates whose crews run while the Mates themselves rest, read from each
 * crew's pulse and its crewmates' newest words. Vira's one crew works (Bo, 12 minutes); Noor's two
 * crews, Checkout at work (Cy and Dee) and Search up next after it; Harbour, a project of two Mates
 * each with a crew, Pim's at work and Quill's waiting, its newest words Quill's crewmate's; Hal's
 * crew asks the viewer a question. Each row's face works or needs the viewer, its clock is the
 * crew's, and its line is the crewmate's newest words, led by its name.
 *
 * `?state=crew-glance-colleague`: the same Mates, a colleague's: their crews still work on their
 * faces, Hal's crew's question waits on its owner and its face rests.
 */
function crewGlanceSet(colleague: boolean) {
  const vira = "loom-vira";
  const noor = "atlas-noor";
  const pim = "harbour-pim";
  const quill = "harbour-quill";
  const hal = "kiln-hal";
  const resting = (id: string, subject: string, snippet: string, hours: number) =>
    activity({ id, subject, snippet, face: "idle", hours });
  const seat = (
    name: string,
    tint: MateTintId,
    lead: boolean,
    kind: "idle" | "input" = "idle",
  ) => ({
    handle: name.toLowerCase(),
    displayName: name,
    tint,
    lead,
    threadId: ThreadId.make(`thread-glance-${name.toLowerCase()}`),
    threadKind: kind,
    loginKey: null,
  });
  const other = (name: string, tint: MateTintId, lead: boolean) => ({
    handle: name.toLowerCase(),
    displayName: name,
    tint,
    lead,
  });
  const said = (name: string, words: string, hours: number) => ({
    handle: name.toLowerCase(),
    name,
    words,
    at: hoursAgo(hours),
  });
  const read = (
    digest: Omit<CrewDigest, "readyTasks" | "personLands" | "attention"> &
      Partial<Pick<CrewDigest, "attention">>,
  ): SidebarCrewRead => ({
    status: "applied",
    crew: { ...digest, attention: digest.attention ?? [], readyTasks: [], personLands: true },
  });
  const crews = new Map<string, SidebarCrewRead>([
    [
      vira,
      read({
        crewmates: [
          seat("Ada", "violet", true),
          seat("Bo", "sky", false),
          seat("Cy", "coral", false),
        ],
        crews: [
          {
            crew: "main",
            name: "Invoices",
            pulse: { kind: "works", since: hoursAgo(0.2), who: ["bo"] },
            progress: { done: 2, total: 5 },
          },
        ],
        said: said("Ada", "Bo takes the invoice table next.", 0.05),
      }),
    ],
    [
      noor,
      read({
        crewmates: [
          seat("Ada", "violet", true),
          seat("Bo", "sky", false),
          seat("Cy", "coral", false),
          seat("Dee", "rose", false),
        ],
        others: [other("Eve", "olive", true), other("Fay", "amber", false)],
        crews: [
          {
            crew: "main",
            name: "Checkout",
            pulse: { kind: "works", since: hoursAgo(0.7), who: ["cy", "dee"] },
            progress: { done: 3, total: 8 },
          },
          {
            crew: "search",
            name: "Search",
            pulse: { kind: "waits", since: hoursAgo(0.7), who: [], on: "crew", behind: "Checkout" },
          },
        ],
        said: said("Cy", "The address step validates the postcode now.", 0.02),
      }),
    ],
    [
      pim,
      read({
        crewmates: [seat("Gil", "sand", true), seat("Ida", "sky", false)],
        crews: [
          {
            crew: "main",
            name: "Uploads",
            pulse: { kind: "works", since: hoursAgo(0.4), who: ["ida"] },
          },
        ],
        said: said("Gil", "Ida moves the uploads to object storage.", 0.3),
      }),
    ],
    [
      quill,
      read({
        crewmates: [seat("Kai", "coral", true), seat("Lev", "violet", false)],
        crews: [
          {
            crew: "main",
            name: "Reports",
            pulse: { kind: "waits", since: hoursAgo(0.1), who: [], on: "update" },
          },
        ],
        said: said("Lev", "The monthly report renders in 2 s now.", 0.1),
      }),
    ],
    [
      hal,
      read({
        crewmates: [
          seat("Ada", "violet", true),
          seat("Bo", "sky", false),
          seat("Cy", "coral", false, "input"),
        ],
        attention: [{ id: "question:task-0", kind: "question", handle: "cy" }],
        crews: [
          {
            crew: "main",
            name: "Checkout",
            pulse: { kind: "works", since: hoursAgo(0.25), who: ["bo"] },
          },
        ],
        said: said("Cy", "Should the summary show taxes per line?", 0.08),
      }),
    ],
  ]);
  const colleagueOwner: ZeropsMateOwner = {
    name: "Fia Novak",
    called: "Fia",
    initials: "FN",
    avatarUrl: null,
    isViewer: false,
  };
  return {
    candidates: [
      candidate(vira, "Vira", group("loom", "Loom").mate()),
      candidate(noor, "Noor", group("atlas", "Atlas").mate()),
      candidate(pim, "Pim", group("harbour", "Harbour").mate()),
      candidate(quill, "Quill", group("harbour", "Harbour").mate()),
      candidate(hal, "Hal", group("kiln", "Kiln").mate()),
    ],
    activity: new Map<string, ZeropsAgentActivity>([
      [vira, resting(vira, "Move the invoices", "I set the crew on the invoices.", 1)],
      [noor, resting(noor, "Split the checkout", "Two crews are on it.", 2)],
      [pim, resting(pim, "Move the uploads", "The crew is on it.", 1.5)],
      [quill, resting(quill, "Speed up the reports", "The crew is on it.", 3)],
      [hal, resting(hal, "Split the checkout into steps", "The crew is on it.", 1)],
    ]),
    flows: new Map<string, FlowFixture>(),
    owners: colleague
      ? new Map<string, ZeropsMateOwner>(
          [vira, noor, pim, quill, hal].map((id) => [id, colleagueOwner] as const),
        )
      : new Map<string, ZeropsMateOwner>(),
    person: colleague
      ? { mine: false, ownerUserId: "u-colleague", waitsOnViewer: false, unseen: null }
      : { mine: true, ownerUserId: "u-harness", waitsOnViewer: true, unseen: null },
    crews,
    active: vira,
    collapsed: [],
  };
}

const CREW_WAITS_NAMES: ReadonlyArray<readonly [string, MateTintId]> = [
  ["Ada", "violet"],
  ["Bo", "sky"],
  ["Cy", "coral"],
  ["Dee", "rose"],
  ["Eve", "olive"],
  ["Fay", "amber"],
  ["Gil", "sand"],
];

/** Which set of fixtures the menu draws. */
const MENU_STATE = new URLSearchParams(location.search).get("state");

const FIXTURES: {
  readonly candidates: ReadonlyArray<CandidateRow>;
  readonly activity: ReadonlyMap<string, ZeropsAgentActivity>;
  readonly flows: ReadonlyMap<string, FlowFixture>;
  readonly owners: ReadonlyMap<string, ZeropsMateOwner>;
  readonly person?: SeededHq["person"];
  /** The crews its Mates hold, where the set has its own; else `CREWS`. */
  readonly crews?: ReadonlyMap<string, SidebarCrewRead>;
  /** What waits for the reader, as HQ's rows say it. */
  readonly waits?: SeededHq["waits"];
  readonly active: string;
  readonly collapsed: ReadonlyArray<string>;
} = COMING_SET
  ? {
      candidates: comingMenu(COMING_PHASE, COMING_ALONE).candidates,
      activity: new Map<string, ZeropsAgentActivity>(),
      flows: new Map<string, FlowFixture>(),
      owners: new Map<string, ZeropsMateOwner>([
        [
          "acme-fen",
          {
            name: "Petra Malá",
            called: "Petra",
            initials: "PM",
            avatarUrl: PORTRAIT,
            isViewer: true,
          },
        ],
        [
          "acme-ada",
          { name: "Jan Beneš", called: "Jan", initials: "JB", avatarUrl: null, isViewer: false },
        ],
      ]),
      active: "acme-quinn",
      collapsed: [] as ReadonlyArray<string>,
    }
  : new URLSearchParams(location.search).get("set") === "plan"
    ? {
        candidates: PLAN_CANDIDATES,
        activity: PLAN_ACTIVITY,
        flows: PLAN_FLOWS,
        owners: PLAN_OWNERS,
        active: PLAN_ACTIVE,
        collapsed: PLAN_COLLAPSED,
      }
    : MENU_STATE === "stage-coming"
      ? stageComingSet()
      : MENU_STATE === "stands"
        ? standsSet()
        : MENU_STATE === "mate-lines"
          ? mateLinesSet()
          : MENU_STATE === "crew-waits"
            ? crewWaitsSet()
            : MENU_STATE === "crew-glance" || MENU_STATE === "crew-glance-colleague"
              ? crewGlanceSet(MENU_STATE === "crew-glance-colleague")
              : MENU_STATE === "release-mark" || MENU_STATE === "release-mark-stopped"
                ? releaseMarkSet()
                : MENU_STATE === "release-marks"
                  ? releaseMarksSet()
                  : MENU_STATE === "release-first"
                    ? releaseFirstSet()
                    : MENU_STATE === "row-room"
                      ? rowRoomSet()
                      : {
                          candidates: CANDIDATES,
                          activity: ACTIVITY,
                          flows: FLOWS,
                          owners: OWNERS,
                          active: "links-enzo",
                          collapsed: [],
                        };

const activityOfCandidate = (item: CandidateRow) => FIXTURES.activity.get(item.project.id);

/**
 * `?notice=trouble` or `?notice=lapse`: the account's one line at the menu's foot — the
 * inventory's lasting trouble, or a lapse whose renewal failed.
 */
const FOOT_LINES: Record<
  string,
  { readonly sentence: string; readonly actions: ReadonlyArray<string> }
> = {
  trouble: { sentence: "Zerops isn't answering. Trying again…", actions: ["Try now"] },
  lapse: { sentence: "Zerops isn't answering.", actions: ["Try now", "Sign out"] },
};
const FOOT_LINE = FOOT_LINES[new URLSearchParams(location.search).get("notice") ?? ""] ?? null;

/**
 * A crew of four under a Mate — the lead first — as its Mate's overview carries it to HQ, built
 * from the crew's own fixture, named and tinted as the plan's menu draws them: each crewmate's
 * chat in the kind given, and its ready tasks.
 */
function harnessCrew(input: {
  readonly states: Readonly<Record<string, MateThreadKind>>;
  readonly ready: ReadonlyArray<string>;
}): SidebarCrewRead {
  const fixture = crewSnapshotFixture();
  const names: Readonly<Record<string, readonly [string, MateTintId]>> = {
    lead: ["Ada", "violet"],
    backend: ["Bo", "sky"],
    frontend: ["Cy", "coral"],
    erik: ["Dee", "rose"],
  };
  return {
    status: "applied",
    crew: {
      crewmates: fixture.crewmates.map((mate) => {
        const [displayName, tint] = names[mate.handle] ?? [mate.displayName, mate.tint];
        return {
          handle: mate.handle,
          displayName,
          tint,
          lead: mate.kind === "lead",
          threadId: mate.currentThreadId,
          threadKind: input.states[mate.handle] ?? "idle",
          loginKey: null,
        };
      }),
      // Each ready task waits for the viewer's review, as the crew's own list says it.
      attention: fixture.board.tasks
        .filter((task) => input.ready.includes(task.id))
        .map((task) => ({
          id: `ready-to-land:${task.id}`,
          kind: "ready-to-land",
          handle: task.owner,
        })),
      readyTasks: fixture.board.tasks
        .filter((task) => input.ready.includes(task.id))
        .map((task) => ({ id: task.id, owner: task.owner })),
      personLands: true,
    },
  };
}

/**
 * Fen's crew as the plan draws it; Otto's with a crewmate waiting on you;
 * Enzo with crew mode on and no crew yet, whose menu offers *Set up a crew*.
 */
const CREWS = new Map<string, SidebarCrewRead>([
  ["todo-fen", harnessCrew({ states: { backend: "working" }, ready: ["task-13"] })],
  ["shop-otto", harnessCrew({ states: { backend: "input", frontend: "working" }, ready: [] })],
  ["links-enzo", { status: "none", crew: null }],
]);

/** Which Mate the menu opened, and what else it was asked to do, for the audit browser. */
const menuActions: string[] = [];
(window as unknown as { __menuActions?: string[] }).__menuActions = menuActions;

const ORGANIZATION = {
  id: "org-acme",
  name: "Acme",
  membershipId: "m-acme",
  roleCode: "OWNER",
};

/**
 * One sidebar, as the app lays it out: its header, the listing, its foot —
 * one of it, as in the app. `?w=` sets its width (`MENU_WIDTH`).
 */
/**
 * `?reload=1500`: a reload, as the app's menu goes through it (`menuRows`) — HQ's first answer
 * coming for that many ms, then answered; until then the menu's loading rows (`MenuSkeleton`). Each
 * row's top at the first frame and once HQ answered are on `window.__menuReload`, for the audit
 * browser.
 */
const RELOAD_MS = (() => {
  const reload = new URLSearchParams(location.search).get("reload");
  return reload === null ? null : Number(reload);
})();

type ReloadFrame = ReadonlyArray<{ readonly row: string; readonly top: number }>;
const menuReload: {
  first?: ReloadFrame;
  landed?: ReloadFrame;
  frames?: ReadonlyArray<{ readonly ms: number; readonly tops: ReloadFrame }>;
} = {};
(window as unknown as { __menuReload?: typeof menuReload }).__menuReload = menuReload;

const rowTops = (): ReloadFrame =>
  [...document.querySelectorAll<HTMLElement>("[data-zerops-mate-row], [data-zerops-group]")].map(
    (element) => ({
      row:
        element.getAttribute("data-zerops-mate-row") ??
        `group:${element.getAttribute("data-zerops-group") ?? ""}`,
      top: Math.round(element.getBoundingClientRect().top * 10) / 10,
    }),
  );

/** The organization's structure as its HQ answers it: each fixture project where it places it. */
function structureOf(candidates: ReadonlyArray<CandidateRow>): HqStructure {
  const apps = new Map<string, HqStructure["apps"][number]["projects"][number][]>();
  const names = new Map<string, string>();
  const ungrouped: Array<HqStructure["ungrouped"][number]> = [];
  for (const { project } of candidates) {
    const { hq } = project;
    if (hq === undefined) continue;
    if (hq.appId === null) {
      ungrouped.push({ projectId: project.id, name: project.name, mate: hq.mate });
      continue;
    }
    names.set(hq.appId, hq.appName);
    apps.set(hq.appId, [
      ...(apps.get(hq.appId) ?? []),
      { projectId: project.id, name: project.name, kind: hq.kind, mate: hq.mate },
    ]);
  }
  return {
    ungrouped,
    apps: [...apps].map(([id, projects]) => ({ id, name: names.get(id) ?? id, projects })),
  };
}

/**
 * Each Mate's crews as its overview carries them to HQ, live: what every surface reads of them
 * (`useCrewRows`), the menu's rows and its project rows alike.
 */
const HQ_CREWS: Readonly<Record<string, MateLiveView>> = Object.fromEntries(
  [...(FIXTURES.crews ?? CREWS)].map(([projectId, { status, crew }]) => [
    projectId,
    {
      presence: { online: true, since: hoursAgo(24), overview: "live" as const },
      crew:
        crew === null
          ? { status: status === "off" ? ("off" as const) : ("none" as const) }
          : { ...crew, status: "applied" as const },
    },
  ]),
);

const NOTHING_GONE: ReadonlySet<string> = new Set();
const NO_READY_AGENTS: ReadonlyMap<string, boolean> = new Map();

const nothing = () => {};
const refused = () => Promise.reject(new Error("A design page asks nothing of an account."));

/** The account the menu's rows, faces and order are read from (`useProjection`): reads alone. */
const accountOf = (reads: AccountReads): AccountData => ({
  ...reads,
  retry: nothing,
  showHq: nothing,
  moveOffers: refused,
  logs: null,
  readDetail: () => Promise.resolve(false),
  revalidate: nothing,
  retryDetail: nothing,
  readAfresh: () => Promise.resolve("unanswered" as const),
  compare: refused,
});

/** The menu's rows as the app's menu reads them on a reload (`?reload=`): HQ's, enriched. */
function useReloadedRows(candidates: ReadonlyArray<CandidateRow>) {
  const [landed, setLanded] = useState(RELOAD_MS === null);
  useEffect(() => {
    if (RELOAD_MS === null) return;
    const timer = setTimeout(() => setLanded(true), RELOAD_MS);
    return () => clearTimeout(timer);
  }, []);
  const answered = useMemo(() => structureOf(candidates), [candidates]);
  const lent = useMemo(() => {
    if (!landed || COMING_SET) return null;
    // The tree and its row details arrive with the same HQ answer.
    const registry = AtomRegistry.make();
    const store = makeAccountStore(registry);
    seedHqNavigation(store, ORGANIZATION.id, {
      structure: answered,
      ...(FIXTURES.person === undefined ? {} : { person: FIXTURES.person }),
      ...(FIXTURES.waits === undefined ? {} : { waits: FIXTURES.waits }),
      mates: HQ_CREWS,
    });
    const reads = {
      organization: fixtureOrganization(ORGANIZATION.id),
      data: store.data,
      demandDetail: () => () => {},
      renewHeld: () => {},
    };
    registry.set(accountReadsAtom, reads);
    return { registry, account: accountOf({ ...reads, orgId: ORGANIZATION.id }) };
  }, [answered, landed]);
  // The listing as read: each row's container known.
  const listed = useMemo(
    () => candidates.map((candidate) => ({ ...candidate, presence: "known" as const })),
    [candidates],
  );
  const menu = useMemo(
    () => ({
      rows: landed
        ? placedMenuRows({
            organizationId: ORGANIZATION.id,
            // Each Mate's logins as its fixture's overview names them, as HQ's would.
            placements: placementsOf(
              answered,
              new Map(
                listed.flatMap((row) => {
                  const logins = row.project.hq?.mate?.logins;
                  return logins === undefined ? [] : [[row.project.id, logins] as const];
                }),
              ),
              NO_READY_AGENTS,
            ),
            names: placedNames(answered),
            projects: [],
            candidates: listed,
            gone: NOTHING_GONE,
          })
        : [],
      complete: landed,
    }),
    [answered, landed, listed],
  );
  useLayoutEffect(() => {
    if (RELOAD_MS === null) return;
    if (menuReload.first === undefined) {
      menuReload.first = rowTops();
      // Each frame's tops for the first second: what moved, and when.
      const start = performance.now();
      const frames: Array<{ readonly ms: number; readonly tops: ReloadFrame }> = [];
      menuReload.frames = frames;
      const sample = () => {
        frames.push({ ms: Math.round(performance.now() - start), tops: rowTops() });
        if (performance.now() - start < 1000) requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
    }
    if (landed) menuReload.landed = rowTops();
  }, [landed]);
  return { ...menu, registry: lent?.registry ?? null, account: lent?.account ?? null };
}

/**
 * `?set=coming`: Quinn's phase, moved on from a script, and the registry the menu and its rail read
 * the phase's tree from, seeded as a real account's HQ word would derive it; every other set reads
 * the default registry.
 */
function useComingSet(): {
  readonly coming: ComingMenu | null;
  readonly registry: AtomRegistry.AtomRegistry | null;
} {
  const [phase, setPhase] = useState<ComingPhase>(COMING_PHASE);
  useEffect(() => {
    if (!COMING_SET) return;
    (window as unknown as { __comingMenu?: unknown }).__comingMenu = {
      go: (next: ComingPhase) => setPhase(next),
      phases: COMING_PHASES,
    };
  }, []);
  const coming = useMemo(() => (COMING_SET ? comingMenu(phase, COMING_ALONE) : null), [phase]);
  const registry = useMemo(
    () =>
      coming === null
        ? null
        : emptyInventoryRegistry(
            AtomRegistry.make({ initialValues: [[menuTreeAtom, coming.tree]] }),
          ),
    [coming],
  );
  return { coming, registry };
}

/** Outside `?set=coming` the rail reads no Mate coming up and no birth row. */
const NO_COMING = () => undefined;
const NO_BIRTH = () => undefined;

function SidebarFrame({
  width,
  onJump,
  open,
  setOpen,
  coming,
  comingRegistry,
  reloaded,
}: {
  readonly width: number;
  /** The rows as HQ answered them, and the account they are read from. */
  readonly reloaded: ReturnType<typeof useReloadedRows>;
  /** `?set=coming`: Quinn's phase (`useComingSet`). */
  readonly coming: ComingMenu | null;
  readonly comingRegistry: AtomRegistry.AtomRegistry | null;
  readonly onJump: () => void;
  /** The Mate whose conversation is open: a row pressed opens it, as in the app. */
  readonly open: string;
  readonly setOpen: (projectId: string) => void;
}) {
  // Whose Mates it lists, as the app reads it.
  const [scope, setScope] = useMateScope();
  const outerRegistry = useContext(RegistryContext);
  const candidates = coming?.candidates ?? FIXTURES.candidates;
  const shown = useCallback(
    (item: CandidateRow) =>
      shownInScope(
        scope,
        FIXTURES.owners.get(item.project.id)?.isViewer === false ? [] : [item.project.id],
        item.project.id,
        item.project.id === open,
      ),
    [open, scope],
  );
  const overviewOpen = open === "";
  const items = WAIT_ALL ?? HARNESS_WAITS;
  useWaitingNext({ items, activeProjectId: open, enabled: true });
  return (
    <aside
      className="flex h-screen shrink-0 flex-col border-e border-border bg-sidebar surface-grain text-sidebar-foreground"
      data-sidebar="sidebar"
      style={{ width }}
    >
      {/* The app's top row: the capsule, then search and whose Mates; the page of all projects. */}
      <SidebarChromeHeader
        isElectron={false}
        capsule={
          <AccountFixture
            // `?chief=none`: a person without one.
            chief={
              NO_CHIEF
                ? null
                : {
                    ...CHIEF,
                    onOpen: () => {
                      menuActions.push("chief");
                      setOpen("");
                    },
                  }
            }
          />
        }
        find={<SidebarJumpButton onJump={onJump} shortcut={JUMP_KEY} />}
        order={<SidebarOrderButton />}
        scope={<SidebarScopeToggle onScope={setScope} scope={scope} />}
        status={
          HQ_AWAY === null ? undefined : (
            <SidebarHqStatus compact kind={HQ_AWAY} line="Mate's servers are slow to answer." />
          )
        }
      />
      <div className="relative z-1 mt-2 ps-3.25 pe-3 pb-3">
        <SidebarProjectsRow
          at={overviewOpen ? "all" : null}
          onGo={() => setOpen("")}
          waiting={waitsShown(items.length)}
        />
      </div>
      {/* The list scrolls as the app's does (`SidebarContent`): fading into
          the canvas at an edge only while something is scrolled under it.
          Its inset is the app's list's (`Sidebar`): the menu's 0.75rem, a pixel more at the start. */}
      <SidebarContent under>
        <div className="ps-3.25 pe-3 pb-1">
          <RegistryContext value={comingRegistry ?? reloaded.registry ?? outerRegistry}>
            <SidebarZeropsTree
              candidates={RELOAD_MS === null ? candidates : reloaded.rows}
              className="mb-2"
              complete={RELOAD_MS === null || reloaded.complete}
              reading={RELOAD_MS !== null && !reloaded.complete}
              getActivity={coming?.activity ?? activityOfCandidate}
              getConversationsRead={(item) => item.group === "connected"}
              getComing={coming?.coming}
              getBirth={coming?.getBirth}
              stoppedCreations={coming?.stoppedCreations}
              onOpenComing={(projectId) => {
                menuActions.push(`coming ${projectId}`);
                setOpen(projectId);
              }}
              getFlow={(groupId) => FIXTURES.flows.get(groupId)}
              getApplicationFlow={(groupId) =>
                applicationFlowOfFixture(
                  groupId,
                  FIXTURES.flows.get(groupId),
                  RELOAD_MS === null ? candidates : reloaded.rows,
                )
              }
              getPlaceLine={(groupId) =>
                placeLineOfFixture(
                  groupId,
                  FIXTURES.flows.get(groupId),
                  RELOAD_MS === null ? candidates : reloaded.rows,
                )
              }
              getProjectSites={(groupId) =>
                projectSitesOfFixture(
                  groupId,
                  FIXTURES.flows.get(groupId),
                  RELOAD_MS === null ? candidates : reloaded.rows,
                )
              }
              getOwner={(item) => FIXTURES.owners.get(item.project.id)}
              getMateActions={(item, live) => ({
                muted: item.project.id === "notes-iris",
                operation: MENU_STATE === "release-mark-stopped" ? STOPPED_PRESSES : [],
                toggleUnread: () => {},
                ...((MENU_STATE === "stands" ? live?.stoppable : live?.face === "working")
                  ? { stop: () => {} }
                  : {}),
              })}
              onBrowseProjects={() => {}}
              onSelect={(item) => {
                menuActions.push(`open ${item.project.id}`);
                setOpen(item.project.id);
              }}
              activeProjectId={open}
              shown={shown}
              scope={scope}
              timestampFormat="24-hour"
            />
          </RegistryContext>
        </div>
      </SidebarContent>
      {FOOT_LINE === null ? null : (
        <SidebarAccountLine
          sentence={FOOT_LINE.sentence}
          actions={FOOT_LINE.actions.map((label) => ({
            label,
            run: () => menuActions.push(label),
          }))}
        />
      )}
      {/* The app's foot (`SidebarChromeFooter`): New project, the last row whatever the list holds. */}
      <footer className="relative z-1 flex shrink-0 items-center gap-1 ps-3.25 pe-3 pb-2">
        <SidebarNewProjectRow
          end={<SidebarFootToggle />}
          onNewProject={() => menuActions.push("new project")}
        />
      </footer>
    </aside>
  );
}

/** The +'s projects and the Overview row's line, as the fixtures' projects would say them. */
const HARNESS_PROJECTS = [
  { id: "links", name: "Links" },
  { id: "shop", name: "Shop" },
  { id: "notes", name: "Notes" },
  { id: "todo", name: "Todo" },
  { id: "tea-shop", name: "Tea Shop" },
  { id: "design-tokens", name: "Design system tokens and primitives" },
];
const HARNESS_HEADLINE = "Todo needs attention";
/** The viewer's release of Links did not reach production: it asks them to release again. */
const HARNESS_WAITS = harnessWaits({
  mates: [],
  releases: [{ outcome: "release-failed", groupId: "links", name: "Links", tag: "v0.4.2" }],
});

/** The harness's waits, each Mate's as the one decision lists it, then the releases. */
function harnessWaits(input: {
  readonly mates: ReadonlyArray<WaitingMate & { readonly kind: WaitingKind }>;
  readonly crews?: ReadonlyArray<WaitingCrew>;
  readonly tasks?: ReadonlyArray<WaitingTask>;
  /** Board tasks of the viewer's no listed Mate says: asking (HQ's `answer` ask), and held broken. */
  readonly asked?: ReadonlyArray<BoardWait>;
  readonly broken?: ReadonlyArray<BoardWait>;
  readonly releases: ReadonlyArray<WaitingRelease>;
}): ReadonlyArray<WaitingItem> {
  return [
    ...input.mates.map((mate): WaitingItem => ({
      kind: mate.kind,
      key: `m:${mate.projectId}`,
      mate,
    })),
    ...(input.crews ?? []).map((crew): WaitingItem => ({
      kind: "crew",
      key: `c:${crew.projectId}:${crew.crewmate.handle}:${crew.need.kind}`,
      crew,
    })),
    ...(input.tasks ?? []).map((task): WaitingItem => ({
      kind: "task",
      key: `t:${task.projectId}:${task.taskId}`,
      task,
    })),
    ...(input.asked ?? []).map((board): WaitingItem => ({
      kind: "asked",
      key: `a:${board.appId}:${board.taskId}`,
      board,
    })),
    ...(input.broken ?? []).map((board): WaitingItem => ({
      kind: "held",
      key: `b:${board.appId}:${board.taskId}`,
      board,
      need: "broken-need",
    })),
    ...input.releases.map((release): WaitingItem => ({
      kind: "release",
      key: `r:${release.groupId}`,
      release,
    })),
  ];
}

const MATE_WITH_DRAFTS = {
  projectId: "shop-mira",
  name: "Mira",
  tint: "violet",
  shape: "squircle",
  face: "needs",
  kind: "change",
  text: "Keep the basket after sign-in",
  reviewCounts: { drafts: 2, changes: 0 },
  change: {
    groupId: "shop",
    appName: "Shop",
    repository: "app",
    number: 46,
    title: "Keep the basket after sign-in",
    queue: [{ number: 46 }, { number: 47 }],
  },
} satisfies WaitingMate;

/**
 * `?wait=all`: one of each thing that waits on the viewer, as the board drew them — a Mate of
 * theirs stopped on an error, a plan, a question, a change, a crewmate's finished work and its
 * question, an automated Mate's task, a task the viewer put whose Mate is in none of their lists
 * asking them, a held task of theirs whose need broke, a release of theirs that failed. None has a conversation
 * here, so a question offers its conversation and a plan waits for its read.
 * `&state=wait-drafts` puts the Mate with two Drafts first, where the summary names it.
 */
/** `?waits=N` counts N on Overview's grid, menu and rail, whatever the fixtures wait on: its one, two and three digits. */
const WAITS_SHOWN = new URLSearchParams(location.search).get("waits");
const waitsShown = (count: number) => (WAITS_SHOWN === null ? count : Number(WAITS_SHOWN));

const WAIT_ALL: ReadonlyArray<WaitingItem> | null =
  new URLSearchParams(location.search).get("wait") === "all"
    ? harnessWaits({
        mates: [
          ...(MENU_STATE === "wait-drafts" ? [MATE_WITH_DRAFTS] : []),
          {
            projectId: "fen",
            name: "Fen",
            tint: "coral",
            shape: "gem",
            face: "idle",
            kind: "failed",
            text: mateStoppedLine(
              { errorLine: "The stage build failed: EXPO_TOKEN is missing." },
              "Fen",
            ),
            error: "The stage build failed: EXPO_TOKEN is missing.",
            environmentId: "env-fen",
            threadId: "t-fen",
          },
          {
            projectId: "wren",
            name: "Wren",
            tint: "violet",
            shape: "squircle",
            face: "needs",
            kind: "plan",
            text: "Plan: move search into its own service, in 4 steps. Go ahead?",
          },
          {
            projectId: "rhea",
            name: "Rhea",
            tint: "rose",
            shape: "seal",
            face: "needs",
            kind: "question",
            text: "Stripe or Adyen? Adyen needs a merchant account first.",
          },
          {
            projectId: "mosaic",
            name: "Mosaic",
            tint: "olive",
            shape: "hexagon",
            face: "needs",
            kind: "change",
            text: "Nightly invoice export to S3",
            change: {
              groupId: "links",
              appName: "Links",
              repository: "app",
              number: 31,
              title: "Nightly invoice export to S3",
            },
          },
        ],
        crews: [
          {
            projectId: "fen",
            mateName: "Fen",
            environmentId: "env-fen",
            crewmate: {
              handle: "sol",
              name: "Sol",
              tint: "sky",
              shape: "squircle",
              threadId: null,
            },
            need: { kind: "ready", taskId: "t-upload" },
          },
          {
            projectId: "fen",
            mateName: "Fen",
            environmentId: "env-fen",
            crewmate: {
              handle: "fable",
              name: "Fable",
              tint: "violet",
              shape: "seal",
              threadId: null,
            },
            need: { kind: "row", rowId: "a-bucket", row: "question" },
          },
        ],
        tasks: [
          {
            projectId: "mosaic",
            name: "Mosaic",
            tint: "olive",
            shape: "hexagon",
            appId: "tea",
            taskId: "k-12",
            title: "Fix the invoice total on refunds",
            url: null,
          },
        ],
        asked: [
          {
            appId: "tea",
            appName: "Tea Shop",
            taskId: "k-20",
            title: "Add a gift note to the checkout",
            at: "2026-11-27T09:00:00Z",
          },
        ],
        broken: [
          {
            appId: "links",
            appName: "Links",
            taskId: "k-21",
            title: "Show the export's progress",
            at: "2026-11-27T10:00:00Z",
          },
        ],
        releases: [{ outcome: "release-failed", groupId: "tea", name: "Tea Shop", tag: "v1.3.0" }],
      })
    : null;

const JUMP_KEY = isMacPlatform(navigator.platform) ? "⌘K" : "Ctrl+K";

/**
 * Who may write to whom, as the conversation's rule (D6) would read it here:
 * Vera's agent is Petra's own login, so only Petra writes to Vera, and `@`
 * never offers her; Theo's is the project's token, so anyone may.
 */
const READ_ONLY_MATES: ReadonlySet<string> = new Set(["todo-vera"]);

/** The box's actions as in Nova's open conversation, with every panel drawn. */
const HARNESS_ACTIONS = offeredJumpActions({
  name: "Nova",
  files: true,
  tools: true,
  persona: true,
  design: false,
});

const NO_MATE_OPENED: ReadonlyArray<string> = [];

/** What the harness's jump box did, for the audit browser to read. */
const jumpActions: string[] = [];
(window as unknown as { __jumpActions?: string[] }).__jumpActions = jumpActions;

/** Open changes of the menu's first project: a Mate's, a Draft its Board task names, one of nobody. */
const harnessChanges = (index: SidebarMenuIndex) => {
  const [project] = index.projects;
  const mateProjectId = index.mates[0]?.projectId ?? null;
  return project === undefined
    ? []
    : jumpChangesOf(index, {
        [project.groupId]: [
          { number: 12, title: "Contact form on the home page", mateProjectId },
          {
            number: 14,
            title: "Weather dashboard",
            ownTitle: "Add forecast widget",
            mateProjectId,
          },
          { number: 15, title: "Set up the app's environments", mateProjectId: null },
        ],
      });
};

/** The jump box over the harness's menu: its index and a send that is recorded. */
function HarnessJumpBox({
  index,
  onClose,
}: {
  readonly index: SidebarMenuIndex;
  readonly onClose: () => void;
}) {
  const state = useJumpBoxState();
  const model = useJumpBoxModel(
    state,
    { ...index, changes: harnessChanges(index) },
    {
      readOnly: READ_ONLY_MATES,
      actions: HARNESS_ACTIONS,
      here: index.mates.find((mate) => mate.name === "Nova")?.projectId,
      opened: NO_MATE_OPENED,
    },
  );
  const { target } = model;
  const plan =
    target?.conversation === undefined
      ? undefined
      : jumpWritePlan({
          name: target.name,
          owner: target.owner,
          conversation: target.conversation,
          pausedUntilLabel:
            target.pausedUntil === undefined
              ? undefined
              : spokenUpcomingTimestamp(target.pausedUntil, "24-hour"),
          started: true,
          readOnly: READ_ONLY_MATES.has(target.projectId),
          decision: DECISIONS.get(target.projectId),
        });
  const enter: Record<string, string | undefined> = {
    send: "Send",
    answer: "Answer",
    "open-and-send": "Send",
    open: "Open",
    wait: "Send",
    none: undefined,
  };
  const pages = {
    openMate: (mate: { readonly name: string }) => {
      jumpActions.push(`open ${mate.name}`);
    },
    openProject: (groupId: string) => {
      jumpActions.push(`page ${groupId}`);
    },
    openOrganization: (membershipId: string) => {
      jumpActions.push(`organization ${membershipId}`);
    },
    openStop: (stop: { readonly projectId: string }) => {
      jumpActions.push(`page ${stop.projectId}`);
    },
    openChange: (change: { readonly key: string }) => {
      jumpActions.push(`page ${change.key}`);
    },
    openPage: (page: { readonly key: string }) => {
      jumpActions.push(`page ${page.key}`);
    },
    newProject: () => {
      jumpActions.push("new project");
    },
    act: (id: string) => {
      jumpActions.push(`act ${id}`);
    },
  };
  return (
    <JumpBoxView
      model={model}
      onChoose={(item) => {
        jumpActions.push(`choose ${item.value}`);
        chooseJumpItem(item, { model, close: onClose, pages });
      }}
      onSend={(text) => {
        if (target === undefined || plan === undefined || plan.action === "none") return;
        if (text.trim().length === 0) return;
        jumpActions.push(`${plan.action} ${target.name}: ${text.trim()}`);
        onClose();
      }}
      write={
        plan === undefined
          ? undefined
          : {
              hint: plan.hint,
              enter: enter[plan.action],
              opens: plan.action === "open",
              error: undefined,
              sending: false,
              line: null,
            }
      }
    />
  );
}

/**
 * `?menu=closed`: the menu closed to its rail on a desktop (`RailFrame`), the harness's open menu
 * docking from it as the app's does (`SidebarStage`).
 */
/** `?chief=none`: no Chief listed, the Mates straight under the headline. */
const NO_CHIEF = new URLSearchParams(location.search).get("chief") === "none";

const MENU_CLOSED = new URLSearchParams(location.search).get("menu") === "closed";
/** `?menu=sheet`: on a phone the conversation, its bar's opener and the menu in its sheet, as the app has them. */
const MENU_SHEET = new URLSearchParams(location.search).get("menu") === "sheet";

/** `?hq=syncing` or `?hq=slow`: what the menu's bar says while HQ is not answering it. */
const HQ_AWAY =
  (["syncing", "slow"] as const).find(
    (kind) => kind === new URLSearchParams(location.search).get("hq"),
  ) ?? null;

/** `?w=` px, else the width the app opens the menu at in this window. */
const MENU_WIDTH = Number(
  new URLSearchParams(location.search).get("w") ??
    resolveInitialThreadSidebarWidth(null, window.innerWidth),
);

/** The menu's own toggle: it closes the docked menu, as the app's. */
function SidebarFootToggle() {
  const { open, toggleSidebar } = useSidebar();
  return (
    <Button
      aria-label={open ? "Collapse sidebar" : "Open the menu"}
      onClick={toggleSidebar}
      size="icon-sm"
      variant="sidebar"
    >
      {open ? (
        <PanelLeftCloseIcon aria-hidden="true" className="size-4" />
      ) : (
        <PanelLeftOpenIcon aria-hidden="true" className="size-4" />
      )}
    </Button>
  );
}

/** The rail the app closes the menu to on a desktop (`SidebarRail`). */
function RailFrame({
  open,
  setOpen,
  onJump,
  coming,
}: {
  /** `?set=coming`: Quinn's phase (`useComingSet`); the rail sits under the menu's registry. */
  readonly coming: ComingMenu | null;
  readonly open: string;
  readonly setOpen: (projectId: string) => void;
  readonly onJump: () => void;
}) {
  const [scope] = useMateScope();
  const shown = useCallback(
    (item: CandidateRow) =>
      shownInScope(
        scope,
        FIXTURES.owners.get(item.project.id)?.isViewer === false ? [] : [item.project.id],
        item.project.id,
        item.project.id === open,
      ),
    [open, scope],
  );
  const items = WAIT_ALL ?? HARNESS_WAITS;
  useWaitingNext({ items, activeProjectId: open, enabled: true });
  const projectName = useCallback(
    (groupId: string) => {
      const projects: ReadonlyArray<{ readonly id: string; readonly name?: string | undefined }> =
        coming?.tree.groups ?? HARNESS_PROJECTS;
      return projects.find((project) => project.id === groupId)?.name;
    },
    [coming],
  );
  const rail = useRailTiles({
    candidates: coming?.candidates ?? FIXTURES.candidates,
    activityOf: coming?.activity ?? activityOfCandidate,
    comingOf: coming?.coming ?? NO_COMING,
    birthOf: coming?.getBirth ?? NO_BIRTH,
    shown,
    ownerOf: (item) => FIXTURES.owners.get(item.project.id),
    projectName,
    waiting: items,
    activeProjectId: open === "" ? null : open,
  });
  const menu = useSidebar();
  return (
    <SidebarRail
      activeProjectId={open === "" ? null : open}
      capsule={
        <AccountFixture
          chief={{
            ...CHIEF,
            onOpen: () => {
              menuActions.push("chief");
              setOpen("");
            },
          }}
          upright
        />
      }
      create={<RailNewProject onNewProject={() => menuActions.push("new project")} />}
      find={<SidebarJumpButton onJump={onJump} shortcut={JUMP_KEY} />}
      projectsAt={open === "" ? "all" : null}
      scope={<SidebarScopeButton onScope={() => menuActions.push("scope")} scope={scope} />}
      headline={HARNESS_HEADLINE}
      onFold={rail.fold}
      onOpenMenu={() => {
        menu.setOpen(true);
      }}
      onOpenComing={(projectId) => {
        menuActions.push(`coming ${projectId}`);
        setOpen(projectId);
      }}
      onSelect={setOpen}
      openShortcut="⌘B"
      tiles={rail.tiles}
      waitingCount={waitsShown(items.length)}
    />
  );
}
/**
 * The open Mate's conversation, as far as its top bar: the app's own header
 * row (`WorkspacePageHeader`) holding the conversation's app bar (`AppBarView`),
 * its actions and the panel toggles, in `ChatHeader`'s and `ChatView`'s
 * classes — beside the menu's logo row, so the two top rows read as one line.
 */
function ConversationPane({ open }: { readonly open: string }) {
  const candidate = FIXTURES.candidates.find((item) => item.project.id === open);
  const activity = FIXTURES.activity.get(open);
  const tint = candidate === undefined ? "slate" : mateTintOf(candidate.project);
  const name = candidate?.project.name ?? open;
  const groupId =
    candidate === undefined ? undefined : readZeropsMembership(candidate.project).groupId;
  const releaseCount =
    groupId === undefined ? undefined : FIXTURES.flows.get(groupId)?.releaseWaits?.count;
  return (
    <main className="flex min-w-0 flex-1 flex-col">
      <WorkspacePageHeader
        className={cn(
          "relative bg-toolbar text-toolbar-foreground",
          MENU_SHEET && "pr-(--workspace-bar-end) pl-(--workspace-bar-start)",
        )}
        data-chat-header
      >
        {MENU_SHEET ? null : (
          <div
            className="absolute top-[var(--workspace-controls-top)] right-[var(--workspace-controls-right)] z-50 mr-px flex h-[var(--workspace-topbar-height)] items-center gap-1"
            data-workspace-titlebar-controls
          >
            <PanelLayoutControls
              liveAgentCount={0}
              onToggleRightPanel={() => {}}
              onToggleTerminal={() => {}}
              rightPanelAvailable
              rightPanelOpen={false}
              rightPanelShortcutLabel={null}
              terminalAvailable
              terminalOpen={false}
              terminalShortcutLabel={null}
            />
          </div>
        )}
        <div className="@container/header-actions flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
          <AppBarView
            {...harnessAppBar({
              mate: {
                name,
                tint,
                shape: mateShapeOf(candidate?.project, tint),
                state: activity?.face ?? "idle",
              },
              ...(MENU_STATE === "release-marks" && releaseCount !== undefined
                ? { bar: readyBar(releaseCount) }
                : {}),
            })}
          />
          {MENU_SHEET ? null : (
            <>
              <span className="flex size-4 shrink-0 items-center justify-center" />
              <div
                className="flex shrink-0 items-center justify-end gap-1 pr-9.25 sm:pr-14.25"
                data-chat-header-actions
              >
                {groupId === undefined ? (
                  <ZeropsProjectLink projectUrl={`https://app.zerops.io/project/${open}`} />
                ) : null}
              </div>
            </>
          )}
        </div>
      </WorkspacePageHeader>
      <div className="flex justify-center p-10">
        <p className="max-w-md text-body text-muted-foreground">The conversation opens here.</p>
      </div>
    </main>
  );
}

function Harness() {
  const phone = window.matchMedia("(max-width: 767px)").matches;
  // The Mate whose conversation is open: a row pressed opens it, as in the
  // app, and the selected band slides to it.
  const [open, setOpen] = useState(FIXTURES.active);
  const [jumping, setJumping] = useState(false);
  const index = useSidebarJump((store) => store.index);
  const { coming, registry: comingRegistry } = useComingSet();
  const reloaded = useReloadedRows(coming?.candidates ?? FIXTURES.candidates);
  const outerRegistry = useContext(RegistryContext);
  // ⌘K, "/" and the menu's own row open the box, as in the app.
  useEffect(() => {
    const stop = onOpenCommandPalette(() => {
      setJumping(true);
    });
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setJumping((open) => !open);
        return;
      }
      if (slashKeyOpensJumpBox(event)) {
        event.preventDefault();
        setJumping(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      stop();
      window.removeEventListener("keydown", onKey);
    };
  }, []);
  return (
    <AccountDataContext value={reloaded.account}>
      <div className="flex min-h-screen bg-background">
        <CommandDialog onOpenChange={setJumping} open={jumping}>
          {index === null ? null : (
            <CommandDialogPopup
              aria-label="Jump to"
              data-command-palette="true"
              id={COMMAND_PALETTE_ID}
              onBackdropPointerDown={() => {
                setJumping(false);
              }}
            >
              <HarnessJumpBox
                index={index}
                onClose={() => {
                  setJumping(false);
                }}
              />
            </CommandDialogPopup>
          )}
        </CommandDialog>
        {MENU_SHEET && phone ? (
          <Sidebar side="left">
            <SidebarFrame
              coming={coming}
              comingRegistry={comingRegistry}
              reloaded={reloaded}
              onJump={() => {
                setJumping(true);
              }}
              open={open}
              setOpen={setOpen}
              width={Math.min(window.innerWidth - 48, 416)}
            />
          </Sidebar>
        ) : MENU_CLOSED && !phone ? (
          <Sidebar collapsible="icon" layered side="left">
            <SidebarStage
              rail={
                // The rail reads the coming Mates the menu's tree lends, in the menu's registry.
                <RegistryContext value={comingRegistry ?? reloaded.registry ?? outerRegistry}>
                  <RailFrame
                    coming={coming}
                    onJump={() => {
                      setJumping(true);
                    }}
                    open={open}
                    setOpen={setOpen}
                  />
                </RegistryContext>
              }
            >
              <SidebarFrame
                coming={coming}
                comingRegistry={comingRegistry}
                reloaded={reloaded}
                onJump={() => {
                  setJumping(true);
                }}
                open={open}
                setOpen={setOpen}
                width={MENU_WIDTH}
              />
            </SidebarStage>
          </Sidebar>
        ) : (
          <SidebarFrame
            coming={coming}
            comingRegistry={comingRegistry}
            reloaded={reloaded}
            onJump={() => {
              setJumping(true);
            }}
            open={open}
            setOpen={setOpen}
            width={phone ? window.innerWidth : MENU_WIDTH}
          />
        )}
        {phone && !MENU_SHEET ? null : <ConversationPane open={open} />}
        {phone && MENU_SHEET ? (
          <div
            className="fixed top-0 left-(--workspace-controls-left) flex h-(--workspace-topbar-height) items-center"
            data-sidebar-open-control=""
          >
            <SidebarTrigger aria-label="Open main sidebar" />
          </div>
        ) : null}
      </div>
    </AccountDataContext>
  );
}

// An account is open, as in the app: the order and the mutes are kept under
// its key. A draft stands in Iris's composer, as the composer would keep it,
// and one in Rhea's new conversation, nothing sent yet.
openAccountLifetime("design-harness");
const params = new URLSearchParams(location.search);
// The fixture set's folded projects, as a person left them — or `?fold=all`,
// every heading folded into a short list of names, as the owner's menu
// stands; `?fold=a,b` folds those groups.
const fold = params.get("fold");
const foldedProjects =
  fold === null
    ? FIXTURES.collapsed
    : fold === "all"
      ? FIXTURES.candidates.flatMap((item) => readZeropsMembership(item.project).groupId ?? [])
      : fold.split(",");
const { fold: foldProject } = useMenuFolds.getState();
for (const groupId of foldedProjects) foldProject(groupId, false);
const order = params.get("order");
if (order === "custom" || order === "name" || order === "newest" || order === "activity") {
  setLocalStorageItem(PROJECT_ORDER_STORAGE_KEY, order, ProjectOrderSchema);
}
useComposerDraftStore
  .getState()
  .setPrompt(
    scopeThreadRef(EnvironmentId.make("env-notes-iris"), ThreadId.make("thread-notes-iris")),
    "also count the title",
  );
{
  const rhea = DraftId.make("draft-notes-rhea");
  useComposerDraftStore
    .getState()
    .setProjectDraftThreadId(
      scopeProjectRef(EnvironmentId.make("env-notes-rhea"), ProjectId.make("project-notes-rhea")),
      rhea,
      { threadId: ThreadId.make("thread-notes-rhea") },
    );
  useComposerDraftStore.getState().setPrompt(rhea, "set up a staging for the notes app");
}

// The menu asks the account's projects which environments an application has: none here, the
// fixtures' own structure says them.
const inventoryRegistry = emptyInventoryRegistry();

// The logo row's mark is a link home, so the harness stands in a router of
// its own — one page, in memory — and in the sidebar's provider, as the app's
// menu does.
const router = createRouter({
  routeTree: createRootRoute({
    component: () => (
      // The viewer is the whole menu's, as in the app: the waiting stack in the header reads
      // whose Mates wait on them too.
      <ZeropsSessionContext.Provider value={COMING_VIEWER}>
        <SidebarProvider
          className="block"
          defaultOpen={!MENU_CLOSED}
          style={
            {
              "--sidebar-width": `${MENU_WIDTH}px`,
              "--sidebar-width-icon": "76px",
            } as CSSProperties
          }
        >
          <RegistryContext value={inventoryRegistry}>
            <Harness />
          </RegistryContext>
        </SidebarProvider>
      </ZeropsSessionContext.Provider>
    ),
  }),
  history: createMemoryHistory({ initialEntries: ["/"] }),
}) as unknown as AppRouter;

const host = document.getElementById("design");
if (host) {
  createRoot(host).render(
    <StrictMode>
      <RouterProvider router={router} />
    </StrictMode>,
  );
}
