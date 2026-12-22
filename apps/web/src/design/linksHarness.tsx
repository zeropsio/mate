/**
 * Links inside a Mate's answer: a service's address (opens in the side panel), a named link to
 * one, a pasted address on the web, a named link to the web, and a change of the person's group
 * in the Mate's words and as a bare address (opens its review) — in a sentence, before a full
 * stop, and on a line of their own; and words that only look like an address (a path, a longer
 * word) beside a real one. `?state=change-tokens` names five changes by their tokens in one
 * sentence, in a list and in a heading, beside a plain line, in an answer's own type;
 * `?state=brought-over`, five changes brought over before the Preview existed; `?state=draft-page`, a
 * page of Draft #5 and the same page of Production, each link pressed opening that page (the
 * Draft in the one browser beside the chat, Production in a new tab).
 *
 * Served by the dev server at `/design-links.html` (`?theme=dark`). Open it at 1786 × 1000; the
 * column is the conversation's (max-w-3xl) beside the owner's 435 px menu, which a phone hides.
 *
 * Fixtures only. Nothing here ships — `design-links.html` is not `index.html`, and no route
 * imports this module.
 */
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { AppAddress } from "@t3tools/client-runtime/data/projections/place";
import type { ZeropsOperation } from "@t3tools/client-runtime/zerops/model";
import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { changeTokenFace } from "@t3tools/client-runtime/zerops/work/changeToken";
import { changeUrl, parseChangeUrl } from "@t3tools/shared/hqChanges";
import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";

import ChatMarkdown from "~/components/ChatMarkdown";
import { ServiceBrowserScope } from "~/components/ServiceBrowserLink";
import { InlineButton } from "~/components/ui/button";
import { ChangeTokenView } from "~/components/zerops/ChangeToken";
import { ZeropsOperationCard } from "~/components/zerops/ZeropsOperationCard";
import { useRightPanelStore } from "~/rightPanelStore";
import { ReviewContext, type OpenReview } from "~/zerops/review";
import { useDraftAddresses } from "~/zerops/useDraftAddresses";
import { contactDraftAddress, draftAddressUrl } from "./change-rows.fixtures";
import { NOW, minutesAgo } from "./time.fixtures";
import "../index.css";

const host = "webdev-1a2b-3000.prg1.zerops.app";
const draft: AppAddress = {
  key: host,
  host,
  url: `https://${host}`,
  kind: "draft",
  place: "draft",
  state: "live",
  answers: "serves",
  open: true,
  listed: true,
  tab: "Draft · Mika",
  line: ["Draft", "Add a guestbook"],
  versionKey: undefined,
};
const emptyPreview: AppAddress = {
  ...draft,
  kind: "preview",
  place: "preview",
  answers: "empty",
  open: false,
  tab: "Preview · Mika",
  line: ["Preview", "nothing accepted yet"],
};

/** The organization's HQ, and change #7 of the group's site repository at it. */
const HQ = "https://hq.example.test";
const CHANGE = changeUrl(HQ, "group-1", 7);
const threadRef = { environmentId: EnvironmentId.make("env-h"), threadId: ThreadId.make("t-h") };
const threadKey = scopedThreadKey(threadRef);
const contactChange = { appId: "group-1", number: 5 };
const handover = [
  {
    toolName: "zerops_workflow",
    input: { action: "describe-change" },
    status: "completed" as const,
    startedAt: minutesAgo(12),
    settledAt: minutesAgo(11),
    resultText: JSON.stringify({
      pullRequest: contactChange.number,
      pullRequestUrl: changeUrl(HQ, contactChange.appId, contactChange.number),
      draftUrls: [contactDraftAddress.url],
      draftCopies: [{ url: contactDraftAddress.url }],
    }),
  },
];
const noAddresses: ReadonlyArray<AppAddress> = [];
/** Draft #5 answering, and the application's Production, for links to a page of each. */
const servingDraft: AppAddress = { ...contactDraftAddress, open: true, answers: "serves" };
const production: AppAddress = {
  key: "sprig.example",
  host: "sprig.example",
  url: "https://sprig.example",
  kind: "production",
  place: "production",
  environmentId: "sprig-production",
  frontDoor: true,
  state: "live",
  answers: "unknown",
  open: true,
  listed: true,
  tab: "Live v1.8.0",
  line: ["Live", "v1.8.0"],
  versionKey: "v1.8.0",
};
const ORDERS = "/admin?view=orders#today";
const PAGES_ANSWER = `#5 lists today's orders on [its orders page](${servingDraft.url}${ORDERS}); Production keeps [the same page](${production.url}${ORDERS}) as before.`;
const drawsPublicSite = ({ kind }: { kind: string }) => kind === "browser";

const serverOperation: ZeropsOperation = {
  key: "op:dev-server",
  kind: "devServer",
  phase: "done",
  anchorAt: minutesAgo(12),
  anchorActivityId: "dev-server",
  settledAt: minutesAgo(11),
  turnId: null,
  subject: "appdev",
  kicker: "Dev server",
  voice: "Starting the dev server.",
  voiceSource: "mate",
  statusWord: "Running",
  steps: [],
  links: [],
  callIds: ["dev-server"],
  hasResult: true,
};

/** A change opened in the app, as the conversation's own resolver would (`useOpenZeropsChange`). */
const openChange = (href: string) =>
  parseChangeUrl(href, HQ) === null ? null : () => console.info("open change", href);

const ANSWER = [
  `The guestbook is live on the dev service: https://${host}/app. I added an entry through the form and it listed it at once.`,
  "",
  `Open [the guestbook on webdev](https://${host}/) to try it; the form posts to https://${host}/entries, which answers 201.`,
  "",
  "It follows the pattern in https://github.com/zeropsio/recipes/blob/main/nodejs.md, and the [Zerops docs](https://docs.zerops.io/nodejs/overview) explain the ports.",
  "",
  "The site's files are in /var/www. The server runs as www-data, and www.example.com still points elsewhere.",
  "",
  "Your app is github.com/zeropsio/recipes, so I build it from there (its README.md says how).",
  "",
  `The changes are in the [site change](${CHANGE}), with screenshots in its description; it is at ${CHANGE}.`,
  "",
  `- dev: https://${host}/`,
  "- docs: https://docs.zerops.io/",
].join("\n");

function AddressAnswer({ state }: { state: string }) {
  const [loaded, setLoaded] = useState(false);
  const live = state === "live-draft";
  const freed = state === "freed-draft";
  const empty = state === "empty-preview";
  const initial = state === "default";
  const pages = state === "draft-page";
  const addresses = pages
    ? [servingDraft, production]
    : initial
      ? [draft]
      : empty
        ? [emptyPreview]
        : live && loaded
          ? [contactDraftAddress]
          : noAddresses;
  const resolveDraftAddress = useDraftAddresses(
    threadRef,
    "group-1",
    drawsPublicSite,
    addresses,
    live || freed || pages ? handover : [],
  );
  const panels = useRightPanelStore((store) => store.byThreadKey[threadKey]);
  const active = panels?.surfaces.find((surface) => surface.id === panels.activeSurfaceId);
  const site = active?.kind === "browser" && "url" in active ? active.url : undefined;
  const url = empty ? draft.url : live || freed ? draftAddressUrl : `https://${host}/app`;
  return (
    <ServiceBrowserScope
      threadRef={threadRef}
      addresses={addresses}
      resolveAppLink={openChange}
      resolveDraftAddress={resolveDraftAddress}
      className="min-w-0 flex-1 px-8 py-10"
    >
      <div className="mx-auto w-full max-w-3xl space-y-4" data-links-harness={state}>
        <ChatMarkdown
          variant="answer"
          text={initial ? ANSWER : pages ? PAGES_ANSWER : `See the [contact page](${url}).`}
          cwd={undefined}
        />
        {!initial && !freed && !pages ? (
          <div data-dev-server-card>
            <ZeropsOperationCard operation={serverOperation} devServerUrl={url} now={NOW} />
          </div>
        ) : null}
        {live && !loaded ? (
          <InlineButton onClick={() => setLoaded(true)}>Load address</InlineButton>
        ) : null}
        {site === undefined ? null : <p data-opened-site={site}>Opened {site}</p>}
      </div>
    </ServiceBrowserScope>
  );
}

/** Five open changes at their stops, as a Mate's answer names them. */
const tokens = [
  changeTokenFace(
    45,
    { state: "making", title: "Make the call button follow the pointer" },
    undefined,
  ),
  changeTokenFace(46, { state: "checked", title: "Markdown timing in long answers" }, undefined),
  changeTokenFace(42, { state: "merged", title: "Guestbook entries keep their order" }, undefined),
  changeTokenFace(43, { state: "notStarted", title: "Contact page" }, undefined),
  changeTokenFace(44, { state: "live", title: "Footer links open in a new tab" }, undefined),
].map((face) => (
  <ChangeTokenView
    face={face}
    key={face.number}
    onClick={() => console.info("open change", face.number)}
  />
));

/** The tokens in an answer's prose; the markup is ChatMarkdown's, so its stylesheet applies. */
function TokensAnswer() {
  return (
    <div className="min-w-0 flex-1 px-8 py-10">
      <div className="chat-markdown mx-auto w-full max-w-3xl" data-variant="answer">
        <p>A plain line of the answer, with no token in it, for the line's own height.</p>
        <p>
          The Preview now runs all five of your open changes ({tokens[0]}, {tokens[1]}, {tokens[2]},{" "}
          {tokens[3]}, {tokens[4]}) on top of today’s merged code.
        </p>
        <ul>
          <li>{tokens[0]} moves the button with the pointer.</li>
          <li>Then {tokens[2]}, which is already merged.</li>
        </ul>
        <h3>What {tokens[1]} changes</h3>
        <p>It times each block once the answer settles.</p>
      </div>
    </div>
  );
}

/**
 * Five changes brought over before the Preview existed, as a Mate's answer names them: HQ's Work
 * lists each one's Preview failed (its standing is rebuild-failed), while each card stands it In
 * review, not on the Preview yet; the token wears the card's verdict.
 */
const broughtOver = [
  [42, "Each plant shows its own watering note"],
  [43, "Orders keep their gift message"],
  [44, "Bring the cart's totals together"],
  [45, "The checkout test survives a slow network"],
  [46, "The stock test holds on a busy build"],
].map(([number, title]) => {
  const work = { state: "checked", title: String(title), failed: ["preview"] } as const;
  const face = changeTokenFace(Number(number), work, { stop: 2, tone: "busy" });
  return (
    <ChangeTokenView
      face={face}
      key={face.number}
      onClick={() => console.info("open change", face.number)}
    />
  );
});

function BroughtOverAnswer() {
  return (
    <div className="min-w-0 flex-1 px-8 py-10">
      <div className="chat-markdown mx-auto w-full max-w-3xl" data-variant="answer">
        <p>
          Five changes wait for their Accept: {broughtOver[0]}, {broughtOver[1]}, {broughtOver[2]},{" "}
          {broughtOver[3]} and {broughtOver[4]}. They were made before the Preview existed.
        </p>
      </div>
    </div>
  );
}

/**
 * A setup Draft folded into the next, as its Mate's answer names both: #4, still open and held by
 * #5 (`heldBy`), wears #5's stop and says where its work goes on; a press leads to its own card.
 */
const holder = changeTokenFace(
  5,
  { state: "making", title: "Weather dashboard" },
  { stop: 1, tone: "busy" },
);
const foldedTokens = [
  changeTokenFace(4, { state: "making", title: "Set up development in Mate" }, undefined, {
    fold: { into: 5 },
    holder,
  }),
  holder,
].map((face) => (
  <ChangeTokenView
    face={face}
    key={face.number}
    onClick={() => console.info("open change", face.into ?? face.number)}
    titled={false}
  />
));

function FoldedAnswer() {
  return (
    <div className="min-w-0 flex-1 px-8 py-10">
      <div className="chat-markdown mx-auto w-full max-w-3xl" data-variant="answer">
        <p>
          {foldedTokens[1]} includes the earlier setup change {foldedTokens[0]}, so you review and
          accept them together.
        </p>
      </div>
    </div>
  );
}

/**
 * A change another one's landing carried, as its Mate's answer names both: #7 went out merged with
 * #8, wears #8's stop, says so and leads there.
 */
const carrier = changeTokenFace(8, { state: "merged", title: "Weather alerts" }, undefined);
const carriedTokens = [
  changeTokenFace(7, { state: "ended", title: "Alert colours" }, undefined, {
    fold: { into: 8, carried: true },
    holder: carrier,
  }),
  carrier,
].map((face) => (
  <ChangeTokenView
    face={face}
    key={face.number}
    onClick={() => console.info("open change", face.into ?? face.number)}
    titled={false}
  />
));

function CarriedAnswer() {
  return (
    <div className="min-w-0 flex-1 px-8 py-10">
      <div className="chat-markdown mx-auto w-full max-w-3xl" data-variant="answer">
        <p>
          {carriedTokens[1]} was built on {carriedTokens[0]}, so merging it merged both.
        </p>
      </div>
    </div>
  );
}

function Harness() {
  const state = new URLSearchParams(location.search).get("state") ?? "default";
  const [opened, setOpened] = useState(false);
  const openReview: OpenReview = (target) => {
    if (target.kind === "change" && target.number === contactChange.number) setOpened(true);
  };
  return (
    <div className="flex min-h-screen bg-background text-foreground">
      <div className="hidden w-[435px] shrink-0 border-e border-border bg-sidebar md:block" />
      <ReviewContext value={openReview}>
        <div className="min-w-0 flex-1">
          {state === "change-tokens" ? (
            <TokensAnswer />
          ) : state === "brought-over" ? (
            <BroughtOverAnswer />
          ) : state === "folded" ? (
            <FoldedAnswer />
          ) : state === "carried" ? (
            <CarriedAnswer />
          ) : (
            <AddressAnswer state={state} />
          )}
          {opened ? (
            <p className="mx-auto max-w-3xl px-8" data-opened-change={contactChange.number}>
              Opened change #{contactChange.number}
            </p>
          ) : null}
        </div>
      </ReviewContext>
    </div>
  );
}

createRoot(document.getElementById("design")!).render(
  <StrictMode>
    <Harness />
  </StrictMode>,
);
