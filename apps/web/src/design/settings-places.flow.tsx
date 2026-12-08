import type {
  AddressDomain,
  PlaceAddresses,
  PlaceSpendRead,
  PlaceTotals,
  SettingsAccessRead,
} from "@t3tools/client-runtime/data";
import type { ComponentProps } from "react";

import {
  PlaceInformationRows,
  type PlaceInformationProps,
} from "~/components/settingsNext/places/PlaceInformation";
import type {
  DevAddress,
  DevService,
  PlaceResources,
  SettingsPlaceRow,
  SettingsPlaceState,
} from "~/components/settingsNext/places/places.logic";
import { DevMateLine, DevMatesList } from "~/components/settingsNext/places/DevMates";
import { ServiceLineRow } from "~/components/settingsNext/places/PlaceServiceList";
import { PlacePageLink } from "~/components/settingsNext/SettingsSubPage";
import { PlacesDraftSettings } from "~/components/settingsNext/places/PlacesDraftSettings";
import { PlacesView } from "~/components/settingsNext/places/PlacesView";
import { ServicesByPlaceView } from "~/components/settingsNext/places/ServicesByPlace";
import { Button } from "~/components/ui/button";
import { Page } from "~/components/ui/page";

import { defineFlow } from "./mount";
import states from "./settings-places.states";

const production: SettingsPlaceRow = {
  id: "production",
  projectId: "platform-production",
  kind: "production",
  title: "Production",
  state: "running",
  tone: "success",
  text: "Running",
  version: "v0.1.0",
  since: "23:37",
  previewUrl: "https://weather-example.prg1.zerops.app",
  brought: "Brought an almanac theme · Build the weather dashboard · Set up the pooled parts",
  answering: ["weather", "web", "api"],
};
const failed: SettingsPlaceRow = {
  ...production,
  state: "failing",
  tone: "danger",
  text: "Down · the last deploy failed",
  version: "v2.3.9",
  since: "14:02",
  previewUrl: undefined,
  reason: "The web service failed its health check",
  problem: { what: "Production deploy failed", ask: "Find out why and fix it." },
};
const stage: SettingsPlaceRow = {
  ...production,
  id: "stage",
  projectId: "platform-stage",
  title: "Stage",
  kind: "stage",
  brought: undefined,
  since: "Dec 6",
  previewUrl: "https://web-harbor-stage.zerops.app",
  version: "main · 9c1e2a4",
  git: {
    kind: "source",
    branch: "harbor-stage",
    links: [
      {
        repo: "harbor",
        host: "GitHub",
        href: "https://github.com/example/harbor/tree/harbor-stage",
        repository: "https://github.com/example/harbor",
      },
    ],
  },
};
const stageEu: SettingsPlaceRow = {
  ...stage,
  id: "stage-eu",
  projectId: "platform-stage-eu",
  title: "Stage EU",
  state: "other",
  tone: "warning",
  text: "Deploying main · 9c1e2b1",
  previewUrl: undefined,
};
const gitStage: SettingsPlaceRow = {
  ...stage,
  id: "git-stage",
  projectId: undefined,
  state: "other",
  tone: "neutral",
  text: "CI passed.",
  since: undefined,
  previewUrl: undefined,
  version: undefined,
  git: {
    kind: "target",
    branch: "weather-stage",
    links: [
      {
        repo: "issues",
        host: "GitHub",
        href: "https://github.com/example/weather/tree/weather-stage",
        repository: "https://github.com/example/weather",
      },
    ],
  },
};
// The same Stage pushed to two repositories, each read by different people.
const gitStageRepositories: SettingsPlaceRow = {
  ...gitStage,
  git: {
    kind: "target",
    branch: "weather-stage",
    links: [
      ...(gitStage.git?.links ?? []),
      {
        repo: "forecast",
        host: "GitHub",
        href: "https://github.com/example/forecast/tree/weather-stage",
        repository: "https://github.com/example/forecast",
      },
    ],
  },
};
const outside: SettingsPlaceRow = {
  ...production,
  id: "outside-production",
  reason: "Outside Mate",
  projectId: undefined,
  state: "outside",
  tone: "neutral",
  text: "Mate doesn’t release here",
  version: undefined,
  since: undefined,
  previewUrl: undefined,
  brought: undefined,
  // Its one door, as `applicationPlaces` gives an outside production the address somebody gave.
  answering: ["main"],
  doors: [
    {
      service: "main",
      url: "https://external.example",
      host: "external.example",
      ownDomain: true,
      state: "live",
    },
  ],
};
const empty: SettingsPlaceRow = {
  ...production,
  id: undefined,
  projectId: undefined,
  state: "not-deployed",
  tone: "neutral",
  text: "Not live yet",
  reason: "Nothing has been put live",
  version: undefined,
  since: undefined,
  previewUrl: undefined,
  brought: undefined,
  slot: true,
};
const withheld: SettingsPlaceRow = {
  ...empty,
  id: "production",
  slot: false,
  state: "other",
  tone: "warning",
  text: "You have no access to it",
  reason: undefined,
  hidden: true,
};
const unfinished: SettingsPlaceRow = { ...withheld, hidden: false, text: "Setup isn't finished" };
const addresses: PlaceAddresses = {
  state: "ready",
  domains: [],
  zerops: [],
  addresses: [],
  ips: { sharedV4: "192.0.2.10", v6: "2001:db8::10", zoneHasSharedV4: false },
  portsState: "ready",
  ports: [],
  webTargets: [],
  portTargets: [],
  readsProject: false,
  nothingDeployed: false,
};
const weather: PlaceAddresses = {
  ...addresses,
  addresses: [
    {
      service: "weather",
      serviceId: "weather",
      port: 8080,
      url: "https://weather-example.prg1.zerops.app",
      host: "weather-example.prg1.zerops.app",
      ownDomain: false,
      state: "live",
    },
  ],
  zerops: [
    {
      serviceId: "weather",
      serviceName: "weather",
      on: true,
      port: 8080,
      hosts: [
        {
          port: 8080,
          host: "weather-example.prg1.zerops.app",
          url: "https://weather-example.prg1.zerops.app",
        },
      ],
    },
  ],
};
const ownDomain: AddressDomain = {
  routingId: "domain",
  domainName: "harbor.example",
  routingDomains: ["harbor.example"],
  targets: [{ serviceId: "web", serviceName: "web", port: 3000, path: "/" }],
  sslEnabled: true,
  face: "live",
  url: "https://harbor.example",
  resolvedIps: ["192.0.2.10"],
  nameServers: [],
};
const harborAddresses: PlaceAddresses = {
  ...addresses,
  addresses: [
    {
      service: "web",
      serviceId: "web",
      port: 3000,
      url: "https://harbor.example",
      host: "harbor.example",
      ownDomain: true,
      state: "live",
    },
    {
      service: "web",
      serviceId: "web",
      port: 3000,
      url: "https://www.harbor.example",
      host: "www.harbor.example",
      ownDomain: true,
      state: "pending",
    },
    {
      service: "web",
      serviceId: "web",
      port: 3000,
      url: "https://web-harbor.zerops.app",
      host: "web-harbor.zerops.app",
      ownDomain: false,
      state: "live",
    },
    {
      service: "api",
      serviceId: "api",
      port: 3000,
      url: "https://api-harbor.zerops.app",
      host: "api-harbor.zerops.app",
      ownDomain: false,
      state: "live",
    },
  ],
  domains: [
    ownDomain,
    {
      ...ownDomain,
      routingId: "www",
      domainName: "www.harbor.example",
      routingDomains: ["www.harbor.example"],
      face: "dns",
      url: "https://www.harbor.example",
      resolvedIps: [],
    },
  ],
  zerops: [
    {
      serviceId: "web",
      serviceName: "web",
      on: true,
      port: 3000,
      hosts: [{ port: 3000, host: "web-harbor.zerops.app", url: "https://web-harbor.zerops.app" }],
    },
    {
      serviceId: "api",
      serviceName: "api",
      on: true,
      port: 3000,
      hosts: [{ port: 3000, host: "api-harbor.zerops.app", url: "https://api-harbor.zerops.app" }],
    },
  ],
};
const stageAddresses: PlaceAddresses = {
  ...addresses,
  addresses: [
    {
      service: "web",
      serviceId: "web",
      port: 3000,
      url: "https://web-harbor-stage.zerops.app",
      host: "web-harbor-stage.zerops.app",
      ownDomain: false,
      state: "live",
    },
  ],
  zerops: [
    {
      serviceId: "web",
      serviceName: "web",
      on: true,
      port: 3000,
      hosts: [
        {
          port: 3000,
          host: "web-harbor-stage.zerops.app",
          url: "https://web-harbor-stage.zerops.app",
        },
      ],
    },
  ],
};
const euAddresses: PlaceAddresses = {
  ...addresses,
  addresses: [
    {
      service: "web",
      serviceId: "web",
      port: 3000,
      url: "https://web-harbor-eu.zerops.app",
      host: "web-harbor-eu.zerops.app",
      ownDomain: false,
      state: "live",
    },
  ],
  zerops: [
    {
      serviceId: "web",
      serviceName: "web",
      on: true,
      port: 3000,
      hosts: [
        { port: 3000, host: "web-harbor-eu.zerops.app", url: "https://web-harbor-eu.zerops.app" },
      ],
    },
  ],
};
const never = () => {};
const draftSettings = {
  ladder: undefined,
  nameOf: () => undefined,
  app: {
    people: null,
    modes: {
      controls: { blocked: false, choose: never, setAutomatic: never, setNewWorkStart: never },
      settled: true,
      rows: {
        rows: [{ mode: "step-by-step", chosen: true, offered: true, lowering: false }],
        newWorkStart: "ask",
        switch: undefined,
      },
    },
  },
} satisfies Omit<ComponentProps<typeof PlacesDraftSettings>, "change">;

const link = <PlacePageLink groupId="weather" place="weather-stage" sub="vault" />;
/** The place's Addresses page, on one domain where the row names it. */
const addressesLink = (domain?: string) => (
  <PlacePageLink domain={domain} groupId="weather" place="weather-stage" sub="addresses" />
);
const weatherVault = { kind: "edit", line: "1 value", link } as const;
const weatherResources = {
  kind: "known",
  services: [
    {
      serviceId: "weather-app",
      hostname: "app",
      mark: "runtime",
      type: "Node.js 22",
      scaling: "1 container",
      usage: {
        containers: 1,
        cores: { used: 0.12, limit: 1 },
        memoryGb: { used: 0.41, limit: 1 },
        diskGb: { used: 1.3, limit: 5 },
      },
    },
    {
      serviceId: "weather-db",
      hostname: "db",
      mark: "data",
      type: "PostgreSQL 16",
      scaling: "1 container",
      usage: {
        containers: 1,
        cores: { used: 0.04, limit: 1 },
        memoryGb: { used: 0.88, limit: 1 },
        diskGb: { used: 2.6, limit: 10 },
      },
    },
  ],
  total: {
    containers: 2,
    cores: { used: 0.16, limit: 2 },
    memoryGb: { used: 1.29, limit: 2 },
    diskGb: { used: 3.9, limit: 15 },
  },
} satisfies PlaceResources;
const harborUsage = (cores: number, memoryGb: number, diskGb: number) => ({
  containers: 1,
  cores: { used: cores, limit: 1 },
  memoryGb: { used: memoryGb, limit: 0.5 },
  diskGb: { used: diskGb, limit: 1 },
});
const harborService = (serviceId: string, hostname: string, type: string, scaling: string) =>
  ({ serviceId, hostname, mark: "runtime", type, scaling }) as const;
const harborResources = {
  kind: "known",
  services: [
    {
      ...harborService("harbor-web", "web", "Static 1.0", "2 of 1–4"),
      mark: "static",
      // RAM near its limit: the meter's tone says it without numbers.
      usage: { ...harborUsage(0.2, 0.46, 0.3), containers: 2 },
    },
    {
      ...harborService("harbor-api", "api", "Bun 1.2", "1 container"),
      usage: harborUsage(0.1, 0.2, 0.2),
    },
  ],
  total: {
    containers: 2,
    cores: { used: 0.3, limit: 2 },
    memoryGb: { used: 0.6, limit: 1 },
    diskGb: { used: 0.5, limit: 2 },
  },
} satisfies PlaceResources;
const harborStageResources = {
  kind: "known",
  services: [
    {
      ...harborService("harbor-stage-web", "web", "Static 1.0", "1 container"),
      mark: "static",
      usage: harborUsage(0.04, 0.1, 0),
    },
  ],
  total: harborUsage(0.04, 0.1, 0),
} satisfies PlaceResources;
/** What each place of Harbor cost over the last 30 days. */
const harborSpend = {
  devUsd: 6.69,
  byProject: { "platform-production": 12.4, "platform-stage": 0.45, "platform-stage-eu": 0.38 },
  byMate: { juno: 6.69 },
} satisfies PlaceTotals;
const harborServiceSpend = {
  kind: "read",
  services: [
    { serviceId: "harbor-web", name: "web", core: false, usd: 8.12 },
    { serviceId: "harbor-api", name: "api", core: false, usd: 4.06 },
    // A Serious core costs: it is a row of the band.
    { serviceId: "harbor-core", name: "core", core: true, usd: 0.22 },
  ],
  outsideServicesUsd: 0,
} satisfies PlaceSpendRead;
const harborStageServiceSpend = {
  kind: "read",
  services: [
    { serviceId: "harbor-stage-web", name: "web", core: false, usd: 0.45 },
    // A Lightweight core costs nothing: no row.
    { serviceId: "harbor-stage-core", name: "core", core: true, usd: 0 },
  ],
  outsideServicesUsd: 0,
} satisfies PlaceSpendRead;
const weatherAccess = {
  state: "known",
  repositories: [{ repo: "issues", access: "public", readers: [] }],
} satisfies NonNullable<SettingsAccessRead["stages"][string]>;
const weatherRepositoriesAccess = {
  state: "known",
  repositories: [
    ...weatherAccess.repositories,
    { repo: "forecast", access: "listed", readers: ["ada", "bo"] },
  ],
} satisfies NonNullable<SettingsAccessRead["stages"][string]>;

function WeatherInformation({
  vault = weatherVault,
  ...props
}: PlaceInformationProps & {
  readonly vault?: ComponentProps<typeof PlaceInformationRows>["vault"];
}) {
  return (
    <PlaceInformationRows
      {...props}
      addresses={weather}
      addressesLink={addressesLink}
      resources={weatherResources}
      vault={vault}
    />
  );
}

function HarborInformation({
  reader = false,
  billing = true,
  ...props
}: PlaceInformationProps & {
  readonly reader?: boolean;
  /** Whether Zerops answers the reader's billing reads. */
  readonly billing?: boolean;
}) {
  const { place } = props;
  const production = place.kind === "production";
  return (
    <PlaceInformationRows
      {...props}
      addresses={
        production ? harborAddresses : place.id === "stage-eu" ? euAddresses : stageAddresses
      }
      addressesLink={addressesLink}
      resources={production ? harborResources : harborStageResources}
      spend={
        !billing ? { kind: "unknown" } : production ? harborServiceSpend : harborStageServiceSpend
      }
      vault={{
        kind: reader ? "read" : "edit",
        line: production ? "23 values" : "18 values",
        link,
      }}
    />
  );
}

const example = {
  groupId: "places-example",
  read: "known",
  drafts: <PlacesDraftSettings {...draftSettings} change />,
  information: PlaceInformationRows,
} satisfies Omit<ComponentProps<typeof PlacesView>, "places">;
const stageSetup = {
  control: (
    <Button size="sm" variant="secondary">
      Add a Stage…
    </Button>
  ),
};
const wizzard = { ...example, places: [production], information: WeatherInformation, stageSetup };
const runs = (said: string) => ({ kind: "runs", said }) as const;
const lacks = { kind: "lacks" } as const;
/**
 * Harbor's places side by side: Production runs a cache neither Stage has, Juno's Dev a pool
 * beside its computer.
 */
const harborServices = (
  <ServicesByPlaceView
    spend={harborSpend}
    table={{
      columns: [
        { key: "dev", title: "Dev", note: undefined, cost: { kind: "dev" } },
        {
          key: "stage",
          title: "Stage",
          note: undefined,
          cost: { kind: "project", projectId: "platform-stage" },
        },
        {
          key: "stage-eu",
          title: "Stage EU",
          note: undefined,
          cost: { kind: "project", projectId: "platform-stage-eu" },
        },
        {
          key: "production",
          title: "Production",
          note: undefined,
          cost: { kind: "project", projectId: "platform-production" },
        },
      ],
      rows: [
        {
          key: "web",
          title: "web",
          type: "Node.js 22",
          mate: undefined,
          cells: [lacks, runs("1 of 1–10"), runs("1 of 1–10"), runs("3 of 2–6")],
        },
        {
          key: "api",
          title: "api",
          type: "Go 1",
          mate: undefined,
          cells: [lacks, runs("1 container"), runs("1 container"), runs("2 of 1–4")],
        },
        {
          key: "cache",
          title: "cache",
          type: "Valkey 7.2",
          mate: undefined,
          cells: [lacks, lacks, lacks, runs("HA · 3")],
        },
        {
          key: "webpool",
          title: "webpool",
          type: "Pool",
          mate: undefined,
          cells: [runs("3 of 0–3"), lacks, lacks, lacks],
        },
        {
          key: "juno",
          title: "Juno",
          type: undefined,
          mate: "juno",
          cells: [runs("Mate computer and 1 service"), lacks, lacks, lacks],
        },
      ],
    }}
  />
);
const harbor = {
  ...example,
  servicesByPlace: harborServices,
  places: [failed, stage, stageEu],
  information: HarborInformation,
  spend: harborSpend,
  fixer: { mate: "Juno", ask: never },
  stageSetup,
  drafts: (
    <PlacesDraftSettings
      {...draftSettings}
      change
      app={{
        ...draftSettings.app,
        modes: {
          ...draftSettings.app.modes,
          rows: {
            ...draftSettings.app.modes.rows,
            rows: [{ mode: "straight-to-main", chosen: true, offered: true, lowering: false }],
            newWorkStart: "newest",
          },
        },
      }}
    />
  ),
};

const use = (
  containers: number,
  [cores, coresLimit]: readonly [number, number],
  [ram, ramLimit]: readonly [number, number],
  [disk, diskLimit]: readonly [number, number],
) => ({
  containers,
  cores: { used: cores, limit: coresLimit },
  memoryGb: { used: ram, limit: ramLimit },
  diskGb: { used: disk, limit: diskLimit },
});
// A Mate's own project as Dev reads it (KRLS t1 and p2-team, read 8 Dec 2026): its computer, its
// Draft pool and its Preview.
const part = (
  owner: string,
  hostname: string,
  type: string,
  service: Pick<DevService, "name" | "kind" | "mark" | "scaling" | "usage">,
): DevService => ({
  row: {
    hostname,
    under: undefined,
    type,
    compute: true,
    code: undefined,
    platform: {
      isControlPlane: hostname === "zcp",
      kind: "service",
      service: {
        serviceId: `${owner}-${hostname}`,
        hostname,
        type,
        status: "ACTIVE",
        group: "runtimes",
        transient: false,
        routes: [],
        ports: [],
      },
      statusLabel: "Active",
      statusNeedsWord: false,
      typeLabel: type,
      dashboardUrl: `https://app.zerops.io/service-stack/${owner}-${hostname}`,
      metrics: [],
    },
  },
  serviceId: `${owner}-${hostname}`,
  ...service,
});
const computer = (owner: string, usage: DevService["usage"]) =>
  part(owner, "zcp", "zcp@1", {
    name: "Mate computer",
    kind: "zcp · Zerops Control Plane",
    mark: "computer",
    scaling: "1 container",
    usage,
  });
const theoServices: ReadonlyArray<DevService> = [
  computer("theo", use(1, [0.2, 2], [0.66, 3.5], [0.33, 2])),
  part("theo", "apppool", "swarm@1", {
    name: "Draft pool",
    kind: "apppool · dev pool",
    mark: "pool",
    scaling: "3 of 0–3",
    usage: use(3, [0.11, 3], [0.17, 1.25], [0, 3]),
  }),
  part("theo", "appstage", "bun@1.4", {
    name: "Preview",
    kind: "appstage · Bun 1.4",
    mark: "runtime",
    scaling: "1 of 1–10",
    usage: use(1, [0.03, 1], [0.06, 0.5], [0, 1]),
  }),
];
const theoAddress = (
  title: string,
  place: "draft" | "preview",
  host: string,
  number?: number,
): DevAddress => ({
  key: `${place}:${host}`,
  title,
  address: {
    key: `${place}:${host}`,
    host,
    url: `https://${host}`,
    place,
    kind: place,
    mate: { projectId: "theo-project", name: "Theo" },
    ...(number === undefined ? {} : { change: { repo: "app", number } }),
    answers: "serves",
    tab: host,
    line: [],
    versionKey: undefined,
  },
});
const devMates = (
  <DevMatesList>
    <DevMateLine
      addresses={[
        theoAddress("Draft #22", "draft", "apppool-3d28-4001.prg1.zerops.app", 22),
        theoAddress("Preview", "preview", "appstage-3d28-3000.prg1.zerops.app"),
      ]}
      automated={false}
      face={{ tint: "sky", state: "done" }}
      onOpen={() => {}}
      render={<a href="?state=dev-mates" />}
      name="Theo"
      state={{ text: "#22 ready to accept" }}
    />
    {theoServices.map((service, at) => (
      <ServiceLineRow
        key={service.serviceId}
        led
        line={service}
        usd={[0.0113, 0.0038, 0.002][at]}
      />
    ))}
    <DevMateLine
      addresses={[]}
      automated
      face={{ tint: "olive", state: "idle" }}
      onOpen={() => {}}
      render={<a href="?state=dev-mates" />}
      name="Auto"
      state={{ text: "No draft open" }}
    />
    <ServiceLineRow
      led
      line={computer("auto", use(1, [0.69, 2], [0.71, 5.5], [1, 2]))}
      usd={1.6208}
    />
  </DevMatesList>
);

function PlacesFixture(props: ComponentProps<typeof PlacesView>) {
  return (
    <div className="grid min-h-full grid-cols-[minmax(0,1fr)] md:grid-cols-[435px_minmax(0,1fr)]">
      <div
        aria-hidden="true"
        className="hidden border-sidebar-border border-e bg-sidebar md:block"
      />
      <Page>
        <PlacesView {...props} />
      </Page>
    </div>
  );
}

export default defineFlow<
  (typeof states.states)[number],
  ComponentProps<typeof PlacesView>,
  SettingsPlaceState
>(states, {
  view: PlacesFixture,
  frame: "page",
  states: {
    wizzard,
    "wizzard-vault-reading": {
      ...wizzard,
      information: (props) => (
        <WeatherInformation {...props} vault={{ kind: "pending", line: "Reading values", link }} />
      ),
    },
    "wizzard-vault-failed": {
      ...wizzard,
      information: (props) => (
        <WeatherInformation
          {...props}
          vault={{ kind: "read", line: "Couldn't read values", link }}
        />
      ),
    },
    "drafts-unavailable": {
      ...wizzard,
      drafts: (
        <PlacesDraftSettings
          {...draftSettings}
          app={{
            ...draftSettings.app,
            modes: { ...draftSettings.app.modes, rows: undefined },
          }}
          change={false}
        />
      ),
    },
    "harbor-failing": harbor,
    "dev-mates": { ...wizzard, mates: devMates },
    fresh: {
      ...example,
      places: [empty],
      stageSetup,
      actions: () => ({
        control: (
          <Button size="sm" variant="secondary">
            Put it live…
          </Button>
        ),
      }),
    },
    "harbor-dns": { ...harbor, place: failed.id },
    "harbor-no-billing": {
      ...harbor,
      spend: undefined,
      information: (props) => <HarborInformation {...props} billing={false} />,
    },
    "harbor-read-only": {
      ...harbor,
      fixer: undefined,
      information: (props) => <HarborInformation {...props} reader />,
      stageSetup: undefined,
      drafts: <PlacesDraftSettings {...draftSettings} change={false} />,
    },
    "git-stage": {
      ...example,
      places: [production, gitStage],
      information: (props) =>
        props.place.git === undefined ? (
          <WeatherInformation {...props} />
        ) : (
          <PlaceInformationRows {...props} gitAccess={weatherAccess} />
        ),
    },
    "git-stage-repositories": {
      ...example,
      places: [production, gitStageRepositories],
      information: (props) =>
        props.place.git === undefined ? (
          <WeatherInformation {...props} />
        ) : (
          <PlaceInformationRows {...props} gitAccess={weatherRepositoriesAccess} />
        ),
    },
    reading: {
      ...example,
      read: "reading",
      places: [],
      drafts: (
        <PlacesDraftSettings
          {...draftSettings}
          app={{
            ...draftSettings.app,
            modes: { ...draftSettings.app.modes, rows: undefined, settled: false },
          }}
          change={false}
        />
      ),
    },
    outside: { ...example, places: [outside] },
    withheld: { ...example, places: [withheld], information: () => null },
    unfinished: { ...example, places: [unfinished] },
    unavailable: { ...example, read: "unavailable", places: [] },
  },
});
