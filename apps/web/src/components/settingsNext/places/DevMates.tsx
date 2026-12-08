import { projectMates, type ProjectMate } from "@t3tools/client-runtime/data/projections/mate";
import {
  mateServices,
  placeUsageDemand,
  type MateService,
} from "@t3tools/client-runtime/data/projections/place";
import { Atom } from "effect/reactivity";
import {
  useAccountDataOptional,
  useAccountOrgId,
  useDetailDemand,
  useProjection,
} from "~/zerops/accountData";
import { Link } from "@tanstack/react-router";
import type { PlaceSpendRead } from "@t3tools/client-runtime/data";
import type { MateListLine } from "@t3tools/client-runtime/data/mateStatus";
import { useCallback, useMemo, type ReactElement, type ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { Row } from "~/components/ui/row";
import { Text } from "~/components/ui/text";
import { MateAutomatedMark } from "~/components/zerops/MateAutomatedMark";
import { MateFace } from "~/components/zerops/primitives/MateFace";
import { useApplicationAddresses } from "~/components/zerops/system/useApplicationAddresses";
import type { ApplicationPlaces } from "~/components/zerops/system/useApplicationPlaces";
import { openSiteInPanel } from "~/zerops/openInMatePanel";
import { useOpenMate } from "~/zerops/useOpenMate";
import {
  useHeldZeropsDetailCandidates,
  type ZeropsCandidatePresentation,
} from "~/zerops/useZeropsCandidates";

import type { MateFaceReading } from "../mates/MatesView";
import { isComingMate, mateSettingsLocation } from "../mates/mates.logic";
import { useSettingsMateRowReading } from "../mates/useMateConfigurationReading";
import { devMateOf, mateDevAddresses, type DevAddress } from "./places.logic";
import { ServiceLineRow, ServiceListGrid } from "./PlaceServiceList";
import { usePlaceServiceSpend } from "./usePlaceServiceSpend";

const NO_PROJECT_MATES = Atom.make<ReadonlyArray<ProjectMate> | undefined>(undefined);
const NO_SERVICES = Atom.make<ReadonlyArray<MateService> | undefined>(undefined);
const NO_DEMAND = Atom.make<string | null>(null);

/** Dev's Mates under one CPU · RAM · Disk head, in the columns every Places list shares. */
export function DevMatesList({ children }: { readonly children: ReactNode }) {
  return (
    <ServiceListGrid data-settings-dev-mates="" led>
      {children}
    </ServiceListGrid>
  );
}

/**
 * A Mate's line in Dev, pressed to its settings: its face, name and work, then where its work is
 * seen (its Drafts and Preview), each opened in its conversation's browser. Its parts follow as
 * `ServiceLineRow`s.
 */
export function DevMateLine({
  name,
  face,
  state,
  automated,
  render,
  addresses,
  onOpen,
  chosen = false,
}: {
  readonly name: string;
  readonly face: MateFaceReading;
  readonly state: MateListLine;
  readonly automated: boolean;
  /** Its settings, where the reader may open them. */
  readonly render: ReactElement | undefined;
  readonly addresses: ReadonlyArray<DevAddress>;
  readonly onOpen: (address: DevAddress["address"]) => void;
  /** The Mate the address names (`devMateOf`): its block is brought into view. */
  readonly chosen?: boolean;
}) {
  const showChosen = useCallback((element: HTMLElement | null) => {
    element?.scrollIntoView({ block: "start" });
  }, []);
  return (
    <Row
      className="relative items-center"
      columns
      data-settings-dev-mate={name}
      pressable={render !== undefined}
      ref={chosen ? showChosen : undefined}
    >
      <span className="flex items-center">
        <MateFace {...face} size={20} />
      </span>
      <span className="col-span-6 flex min-w-0 items-baseline gap-2 @2xl/places:col-span-7">
        {render === undefined ? (
          <Text className="shrink-0" variant="heading">
            {name}
          </Text>
        ) : (
          // The name's link covers the whole line; the addresses stand above it.
          <Button className="shrink-0 after:absolute after:inset-0" render={render} variant="bare">
            <Text render={<span />} variant="heading">
              {name}
            </Text>
          </Button>
        )}
        {automated ? <MateAutomatedMark /> : null}
        <Text truncate variant="meta">
          {state.text}
        </Text>
        {addresses.map(({ key, title, address }) => (
          <Button
            className="relative z-10 shrink-0"
            data-settings-dev-address={address.place}
            key={key}
            onClick={() => onOpen(address)}
            size="xs"
            title={address.host}
            variant="link"
          >
            {title}
          </Button>
        ))}
      </span>
    </Row>
  );
}

/** What each service cost, where billing answered for the place; none where it did not. */
function serviceCosts(spend: PlaceSpendRead): ReadonlyMap<string, number> | undefined {
  return spend.kind === "read"
    ? new Map(spend.services.map(({ serviceId, usd }) => [serviceId, usd]))
    : undefined;
}

function DevMate({
  member,
  groupId,
  projectId,
  candidate,
  addresses,
  chosen,
}: {
  readonly member: ProjectMate;
  readonly groupId: string;
  readonly projectId: string;
  readonly candidate: ZeropsCandidatePresentation | undefined;
  readonly addresses: ReturnType<typeof useApplicationAddresses>["addresses"];
  readonly chosen: boolean;
}) {
  const { name, face, reading } = useSettingsMateRowReading(member, projectId, candidate);
  const readable = reading.opens ? projectId : undefined;
  const account = useAccountDataOptional();
  const orgId = account?.orgId ?? null;
  const project = orgId === null || readable === undefined ? null : { orgId, projectId: readable };
  // The Mate's project's use is read while its block shows its services.
  useDetailDemand("usage", undefined, useProjection(placeUsageDemand, project, NO_DEMAND));
  const services = useProjection(
    mateServices,
    project === null ? null : { ...project, viewer: account?.viewer },
    NO_SERVICES,
  );
  const spend = usePlaceServiceSpend(readable);
  const costs = useMemo(() => serviceCosts(spend), [spend]);
  const shown = useMemo(() => mateDevAddresses(addresses, projectId), [addresses, projectId]);
  const openMate = useOpenMate();
  // Settings holds no conversation: the Mate's opens, with its browser on the address.
  const openDraftSite = useCallback(
    ({ url }: DevAddress["address"]) =>
      openMate({ projectId }, (thread) => openSiteInPanel(thread, url)),
    [openMate, projectId],
  );
  return (
    <>
      <DevMateLine
        addresses={shown}
        automated={reading.automated}
        chosen={chosen}
        onOpen={openDraftSite}
        face={reading.opens ? face : { ...face, state: "idle" }}
        render={reading.opens ? <Link {...mateSettingsLocation(groupId, member.key)} /> : undefined}
        name={name}
        state={reading.state}
      />
      {(services ?? []).map((service) => (
        <ServiceLineRow
          data-settings-dev-service={service.hostname}
          key={service.serviceId}
          led
          line={service}
          usd={costs?.get(service.serviceId)}
        />
      ))}
    </>
  );
}

/**
 * Dev's Mates, each with its line and its own project's parts; a Mate still coming has no project
 * to show yet.
 */
export function DevMates({
  groupId,
  application,
  place,
}: {
  readonly groupId: string;
  readonly application: ApplicationPlaces;
  /** The Settings URL's `place`, which names a Mate's block by its own project. */
  readonly place: string | undefined;
}) {
  const orgId = useAccountOrgId();
  const listed = useProjection(
    projectMates,
    orgId === null ? null : { orgId, groupId },
    NO_PROJECT_MATES,
  );
  const candidates = useHeldZeropsDetailCandidates();
  const { addresses } = useApplicationAddresses(groupId, application);
  const mates = (listed ?? []).flatMap((member) =>
    member.projectId === null || isComingMate(member)
      ? []
      : [{ member, projectId: member.projectId }],
  );
  if (mates.length === 0) return null;
  const chosen = devMateOf(mates, place);
  return (
    <DevMatesList>
      {mates.map(({ member, projectId }) => (
        <DevMate
          addresses={addresses}
          candidate={candidates.find((row) => row.project.id === projectId)}
          chosen={member.key === chosen?.member.key}
          groupId={groupId}
          key={member.key}
          member={member}
          projectId={projectId}
        />
      ))}
    </DevMatesList>
  );
}
