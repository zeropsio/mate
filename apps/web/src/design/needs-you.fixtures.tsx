import type { HqWorkAsk } from "@t3tools/shared/hqWork";
import type { WaitingItem } from "~/zerops/waiting.logic";
import { SidebarCreateButton, SidebarOverviewLink } from "~/components/sidebar/SidebarChrome";
import { SidebarJumpButton } from "~/components/zerops/SidebarJumpButton";
import { SidebarScopeButton } from "~/components/zerops/SidebarScopeButton";
import { SidebarWaitingCount } from "~/components/zerops/SidebarWaiting";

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
  stand: { state: "checked", goesLive: true },
  mate: {
    ...lark,
    face: "needs",
    kind: "change",
    text: "Offer gift wrapping at checkout",
    change: {
      groupId: "plant-shop",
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
  stand: { state: "making", goesLive: true },
  mate: {
    ...moss,
    face: "needs",
    kind: "change",
    text: "Move the newsletter sign-up to the footer",
    change: {
      groupId: "plant-shop",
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
  stand: { state, goesLive: true },
  mate: {
    ...lark,
    face: "needs",
    kind: "change",
    text: title,
    change: { groupId: "plant-shop", repository: "shop", number, title, need },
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

const EVERY: ReadonlyArray<WaitingItem> = [
  GIFT,
  NEWSLETTER,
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
    mate: { ...wren, face: "needs", kind: "sign-in", text: "Wren needs a sign-in to start." },
  },
  {
    kind: "held",
    key: "b:plant-shop:wrap",
    need: "broken-need",
    stand: { state: "notStarted", goesLive: true },
    board: {
      appId: "plant-shop",
      appName: "Plant shop",
      taskId: "wrap",
      title: "Remember the last address at checkout",
      at: "2026-12-06T09:00:00Z",
    },
  },
  RELEASE_FAILED,
];

/** The menu's head as the app draws it: Overview, the red count open on its list, the squares. */
const head = (items: ReadonlyArray<WaitingItem>) => ({
  kind: "route" as const,
  route: { path: "/", entry: "/" } as const,
  props: {
    isElectron: false,
    brand: (
      <>
        <SidebarOverviewLink current={false} />
        <SidebarWaitingCount
          count={items.length}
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

export const needsYouFixtures = {
  "p73-across-mates": head([GIFT, NEWSLETTER]),
  // Merged and ready to release, Lark's work is an offer: only Moss's plan waits.
  "p62-release-ready": head([NEWSLETTER]),
  "p98-release-failed": head([RELEASE_FAILED]),
  "every-kind": head(EVERY),
  "one-mate-newest": head(LARK_NEWEST_FIRST),
};
