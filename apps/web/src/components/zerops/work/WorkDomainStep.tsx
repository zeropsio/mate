import {
  lacksOwnDomain,
  type AddressDomain,
  type PlaceAddresses,
} from "@t3tools/client-runtime/data";
import { ArrowUpRightIcon, ChevronRightIcon } from "lucide-react";
import { useMemo, type ComponentProps } from "react";

import { Button, InlineButton } from "~/components/ui/button";
import { Loading } from "~/components/ui/loading";
import { Text } from "~/components/ui/text";
import { domainOffer } from "@t3tools/client-runtime/zerops/work/domainOffer";
import { usePlaceAddresses } from "~/zerops/ownDomain";
import { putLiveAddress } from "~/zerops/putLive.logic";
import { useProjectRoleOffers } from "~/zerops/usePlatformCapabilities";
import { useAccountOrgId } from "~/zerops/ZeropsAccountData";

import { AddDomainForm, CheckNow, type DomainWriteContext } from "../addresses/AddressesDomains";
import { useAddressWriter } from "../addresses/AddressesSheetContainer";
import {
  atCloudflare,
  dnsProvider,
  domainFaceWords,
  domainRoutings,
  recordsFound,
  recordsOf,
  withOwnWrites,
} from "../addresses/addresses.logic";
import { Trouble } from "../addresses/AddressesSheetBits";
import { DnsRecords } from "../addresses/DnsRecords";
import { WorkDetailFrame } from "./WorkDetailFrame";
import { workMoment } from "./workTime";

type OpenAddress = NonNullable<ReturnType<typeof putLiveAddress>>;

export interface ProductionDomain {
  readonly ctx: DomainWriteContext;
  readonly place: PlaceAddresses;
  readonly route: ReadonlyArray<AddressDomain> | undefined;
  readonly pending: AddressDomain | undefined;
  readonly offer: ReturnType<typeof domainOffer>;
  readonly evidence: Parameters<typeof domainOffer>[0];
}

/** Work and Board follow the same Zerops routing read and in-flight writes as Places. */
export function useProductionDomain(
  projectId: string | undefined,
  runEnded = false,
): ProductionDomain | undefined {
  const orgId = useAccountOrgId();
  const read = usePlaceAddresses(projectId);
  const { manageAddresses } = useProjectRoleOffers(projectId);
  const { own, busy, trouble, forget, write } = useAddressWriter(orgId, projectId);
  const place = useMemo(() => withOwnWrites(read, own), [read, own]);
  const route = useMemo(
    () => domainRoutings(place.domains).find((route) => route.some(({ face }) => face !== "live")),
    [place.domains],
  );
  const pending = route?.find(({ face }) => face !== "live");
  const evidence = {
    lacksOwnDomain: lacksOwnDomain(place) && place.webTargets.length > 0,
    manageAddresses,
    runEnded,
    face: pending?.face,
  };
  return projectId === undefined
    ? undefined
    : {
        place,
        route,
        pending,
        offer: domainOffer(evidence),
        evidence,
        ctx: {
          busy,
          canWrite: manageAddresses,
          forget,
          hold: place.state !== "ready",
          onWrite: write,
          placeName: "Production",
          projectId,
          trouble,
        },
      };
}

export function ProductionDomainLink({
  domain,
  onOpen,
}: {
  readonly domain: ProductionDomain | undefined;
  readonly onOpen: () => void;
}) {
  if (domain?.offer !== "line") return null;
  const { pending } = domain;
  return (
    <Text className="wrap-anywhere" data-slot="production-domain-line" variant="meta">
      {pending === undefined ? "On a Zerops address · " : null}
      <InlineButton onClick={onOpen}>
        {pending === undefined
          ? "Put it on your domain"
          : `${pending.domainName} · ${domainStatus(pending.face)}`}
        <ChevronRightIcon aria-hidden="true" />
      </InlineButton>
    </Text>
  );
}

export function WorkDomainStep({
  back,
  domain,
  onClose,
  release,
}: {
  readonly back?: ComponentProps<typeof WorkDetailFrame>["back"];
  readonly domain: ProductionDomain;
  readonly onClose: () => void;
  readonly release?: { readonly tag: string; readonly since?: string | undefined } | undefined;
}) {
  const { ctx, pending, place, route } = domain;
  const waiting = route?.filter(({ face }) => face === "dns" || face === "elsewhere") ?? [];
  const advice = waiting.length === 0 ? undefined : recordsOf(waiting, place.ips);
  const word = pending === undefined ? undefined : domainStatus(pending.face);
  const meta =
    pending === undefined
      ? release === undefined
        ? undefined
        : `live in ${release.tag}`
      : pending.face === "adding"
        ? `${word} ${pending.domainName}`
        : `${pending.domainName} · ${word}${waiting.length > 0 && ctx.canWrite ? " · your turn" : ""}`;
  const open = putLiveAddress(place.domains.filter(({ face }) => face === "live"));
  const adding = pending === undefined && domain.offer !== "none";
  const formHeld = pending?.face === "adding" && ctx.canWrite;
  const recordCount = (advice?.records.length ?? 0) + (advice?.certificates.length ?? 0);
  return (
    <WorkDetailFrame
      back={back}
      focusBack={!adding}
      line={meta}
      onBack={onClose}
      surface="work-domain-step"
      title="Your domain"
    >
      {adding || formHeld ? (
        // Keep the person's entry while Zerops answers the add. A refusal returns to that entry.
        <div hidden={formHeld}>
          <AddDomainForm
            compact
            ctx={ctx}
            existing={[]}
            first
            focused={adding}
            targets={place.webTargets}
          />
        </div>
      ) : null}
      {pending === undefined ? (
        open !== undefined ? (
          <div className="grid justify-items-start gap-2">
            <ProductionLiveLine address={open} since={release?.since} />
            <OpenProduction address={open} />
          </div>
        ) : adding ? null : place.state === "reading" ? (
          <Loading label="Reading Production’s addresses" shape="line" />
        ) : (
          <Text render={<p />} variant="description">
            {place.state === "failed"
              ? "You can’t see Production’s addresses."
              : "Production’s domain setup is unavailable."}
          </Text>
        )
      ) : (
        <div className="grid min-w-0 gap-2" aria-live="polite">
          <Text className="wrap-anywhere" render={<p />} variant="description">
            {domainProgress(pending, recordCount)}
          </Text>
          {advice === undefined || recordCount === 0 ? null : (
            <DnsRecords
              {...advice}
              cloudflare={atCloudflare(dnsProvider(pending.nameServers))}
              found={recordsFound(waiting, advice.records)}
            />
          )}
          {pending.face !== "certificate-failed" ? null : (
            <div className="grid justify-items-start gap-1.5">
              <CheckNow ctx={ctx} domain={pending} label="Try again" variant="secondary" />
              <Trouble text={ctx.trouble.get(`check:${pending.routingId}`)} />
            </div>
          )}
        </div>
      )}
    </WorkDetailFrame>
  );
}

export function ProductionLiveLine({
  address,
  invite = false,
  since,
}: {
  readonly address: OpenAddress | undefined;
  readonly invite?: boolean;
  readonly since?: string | undefined;
}) {
  return (
    <Text className="wrap-anywhere" render={<p />} variant="description">
      {address === undefined
        ? "Production is live."
        : invite
          ? `Live at ${address.host}. Anyone with the address can open it.`
          : `Live at ${address.host}${workMoment(since, " since ") ?? ""}.`}
      {invite ? " Want it on your own domain?" : null}
    </Text>
  );
}

export function OpenProduction({ address }: { readonly address: OpenAddress | undefined }) {
  return address === undefined ? null : (
    <Button render={<a href={address.url} rel="noreferrer" target="_blank" />} size="sm">
      Open <ArrowUpRightIcon aria-hidden="true" />
    </Button>
  );
}

function domainStatus(face: AddressDomain["face"]): string {
  const { word } = domainFaceWords(face);
  return word.charAt(0).toLowerCase() + word.slice(1);
}

function domainProgress(domain: AddressDomain, recordCount: number): string {
  switch (domain.face) {
    case "adding":
      return "Adding it to Production…";
    case "removing":
      return "Removing it from Production…";
    case "dns":
      if (recordCount === 0) return "Reading Production’s DNS records…";
      return `Add ${recordCount === 1 ? "this record" : `these ${recordCount} records`} at your DNS provider. Mate checks them off as it finds them. You can close this while the app stays on its Zerops address.`;
    case "elsewhere":
      return `${domain.domainName} points somewhere else. Change its DNS records to these.`;
    case "certificate":
      return "Records found. Zerops is getting the HTTPS certificate. It takes a few minutes, and you can close this.";
    case "certificate-failed":
      return domain.sslError === undefined
        ? "Zerops couldn’t get the certificate."
        : `Zerops couldn’t get the certificate: ${domain.sslError}`;
    case "live":
      return `Live at ${domain.domainName}.`;
  }
}
