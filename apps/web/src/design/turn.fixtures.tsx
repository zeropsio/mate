/**
 * A reply whose turn drew screens of the Mate's design, for `turn.flow.tsx`: the person's ask, the
 * screens written one by one, and the answer, the reply's row of those screens under its words as
 * the conversation draws it. The design is the made-up roaster's checkout, given here as files.
 */
import { EnvironmentId, MessageId, ThreadId, TurnId } from "@t3tools/contracts";
import type { DesignText } from "@t3tools/shared/design/model";
import type { ComponentProps } from "react";

import { ConversationTranscript } from "~/components/chat/ConversationTranscript";
import { GivenDesignsProvider } from "~/components/zerops/designs/app/TurnDesigns";
import { DesignPanelView } from "~/components/zerops/designs/panel/DesignPanelView";
import { DrawnDesign } from "~/components/zerops/designs/panel/DrawnDesign";
import type { DesignSource } from "~/components/zerops/designs/source";
import type { TimelineEntry, WorkLogEntry } from "~/session-logic";

import { noAssets, FIXTURE_ORDER } from "./canvas.fixtures";
import { CHECKOUT_PATH, PANEL_DESIGN_FILES } from "./designs.screens.fixtures";
import { type EvidenceFixture, withRunCards } from "./mount";
import { NOW } from "./time.fixtures";

const ignore = () => undefined;
const environmentId = EnvironmentId.make("design-turn");
const threadId = ThreadId.make("design-turn");
const turnId = TurnId.make("design-turn-checkout");
/**
 * A time before now, by the clock the working card counts on: minutes for a turn that ended, five
 * seconds a unit for one at work, which then started three quarters of a minute ago.
 */
const at = (ago: number, unit = 60_000) => new Date(Date.now() - ago * unit).toISOString();
const AT_WORK = 5_000;

const CHECKOUT_FILES = PANEL_DESIGN_FILES[CHECKOUT_PATH] ?? new Map<string, DesignText>();
const pageOf = (design: string, file: string): string =>
  PANEL_DESIGN_FILES[design]?.get(file)?.text ?? "";
const HOME = pageOf(CHECKOUT_PATH, "home.html");
const BAG = pageOf(CHECKOUT_PATH, "cart.html");
const PAY = pageOf(CHECKOUT_PATH, "pay-phone.html");
const PLANS = pageOf("app/design/pricing", "subscriptions.html");
const WELCOME = pageOf("app/design/onboarding", "welcome.html");
const TASTE = pageOf("app/design/onboarding", "taste.html");
const titled = (text: string, title: string) =>
  text.replace(/<title>.*<\/title>/u, `<title>${title}</title>`);
const plain = (title: string, ground: string, size = "width=1440") => `<!doctype html>
<title>${title}</title>
<meta name="viewport" content="${size}" />
<body class="bg-[${ground}] px-24 py-20 font-body">
  <h1 class="font-display text-6xl ${ground === "#000" ? "text-[#fff]" : "text-ink"}">${title}</h1>
</body>
`;

/** The made-up design with these pages, by file, over the checkout's theme and button. */
function designOf(pages: Readonly<Record<string, string>>): ReadonlyMap<string, DesignText> {
  const files = new Map<string, DesignText>();
  for (const file of ["design.json", "theme.css", "parts/button.html"]) {
    const kept = CHECKOUT_FILES.get(file);
    if (kept !== undefined) files.set(file, kept);
  }
  for (const [file, text] of Object.entries(pages))
    files.set(file, { file, revision: `${file}@1`, text });
  return files;
}

const TWENTY_NAMES = [
  "Home",
  "Bag",
  "Plans",
  "Welcome",
  "Taste",
  "A page whose name runs on far longer than its sheet is wide",
  "Gift",
  "Journal",
  "Brewing",
  "Farms",
];

/** What a turn drew, by the case it shows: the design as it stands, and the turn's writes in order. */
const SETS = {
  /** A desktop page, another and a phone's: the turn of ten writes. */
  mixed: {
    files: CHECKOUT_FILES,
    writes: [
      "home.html",
      "cart.html",
      "home.html",
      "home.html",
      "pay-phone.html",
      "home.html",
      "cart.html",
      "home.html",
      "home.html",
      "home.html",
    ],
  },
  /** Three desktop pages, each by its own subagent. */
  three: {
    files: designOf({ "home.html": HOME, "cart.html": BAG, "plans.html": PLANS }),
    writes: ["home.html", "cart.html", "plans.html"],
  },
  one: { files: CHECKOUT_FILES, writes: ["home.html"] },
  two: { files: CHECKOUT_FILES, writes: ["home.html", "cart.html"] },
  phone: { files: CHECKOUT_FILES, writes: ["pay-phone.html"] },
  /** Home and its phone's page stand as a pair under one name. */
  pair: {
    files: designOf({
      "home.html": HOME,
      "home-phone.html": titled(PAY, "Home, phone"),
      "cart.html": BAG,
    }),
    writes: ["home-phone.html", "home.html", "cart.html"],
  },
  six: {
    files: designOf({
      "home.html": HOME,
      "cart.html": BAG,
      "plans.html": PLANS,
      "welcome.html": WELCOME,
      "taste.html": TASTE,
      "pay-phone.html": PAY,
    }),
    writes: [
      "home.html",
      "cart.html",
      "plans.html",
      "welcome.html",
      "taste.html",
      "pay-phone.html",
    ],
  },
  twenty: {
    files: designOf(
      Object.fromEntries(
        Array.from({ length: 20 }, (_, index) => [
          `page-${String(index + 1).padStart(2, "0")}.html`,
          titled(
            [HOME, BAG, PLANS, WELCOME, TASTE][index % 5]!,
            `${TWENTY_NAMES[index % 10]!}${index < 10 ? "" : " 2"}`,
          ),
        ]),
      ),
    ),
    writes: Array.from(
      { length: 20 },
      (_, index) => `page-${String(index + 1).padStart(2, "0")}.html`,
    ),
  },
  /** Three versions of Home to choose from. */
  versions: {
    files: designOf({
      "home.html": HOME,
      "home.v2.html": titled(HOME.replace("Small lots from farms", "Coffee from farms"), "Home 2"),
      "home.v3.html": titled(
        HOME.replace("Small lots from farms", "Every harvest, farms"),
        "Home 3",
      ),
    }),
    writes: ["home.html", "home.v2.html", "home.v3.html"],
  },
  /** A page 9000 px long, a white one and a black one. */
  worst: {
    files: designOf({
      "long.html": plain("A long page", "#f4efe6", "width=1440, height=9000"),
      "white.html": plain("White", "#fff"),
      "black.html": plain("Black", "#000"),
    }),
    writes: ["long.html", "white.html", "black.html"],
  },
  /** One page changed, a component written, and a page the turn drew that is no longer there. */
  rest: {
    files: CHECKOUT_FILES,
    writes: ["home.html", "parts/button.html", "gift.html"],
  },
  /** The theme alone: every page changed its look. */
  theme: { files: CHECKOUT_FILES, writes: ["theme.css"] },
} as const satisfies Record<
  string,
  { readonly files: ReadonlyMap<string, DesignText>; readonly writes: ReadonlyArray<string> }
>;
type TurnSet = keyof typeof SETS;

const FACES = ["coral:pentagon", "amber:hexagon", "violet:clover", "olive:gem"] as const;

/** The designs a set gives the conversation, with a hand on each page written at `count`. */
function givenOf(set: TurnSet, drawing: number | "ending" | undefined) {
  const { files, writes } = SETS[set];
  const written = typeof drawing === "number" ? [...new Set(writes.slice(0, drawing))] : [];
  return {
    designs: [{ path: CHECKOUT_PATH, name: "Checkout" }],
    files: { [CHECKOUT_PATH]: files },
    hands: {
      [CHECKOUT_PATH]: written.map((screen, index) => ({
        id: `hand-${screen}`,
        name: files.get(screen)?.text.match(/<title>(.*)<\/title>/u)?.[1] ?? screen,
        face: FACES[index % FACES.length]!,
        screen,
      })),
    },
  };
}

function message(
  id: string,
  role: "user" | "assistant",
  when: string,
  text: string,
  streaming = false,
): TimelineEntry {
  return {
    kind: "message",
    id,
    createdAt: when,
    message: {
      id: MessageId.make(id),
      role,
      text,
      turnId,
      streaming,
      createdAt: when,
      updatedAt: when,
    },
  };
}

function wrote(id: string, when: string, file: string, done = true): TimelineEntry {
  const path = `${CHECKOUT_PATH}/${file}`;
  const entry: WorkLogEntry = {
    id,
    createdAt: when,
    startedAt: when,
    turnId,
    toolCallId: `call-${id}`,
    label: "File change",
    tone: "tool",
    itemType: "file_change",
    toolName: "Write",
    changedFiles: [path],
    callInput: { filePath: path },
    toolLifecycleStatus: done ? "completed" : "inProgress",
  };
  return { kind: "work", id, createdAt: when, entry };
}

const ASK = "Draw the checkout: home, the bag and paying on a phone.";
const SHORT_ANSWER = "Drawn, with the theme's warm paper and brick.";
const ANSWER = [
  "The checkout has three screens, sharing the button component and the theme's warm paper and brick:",
  "",
  "- [Bag](/var/www/app/design/checkout/cart.html) sums up with free shipping over €30.",
  "- Pay is a phone's single step, in `app/design/checkout/pay-phone.html`.",
  "",
  "Home `app/design/checkout/home.html` leads with this season's three coffees.",
].join("\n");

/** A set's writes up to `count`, the last of them still being written while it works. */
function writes(set: TurnSet, count: number, working: boolean): TimelineEntry[] {
  return SETS[set].writes
    .slice(0, count)
    .map((file, index) =>
      wrote(
        `w${String(index + 1)}`,
        at(8 - index * 0.4, working ? AT_WORK : undefined),
        file,
        !working || index < count - 1,
      ),
    );
}

/** A set's turn, ended: its ask, every write, the answer. */
const doneEntries = (set: TurnSet): TimelineEntry[] => [
  message("ask", "user", at(9), ASK),
  ...writes(set, SETS[set].writes.length, false),
  message("answer", "assistant", at(4), set === "mixed" ? ANSWER : SHORT_ANSWER),
];

/** The same turn at work, at its `count`th write, which is being written. */
const drawingEntries = (set: TurnSet, count: number): TimelineEntry[] => [
  message("ask", "user", at(9, AT_WORK), ASK),
  ...writes(set, count, true),
];

/** The turn ending: every write done, its answer's words arriving at the card's foot. */
const endingEntries: TimelineEntry[] = [
  message("ask", "user", at(9), ASK),
  ...writes("mixed", SETS.mixed.writes.length, false),
  message("answer", "assistant", at(4), ANSWER, true),
];

const Transcript = withRunCards(ConversationTranscript, (props) => ({
  ...props.timeline.timeline,
  liveCalls: true,
}));

/**
 * The same turn on Codex: its subagents wrote the screens with commands, which name no file; what
 * it drew is the server's word on its run (`RunSummary.drew`).
 */
const DREW = [
  { design: "checkout", file: "home.html" },
  { design: "checkout", file: "cart.html" },
  { design: "checkout", file: "pay-phone.html" },
];
const ByCommandTranscript = withRunCards(ConversationTranscript, (props) => ({
  ...props.timeline.timeline,
  liveCalls: true,
  drew: props.timeline.timeline.isWorking ? DREW.slice(0, 2) : DREW,
}));

/**
 * A turn whose run says how it left each file: Home changed, the Bag new, a Gift page taken away.
 */
const HOW = [
  { design: "checkout", file: "home.html", how: "changed" },
  { design: "checkout", file: "cart.html", how: "added" },
  { design: "checkout", file: "gift.html", how: "removed" },
] as const;
const HowTranscript = withRunCards(ConversationTranscript, (props) => ({
  ...props.timeline.timeline,
  liveCalls: true,
  drew: HOW,
}));

function ran(id: string, when: string, command: string, done = true): TimelineEntry {
  const entry: WorkLogEntry = {
    id,
    createdAt: when,
    startedAt: when,
    turnId,
    toolCallId: `call-${id}`,
    label: "Ran command",
    tone: "tool",
    itemType: "command_execution",
    command,
    toolLifecycleStatus: done ? "completed" : "inProgress",
  };
  return { kind: "work", id, createdAt: when, entry };
}

function waited(id: string, when: string, done = true): TimelineEntry {
  const entry: WorkLogEntry = {
    id,
    createdAt: when,
    startedAt: when,
    turnId,
    toolCallId: `call-${id}`,
    label: "Waiting for 3 subagents",
    tone: "tool",
    itemType: "collab_agent_tool_call",
    toolLifecycleStatus: done ? "completed" : "inProgress",
  };
  return { kind: "work", id, createdAt: when, entry };
}

/** The Codex turn: a look at the folder, then waiting on its three subagents, who wrote by command. */
const byCommandEntries = (working: boolean): TimelineEntry[] => [
  message("ask", "user", at(9), ASK),
  ran("ls", at(8.5), "ls app/design/checkout"),
  waited("wait", at(8), !working),
  ...(working ? [] : [message("answer", "assistant", at(4), ANSWER)]),
];

const transcriptOf = (
  drawing: number | "ending" | null,
  byCommand = false,
  set: TurnSet = "mixed",
): ComponentProps<typeof ConversationTranscript> => ({
  timeline: {
    open: `${environmentId}:${threadId}`,
    crewTimeline: null,
    timeline: {
      listRef: { current: null },
      timelineEntries: byCommand
        ? byCommandEntries(drawing !== null)
        : drawing === null
          ? doneEntries(set)
          : drawing === "ending"
            ? endingEntries
            : drawingEntries(set, drawing),
      routeThreadKey: `${environmentId}:${threadId}`,
      activeThreadEnvironmentId: environmentId,
      asker: "Avery",
      isWorking: drawing !== null,
      activeTurnStartedAt: drawing === null ? null : at(9, AT_WORK),
      latestTurn:
        drawing === null
          ? { turnId, state: "completed", startedAt: at(9), completedAt: at(4) }
          : { turnId, state: "running", startedAt: at(9, AT_WORK), completedAt: null },
      runningTurnId: drawing === null ? null : turnId,
      onImageExpand: ignore,
      markdownCwd: "/var/www",
      resolvedTheme: "light",
      timestampFormat: "locale",
      workspaceRoot: "/var/www",
      anchorMessageId: null,
      onAnchorReady: ignore,
      contentInsetEndAdjustment: 0,
      liveFollowEnabled: true,
      watching: false,
      onIsAtEndChange: ignore,
      onPersonInput: ignore,
      onManualNavigation: ignore,
    },
  },
});

const canvasSource: DesignSource = {
  path: CHECKOUT_PATH,
  state: "live",
  files: CHECKOUT_FILES,
  assets: noAssets,
  mayEdit: true,
  order: FIXTURE_ORDER,
  write: async () => ({ kind: "failed", message: "A fixture writes nothing." }),
  putAsset: async () => {
    throw new Error("A fixture keeps no pictures.");
  },
  hands: [],
};

export interface TurnScene {
  /** The design open beside the conversation, which then stands 416 wide. */
  readonly beside: boolean;
  /**
   * The turn still at work at this write of its set (from 1), which is being written; or
   * ending, its answer's words arriving.
   */
  readonly drawing?: number | "ending";
  /** Beside the design, the chat's width; the panel's own (416) by default. */
  readonly chatWidth?: number;
  /** What the turn drew, by the case it shows; the ten writes of three pages by default. */
  readonly set?: TurnSet;
  /** The turn on Codex, whose subagents wrote by command: what it drew is the server's word. */
  readonly byCommand?: boolean;
  /** Its run says how it left each file: one page changed, one new, one taken away. */
  readonly how?: boolean;
}

/** The conversation at the owner's size; beside an open design, the chat as wide as it stands there. */
export function TurnSceneView(scene: TurnScene) {
  const set = SETS[scene.set ?? "mixed"];
  const { drawing } = scene;
  return (
    <GivenDesignsProvider value={givenOf(scene.set ?? "mixed", drawing)}>
      <div className="flex h-dvh bg-background text-foreground">
        {/* The menu's room; a phone has none beside the conversation. */}
        <div
          className="shrink-0 border-e border-border bg-sidebar max-sm:hidden"
          style={{ width: 435 }}
        />
        <div
          className={`flex min-w-0 flex-col px-3 pt-3 sm:px-5 sm:pt-4 ${scene.beside ? "w-104 flex-none" : "flex-1"}`}
          style={scene.chatWidth === undefined ? undefined : { width: scene.chatWidth }}
        >
          {scene.byCommand === true ? (
            <ByCommandTranscript {...transcriptOf(drawing ?? null, true)} />
          ) : scene.how === true ? (
            <HowTranscript {...transcriptOf(null, false, "two")} />
          ) : (
            <Transcript {...transcriptOf(drawing ?? null, false, scene.set)} />
          )}
        </div>
        {scene.beside ? (
          <div className="flex min-w-0 flex-1 flex-col border-s border-border">
            <DesignPanelView
              mateSettings={null}
              looks={[]}
              canvas={
                <DrawnDesign
                  asked={null}
                  mate="Juno"
                  onAsk={ignore}
                  onBack={ignore}
                  onPoint={ignore}
                  onShown={ignore}
                  source={{ ...canvasSource, files: set.files }}
                />
              }
              drawers={() => null}
              onMove={async () => null}
              list={{ state: "reading" }}
              mate="Juno"
              now={NOW}
              onOpen={ignore}
              onStart={async () => null}
              onWayIn={ignore}
              newName=""
              onNewName={ignore}
              open={{ ...canvasSource, files: set.files }}
              picture={() => null}
              wayIn="list"
            />
          </div>
        ) : null}
      </div>
    </GivenDesignsProvider>
  );
}

const scene = (props: TurnScene): EvidenceFixture<TurnScene> => ({
  kind: "evidence",
  props,
  route: { path: "/conversation", entry: "/conversation" },
  evidence: {
    viewer: { user: null, activeOrganization: null },
  },
});

export const turnScenes = {
  reply: scene({ beside: false }),
  "reply-beside": scene({ beside: true }),
  "drawing-beside": scene({ beside: true, drawing: 2 }),
  "by-command": scene({ beside: false, byCommand: true }),
  "by-command-working": scene({ beside: false, byCommand: true, drawing: 1 }),
  ending: scene({ beside: true, drawing: "ending", chatWidth: 460 }),
  "reply-334": scene({ beside: true, chatWidth: 374 }),
  "drawing-334": scene({ beside: true, chatWidth: 374, drawing: 5 }),
  "reply-460": scene({ beside: true, chatWidth: 460, set: "two" }),
  "reply-desktop": scene({ beside: false, set: "two" }),
  "reply-phone": scene({ beside: false, set: "phone" }),
  "three-334": scene({ beside: true, chatWidth: 374, set: "three" }),
  "three-334-drawing": scene({ beside: true, chatWidth: 374, set: "three", drawing: 3 }),
  three: scene({ beside: false, set: "three" }),
  "three-drawing": scene({ beside: false, set: "three", drawing: 3 }),
  one: scene({ beside: false, set: "one" }),
  "one-334": scene({ beside: true, chatWidth: 374, set: "one" }),
  pair: scene({ beside: false, set: "pair" }),
  "pair-334": scene({ beside: true, chatWidth: 374, set: "pair" }),
  six: scene({ beside: false, set: "six" }),
  "six-334": scene({ beside: true, chatWidth: 374, set: "six" }),
  twenty: scene({ beside: false, set: "twenty" }),
  "twenty-334": scene({ beside: true, chatWidth: 374, set: "twenty" }),
  versions: scene({ beside: false, set: "versions" }),
  worst: scene({ beside: false, set: "worst" }),
  rest: scene({ beside: false, set: "rest" }),
  theme: scene({ beside: false, set: "theme" }),
  how: scene({ beside: false, how: true }),
  "write-1": scene({ beside: false, drawing: 1 }),
  "write-2": scene({ beside: false, drawing: 2 }),
  "write-3": scene({ beside: false, drawing: 3 }),
  "write-4": scene({ beside: false, drawing: 4 }),
  "write-5": scene({ beside: false, drawing: 5 }),
  "write-6": scene({ beside: false, drawing: 6 }),
  "write-7": scene({ beside: false, drawing: 7 }),
  "write-8": scene({ beside: false, drawing: 8 }),
  "write-9": scene({ beside: false, drawing: 9 }),
  "write-10": scene({ beside: false, drawing: 10 }),
};
