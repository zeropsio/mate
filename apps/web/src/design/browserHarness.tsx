/**
 * The Browser tab in the right panel as the app lays it out at the owner's size: 1786 wide, the
 * left menu at 435 (`?menu=` for another), the panel at its default 540 beside the conversation.
 * `?tab=list` (the default) shows the sites list; `?tab=site` an open site's tab; `?tab=app` the
 * stage's tab, Your app, named by the application with the change it has; `?max=1` the
 * panel expanded over the conversation. `?theme=dark` for dark.
 *
 * The real `BrowserSites` and `ServiceBrowserPanels` in the real
 * `RightPanelTabs`, over nextstore's invented sites. Served by the dev server at
 * `/design-browser.html`. Fixtures only: nothing here ships, and no route imports this module.
 */
import type { ZeropsTopologyService } from "@t3tools/client-runtime/zerops/topology";
import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";

import { RightPanelTabs } from "~/components/RightPanelTabs";
import { ServiceBrowserPanels } from "~/components/ServiceBrowserPanel";
import { BrowserSites } from "~/components/zerops/ZeropsBrowserSurface";
import { resolveRightPanelAvailability } from "~/rightPanelKinds";
import type { RightPanelSurface } from "~/rightPanelStore";
import { mateAddresses } from "@t3tools/client-runtime/zerops/mateAddresses";
import "../index.css";
import previewPage from "./browser-preview.htm?url&no-inline";
import { minutesAgo } from "./time.fixtures";

const params = new URLSearchParams(location.search);
const TAB = params.get("tab") ?? "list";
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

const SERVICES = [
  service("medusadev"),
  service("medusastage"),
  service("nextstoredev"),
  service("nextstorestage"),
  service("mailpit"),
];

const ADDRESSES = mateAddresses({
  services: SERVICES,
  environments: [
    {
      projectId: "p-prod",
      name: "nextstore production",
      role: "prod",
      routes: [
        { service: "medusa", url: url("medusa-production") },
        { service: "nextstore", url: url("nextstore-production") },
      ],
    },
  ],
});

const SITE = ADDRESSES.find((address) => address.service === "nextstore production")!;
const SURFACES: RightPanelSurface[] = [
  { id: "browser", kind: "browser" },
  { id: `service:${SITE.service}`, kind: "browser", service: SITE.service, url: SITE.url },
  {
    id: "service:nextstorestage",
    kind: "browser",
    service: "nextstorestage",
    url: url("nextstorestage"),
  },
];
const YOUR_APP = {
  name: "nextstore",
  has: new Map([
    [
      "nextstorestage",
      {
        phraseKey: "preview-version" as const,
        title: "Show how many people signed the guestbook",
        at: minutesAgo(38),
        version: 3,
      },
    ],
  ]),
};

function Harness() {
  const [active, setActive] = useState(
    TAB === "site" ? SURFACES[1]!.id : TAB === "app" ? SURFACES[2]!.id : "browser",
  );
  return (
    <div className="flex h-screen bg-background text-foreground">
      <div className="shrink-0 border-e border-border bg-sidebar" style={{ width: MENU }} />
      <div className="min-w-0 flex-1" />
      <RightPanelTabs
        activeSurfaceId={active}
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
        onActivate={(surface) => setActive(surface.id)}
        onAdd={noop}
        onAddTerminal={noop}
        onCloseAllSurfaces={noop}
        onCloseOtherSurfaces={noop}
        onCloseSurface={noop}
        onCloseSurfacesToRight={noop}
        onCopyFilePath={noop}
        pendingSurfaceIds={new Set()}
        surfaces={SURFACES}
        terminalLabelsById={new Map()}
        widthStorageKey="mate:design-browser:panel-width"
      >
        {active === "browser" ? (
          <div className="min-h-0 flex-1 overflow-y-auto">
            <div className="px-4 pt-4 pb-6">
              <BrowserSites addresses={ADDRESSES} threadRef={THREAD_REF} />
            </div>
          </div>
        ) : null}
        <ServiceBrowserPanels
          activeSurfaceId={active}
          addresses={ADDRESSES}
          services={SERVICES}
          surfaces={SURFACES}
          yourApp={YOUR_APP}
        />
      </RightPanelTabs>
    </div>
  );
}

const host = document.getElementById("design");
if (host) {
  createRoot(host).render(
    <StrictMode>
      <Harness />
    </StrictMode>,
  );
}
