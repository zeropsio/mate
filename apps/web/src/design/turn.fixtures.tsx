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
      streaming: false,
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
    changedFiles: [path],
    callInput: { filePath: path },
    toolLifecycleStatus: done ? "completed" : "inProgress",
  };
  return { kind: "work", id, createdAt: when, entry };
}

const ENTRIES: TimelineEntry[] = [
  message("ask", "user", at(9), "Draw the checkout: home, the bag and paying on a phone."),
  wrote("home", at(8), "home.html"),
  wrote("cart", at(6), "cart.html"),
  wrote("pay", at(5), "pay-phone.html"),
  message(
    "answer",
    "assistant",
    at(4),
    "The checkout has three screens: Home leads with this season's three coffees, the Bag sums up with free shipping over €30, and Pay is a phone's single step. They share the button component and the theme's warm paper and brick.",
  ),
];

/** The same turn while the Mate draws the Bag: Home stands, the Bag is being written. */
const DRAWING: TimelineEntry[] = [
  message("ask", "user", at(9), "Draw the checkout: home, the bag and paying on a phone."),
  wrote("home", at(8), "home.html"),
  wrote("cart", at(1), "cart.html", false),
];

const Transcript = withRunCards(ConversationTranscript, (props) => props.timeline.timeline);

const transcriptOf = (drawing: boolean): ComponentProps<typeof ConversationTranscript> => ({
  timeline: {
    open: `${environmentId}:${threadId}`,
    crewTimeline: null,
    timeline: {
      listRef: { current: null },
      timelineEntries: drawing ? DRAWING : ENTRIES,
      routeThreadKey: `${environmentId}:${threadId}`,
      activeThreadEnvironmentId: environmentId,
      asker: "Avery",
      isWorking: drawing,
      activeTurnStartedAt: drawing ? at(9) : null,
      latestTurn: drawing
        ? { turnId, state: "running", startedAt: at(9), completedAt: null }
        : { turnId, state: "completed", startedAt: at(9), completedAt: at(4) },
      runningTurnId: drawing ? turnId : null,
      onImageExpand: ignore,
      markdownCwd: undefined,
      resolvedTheme: "light",
      timestampFormat: "locale",
      workspaceRoot: undefined,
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
  /** The turn still at work, a screen being written. */
  readonly drawing?: boolean;
}

/** The conversation at the owner's size; beside an open design, the chat as wide as it stands there. */
export function TurnSceneView(scene: TurnScene) {
  return (
    <GivenDesignsProvider value={GIVEN}>
      <div className="flex h-dvh bg-background text-foreground">
        <div className="shrink-0 border-e border-border bg-sidebar" style={{ width: 435 }} />
        <div
          className={`flex min-w-0 flex-col px-3 pt-3 sm:px-5 sm:pt-4 ${scene.beside ? "w-104 flex-none" : "flex-1"}`}
        >
          <Transcript {...transcriptOf(scene.drawing === true)} />
        </div>
        {scene.beside ? (
          <div className="flex min-w-0 flex-1 flex-col border-s border-border">
            <DesignPanelView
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
  drawing: scene({ beside: false, drawing: true }),
};
