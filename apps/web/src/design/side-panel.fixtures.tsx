/**
 * Fixtures only. The side panel's frame in each situation the panel board draws: the version heading it, its five
 * places, a visit's way back, a Chief's places, and the shared looks of a page that holds nothing,
 * reads or failed. The pages inside are the product's own where they need no reads (the App's
 * browser on fixture addresses, the places' refusals and empty states); the rest are the page
 * parts every page is built from.
 */
import type { ReactNode } from "react";
import type { HqChange, RecordedChangeFile } from "@t3tools/shared/hqChanges";

import { ShellOpening } from "~/components/PersistentThreadTerminals";
import { PanelReading } from "~/components/sidePanel/PanelPageParts";
import {
  AppNothingRuns,
  NoShellOpen,
  PANEL_PAGES,
  PanelConversationProvider,
  type PanelConversation,
  type PanelPageInput,
} from "~/components/sidePanel/panelPages";
import { SidePanelFrame, type FrameHead } from "~/components/sidePanel/SidePanelFrame";
import type {
  PanelPlace,
  PanelSubject,
  PanelVersions,
  PanelVisit,
} from "~/components/sidePanel/sidePanel.logic";
import { SubjectMenu } from "~/components/sidePanel/SubjectMenu";
import { MateServicesPage } from "~/components/settingsNext/mates/MateServices";
import {
  DataPicker,
  type DataPickerState,
  type DataServiceRowView,
} from "~/components/zerops/DataPicker";
import { TabCount } from "~/components/ui/tab-strip";
import { MateBrowser, PanelAppBar } from "~/components/zerops/mateBrowser/MateBrowser";
import { AppAsleep, AppClosedView } from "~/components/zerops/mateBrowser/PreviewWake";
import type { AppAddress } from "@t3tools/client-runtime/data/projections/place";
import { EnvironmentId, ThreadId } from "@t3tools/contracts";

import { MergedChangesView } from "~/components/sidePanel/MergedChanges";
import {
  reviewFiles,
  type KitReviewFiles,
} from "@t3tools/client-runtime/zerops/__fixtures__/changeReview";
import { ChangeReviewView } from "~/components/zerops/review/ZeropsChangeReview";
import type { AheadFiles } from "~/components/zerops/review/ZeropsReviewSurface";

import {
  FOOTER_WORK,
  kitSheet,
  SHEET_BUILT_MS,
  SHEET_CREW,
  SHEET_LARK,
  SHEET_READY,
} from "./work-sheet-kit.fixtures";
import type { FlowEvidence } from "./mount";
import { MATE_BROWSER_ADDRESSES as A } from "./mate-browser.fixtures";
import { projectMateFixtures } from "./project-mate.fixtures";
import { projectFixtureBaseline, projectFixtureOrg } from "./project-page.fixtures";
import type { WorkspaceFixture } from "./workspace.fixtures";

const ignore = () => undefined;
const THREAD = {
  environmentId: EnvironmentId.make("wren"),
  threadId: ThreadId.make("conversation"),
};
const WREN = { name: "Wren", projectId: "nextstore-wren", groupId: undefined };
/** Wren in its application: what it changed and saved is HQ's. */
const WREN_APP = { ...WREN, groupId: "nextstore" };
/** The Mate's own person: every door. */
const OWN: PanelPageInput["may"] = {
  read: true,
  work: true,
  administer: true,
  operate: true,
  write: true,
};
/** A Read-only colleague watching the Mate. */
const WATCHING: PanelPageInput["may"] = {
  read: true,
  work: false,
  administer: false,
  operate: false,
  write: false,
};

const DRAFT: PanelSubject = {
  kind: "draft",
  number: 2,
  title: "Show delivery estimates",
  stop: 1,
  waits: true,
};
const CREW_DRAFT: PanelSubject = {
  kind: "draft",
  number: 3,
  title: "Repotting guide with a photo for every step",
  stop: 1,
  waits: false,
};

/** The menu's versions: two open Drafts, the merged app, Stage, then Production's door. */
const VERSIONS: PanelVersions = {
  subjects: [DRAFT, CREW_DRAFT, { kind: "main" }, { kind: "stage" }],
  production: A.production,
};

function subjectHead(subject: PanelSubject | null): ReactNode {
  return (
    <SubjectMenu groupId={undefined} onChoose={ignore} subject={subject} versions={VERSIONS} />
  );
}

function places(
  subject: PanelSubject | null,
  place: PanelPlace,
  counts?: Partial<Record<PanelPlace, ReactNode>>,
): FrameHead {
  return {
    kind: "places",
    subject: subjectHead(subject),
    place,
    ...(counts === undefined ? {} : { counts }),
    onPlace: ignore,
  };
}

/** The App's browser on one version's addresses, as the panel draws it. */
function App({
  addresses,
  url,
}: {
  readonly addresses: ReadonlyArray<AppAddress>;
  readonly url: string;
}) {
  return (
    <MateBrowser
      addresses={addresses}
      from={A.from}
      groupId={undefined}
      onShow={ignore}
      read="ready"
      switches="addresses"
      url={url}
    />
  );
}

interface SceneProps {
  readonly head: FrameHead;
  readonly page: string;
  /** On a phone the panel is a sheet over the conversation, the whole window wide. */
  readonly phone?: boolean;
  readonly children: ReactNode;
}

/**
 * The panel beside a conversation, at the board's sizes: the menu and the conversation stand
 * quiet in their places; on a phone the panel covers them.
 */
export function SidePanelScene({ head, page, phone = false, children }: SceneProps) {
  const frame = (
    <SidePanelFrame
      controls={{ maximized: false, onToggleMaximized: ignore, onClose: ignore }}
      defaultWidth={540}
      head={head}
      mate="Wren"
      mode={phone ? "sheet" : "inline"}
      pageKey={page}
      widthStorageKey="mate:design:side-panel-width"
    >
      {children}
    </SidePanelFrame>
  );
  return phone ? (
    <div className="flex h-dvh min-w-0 flex-col bg-background">{frame}</div>
  ) : (
    <div className="flex h-dvh min-w-0 bg-background">
      <div className="w-[435px] shrink-0 border-e border-border bg-sidebar max-xl:w-80" />
      <div className="min-w-0 flex-1" />
      {frame}
    </div>
  );
}

const scene = (props: SceneProps, more: Omit<FlowEvidence, "viewer"> = {}) => ({
  kind: "evidence" as const,
  props,
  evidence: { viewer: { user: null, activeOrganization: null }, ...more },
  route: {
    path: "/group/$groupId/settings" as const,
    entry: "/group/nextstore/settings?tab=places" as const,
  },
});

/** Only what the conversation hands the page drawn; a page reads no other part. */
const conversationWith = (part: Partial<PanelConversation>) => part as PanelConversation;

/** The conversation's code folder on Wren's computer. */
const CODE = conversationWith({
  files: {
    environmentId: THREAD.environmentId,
    cwd: "/var/www/nextstore",
    workspaceRoot: "/var/www/nextstore",
    projectName: "nextstore",
    threadRef: THREAD,
    composerDraftTarget: THREAD,
    keybindings: [],
    availableEditors: undefined,
    file: undefined,
    onOpenFile: ignore,
    onSettleReveal: ignore,
  },
});

/** A storefront's folder as the Mate lists it: about thirty rows, its top folders open. */
const STOREFRONT: WorkspaceFixture = {
  ".zcp": null,
  ".zcp/dev-servers.json": "{}",
  public: null,
  "public/favicon.svg": "<svg />",
  "public/hero.webp": "",
  "public/robots.txt": "",
  src: null,
  "src/app.ts": 'import { cart } from "./routes/cart";',
  "src/delivery.ts": "export const estimate = (zip: string) => 2;",
  "src/routes": null,
  "src/routes/cart.ts": "export const cart = [];",
  "src/routes/checkout.ts": "",
  "src/routes/product.ts": "",
  "src/routes/search.ts": "",
  "src/routes/account-settings-and-saved-delivery-addresses.ts": "",
  "src/db.ts": "",
  "src/styles.css": "",
  tests: null,
  "tests/cart.test.ts": "",
  "tests/delivery.test.ts": "",
  "tests/checkout.test.ts": "",
  ".gitignore": "node_modules",
  "AGENTS.md": "# Read me first",
  "README.md": "# Nextstore",
  "package.json": "{}",
  "tsconfig.json": "{}",
  "zerops.yaml": "zerops:",
};

/** What Draft #2 changed, as HQ recorded its change. */
const DRAFT_FILES: ReadonlyArray<RecordedChangeFile> = [
  { path: "src/delivery.ts", added: 48, deleted: 0, binary: false, status: "A" },
  { path: "src/routes/cart.ts", added: 12, deleted: 3, binary: false, status: "M" },
  { path: "tests/delivery.test.ts", added: 31, deleted: 0, binary: false, status: "A" },
  { path: "README.md", added: 4, deleted: 1, binary: false, status: "M" },
];
const DRAFT_CHANGE: HqChange = {
  appId: "nextstore",
  repos: [
    {
      repo: "nextstore",
      head: "b".repeat(40),
      mergedSha: null,
      landedHead: null,
      mergeability: "clean",
      behind: false,
    },
  ],
  number: 2,
  mateProjectId: "nextstore-wren",
  title: "Show delivery estimates",
  body: "",
  state: "open",
  openedAt: "2026-12-20T09:00:00.000Z",
  mergedAt: null,
  closedAt: null,
  updatedAt: "2026-12-21T09:00:00.000Z",
  comments: 0,
  standing: { draft: null, change: { kind: "mergeable" } },
  may: ["review"],
  asks: true,
  open: null,
};
const owner = JSON.stringify({ link: { appId: "nextstore", number: 2 } });
/** HQ's record of Draft #2 with the files it changed, as its Changes count and its Files read it. */
const draftRead = (files: ReadonlyArray<RecordedChangeFile>): Omit<FlowEvidence, "viewer"> => ({
  account: {
    orgId: projectFixtureOrg,
    commits: [
      projectFixtureBaseline(`hq:${projectFixtureOrg}:hq-change-metadata:${owner}`, [
        {
          family: "hqChangeMetadata",
          id: JSON.stringify([projectFixtureOrg, owner]),
          revision: { kind: "hq", incarnation: "fixture", revision: 1 },
          value: {
            change: DRAFT_CHANGE,
            review: {
              mergeBase: "c".repeat(40),
              files,
              filesTruncated: false,
              conflictPaths: [],
              commits: null,
              commitsTruncated: false,
            },
          },
        },
      ]),
    ],
  },
});
const DRAFT_READ = draftRead(DRAFT_FILES);
/** A Draft that changed 249 files: Files says so in one row and leaves them to Changes. */
const DRAFT_MANY_READ = draftRead(
  Array.from({ length: 249 }, (_, index) => ({
    path: `src/models/model-${String(index + 1)}.ts`,
    added: 12,
    deleted: 0,
    binary: false,
    status: "A" as const,
  })),
);

/** Wren's two data services as the console lists them, one still starting. */
const DATA_SERVICES: ReadonlyArray<DataServiceRowView> = [
  {
    hostname: "db",
    topologyService: undefined,
    typeWords: "PostgreSQL 18",
    viewOnly: false,
    canBrowse: true,
    vpnGateReason: undefined,
  },
  {
    hostname: "storage-for-every-uploaded-product-photo",
    topologyService: undefined,
    typeWords: "Object storage",
    viewOnly: true,
    canBrowse: true,
    vpnGateReason: undefined,
  },
];

/** The Data place before a database opens, as the panel draws it. */
function dataScene(
  state: DataPickerState,
  options: { readonly phone?: boolean; readonly reader?: boolean } = {},
) {
  return scene({
    head: places({ kind: "main" }, "data"),
    page: "data",
    ...(options.phone === undefined ? {} : { phone: options.phone }),
    children: (
      <DataPicker
        mateName="Wren"
        onOpenService={ignore}
        onRefresh={ignore}
        state={state}
        whose="Wren's database"
        {...(options.reader === true ? {} : { onAskForDatabase: ignore })}
      />
    ),
  });
}

/** A set-up page visited from the Mate's menu, back to Draft #2. */
const visitScene = (visit: PanelVisit, children: ReactNode, phone = false) =>
  scene({
    head: { kind: "visit", visit, backTo: "#2", onBack: ignore },
    page: visit,
    phone,
    children,
  });

const TAM_SERVICES = projectMateFixtures["kanboard-mate-tam"].services;
const SERVICES =
  TAM_SERVICES === undefined
    ? undefined
    : { ...TAM_SERVICES, mate: "Wren", projectUrl: "https://app.zerops.io/project/fixture" };

/** The Files place over a folder, as the panel draws it under a version. */
function filesScene(
  subject: PanelSubject,
  folder: WorkspaceFixture | null,
  options: { readonly phone?: boolean; readonly read?: Omit<FlowEvidence, "viewer"> } = {},
) {
  const page = <PANEL_PAGES.files {...input(subject, OWN, WREN_APP)} />;
  return scene(
    {
      head: places(subject, "files"),
      page: "files",
      ...(options.phone === undefined ? {} : { phone: options.phone }),
      children:
        folder === null ? (
          page
        ) : (
          <PanelConversationProvider value={CODE}>{page}</PanelConversationProvider>
        ),
    },
    { ...options.read, ...(folder === null ? {} : { workspace: folder }) },
  );
}

const input = (
  subject: PanelSubject | null,
  may = OWN,
  mate: PanelPageInput["mate"] = WREN,
): PanelPageInput => ({
  threadRef: THREAD,
  mate,
  subject,
  versions: VERSIONS,
  may,
});

const stoppedDraft: AppAddress = {
  ...A.draft,
  mate: { projectId: "nextstore-wren", name: "Wren", stopped: true },
  open: false,
  answers: "stopped",
};

/** A made-up picture of the Draft's site, as its Mate puts one in its description. */
const DRAFT_PICTURE = {
  kind: "read",
  src: `data:image/svg+xml,${encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="960" height="540" viewBox="0 0 96 54"><rect width="96" height="54" fill="#f4efe6"/><rect width="96" height="8" fill="#2f5d50"/><rect x="6" y="2.5" width="18" height="3" rx="1" fill="#f4efe6"/><rect x="8" y="14" width="44" height="5" rx="1" fill="#2b2b2b"/><rect x="8" y="22" width="34" height="2.5" rx="1" fill="#8a8172"/><rect x="8" y="30" width="20" height="6" rx="1.5" fill="#2f5d50"/><rect x="58" y="13" width="30" height="30" rx="2" fill="#e2d7c3"/><circle cx="73" cy="25" r="6" fill="#d9a441"/><rect x="62" y="35" width="22" height="2" rx="1" fill="#8a8172"/></svg>',
  )}`,
} as const;

/** The App on a Draft that shows nothing live: its bar over what it says instead. */
function AppAt({
  address,
  children,
}: {
  readonly address: AppAddress;
  readonly children: ReactNode;
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PanelAppBar
        address={address}
        onPhone={undefined}
        onReload={undefined}
        onShow={ignore}
        phone={false}
        url={address.url}
        version={undefined}
      />
      {children}
    </div>
  );
}

const asleepDraft: AppAddress = { ...A.draft, open: false, answers: "stopped", sleep: "asleep" };

/** Files HQ recorded, by path, what each adds and takes, and whether it is binary; no diffs. */
const recorded = (
  files: ReadonlyArray<readonly [path: string, added: number, deleted: number, binary?: boolean]>,
): KitReviewFiles => ({
  files: files.map(([path, added, deleted, binary = false]) => ({
    path,
    added,
    deleted,
    binary,
    status: "M",
  })),
  diffs: new Map(),
});

/** A crew's first playable game: 230 files, the code in a few folders, pictures, its setup. */
const GAME_FILES = recorded([
  ["src/main.ts", 88, 0],
  ...Array.from(
    { length: 64 },
    (_, i) => [`src/engine/system${String(i)}.ts`, 40 + i, i % 3] as const,
  ),
  ...Array.from(
    { length: 48 },
    (_, i) => [`src/player/moves/move${String(i)}.ts`, 12 + i, 0] as const,
  ),
  ...Array.from(
    { length: 70 },
    (_, i) => [`src/world/levels/level${String(i)}.ts`, 30, 1] as const,
  ),
  ...Array.from(
    { length: 40 },
    (_, i) => [`public/textures/tile${String(i)}.png`, 0, 0, true] as const,
  ),
  ["AGENTS.md", 87, 0],
  ["zerops.yaml", 24, 2],
  [".zcp/dev-servers.json", 10, 1],
  [".gitignore", 7, 0],
]);

/** Forty files of one feature, folded by folder. */
const FORTY_FILES = recorded(
  Array.from(
    { length: 40 },
    (_, i) =>
      [
        `web/src/${["cart", "checkout", "orders", "emails"][i % 4]!}/part${String(i)}.tsx`,
        5 + i,
        i % 5,
      ] as const,
  ),
);

/** Three files: code, a picture HQ records as binary, and setup. */
const THREE_FILES = recorded([
  ["web/src/delivery/estimate.ts", 64, 3],
  ["web/public/delivery-van.png", 0, 0, true],
  ["zerops.yaml", 6, 2],
]);

/** One file at the end of a very long path. */
const LONG_PATH = recorded([
  [
    "services/storefront/src/features/checkout/delivery/estimates/components/DeliveryEstimateBreakdownTooltip.tsx",
    41,
    7,
  ],
]);

/** The side panel's Changes on a Draft ready to accept, its sheet as the panel's page. */
const changesOf = (
  files: KitReviewFiles,
  {
    described = true,
    title = FOOTER_WORK.title,
    crew = false,
    phone = false,
    number = FOOTER_WORK.number,
    ahead,
  }: {
    /** Each Draft its own number: one Draft carries one count on Changes in every state. */
    readonly number?: number;
    /** What its Mate's copy holds that it does not yet. */
    readonly ahead?: KitReviewFiles;
    readonly described?: boolean;
    readonly title?: string;
    readonly crew?: boolean;
    readonly phone?: boolean;
  } = {},
) =>
  scene({
    phone,
    head: places({ ...DRAFT, number, title }, "changes", {
      changes: <TabCount>{files.files.length}</TabCount>,
    }),
    page: "changes",
    children: kitSheet(SHEET_READY, {
      builtMs: SHEET_BUILT_MS,
      face: SHEET_LARK,
      frame: "panel",
      onLineNote: ignore,
      ...(crew ? { crew: SHEET_CREW } : {}),
      ...(ahead === undefined ? {} : { ahead: aheadOf(`Not in #${String(number)} yet`, ahead) }),
      work: { ...FOOTER_WORK, number, title, body: described ? FOOTER_WORK.body : "", files },
    }),
  });

const MERGED_READ = {
  kind: "read",
  merged: [{ number: 6, title: "Gift notes at checkout", at: "2026-12-20T09:00:00Z" }],
  live: {
    tag: "v0.1.18",
    at: "2026-12-10T09:00:00Z",
    changes: [
      {
        number: 4,
        title:
          "Track an order from its email on a phone that never signed in before, at the shop or at home",
        at: "2026-12-10T09:00:00Z",
      },
      { number: 3, title: "Pay in two parts", at: "2026-12-08T09:00:00Z" },
    ],
  },
} as const;

/** The merged app's Changes, as HQ's Work says them, at a still clock. */
const mergedOf = (
  changes: Parameters<typeof MergedChangesView>[0]["changes"],
  ahead?: KitReviewFiles,
  newestDraft?: number,
) =>
  scene({
    head: places(
      { kind: "main" },
      "changes",
      changes.kind === "read" && changes.merged.length > 0
        ? { changes: <TabCount>{changes.merged.length}</TabCount> }
        : undefined,
    ),
    page: "changes",
    children: (
      <MergedChangesView
        ahead={ahead === undefined ? undefined : aheadOf("Not in a Draft yet", ahead)}
        changes={changes}
        newestDraft={newestDraft}
        now={Date.parse("2026-12-22T09:00:00Z")}
        onLineNote={ahead === undefined ? undefined : ignore}
        onOpen={ignore}
        onOpenDraft={ignore}
      />
    ),
  });

/** A copy's work as its group draws it, from fixture files and their diffs. */
function aheadOf(title: string, files: KitReviewFiles): AheadFiles {
  return {
    title,
    files: files.files.map((file) => ({
      path: file.path,
      status: "unknown",
      additions: file.added ?? 0,
      deletions: file.deleted ?? 0,
    })),
    diffOf: (path) => files.diffs.get(path) ?? { kind: "read", file: undefined, cut: false },
    onReadAgain: ignore,
  };
}

/** What a Mate's copy holds beyond its Draft: a commit not pushed yet and an edit not committed. */
const AHEAD_FILES = reviewFiles(
  [
    "diff --git a/web/src/delivery/estimate.ts b/web/src/delivery/estimate.ts",
    "--- a/web/src/delivery/estimate.ts",
    "+++ b/web/src/delivery/estimate.ts",
    "@@ -12,4 +12,5 @@ export function estimate(order: Order) {",
    "   const days = carrierDays(order.address);",
    "-  return days;",
    "+  // Weekends add a day where the carrier rests.",
    "+  return days + weekendDays(order.placedAt, days);",
    " }",
  ].join("\n"),
  [["web/src/delivery/estimate.ts", 2, 1]],
);

/** Each state of the flow, as the frame draws it. */
export const sidePanelFixtures = {
  "draft-ready": scene({
    head: places(DRAFT, "app", { changes: <TabCount>{4}</TabCount> }),
    page: "app",
    children: <App addresses={A.all} url={A.draft.url} />,
  }),
  "crew-at-work": scene({
    head: places(CREW_DRAFT, "changes", { changes: <TabCount>{23}</TabCount> }),
    page: "changes",
    children: <PanelReading label="What changed" />,
  }),
  merged: scene({
    head: places({ kind: "main" }, "app"),
    page: "app",
    children: <App addresses={[...A.all, A.mainPreview]} url={A.mainPreview.url} />,
  }),
  "new-mate": scene({
    head: places({ kind: "main" }, "app"),
    page: "app",
    children: <AppNothingRuns mate={WREN} subject={{ kind: "main" }} />,
  }),
  stopped: scene({
    head: places(DRAFT, "app", { changes: <TabCount>{4}</TabCount> }),
    page: "app",
    children: <App addresses={[stoppedDraft]} url={stoppedDraft.url} />,
  }),
  colleague: scene({
    head: places({ kind: "main" }, "terminal"),
    page: "terminal",
    children: <PANEL_PAGES.terminal {...input({ kind: "main" }, WATCHING)} />,
  }),
  reading: scene({
    head: places(null, "app"),
    page: "app",
    children: <PanelReading label="Which version to show" shape="room" />,
  }),
  failed: dataScene({ kind: "failed", reason: "db, PostgreSQL 18" }),
  "data-none": dataScene({ kind: "none" }),
  "data-reading": dataScene({ kind: "reading" }),
  "data-listed": dataScene({ kind: "listed", rows: DATA_SERVICES }),
  "data-reader": dataScene({ kind: "none" }, { reader: true }),
  "data-phone": dataScene({ kind: "none" }, { phone: true }),
  "app-asleep": scene({
    head: places(DRAFT, "app", { changes: <TabCount>{4}</TabCount> }),
    page: "app",
    children: (
      <AppAt address={asleepDraft}>
        <AppAsleep
          mate="Wren"
          onWake={ignore}
          picture={DRAFT_PICTURE}
          tab={asleepDraft.tab}
          view={{ kind: "asleep" }}
        />
      </AppAt>
    ),
  }),
  "app-asleep-plain": scene({
    head: places(DRAFT, "app", { changes: <TabCount>{4}</TabCount> }),
    page: "app",
    children: (
      <AppAt address={asleepDraft}>
        <AppAsleep
          mate="Wren"
          onWake={ignore}
          picture={undefined}
          tab={asleepDraft.tab}
          view={{ kind: "asleep" }}
        />
      </AppAt>
    ),
  }),
  "app-waking": scene({
    head: places(DRAFT, "app", { changes: <TabCount>{4}</TabCount> }),
    page: "app",
    children: (
      <AppAt address={asleepDraft}>
        <AppAsleep
          mate="Wren"
          onWake={ignore}
          picture={DRAFT_PICTURE}
          tab={asleepDraft.tab}
          view={{ kind: "waking", elapsed: "4 s so far" }}
        />
      </AppAt>
    ),
  }),
  "app-stopped-picture": scene({
    head: places(DRAFT, "app", { changes: <TabCount>{4}</TabCount> }),
    page: "app",
    children: (
      <AppAt address={stoppedDraft}>
        <AppClosedView message="Wren is stopped." picture={DRAFT_PICTURE} />
      </AppAt>
    ),
  }),
  "changes-draft": changesOf({ ...FOOTER_WORK.files, files: FOOTER_WORK.files.files.slice(0, 1) }),
  "changes-three": changesOf(THREE_FILES, { number: 12 }),
  "changes-forty": changesOf(FORTY_FILES, { number: 13 }),
  "changes-crew-230": changesOf(GAME_FILES, {
    number: 14,
    crew: true,
    title:
      "Checkout rebuilt: saved addresses, delivery estimates, and a receipt anyone can forward",
  }),
  "changes-long-path": changesOf(LONG_PATH, { described: false, number: 15 }),
  "changes-ahead": changesOf(THREE_FILES, { number: 12, ahead: AHEAD_FILES }),
  "changes-stopped": changesOf(THREE_FILES, { number: 12 }),
  "changes-failed": scene({
    head: places(
      { ...DRAFT, number: 16, title: "Show the stock left beside each size" },
      "changes",
    ),
    page: "changes",
    children: <ChangeReviewView frame="panel" onReadAgain={ignore} />,
  }),
  "changes-reading": scene({
    head: places({ ...DRAFT, number: 12, title: FOOTER_WORK.title }, "changes", {
      changes: <TabCount>{3}</TabCount>,
    }),
    page: "changes",
    children: (
      <ChangeReviewView
        frame="panel"
        known={{
          appId: "nextstore",
          face: { state: "phase", stop: 1, number: 12, title: FOOTER_WORK.title, said: "Draft" },
        }}
        reading
      />
    ),
  }),
  "merged-ahead": mergedOf(MERGED_READ, AHEAD_FILES),
  "merged-nothing-draft": mergedOf({ kind: "read", merged: [], live: undefined }, undefined, 2),
  "changes-phone": changesOf(GAME_FILES, {
    number: 14,
    crew: true,
    phone: true,
    title:
      "Checkout rebuilt: saved addresses, delivery estimates, and a receipt anyone can forward",
  }),
  "merged-changes": mergedOf(MERGED_READ),
  "merged-nothing": mergedOf({ kind: "read", merged: [], live: undefined }),
  "merged-reading": mergedOf({ kind: "reading" }),
  "merged-failed": mergedOf({ kind: "unavailable" }),
  "several-addresses": scene({
    head: places({ kind: "stage" }, "app"),
    page: "app",
    children: <App addresses={A.twoAddresses} url={A.stage.url} />,
  }),
  "files-draft": filesScene(DRAFT, STOREFRONT, { read: DRAFT_READ }),
  "files-draft-many": filesScene(DRAFT, STOREFRONT, { read: DRAFT_MANY_READ }),
  "files-merged": filesScene({ kind: "main" }, STOREFRONT),
  "files-no-copy": filesScene({ kind: "main" }, null),
  "files-empty": filesScene(DRAFT, {}),
  "files-reading": filesScene(DRAFT, "reading"),
  "files-failed": filesScene(DRAFT, "failed"),
  "files-phone": filesScene(DRAFT, STOREFRONT, { phone: true, read: DRAFT_READ }),
  "terminal-opening": scene({
    head: places({ kind: "main" }, "terminal"),
    page: "terminal",
    children: <ShellOpening whose="Wren's computer" />,
  }),
  "terminal-none": scene({
    head: places({ kind: "main" }, "terminal"),
    page: "terminal",
    children: <NoShellOpen mate={WREN} onOpen={ignore} />,
  }),
  visit: scene({
    head: { kind: "visit", visit: "vault", backTo: "#2", onBack: ignore },
    page: "vault",
    children: <PanelReading label="The vault" />,
  }),
  "phone-draft": scene({
    head: places(DRAFT, "app", { changes: <TabCount>{4}</TabCount> }),
    page: "app",
    phone: true,
    children: <App addresses={A.all} url={A.draft.url} />,
  }),
  "services-full": visitScene("services", <MateServicesPage services={SERVICES} />),
  "services-reading": visitScene("services", <MateServicesPage services={undefined} />),
  "services-phone": visitScene("services", <MateServicesPage services={SERVICES} />, true),
  "visit-from-chat": scene({
    head: { kind: "visit", visit: "subagents", backTo: "Chat", onBack: ignore },
    phone: true,
    page: "subagents",
    children: <PanelReading label="The subagents" />,
  }),
  chief: scene({
    head: { kind: "places", subject: null, place: "overview", onPlace: ignore },
    page: "overview",
    children: <PanelReading label="Your projects" shape="cards" />,
  }),
};
