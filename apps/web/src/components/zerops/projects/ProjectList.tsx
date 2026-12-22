/**
 * What the overview draws under its row: the containers no project holds, as one folded group.
 */

import { Card } from "../../ui/card";
import { Collapsible, CollapsibleTrigger } from "../../ui/collapsible";
import { ChevronRightIcon } from "lucide-react";
import { Fragment, useState } from "react";

import { cn } from "~/lib/utils";
import { Button } from "../../ui/button";
import { containersSummary, type UngroupedRow } from "./projectsView.logic";
import type { ZeropsProjectsFlowProps } from "./ZeropsProjectsFlow";
import { Text } from "~/components/ui/text";
import { List } from "~/components/ui/list";

/**
 * The projects no group holds — containers, and projects without a Mate — as one folded group:
 * its count, a line of their states, the re-probe for the silent ones, and their rows inside.
 */
export function OtherContainers<T>({
  rows,
  props,
}: {
  readonly rows: ReadonlyArray<UngroupedRow<T>>;
  readonly props: ZeropsProjectsFlowProps<T>;
}) {
  const [open, setOpen] = useState(false);
  if (rows.length === 0) return null;
  const summary = containersSummary(
    rows.map((row) => row.action),
    props.placementNotice,
  );
  const silent = rows.filter((row) => row.action === "retry-probe").map((row) => row.item);
  const mates = rows.filter((row) => props.isMate(row.item));
  const others = rows.filter((row) => !props.isMate(row.item));
  return (
    <Card variant="flat">
      <Collapsible
        className="flex flex-col"
        data-zerops-surface="other-containers"
        onOpenChange={setOpen}
        open={open}
        render={<section />}
      >
        <div className="flex min-h-12 min-w-0 items-center gap-x-3 px-3">
          <CollapsibleTrigger className="-ms-1 flex shrink-0 items-center gap-1.5 rounded-control ps-1 pe-1.5 text-body font-semibold text-foreground outline-none hover:bg-item-hover focus-visible:ring-2 focus-visible:ring-ring">
            <ChevronRightIcon
              aria-hidden="true"
              className={cn(
                "size-3.5 text-muted-foreground transition-transform duration-200 ease-out-strong",
                open && "rotate-90",
              )}
            />
            <span>
              {props.placementNotice === undefined
                ? "Other containers"
                : "Containers · placement unknown"}{" "}
              <span className="font-normal text-muted-foreground">{rows.length}</span>
            </span>
          </CollapsibleTrigger>
          {/* A narrow container has room for a cut "Not in a…" only: the summary waits for width. */}
          <Text className="hidden min-w-0 flex-1 @2xl/flow:block" truncate variant="note">
            {summary.line}
          </Text>
          {summary.retry > 0 ? (
            <Button
              className="ms-auto"
              onClick={() => props.onRetryContainers(silent)}
              size="sm"
              variant="secondary"
            >
              Try again ({summary.retry})
            </Button>
          ) : null}
        </div>
        {open ? (
          <div
            className="flex flex-col gap-2 px-3 pb-3 ps-8"
            data-zerops-surface="other-container-rows"
          >
            {mates.length > 0 ? (
              <div className="grid gap-2 @2xl/flow:grid-cols-2">
                {mates.map(({ item }) => (
                  <Fragment key={props.getKey(item)}>
                    {props.renderMate(item, { layout: "card" })}
                  </Fragment>
                ))}
              </div>
            ) : null}
            {others.length > 0 ? (
              <List className="flex flex-col" render={<ul />}>
                {others.map(({ item }) => (
                  <Fragment key={props.getKey(item)}>
                    {props.renderEnvironment(item, undefined)}
                  </Fragment>
                ))}
              </List>
            ) : null}
          </div>
        ) : null}
      </Collapsible>
    </Card>
  );
}
