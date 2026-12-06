import { zeropsProjectUrl } from "@t3tools/client-runtime/zerops/gui";
import { ArrowUpRightIcon, RocketIcon } from "lucide-react";
import { useCallback, type ComponentType, type ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Dot } from "~/components/ui/dot";
import { Failure } from "~/components/ui/failure";
import { Loading } from "~/components/ui/loading";
import { Row } from "~/components/ui/row";
import { SectionHeader, SectionLink } from "~/components/ui/section";
import { Text } from "~/components/ui/text";
import { PAGE_TAB_BODY } from "~/components/zerops/project/pageLayout";

import type { PlaceInformationProps } from "./PlaceInformation";
import type { SettingsPlaceRow } from "./places.logic";

type PlacesRead = "reading" | "known" | "unavailable";

export function PlacesView({
  groupId,
  read,
  places,
  place,
  domain,
  structure,
  fixer,
  drafts,
  stageSetup,
  actions,
  information: Information,
}: {
  readonly groupId: string;
  readonly read: PlacesRead;
  readonly places: ReadonlyArray<SettingsPlaceRow>;
  readonly place?: string | undefined;
  readonly domain?: string | undefined;
  readonly structure: boolean;
  readonly fixer?: PlaceInformationProps["fixer"];
  readonly drafts: ReactNode;
  readonly stageSetup?:
    | { readonly action: ReactNode; readonly reason?: never }
    | { readonly action?: never; readonly reason: string }
    | undefined;
  readonly actions?: (place: SettingsPlaceRow) => ReactNode;
  readonly information: ComponentType<PlaceInformationProps>;
}) {
  const showSelected = useCallback((element: HTMLElement | null) => {
    element?.scrollIntoView({ block: "nearest" });
  }, []);
  if (read === "unavailable") {
    return <Failure cause="Couldn't read this project's places" size="line" />;
  }
  const hasStage = places.some(({ kind }) => kind === "stage");
  const stageSlot = hasStage
    ? { title: "Another Stage", line: "Keep another copy to try changes before they go live" }
    : { title: "No Stage", line: "A copy of Production to try changes on before they go live" };
  return (
    <div className={PAGE_TAB_BODY} data-settings-places="">
      {places.map((row) => {
        const selected = row.id !== undefined && row.id === place;
        const action = actions?.(row);
        const git = row.git;
        return (
          <section
            className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2"
            data-settings-place={row.id}
            key={row.id ?? row.kind}
            ref={selected ? showSelected : undefined}
          >
            <SectionHeader
              action={
                row.projectId === undefined ? undefined : (
                  <SectionLink
                    render={
                      <a href={zeropsProjectUrl(row.projectId)} rel="noreferrer" target="_blank" />
                    }
                  >
                    Zerops <ArrowUpRightIcon aria-hidden="true" />
                  </SectionLink>
                )
              }
              count={row.platform}
              size="page"
              title={row.title}
            />
            {row.slot ? (
              <Card data-settings-place-slot={row.kind} size="rows" variant="slot">
                <Row
                  lead={<RocketIcon aria-hidden="true" />}
                  line={<Text variant="remark">{row.reason}</Text>}
                  lineWraps
                  size="sm"
                  title={<Text variant="heading">{row.text}</Text>}
                />
                {action}
              </Card>
            ) : (
              <Card
                data-settings-place-row={row.kind}
                tone={row.state === "failing" ? "failed" : "default"}
              >
                <div className="flex min-w-0 gap-2 px-4 py-3.5" data-settings-place-standing="">
                  <Dot className="mt-1.5" tone={row.tone} />
                  <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-1">
                    <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
                      <Text className="min-w-0 break-words" variant="heading">
                        {row.text}
                      </Text>
                      {row.version ? <Text variant="remark">{row.version}</Text> : null}
                      {git === undefined ? null : (
                        <Text className="wrap-anywhere" variant="remark">
                          Git branch {git.branch}
                        </Text>
                      )}
                      {git?.links.map(({ repo, host, href }) => (
                        <Button
                          className="max-w-full"
                          key={repo}
                          render={
                            <a
                              aria-label={
                                git.links.length === 1 ? undefined : `Open ${repo} on ${host}`
                              }
                              href={href}
                              rel="noreferrer"
                              target="_blank"
                            />
                          }
                          size="xs"
                          variant="ghost-muted"
                        >
                          <span className="truncate">
                            {git.links.length === 1 ? `Open on ${host}` : repo}
                          </span>
                          <ArrowUpRightIcon aria-hidden="true" />
                        </Button>
                      ))}
                    </span>
                    {row.reason ? (
                      <Text className="break-words" variant="remark">
                        {row.reason}
                      </Text>
                    ) : null}
                    {row.brought ? (
                      <Text className="break-words" variant="remark">
                        {row.brought}
                      </Text>
                    ) : null}
                  </div>
                </div>
                <Information
                  domain={selected ? domain : undefined}
                  fixer={fixer}
                  groupId={groupId}
                  place={row}
                  structure={structure}
                />
                {action}
              </Card>
            )}
          </section>
        );
      })}
      {stageSetup === undefined ? null : (
        <section className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2">
          {hasStage ? null : <SectionHeader size="page" title="Stage" />}
          <Card data-settings-stage-slot="" size="rows" variant="slot">
            <Row
              control={stageSetup.action}
              line={<Text variant="remark">{stageSetup.reason ?? stageSlot.line}</Text>}
              lineWraps
              size="sm"
              title={<Text variant="heading">{stageSlot.title}</Text>}
            />
          </Card>
        </section>
      )}
      {read === "reading" ? <Loading label="Reading places" shape="rows" /> : null}
      <section className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2">
        <SectionHeader
          line="How a Mate starts the next draft and where it builds."
          size="page"
          title="Drafts"
        />
        <Card data-settings-drafts="" size="rows">
          {drafts}
        </Card>
      </section>
    </div>
  );
}
