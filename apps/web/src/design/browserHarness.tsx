/**
 * The Browser tab in the right panel as the app lays it out at the owner's size: 1786 wide, the
 * left menu at 435 (`?menu=` for another), the panel at its default 540 beside the conversation.
 * The Sites button and Browser list open the same tabs. Each Preview standing can be opened
 * directly with `?state=`; Arrival starts without the standing and supplies it on press.
 *
 * Served by the dev server at `/design-browser.html`.
 */
import {
  sitesDraftLiterals,
  sitesStandingLiterals,
} from "@t3tools/client-runtime/zerops/__fixtures__/mateStanding";
import { appAddresses, type AppAddressesInput } from "@t3tools/client-runtime/zerops";
import type { ZeropsTopologyService } from "@t3tools/client-runtime/zerops/topology";
import { previewAtAddress } from "@t3tools/client-runtime/zerops/yourAppHas";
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
import { ServiceBrowserPanels } from "~/components/ServiceBrowserPanel";
import { MateSitesMenu } from "~/components/chat/ChatHeaderLinks";
import { Button } from "~/components/ui/button";
import { addressTime, panelAddress } from "~/components/zerops/browserSites.logic";
import { BrowserSites } from "~/components/zerops/ZeropsBrowserSurface";
import { resolveRightPanelAvailability } from "~/rightPanelKinds";
import { selectThreadRightPanelState, useRightPanelStore } from "~/rightPanelStore";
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
const url = (name: string) => new URL(`?site=${name}`, preview).href;
const site = (name: string) => `https://${name}.example.test`;
const service = (hostname: string): ZeropsTopologyService => ({
  hostname,
  serviceId: hostname,
  type: "nodejs@22",
  status: "ACTIVE",
  group: "runtimes",
  transient: false,
  ports: [],
  routes: [{ url: url(hostname), host: preview.host, port: 8000 }],
});

const standing = (() => {
  switch (STATE) {
    case "work":
      return sitesStandingLiterals.work;
    case "birth":
      return sitesStandingLiterals.birth;
    case "failed":
      return sitesStandingLiterals.unpassed;
    case "unknown":
      return sitesStandingLiterals.unknown;
    default:
      return sitesStandingLiterals.version;
  }
})();

const SERVICES = [service(standing.preview.part), service("mailpit")];
const projectId = standing.change.mateProjectId!;
const draft = sitesDraftLiterals.change;
const previewSite = {
  kind: "preview",
  service: standing.preview.part,
  url: site("appstage"),
  observation: standing.preview,
  standing: previewAtAddress({
    read: { preview: [standing.preview], changes: [standing.change], history: [draft] },
    preview: standing.preview,
    projectId,
    activeVersion: {
      id: sitesStandingLiterals.unpassed.change.previewBuild.parts[0]!.appVersionId,
    },
  }).standing,
} as const;
const mate = {
  projectId,
  name: "Wren",
  sites: [
    previewSite,
    {
      kind: "draft",
      service: "appdev",
      url: site("appdev"),
      change: draft,
      version: { role: "draft", title: draft.title, number: draft.number },
    },
  ],
  tools: [{ service: "mailpit", url: site("mailpit") }],
  deployments: new Map(),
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
// The example hosts supply distinct address identities. Their frames use the kit's static page.
const kitAddresses = (mates: AppAddressesInput["mates"]) =>
  appAddresses({ places, mates, services: {}, addressTime }).map((address) =>
    panelAddress({ ...address, url: url(address.host.split(".")[0]!) }),
  );
const ADDRESSES = kitAddresses([mate]);
const UNREAD = kitAddresses([
  {
    ...mate,
    sites: [
      { ...previewSite, observation: undefined, standing: { kind: "unknown" } },
      ...mate.sites.slice(1),
    ],
  },
]);

const panel = useRightPanelStore.getState();
panel.open(THREAD_REF, "browser");
const startRole = ["work", "birth", "failed", "unknown", "arriving"].includes(STATE)
  ? "preview"
  : STATE;
const initialSite = ADDRESSES.find((address) => address.place === startRole);
if (initialSite !== undefined) panel.openService(THREAD_REF, initialSite.key, initialSite.url);

function Harness() {
  const [read, setRead] = useState(STATE !== "arriving");
  const addresses = read ? ADDRESSES : UNREAD;
  const { activeSurfaceId, surfaces } = useRightPanelStore((state) =>
    selectThreadRightPanelState(state.byThreadKey, THREAD_REF),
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
          <MateSitesMenu addresses={addresses} threadRef={THREAD_REF} />
        </div>
      </div>
      <RightPanelTabs
        activeSurfaceId={activeSurfaceId}
        addresses={addresses}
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
        onCloseSurface={noop}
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
          addresses={addresses}
          services={SERVICES}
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
