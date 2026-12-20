import { hqFiled } from "@t3tools/client-runtime/zerops/__fixtures__/hqTaskFiled";
import type { HqAppTask } from "@t3tools/shared/hqIntake";
import type { HqWorkAsk } from "@t3tools/shared/hqWork";
import type { WaitingItem } from "~/zerops/waiting.logic";
import { SidebarCreateButton, SidebarOverviewLink } from "~/components/sidebar/SidebarChrome";
import { SidebarJumpButton } from "~/components/zerops/SidebarJumpButton";
import { SidebarScopeButton } from "~/components/zerops/SidebarScopeButton";
import { SidebarWaitingCount } from "~/components/zerops/SidebarWaiting";

import { appTasksRead } from "./project-board.fixtures";
import { projectApp, projectEvidence } from "./project-page.fixtures";

const ignore = () => {};
const VERBS = {
  onOpenMate: ignore,
  onOpenAskedTask: ignore,
  onOpenBoard: ignore,
  onOpenCrew: ignore,
};

const lark = { projectId: "lark", name: "Lark", tint: "violet", shape: "gem" } as const;
const moss = { projectId: "moss", name: "Moss", tint: "rose", shape: "seal" } as const;
const wren = { projectId: "wren", name: "Wren", tint: "sky", shape: "squircle" } as const;

const GIFT: WaitingItem = {
  kind: "change",
  key: "m:lark",
  stand: { state: "checked", number: 12 },
  mate: {
    ...lark,
    face: "needs",
    kind: "change",
    text: "Offer gift wrapping at checkout",
    change: {
      groupId: "plant-shop",
      appName: "Plant shop",
      repository: "shop",
      number: 12,
      title: "Offer gift wrapping at checkout",
      need: "merge",
    },
  },
};

const NEWSLETTER: WaitingItem = {
  kind: "change",
  key: "m:moss",
  stand: { state: "making", number: 14 },
  mate: {
    ...moss,
    face: "needs",
    kind: "change",
    text: "Move the newsletter sign-up to the footer",
    change: {
      groupId: "plant-shop",
      appName: "Plant shop",
      repository: "shop",
      number: 14,
      title: "Move the newsletter sign-up to the footer",
      need: "accept",
    },
  },
};

/** One of Lark's Drafts that waits, named as its work is: its Board task's title. */
const larkChange = (
  number: number,
  title: string,
  need: HqWorkAsk["kind"],
  state: "making" | "checked",
): WaitingItem => ({
  kind: "change",
  key: `m:lark:${String(number)}`,
  stand: { state, number },
  mate: {
    ...lark,
    face: "needs",
    kind: "change",
    text: title,
    change: {
      groupId: "plant-shop",
      appName: "Plant shop",
      repository: "shop",
      number,
      title,
      need,
    },
  },
});

/** Lark's three Drafts that wait, newest first, as the indicator and the pill list them. */
const LARK_NEWEST_FIRST: ReadonlyArray<WaitingItem> = [
  larkChange(17, "Remember the last address at checkout", "accept", "making"),
  larkChange(15, "Show the pot size in the cart", "merge", "checked"),
  larkChange(12, "Offer gift wrapping at checkout", "accept", "making"),
];

const RELEASE_FAILED: WaitingItem = {
  kind: "release",
  key: "r:plant-shop",
  release: { groupId: "plant-shop", name: "Plant shop", tag: "v0.4.2" },
};

const ROLLBACK_ASKED: WaitingItem = {
  kind: "rollback",
  key: "rb:plant-shop",
  rollback: { groupId: "plant-shop", name: "Plant shop", tag: "v0.4.1", by: "Ada" },
};

/** Lark replied to a task the viewer took, without a change: HQ asks them to mark it done. */
const REPLIED: WaitingItem = {
  kind: "replied",
  key: "t:lark:cats",
  stand: { state: "making" },
  mate: {
    ...lark,
    face: "needs",
    kind: "replied",
    text: "Which plants are safe for cats?",
    appName: "Plant shop",
  },
};

const EVERY: ReadonlyArray<WaitingItem> = [
  GIFT,
  NEWSLETTER,
  REPLIED,
  // Checked, and held where GitHub's connection to the project is gone: its press reconnects it.
  larkChange(16, "Sell seeds by the gram", "reconnect", "checked"),
  {
    kind: "question",
    key: "q:wren",
    mate: {
      ...wren,
      face: "needs",
      kind: "question",
      text: "Should an item without a due date go first or last?",
    },
  },
  {
    kind: "crew",
    key: "c:lark:pax",
    crew: {
      projectId: "lark",
      mateName: "Lark",
      crewmate: { handle: "pax", name: "Pax", tint: "amber", shape: "clover", threadId: null },
      need: { kind: "row", rowId: "pax-q", row: "question" },
    },
  },
  {
    kind: "sign-in",
    key: "s:wren",
    mate: {
      ...wren,
      face: "needs",
      kind: "sign-in",
      signInNeed: "first-sign-in",
      text: "Wren needs a sign-in to start.",
    },
  },
  {
    kind: "held",
    key: "b:plant-shop:wrap",
    need: "broken-need",
    stand: { state: "notStarted" },
    board: {
      appId: "plant-shop",
      appName: "Plant shop",
      taskId: "wrap",
      title: "Remember the last address at checkout",
      at: "2026-12-06T09:00:00Z",
    },
  },
  RELEASE_FAILED,
  ROLLBACK_ASKED,
];

const fern = { projectId: "fern", name: "Fern", tint: "olive", shape: "hexagon" } as const;

/** A Mate's change that waits on the viewer, as Needs you carries it. */
const mateChange = (
  mate: typeof lark | typeof moss | typeof wren | typeof fern,
  change: {
    readonly app: readonly [groupId: string, appName: string, repository: string];
    readonly number: number;
    readonly title: string;
    readonly need: HqWorkAsk["kind"];
  },
  state: "making" | "checked",
): WaitingItem => {
  const [groupId, appName, repository] = change.app;
  return {
    kind: "change",
    key: `m:${mate.projectId}:${String(change.number)}`,
    stand: { state, number: change.number },
    mate: {
      ...mate,
      face: "needs",
      kind: "change",
      text: change.title,
      change: {
        groupId,
        appName,
        repository,
        number: change.number,
        title: change.title,
        need: change.need,
      },
    },
  };
};

const SHOP = ["plant-shop", "Plant shop", "shop"] as const;
const STAND = ["herb-stand", "Herb stand", "stand"] as const;

/** A Mate whose coding agent needs the viewer to sign it in again, or for the first time. */
const signIn = (
  name: string,
  tint: "violet" | "rose" | "sky" | "olive" | "amber" | "slate",
  appName: string,
  need: "sign-in-again" | "first-sign-in" = "sign-in-again",
): WaitingItem => {
  const projectId = name.toLowerCase();
  return {
    kind: "sign-in",
    key: `s:${projectId}`,
    mate: {
      projectId,
      name,
      tint,
      shape: "squircle",
      face: "needs",
      kind: "sign-in",
      signInNeed: need,
      appName,
      text:
        need === "sign-in-again"
          ? `${name}'s coding agent needs you to sign in again.`
          : `${name} needs a sign-in to start.`,
    },
  };
};

/**
 * A long day's list: ten changes of three Mates to fix or accept, four changes of the Herb stand
 * GitHub's lost connection holds, a Mate being set up for its first sign-in, and twelve Mates
 * idle for weeks whose coding agent needs signing in again, scattered among them as they come.
 */
const LONG_DAY: ReadonlyArray<WaitingItem> = [
  mateChange(
    lark,
    { app: SHOP, number: 31, title: "Fix the cart total after a coupon", need: "fix" },
    "making",
  ),
  signIn("Ada", "amber", "Plant shop"),
  mateChange(
    lark,
    { app: SHOP, number: 32, title: "Show stock under each pot", need: "accept" },
    "making",
  ),
  mateChange(
    lark,
    { app: SHOP, number: 33, title: "Resize product photos on upload", need: "fix" },
    "making",
  ),
  mateChange(
    fern,
    { app: STAND, number: 7, title: "Weekly herb box subscription", need: "reconnect" },
    "checked",
  ),
  signIn("Bram", "sky", "Herb stand"),
  signIn("Cleo", "rose", "Tea room"),
  mateChange(
    lark,
    { app: SHOP, number: 34, title: "Send a receipt by e-mail", need: "fix" },
    "making",
  ),
  mateChange(
    moss,
    { app: SHOP, number: 35, title: "Sort plants by light needs", need: "accept" },
    "making",
  ),
  mateChange(
    fern,
    { app: STAND, number: 8, title: "Print a pick list for the market", need: "reconnect" },
    "checked",
  ),
  signIn("Dax", "slate", "Plant shop"),
  mateChange(
    moss,
    { app: SHOP, number: 36, title: "Keep the basket after sign-in", need: "fix" },
    "making",
  ),
  signIn("Eli", "olive", "Tea room"),
  signIn("Nova", "violet", "Tea room", "first-sign-in"),
  mateChange(
    moss,
    { app: SHOP, number: 37, title: "Translate the checkout to German", need: "fix" },
    "making",
  ),
  mateChange(fern, { app: STAND, number: 9, title: "Pay at pickup", need: "reconnect" }, "checked"),
  signIn("Fay", "amber", "Herb stand"),
  signIn("Gus", "sky", "Plant shop"),
  mateChange(
    wren,
    { app: SHOP, number: 38, title: "Add care tips to each plant", need: "accept" },
    "making",
  ),
  signIn("Hal", "rose", "Herb stand"),
  mateChange(
    wren,
    { app: SHOP, number: 39, title: "Warn before a pot sells out", need: "fix" },
    "making",
  ),
  signIn("Ina", "slate", "Tea room"),
  mateChange(
    fern,
    { app: STAND, number: 10, title: "Market opening hours on the home page", need: "reconnect" },
    "checked",
  ),
  signIn("Jo", "olive", "Plant shop"),
  mateChange(
    wren,
    { app: SHOP, number: 40, title: "Gift notes on the packing slip", need: "accept" },
    "making",
  ),
  signIn("Kai", "violet", "Herb stand"),
  signIn("Lia", "amber", "Tea room"),
];

/** Ten changes, one press for the four held changes, a first sign-in, twelve sign-ins again. */
const LONG_DAY_PRESSES = 24;

/**
 * The menu's head as the app draws it: Overview, the red count open on its list, the squares. Its
 * count is the presses the list owes: one per item unless a state says otherwise.
 */
const head = (
  items: ReadonlyArray<WaitingItem>,
  { count = items.length, foldsOpen = false }: { count?: number; foldsOpen?: boolean } = {},
) => ({
  kind: "route" as const,
  route: { path: "/", entry: "/" } as const,
  props: {
    isElectron: false,
    brand: (
      <>
        <SidebarOverviewLink current={false} />
        <SidebarWaitingCount
          count={count}
          defaultFoldsOpen={foldsOpen}
          defaultOpen
          items={items}
          seat="head"
          verbs={VERBS}
        />
      </>
    ),
    actions: (
      <>
        <SidebarScopeButton onScope={ignore} scope="everyone" />
        <SidebarJumpButton onJump={ignore} shortcut="⌘K" />
        <SidebarCreateButton onNewProject={ignore} />
      </>
    ),
  },
});

/** A Board task as HQ answers it, put on the Plant shop's Board an hour ago. */
const boardTask = (
  id: string,
  title: string,
  state: HqAppTask["state"],
  more: Partial<HqAppTask> = {},
): HqAppTask => ({
  id,
  title,
  state,
  label: `shop#${id}`,
  url: null,
  mate: null,
  requestedBy: "dana",
  createdAt: "2026-12-06T08:00:00Z",
  startedAt: null,
  endedAt: state === "failed" ? "2026-12-06T08:40:00Z" : null,
  spentUsd: null,
  workedMs: null,
  detail: null,
  change: null,
  pullRequest: null,
  link: null,
  ...hqFiled(id, title, state),
  ...more,
});

/** The held task's Board, its need on the address book failed: what its row says broke. */
const HELD_BOARD = [
  boardTask("addresses", "Save addresses to the account", "failed"),
  boardTask("wrap", "Remember the last address at checkout", "held", {
    needs: [{ taskId: "addresses", state: "broken", title: "Save addresses to the account" }],
  }),
];
const HELD = EVERY.find((item) => item.kind === "held")!;

/** The list over the Plant shop's Board as HQ answers it, so a held row reads its Board. */
const overBoard = (items: ReadonlyArray<WaitingItem>) => ({
  ...head(items),
  kind: "evidence" as const,
  evidence: projectEvidence({
    apps: [projectApp("plant-shop", "Plant shop")],
    commits: [appTasksRead(HELD_BOARD, "plant-shop")],
  }),
});

/** What failed beside what waits: a change whose check failed and a Mate that stopped, red. */
const FAILED_AND_WAITS: ReadonlyArray<WaitingItem> = [
  {
    ...larkChange(7, "Show stock left on each plant", "accept", "checked"),
    stand: { state: "checked", number: 7, failed: true },
  } as WaitingItem,
  GIFT,
  {
    kind: "question",
    key: "q:wren",
    mate: {
      ...wren,
      face: "needs",
      kind: "question",
      text: "Should an item without a due date go first or last?",
    },
  },
  {
    kind: "failed",
    key: "f:moss",
    mate: { ...moss, face: "needs", kind: "failed", text: "Moss stopped" },
  } as WaitingItem,
];

export const needsYouFixtures = {
  "failed-and-waits": head(FAILED_AND_WAITS),
  "p73-across-mates": head([GIFT, NEWSLETTER]),
  // Merged and ready to release, Lark's work is an offer: only Moss's plan waits.
  "p62-release-ready": head([NEWSLETTER]),
  "p98-release-failed": head([RELEASE_FAILED]),
  "rollback-asked": head([ROLLBACK_ASKED]),
  "every-kind": head(EVERY),
  "held-broken": overBoard([HELD, GIFT]),
  "one-mate-newest": head(LARK_NEWEST_FIRST),
  "long-day": head(LONG_DAY, { count: LONG_DAY_PRESSES }),
  "long-day-opened": head(LONG_DAY, { count: LONG_DAY_PRESSES, foldsOpen: true }),
};
