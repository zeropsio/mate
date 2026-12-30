// @vitest-environment happy-dom

import { placeAddressLines } from "@t3tools/client-runtime/data";
import type { AppAddress, VersionsFrom } from "@t3tools/client-runtime/data/projections/place";
import { scopeThreadRef, scopedThreadKey } from "@t3tools/client-runtime/environment";
import {
  pooledDraftRead,
  previewStageRead,
} from "@t3tools/client-runtime/zerops/__fixtures__/addressFacts";
import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { act, createElement, Fragment, type ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vite-plus/test";

import { legacyStateElement } from "~/design/mount";
import { useRightPanelStore } from "~/rightPanelStore";
import { useBrowserOverApp } from "~/zerops/browserOverApp";
import { takePressedAddress } from "~/zerops/pressedAddress";
import { FollowingBrowser, MateBrowser } from "./MateBrowser";
import { PanelBrowser } from "./PanelBrowser";
import { BrowserOverAppHost } from "./BrowserOverAppHost";

import { framedPlace } from "@t3tools/client-runtime/zerops/addressFirst";
import { previewFrameNavigation } from "~/zerops/previewFrame";
import {
  BROWSER_BUILDING_WORDS,
  browserBuilding,
  browserShows,
  browserVersions,
  browserView,
  shownPage,
  tabCopy,
  deviceWidthsFor,
  previewWakeView,
  wakeElapsed,
} from "./mateBrowser.logic";
import { copyStartView } from "../addresses/partMark.logic";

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
/** Stage's addresses; its front door's is the one people open (`frontDoor`), its API's is not. */
const stageAddress: AppAddress = {
  key: "stage.sprig.example",
  host: "stage.sprig.example",
  url: "https://stage.sprig.example",
  place: "stage",
  kind: "stage",
  environmentId: "sprig-stage",
  state: "live",
  answers: "unknown",
  open: true,
  listed: true,
  tab: "Merged · stage.sprig.example",
  line: ["Merged", "Add a guestbook"],
  versionKey: "0ca11ab",
};
const stage: AppAddress = { ...stageAddress, frontDoor: true };
const stageApi: AppAddress = {
  ...stageAddress,
  key: "api-stage.sprig.example",
  host: "api-stage.sprig.example",
  url: "https://api-stage.sprig.example",
  tab: "Merged · api-stage.sprig.example",
};
const addresses = [production, stage, stageApi];
const application = { kind: "application" } satisfies VersionsFrom;

const lease = pooledDraftRead.value;
const poolUrl = lease.devServers![0]!.url!;
const poolHost = new URL(poolUrl).hostname;
const draft: AppAddress = {
  key: poolHost,
  host: poolHost,
  url: poolUrl,
  kind: "draft",
  place: "draft",
  change: { number: 4, acquiredAt: lease.acquiredAt!, part: previewStageRead.placement.part },
  state: "live",
  answers: "serves",
  open: true,
  listed: true,
  tab: "Draft #4",
  line: ["Draft", "#4"],
  versionKey: undefined,
};
const nextLease = {
  ...draft,
  change: { ...draft.change, number: 5, acquiredAt: "2026-12-01T18:00:00Z" },
  tab: "Draft #5",
  line: ["Draft", "#5"],
};

async function showBrowser(
  browser: ReactElement,
  press?: (container: HTMLElement) => Promise<void>,
) {
  const flag = Object.getOwnPropertyDescriptor(globalThis, "IS_REACT_ACT_ENVIRONMENT");
  Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", {
    configurable: true,
    value: true,
  });
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  try {
    await act(() => root.render(browser));
    await press?.(container);
  } finally {
    await act(() => root.unmount());
    container.remove();
    if (flag) Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", flag);
    else Reflect.deleteProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT");
  }
}

async function switchToDraft(container: HTMLElement) {
  const menu = container.querySelector<HTMLButtonElement>('[aria-haspopup="menu"]')!;
  await act(() => menu.click());
  const item = document.querySelector<HTMLElement>('[data-mate-bar-version="draft"]')!;
  await act(() => item.click());
}

// witness: apps/web/src/zerops/browserOverApp.ts | set({ shown: { groupId, ...destination } }); → set({ shown: { groupId, url: destination.url } });
it("MB-FULLCOPY: If a pool reassigns the host after a full-screen switch, the browser follows the Draft the person chose.", async () => {
  const { open, close } = useBrowserOverApp.getState();
  open("sprig", stage.url);
  try {
    await showBrowser(
      createElement(MateBrowser, {
        addresses: [stage, draft],
        read: "ready",
        from: application,
        groupId: "sprig",
        url: stage.url,
        frameRefusal: "X-Frame-Options: SAMEORIGIN",
        onClose: close,
        onShow: (destination) => open("sprig", destination),
      }),
      switchToDraft,
    );
    const shown = useBrowserOverApp.getState().shown!;
    const closed = { kind: "closed" } as const;
    const view = (address: AppAddress, follow?: typeof closed) => {
      const list = [stage, address];
      return browserView(list, shown.url, "ready", application, tabCopy(shown, list), follow);
    };
    expect(view(draft, closed)).toEqual({ kind: "target", target: draft });
    expect(view(nextLease, closed)).toEqual({ kind: "draft-away", number: 4, where: "closed" });
    expect(view(nextLease)).toEqual({ kind: "reading" });
    expect(shown).toMatchObject({ url: poolUrl, copy: draft.change });
    open("sprig", stage.url);
    expect(useBrowserOverApp.getState().shown).toEqual({ groupId: "sprig", url: stage.url });
  } finally {
    close();
  }
});

// witness: apps/web/src/zerops/browserOverApp.ts | { shown: { ...shown, copy } } → { shown: { ...shown } }
it("MB-WINDOWCOPY: A full-screen link keeps the first Draft that serves its page when the addresses arrive after the press.", async () => {
  const { open, close, keepCopy } = useBrowserOverApp.getState();
  open("sprig", poolUrl + "/orders");
  try {
    const shown = useBrowserOverApp.getState().shown!;
    await showBrowser(
      createElement(FollowingBrowser, {
        tab: shown,
        addresses: [draft],
        read: "ready",
        from: application,
        groupId: shown.groupId,
        frameRefusal: "X-Frame-Options: SAMEORIGIN",
        onClose: close,
        onShow: (destination) => open(shown.groupId, destination),
        keepCopy: (_, copy) => keepCopy(shown, copy),
      }),
    );
    const tab = useBrowserOverApp.getState().shown!;
    expect(tabCopy(tab, [nextLease])).toEqual(draft.change);
    expect(takePressedAddress(poolHost)).toBe(false);
  } finally {
    close();
  }
});

// witness: apps/web/src/components/zerops/mateBrowser/PanelBrowser.tsx | openSite(threadRef, url, copy) → openSite(threadRef, url)
it("MB-PANELCOPY: A panel switch keeps the chosen Draft even if the pool reassigns its host before the next render.", async () => {
  const threadRef = scopeThreadRef(EnvironmentId.make("mate"), ThreadId.make("conversation"));
  const panel = useRightPanelStore.getState();
  panel.openSite(threadRef, stage.url);
  const surfaces = () =>
    useRightPanelStore.getState().byThreadKey[scopedThreadKey(threadRef)]!.surfaces;
  try {
    await showBrowser(
      createElement(PanelBrowser, {
        threadRef,
        surfaces: surfaces(),
        activeSurfaceId: "browser",
        addresses: [draft],
        read: "ready",
        from: { kind: "conversation", mateProjectId: previewStageRead.project.id },
        groupId: "sprig",
      }),
      switchToDraft,
    );
    const tab = surfaces().find((surface) => surface.kind === "browser")!;
    expect(tabCopy(tab, [nextLease])).toEqual(draft.change);
  } finally {
    panel.closeSurface(threadRef, "browser");
    takePressedAddress(poolHost);
  }
});

// witness: apps/web/src/components/zerops/mateBrowser/mateBrowser.logic.ts | if (copy !== undefined && (explicit → if (url !== undefined && copy !== undefined && (explicit
it("MB-NOADDRESS: A browser opened on a change that has no address yet says how the change stands and shows its page once it runs, never another version meanwhile; breaks: Stage stands where the asked version should", () => {
  const on = (follow: Parameters<typeof browserView>[5]) =>
    browserView([stage, draft], undefined, "ready", application, { number: 4 }, follow);
  expect(on({ kind: "checking" })).toEqual({ kind: "draft-away", number: 4, where: "checking" });
  expect(on(undefined)).toEqual({ kind: "reading" });
  expect(on({ kind: "runs", url: draft.url })).toMatchObject({ kind: "target", target: draft });
});

// witness: apps/web/src/components/zerops/mateBrowser/mateBrowser.logic.ts | if (address.kind !== "main" && address.change?.number !== copy.number) return { kind: "reading" }; →
it("MB-STALECOPY: While HQ still reports the old host, the browser waits when the lease already belongs to another Draft.", () => {
  const follow = { kind: "runs", url: poolUrl } as const;
  expect(browserView([nextLease], poolUrl, "ready", application, draft.change, follow)).toEqual({
    kind: "reading",
  });
});

// witness: apps/web/src/components/zerops/mateBrowser/mateBrowser.logic.ts | if (address.kind === "dev" && address.change === undefined && read === "ready") → if (false)
it("MB-FREECOPY: A browser on a change whose host HQ still names, while no Draft holds that host any more, says the change runs nowhere now; breaks: it stays empty and loading for good", () => {
  const { change: _held, ...free } = { ...nextLease, kind: "dev" as const };
  const follow = { kind: "runs", url: poolUrl } as const;
  const on = (read: Parameters<typeof browserView>[2]) =>
    browserView([free], undefined, read, application, { number: 4 }, follow);
  expect(on("ready")).toEqual({ kind: "draft-away", number: 4, where: "gone" });
  expect(on("reading")).toEqual({ kind: "reading" });
});

// witness: apps/web/src/components/zerops/mateBrowser/mateBrowser.logic.ts | follow.kind === "gone" → follow.kind === "closed"
it("MB-UNREPORTED: A browser on a change HQ's runs do not name yet shows its Draft where the Mate itself says it runs; breaks: a page that runs is said to run nowhere", () => {
  const on = (number: number) =>
    browserView([stage, draft], undefined, "ready", application, { number }, { kind: "gone" });
  expect(on(draft.change!.number)).toMatchObject({ kind: "target", target: draft });
  expect(on(99)).toEqual({ kind: "draft-away", number: 99, where: "gone" });
  const { number } = draft.change!;
  const api = { ...draft, change: { number, part: "api" } };
  const part = (name: string, address: typeof draft = api) =>
    browserView(
      [address],
      undefined,
      "ready",
      application,
      { number, part: name },
      { kind: "gone" },
    );
  expect(part("api")).toMatchObject({ kind: "target", target: api });
  // The api's page never opens for the web's.
  expect(part("web")).toEqual({ kind: "draft-away", number, where: "gone" });
  const asleep = { ...api, open: false, sleep: { kind: "asleep" } as never };
  expect(part("api", asleep)).toMatchObject({ kind: "asleep" });
});

// witness: apps/web/src/components/zerops/mateBrowser/mateBrowser.logic.ts | : addressAtUrl(addresses, url); → : addressAtUrl(addresses, new URL(url).origin);
it("MB-ROUTED-PAGE: The browser selects the API for a page under its public path even when the site shares its domain.", () => {
  const api = {
    ...stageApi,
    host: stage.host,
    key: stage.host + "/api",
    url: stage.url + "/api",
    tab: "Merged · stage.sprig.example/api",
  };
  for (const list of [
    [stage, api],
    [api, stage],
  ]) {
    expect(browserView(list, api.url + "/orders", "ready", application)).toEqual({
      kind: "target",
      target: api,
    });
  }
});

// witness: apps/web/src/components/zerops/mateBrowser/mateBrowser.logic.ts | const target = url === undefined ? firstAddress(framed, from) : undefined; → const target = firstAddress(framed, from);
it("MB1: The browser opened on a host its known addresses no longer list says nothing runs there instead of showing another address; breaks: a merged change's Preview kept across a reload shows the Stage the person never asked for", () => {
  expect(browserView(addresses, "https://elsewhere.example", "ready", application)).toEqual({
    kind: "closed-address",
    message: "Nothing runs at elsewhere.example now.",
  });
  expect(browserView(addresses, undefined, "ready", application)).toEqual({
    kind: "target",
    target: stage,
  });
});

// witness: apps/web/src/components/zerops/mateBrowser/mateBrowser.logic.ts | return { kind: addresses.some(({ listed }) => listed) ? "pick" : "empty" }; → return { kind: "empty" };
it("MB-PICK: The browser opened on no address, where none stands first for it, lists the addresses that answer for the person to pick one and says nothing runs only where none answers; breaks: an application whose parts all answer says nothing of it runs and its bar offers no address", () => {
  const unmarked = [stageAddress, stageApi];
  expect(browserView(unmarked, undefined, "ready", application)).toEqual({ kind: "pick" });
  expect(browserView([], undefined, "ready", application)).toEqual({ kind: "empty" });
  expect(browserView([{ ...stageApi, listed: false }], undefined, "ready", application)).toEqual({
    kind: "empty",
  });
  expect(browserView(unmarked, undefined, "reading", application)).toEqual({ kind: "reading" });
});

// witness: apps/web/src/components/zerops/mateBrowser/mateBrowser.logic.ts | if (address.open || pageTells(address)) return → if (address.answers !== "stopped") return
it("MB2: An explicit address of a known empty Preview shows why nothing runs there and opens no frame.", () => {
  const preview: AppAddress = {
    key: "mika.sprig.example",
    host: "mika.sprig.example",
    url: "https://mika.sprig.example",
    place: "preview",
    kind: "preview",
    mate: { projectId: "sprig-mika", name: "Mika" },
    state: "live",
    answers: "empty",
    open: false,
    listed: false,
    tab: "In review · Mika",
    line: ["In review", "nothing accepted yet"],
    versionKey: undefined,
  };
  for (const read of ["ready", "reading"] as const) {
    expect(browserView([...addresses, preview], preview.url, read, application)).toEqual({
      kind: "closed-address",
      message: "Nothing runs on Mika's Preview yet: nothing accepted yet.",
      target: preview,
    });
  }
});

// witness: apps/web/src/components/zerops/mateBrowser/mateBrowser.logic.ts | if (address.open || pageTells(address)) return → if (address.open) return
it("MB-UNSAID: A dev address whose Mate can't say whether it serves shows its page, never that nothing runs there, unless it is known empty or its Mate is stopped; breaks: an app started by hand in its dev service answers in a tab of its own while the panel beside the chat says nothing runs there", () => {
  const mate = { projectId: "sprig-wren", name: "Wren" };
  const dev: AppAddress = {
    key: "appdev.sprig.example",
    host: "appdev.sprig.example",
    url: "https://appdev.sprig.example",
    place: "draft",
    kind: "dev",
    mate,
    state: "live",
    answers: "unknown",
    open: false,
    listed: false,
    tab: "Dev · appdev",
    line: ["Dev", "appdev"],
    versionKey: undefined,
  };
  const shown = (address: AppAddress) =>
    browserView([...addresses, address], dev.url, "ready", application).kind;
  expect(shown(dev)).toBe("target");
  expect(browserShows([dev], dev.url)).toBe(true);
  expect(shown({ ...dev, answers: "empty" })).toBe("closed-address");
  expect(shown({ ...dev, mate: { ...mate, stopped: true } })).toBe("closed-address");
});

// witness: apps/web/src/components/zerops/mateBrowser/mateBrowser.logic.ts | choices.some(({ current }) => !current) → choices.length > 1
it("MB-SWITCH: A person viewing an unlisted Dev page can switch to Stage even when only Stage is listed.", () => {
  const url = "https://appdev.sprig.example";
  const { browserAddresses } = placeAddressLines({
    places: [],
    mates: [
      {
        projectId: "sprig-wren",
        name: "Wren",
        sites: [],
        deployments: new Map(),
        devs: [{ key: "appdev", service: "appdev", url }],
      },
    ],
    services: {},
    formatMoment: () => "",
  });
  const switchOffered = (addresses: readonly AppAddress[], url: string) => {
    const markup = renderToStaticMarkup(
      createElement(MateBrowser, {
        addresses,
        url,
        read: "ready",
        from: application,
        groupId: undefined,
        onShow: () => {},
      }),
    );
    return /<button[^>]* data-mate-bar-address=/.test(markup);
  };
  for (const list of [
    [stage, ...browserAddresses],
    [...browserAddresses, stage],
  ]) {
    expect(switchOffered(list, url)).toBe(true);
    expect(switchOffered(list, stage.url)).toBe(false);
  }
  expect(switchOffered(browserAddresses, url)).toBe(false);
  expect(switchOffered([stage, stageApi], stage.url)).toBe(true);
});

// witness: apps/web/src/components/zerops/mateBrowser/mateBrowser.logic.ts | `${address.tab} is ${address.answers}.` → `${address.tab} is stopped.`
it("MB-STOPPING: A closed Preview says it is stopping until its service has stopped.", () => {
  const { project, route, runtime } = previewStageRead;
  for (const [status, word] of [
    ["STOPPING", "stopping"],
    ["STOPPED", "stopped"],
  ] as const) {
    const { browserAddresses } = placeAddressLines({
      places: [],
      mates: [
        {
          projectId: project.id,
          name: "Test",
          sites: [
            {
              kind: "preview",
              change: 7,
              part: previewStageRead.placement.part,
              has: undefined,
              service: route.service,
              url: route.url,
            },
          ],
          deployments: new Map(),
        },
      ],
      services: { [project.id]: [{ ...runtime, status }] },
      formatMoment: () => undefined,
    });
    const preview = browserAddresses[0]!;
    expect(browserView(browserAddresses, route.url, "ready", application)).toMatchObject({
      kind: "closed-address",
      message: `${preview.tab} is ${word}.`,
    });
    expect(preview.line.at(-1)).toBe(word);
  }
});

// witness: apps/web/src/components/zerops/mateBrowser/mateBrowser.logic.ts |   if (address.mate?.stopped === true) return `${mateStoppedWords(address.mate.name)}.`; →   if (address.mate?.stopped === false) return `${mateStoppedWords(address.mate.name)}.`;
it("MB-MATESTOPPED: A stopped Mate's Preview, opened in the browser, says its Mate is stopped, never that the Preview is or that nothing runs on it yet; breaks: a stopped Mate's Preview reads as a stopped part a wake would start", () => {
  const preview: AppAddress = {
    key: "lark.sprig.example",
    host: "lark.sprig.example",
    url: "https://lark.sprig.example",
    place: "preview",
    kind: "preview",
    mate: { projectId: "sprig-lark", name: "Lark", stopped: true },
    state: "live",
    answers: "stopped",
    open: false,
    listed: false,
    tab: "In review #12",
    line: ["In review", "stopped"],
    versionKey: undefined,
  };
  expect(browserView([...addresses, preview], preview.url, "ready", application)).toEqual({
    kind: "closed-address",
    message: "Lark is stopped.",
    target: preview,
  });
});

// witness: apps/web/src/components/zerops/mateBrowser/mateBrowser.logic.ts | addressView(address).kind !== "closed-address" → true
it("MB-SHOWS: A press offers to open an address beside the chat only where the browser shows it, a page of it or its wake, and an address the browser does not list or that serves nothing opens in a new tab; breaks: a part's tile opens beside the chat onto a browser that shows only why it cannot", () => {
  const preview: AppAddress = {
    key: "mika.sprig.example",
    host: "mika.sprig.example",
    url: "https://mika.sprig.example",
    place: "preview",
    kind: "preview",
    mate: { projectId: "sprig-mika", name: "Mika" },
    change: { number: 12 },
    state: "live",
    answers: "empty",
    open: false,
    listed: false,
    tab: "In review #12",
    line: ["In review"],
    versionKey: undefined,
  };
  const asleep: AppAddress = {
    ...preview,
    key: "sky.sprig.example",
    host: "sky.sprig.example",
    url: "https://sky.sprig.example",
    answers: "stopped",
    sleep: "asleep",
    listed: true,
  };
  const listed = [...addresses, preview, asleep];
  expect(
    [
      "https://stage.sprig.example/guestbook",
      asleep.url,
      preview.url,
      "https://appdev-205b-3000.prg1.zerops.app",
      `${production.url}/shop`,
    ].map((url) => browserShows(listed, url)),
  ).toEqual([true, true, false, false, false]);
});

// witness: apps/web/src/components/zerops/mateBrowser/mateBrowser.logic.ts | const framed = addresses.filter(({ place }) => framedPlace(place)); → const framed = addresses;
it("MB-PROD: Mate's browser frames Draft, Preview and Stage beside the chat and never Production: a link to it says it opens only at its own address in a new tab, and opened on no address it never lands on it; breaks: Production loads framed and an app keeping its strict framing reads refused to connect", () => {
  expect(
    (["draft", "preview", "main", "stage", "dev", "production"] as const).map(framedPlace),
  ).toEqual([true, true, true, true, true, false]);
  expect(browserView(addresses, production.url, "ready", application)).toEqual({
    kind: "own-tab",
    target: production,
  });
  expect(browserView([production], undefined, "ready", application)).toEqual({ kind: "pick" });
});

// witness: apps/web/src/components/zerops/mateBrowser/mateBrowser.logic.ts | if (!address.listed) continue; → if (!address.open) continue;
it("MB8: An asleep Preview its Mate wakes stays among the Mate bar's versions, and opened it shows asleep where its page would load, never a frame or why nothing runs; breaks: a person cannot reach an asleep preview to wake it", () => {
  const asleep: AppAddress = {
    key: "mika-12.sprig.example",
    host: "mika-12.sprig.example",
    url: "https://mika-12.sprig.example",
    place: "preview",
    kind: "preview",
    mate: { projectId: "sprig-mika", name: "Mika" },
    change: { number: 12 },
    state: "live",
    answers: "stopped",
    open: false,
    sleep: "asleep",
    listed: true,
    tab: "In review #12",
    line: ["In review", "asleep"],
    versionKey: undefined,
  };
  const listed = [...addresses, asleep];
  expect({
    versions: browserVersions(listed).map(({ place }) => place),
    view: browserView(listed, asleep.url, "ready", application).kind,
  }).toEqual({ versions: ["production", "stage", "preview"], view: "asleep" });
});

// witness: apps/web/src/components/zerops/mateBrowser/mateBrowser.logic.ts | return addressAtUrl([target], url) === undefined ? target.url : url; → return url;
it("MB-SHOWNPAGE: The browser links the page it was opened on at its own address, and a Draft followed to an asleep Preview links the Preview, never the address the Draft left; breaks: the bar copies a link to a copy that runs another change", () => {
  const asleep = { ...stageApi, sleep: "asleep" } as const;
  const left = "https://draft.sprig.example/menu?table=4";
  expect([
    shownPage({ kind: "target", target: stage }, stage.url + "/menu"),
    shownPage({ kind: "target", target: stageApi, followed: true }, left),
    shownPage({ kind: "asleep", target: asleep }, left),
    shownPage({ kind: "target", target: stage }, undefined),
  ]).toEqual([stage.url + "/menu", stageApi.url + "/menu?table=4", stageApi.url, stage.url]);
});

// witness: apps/web/src/components/zerops/mateBrowser/mateBrowser.logic.ts | return press.late ? { kind: "late" } : waking; → return waking;
it("MB9: An asleep Preview stays asleep when it is shown until the person presses Wake it, reads Waking… while the wake has its time or its run says waking whoever woke it, says it has not woken yet once the wake outlasts its time, says HQ's refusal, and opens once its run says it runs; breaks: opening a sleeping app wakes it unasked, a person waits on Waking… for ever, or a refusal reads as waking", () => {
  const none = { kind: "none" } as const;
  const sent = { kind: "sent", late: false } as const;
  const late = { kind: "sent", late: true } as const;
  const refused = { kind: "refused", reason: "Its Mate can't wake previews yet." } as const;
  expect(
    [
      previewWakeView("asleep", none),
      previewWakeView("asleep", sent),
      previewWakeView("asleep", late),
      previewWakeView("asleep", refused),
      previewWakeView("waking", none),
      previewWakeView("waking", late),
      previewWakeView(undefined, sent),
    ].map((view) => view.kind),
  ).toEqual(["asleep", "waking", "late", "refused", "waking", "waking", "open"]);
});

// witness: apps/web/src/zerops/pressedAddress.ts |   usePressed.setState({ host: null }); →
it("MB-PRESSWAKE: A sleeping copy opened by a press on its own address wakes on that press, once, and no other address does; breaks: the card says opening wakes it and a second press is needed, or a copy opened once wakes each time it is shown", () => {
  useBrowserOverApp.getState().open("tea", "https://tea-appdev.example.com/list");
  expect([
    takePressedAddress("coffee-appdev.example.com"),
    takePressedAddress("tea-appdev.example.com"),
    takePressedAddress("tea-appdev.example.com"),
  ]).toEqual([false, true, false]);
  useBrowserOverApp.getState().close();
});

// witness: apps/web/src/components/zerops/mateBrowser/mateBrowser.logic.ts | : `${Math.floor(seconds / 60)} min ${seconds % 60} s so far`; → : `${seconds} s so far`;
it("MB-WAKE-TIME: Waking… says how long the wake has taken in zcp's starting page's form, seconds then minutes and seconds, and nothing before it knows when the wake began; breaks: a person on a long wake cannot tell slow from stuck, or the count changes form when zcp's page takes over", () => {
  const sent = { kind: "sent", late: false } as const;
  expect([
    previewWakeView("asleep", sent, 27_400),
    previewWakeView("waking", { kind: "none" }, 245_000),
    previewWakeView("asleep", sent),
    wakeElapsed(-5),
  ]).toEqual([
    { kind: "waking", elapsed: "27 s so far" },
    { kind: "waking", elapsed: "4 min 5 s so far" },
    { kind: "waking", elapsed: undefined },
    "0 s so far",
  ]);
});

// witness: apps/web/src/components/zerops/mateBrowser/mateBrowser.logic.ts | return fits.length < 2 ? [] : fits; → return fits;
it("MB7: The width switcher offers only the device widths the frame shows at their real size, and none where fewer than two fit, so a side panel narrower than a tablet offers no width.", () => {
  // The side panel's default width, a widened panel, a full window at 1440.
  expect(deviceWidthsFor(540)).toEqual([]);
  expect(deviceWidthsFor(800)).toEqual(["phone", "tablet"]);
  expect(deviceWidthsFor(1440)).toEqual(["phone", "tablet", "desktop"]);
});

// witness: apps/web/src/components/zerops/mateBrowser/mateBrowser.logic.ts | address.environmentId ?? address.projectId ?? null, → address.host,
it("MB3: The Mate bar offers each version once, with every address it answers at, named without its host.", () => {
  expect(
    browserVersions(addresses).map(({ label, place, addresses }) => ({
      label,
      place,
      hosts: addresses.map(({ host }) => host),
    })),
  ).toEqual([
    { label: "Live v1.8.0", place: "production", hosts: ["sprig.example"] },
    { label: "Merged", place: "stage", hosts: ["stage.sprig.example", "api-stage.sprig.example"] },
  ]);
});

// witness: apps/web/src/zerops/previewFrame.ts | src.searchParams.set("_mate_preview", key); → src.searchParams.set("_mate_preview", previewKey(versionKey, 0));
it("MB4: A static Preview, Stage or Production frame loads a distinct URL for each version and manual reload.", () => {
  for (const [place, serviceType] of [
    ["preview", "static"],
    ["stage", "ubuntu/nginx@latest"],
    ["production", "alpine/static"],
  ]) {
    const page = `https://${place}.sprig.example/notes?lang=en`;
    const address = { url: `${page}#intro`, serviceType, versionKey: "old" };
    expect(previewFrameNavigation(address, 0).src).toBe(`${page}&_mate_preview=old.0#intro`);

    const updated = { ...address, versionKey: "new" };
    expect(previewFrameNavigation(updated, 0).src).toBe(`${page}&_mate_preview=new.0#intro`);
    expect(previewFrameNavigation(updated, 1).src).toBe(`${page}&_mate_preview=new.1#intro`);
  }
});

// witness: apps/web/src/zerops/previewFrame.ts | if (type !== "static" && type !== "nginx") → if (type === null)
it("MB5: The browser frame uses the exact address when the service type is dynamic or unknown.", () => {
  const url = "https://sprig.example/notes?filter=recent%20picks#intro";
  for (const serviceType of ["alpine/nodejs@22", "php-nginx@8.4", undefined]) {
    expect(previewFrameNavigation({ url, serviceType, versionKey: "new" }, 1).src).toBe(url);
  }
});

// witness: apps/web/src/components/zerops/mateBrowser/BrowserOverAppHost.tsx | useEffect(() => useBrowserOverApp.getState().close(), [pathname]); → useEffect(() => {}, [pathname]);
it("MB6: The browser over the app ends when a press opens another page under it.", async () => {
  const actFlag = Object.getOwnPropertyDescriptor(globalThis, "IS_REACT_ACT_ENVIRONMENT");
  Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", {
    configurable: true,
    value: true,
  });
  const root = createRootRoute({
    component: () =>
      createElement(Fragment, null, createElement(Outlet), createElement(BrowserOverAppHost)),
  });
  const page = (path: string) => createRoute({ getParentRoute: () => root, path });
  const router = createRouter({
    routeTree: root.addChildren([
      page("/group/$groupId/settings"),
      page("/change/$groupId/$number"),
    ]),
    history: createMemoryHistory({ initialEntries: ["/group/sprig/settings?tab=places"] }),
  });
  const container = document.body.appendChild(document.createElement("div"));
  const view = createRoot(container);
  try {
    await act(() => {
      view.render(
        legacyStateElement(createElement(RouterProvider, { router }), {
          viewer: { user: null, activeOrganization: null },
        }),
      );
    });
    await act(() => useBrowserOverApp.getState().open("sprig", stage.url));
    await act(() =>
      router.navigate({
        to: "/group/$groupId/settings",
        params: { groupId: "sprig" },
        search: { tab: "mates" },
      }),
    );
    expect(useBrowserOverApp.getState().shown).toEqual({ groupId: "sprig", url: stage.url });

    await act(() =>
      router.navigate({
        to: "/change/$groupId/$number",
        params: { groupId: "sprig", number: "4" },
      }),
    );
    expect(useBrowserOverApp.getState().shown).toBeNull();
  } finally {
    useBrowserOverApp.getState().close();
    await act(() => view.unmount());
    container.remove();
    if (actFlag) Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", actFlag);
    else Reflect.deleteProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT");
  }
});

// witness: apps/web/src/components/zerops/addresses/partMark.logic.ts | : { mark: "busy", words: COPY_START_WORDS.starting }; → : { mark: "busy", words: COPY_START_WORDS.starting, action: COPY_START_WORDS.start };
it("MB-START: A stopped part's tile reads Stopped with Start, Starting with no press while the start it sent has its time, and Didn't start with Start again once HQ refused it, its reason kept, or it is still stopped past the wait; breaks: a press sends the wake twice while it starts, or a refused start leaves the part with nothing to press", () => {
  expect([
    copyStartView({ kind: "none" }),
    copyStartView({ kind: "sent", late: false }),
    copyStartView({ kind: "sent", late: true }),
    copyStartView({ kind: "refused", reason: "Mate is away." }),
  ]).toEqual([
    { mark: "stopped", words: "Stopped", action: "Start" },
    { mark: "busy", words: "Starting" },
    { mark: "stopped", words: "Didn't start", action: "Start" },
    { mark: "stopped", words: "Didn't start", action: "Start", reason: "Mate is away." },
  ]);
});

// witness: apps/web/src/components/zerops/mateBrowser/mateBrowser.logic.ts |   return view.kind === "target" && view.target.building === true →   return view.kind === "target"
it("MB-BUILDING: The browser says over a page whose place builds a newer version that it shows the version before until the build ends, and nothing over one that serves its latest; breaks: Karel reads DocMate's Stage placeholder while main's docs build, with nothing anywhere saying it is rebuilding", () => {
  const shown = (address: AppAddress) =>
    browserBuilding(browserView([address], address.url, "ready", application));
  expect([shown({ ...stage, building: true }), shown(stage)]).toEqual([
    BROWSER_BUILDING_WORDS,
    undefined,
  ]);
});
