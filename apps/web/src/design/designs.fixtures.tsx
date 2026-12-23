/**
 * The Design tab beside a made-up Mate's conversation, for `designs.flow.tsx`: no design yet, the
 * styles, several designs, one open, what the canvas points at as a chip in the composer, and that
 * chip in the sent message. The designs are literal files (`designs.screens.fixtures.ts`).
 */
import type { DesignBy, DesignSummary } from "@t3tools/contracts";
import { EnvironmentId, MessageId, ThreadId } from "@t3tools/contracts";
import type { DesignText } from "@t3tools/shared/design/model";
import type { ComponentProps } from "react";

import { ConversationTranscript } from "~/components/chat/ConversationTranscript";
import { ComposerPromptEditor } from "~/components/ComposerPromptEditor";
import { RightPanelPage } from "~/components/RightPanelPage";
import { RightPanelTabs } from "~/components/RightPanelTabs";
import { ComposerFrame } from "~/components/ui/composer-frame";
import { DesignDrawers } from "~/components/zerops/designs/panel/DesignDrawers";
import { DesignPicture } from "~/components/zerops/designs/panel/DesignPicture";
import {
  DesignPanelView,
  type DesignListView,
  type DesignWayIn,
} from "~/components/zerops/designs/panel/DesignPanelView";
import { DrawnDesign } from "~/components/zerops/designs/panel/DrawnDesign";
import type { PointedDesign } from "~/components/zerops/designs/pointed";
import type { DesignSource } from "~/components/zerops/designs/source";
import type { DesignDrawer } from "~/zerops/designs/useDesign";
import type { TerminalContextDraft } from "~/lib/terminalContext";
import type { RightPanelSurface } from "~/rightPanelStore";
import type { ChatMessage } from "~/types";

import {
  CHECKOUT_PATH,
  PANEL_DESIGN_FILES,
  HERO_LINES,
  HERO_SOURCE,
} from "./designs.screens.fixtures";
import type { EvidenceFixture } from "./mount";
import { withRunCards } from "./mount";
import { NOW } from "./time.fixtures";

const MATE = "Juno";
const environmentId = EnvironmentId.make("design-designs");
const threadId = ThreadId.make("design-designs");
const ignore = () => undefined;
const NO_ASSETS: ReadonlyMap<string, { revision: string; url: string }> = new Map();
const GUIDE = "http://127.0.0.1:3773/api/mate/design/guide";

const DREW = {
  dana: { kind: "person", id: "dana", name: "Dana Novak" },
  juno: { kind: "mate", id: "juno", name: "Juno" },
  opal: { kind: "mate", id: "opal", name: "Opal" },
} as const satisfies Record<string, DesignBy>;

const drawerOf = ({ kind, id, name }: DesignBy): DesignDrawer =>
  kind === "mate"
    ? { kind, id, name, face: id === "opal" ? "violet" : "sky" }
    : { kind, id, name, picture: null };

const summary = (
  path: string,
  name: string,
  minutesAgo: number,
  by: ReadonlyArray<DesignBy> = [],
): DesignSummary => ({
  saved: { _tag: "saved", at: new Date(NOW - minutesAgo * 60_000).toISOString(), by },
  path,
  name,
  screens: [...(PANEL_DESIGN_FILES[path]?.keys() ?? [])].filter((file) =>
    /^[^/]+\.html$/.test(file),
  ).length,
  changedAt: new Date(NOW - minutesAgo * 60_000).toISOString(),
});

const DESIGNS: ReadonlyArray<DesignSummary> = [
  summary(CHECKOUT_PATH, "Checkout", 12, [DREW.dana, DREW.juno]),
  summary("app/design/onboarding", "Onboarding", 60 * 26, [DREW.opal]),
  summary("app/design/pricing", "Pricing", 60 * 24 * 9, [DREW.dana]),
];

/** Drawn before designs were the project's: only this Mate has it. */
const LEFT_BEHIND: DesignSummary = (({ saved: _saved, ...design }) => ({
  ...design,
  movable: true as const,
}))(summary("app/design/pricing", "Pricing", 60 * 24 * 9));

const source = (path: string): DesignSource => ({
  path,
  state: "live",
  files: PANEL_DESIGN_FILES[path] ?? new Map<string, DesignText>(),
  assets: NO_ASSETS,
  mayEdit: true,
  write: async () => ({ kind: "failed", message: "A fixture writes nothing." }),
  putAsset: async () => {
    throw new Error("A fixture keeps no pictures.");
  },
  hands: [],
});

const HERO: PointedDesign = {
  design: CHECKOUT_PATH,
  at: [
    {
      kind: "element",
      file: "home.html",
      title: "Home",
      label: "Hero",
      lines: HERO_LINES,
      source: HERO_SOURCE,
    },
  ],
};

/** What the canvas pointing at the Hero gives the composer (`pointingContext`), word for word. */
const HERO_TEXT = [
  `Design: ${CHECKOUT_PATH}`,
  `"Hero" in home.html, lines ${String(HERO_LINES[0])}-${String(HERO_LINES[1])}:`,
  ...HERO_SOURCE.split("\n").map((line) => `  ${line}`),
  `How to write a design, read once: ${GUIDE}`,
].join("\n");
const HERO_TOKEN = "checkout/home.html:10-18";

const heroContext: TerminalContextDraft = {
  id: "design-hero",
  threadId,
  createdAt: new Date(NOW).toISOString(),
  kind: "design",
  terminalId: `design:${CHECKOUT_PATH}`,
  terminalLabel: "Hero in Home",
  token: HERO_TOKEN,
  lineStart: 1,
  lineEnd: HERO_TEXT.split("\n").length,
  text: HERO_TEXT,
};
/** The composer's words, the chip standing where its placeholder (U+FFFC) does. */
const ASK = "Make \uFFFC warmer and give the price more room";

/** The message as it is sent: the chip's mention in the words, its block after them. */
const SENT = [
  `Make @${HERO_TOKEN} warmer and give the price more room`,
  "",
  "<design_context>",
  `- Hero in Home (@${HERO_TOKEN}):`,
  ...HERO_TEXT.split("\n").map((line) => `  ${line}`),
  "</design_context>",
].join("\n");

const sentMessage: ChatMessage = {
  id: MessageId.make("design-sent"),
  role: "user",
  text: SENT,
  turnId: null,
  createdAt: new Date(NOW - 60_000).toISOString(),
  updatedAt: new Date(NOW - 60_000).toISOString(),
  streaming: false,
};

export interface DesignsScene {
  readonly list: DesignListView;
  readonly wayIn: DesignWayIn;
  /** The design open in the tab. */
  readonly open: string | null;
  readonly pointed: PointedDesign | null;
  /** The composer holds the chip of what is pointed at. */
  readonly chip: boolean;
  readonly messages: ReadonlyArray<ChatMessage>;
}

/** The menu's room, the conversation, and the Design tab beside it, at the owner's size. */
export function DesignsSceneView(scene: DesignsScene) {
  const open = scene.open === null ? null : source(scene.open);
  const surfaces: RightPanelSurface[] =
    scene.open === null
      ? [{ id: "design", kind: "design" }]
      : [{ id: `design:${scene.open}`, kind: "design", path: scene.open }];
  return (
    <div className="flex h-dvh bg-background text-foreground">
      <div className="shrink-0 border-e border-border bg-sidebar" style={{ width: 435 }} />
      <div className="flex min-w-0 flex-1">
        <div className="flex min-w-0 flex-1 flex-col px-3 pt-3 pb-4 sm:px-5 sm:pt-4">
          <Transcript {...transcriptOf(scene.messages)} />
          <Composer chip={scene.chip} />
        </div>
        <RightPanelTabs
          activeSurfaceId={surfaces[0]!.id}
          siblingBeside
          availability={AVAILABILITY}
          defaultWidth={540}
          liveAgentCount={0}
          maximized={open !== null}
          mode="inline"
          onActivate={ignore}
          onAdd={ignore}
          onAddTerminal={ignore}
          onCloseAllSurfaces={ignore}
          onCloseOtherSurfaces={ignore}
          onCloseSurface={ignore}
          onCloseSurfacesToRight={ignore}
          onCopyFilePath={ignore}
          pendingSurfaceIds={new Set()}
          surfaces={surfaces}
          terminalLabelsById={new Map()}
          widthStorageKey="mate:design-designs:panel-width"
        >
          <RightPanelPage kind="design">
            <DesignPanelView
              canvas={
                open === null ? null : (
                  <DrawnDesign
                    asked={null}
                    mate="Juno"
                    onAsk={ignore}
                    onBack={ignore}
                    onPoint={ignore}
                    onShown={ignore}
                    source={open}
                  />
                )
              }
              list={scene.list}
              mate={MATE}
              now={NOW}
              drawers={({ saved }) => (
                <DesignDrawers by={saved?._tag === "saved" ? saved.by.map(drawerOf) : []} />
              )}
              onMove={async () => null}
              onOpen={ignore}
              onStart={async () => null}
              onWayIn={ignore}
              open={open}
              picture={(path) => (
                <DesignPicture assets={NO_ASSETS} files={PANEL_DESIGN_FILES[path] ?? new Map()} />
              )}
              wayIn={scene.wayIn}
            />
          </RightPanelPage>
        </RightPanelTabs>
      </div>
    </div>
  );
}

function Composer(props: { readonly chip: boolean }) {
  const value = props.chip ? ASK : "";
  return (
    <ComposerFrame>
      <div className="min-w-0 flex-1 px-4 py-3">
        <ComposerPromptEditor
          cursor={value.length}
          disabled={false}
          editorRef={{ current: null }}
          onChange={ignore}
          onPaste={ignore}
          onRemoveTerminalContext={ignore}
          placeholder={`Ask ${MATE}…`}
          skills={[]}
          terminalContexts={props.chip ? [heroContext] : []}
          value={value}
        />
      </div>
    </ComposerFrame>
  );
}

const Transcript = withRunCards(ConversationTranscript, (props) => props.timeline.timeline);

const transcriptOf = (
  messages: ReadonlyArray<ChatMessage>,
): ComponentProps<typeof ConversationTranscript> => ({
  timeline: {
    open: `${environmentId}:${threadId}`,
    crewTimeline: null,
    timeline: {
      listRef: { current: null },
      timelineEntries: messages.map((message) => ({
        id: message.id,
        kind: "message" as const,
        createdAt: message.createdAt,
        message,
      })),
      routeThreadKey: `${environmentId}:${threadId}`,
      activeThreadEnvironmentId: environmentId,
      asker: "Avery",
      isWorking: false,
      activeTurnStartedAt: null,
      latestTurn: null,
      runningTurnId: null,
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

/** The pages a Mate's conversation offers, the Design tab among them. */
const AVAILABILITY = {
  overview: "hidden",
  browser: "available",
  mac: "hidden",
  git: "available",
  agents: "hidden",
  crew: "hidden",
  files: "available",
  file: "available",
  data: "available",
  vault: "available",
  services: "available",
  terminal: "available",
  mcp: "available",
  persona: "available",
  express: "hidden",
  design: "available",
} as const;

const KNOWN: DesignListView = {
  state: "known",
  designs: DESIGNS,
  elsewhere: [],
  home: "app-designs",
  guide: GUIDE,
};
const NONE: DesignListView = {
  state: "known",
  designs: [],
  elsewhere: [],
  home: "app-designs",
  guide: GUIDE,
};

/** A scene on the conversation's route, with Design switched on. */
const scene = (props: DesignsScene): EvidenceFixture<DesignsScene> => ({
  kind: "evidence",
  props,
  route: { path: "/conversation", entry: "/conversation" },
  evidence: {
    viewer: { user: null, activeOrganization: null },
    clientSettings: { designCanvas: true },
  },
});

const base: DesignsScene = {
  list: KNOWN,
  wayIn: "list",
  open: null,
  pointed: null,
  chip: false,
  messages: [],
};

export const designsScenes = {
  empty: scene({ ...base, list: NONE }),
  styles: scene({ ...base, list: NONE, wayIn: "styles" }),
  several: scene(base),
  elsewhere: scene({
    ...base,
    list: { ...KNOWN, designs: DESIGNS.slice(0, 2), elsewhere: [LEFT_BEHIND] },
  }),
  "one-open": scene({ ...base, open: CHECKOUT_PATH }),
  chip: scene({ ...base, open: CHECKOUT_PATH, pointed: HERO, chip: true }),
  sent: scene({ ...base, open: CHECKOUT_PATH, messages: [sentMessage] }),
};
