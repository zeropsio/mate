import type { PlaceAddresses } from "@t3tools/client-runtime/data";
import type { AppAddress } from "@t3tools/client-runtime/zerops/appAddresses";
import type { ComponentProps } from "react";

import { PlaceAddressRows } from "~/components/settingsNext/places/PlaceAddressRows";
import type { SettingsPlaceRow } from "~/components/settingsNext/places/places.logic";
import { PlacesView } from "~/components/settingsNext/places/PlacesView";

import { defineFlow } from "./mount";
import states from "./settings-places.states";

const live: SettingsPlaceRow = {
  id: "production",
  projectId: "platform-production",
  kind: "production",
  title: "Production",
  platform: "Zerops",
  tone: "success",
  text: "runs v0.1.10 · since 3 Dec, 08:26",
  reason: undefined,
  check: undefined,
  addresses: [],
};
const failed: SettingsPlaceRow = {
  ...live,
  tone: "danger",
  text: "v0.1.11 didn’t go live",
  reason: "The web service failed to start.",
};
const recovering: SettingsPlaceRow = {
  ...live,
  tone: "danger",
  text: "Down",
  reason: "v0.1.12 goes live · step 1 of 2",
};
const stage: SettingsPlaceRow = {
  ...live,
  id: "stage",
  projectId: undefined,
  title: "Stage",
  kind: "stage",
  platform: "Git branch p2-stage",
  text: "CI passed",
  addresses: [],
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
};
const outside: SettingsPlaceRow = {
  ...live,
  id: "outside-production",
  platform: "Outside Mate",
  projectId: undefined,
  tone: "neutral",
  text: "Mate doesn’t release here",
  addresses: [outsideAddress],
};
const withheld: SettingsPlaceRow = {
  ...live,
  projectId: undefined,
  platform: undefined,
  tone: "warning",
  text: "You can’t see this place",
};
const unfinished: SettingsPlaceRow = { ...withheld, text: "Setup isn't finished" };
const addresses: PlaceAddresses = {
  state: "ready",
  domains: [
    {
      routingId: "domain",
      domainName: "shop.example",
      routingDomains: ["shop.example"],
      targets: [{ serviceId: "web", serviceName: "web", port: 3000, path: "/" }],
      sslEnabled: true,
      face: "dns",
      url: "https://shop.example",
      resolvedIps: [],
      nameServers: [],
    },
  ],
  zerops: [
    {
      serviceId: "api",
      serviceName: "api",
      on: true,
      port: 3000,
      hosts: [{ port: 3000, host: "api-shop.zerops.app", url: "https://api-shop.zerops.app" }],
    },
    {
      serviceId: "web",
      serviceName: "web",
      on: true,
      port: 3000,
      hosts: [{ port: 3000, host: "web-shop.zerops.app", url: "https://web-shop.zerops.app" }],
    },
  ],
  ips: { sharedV4: "192.0.2.10", v6: "2001:db8::10", zoneHasSharedV4: false },
  portsState: "ready",
  ports: [],
  webTargets: [],
  portTargets: [],
  readsProject: false,
  nothingDeployed: false,
};

const example = {
  groupId: "shop",
  places: [live, stage],
  repositories: ["shop"],
  read: "known",
  information: (props) => (
    <PlaceAddressRows
      {...props}
      read={props.place.projectId === undefined ? undefined : addresses}
    />
  ),
} satisfies ComponentProps<typeof PlacesView>;

export default defineFlow(states, {
  view: PlacesView,
  frame: "page",
  states: {
    ladder: example,
    production: { ...example, place: live.id },
    "production-dns": { ...example, place: live.id, domain: "shop.example" },
    reading: { ...example, read: "reading", places: [], repositories: undefined },
    "release-failed": { ...example, places: [failed, stage] },
    "production-recovering": { ...example, places: [recovering, stage] },
    outside: { ...example, places: [outside] },
    withheld: { ...example, places: [withheld] },
    unfinished: { ...example, places: [unfinished] },
    unavailable: { ...example, read: "unavailable", places: [] },
  },
});
