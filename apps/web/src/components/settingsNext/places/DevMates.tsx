import { projectMates, type ProjectMate } from "@t3tools/client-runtime/data/projections/mate";
import {
  mateServices,
  placeSpend,
  type MateService,
  type PlaceSpendRead,
} from "@t3tools/client-runtime/data/projections/place";
import { Atom } from "effect/reactivity";
import { useAccountDataOptional, useAccountOrgId, useProjection } from "~/zerops/accountData";
import { Link } from "@tanstack/react-router";
import { useCallback, useMemo, type ReactElement, type ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { Row } from "~/components/ui/row";
import { Text } from "~/components/ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { MateAutomatedMark } from "~/components/zerops/MateAutomatedMark";
import { MateFace } from "~/components/zerops/primitives/MateFace";
import { useApplicationAddresses } from "~/components/zerops/system/useApplicationAddresses";
import type { ApplicationPlaces } from "~/components/zerops/system/useApplicationPlaces";
import { openSiteInPanel } from "~/zerops/openInMatePanel";
import { useOpenMate } from "~/zerops/useOpenMate";

import type { MateFaceReading } from "../mates/MatesView";
import { isComingMate, mateSettingsLocation } from "../mates/mates.logic";
import { MateRowReading } from "../mates/useMateConfigurationReading";
import { devMateOf, mateDevAddresses, type DevAddress } from "./places.logic";
import { NarrowScaling, ServiceFigures, ServiceLineRow, ServiceListGrid } from "./PlaceServiceList";

const NO_PROJECT_MATES = Atom.make<ReadonlyArray<ProjectMate> | undefined>(undefined);
const NO_SERVICES = Atom.make<ReadonlyArray<MateService> | undefined>(undefined);
const READING_SPEND = Atom.make<PlaceSpendRead>({ kind: "reading" });
/** A Mate whose computer is not among its services: its row keeps the columns, with no figures. */
const NO_COMPUTER = { scaling: undefined, usage: undefined };

/** Dev's Mates under one CPU · RAM · Disk head, in the columns every Places list shares. */
export function DevMatesList({ children }: { readonly children: ReactNode }) {
  return (
    <ServiceListGrid data-settings-dev-mates="" led>
      {children}
    </ServiceListGrid>
  );
}

/**
 * A Mate's row in Dev is its computer: the Mate's face and name, pressed to its settings, then
 * where its work is seen (its Drafts and Preview, each opened in its conversation's browser), then
 * the computer's scaling, meters and cost. Pointing at the name says what the row runs: `Mate
 * computer · zcp`. Its other parts follow as `ServiceLineRow`s.
 */
export function DevMateLine({
  name,
  face,
  automated,
  render,
  addresses,
  onOpen,
  computer,
  cents,
  chosen = false,
}: {
  readonly name: string;
  readonly face: MateFaceReading;
  readonly automated: boolean;
  /** Its settings, where the reader may open them. */
  readonly render: ReactElement | undefined;
  readonly addresses: ReadonlyArray<DevAddress>;
  readonly onOpen: (address: DevAddress["address"]) => void;
  /** Its computer among its project's services; none while they are read or where it runs none. */
  readonly computer: MateService | undefined;
  /** Its computer's whole cents of its project's last 30 days (`placeSpend`), where billing answered. */
  readonly cents: number | undefined;
  /** The Mate the address names (`devMateOf`): its block is brought into view. */
  readonly chosen?: boolean;
}) {
  const showChosen = useCallback((element: HTMLElement | null) => {
    element?.scrollIntoView({ block: "start" });
  }, []);
  const title = (
    <Text render={<span />} variant="heading">
      {name}
    </Text>
  );
  const named =
    computer === undefined ? (
      title
    ) : (
      <Tooltip>
        <TooltipTrigger render={<span className="relative z-10" />}>{title}</TooltipTrigger>
        <TooltipPopup>{`${computer.name} · ${computer.hostname}`}</TooltipPopup>
      </Tooltip>
    );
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
      <span className="col-span-2 flex min-w-0 flex-col">
        <span className="flex min-w-0 items-baseline gap-2">
          {render === undefined ? (
            <span className="shrink-0">{named}</span>
          ) : (
            // The link covers the row; the name's hover, the addresses and meters stand above it.
            <Button
              className="shrink-0 after:absolute after:inset-0"
              render={render}
              variant="bare"
            >
              {named}
            </Button>
          )}
          {automated ? <MateAutomatedMark /> : null}
          {addresses.map(({ key, title: addressTitle, address }) => (
            <Button
              className="relative z-10 shrink-0"
              data-settings-dev-address={address.place}
              key={key}
              onClick={() => onOpen(address)}
              size="xs"
              title={address.host}
              variant="link"
            >
              {addressTitle}
            </Button>
          ))}
        </span>
        <NarrowScaling scaling={computer?.scaling} />
      </span>
      <ServiceFigures cents={cents} line={computer ?? NO_COMPUTER} />
    </Row>
  );
}

/** Each service's cents, where billing answered for the place; none where it did not. */
function serviceCosts(spend: PlaceSpendRead): ReadonlyMap<string, number> | undefined {
  return spend.kind === "read" && spend.services !== undefined
    ? new Map(spend.services.map(({ serviceId, cents }) => [serviceId, cents]))
    : undefined;
}

function DevMate({
  member,
  groupId,
  projectId,
  name,
  face,
  reading,
  addresses,
  chosen,
}: {
  readonly member: ProjectMate;
  readonly groupId: string;
  readonly projectId: string;
  /** Its name, face and Mates row's reading, as `MateRowReading` reads them. */
  readonly name: string;
  readonly face: MateFaceReading;
  readonly reading: { readonly opens: boolean; readonly automated: boolean };
  readonly addresses: ReturnType<typeof useApplicationAddresses>["addresses"];
  readonly chosen: boolean;
}) {
  const readable = reading.opens ? projectId : undefined;
  const account = useAccountDataOptional();
  const orgId = account?.orgId ?? null;
  const project = orgId === null || readable === undefined ? null : { orgId, projectId: readable };
  const services = useProjection(
    mateServices,
    project === null ? null : { ...project, viewer: account?.viewer },
    NO_SERVICES,
  );
  const spend = useProjection(placeSpend, project, READING_SPEND);
  const costs = useMemo(() => serviceCosts(spend), [spend]);
  const computer = services?.find(({ mark }) => mark === "computer");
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
        computer={computer}
        onOpen={openDraftSite}
        // Places says where a Mate runs, never how its work stands: its face is at rest.
        face={{ ...face, state: "idle" }}
        render={reading.opens ? <Link {...mateSettingsLocation(groupId, member.key)} /> : undefined}
        name={name}
        cents={computer === undefined ? undefined : costs?.get(computer.serviceId)}
      />
      {(services ?? []).flatMap((service) =>
        service === computer
          ? []
          : [
              <ServiceLineRow
                data-settings-dev-service={service.hostname}
                key={service.serviceId}
                led
                line={service}
                cents={costs?.get(service.serviceId)}
              />,
            ],
      )}
    </>
  );
}

/**
 * Dev's Mates, each its computer's row with its project's other parts under it; a Mate still
 * coming has no project to show yet.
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
        <MateRowReading key={member.key} member={member}>
          {(read) =>
            read === undefined ? null : (
              <DevMate
                addresses={addresses}
                chosen={member.key === chosen?.member.key}
                face={read.face}
                groupId={groupId}
                member={member}
                name={read.name}
                projectId={projectId}
                reading={read.reading}
              />
            )
          }
        </MateRowReading>
      ))}
    </DevMatesList>
  );
}
