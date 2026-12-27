/**
 * The Design tab beside a made-up Mate's conversation, for `designs.flow.tsx`: no design yet,
 * several designs, a new one, one open, what the canvas points at as a chip in the composer, and that
 * chip in the sent message. The designs are literal files (`designs.screens.fixtures.ts`).
 */
import type { DesignStanding } from "@t3tools/client-runtime/zerops/designStanding";
import type { DesignBy, DesignSitting, DesignSummary } from "@t3tools/contracts";
import { EnvironmentId, MessageId, ThreadId } from "@t3tools/contracts";
import type { DesignText } from "@t3tools/shared/design/model";
import type { ComponentProps } from "react";

import {
  ComposerCommandMenu,
  type ComposerCommandItem,
} from "~/components/chat/ComposerCommandMenu";
import { ConversationTranscript } from "~/components/chat/ConversationTranscript";
import { ComposerPromptEditor } from "~/components/ComposerPromptEditor";
import { RightPanelPage } from "~/components/RightPanelPage";
import { RightPanelTabs } from "~/components/RightPanelTabs";
import { ComposerFrame } from "~/components/ui/composer-frame";
import { DesignDrawers } from "~/components/zerops/designs/panel/DesignDrawers";
import { CardPicture, type DesignCardRead } from "~/components/zerops/designs/panel/CardPicture";
import {
  DesignInTime,
  DesignLookedAt,
  type Looking,
} from "~/components/zerops/designs/panel/DesignInTime";
import { DesignSign } from "~/components/zerops/designs/panel/DesignSign";
import {
  DesignPanelView,
  type DesignListView,
  type DesignWayIn,
} from "~/components/zerops/designs/panel/DesignPanelView";
import type { PointedDesign } from "~/components/zerops/designs/pointed";
import type { DesignSource } from "~/components/zerops/designs/source";
import type { DesignSessionStore } from "~/components/zerops/designs/designSession";
import type { AppSystemOffer } from "~/zerops/designs/appSystem";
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
import { memoryFiles, memoryWrite, textOf, FIXTURE_ORDER } from "./canvas.fixtures";
import type { EvidenceFixture } from "./mount";
import { withRunCards } from "./mount";
import { NOW } from "./time.fixtures";
import {
  SYSTEM_APP_CSS,
  SYSTEM_APP_FILES,
  SYSTEM_APP_THEME_FILE,
  SYSTEM_DESIGN_FILES,
} from "./system.fixtures";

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

const minutesAgo = (minutes: number) => new Date(NOW - minutes * 60_000).toISOString();
const summary = (
  path: string,
  name: string,
  minutes: number,
  by: ReadonlyArray<DesignBy> = [],
): DesignSummary => ({
  saved: { _tag: "saved", at: minutesAgo(minutes), by },
  path,
  name,
  screens: [...(PANEL_DESIGN_FILES[path]?.keys() ?? [])].filter((file) =>
    /^[^/]+\.html$/.test(file),
  ).length,
  changedAt: minutesAgo(minutes),
});

const sitting = (
  id: string,
  minutes: number,
  by: ReadonlyArray<DesignBy>,
  files: ReadonlyArray<string>,
): DesignSitting => {
  const at = minutesAgo(minutes);
  return { id: id.repeat(40), at, from: at, by, files };
};
const SITTINGS: ReadonlyArray<DesignSitting> = [
  {
    ...sitting("a", 12, [DREW.dana, DREW.juno], ["home.html", "cart.html"]),
    what: "3 texts and 2 colours",
  },
  { ...sitting("f", 25, [DREW.dana], ["home.html"]), back: minutesAgo(60 * 27) },
  {
    ...sitting("b", 26, [DREW.dana], ["pay-phone.html"]),
    names: { "pay-phone.html": "Pay" },
    what: "Pay added",
  },
  {
    ...sitting("c", 60 * 3 + 4, [DREW.dana], ["home.html"]),
    beside: true,
    what: "“Fresh from the greenhouse, every Friday morning”",
  },
  { ...sitting("d", 60 * 27, [DREW.juno], ["parts/button.html", "theme.css"]), what: "2 colours" },
  {
    ...sitting("e", 60 * 24 * 6, [DREW.dana], ["design.json"]),
    what: "Note “Is this the right price?”",
  },
];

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
  order: FIXTURE_ORDER,
  write: async () => ({ kind: "failed", message: "A fixture writes nothing." }),
  putAsset: async () => {
    throw new Error("A fixture keeps no pictures.");
  },
  hands: [],
});

/** What each sitting left: fewer screens the further back, as a design grows. */
const LEFT: Readonly<Record<string, ReadonlyArray<string>>> = {
  b: ["home.html", "pay-phone.html"],
  c: ["home.html"],
  d: ["home.html"],
  e: ["home.html"],
};

const leftBy = (path: string, id: string): DesignSource => {
  const now = source(path);
  const left = LEFT[id.charAt(0)];
  const files = [...now.files].filter(
    ([file]) =>
      left === undefined || file.includes("/") || !file.endsWith(".html") || left.includes(file),
  );
  // Before the newest sitting Home said another thing, and before Juno's the theme was plainer.
  const then = files.map(([file, each]) => {
    const text =
      file === "home.html" && !id.startsWith("a")
        ? each.text.replace(/(<h1[^>]*>)[^<]*/u, "$1Everything for your balcony")
        : file === "theme.css" && id.startsWith("e")
          ? each.text.replace(/(--color-[\w-]+:\s*)[^;]+/gu, "$1black")
          : each.text;
    return [file, { ...each, text }] as const;
  });
  return { ...now, files: new Map(then), mayEdit: false };
};
/** As long as a Mate takes to read one, so the wait can be looked at. */
const readPast = (id: string) =>
  new Promise<DesignSource>((done) => setTimeout(() => done(leftBy(CHECKOUT_PATH, id)), 400));
const readNoPast = () => Promise.reject(new Error("The Mate didn't answer."));

/**
 * One source for as long as a scene stands, as the panel's hooks give them. What the canvas writes
 * stands, as beside a real conversation: the canvas's session takes the new files.
 */
let openSession: DesignSessionStore | null = null;
let openFiles = source(CHECKOUT_PATH).files;
const tellOpen = (of: DesignSource, files: ReadonlyMap<string, DesignText>) => {
  openFiles = files;
  openSession?.getState().sync({ ...of, files });
};
/** `junoAfter`: Juno's own agent changes the Bag right after that many of the person's writes. */
const openCheckout = (junoAfter: number | null): DesignSource => {
  let writes = 0;
  const self: DesignSource = {
    ...source(CHECKOUT_PATH),
    // As they stand now: a canvas drawn anew (back from an earlier state) reads what was written.
    get files() {
      return openFiles;
    },
    write: memoryWrite(
      () => openFiles,
      (files) => {
        tellOpen(self, files);
        if (++writes !== junoAfter) return;
        // Found on disk, by no hand and nobody's save: the Mate's own agent wrote it.
        const cart = openFiles.get("cart.html");
        if (cart === undefined) return;
        tellOpen(
          self,
          new Map(openFiles).set(
            "cart.html",
            textOf("cart.html", cart.text.replace("Your bag", "Your basket")),
          ),
        );
      },
    ),
  };
  return self;
};
const OPEN_CHECKOUT = openCheckout(null);
const JUNO_CHECKOUT = openCheckout(3);
const VISITED_CHECKOUT: DesignSource = {
  ...OPEN_CHECKOUT,
  get files() {
    return openFiles;
  },
  mayEdit: false,
};
/** HQ's act as the Mate tells it: every file of the state `id` left, as the person's own bring-back. */
const bringOpenBack = async (open: DesignSource, id: string): Promise<string | null> => {
  const then = leftBy(CHECKOUT_PATH, id);
  const at = SITTINGS.find((sitting) => sitting.id === id)?.at ?? new Date(NOW).toISOString();
  tellOpen(
    open,
    new Map(
      [...then.files].map(([file, each]) => [
        file,
        each.text === openFiles.get(file)?.text
          ? openFiles.get(file)!
          : { ...textOf(file, each.text), by: "person" as const, who: [DREW.dana], back: at },
      ]),
    ),
  );
  return null;
};
const holdOpenSession = (store: DesignSessionStore) => {
  openSession = store;
};

/**
 * The app's design system as its card's first write leaves it (`systemDesignFiles`), in its one
 * place, with the app's files beside it to draw and compare its pages from.
 */
const SYSTEM_PATH = "app-designs/design/design-system";
let systemSession: DesignSessionStore | null = null;
let systemFiles: ReadonlyMap<string, DesignText> = memoryFiles(SYSTEM_DESIGN_FILES);
const SYSTEM_OPEN: DesignSource = {
  path: SYSTEM_PATH,
  state: "live",
  get files() {
    return systemFiles;
  },
  assets: NO_ASSETS,
  mayEdit: true,
  order: FIXTURE_ORDER,
  write: memoryWrite(
    () => systemFiles,
    (files) => {
      systemFiles = files;
      systemSession?.getState().sync({ ...SYSTEM_OPEN, files });
    },
  ),
  putAsset: async () => {
    throw new Error("A fixture keeps no pictures.");
  },
  hands: [],
  appFiles: async (query) => Object.keys(SYSTEM_APP_FILES).filter((file) => file.includes(query)),
  appFile: async (file) => SYSTEM_APP_FILES[file] ?? null,
};
const holdSystemSession = (store: DesignSessionStore) => {
  systemSession = store;
};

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
  /** Set where somebody deleted the open design. */
  readonly gone?: DesignSource["gone"];
  /** Where the open design stands, as its corner says it. */
  readonly standing: DesignStanding;
  /** What of it the canvas shows, held so; null: as it is, its history to look back in. */
  readonly looking: Looking | null;
  /** Whether an earlier state of it can be read. */
  readonly pastReads: boolean;
  /** What the project saved of it, as its history's card is told; absent: the six sittings. */
  readonly saved?: ComponentProps<typeof DesignInTime>["history"] extends infer History
    ? NonNullable<History> extends { readonly saved: infer Saved }
      ? Saved
      : never
    : never;
  /** The person may only look. */
  readonly visitor?: true;
  /** Juno's own agent changes the Bag right after the person's third change. */
  readonly junoDraws?: true;
  readonly pointed: PointedDesign | null;
  /** The composer holds the chip of what is pointed at. */
  readonly chip: boolean;
  readonly messages: ReadonlyArray<ChatMessage>;
  /** What is typed after an `@` in the composer, its menu open over it. */
  readonly at?: string;
  /** The panel maximized: the conversation is away. */
  readonly alone: boolean;
  /** A colleague's design asked here before this Mate has it. */
  readonly onItsWay?: { readonly name: string; readonly from: string | null };
  /** The app's theme as the way in reads it for its design system; absent: Fernwood's, read. */
  readonly system?: AppSystemOffer;
  /** The app's design system open, as its card's press writes and opens it. */
  readonly systemOpen?: true;
  /** The project's design system stands: its card opens it, and a new design stands on it. */
  readonly systemStands?: true;
  /**
   * A Mate new to the project opens its designs: the project's list from HQ stands at once while
   * its own is to come (`loading`: no card read yet; `coming`: the first card's pages in), or its
   * own list stands whole (`all`).
   */
  readonly first?: "loading" | "coming" | "all";
  /**
   * Juno is away before it read the designs: what its link says, its press, and how far the
   * project's save is read through HQ. `back`: Juno answers four seconds after the design stands,
   * with a change it held unsaved (the Bag's title).
   */
  readonly away?: {
    readonly words: string;
    readonly press: string | null;
    readonly saved: "reading" | "read" | "none";
    readonly back?: true;
  };
  /** Opened again after a reload: Juno's read of it comes four seconds after the panel stands. */
  readonly reopened?: true;
}

/** The open design's canvas, as the panel fills it. */
const canvasOf = (
  open: DesignSource,
  scene: Pick<DesignsScene, "standing" | "saved">,
  past: typeof readPast,
  name = "Checkout",
): ComponentProps<typeof DesignInTime> => ({
  asked: null,
  mate: "Juno",
  now: NOW,
  onAsk: ignore,
  onBack: ignore,
  onBringBack: (id) => bringOpenBack(open, id),
  person: DREW.dana.name,
  personId: DREW.dana.id,
  onPoint: ignore,
  onShown: ignore,
  readPast: past,
  since: () => ["Juno"],
  history: {
    saved:
      scene.saved === undefined ? { state: "known", sittings: SITTINGS, last: [] } : scene.saved,
    merged: scene.standing.word === "Merged" ? true : undefined,
    faces: (by) => by.map(drawerOf),
    mate: MATE,
    me: DREW.dana,
  },
  hostActs: { openFile: ignore, copyLink: ignore },
  sign: (
    <DesignSign
      name={name}
      onStep={async () => "No answer yet: try again in a moment"}
      // As the panel keeps it: the saving's room at rest, the word before it while saving.
      room={scene.standing.saving === true ? "Not merged yet" : "Saving"}
      standing={scene.standing}
    />
  ),
  source: open,
  onSession: open === SYSTEM_OPEN ? holdSystemSession : holdOpenSession,
});

/** It live, or held at one state of looking back. */
function CheckoutCanvas({
  looking,
  ...canvas
}: ComponentProps<typeof DesignInTime> & { readonly looking: Looking | null }) {
  if (looking === null) return <DesignInTime {...canvas} />;
  const { readPast: _read, ...held } = canvas;
  return <DesignLookedAt {...held} looking={looking} onLook={ignore} />;
}

/** The menu's room, the conversation, and the Design tab beside it, at the owner's size. */
export function DesignsSceneView(scene: DesignsScene) {
  const away = scene.away ?? null;
  const waits = scene.first === "loading" || scene.first === "coming";
  const awayOpen = scene.away === undefined ? null : awaySource(scene.away.saved, false);
  const standsOn = scene.visitor
    ? VISITED_CHECKOUT
    : scene.reopened
      ? REOPENED_CHECKOUT
      : scene.junoDraws
        ? JUNO_CHECKOUT
        : (awayOpen ?? OPEN_CHECKOUT);
  const open: DesignSource | null = scene.systemOpen
    ? SYSTEM_OPEN
    : scene.open === null
      ? null
      : scene.gone === undefined
        ? standsOn
        : { ...OPEN_CHECKOUT, state: "gone", gone: scene.gone };
  const mateAway =
    away === null
      ? null
      : {
          words: away.words,
          press: away.press === null ? null : { label: away.press, onPress: ignore },
        };
  const past = scene.pastReads ? readPast : readNoPast;
  const surfaces: RightPanelSurface[] = scene.systemOpen
    ? [{ id: `design:${SYSTEM_PATH}`, kind: "design", path: SYSTEM_PATH, name: "Design system" }]
    : scene.open === null
      ? [{ id: "design", kind: "design" }]
      : [
          {
            id: `design:${scene.open}`,
            kind: "design",
            path: scene.open,
            // As the panel names it once the list is read.
            ...(scene.list.state === "known" &&
            scene.list.designs.some((design) => design.path === scene.open)
              ? { name: scene.list.designs.find((design) => design.path === scene.open)!.name }
              : {}),
          },
        ];
  return (
    <div className="flex h-dvh bg-background text-foreground">
      <div className="shrink-0 border-e border-border bg-sidebar" style={{ width: 435 }} />
      <div className="flex min-w-0 flex-1">
        <div
          className={
            scene.alone
              ? "w-0 flex-none overflow-x-hidden"
              : "flex min-w-0 flex-1 flex-col px-3 pt-3 pb-4 sm:px-5 sm:pt-4"
          }
        >
          <Transcript {...transcriptOf(scene.messages)} />
          {scene.at === undefined ? null : <AtMenu />}
          <Composer chip={scene.chip} {...(scene.at === undefined ? {} : { at: scene.at })} />
        </div>
        <RightPanelTabs
          activeSurfaceId={surfaces[0]!.id}
          maximized={scene.alone}
          wide
          availability={AVAILABILITY}
          defaultWidth={540}
          liveAgentCount={0}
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
              mateSettings={null}
              looks={LOOKS}
              onAct={waits ? undefined : () => undefined}
              waiting={waits}
              canvas={
                open === null ? null : scene.systemOpen ? (
                  <DesignInTime
                    {...canvasOf(
                      open,
                      { ...scene, saved: { state: "known", sittings: [], last: [] } },
                      past,
                      "Design system",
                    )}
                  />
                ) : (
                  <CheckoutCanvas
                    {...canvasOf(open, scene, past)}
                    {...(scene.away?.back === true ? { onSession: comesBack } : {})}
                    {...(scene.reopened ? { onSession: readLate } : {})}
                    {...(open.state === "saved" ? { sign: undefined } : {})}
                    looking={scene.looking}
                    {...(mateAway !== null && open.state === "saved"
                      ? {
                          look: {
                            words: mateAway.words,
                            press:
                              mateAway.press === null
                                ? null
                                : { ...mateAway.press, wakes: true as const },
                          },
                        }
                      : {})}
                  />
                )
              }
              list={scene.list}
              away={mateAway}
              listSaved={scene.away?.saved}
              mate={MATE}
              now={NOW}
              drawers={({ saved }) => (
                <DesignDrawers by={saved?._tag === "saved" ? saved.by.map(drawerOf) : []} />
              )}
              onBringBack={async () => "No answer yet: try again in a moment"}
              onMove={async () => null}
              onOpen={ignore}
              // A start is the Mate writing the design's first files, which no fixture does: it stays
              // on its way, as a person sees it until the design's tab opens.
              onStart={waits ? undefined : () => new Promise<string | null>(() => undefined)}
              fromApp
              system={
                scene.system ?? { kind: "found", file: SYSTEM_APP_THEME_FILE, css: SYSTEM_APP_CSS }
              }
              {...(scene.systemStands
                ? { systemAt: SYSTEM_PATH, onSystem: { on: true, set: ignore } }
                : {})}
              onWayIn={ignore}
              newName=""
              onNewName={ignore}
              open={open}
              onItsWay={scene.onItsWay}
              picture={(path, card) => (
                <CardPicture
                  onPages={card.onPages}
                  path={path}
                  read={(onRead) =>
                    scene.first === "loading" ||
                    (scene.first === "coming" && path !== DESIGNS[0]?.path) ? null : (
                      <FixtureReading onRead={onRead} path={path} />
                    )
                  }
                  screens={card.screens}
                />
              )}
              wayIn={scene.wayIn}
            />
          </RightPanelPage>
        </RightPanelTabs>
      </div>
    </div>
  );
}

/**
 * A card's design held as the panel holds it, its files the fixture's: each held design stands on
 * the page as one `[data-design-hold]`, so a look counts the designs a list holds now.
 */
/**
 * The ninety looks: Checkout's pages, each its own page (its path in a comment), drawn apart as
 * distinct designs' pages are, looking alike.
 */
const ownCopy = (files: ReadonlyMap<string, DesignText>, path: string) =>
  new Map(
    [...files].map(([name, file]) => [
      name,
      name.endsWith(".html") ? { ...file, text: `${file.text}\n<!-- ${path} -->\n` } : file,
    ]),
  );

function FixtureReading(props: {
  readonly path: string;
  readonly onRead: (read: DesignCardRead) => void;
}) {
  const files = PANEL_DESIGN_FILES[props.path] ?? NINETY_LOOKS[props.path] ?? CHECKOUT;
  return (
    <span
      data-design-hold={props.path}
      hidden
      ref={(held) => {
        if (held !== null) props.onRead({ files, assets: NO_ASSETS, library: null });
      }}
    />
  );
}

function Composer(props: { readonly chip: boolean; readonly at?: string }) {
  const value = props.at === undefined ? (props.chip ? ASK : "") : `Make the @${props.at}`;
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

const CHECKOUT = PANEL_DESIGN_FILES[CHECKOUT_PATH] ?? new Map<string, DesignText>();
const NINETY_LOOKS: Readonly<Record<string, ReadonlyMap<string, DesignText>>> = Object.fromEntries(
  Array.from({ length: 90 }, (_, at) => {
    const path = `app/design/look-${String(at + 1)}`;
    return [path, ownCopy(CHECKOUT, path)];
  }),
);
const CHECKOUT_PARTS = new Map([
  ["parts/button.html", CHECKOUT.get("parts/button.html")?.text ?? ""],
]);
const CHECKOUT_THEME = CHECKOUT.get("theme.css")?.text ?? null;

/** The project's one saved look: Checkout's theme and components, drawn by its home screen. */
const LOOKS = [
  {
    path: "app/design/checkout",
    name: "Checkout",
    design: { theme: CHECKOUT_THEME, parts: CHECKOUT_PARTS, code: new Map<string, string>() },
    sample: CHECKOUT.get("home.html")?.text ?? "",
  },
];

/** What `@b` offers of the Mate's designs, as `designMentions` answers it, then a file. */
const AT_ITEMS: ReadonlyArray<ComposerCommandItem> = [
  {
    id: `design:${CHECKOUT_PATH}:cart.html`,
    type: "design",
    mention: {
      id: `design:${CHECKOUT_PATH}:cart.html`,
      kind: "screen",
      design: CHECKOUT_PATH,
      designName: "Checkout",
      file: "cart.html",
      name: "Bag",
      picture: {
        text: CHECKOUT.get("cart.html")?.text ?? "",
        design: { theme: CHECKOUT_THEME, parts: CHECKOUT_PARTS, code: new Map() },
        assetUrl: () => null,
      },
    },
    label: "Bag",
    description: "Screen in Checkout",
  },
  {
    id: `design:${CHECKOUT_PATH}:parts/button.html`,
    type: "design",
    mention: {
      id: `design:${CHECKOUT_PATH}:parts/button.html`,
      kind: "component",
      design: CHECKOUT_PATH,
      designName: "Checkout",
      file: "parts/button.html",
      name: "Button",
      picture: {
        text: [
          "<!doctype html>",
          "<title>button</title>",
          '<meta name="viewport" content="width=360, height=200" />',
          '<body class="flex min-h-screen flex-wrap content-center items-center justify-center gap-3 overflow-hidden p-4">',
          '  <x-button variant="solid"></x-button>',
          '  <x-button variant="ghost"></x-button>',
          "</body>",
        ].join("\n"),
        design: { theme: CHECKOUT_THEME, parts: CHECKOUT_PARTS, code: new Map() },
        assetUrl: () => null,
      },
    },
    label: "Button",
    description: "Component in Checkout",
  },
  {
    id: "path:app/src/bag.ts",
    type: "path",
    path: "app/src/bag.ts",
    pathKind: "file",
    searchTarget: { environmentId, cwd: "/var/www", query: "b" },
    label: "bag.ts",
    description: "app/src",
  },
];

/** The composer's `@` menu as it stands over the composer. */
function AtMenu() {
  return (
    <ComposerCommandMenu
      activeItemId={AT_ITEMS[0]?.id ?? null}
      isLoading={false}
      items={[...AT_ITEMS]}
      listId="designs-at"
      onHighlightedItemChange={ignore}
      onSelect={ignore}
      resolvedTheme="light"
      triggerKind="path"
    />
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
  computer: "hidden",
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
  pages: true,
  whole: true,
};
const NONE: DesignListView = {
  state: "known",
  designs: [],
  elsewhere: [],
  home: "app-designs",
  guide: GUIDE,
  pages: true,
  whole: true,
};

/**
 * Checkout while Juno is away: as the project saved it (its Bag says "Your bag"), still read
 * through HQ, or never saved; back, Juno's own files with the title it held unsaved.
 */
const awaySources = new Map<string, DesignSource>();
const awaySource = (saved: "reading" | "read" | "none", back: boolean): DesignSource => {
  const key = `${saved}:${String(back)}`;
  const made = awaySources.get(key) ?? awayMade(saved, back);
  awaySources.set(key, made);
  return made;
};
const awayMade = (saved: "reading" | "read" | "none", back: boolean): DesignSource => {
  const own = source(CHECKOUT_PATH);
  if (back) {
    const cart = own.files.get("cart.html");
    return {
      ...own,
      files:
        cart === undefined
          ? own.files
          : new Map(own.files).set(
              "cart.html",
              textOf("cart.html", cart.text.replace("Your bag", "Your basket")),
            ),
    };
  }
  if (saved === "read") return { ...own, state: "saved", mayEdit: false, saved };
  return { ...own, state: "reading", files: new Map(), mayEdit: false, saved };
};

/** Juno answers four seconds after its design stands: its own files take over in the session. */
const comesBack = (store: DesignSessionStore) => {
  holdOpenSession(store);
  setTimeout(() => store.getState().sync(awaySource("read", true)), 4000);
};

/** The checkout as a reload finds it: Juno's read of it still on its way. */
const REOPENED_CHECKOUT: DesignSource = { ...OPEN_CHECKOUT, state: "reading", files: new Map() };
const readLate = (store: DesignSessionStore) => {
  holdOpenSession(store);
  setTimeout(() => store.getState().sync(OPEN_CHECKOUT), 4000);
};

/** The list as HQ holds it while Juno is away: nothing starts there. */
const SAVED_LIST: DesignListView = {
  ...KNOWN,
  home: null,
  guide: "",
  pages: false,
  whole: false,
};

const STOPPED = { words: "Juno is stopped", press: "Start" } as const;

/** A scene on the conversation's route. */
const scene = (props: DesignsScene): EvidenceFixture<DesignsScene> => ({
  kind: "evidence",
  props,
  route: { path: "/conversation", entry: "/conversation" },
  evidence: {
    viewer: { user: null, activeOrganization: null },
  },
});

const base: DesignsScene = {
  alone: false,
  list: KNOWN,
  wayIn: "list",
  open: null,
  looking: null,
  pastReads: true,
  standing: {
    word: "Not merged yet",
    line: "Merging adds it to the merged code, beside the setup.",
    step: { does: "merge", label: "Merge" },
    moving: false,
    held: false,
    listed: true,
  },
  pointed: null,
  chip: false,
  messages: [],
};

export const designsScenes = {
  empty: scene({ ...base, list: NONE }),
  "system-none": scene({ ...base, list: NONE, system: { kind: "none" } }),
  "system-reading": scene({ ...base, list: NONE, system: { kind: "reading" } }),
  "system-open": scene({ ...base, list: NONE, systemOpen: true }),
  "on-system": scene({ ...base, wayIn: "start", systemStands: true }),
  several: scene(base),
  ninety: scene({
    ...base,
    list: {
      ...KNOWN,
      designs: Array.from({ length: 90 }, (_, at) =>
        summary(`app/design/look-${String(at + 1)}`, `Look ${String(at + 1)}`, 10 + at * 60),
      ),
    },
  }),
  new: scene({ ...base, wayIn: "start" }),
  elsewhere: scene({
    ...base,
    list: { ...KNOWN, designs: DESIGNS.slice(0, 2), elsewhere: [LEFT_BEHIND] },
  }),
  "one-open": scene({ ...base, open: CHECKOUT_PATH }),
  "on-its-way": scene({ ...base, onItsWay: { name: "Kiln days", from: "Ana" } }),
  alone: scene({ ...base, open: CHECKOUT_PATH, alone: true }),
  past: scene({
    ...base,
    open: CHECKOUT_PATH,
    looking: {
      shows: { state: SITTINGS[2]!, source: leftBy(CHECKOUT_PATH, SITTINGS[2]!.id) },
      next: null,
    },
  }),
  "past-reading": scene({
    ...base,
    open: CHECKOUT_PATH,
    looking: { shows: "now", next: { state: SITTINGS[2]! } },
  }),
  "past-unread": scene({ ...base, open: CHECKOUT_PATH, pastReads: false }),
  "history-reading": scene({ ...base, open: CHECKOUT_PATH, saved: { state: "reading" } }),
  "history-failed": scene({
    ...base,
    open: CHECKOUT_PATH,
    saved: { state: "failed", message: "The Mate didn't answer." },
  }),
  "history-none": scene({
    ...base,
    open: CHECKOUT_PATH,
    saved: { state: "known", sittings: [], last: [] },
  }),
  visitor: scene({ ...base, open: CHECKOUT_PATH, visitor: true }),
  "juno-draws": scene({ ...base, open: CHECKOUT_PATH, junoDraws: true }),
  deleted: scene({
    ...base,
    open: CHECKOUT_PATH,
    gone: { called: "Checkout", by: [DREW.dana], back: SITTINGS[2]!.id },
  }),
  "newer-than-draft": scene({
    ...base,
    open: CHECKOUT_PATH,
    standing: {
      word: "Newer than Draft #12",
      line: "Adding it sends the Draft back to review.",
      step: { does: "add-to-draft", label: "Add to Draft #12" },
      moving: false,
      held: false,
      listed: true,
    },
  }),
  "saving-long": scene({
    ...base,
    open: CHECKOUT_PATH,
    standing: {
      word: "Saving",
      line: null,
      step: null,
      moving: true,
      held: false,
      listed: true,
      saving: true,
    },
  }),
  chip: scene({ ...base, open: CHECKOUT_PATH, pointed: HERO, chip: true }),
  sent: scene({ ...base, open: CHECKOUT_PATH, messages: [sentMessage] }),
  at: scene({ ...base, open: CHECKOUT_PATH, at: "b" }),
  "away-stopped": scene({ ...base, open: CHECKOUT_PATH, away: { ...STOPPED, saved: "read" } }),
  "away-starting": scene({
    ...base,
    open: CHECKOUT_PATH,
    away: { words: "Juno is starting", press: null, saved: "read" },
  }),
  "away-updating": scene({
    ...base,
    open: CHECKOUT_PATH,
    away: { words: "Juno is updating", press: null, saved: "read" },
  }),
  "away-unreachable": scene({
    ...base,
    open: CHECKOUT_PATH,
    away: { words: "Reconnecting to Juno…", press: "Try now", saved: "read" },
  }),
  "away-back": scene({
    ...base,
    open: CHECKOUT_PATH,
    away: { ...STOPPED, saved: "read", back: true },
  }),
  reopened: scene({ ...base, open: CHECKOUT_PATH, reopened: true }),
  "away-reading": scene({ ...base, open: CHECKOUT_PATH, away: { ...STOPPED, saved: "reading" } }),
  "away-unsaved": scene({ ...base, open: CHECKOUT_PATH, away: { ...STOPPED, saved: "none" } }),
  "away-list": scene({ ...base, list: SAVED_LIST, away: { ...STOPPED, saved: "read" } }),
  "first-loading": scene({ ...base, list: SAVED_LIST, first: "loading" }),
  "first-coming": scene({ ...base, list: SAVED_LIST, first: "coming" }),
  "first-all": scene({ ...base, first: "all" }),
  "away-list-none": scene({
    ...base,
    list: { state: "reading" },
    away: { ...STOPPED, saved: "none" },
  }),
};
