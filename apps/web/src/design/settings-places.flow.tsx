import type { AddressDomain, PlaceAddresses } from "@t3tools/client-runtime/data";
import type { AppAddress } from "@t3tools/client-runtime/zerops/placeAddresses";
import type { ComponentProps } from "react";

import {
  PlaceInformationRows,
  type PlaceInformationProps,
} from "~/components/settingsNext/places/PlaceInformation";
import type {
  SettingsPlaceRow,
  SettingsPlaceState,
} from "~/components/settingsNext/places/places.logic";
import { PlacesDraftSettings } from "~/components/settingsNext/places/PlacesDraftSettings";
import { PlacesView } from "~/components/settingsNext/places/PlacesView";
import { ValuesVault } from "~/components/settingsNext/values/ValuesVault";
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
  version: "v0.1.0 · 23:37",
  brought: "Brought an almanac theme · Build the weather dashboard · Set up the pooled parts",
  addresses: [],
};
const failed: SettingsPlaceRow = {
  ...production,
  state: "failing",
  tone: "danger",
  text: "Down · the last deploy failed",
  version: "v2.4.0 · 14:02 · runs v2.3.9",
  brought: "Brought delivery estimates · Show stock at checkout",
  problem: { what: "Production deploy failed", ask: "Find out why and fix it." },
  failedDeploy: { kind: "place", id: "production" },
};
const stage: SettingsPlaceRow = {
  ...production,
  id: "stage",
  projectId: "platform-stage",
  title: "Stage",
  kind: "stage",
  brought: undefined,
  version: "main · 9c1e2a4",
};
const stageEu: SettingsPlaceRow = {
  ...stage,
  id: "stage-eu",
  projectId: "platform-stage-eu",
  title: "Stage EU",
  state: "other",
  tone: "warning",
  text: "Deploying",
};
const gitStage: SettingsPlaceRow = {
  ...stage,
  projectId: undefined,
  state: "other",
  tone: "neutral",
  text: "CI passed.",
  version: undefined,
  git: {
    branch: "weather-stage",
    links: [
      {
        repo: "weather",
        host: "GitHub",
        href: "https://github.com/example/weather/tree/weather-stage",
      },
    ],
  },
};
const outsideAddress: AppAddress = {
  key: "outside-web",
  place: "production",
  kind: "production",
  host: "external.example",
  url: "https://external.example",
  answers: "unknown",
  tab: "Production",
  line: [],
  versionKey: undefined,
  state: "live",
  open: false,
};
const outside: SettingsPlaceRow = {
  ...production,
  id: "outside-production",
  platform: "Outside Mate",
  projectId: undefined,
  state: "outside",
  tone: "neutral",
  text: "Mate doesn’t release here",
  version: undefined,
  brought: undefined,
  addresses: [outsideAddress],
};
const empty: SettingsPlaceRow = {
  ...production,
  id: undefined,
  projectId: undefined,
  state: "not-deployed",
  tone: "neutral",
  text: "Not live yet",
  reason: "Production is where people use it. A Mate puts it live once there is code.",
  version: undefined,
  brought: undefined,
  slot: true,
};
const withheld: SettingsPlaceRow = {
  ...empty,
  id: "production",
  slot: false,
  state: "other",
  tone: "warning",
  text: "Zerops doesn’t show you this place",
  reason: undefined,
  hidden: true,
};
const unfinished: SettingsPlaceRow = { ...withheld, hidden: false, text: "Setup isn't finished" };
const addresses: PlaceAddresses = {
  state: "ready",
  domains: [],
  zerops: [],
  ips: { sharedV4: "192.0.2.10", v6: "2001:db8::10", zoneHasSharedV4: false },
  portsState: "ready",
  ports: [],
  webTargets: [],
  portTargets: [],
  readsProject: false,
  nothingDeployed: false,
  addresses: [],
  open: [],
  lacksOwnDomain: false,
};
const weather: PlaceAddresses = {
  ...addresses,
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
      rows: {
        rows: [{ mode: "step-by-step", chosen: true, offered: true, lowering: false }],
        newWorkStart: "ask",
        switch: undefined,
      },
      rule: {
        kind: "known",
        mode: "step-by-step",
        rows: {
          rows: [{ mode: "step-by-step", chosen: true, offered: true, lowering: false }],
          newWorkStart: "ask",
          switch: undefined,
        },
        changeable: true,
      } as const,
    },
  },
} satisfies Omit<ComponentProps<typeof PlacesDraftSettings>, "change">;

const weatherVault = { kind: "edit", line: "1 value" } as const;

function WeatherInformation({
  vault = weatherVault,
  ...props
}: PlaceInformationProps & {
  readonly vault?: ComponentProps<typeof PlaceInformationRows>["vault"];
}) {
  return (
    <PlaceInformationRows
      {...props}
      accessLine="Owners and Admins change it"
      addresses={weather}
      onAddDomain={never}
      vault={vault}
    />
  );
}

function HarborInformation(props: PlaceInformationProps) {
  const { place } = props;
  const production = place.kind === "production";
  return (
    <PlaceInformationRows
      {...props}
      accessLine={
        production ? "Owners and Admins change it · 3 Developers read" : "Everyone working here"
      }
      addresses={
        production ? harborAddresses : place.id === "stage-eu" ? euAddresses : stageAddresses
      }
      onAddDomain={never}
      vault={{
        kind: props.structure ? "edit" : "read",
        line: production ? "23 values" : "18 values",
      }}
    />
  );
}

const example = {
  groupId: "places-example",
  read: "known",
  structure: true,
  drafts: <PlacesDraftSettings {...draftSettings} change />,
  information: PlaceInformationRows,
} satisfies Omit<ComponentProps<typeof PlacesView>, "places">;
const stageSetup = {
  action: (
    <Button size="sm" variant="secondary">
      Add a Stage
    </Button>
  ),
};
const wizzard = { ...example, places: [production], information: WeatherInformation, stageSetup };
const harbor = {
  ...example,
  places: [failed, stage, stageEu],
  information: HarborInformation,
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
          rule: {
            kind: "known",
            mode: "straight-to-main",
            rows: {
              switch: undefined,
              rows: [{ mode: "straight-to-main", chosen: true, offered: true, lowering: false }],
              newWorkStart: "newest",
            },
            changeable: true,
          } as const,
        },
      }}
    />
  ),
};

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
        <WeatherInformation {...props} vault={{ kind: "pending", line: "Reading values" }} />
      ),
    },
    "wizzard-vault-failed": {
      ...wizzard,
      information: (props) => (
        <WeatherInformation
          {...props}
          vault={{
            kind: "read",
            line: "Couldn't read values",
            panel: (
              <ValuesVault
                actor="environment"
                who={{ kind: "environment", name: "Production" }}
                view={{ status: "failed", complete: false, scopes: [], notLive: [] }}
                pending={new Map()}
                restarting={new Set()}
                impactOf={() => ({ restart: [], unread: false, literal: [] })}
                onWrite={async () => ({ ok: false, code: null, message: null })}
                onRestart={async () => {}}
                onRetry={never}
              />
            ),
          }}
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
            modes: { ...draftSettings.app.modes, rows: undefined, rule: { kind: "unavailable" } },
          }}
          change={false}
        />
      ),
    },
    "harbor-failing": harbor,
    fresh: {
      ...example,
      places: [empty],
      actions: () => (
        <div className="px-3 pb-2">
          <Button size="sm" variant="secondary">
            Already live elsewhere
          </Button>
        </div>
      ),
    },
    "harbor-dns": { ...harbor, place: failed.id, domain: "www.harbor.example" },
    "harbor-read-only": {
      ...harbor,
      structure: false,
      fixer: undefined,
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
          <PlaceInformationRows {...props} accessLine="weather: Anyone can read it" />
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
            modes: { ...draftSettings.app.modes, rows: undefined, rule: { kind: "reading" } },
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
