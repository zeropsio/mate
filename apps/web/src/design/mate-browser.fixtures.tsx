import type { AddressPlace, AppAddress } from "@t3tools/client-runtime/data/projections/place";

import type { MateBrowser, MateBrowserProps } from "~/components/zerops/mateBrowser/MateBrowser";

type BrowserProps = MateBrowserProps;

/**
 * A version's page: on a dev server the static preview page at `<name>.localhost`, so each address
 * answers at its own host; elsewhere the address itself, which draws nothing.
 */
function frameAt(place: AddressPlace, host: string): string {
  const page = new URL("./browser-preview.htm?no-inline", import.meta.url);
  const loopback = page.hostname === "localhost" || page.hostname === "127.0.0.1";
  if (!loopback) return `https://${host}/`;
  page.hostname = `${host.split(".")[0]}.localhost`;
  page.searchParams.set("site", place);
  return page.href;
}

function address(
  tab: Omit<AppAddress, "state" | "answers" | "open" | "listed" | "key" | "kind" | "url"> & {
    readonly state?: AppAddress["state"];
    readonly answers?: AppAddress["answers"];
  },
): AppAddress {
  const url = frameAt(tab.place, tab.host);
  const host = new URL(url).hostname;
  // Routed live and serving unless a fixture says otherwise: only then is it open.
  const open = (tab.state ?? "live") === "live" && (tab.answers ?? "serves") === "serves";
  return {
    state: "live",
    answers: "serves",
    open,
    listed: open || tab.sleep !== undefined,
    ...tab,
    host,
    key: host,
    kind: tab.place,
    url,
  };
}

const wren = { projectId: "nextstore-wren", name: "Wren" };
const finch = { projectId: "nextstore-finch", name: "Finch" };

const draft = address({
  host: "appdev-2-3000.nextstore.example",
  place: "draft",
  mate: wren,
  part: "appdev",
  change: { number: 2 },
  tab: "In progress #2",
  line: ["In progress", "Show delivery estimates", "#2", "temporary"],
  versionKey: "web:2",
});
const preview = address({
  host: "preview.nextstore.example",
  place: "preview",
  mate: wren,
  change: { number: 1 },
  tab: "In review · Wren v3",
  line: ["In review", "Add a guestbook page", "version 3", "accepted 08:15"],
  versionKey: "web:1:3",
});
const finchPreview = address({
  host: "finch.nextstore.example",
  place: "preview",
  mate: finch,
  tab: "In review · Finch v1",
  line: ["In review", "Improve the delivery form", "version 1", "accepted 12:50"],
  versionKey: "web:22:1",
});
const stage = address({
  host: "stage.nextstore.example",
  place: "stage",
  projectId: "nextstore-stage",
  tab: "Merged",
  line: ["Merged", "Polish the checkout", "merged 10:43"],
  versionKey: "23cd1ca",
});
const production = address({
  host: "nextstore.example",
  place: "production",
  projectId: "nextstore-production",
  tab: "Live v1.4.2",
  line: ["Live", "v1.4.2", "09:20"],
  versionKey: "v1.4.2",
});
/** Wren's own dev site with no Draft on it: what a turn left running (`browserAddressList`). */
const devSite: AppAddress = {
  ...address({
    host: "webdev-3000.nextstore.example",
    place: "draft",
    mate: wren,
    part: "webdev",
    tab: "Dev · webdev",
    line: ["Dev", "webdev"],
    versionKey: undefined,
  }),
  kind: "dev",
};
const all = [draft, preview, finchPreview, stage, production];
/** Wren's Draft #2 accepted: its copy released, its Preview built. */
const acceptedPreview = address({
  host: "preview-2.nextstore.example",
  place: "preview",
  mate: wren,
  change: { number: 2, preview: { kind: "version", number: 1 } },
  tab: "In review #2 v1",
  line: ["In review", "Show delivery estimates", "version 1", "accepted 11:05"],
  versionKey: "web:2:1",
});
/** The Draft copy a tile opened the browser on, its part named by its stage hostname. */
const draftCopy = { number: 2, part: "appstage" };
/** Wren's main preview of the app, which runs a merged change. */
const mainPreview = address({
  host: "appstage.nextstore.example",
  place: "main",
  mate: wren,
  tab: "Merged app · Wren",
  line: ["Merged", "Merged app"],
  versionKey: "web:main",
});
const twoAddresses = [
  draft,
  address({
    ...draft,
    host: "apidev-2-3000.nextstore.example",
    tab: `${draft.tab} · apidev-2-3000.nextstore.example`,
  }),
  preview,
  { ...stage, tab: `${stage.tab} · ${stage.host}` },
  address({
    ...stage,
    host: "api-stage.nextstore.example",
    tab: "Merged · api-stage.nextstore.example",
  }),
  production,
];
const emptyPreview: AppAddress = {
  ...address({
    host: "mika.nextstore.example",
    place: "preview",
    mate: { projectId: "nextstore-mika", name: "Mika" },
    tab: "In review · Mika",
    line: ["In review", "nothing accepted yet"],
    versionKey: undefined,
  }),
  answers: "empty",
};
const asleepPreview: AppAddress = {
  ...address({
    host: "mika-12.nextstore.example",
    place: "preview",
    mate: { projectId: "nextstore-mika", name: "Mika" },
    tab: "In review #12 v2",
    line: ["In review", "Polish the checkout", "version 2", "asleep"],
    versionKey: undefined,
  }),
  change: { number: 12, preview: { kind: "version", number: 2 } },
  answers: "stopped",
  open: false,
  sleep: "asleep",
};

const ignore = () => {};

function browserProps(
  addresses: ReadonlyArray<AppAddress>,
  url: string | undefined,
  {
    read = "ready",
    panel = true,
    frameRefusal,
    copy,
    follow,
  }: {
    read?: BrowserProps["read"];
    panel?: boolean;
    frameRefusal?: string;
    copy?: BrowserProps["copy"];
    follow?: BrowserProps["follow"];
  } = {},
): BrowserProps & { readonly panel: boolean } {
  return {
    addresses,
    read,
    from: { kind: "conversation", mateProjectId: wren.projectId, draftHost: draft.host },
    url,
    onShow: ignore,
    groupId: "nextstore",
    panel,
    frameRefusal,
    copy,
    follow,
    ...(panel ? {} : { onClose: ignore }),
  };
}

/**
 * Each state inside the app's own layout: the browser beside a conversation, or over Settings,
 * where an address opens with no side panel for it. The flow names the browser it draws.
 */
export function mateBrowserFixtures(Browser: typeof MateBrowser) {
  /** The browser at the side panel's default width beside an empty conversation, or over the app. */
  function BrowserStage({ panel, ...props }: BrowserProps & { readonly panel: boolean }) {
    if (!panel) return <Browser {...props} />;
    return (
      <div className="flex h-full w-full justify-end bg-muted/40">
        <div className="h-full w-[540px] border-s border-rule">
          <Browser {...props} />
        </div>
      </div>
    );
  }
  function fixture(...args: Parameters<typeof browserProps>) {
    return {
      kind: "evidence" as const,
      props: { children: <BrowserStage {...browserProps(...args)} /> },
      evidence: { viewer: { user: null, activeOrganization: null } },
      route: {
        path: "/group/$groupId/settings" as const,
        entry: "/group/nextstore/settings?tab=places" as const,
      },
    };
  }

  return {
    draft: fixture(all, draft.url),
    stage: fixture(all, stage.url),
    production: fixture(all, production.url),
    "several-addresses": fixture(twoAddresses, stage.url),
    "over-app": fixture(all, draft.url, { panel: false }),
    "dev-site": fixture([...all, devSite], devSite.url),
    "empty-preview": fixture([emptyPreview, stage, production], emptyPreview.url),
    "asleep-preview": fixture([asleepPreview, stage, production], asleepPreview.url),
    // An account whose operations the kit refuses: the wake it sends is refused, with Try again.
    "refused-preview": {
      ...fixture([asleepPreview, stage, production], asleepPreview.url),
      evidence: {
        viewer: { user: null, activeOrganization: null },
        account: { orgId: "nextstore-fixture", commits: [] },
      },
    },
    "waking-preview": fixture(
      [{ ...asleepPreview, sleep: "waking" }, stage, production],
      asleepPreview.url,
    ),
    // A Preview whose page sends X-Frame-Options SAMEORIGIN, as Django does by default.
    "frame-refused": fixture(all, preview.url, { frameRefusal: "X-Frame-Options: SAMEORIGIN" }),
    // Opened on Wren's Preview from its tile, after its change merged and the Preview ended: the
    // tab is the Draft's and shows its page on Wren's main preview, which runs the merge.
    "preview-merged": fixture(
      [...all.filter((each) => each !== preview), mainPreview],
      `${preview.url}#guestbook`,
      {
        copy: { number: 1, part: "appstage" },
        follow: { kind: "runs", url: mainPreview.url },
      },
    ),
    // Opened on Draft #2's copy at a page of it; accepted since, its copy released and its check
    // building: the tab keeps the Draft's name and says where it went.
    "draft-checking": fixture(
      all.filter((each) => each !== draft),
      `${draft.url}#delivery`,
      { copy: draftCopy, follow: { kind: "checking" } },
    ),
    // The same, its check passed: the tab shows the page at the Draft's Preview.
    "draft-followed": fixture(
      [...all.filter((each) => each !== draft), acceptedPreview],
      `${draft.url}#delivery`,
      { copy: draftCopy, follow: { kind: "runs", url: acceptedPreview.url } },
    ),
    reading: fixture([], undefined, { read: "reading" }),
    // Stage and Production, no front door named, opened from a conversation whose Mate has none.
    pick: fixture(
      twoAddresses.filter(({ place }) => place === "stage" || place === "production"),
      undefined,
    ),
    empty: fixture([], undefined),
    unavailable: fixture([], undefined, { read: "unavailable" }),
  };
}

/** The addresses these states open, for the side panel's own flow to show one version of them. */
export const MATE_BROWSER_ADDRESSES = {
  all,
  draft,
  stage,
  mainPreview,
  twoAddresses,
  asleepPreview,
  production,
  from: { kind: "conversation", mateProjectId: wren.projectId, draftHost: draft.host },
} as const;
