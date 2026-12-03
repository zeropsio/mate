/**
 * Links inside a Mate's answer: a service's address (opens in the side panel), a named link to
 * one, a pasted address on the web, a named link to the web, and a change of the person's group
 * in the Mate's words and as a bare address (opens its review) — in a sentence, before a full
 * stop, and on a line of their own; and words that only look like an address (a path, a longer
 * word) beside a real one.
 *
 * Served by the dev server at `/design-links.html` (`?theme=dark`). Open it at 1786 × 1000; the
 * column is the conversation's (max-w-3xl) beside the owner's 435 px menu.
 *
 * Fixtures only. Nothing here ships — `design-links.html` is not `index.html`, and no route
 * imports this module.
 */
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { AppAddress } from "@t3tools/client-runtime/zerops";
import type { ZeropsOperation } from "@t3tools/client-runtime/zerops/model";
import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { changeUrl, parseChangeUrl } from "@t3tools/shared/hqChanges";
import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";

import ChatMarkdown from "~/components/ChatMarkdown";
import { ServiceBrowserScope } from "~/components/ServiceBrowserLink";
import { InlineButton } from "~/components/ui/button";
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
  answers: "serves",
  tab: "Draft · Mika",
  line: ["Draft", "Add a guestbook"],
  versionKey: undefined,
};
const emptyPreview: AppAddress = {
  ...draft,
  kind: "preview",
  place: "preview",
  answers: "empty",
  tab: "Preview · Mika",
  line: ["Preview", "nothing accepted yet"],
};

/** The organization's HQ, and change #7 of the group's site repository at it. */
const HQ = "https://hq.example.test";
const CHANGE = changeUrl(HQ, "group-1", "site", 7);
const threadRef = { environmentId: EnvironmentId.make("env-h"), threadId: ThreadId.make("t-h") };
const threadKey = scopedThreadKey(threadRef);
const contactChange = { appId: "group-1", repo: "web", number: 5 };
const handover = [
  {
    toolName: "zerops_workflow",
    input: { action: "describe-change" },
    status: "completed" as const,
    startedAt: minutesAgo(12),
    settledAt: minutesAgo(11),
    resultText: JSON.stringify({
      pullRequest: contactChange.number,
      pullRequestUrl: changeUrl(HQ, contactChange.appId, contactChange.repo, contactChange.number),
      draftUrls: [contactDraftAddress.url],
    }),
  },
];
const versions = [
  { number: 2, acceptedAt: minutesAgo(3) },
  { number: 1, acceptedAt: minutesAgo(7) },
].map((version) => ({
  ...version,
  head: "31fa5e93a809158eb315a08cd3820aa1b98c699b",
  title: "Add a contact page",
}));
const acceptedChanges = [{ ...contactChange, versions }];
const noAddresses: ReadonlyArray<AppAddress> = [];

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
  const addresses = initial
    ? [draft]
    : empty
      ? [emptyPreview]
      : live && loaded
        ? [contactDraftAddress]
        : noAddresses;
  const resolveDraftAddress = useDraftAddresses(
    threadRef,
    "group-1",
    addresses,
    freed ? acceptedChanges : undefined,
    live || freed ? handover : [],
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
          text={initial ? ANSWER : `See the [contact page](${url}).`}
          cwd={undefined}
        />
        {!initial && !freed ? (
          <div data-dev-server-card>
            <ZeropsOperationCard operation={serverOperation} devServerUrl={url} now={NOW} />
          </div>
        ) : null}
        {live && !loaded ? (
          <InlineButton onClick={() => setLoaded(true)}>Load address</InlineButton>
        ) : null}
        {site === undefined ? null : <p data-opened-site={site}>Opened {site}</p>}
        {active?.kind === "work" && active.work !== undefined && "number" in active.work ? (
          <p>
            Opened Work on {active.work.repository} #{active.work.number}
          </p>
        ) : null}
      </div>
    </ServiceBrowserScope>
  );
}

function Harness() {
  const state = new URLSearchParams(location.search).get("state") ?? "default";
  const [version, setVersion] = useState<number>();
  const openReview: OpenReview = (target, options) => {
    if (target.kind === "change" && target.number === contactChange.number)
      setVersion(options?.version);
  };
  return (
    <div className="flex min-h-screen bg-background text-foreground">
      <div className="w-[435px] shrink-0 border-e border-border bg-sidebar" />
      <ReviewContext value={openReview}>
        <div className="min-w-0 flex-1">
          <AddressAnswer state={state} />
          {version === undefined ? null : (
            <p className="mx-auto max-w-3xl px-8" data-opened-version={version}>
              Opened change #{contactChange.number}, version {version}
            </p>
          )}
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
