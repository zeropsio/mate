/**
 * The Browser tab in the right panel as the app lays it out at the owner's size: 1786 wide, the
 * left menu at 435 (`?menu=` for another), the panel at its default 540 beside the conversation.
 * The Sites button and Browser list open the same tabs. Each Preview standing can be opened
 * directly with `?state=`; Arrival starts without the standing and supplies it on press.
 *
 * Served by the dev server at `/design-browser.html`.
 */
import {
  sitesCopyLiterals,
  sitesDraftLiterals,
  sitesStandingLiterals,
} from "@t3tools/client-runtime/zerops/__fixtures__/mateStanding";
import { appAddresses, type AppAddressesInput } from "@t3tools/client-runtime/zerops";
import { mateAddresses, type MateAddressInput } from "@t3tools/client-runtime/zerops/mateAddresses";
import type { ZeropsTopologyService } from "@t3tools/client-runtime/zerops/topology";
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
import { BrowserSites } from "~/components/zerops/ZeropsBrowserSurface";
import { addressTime } from "~/components/zerops/browserSites.logic";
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
const loopback = preview.hostname === "localhost" || preview.hostname === "127.0.0.1";
const url = (name: string) => {
  const site = new URL(`?site=${name}`, preview);
  if (loopback) site.hostname = `${name}.localhost`;
  return site.href;
};
const service = (hostname: string): ZeropsTopologyService => ({
  hostname,
  serviceId: hostname,
  type: "nodejs@22",
  status: "ACTIVE",
  group: "runtimes",
  transient: false,
  ports: [],
  routes: [{ url: url(hostname), host: new URL(url(hostname)).host, port: 8000 }],
});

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

const SERVICES = [service(standing.preview.part), service("mailpit")];
const INPUT = {
  services: [
    {
      ...SERVICES[0]!,
      activeVersion: {
        id: sitesStandingLiterals.unpassed.change.previewBuild.parts[0]!.appVersionId,
      },
    },
    SERVICES[1]!,
  ],
  leases: sitesCopyLiterals.running.map((lease) => ({
    ...lease,
    devServers: lease.devServers.map((server) => ({ ...server, url: url(lease.alias) })),
  })),
  poolPairs: [{ pool: "dev", stages: [{ hostname: standing.preview.part }] }],
  mate: {
    projectId: standing.change.mateProjectId!,
    preview: {
      preview: [standing.preview],
      changes: [standing.change],
      history: [sitesDraftLiterals.change],
    },
    repositories: [sitesDraftLiterals.repo],
    copies: undefined,
  },
  environments: [
    {
      projectId: "p-stage",
      name: "Stage",
      role: "stage",
      routes: [
        {
          service: "web",
          url: url("stage"),
          version: { role: "stage", title: "Show notes by tag", at: "2026-11-28T08:18:00+01:00" },
        },
      ],
    },
    {
      projectId: "p-prod",
      name: "Production",
      role: "prod",
      routes: [
        {
          service: "web",
          url: url("production"),
          version: { role: "production", release: "v1.4.0", at: "2026-11-28T08:24:00+01:00" },
        },
      ],
    },
  ],
} satisfies MateAddressInput;
const ADDRESSES = mateAddresses(INPUT);
const UNREAD = mateAddresses({
  ...INPUT,
  mate: { ...INPUT.mate, preview: { preview: undefined, changes: undefined, history: undefined } },
});

function panelAddresses(
  addresses: ReadonlyArray<(typeof ADDRESSES)[number]>,
  activeUrl: string | undefined,
) {
  // Hosted kit assets share one origin. There, its fixture models the selected address.
  const shown = loopback ? addresses : addresses.filter(({ url }) => url === activeUrl);
  const places = shown.flatMap((address): AppAddressesInput["places"] => {
    const version = address.version;
    if (version?.role !== "stage" && version?.role !== "production") return [];
    return [
      {
        ...version,
        projectId: undefined,
        name: undefined,
        addresses: [address],
        versionKey: undefined,
      },
    ];
  });
  const sites = shown.flatMap((address): AppAddressesInput["mates"][number]["sites"] => {
    const version = address.version;
    if (address.role === "preview") {
      return [
        {
          ...address,
          kind: "preview",
          observation: standing.preview,
          standing: version?.role === "preview" ? version.standing : { kind: "unknown" },
        },
      ];
    }
    if (version?.role === "draft") {
      return [{ ...address, kind: "draft", change: sitesDraftLiterals.change, version }];
    }
    return address.role === undefined ? [{ ...address, kind: "tool" }] : [];
  });
  return appAddresses({
    places,
    mates: [{ projectId: INPUT.mate.projectId, name: "Mika", sites, deployments: new Map() }],
    services: {},
    addressTime,
  }).map((address) =>
    STATE === "unavailable" && address.kind === "preview"
      ? { ...address, answers: "empty" as const, line: ["Preview", "nothing accepted yet"] }
      : address,
  );
}

const panel = useRightPanelStore.getState();
panel.open(THREAD_REF, "browser");
if (STATE === "tabs" && loopback) {
  const draft = ADDRESSES.find((address) => address.role === "draft");
  if (draft !== undefined) panel.openService(THREAD_REF, draft.service, draft.url);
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
const initialSite = ADDRESSES.find((address) => address.role === startRole);
if (initialSite !== undefined) panel.openService(THREAD_REF, initialSite.service, initialSite.url);

function Harness() {
  const [read, setRead] = useState(STATE !== "arriving");
  const addresses = read ? ADDRESSES : UNREAD;
  const { activeSurfaceId, surfaces } = useRightPanelStore((state) =>
    selectThreadRightPanelState(state.byThreadKey, THREAD_REF),
  );
  const activeSite = surfaces.find((surface) => surface.id === activeSurfaceId);
  const appAddresses = panelAddresses(
    addresses,
    activeSite && "url" in activeSite ? activeSite.url : undefined,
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
        addresses={appAddresses}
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
          addresses={appAddresses}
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
