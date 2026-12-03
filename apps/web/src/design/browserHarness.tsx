import { knownCopies } from "@t3tools/client-runtime/zerops/__fixtures__/addressFacts";
/**
 * The Browser tab in the right panel as the app lays it out at the owner's size: 1786 wide, the
 * left menu at 435 (`?menu=` for another), the panel at its default 540 beside the conversation.
 * Each Preview standing can be opened directly with `?state=`. Arrival starts without the
 * standing and supplies it on press.
 *
 * Served by the dev server at `/design-browser.html`.
 */
import {
  sitesDraftLiterals,
  sitesStandingLiterals,
} from "@t3tools/client-runtime/zerops/__fixtures__/mateStanding";
import {
  appAddresses,
  mateAddressSites,
  type AppAddressesInput,
} from "@t3tools/client-runtime/zerops";
import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";

import { RightPanelTabs } from "~/components/RightPanelTabs";
import { ServiceBrowserLink, ServiceBrowserScope } from "~/components/ServiceBrowserLink";
import { ServiceBrowserPanels } from "~/components/ServiceBrowserPanel";
import { Button } from "~/components/ui/button";
import { BrowserSites } from "~/components/zerops/ZeropsBrowserSurface";
import { workMoment as formatMoment } from "~/components/zerops/work/workTime";
import { resolveRightPanelAvailability } from "~/rightPanelKinds";
import {
  selectThreadRightPanelState,
  useRightPanelStore,
  type RightPanelSurface,
} from "~/rightPanelStore";
import "../index.css";
import previewPage from "./browser-preview.htm?url&no-inline";

const params = new URLSearchParams(location.search);
const STATE = params.get("state") ?? "list";
const MENU = Number(params.get("menu") ?? 435);
const MAXIMIZED = params.get("max") === "1";
const noop = () => {};

const THREAD_REF = {
  environmentId: EnvironmentId.make("environment-1"),
  threadId: ThreadId.make("thread-1"),
};

// A .htm asset stays a static document in the dev server and in the bundled kit.
const preview = new URL(previewPage, location.href);
const loopback = preview.hostname === "localhost" || preview.hostname === "127.0.0.1";
const url = (name: string) => {
  const site = new URL(`?site=${name}`, preview);
  if (loopback) site.hostname = `${name}.localhost`;
  return site.href;
};
const site = (name: string) => (loopback ? url(name) : `https://${name}.example.test`);

const standing = (() => {
  switch (STATE) {
    case "work":
      return sitesStandingLiterals.work;
    case "birth":
    case "unavailable":
      return sitesStandingLiterals.birth;
    case "failed":
      return sitesStandingLiterals.unpassed;
    case "unknown":
      return sitesStandingLiterals.unknown;
    case "tabs": {
      const { preview, change } = sitesStandingLiterals.version;
      return {
        preview: { ...preview, version: 1 },
        change: { ...change, acceptedVersion: { ...change.acceptedVersion, number: 1 } },
      };
    }
    default:
      return sitesStandingLiterals.version;
  }
})();

const projectId = standing.change.mateProjectId!;
const draft = sitesDraftLiterals.change;
const previewService = standing.preview.part;
const previewUrl = site("appstage");
const previewSites = (unread: boolean) =>
  mateAddressSites({
    projectId,
    routes: [
      { service: previewService, url: previewUrl, host: new URL(previewUrl).host, port: 443 },
    ],
    hostnames: [previewService],
    controlPlane: undefined,
    pools: undefined,
    leases: undefined,
    poolPairs: undefined,
    yourApp: {
      preview: [unread ? { ...standing.preview, kind: "unknown" } : standing.preview],
      changes: [standing.change],
      history: [draft],
    },
    activeVersions: new Map([
      [
        previewService,
        { id: sitesStandingLiterals.unpassed.change.previewBuild.parts[0]!.appVersionId },
      ],
    ]),
  }).sites;
const otherSites: AppAddressesInput["mates"][number]["sites"] =
  STATE === "unavailable"
    ? []
    : [
        {
          kind: "draft",
          service: "appdev",
          url: site("appdev"),
          change: draft,
          version: { role: "draft", title: draft.title, number: draft.number },
        },
      ];
const mate = {
  projectId,
  name: "Wren",
  sites: [...previewSites(false), ...otherSites],
  deployments: new Map(),
  copies: knownCopies({
    devServices: [
      {
        hostname: "appdev",
        branch: draft.branch,
        devServers: [
          { name: "appdev", status: "running", url: site("appdev"), readAt: draft.updatedAt },
        ],
      },
    ],
  }),
} satisfies AppAddressesInput["mates"][number];
const places: AppAddressesInput["places"] = [
  {
    projectId: "p-stage",
    name: undefined,
    role: "stage",
    addresses: [{ service: "web", url: site("stage") }],
    title: "Show notes by tag",
    at: "2026-11-28T08:18:00+01:00",
    versionKey: undefined,
  },
  {
    projectId: "p-prod",
    name: undefined,
    role: "production",
    addresses: [{ service: "web", url: site("production") }],
    release: "v1.4.0",
    at: "2026-11-28T08:24:00+01:00",
    versionKey: undefined,
  },
];
const services: AppAddressesInput["services"] =
  STATE === "unavailable"
    ? { [projectId]: [{ name: previewService, status: "READY_TO_DEPLOY" }] }
    : {};
const kitAddresses = (mates: AppAddressesInput["mates"]) =>
  appAddresses({ places, mates, services, formatMoment }).map((address) =>
    loopback ? address : { ...address, url: url(address.host.split(".")[0]!) },
  );
const ADDRESSES = kitAddresses([mate]);
const UNREAD = kitAddresses([
  {
    ...mate,
    sites: [...previewSites(true), ...otherSites],
  },
]);
const conversationUrl =
  STATE === "conversation-link"
    ? ADDRESSES.find((address) => address.place === "preview")?.url
    : undefined;

const panel = useRightPanelStore.getState();
const closeSurface = (surface: RightPanelSurface) => panel.closeSurface(THREAD_REF, surface.id);
panel.open(THREAD_REF, "browser");
if (STATE === "tabs" && loopback) {
  const draft = ADDRESSES.find((address) => address.kind === "draft");
  if (draft !== undefined) panel.openService(THREAD_REF, draft.key, draft.url);
}
const startRole = [
  "work",
  "birth",
  "failed",
  "unknown",
  "arriving",
  "tabs",
  "unavailable",
].includes(STATE)
  ? "preview"
  : STATE;
const initialSite = ADDRESSES.find((address) => address.place === startRole);
if (initialSite !== undefined) panel.openService(THREAD_REF, initialSite.key, initialSite.url);

function Harness() {
  const [read, setRead] = useState(STATE !== "arriving" && STATE !== "conversation-link");
  const addresses = read ? ADDRESSES : UNREAD;
  const { activeSurfaceId, surfaces } = useRightPanelStore((state) =>
    selectThreadRightPanelState(state.byThreadKey, THREAD_REF),
  );
  const activeSite = surfaces.find((surface) => surface.id === activeSurfaceId);
  const activeUrl = activeSite && "url" in activeSite ? activeSite.url : conversationUrl;
  // The hosted kit has one asset origin. Its selected sample represents one host at a time.
  const panelAddresses = loopback
    ? addresses
    : addresses.flatMap((address) =>
        address.url === activeUrl ? [{ ...address, host: preview.hostname }] : [],
      );
  return (
    <div className="flex h-screen bg-background text-foreground">
      <div className="shrink-0 border-e border-border bg-sidebar" style={{ width: MENU }} />
      <div className="min-w-0 flex-1">
        <div className="@container/header-actions flex justify-end gap-2 p-2" data-chat-header="">
          {read ? null : (
            <Button data-read-versions="" onClick={() => setRead(true)}>
              Read versions
            </Button>
          )}
        </div>
        {conversationUrl === undefined ? null : (
          <ServiceBrowserScope addresses={panelAddresses} className="p-4" threadRef={THREAD_REF}>
            <ServiceBrowserLink href={conversationUrl}>See the guestbook</ServiceBrowserLink>
          </ServiceBrowserScope>
        )}
      </div>
      <RightPanelTabs
        activeSurfaceId={activeSurfaceId}
        addresses={panelAddresses}
        availability={resolveRightPanelAvailability({
          projectOpen: true,
          gitRepo: true,
          serverThread: true,
          zeropsPanel: "available",
          crewStatus: "applied",
          matePersona: true,
        })}
        defaultWidth={540}
        liveAgentCount={0}
        maximized={MAXIMIZED}
        mode="inline"
        onActivate={(surface) => panel.activateSurface(THREAD_REF, surface.id)}
        onAdd={noop}
        onAddTerminal={noop}
        onCloseAllSurfaces={noop}
        onCloseOtherSurfaces={noop}
        onCloseSurface={closeSurface}
        onCloseSurfacesToRight={noop}
        onCopyFilePath={noop}
        pendingSurfaceIds={new Set()}
        surfaces={surfaces}
        terminalLabelsById={new Map()}
        widthStorageKey="mate:design-browser:panel-width"
      >
        {activeSurfaceId === "browser" ? (
          <div className="min-h-0 flex-1 overflow-y-auto">
            <div className="px-4 pt-4 pb-6">
              <BrowserSites addresses={addresses} threadRef={THREAD_REF} />
            </div>
          </div>
        ) : null}
        <ServiceBrowserPanels
          activeSurfaceId={activeSurfaceId}
          addresses={panelAddresses}
          onCloseSurface={closeSurface}
          surfaces={surfaces}
          viewGroupId="application"
        />
      </RightPanelTabs>
    </div>
  );
}

const router = createRouter({
  routeTree: createRootRoute({ component: Harness }),
  history: createMemoryHistory({ initialEntries: ["/"] }),
});
const host = document.getElementById("design");
if (host) {
  createRoot(host).render(
    <StrictMode>
      <RouterProvider router={router} />
    </StrictMode>,
  );
}
