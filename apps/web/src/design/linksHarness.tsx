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
import type { ZeropsTopologyService } from "@t3tools/client-runtime/zerops/topology";
import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { changeUrl, parseChangeUrl } from "@t3tools/shared/hqChanges";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import ChatMarkdown from "~/components/ChatMarkdown";
import { ServiceBrowserScope } from "~/components/ServiceBrowserLink";
import { draftAddressUrl, previewAddressUrl } from "./change-rows.fixtures";
import "../index.css";

const host = "webdev-1a2b-3000.prg1.zerops.app";
const services: ZeropsTopologyService[] = [
  {
    hostname: "webdev",
    serviceId: "webdev",
    type: "nodejs@22",
    status: "ACTIVE",
    group: "runtimes",
    transient: false,
    ports: [],
    routes: [{ url: `https://${host}`, host, port: 3000 }],
  },
];

/** The organization's HQ, and change #7 of the group's site repository at it. */
const HQ = "https://hq.example.test";
const CHANGE = changeUrl(HQ, "group-1", "site", 7);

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

function Harness() {
  const movedDraft = new URLSearchParams(location.search).get("state") === "moved-draft";
  return (
    <div className="flex min-h-screen bg-background text-foreground">
      <div className="w-[435px] shrink-0 border-e border-border bg-sidebar" />
      <ServiceBrowserScope
        threadRef={{ environmentId: EnvironmentId.make("env-h"), threadId: ThreadId.make("t-h") }}
        services={services}
        resolveAppLink={openChange}
        resolveDraftAddress={(url) =>
          movedDraft && url === draftAddressUrl
            ? { href: previewAddressUrl, role: "preview", open: () => {} }
            : null
        }
        className="min-w-0 flex-1 px-8 py-10"
      >
        <div className="mx-auto w-full max-w-3xl" data-links-harness="answer">
          <ChatMarkdown
            variant="answer"
            text={movedDraft ? `See the [deployed page](${draftAddressUrl}).` : ANSWER}
            cwd={undefined}
          />
        </div>
      </ServiceBrowserScope>
    </div>
  );
}

createRoot(document.getElementById("design")!).render(
  <StrictMode>
    <Harness />
  </StrictMode>,
);
