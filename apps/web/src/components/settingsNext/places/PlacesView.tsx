import type { PlaceTotals } from "@t3tools/client-runtime/data";
import { zeropsProjectUrl } from "@t3tools/client-runtime/zerops/gui";
import { PHASE_WORDS, PLACE_STOP, PLACE_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import { formatCents, formatUsd } from "@t3tools/shared/usageFormat";
import { ArrowUpRightIcon, GlobeIcon } from "lucide-react";
import { Fragment, useCallback, type ComponentType, type ReactNode } from "react";

import { Button, InlineButton } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Failure } from "~/components/ui/failure";
import { Loading } from "~/components/ui/loading";
import { Row } from "~/components/ui/row";
import { Section, SectionHeader } from "~/components/ui/section";
import { StopGlyph } from "~/components/ui/stops";
import { Text } from "~/components/ui/text";
import type { FixProblem } from "~/zerops/fixRequest";
import { openBrowserOverApp } from "~/zerops/browserOverApp";

import { SettingsPlatformLink } from "../SettingsPlatformLink";
import type { PlaceInformationProps } from "./PlaceInformation";
import {
  placeOf,
  type GitStageDelivery,
  type PlaceBandKind,
  type SettingsPlaceRow,
} from "./places.logic";

type PlacesRead = "reading" | "known" | "unavailable";

/**
 * What each place cost over the last 30 days: Dev and each of its Mates from the project's spend
 * (`placeTotals`), each Stage and Production the whole cents its services add up to
 * (`placeSpendTotals`), by its Zerops project. A place whose cost is not known has none.
 */
export interface PlacesSpend {
  readonly dev: Pick<PlaceTotals, "devUsd" | "byMate"> | undefined;
  readonly cents: Readonly<Record<string, number>>;
}
type PlaceAction = { readonly control?: ReactNode; readonly line?: ReactNode };

export function PlacesView({
  groupId,
  read,
  places,
  place,
  fixer,
  mates,
  stageSetup,
  actions,
  spend,
  information: Information,
  servicesByPlace,
}: {
  readonly groupId: string;
  readonly read: PlacesRead;
  readonly places: ReadonlyArray<SettingsPlaceRow>;
  readonly place?: string | undefined;
  readonly fixer?:
    | { readonly mate: string; readonly ask: (problem: FixProblem) => void }
    | undefined;
  /** Dev's Mates, each its computer's row with its Drafts, Preview and other services (`DevMates`). */
  readonly mates?: ReactNode;
  readonly stageSetup?: PlaceAction | undefined;
  readonly actions?: (place: SettingsPlaceRow) => PlaceAction | undefined;
  /** What each place cost over the last 30 days; none where it is not known. */
  readonly spend?: PlacesSpend | undefined;
  readonly information: ComponentType<PlaceInformationProps>;
  /** Services by place, above the bands. */
  readonly servicesByPlace?: ReactNode;
}) {
  const showSelected = useCallback((element: HTMLElement | null) => {
    element?.scrollIntoView({ block: "nearest" });
  }, []);
  if (read === "unavailable") {
    return <Failure cause="Couldn't read this project's places" size="line" />;
  }
  const chosen = placeOf(places, place);
  // A place whose cost is not known says none: never a zero.
  const spentIn = (said: string | undefined) =>
    said === undefined ? undefined : <PlaceSpend said={said} />;
  const hasStage = places.some(({ kind }) => kind === "stage");
  const stageSlot = hasStage ? "Another Stage" : "No Stage";
  const band = (row: SettingsPlaceRow) => {
    const selected = row === chosen;
    const gitPlace = row.git?.kind === "target";
    const repository = gitPlace && row.git?.links.length === 1 ? row.git.links[0] : undefined;
    const standing = (delivery?: GitStageDelivery) => (
      <PlaceStandingRow
        action={actions?.(row)}
        delivery={delivery}
        fixer={fixer}
        groupId={groupId}
        row={row}
      />
    );
    return (
      <section
        className="grid min-w-0 grid-cols-1 gap-2"
        data-settings-place={row.id}
        data-settings-place-band={row.kind}
        key={row.id ?? row.title}
        ref={selected ? showSelected : undefined}
      >
        <SectionHeader
          action={
            row.projectId !== undefined ? (
              <>
                {spentIn(saidCents(spend?.cents[row.projectId]))}
                <SettingsPlatformLink href={zeropsProjectUrl(row.projectId)} />
              </>
            ) : repository === undefined ? undefined : (
              <Button
                render={<a href={repository.repository} rel="noreferrer" target="_blank" />}
                size="sm"
                variant="ghost-muted"
              >
                Open on {repository.host} <ArrowUpRightIcon aria-hidden="true" />
              </Button>
            )
          }
          mark={<PlaceMark kind={row.kind} muted={row.slot} />}
          title={row.title}
        />
        <Card
          data-settings-place-row={row.kind}
          data-settings-place-slot={row.slot ? row.kind : undefined}
          size="rows"
          variant={row.slot ? "slot" : "default"}
        >
          {row.slot || row.hidden ? (
            standing()
          ) : (
            <Information groupId={groupId} place={row} standing={standing} />
          )}
        </Card>
      </section>
    );
  };
  const stageSlotBand =
    stageSetup === undefined ? null : (
      <Section
        data-settings-place-band="stage"
        mark={<PlaceMark kind="stage" muted />}
        title={PLACE_WORDS.stage}
      >
        <Card data-settings-stage-slot="" size="rows" variant="slot">
          <Row
            control={stageSetup.control}
            controlStays
            holdLine
            line={
              stageSetup.line ??
              (hasStage
                ? "Keep another copy"
                : "A copy of Production to try changes on before they go live")
            }
            size="sm"
            title={stageSlot}
          />
        </Card>
      </Section>
    );
  // The places stand in the project's one order (`projectPlaces`): Dev, each Stage, Production.
  // The offer of another Stage stands after the Stages.
  const firstProduction = places.findIndex(({ kind }) => kind === "production");
  return (
    <div className="@container/places flex min-w-0 flex-col gap-8" data-settings-places="">
      {servicesByPlace}
      <section className="grid min-w-0 grid-cols-1 gap-2" data-settings-place-band="dev">
        <SectionHeader
          action={spentIn(saidUsd(spend?.dev?.devUsd))}
          mark={<PlaceMark kind="dev" />}
          title={PLACE_WORDS.dev}
        />
        <Card size="rows">{mates}</Card>
      </section>
      {places.map((row, index) => (
        <Fragment key={row.id ?? row.title}>
          {index === firstProduction ? stageSlotBand : null}
          {band(row)}
        </Fragment>
      ))}
      {firstProduction < 0 ? stageSlotBand : null}
      {read === "reading" ? <Loading count={3} label="Reading places" shape="rows" /> : null}
    </div>
  );
}

const saidUsd = (usd: number | undefined) => (usd === undefined ? undefined : formatUsd(usd));
const saidCents = (cents: number | undefined) =>
  cents === undefined ? undefined : formatCents(cents);

/** What a place cost over the last 30 days, in its band's head beside its one outward link. */
function PlaceSpend({ said }: { readonly said: string }) {
  return (
    <Text className="whitespace-nowrap px-2" data-place-spend="" variant="meta">
      <span className="font-medium text-foreground tabular-nums">{said}</span> last 30 days
    </Text>
  );
}

/** A band's mark: the stop its work stands at there, Dev's the stop of a draft in progress. */
function PlaceMark({
  kind,
  muted,
}: {
  readonly kind: PlaceBandKind;
  readonly muted?: boolean | undefined;
}) {
  const place = kind === "dev" ? "draft" : kind;
  return (
    <StopGlyph label={PHASE_WORDS[place]} stop={PLACE_STOP[place]} tone={muted ? "muted" : "own"} />
  );
}

function PlaceStandingRow({
  action,
  delivery,
  fixer,
  groupId,
  row,
}: {
  readonly action: PlaceAction | undefined;
  /** Where a Git Stage delivers, ahead of its standing's reason; the row opens its branch where it delivers to one repository. */
  readonly delivery: GitStageDelivery | undefined;
  readonly fixer:
    | { readonly mate: string; readonly ask: (problem: FixProblem) => void }
    | undefined;
  readonly groupId: string;
  readonly row: SettingsPlaceRow;
}) {
  const problem = row.problem;
  const control =
    action?.control ??
    (fixer === undefined || problem === undefined ? undefined : (
      <Button className="min-w-32" onClick={() => fixer.ask(problem)} size="sm" variant="secondary">
        Ask {fixer.mate} to fix it
      </Button>
    ));
  const site = control == null ? row.previewUrl : undefined;
  const title = row.hidden ? row.title : (row.version ?? row.text);
  const standing =
    row.state === "running"
      ? (row.brought ?? row.reason)
      : row.git?.checkFailed === true
        ? row.reason
        : title === row.text
          ? row.reason
          : [row.text, row.reason].filter(Boolean).join(" · ");
  const said = action?.line ?? standing;
  // A place built from a branch names it in its line, ahead of its standing.
  const source = row.git?.kind === "source" ? row.git : undefined;
  const line = [
    delivery === undefined ? undefined : <GitDeliveryLine delivery={delivery} />,
    source?.source,
    source?.checkFailed === true ? <Text variant="error">CI failed</Text> : undefined,
    said ? (
      row.state === "failing" ? (
        <Text variant="error">{said}</Text>
      ) : (
        said
      )
    ) : row.hidden ? (
      row.text
    ) : undefined,
  ].filter((part) => part !== undefined && part !== null && part !== "");
  const shared = {
    "data-settings-place-standing": "",
    holdLine: true,
    line:
      line.length === 0
        ? undefined
        : line.map((part, index) => (
            <Fragment key={index}>
              {index === 0 ? null : " · "}
              {part}
            </Fragment>
          )),
    // A failure, and a delivery to several repositories, read whole.
    lineWraps: row.state === "failing" || (delivery?.repositories.length ?? 0) > 1,
    size: "sm",
    title,
  } as const;
  // A Git Stage's row opens the branch it delivers to, unless it offers a control.
  const branch = control == null && site === undefined ? delivery?.href : undefined;
  if (branch !== undefined) return <Row {...shared} externalHref={branch} />;
  if (site !== undefined)
    // Its version in the browser over Settings, in this window.
    return (
      <Row
        {...shared}
        meta={
          <span className="flex items-center gap-3">
            {row.since}
            <GlobeIcon aria-hidden="true" className="size-4" />
          </span>
        }
        onClick={() => openBrowserOverApp(groupId, site)}
        pressable
        render={<button type="button" />}
      />
    );
  return <Row {...shared} control={control} controlStays meta={row.since} />;
}

/**
 * Where a Git Stage delivers: its branch on each repository with who can read it. With one
 * repository the whole row opens its branch; with several each address opens its own.
 */
function GitDeliveryLine({ delivery }: { readonly delivery: GitStageDelivery }) {
  const { branch, repositories } = delivery;
  const [only] = repositories;
  if (only === undefined) return <>Delivers to the {branch} branch</>;
  if (repositories.length === 1)
    return (
      <>
        Delivers to {branch} on {only.address}
        {only.reach === undefined ? null : ` · ${only.reach}`}
      </>
    );
  return (
    <>
      Delivers to {branch} on{" "}
      {repositories.map(({ address, href, reach }, index) => (
        <Fragment key={href}>
          {index === 0 ? null : ", "}
          <InlineButton
            render={<a href={href} rel="noopener noreferrer" target="_blank" />}
            tone="muted"
          >
            {address}
          </InlineButton>
          {reach === undefined ? null : ` (${reach})`}
        </Fragment>
      ))}
    </>
  );
}
