/**
 * The project page's Publishing section: where the project's code runs for people, one card each —
 * Production (its state, its addresses behind *Visit*, and the one box that asks or tells: changes
 * ready, a release on its way, one that failed, production down), its stages (or *Add stage*), and
 * Branch previews, every Mate's Drafts and Preview with their addresses (`BranchPreviews`).
 * Until HQ has told which environments exist, the places are the group's own lines, their room held
 * while none is read.
 */
import { Link } from "@tanstack/react-router";
import {
  ArrowUpRightIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  CircleAlertIcon,
  FlaskConicalIcon,
  GlobeIcon,
  OctagonAlertIcon,
  PencilRulerIcon,
  RocketIcon,
  Settings2Icon,
  SlidersHorizontalIcon,
} from "lucide-react";
import { Fragment, useState, type ReactNode } from "react";

import type { EnvironmentSlotRow, GroupFlowAddress } from "@t3tools/client-runtime/zerops";
import { displayChangeTitle } from "@t3tools/client-runtime/zerops";
import { Badge } from "~/components/ui/badge";
import { Button, InlineButton } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { CopyButton } from "~/components/ui/copy-button";
import { Group } from "~/components/ui/group";
import { Popover, PopoverPopup, PopoverTrigger } from "~/components/ui/popover";
import { RealName } from "~/components/ui/real-name";
import { SectionHeader } from "~/components/ui/section";
import { Separator } from "~/components/ui/separator";
import { Skeleton } from "~/components/ui/skeleton";
import { Spinner } from "~/components/ui/spinner";
import { Text } from "~/components/ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { cn } from "~/lib/utils";
import { useAddressesSheet } from "~/zerops/addressesSheet";
import { useProjectRoleOffers } from "~/zerops/usePlatformCapabilities";
import { useAccountOrgId } from "~/zerops/ZeropsAccountData";
import { useNowMs } from "~/zerops/useNowMs";

import { GitDeliveryStatus } from "../GitDeliveryStatus";
import { cardReady, type PlaceLine as PlaceLineData } from "../projects/projectCard.logic";
import { drawn } from "../projects/flowSteps";
import type { ProjectsFlowGroup, ZeropsProjectsFlowProps } from "../projects/ZeropsProjectsFlow";
import { nextReleaseView } from "../system";
import { hostOf, placeLineAddress } from "../system/PlaceLine.logic";
import { environmentTitle } from "../place/place.logic";
import { StopLine } from "../ZeropsGroupDetail";
import { BranchPreviews } from "./BranchPreviews";
import {
  ALREADY_LIVE_ELSEWHERE,
  OutsideProductionForm,
  type OutsideControl,
} from "./OutsideProduction";
import type { PlaceFix, ProjectPageFacts } from "./ProjectPageBody";
import { BROUGHT_SHOWN, productionFirst } from "./projectPage.logic";
import { PAGE_GROUP } from "./pageLayout";
import {
  ADD_STAGE,
  CHANGE_PRODUCTION,
  NO_ADDRESS_YET,
  productionFace,
  PUBLISH_LIVE,
  REVIEW_CHANGES,
  STAGING_NOT_SET_UP,
  stageStatus,
  stageVersion,
  type ProductionBox,
  type PublishStatus,
} from "./publishing.logic";

export function Publishing<T>({
  entry,
  props,
  facts,
  lines,
}: {
  readonly entry: ProjectsFlowGroup<T>;
  readonly props: ZeropsProjectsFlowProps<T>;
  readonly facts: ProjectPageFacts;
  readonly lines: ReadonlyArray<PlaceLineData>;
}) {
  const groupId = entry.group.groupId;
  const { slots, environments } = facts;
  const nowMs = useNowMs();
  const placeFacts = props.cardPlaces?.(entry);
  const ready = cardReady(entry.flow);
  const next = nextReleaseView({
    release: facts.release,
    ready,
    onStage: placeFacts?.releaseOnStage,
  });
  const lineOf = (projectId: string) => lines.find((line) => line.projectId === projectId);
  const run = props.renderProductionRun?.(entry);
  const { production } = entry.flow;
  const failedTag = production.kind === "deploy-failed" ? production.candidate?.tag : undefined;

  /** Production's card from its line, as it stands. */
  const productionCard = (line: PlaceLineData | undefined, projectId: string | undefined) => {
    const face = productionFace({
      line,
      next,
      ready,
      since: placeFacts?.since,
      nowMs,
      outside: false,
      notAdded: false,
      failedTag,
    });
    const fix = line === undefined ? undefined : facts.fixOf?.(line);
    return (
      <PlaceCard key="production" place="production">
        <PlaceRow
          actions={
            <>
              <VisitSplit
                addresses={line?.addresses ?? []}
                groupId={groupId}
                name="Production"
                projectId={projectId}
              />
            </>
          }
          groupId={groupId}
          icon={<GlobeIcon />}
          name="Production"
          projectId={projectId}
          status={face.status}
          version={versionOf(entry)}
        />
        {face.box === undefined ? (
          line === undefined || line.trouble ? null : (
            <Brought brought={facts.brought} version={versionOf(entry)} />
          )
        ) : (
          <ProductionBoxView
            box={face.box}
            fix={fix}
            groupId={groupId}
            onRelease={(from) => {
              facts.release.onReview(from);
            }}
          />
        )}
        {drawn(run) ? <div className="px-3 pb-3">{run}</div> : null}
      </PlaceCard>
    );
  };

  /** A stage's card from its line. */
  const stageCard = (line: PlaceLineData, key: string, projectId: string | undefined) => (
    <PlaceCard key={key} place="stage">
      <PlaceRow
        address={
          line.nothingDeployed === true || line.addresses.length === 0 ? (
            <Quiet>{NO_ADDRESS_YET}</Quiet>
          ) : (
            <AddressLines addresses={line.addresses} />
          )
        }
        actions={
          projectId === undefined ? undefined : (
            <ManageAddresses groupId={groupId} name={line.name} projectId={projectId} />
          )
        }
        groupId={groupId}
        icon={<FlaskConicalIcon />}
        name={stageName(line.name)}
        projectId={projectId}
        status={stageStatus(line)}
        version={stageVersion(line)}
      />
      {line.trouble && facts.fixOf?.(line) !== undefined ? (
        <FixBox fix={facts.fixOf(line)} title={`${stageName(line.name)} is not well.`} />
      ) : null}
    </PlaceCard>
  );

  /** A tier the project has not added: *Publish live* for production, *Add stage* for a stage. */
  const missingCard = (slot: Extract<EnvironmentSlotRow, { kind: "slot" }>) => {
    if (slot.tier === "production") {
      const outside = entry.flow.production.kind === "outside" ? entry.flow.production : undefined;
      return (
        <PlaceCard key="production" place="production">
          <PlaceRow
            address={
              outside === undefined || outside.address === null ? (
                <Quiet>{NO_ADDRESS_YET}</Quiet>
              ) : undefined
            }
            actions={
              <>
                {outside !== undefined && outside.address !== null ? (
                  <VisitSplit
                    addresses={[{ service: "main", url: outside.address }]}
                    groupId={groupId}
                    name="Production"
                    projectId={undefined}
                  />
                ) : null}
                <OutsideDoor control={facts.outside} current={outside} name={entry.group.name} />
                {outside === undefined && slot.add ? (
                  <Button
                    onClick={() => {
                      facts.onAdd("production");
                    }}
                    size="sm"
                  >
                    <RocketIcon aria-hidden="true" />
                    {PUBLISH_LIVE}
                  </Button>
                ) : null}
              </>
            }
            groupId={groupId}
            icon={<GlobeIcon />}
            name="Production"
            projectId={undefined}
            status={
              productionFace({
                line: undefined,
                next,
                ready,
                since: undefined,
                nowMs,
                outside: outside !== undefined,
                notAdded: true,
              }).status
            }
          />
          {slot.unlock === undefined ? null : (
            <Text className="px-3 pb-3" render={<p />} variant="remark">
              {slot.unlock}
            </Text>
          )}
          {drawn(run) ? <div className="px-3 pb-3">{run}</div> : null}
        </PlaceCard>
      );
    }
    return (
      <PlaceCard key={slot.tier} place="stage">
        <PlaceRow
          address={<Quiet>{NO_ADDRESS_YET}</Quiet>}
          actions={
            slot.add ? (
              <Button
                onClick={() => {
                  facts.onAdd(slot.tier);
                }}
                size="sm"
                variant="secondary"
              >
                {ADD_STAGE}
              </Button>
            ) : undefined
          }
          groupId={groupId}
          icon={<FlaskConicalIcon />}
          name="Staging"
          projectId={undefined}
          status={{ tone: "neutral", text: STAGING_NOT_SET_UP }}
        />
      </PlaceCard>
    );
  };

  /** One of the project's places as HQ declares it. */
  const slotCard = (slot: EnvironmentSlotRow) => {
    if (slot.kind === "slot") return missingCard(slot);
    if (slot.kind === "devstage" || slot.kind === "creating" || slot.kind === "half-made") {
      const tier = slot.kind === "devstage" ? "stage" : slot.tier;
      return (
        <PlaceCard key={slot.id} place={tier}>
          <PlaceRow
            actions={
              slot.kind === "half-made" && slot.finish ? (
                <Button
                  disabled={facts.finishing}
                  onClick={() => {
                    facts.onFinish(slot.id);
                  }}
                  size="sm"
                  variant="secondary"
                >
                  Finish setup
                </Button>
              ) : undefined
            }
            groupId={groupId}
            icon={tier === "production" ? <GlobeIcon /> : <FlaskConicalIcon />}
            name={tier === "production" ? "Production" : "Staging"}
            projectId={undefined}
            status={
              slot.kind === "creating"
                ? { tone: "info", text: slot.line, busy: true }
                : { tone: slot.kind === "half-made" ? "warning" : "neutral", text: slot.line }
            }
          />
          {tier === "production" && drawn(run) ? <div className="px-3 pb-3">{run}</div> : null}
        </PlaceCard>
      );
    }
    const environment = environments.find((row) => row.id === slot.id);
    if (environment === undefined) return null;
    if (environment.target.kind === "git")
      return (
        <PlaceCard key={slot.id} place={environment.tier}>
          <div className="grid gap-1.5 p-3">
            <StopLine environment={environment} groupId={groupId} notice={null} />
            <GitDeliveryStatus
              delivery={environment.git}
              environment={{ target: environment.target, tier: environment.tier }}
              repos={facts.repos}
              showExpiry={false}
            />
          </div>
        </PlaceCard>
      );
    const { projectId } = environment.target;
    const line = lineOf(projectId);
    const notice = facts.withheldNotice?.(projectId) ?? null;
    if (line === undefined || notice !== null)
      return (
        <PlaceCard key={slot.id} place={environment.tier}>
          <div className="p-3">
            <StopLine
              environment={environment}
              firstDeploy={facts.firstDeployOf?.(projectId)}
              groupId={groupId}
              notice={notice}
            />
          </div>
        </PlaceCard>
      );
    // Opened by its environment, as a bookmark names it: the same through a rename.
    const opened = environment.id;
    return environment.tier === "production" ? (
      <Fragment key={slot.id}>
        {productionCard(line, opened)}
        {slot.note === undefined ? null : <Note>{slot.note.text}</Note>}
      </Fragment>
    ) : (
      <Fragment key={slot.id}>
        {stageCard(line, slot.id, opened)}
        {slot.note === undefined ? null : <Note>{slot.note.text}</Note>}
      </Fragment>
    );
  };

  const cards = !facts.declared
    ? lines.length === 0
      ? [
          <PlaceCard key="held" place="production">
            <div aria-busy="true" className="flex min-h-14 items-center p-3">
              <Skeleton className="h-4 w-48" />
            </div>
          </PlaceCard>,
        ]
      : lines.map((line) =>
          line.kind === "production"
            ? productionCard(line, line.projectId)
            : stageCard(line, `${line.kind}:${line.projectId ?? line.name}`, line.projectId),
        )
    : productionFirst(slots).map(slotCard);

  return (
    <section
      aria-labelledby="pp-publishing"
      className={PAGE_GROUP}
      data-zerops-surface="project-publishing"
    >
      <SectionHeader id="pp-publishing" title="Publishing" />
      <div className="grid gap-3">
        {cards}
        <BranchPreviews groupId={groupId} />
      </div>
    </section>
  );
}

/** What production runs, as its version names it. */
function versionOf<T>(entry: ProjectsFlowGroup<T>): string | undefined {
  const { production } = entry.flow;
  return "stop" in production ? production.stop.version?.label : undefined;
}

/** A stage by its own name, "Staging" where its name only says the tier. */
function stageName(name: string): string {
  const title = environmentTitle("stage", name);
  return title === "Stage" ? "Staging" : title;
}

/** A place's card: its row, then what it says under it. */
function PlaceCard({ place, children }: { readonly place: string; readonly children: ReactNode }) {
  return (
    <Card className="overflow-hidden" data-zerops-place={place}>
      {children}
    </Card>
  );
}

/**
 * A place's row: its icon and name (and version), its state, its addresses, its actions; with its
 * project, the whole row opens the place's page, a chevron at its end.
 */
export function PlaceRow({
  icon,
  name,
  version,
  status,
  address,
  actions,
  groupId,
  projectId,
  lead,
}: {
  readonly icon?: ReactNode;
  /** In place of the icon: a Mate's face. */
  readonly lead?: ReactNode;
  readonly name: ReactNode;
  readonly version?: string | undefined;
  readonly status?: PublishStatus | undefined;
  readonly address?: ReactNode;
  readonly actions?: ReactNode;
  readonly groupId: string;
  readonly projectId: string | undefined;
}) {
  const opens = projectId !== undefined;
  return (
    <div
      className={cn(
        "relative flex min-h-14 items-center gap-4 p-3 text-body max-sm:flex-wrap max-sm:gap-y-2",
        opens &&
          "transition-colors duration-150 has-[[data-zerops-place-name]:hover]:bg-item-hover motion-reduce:transition-none",
      )}
      data-zerops-place-row=""
    >
      <div className="flex w-45 shrink-0 items-center gap-3">
        {lead ?? (
          <span
            aria-hidden="true"
            className="grid size-8 shrink-0 place-items-center rounded-control bg-foreground/5 text-foreground [&_svg]:size-4"
          >
            {icon}
          </span>
        )}
        <span className="flex min-w-0 items-baseline gap-1">
          {opens ? (
            <Link
              className="truncate font-medium text-foreground outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-ring"
              data-zerops-place-name=""
              params={{ groupId, projectId }}
              preload="intent"
              to="/group/$groupId/$projectId"
            >
              {name}
            </Link>
          ) : (
            <span className="truncate font-medium text-foreground" data-zerops-place-name="">
              {name}
            </span>
          )}
          {version === undefined ? null : (
            <span className="shrink-0 font-mono text-caption text-muted-foreground tabular-nums">
              <RealName>{version}</RealName>
            </span>
          )}
        </span>
      </div>
      <div className="flex min-w-0 flex-1 items-center gap-4">
        {status === undefined ? null : (
          <span className="flex w-50 shrink-0 items-center">
            <StatusView status={status} />
          </span>
        )}
        <span className="min-w-0 flex-1">{address}</span>
        {actions === undefined || actions === null ? null : (
          <span className="relative z-10 flex shrink-0 items-center gap-1">{actions}</span>
        )}
      </div>
      {opens ? (
        <ChevronRightIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
      ) : null}
    </div>
  );
}

/** A state beside a name: a dot and its words, a spinner while it is under way, a red pill down. */
export function StatusView({ status }: { readonly status: PublishStatus }) {
  if (status.alert === true)
    return (
      <span
        className="inline-flex h-5.5 items-center gap-1 rounded-full bg-status-failed-surface ps-1.5 pe-2 text-line text-status-failed-text"
        data-zerops-place-status="alert"
      >
        <CircleAlertIcon aria-hidden="true" className="size-4" />
        {status.text}
      </span>
    );
  if (status.busy === true)
    return (
      <span className="inline-flex min-w-0 items-center gap-1.5 text-line text-foreground">
        <Spinner className="size-3 text-status-busy" />
        <span className="truncate">{status.text}</span>
      </span>
    );
  return (
    <Badge
      className={cn(
        "min-w-0 text-line",
        status.tone === "neutral" ? "text-muted-foreground" : "text-foreground",
      )}
      data-zerops-place-status={status.tone}
      dot
      tone={status.tone}
    >
      <span className="truncate">{status.text}</span>
    </Badge>
  );
}

/** Quiet words in a row's address column: "No address yet". */
function Quiet({ children }: { readonly children: ReactNode }) {
  return <span className="text-line text-muted-foreground">{children}</span>;
}

/** A note a place's card says under it, outside the card. */
function Note({ children }: { readonly children: ReactNode }) {
  return (
    <Text className="-mt-1.5 px-1" render={<p />} variant="remark">
      {children}
    </Text>
  );
}

/** Each address of a place on its own line: its host, opening in a new tab. */
export function AddressLines({
  addresses,
}: {
  readonly addresses: ReadonlyArray<GroupFlowAddress>;
}) {
  return (
    <span className="flex min-w-0 flex-col gap-1">
      {addresses.map((address) => (
        <AddressLink key={address.url} url={address.url} />
      ))}
    </span>
  );
}

/** One address: its host, opening in a new tab (↗). */
export function AddressLink({ url }: { readonly url: string }) {
  const host = hostOf(url);
  return (
    <a
      aria-label={`Open ${host}`}
      className="relative z-10 inline-flex max-w-full min-w-0 items-center gap-0.5 rounded-mark text-line text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
      data-zerops-place-address=""
      href={url}
      rel="noreferrer"
      target="_blank"
    >
      <span className="truncate">{host}</span>
      <ArrowUpRightIcon aria-hidden="true" className="size-3 shrink-0" />
    </a>
  );
}

/**
 * *Visit* and its addresses: the press opens the place's first address; the chevron beside it
 * lists every address ("Open an address"), each to copy or open, then *Manage addresses*. A
 * place with no address and nothing to manage draws nothing.
 */
function VisitSplit({
  addresses,
  name,
  groupId,
  projectId,
}: {
  readonly addresses: ReadonlyArray<GroupFlowAddress>;
  readonly name: string;
  readonly groupId: string;
  readonly projectId: string | undefined;
}) {
  const manage = useManageAddresses(groupId, projectId);
  // The place's own address first: its own domain over a zerops.app subdomain.
  const primary = placeLineAddress({ kind: "production", addresses });
  const first = primary === undefined ? addresses[0] : { service: "", url: primary.url };
  if (first === undefined) return null;
  const more = addresses.length > 1 || manage !== undefined;
  const visit = (
    <Button
      aria-label={`Visit ${name} at ${hostOf(first.url)}`}
      data-zerops-place-visit=""
      render={<a href={first.url} rel="noreferrer" target="_blank" />}
      size="sm"
      variant="secondary"
    >
      Visit
      <ArrowUpRightIcon aria-hidden="true" />
    </Button>
  );
  if (!more) return visit;
  return (
    <Group>
      {visit}
      <AddressesMenu addresses={addresses} manage={manage} name={name} />
    </Group>
  );
}

/** The chevron beside *Visit*: every address of the place, then *Manage addresses*. */
function AddressesMenu({
  addresses,
  name,
  manage,
}: {
  readonly addresses: ReadonlyArray<GroupFlowAddress>;
  readonly name: string;
  readonly manage: (() => void) | undefined;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover onOpenChange={setOpen} open={open}>
      <PopoverTrigger
        render={
          <Button
            aria-label={`Addresses of ${name}`}
            data-zerops-place-addresses=""
            size="icon-sm"
            variant="secondary"
          />
        }
      >
        <ChevronDownIcon aria-hidden="true" />
      </PopoverTrigger>
      <PopoverPopup
        align="end"
        aria-label={`Addresses of ${name}`}
        padding="none"
        side="bottom"
        sideOffset={6}
        width="lg"
      >
        <div className="flex flex-col gap-0.5 p-1.5 pt-2" data-zerops-surface="place-addresses">
          <Text className="px-2 pb-1" render={<p />} variant="label">
            Open an address
          </Text>
          {addresses.map((address) => (
            <AddressItem address={address} key={`${address.service}:${address.url}`} />
          ))}
          {manage === undefined ? null : (
            <>
              <Separator className="my-1" />
              <button
                className="flex h-8 items-center gap-2 rounded-control px-2 text-start text-body text-foreground outline-none hover:bg-item-hover focus-visible:bg-item-hover"
                onClick={() => {
                  setOpen(false);
                  manage();
                }}
                type="button"
              >
                <SlidersHorizontalIcon
                  aria-hidden="true"
                  className="size-3.5 text-muted-foreground"
                />
                Manage addresses
              </button>
            </>
          )}
        </div>
      </PopoverPopup>
    </Popover>
  );
}

/** One address in the menu: its service, its host; its copy press shows under the pointer. */
function AddressItem({ address }: { readonly address: GroupFlowAddress }) {
  const host = hostOf(address.url);
  return (
    <div className="group/address relative flex h-8.5 items-center rounded-control hover:bg-item-hover has-focus-visible:bg-item-hover">
      <a
        className="flex min-w-0 flex-1 items-center gap-2.5 self-stretch px-2 pe-16 outline-none"
        href={address.url}
        rel="noreferrer"
        target="_blank"
      >
        <span className="w-10 shrink-0 truncate font-mono text-caption font-medium text-muted-foreground">
          <RealName>{address.service}</RealName>
        </span>
        <span className="min-w-0 truncate text-body text-foreground">{host}</span>
      </a>
      <span className="pointer-events-none absolute end-2 flex items-center gap-1.5">
        <span className="pointer-events-auto opacity-0 transition-opacity group-hover/address:opacity-100 group-has-focus-visible/address:opacity-100 pointer-coarse:opacity-100">
          <CopyButton label={host} value={address.url} />
        </span>
        <ArrowUpRightIcon aria-hidden="true" className="size-3.5 text-muted-foreground" />
      </span>
    </div>
  );
}

/** Opens the place's addresses sheet, where the person may manage them; `undefined` where not. */
function useManageAddresses(
  groupId: string,
  projectId: string | undefined,
): (() => void) | undefined {
  const orgId = useAccountOrgId();
  const offers = useProjectRoleOffers(projectId ?? "");
  if (orgId === null || projectId === undefined || !offers.manageAddresses) return undefined;
  return () => {
    useAddressesSheet.getState().open({ orgId, projectId, groupId });
  };
}

/** A quiet icon press that opens a place's addresses sheet ("Manage addresses"). */
export function ManageAddresses({
  groupId,
  projectId,
  name,
}: {
  readonly groupId: string;
  readonly projectId: string;
  readonly name: string;
}) {
  const manage = useManageAddresses(groupId, projectId);
  if (manage === undefined) return null;
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            aria-label={`Manage the addresses of ${name}`}
            onClick={manage}
            size="icon-sm"
            variant="ghost-muted"
          />
        }
      >
        <Settings2Icon aria-hidden="true" />
      </TooltipTrigger>
      <TooltipPopup side="top">Manage addresses</TooltipPopup>
    </Tooltip>
  );
}

/** *Change Production* (or, before anybody said so, *Already live elsewhere*): who may say so. */
function OutsideDoor({
  control,
  current,
  name,
}: {
  readonly control: OutsideControl | undefined;
  readonly current: { readonly address: string | null } | undefined;
  readonly name: string;
}) {
  if (control?.editable !== true) return null;
  return (
    <OutsideProductionForm control={control} current={current ?? null} name={name}>
      {current === undefined ? ALREADY_LIVE_ELSEWHERE : CHANGE_PRODUCTION}
    </OutsideProductionForm>
  );
}

/** The one box under production, in its tone: what waits, what is happening, what broke. */
function ProductionBoxView({
  box,
  fix,
  groupId,
  onRelease,
}: {
  readonly box: ProductionBox;
  readonly fix: PlaceFix | undefined;
  readonly groupId: string;
  readonly onRelease: (from: HTMLElement) => void;
}) {
  switch (box.kind) {
    case "ready":
      return (
        <BoxFrame tone="default">
          <span className="flex min-w-0 items-center gap-2 font-medium text-foreground">
            <PencilRulerIcon aria-hidden="true" className="size-5 shrink-0 text-primary" />
            {box.title}
          </span>
          <span className="flex shrink-0 items-center gap-1">
            <Button
              render={<Link params={{ groupId }} to="/group/$groupId/board" />}
              size="sm"
              variant="secondary"
            >
              {REVIEW_CHANGES}
            </Button>
            <Button
              data-zerops-primary-action={PUBLISH_LIVE}
              onClick={(event) => {
                onRelease(event.currentTarget);
              }}
              size="sm"
            >
              <RocketIcon aria-hidden="true" />
              {PUBLISH_LIVE}
            </Button>
          </span>
        </BoxFrame>
      );
    case "publishing":
      return (
        <BoxFrame tone="default">
          <span className="flex min-w-0 items-center gap-3">
            <Spinner className="size-6 shrink-0 text-primary" />
            <span className="grid gap-0.5">
              <span className="font-medium text-foreground">{box.title}</span>
              <Text variant="meta">{box.detail}</Text>
            </span>
          </span>
          <Button
            onClick={(event) => {
              onRelease(event.currentTarget);
            }}
            size="sm"
            variant="ghost"
          >
            Open details
          </Button>
        </BoxFrame>
      );
    case "failed":
    case "down":
      return <FixBox fix={fix} title={box.title} />;
  }
}

/** A red box saying what broke, and the person's Mate to ask. */
function FixBox({ title, fix }: { readonly title: string; readonly fix: PlaceFix | undefined }) {
  return (
    <BoxFrame tone="failed">
      <span className="flex min-w-0 items-center gap-2 font-medium text-status-failed-text">
        <OctagonAlertIcon aria-hidden="true" className="size-5 shrink-0" />
        {title}
      </span>
      {fix === undefined ? null : (
        <Button onClick={fix.onAsk} size="sm" variant="secondary">
          Ask {fix.name} to fix it
        </Button>
      )}
    </BoxFrame>
  );
}

function BoxFrame({
  tone,
  children,
}: {
  readonly tone: "default" | "failed";
  readonly children: ReactNode;
}) {
  return (
    <div className="px-3 pb-3">
      <div
        className={cn(
          "flex min-h-14 flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-control py-2.5 ps-4 pe-3 text-body",
          tone === "failed" ? "bg-status-failed-surface" : "bg-primary/6",
        )}
        data-zerops-place-box={tone}
      >
        {children}
      </div>
    </div>
  );
}

/**
 * "v0.1.3 brought: … · … · + 3" — what production's live release brought, on one wrapped line; "+ N"
 * names the rest.
 */
function Brought({
  brought,
  version,
}: {
  readonly brought: ProjectPageFacts["brought"];
  readonly version: string | undefined;
}) {
  const [all, setAll] = useState(false);
  if (brought.length === 0 || version === undefined) return null;
  const shown = all ? brought : brought.slice(0, BROUGHT_SHOWN);
  const more = brought.length - shown.length;
  return (
    <Text
      className="px-3 pb-3 ps-14"
      render={<p />}
      variant="remark"
      data-zerops-surface="project-brought"
    >
      <RealName>{version}</RealName> brought: {shown.map(displayChangeTitle).join(" · ")}
      {more > 0 ? (
        <>
          {" · "}
          <InlineButton
            onClick={() => {
              setAll(true);
            }}
          >
            + {more}
          </InlineButton>
        </>
      ) : null}
    </Text>
  );
}
