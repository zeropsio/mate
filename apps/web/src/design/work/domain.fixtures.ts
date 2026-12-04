import type { AddressDomain } from "@t3tools/client-runtime/data";
import type { ComponentProps } from "react";

import type { FirstReleaseLiveView } from "~/components/zerops/work/MergedStep";
import type { WorkDomainStep, ProductionDomain } from "~/components/zerops/work/WorkDomainStep";

import addressStates from "../addresses.fixtures";

const noAction = () => {};
const { place, ...ctx } = addressStates.fresh.contents!.body;
const release = { tag: "v0.1.0", since: "2026-12-03T21:52:00Z" };
const address = place.zerops[0]!.hosts[0]!;
const dns = addressStates.faces.contents!.body.place.domains[1]!;

function production(
  offer: ProductionDomain["offer"],
  face?: AddressDomain["face"],
  sslError?: string,
): ProductionDomain {
  const domain: AddressDomain | undefined =
    face === undefined
      ? undefined
      : { ...dns, face, ...(sslError === undefined ? {} : { sslError }) };
  const route = domain === undefined ? undefined : [domain];
  return {
    ctx: { ...ctx, canWrite: true, hold: false },
    place: { ...place, domains: route ?? [] },
    route: face === "live" ? undefined : route,
    pending: face === "live" ? undefined : domain,
    offer,
    evidence: {
      lacksOwnDomain: face !== "live",
      manageAddresses: true,
      runEnded: offer === "ending",
      face,
    },
  };
}

const live = (domain: ProductionDomain): ComponentProps<typeof FirstReleaseLiveView> => ({
  address,
  domain,
  number: 1,
  onBack: noAction,
  onDomain: noAction,
  onLater: noAction,
  release,
  title: "Contact page",
});
const step = (
  face?: AddressDomain["face"],
  sslError?: string,
): ComponentProps<typeof WorkDomainStep> => ({
  back: { label: "#1", press: noAction },
  domain: production(face === "live" ? "none" : "line", face, sslError),
  onClose: noAction,
  release,
});

export const liveStates = {
  L5: {
    kind: "arrival",
    initial: { ...live(production("none")), address: undefined, domain: undefined },
    props: live(production("ending")),
  },
  L1: live(production("line")),
  "L1-domain-pending": live(production("line", "dns")),
} as const;
export const domainStates = {
  "LD-add": step(),
  "LD-adding": step("adding"),
  "LD-dns": step("dns"),
  "LD-else": step("elsewhere"),
  "LD-cert": step("certificate"),
  "LD-certfail": step("certificate-failed", "the DNS challenge expired"),
  "LD-live": step("live"),
  "LD-removing": step("removing"),
};
