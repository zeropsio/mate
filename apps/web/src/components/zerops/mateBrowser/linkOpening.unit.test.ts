import type { AppAddress } from "@t3tools/client-runtime/data/projections/place";
import { expect, it } from "vite-plus/test";

import { browserView } from "./mateBrowser.logic";
import { linkOpening } from "./linkOpening";

const acquiredAt = "2026-12-17T10:00:00Z";
const draft: AppAddress = {
  key: "apppool-9abc.sprig.example",
  host: "apppool-9abc.sprig.example",
  url: "https://apppool-9abc.sprig.example",
  kind: "draft",
  place: "draft",
  change: { number: 8, acquiredAt },
  state: "live",
  answers: "serves",
  open: true,
  listed: true,
  tab: "Draft #8",
  line: ["Draft", "A contact page", "#8", "temporary"],
  versionKey: undefined,
};
const production: AppAddress = {
  key: "sprig.example",
  host: "sprig.example",
  url: "https://sprig.example",
  place: "production",
  kind: "production",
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
const addresses = [draft, production];
const page = "/admin?view=orders#today";

// witness: apps/web/src/components/zerops/mateBrowser/linkOpening.ts | return { kind: "browser", place, url, ...(copy === undefined ? {} : { copy }) }; → return { kind: "browser", place, url: place.url, ...(copy === undefined ? {} : { copy }) };
it("MB-DRAFTPATH: A chat link to a page of a Draft opens the one browser at that page, its query and fragment kept, naming the copy it served; breaks: the Draft opens at its root, or in a pane of its own", () => {
  expect(linkOpening(addresses, `${draft.url}${page}`)).toEqual({
    kind: "browser",
    place: draft,
    url: `${draft.url}${page}`,
    copy: { number: 8, acquiredAt },
  });
});

// witness: apps/web/src/components/zerops/mateBrowser/linkOpening.ts | if (!browserShows(addresses, url)) return { kind: "new-tab", place, url }; → if (!browserShows(addresses, url)) return { kind: "new-tab", place, url: place.url };
it("MB-PRODTAB: A chat link to a page of Production opens a new tab at that page, never the browser beside the chat; a link to no address of the application is an ordinary link; breaks: Production opens framed, or at its root", () => {
  expect(linkOpening(addresses, `${production.url}${page}`)).toEqual({
    kind: "new-tab",
    place: production,
    url: `${production.url}${page}`,
  });
  expect(linkOpening(addresses, `https://elsewhere.example${page}`)).toBeUndefined();
});

// witness: apps/web/src/components/zerops/mateBrowser/mateBrowser.logic.ts | if (explicit !== undefined && copy !== undefined && !servesCopy(explicit, copy)) → if (explicit !== undefined && copy !== undefined && false)
it("MB-COPYMOVED: The browser opened on a Draft's copy shows it while its host serves that copy, and says the Draft no longer runs there once the host serves another change or the same change anew; breaks: a tab opened on #8 shows #9's Draft after the host is leased again", () => {
  const copy = { number: 8, acquiredAt };
  expect(browserView([draft], draft.host, "ready", { kind: "application" }, copy)).toEqual({
    kind: "target",
    target: draft,
  });
  const nine = { ...draft, change: { number: 9, acquiredAt: "2026-12-17T11:00:00Z" } };
  const anew = { ...draft, change: { number: 8, acquiredAt: "2026-12-17T11:00:00Z" } };
  for (const now of [nine, anew])
    expect(browserView([now], draft.host, "ready", { kind: "application" }, copy)).toEqual({
      kind: "closed-address",
      message: "Draft #8 no longer runs here.",
    });
});
