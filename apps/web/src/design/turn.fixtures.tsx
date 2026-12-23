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

import { noAssets } from "./canvas.fixtures";
import { CHECKOUT_PATH, PANEL_DESIGN_FILES } from "./designs.screens.fixtures";
import { type EvidenceFixture, withRunCards } from "./mount";
import { NOW } from "./time.fixtures";

const ignore = () => undefined;
const environmentId = EnvironmentId.make("design-turn");
const threadId = ThreadId.make("design-turn");
const turnId = TurnId.make("design-turn-checkout");
const at = (minutesAgo: number) => new Date(NOW - minutesAgo * 60_000).toISOString();

const CHECKOUT_FILES = PANEL_DESIGN_FILES[CHECKOUT_PATH] ?? new Map<string, DesignText>();
const GIVEN = {
  designs: [{ path: CHECKOUT_PATH, name: "Checkout" }],
  files: { [CHECKOUT_PATH]: CHECKOUT_FILES },
};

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
const ANSWER = [
  "The checkout has three screens, sharing the button component and the theme's warm paper and brick:",
  "",
  "- Bag [cart.html](/var/www/app/design/checkout/cart.html) sums up with free shipping over €30.",
  "- Pay is a phone's single step, in `app/design/checkout/pay-phone.html`.",
  "",
  "Home leads with this season's three coffees.",
].join("\n");

/** The turn's ten writes, in order: Home seven times, the Bag twice, Pay once. */
const TURN_WRITES = [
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
] as const;

/** The turn's writes up to `count`, the last of them still being written while it works. */
function writes(count: number, working: boolean): TimelineEntry[] {
  return TURN_WRITES.slice(0, count).map((file, index) =>
    wrote(`w${String(index + 1)}`, at(8 - index * 0.4), file, !working || index < count - 1),
  );
}

const ENTRIES: TimelineEntry[] = [
  message("ask", "user", at(9), ASK),
  ...writes(TURN_WRITES.length, false),
  message("answer", "assistant", at(4), ANSWER),
];

/** The same turn at work, at its `count`th write, which is being written. */
const drawingEntries = (count: number): TimelineEntry[] => [
  message("ask", "user", at(9), ASK),
  ...writes(count, true),
];

/** A turn that drew a desktop's screens alone, Home and the Bag: it can be drawn for a phone too. */
const DESKTOP_ENTRIES: TimelineEntry[] = [
  message("ask", "user", at(9), ASK),
  wrote("w1", at(8), "home.html"),
  wrote("w2", at(7), "cart.html"),
  message("answer", "assistant", at(4), "Home and the Bag are drawn, with the theme's warm paper."),
];

/** A turn that drew one phone's page alone. */
const PHONE_ENTRIES: TimelineEntry[] = [
  message("ask", "user", at(9), "Make paying work on a phone too."),
  wrote("w1", at(8), "pay-phone.html"),
  message(
    "answer",
    "assistant",
    at(4),
    "Pay · Phone `app/design/checkout/pay-phone.html` keeps the card, the address and one press.",
  ),
];

/** What a finished turn drew, of the three screens: by default all of them. */
const DRAWN_ENTRIES = { all: ENTRIES, desktop: DESKTOP_ENTRIES, phone: PHONE_ENTRIES } as const;

/** The turn ending: every write done, its answer's words arriving at the card's foot. */
const endingEntries: TimelineEntry[] = [
  message("ask", "user", at(9), ASK),
  ...writes(TURN_WRITES.length, false),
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
  drew: keyof typeof DRAWN_ENTRIES = "all",
): ComponentProps<typeof ConversationTranscript> => ({
  timeline: {
    open: `${environmentId}:${threadId}`,
    crewTimeline: null,
    timeline: {
      listRef: { current: null },
      timelineEntries: byCommand
        ? byCommandEntries(drawing !== null)
        : drawing === null
          ? DRAWN_ENTRIES[drew]
          : drawing === "ending"
            ? endingEntries
            : drawingEntries(drawing),
      routeThreadKey: `${environmentId}:${threadId}`,
      activeThreadEnvironmentId: environmentId,
      asker: "Avery",
      isWorking: drawing !== null,
      activeTurnStartedAt: drawing === null ? null : at(9),
      latestTurn:
        drawing === null
          ? { turnId, state: "completed", startedAt: at(9), completedAt: at(4) }
          : { turnId, state: "running", startedAt: at(9), completedAt: null },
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
   * The turn still at work at this write of `TURN_WRITES` (from 1), which is being written; or
   * ending, its answer's words arriving.
   */
  readonly drawing?: number | "ending";
  /** Beside the design, the chat's width; the panel's own (416) by default. */
  readonly chatWidth?: number;
  /** A finished turn that drew a desktop's screens alone, or one phone's page. */
  readonly drew?: "desktop" | "phone";
  /** The turn on Codex, whose subagents wrote by command: what it drew is the server's word. */
  readonly byCommand?: boolean;
}

/** The conversation at the owner's size; beside an open design, the chat as wide as it stands there. */
export function TurnSceneView(scene: TurnScene) {
  return (
    <GivenDesignsProvider value={GIVEN}>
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
            <ByCommandTranscript {...transcriptOf(scene.drawing ?? null, true)} />
          ) : (
            <Transcript {...transcriptOf(scene.drawing ?? null, false, scene.drew)} />
          )}
        </div>
        {scene.beside ? (
          <div className="flex min-w-0 flex-1 flex-col border-s border-border">
            <DesignPanelView
              looks={[]}
              canvas={
                <DrawnDesign
                  asked={null}
                  mate="Juno"
                  onAsk={ignore}
                  onBack={ignore}
                  onPoint={ignore}
                  onShown={ignore}
                  source={canvasSource}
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
              open={canvasSource}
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
    clientSettings: { designCanvas: true },
  },
});

export const turnScenes = {
  reply: scene({ beside: false }),
  "reply-beside": scene({ beside: true }),
  "drawing-beside": scene({ beside: true, drawing: 2 }),
  "by-command": scene({ beside: false, byCommand: true }),
  "by-command-working": scene({ beside: false, byCommand: true, drawing: 1 }),
  ending: scene({ beside: true, drawing: "ending", chatWidth: 460 }),
  "reply-460": scene({ beside: true, chatWidth: 460, drew: "desktop" }),
  "reply-desktop": scene({ beside: false, drew: "desktop" }),
  "reply-phone": scene({ beside: false, drew: "phone" }),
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
