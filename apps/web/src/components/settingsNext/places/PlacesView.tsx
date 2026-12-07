import { Link } from "@tanstack/react-router";
import { zeropsProjectUrl } from "@t3tools/client-runtime/zerops/gui";
import { PHASE_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import { ArrowUpRightIcon, ChevronRightIcon } from "lucide-react";
import { useCallback, type ComponentType, type ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Failure } from "~/components/ui/failure";
import { Loading } from "~/components/ui/loading";
import { Row } from "~/components/ui/row";
import { Section, SectionHeader } from "~/components/ui/section";
import { StopGlyph } from "~/components/ui/stops";
import { Text } from "~/components/ui/text";
import type { FixProblem } from "~/zerops/fixRequest";
import { previewWindowLocation } from "~/zerops/previewWindowLocation";

import { mateSettingsLocation } from "../mates/mates.logic";
import { SettingsPlatformLink } from "../SettingsPlatformLink";
import type { PlaceInformationProps } from "./PlaceInformation";
import type { SettingsPlaceRow } from "./places.logic";

type PlacesRead = "reading" | "known" | "unavailable";
type PlaceAction = { readonly control?: ReactNode; readonly line?: ReactNode };

export function PlacesView({
  groupId,
  read,
  places,
  place,
  domain,
  fixer,
  drafts,
  draftMate,
  stageSetup,
  actions,
  information: Information,
}: {
  readonly groupId: string;
  readonly read: PlacesRead;
  readonly places: ReadonlyArray<SettingsPlaceRow>;
  readonly place?: string | undefined;
  readonly domain?: string | undefined;
  readonly fixer?:
    | { readonly mate: string; readonly ask: (problem: FixProblem) => void }
    | undefined;
  readonly drafts: ReactNode;
  readonly draftMate?: { readonly key: string; readonly name: string } | undefined;
  readonly stageSetup?: PlaceAction | undefined;
  readonly actions?: (place: SettingsPlaceRow) => PlaceAction | undefined;
  readonly information: ComponentType<PlaceInformationProps>;
}) {
  const showSelected = useCallback((element: HTMLElement | null) => {
    element?.scrollIntoView({ block: "nearest" });
  }, []);
  if (read === "unavailable") {
    return <Failure cause="Couldn't read this project's places" size="line" />;
  }
  const hasStage = places.some(({ kind }) => kind === "stage");
  const stageSlot = hasStage ? "Another Stage" : "No Stage";
  return (
    <div className="@container/places min-w-0" data-settings-places="">
      <div className="grid min-w-0 items-start gap-x-6 gap-y-8 @2xl/places:grid-cols-2">
        {places.map((row) => {
          const selected = row.id !== undefined && row.id === place;
          const gitPlace = row.git?.kind === "target";
          const repository = gitPlace && row.git?.links.length === 1 ? row.git.links[0] : undefined;
          return (
            <section
              className="grid min-w-0 grid-cols-1 gap-2"
              data-settings-place={row.id}
              key={row.id ?? row.title}
              ref={selected ? showSelected : undefined}
            >
              <SectionHeader
                action={
                  row.projectId !== undefined ? (
                    <SettingsPlatformLink href={zeropsProjectUrl(row.projectId)} />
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
                {!gitPlace || (row.state === "failing" && row.git?.checkFailed !== true) ? (
                  <PlaceStandingRow
                    action={actions?.(row)}
                    fixer={fixer}
                    groupId={groupId}
                    row={row}
                  />
                ) : null}
                {row.slot || row.hidden ? null : (
                  <Information
                    domain={selected ? domain : undefined}
                    groupId={groupId}
                    place={row}
                  />
                )}
              </Card>
            </section>
          );
        })}
        {stageSetup === undefined ? null : (
          <Section mark={<PlaceMark kind="stage" muted />} title="Stage">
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
        )}
        {read === "reading" ? <Loading count={3} label="Reading places" shape="rows" /> : null}
        <Section title="Drafts">
          <Card data-settings-drafts="" size="rows">
            {drafts}
            <Row
              holdLine
              line={
                draftMate === undefined
                  ? "On each Mate's page"
                  : `On ${draftMate.name}${draftMate.name.endsWith("s") ? "'" : "'s"} page`
              }
              meta={<ChevronRightIcon aria-hidden="true" className="size-4" />}
              pressable
              render={
                draftMate === undefined ? (
                  <Link
                    params={{ groupId }}
                    search={{ tab: "mates" }}
                    to="/group/$groupId/settings"
                  />
                ) : (
                  <Link {...mateSettingsLocation(groupId, draftMate.key)} />
                )
              }
              size="sm"
              title="Mates' Draft and Preview addresses"
            />
          </Card>
        </Section>
      </div>
    </div>
  );
}

function PlaceMark({
  kind,
  muted,
}: {
  readonly kind: SettingsPlaceRow["kind"];
  readonly muted?: boolean | undefined;
}) {
  return (
    <StopGlyph
      label={PHASE_WORDS[kind]}
      stop={kind === "production" ? 4 : 3}
      tone={muted ? "muted" : "own"}
    />
  );
}

function PlaceStandingRow({
  action,
  fixer,
  groupId,
  row,
}: {
  readonly action: PlaceAction | undefined;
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
  const host = control == null ? row.previewHost : undefined;
  const title = row.hidden ? row.title : (row.version ?? row.text);
  const standing =
    row.state === "running"
      ? (row.brought ?? row.reason)
      : row.git?.checkFailed === true
        ? row.reason
        : title === row.text
          ? row.reason
          : [row.text, row.reason].filter(Boolean).join(" · ");
  const line = action?.line ?? standing;
  return (
    <Row
      control={control}
      controlStays
      data-settings-place-standing=""
      holdLine
      line={
        line ? (
          row.state === "failing" ? (
            <Text variant="error">{line}</Text>
          ) : (
            line
          )
        ) : row.hidden ? (
          row.text
        ) : undefined
      }
      lineWraps={row.state === "failing"}
      meta={
        row.since === undefined && host === undefined ? undefined : (
          <span className="flex items-center gap-3">
            {row.since}
            {host === undefined ? null : <ArrowUpRightIcon aria-hidden="true" className="size-4" />}
          </span>
        )
      }
      pressable={host !== undefined}
      render={
        host === undefined ? undefined : (
          <Link {...previewWindowLocation(groupId, host)} rel="noreferrer" target="_blank" />
        )
      }
      size="sm"
      title={title}
    />
  );
}
