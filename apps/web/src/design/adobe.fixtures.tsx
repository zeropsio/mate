/**
 * Every Adobe surface of a conversation over made-up data: a Mate's picture asks (a design, a
 * picture from words, pictures to edit) in each state, what the person sends back and what the
 * Mate does with it, the Adobe Express tab beside the conversation, and a design the agent made
 * linked in its answer. The pictures are drawn (`adobe-pictures/`), and the Mate's are read from
 * the drawings as a Mate's would be from its container (`FlowEvidence.pictures`).
 *
 * Its Adobe Express needs `VITE_ADOBE_EXPRESS_CLIENT_ID` on the dev server: without Adobe's key no
 * way into Adobe Express shows, as in a build without it.
 */
import { EnvironmentId, MessageId, ThreadId } from "@t3tools/contracts";
import type { ComponentProps } from "react";

import { PictureAskContext, usePictureAsks } from "~/components/ask/PictureAsk";
import { ConversationTranscript } from "~/components/chat/ConversationTranscript";
import { ExpressPanel } from "~/components/express/ExpressPanel";
import { RightPanelPage } from "~/components/RightPanelPage";
import { RightPanelTabs } from "~/components/RightPanelTabs";
import { AppLinkContext } from "~/components/ServiceBrowserLink";
import type { TimelineEntry } from "~/session-logic";
import type { ChatImageAttachment, ChatMessage } from "~/types";

import { ADOBE_DRAWINGS as DRAWN } from "./adobe-pictures.fixtures";
import type { EvidenceFixture, FlowEvidence } from "./mount";
import { withRunCards } from "./mount";

const MATE = "Juno";
const environmentId = EnvironmentId.make("design-adobe");
const threadId = ThreadId.make("design-adobe");
const ignore = () => undefined;

/** A drawing as the address a sent picture's preview has. */
const drawn = (svg: string) => `data:image/svg+xml,${encodeURIComponent(svg)}`;

/** The Mate's files its asks name, and the pictures the person sent, as their drawings. */
const PICTURES = {
  "/var/www/appdev/.mate/shots/guestbook.png": DRAWN.guestbookPage,
  "/var/www/appdev/public/about.jpg": DRAWN.about,
  "/var/www/appdev/public/products/mug.jpg": DRAWN.mug,
  "/var/www/appdev/public/products/tote.jpg": DRAWN.tote,
  "/var/www/appdev/public/products/cap.jpg": DRAWN.cap,
  "sent-og": DRAWN.guestbookOg,
  "sent-hero": DRAWN.hero,
  "sent-mug": DRAWN.mugCutout,
  "sent-tote": DRAWN.toteCutout,
  "sent-cap": DRAWN.capCutout,
} as const;

// ── The asks, as a Mate writes them, and the keys their fences give them (`askKeyOf`) ─────────

const DESIGN = JSON.stringify({
  do: "design",
  title: "Design the guestbook link preview",
  why: "A shared link to the guestbook shows no picture, so it reads as a bare address.",
  for: "public/og.png",
  templates: "blog banner guestbook",
  size: "link-preview",
  startWith: "/var/www/appdev/.mate/shots/guestbook.png",
  words: "Guestbook\nLeave a note. Read the others.",
});
const DESIGN_KEY = "1mnmd17";
const GENERATE = JSON.stringify({
  do: "generate",
  title: "Make the homepage hero",
  why: "The homepage opens on an empty grey box where its picture should be.",
  for: "public/images/hero.jpg",
  prompt:
    "A small garden café at golden hour, a white cottage with a red roof among green hills, warm light, calm, no people, no text",
  shape: "widescreen",
  styleLike: "/var/www/appdev/public/about.jpg",
});
const GENERATE_KEY = "rshsnb";
const EDIT = JSON.stringify({
  do: "edit",
  title: "Cut out the product photos",
  why: "The shop's cards sit on white, and these three still carry their table.",
  for: "public/products/",
  tool: "remove-background",
  pictures: [
    "/var/www/appdev/public/products/mug.jpg",
    "/var/www/appdev/public/products/tote.jpg",
    "/var/www/appdev/public/products/cap.jpg",
  ],
});
const EDIT_KEY = "1xxc9l1";

// ── The conversation ──────────────────────────────────────────────────────────────────────────

const said = (
  id: string,
  minute: number,
  role: ChatMessage["role"],
  text: string,
  attachments?: ReadonlyArray<ChatImageAttachment>,
): ChatMessage => {
  const at = `2026-12-13T11:${String(minute).padStart(2, "0")}:00.000Z`;
  return {
    id: MessageId.make(id),
    role,
    text,
    turnId: null,
    createdAt: at,
    updatedAt: at,
    streaming: false,
    ...(attachments === undefined ? {} : { attachments }),
  };
};
/** A picture the person sent for an ask's step, named as an answer is (`pictureAnswerName`). */
const sent = (
  id: keyof typeof PICTURES,
  name: string,
  url: string,
  size: { readonly width: number; readonly height: number },
): ChatImageAttachment => ({
  type: "image",
  id,
  name,
  mimeType: "image/png",
  sizeBytes: 182_000,
  ...size,
  previewUrl: url,
});
const asking = (id: string, minute: number, words: string, code: string) =>
  said(id, minute, "assistant", `${words}\n\n\`\`\`picture-ask\n${code}\n\`\`\``);

const designAsked = [
  said(
    "ask-og",
    10,
    "user",
    "Our guestbook has no link preview picture, so a shared link shows nothing. Set it up for me to design in Adobe Express.",
  ),
  asking(
    "og-card",
    11,
    "Here it is, set up for the link preview’s size, with the page to start from.",
    DESIGN,
  ),
];
const designSent = [
  ...designAsked,
  said(
    "og-sent",
    14,
    "user",
    "Here's the design for “Design the guestbook link preview” from Adobe Express.",
    [
      sent(
        "sent-og",
        `ask-${DESIGN_KEY}-0-adobe-express-1765624000000.png`,
        drawn(DRAWN.guestbookOg),
        {
          width: 1200,
          height: 630,
        },
      ),
    ],
  ),
  said(
    "og-done",
    16,
    "assistant",
    `Your design is now the guestbook’s link preview: \`public/og.png\`, with \`og:image\` and \`twitter:image\` pointing at it. I checked both on the dev site; Draft #41 carries it.`,
  ),
];
const designPassed = [
  ...designAsked,
  said(
    "og-other",
    13,
    "user",
    "Actually, let's do that later. Can you fix the date format on entries first?",
  ),
  said(
    "og-other-done",
    15,
    "assistant",
    "Entries now say “2 days ago” up to a week, then the date.",
  ),
];

const generateAsked = [
  said(
    "ask-hero",
    20,
    "user",
    "The homepage hero is still an empty box. Can you get a picture there?",
  ),
  asking(
    "hero-card",
    21,
    "Firefly can draw it from these words, in the about page’s look.",
    GENERATE,
  ),
];
const generateSent = [
  ...generateAsked,
  said(
    "hero-sent",
    24,
    "user",
    "Here's the picture for “Make the homepage hero” from Adobe Express.",
    [
      sent(
        "sent-hero",
        `ask-${GENERATE_KEY}-0-adobe-express-1765624100000.png`,
        drawn(DRAWN.hero),
        {
          width: 1344,
          height: 768,
        },
      ),
    ],
  ),
  said(
    "hero-done",
    26,
    "assistant",
    "The hero is in place, with a 768 px and a 1344 px size so phones load the small one.",
  ),
];

const editAsked = [
  said(
    "ask-cut",
    30,
    "user",
    "The product cards look messy. Can the photos sit on white like the rest?",
  ),
  asking("cut-card", 31, "Adobe can take the table out of each; one press per photo.", EDIT),
];
const CUTOUTS = [
  { id: "sent-mug", name: "mug", url: drawn(DRAWN.mugCutout) },
  { id: "sent-tote", name: "tote", url: drawn(DRAWN.toteCutout) },
  { id: "sent-cap", name: "cap", url: drawn(DRAWN.capCutout) },
] as const;
const editSent = (steps: number) => [
  ...editAsked,
  ...CUTOUTS.slice(0, steps).map(({ id, name, url }, step) =>
    said(
      `cut-sent-${step}`,
      33 + step,
      "user",
      `Here's ${name}.jpg from Adobe Express, edited: remove background (${step + 1} of 3).`,
      [sent(id, `ask-${EDIT_KEY}-${step}-${name}.png`, url, { width: 1000, height: 1000 })],
    ),
  ),
];

const DESIGN_URL =
  "https://new.express.adobe.com/id/urn:aaid:sc:EU:4f2b8c1e-7a90-4d3b-9e61-2c5d8a7f3b10";
const linked = [
  said("ask-flyer", 40, "user", "Make a flyer for Saturday's open garden, from our colours."),
  said(
    "flyer-done",
    42,
    "assistant",
    `I made it in Adobe Express from the guestbook’s green and yellow: [Open garden flyer](${DESIGN_URL}). Change anything there; save it and I’ll put it on the events page.`,
  ),
];

type ExpressHistory = ComponentProps<typeof ExpressPanel>["history"];
const history: ExpressHistory = [
  {
    kind: "picture",
    key: "sent-og",
    name: "adobe-express-1765624000000.png",
    picture: { _tag: "attachment", attachmentId: "sent-og" },
    original: undefined,
    documentId: "urn:aaid:sc:EU:9d0e1f2a-3b4c-4d5e-8f60-718293a4b5c6",
  },
  {
    kind: "design",
    key: "flyer",
    documentId: "urn:aaid:sc:EU:4f2b8c1e-7a90-4d3b-9e61-2c5d8a7f3b10",
    words: "Open garden flyer",
  },
  {
    kind: "picture",
    key: "sent-hero",
    name: "adobe-express-1765624100000.png",
    picture: { _tag: "attachment", attachmentId: "sent-hero" },
    original: undefined,
    documentId: undefined,
  },
];

// ── The scene ─────────────────────────────────────────────────────────────────────────────────

const Transcript = withRunCards(ConversationTranscript, (props) => props.timeline.timeline);

const transcriptOf = (
  messages: ReadonlyArray<ChatMessage>,
): ComponentProps<typeof ConversationTranscript> => ({
  timeline: {
    open: `${environmentId}:${threadId}`,
    crewTimeline: null,
    timeline: {
      listRef: { current: null },
      timelineEntries: messages.map((message): TimelineEntry => ({
        id: message.id,
        kind: "message",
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

/** Every link a Mate's words hold opens in the app: an Adobe Express design's in its tab. */
const openInApp = () => ignore;

/** The pages a Mate's conversation offers, the Adobe Express tab among them. */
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
  express: "available",
  design: "hidden",
  change: "available",
  draft: "available",
  task: "available",
} as const;

export interface AdobeScene {
  readonly messages: ReadonlyArray<ChatMessage>;
  /** The Adobe Express tab open beside the conversation, holding what the conversation made. */
  readonly panel?: ExpressHistory;
}

/** The menu's room, the conversation, and the side panel where it is open, at the owner's size. */
export function AdobeSceneView({ messages, panel }: AdobeScene) {
  const asks = usePictureAsks(messages);
  return (
    <AppLinkContext value={openInApp}>
      <PictureAskContext value={{ ...asks, answer: ignore, mate: MATE }}>
        <div className="flex h-dvh bg-background text-foreground">
          <div className="shrink-0 border-e border-border bg-sidebar" style={{ width: 435 }} />
          <div className="flex min-w-0 flex-1 flex-col px-3 pt-3 sm:px-5 sm:pt-4">
            <Transcript {...transcriptOf(messages)} />
          </div>
          {panel === undefined ? null : (
            <RightPanelTabs
              activeSurfaceId="express"
              availability={AVAILABILITY}
              defaultWidth={540}
              liveAgentCount={0}
              maximized={false}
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
              surfaces={[
                { id: "files", kind: "files" },
                { id: "express", kind: "express" },
              ]}
              terminalLabelsById={new Map()}
              widthStorageKey="mate:design-adobe:panel-width"
            >
              <RightPanelPage kind="express">
                <ExpressPanel
                  environmentId={environmentId}
                  history={panel}
                  mate={MATE}
                  onAnswer={ignore}
                  onAttach={ignore}
                  threadId={threadId}
                />
              </RightPanelPage>
            </RightPanelTabs>
          )}
        </div>
      </PictureAskContext>
    </AppLinkContext>
  );
}

const viewer: FlowEvidence["viewer"] = { user: null, activeOrganization: null };

/** A scene on the conversation's route, the person's Labs switch for Adobe Express as given. */
const scene = (
  props: AdobeScene,
  options: { readonly express?: boolean; readonly working?: string } = {},
): EvidenceFixture<AdobeScene> => ({
  kind: "evidence",
  props,
  route: { path: "/conversation", entry: "/conversation" },
  evidence: {
    viewer,
    pictures: PICTURES,
    clientSettings: { adobeExpressPanel: options.express ?? true },
    ...(options.working === undefined ? {} : { expressWorking: { key: options.working, step: 0 } }),
  },
});

export const adobeScenes = {
  "design-waiting": scene({ messages: designAsked }),
  "design-working": scene({ messages: designAsked }, { working: DESIGN_KEY }),
  "design-sent": scene({ messages: designSent }),
  "design-passed": scene({ messages: designPassed }),
  "design-no-express": scene({ messages: designAsked }, { express: false }),
  "generate-waiting": scene({ messages: generateAsked }),
  "generate-sent": scene({ messages: generateSent }),
  "edit-waiting": scene({ messages: editSent(0) }),
  "edit-partway": scene({ messages: editSent(1) }),
  "edit-sent": scene({ messages: editSent(3) }),
  "panel-start": scene({ messages: designAsked, panel: [] }),
  "panel-history": scene({ messages: designSent, panel: history }),
  "design-link": scene({ messages: linked }),
};
