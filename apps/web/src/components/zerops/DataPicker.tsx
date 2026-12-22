/**
 * The Data place before a database is open: the page's bar (whose database it is, Read again) and
 * the Mate's data services, or what stands while there are none, while they are read, or when the
 * console did not answer. A Mate with one database never stands here: its tables open at once
 * (`ZeropsDataPanel`).
 */
import type { ZeropsTopologyService } from "@t3tools/client-runtime/zerops/topology";
import { serviceStatusTone } from "@t3tools/client-runtime/zerops/serviceMap";
import { platformLabel } from "@t3tools/client-runtime/zerops/platformStatus";
import { DatabaseIcon, RefreshCwIcon } from "lucide-react";
import type { ReactNode } from "react";

import { PanelEmpty, PanelFailure, PanelPageBar, PanelPageBody } from "../sidePanel/PanelPageParts";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Card } from "../ui/card";
import { List } from "../ui/list";
import { Loading } from "../ui/loading";
import { Row } from "../ui/row";
import { Skeleton } from "../ui/skeleton";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import type { DataPickerStateOf } from "./dataPicker.logic";
import { STATUS_BADGE_TONE } from "./primitives";

/** One data service as the list draws it, from the console's listing or, while it opens, Zerops'. */
export interface DataServiceRowView {
  readonly hostname: string;
  readonly topologyService: ZeropsTopologyService | undefined;
  readonly typeWords: string;
  readonly viewOnly: boolean;
  readonly canBrowse: boolean;
  readonly vpnGateReason: string | undefined;
}

export type DataPickerState = DataPickerStateOf<DataServiceRowView>;

/**
 * The Data page's bar: whose database it is as its title at the start, as the App names its part,
 * and Read again at its end.
 */
export function DataPageBar({
  whose,
  onRefresh,
}: {
  readonly whose: string | undefined;
  readonly onRefresh: () => void;
}) {
  return (
    <PanelPageBar
      end={
        <>
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  aria-label="Read again"
                  data-zerops-data-refresh
                  onClick={onRefresh}
                  size="icon-sm"
                  variant="ghost"
                />
              }
            >
              <RefreshCwIcon />
            </TooltipTrigger>
            <TooltipPopup>Read again</TooltipPopup>
          </Tooltip>
        </>
      }
    >
      {whose === undefined ? null : (
        <span className="truncate font-medium text-foreground" data-panel-whose="">
          {whose}
        </span>
      )}
    </PanelPageBar>
  );
}

/**
 * The list's place while the console reads: a card of three rows in the real rows' shape, a
 * square mark and two lines, so the services take their place without a move.
 */
function ServiceRowsReading() {
  return (
    <PanelPageBody>
      <Card size="rows" variant="flat">
        <Loading label="The database">
          <List>
            {Array.from({ length: 3 }, (_, index) => (
              <div className="flex min-h-14 items-center gap-3 px-2.5" key={index}>
                <Skeleton className="size-8 shrink-0" />
                <div className="flex min-w-0 flex-1 flex-col gap-2">
                  <Skeleton className="h-3 w-1/4" />
                  <Skeleton className="h-3 w-2/5" />
                </div>
              </div>
            ))}
          </List>
        </Loading>
      </Card>
    </PanelPageBody>
  );
}

function ServiceRows({
  rows,
  onOpenService,
}: {
  readonly rows: ReadonlyArray<DataServiceRowView>;
  readonly onOpenService: (hostname: string) => void;
}) {
  return (
    <Card size="rows" variant="flat">
      <List data-zerops-data-services="">
        {rows.map((row) => (
          <Row
            aria-disabled={row.canBrowse ? undefined : true}
            badges={
              <>
                {row.topologyService !== undefined ? (
                  <Badge
                    dot
                    data-zerops-data-service-status
                    tone={STATUS_BADGE_TONE[serviceStatusTone(row.topologyService)]}
                  >
                    {platformLabel(row.topologyService.status)}
                  </Badge>
                ) : null}
                {row.viewOnly ? <Badge data-zerops-data-service-view-only>View only</Badge> : null}
              </>
            }
            data-zerops-data-service={row.hostname}
            key={row.hostname}
            lead={<DatabaseIcon />}
            line={
              row.vpnGateReason === undefined ? (
                row.typeWords
              ) : (
                <>
                  {row.typeWords} ·{" "}
                  <span data-zerops-data-service-vpn-hint>{row.vpnGateReason}</span>
                </>
              )
            }
            onClick={() => (row.canBrowse ? onOpenService(row.hostname) : undefined)}
            pressable
            render={<button disabled={!row.canBrowse} type="button" />}
            title={row.hostname}
          />
        ))}
      </List>
    </Card>
  );
}

export function DataPicker({
  state,
  whose,
  mateName,
  notice,
  onRefresh,
  onOpenService,
  onAskForDatabase,
}: {
  readonly state: DataPickerState;
  readonly whose: string | undefined;
  readonly mateName: string | undefined;
  /** A read that failed under the list, said below it. */
  readonly notice?: ReactNode;
  readonly onRefresh: () => void;
  readonly onOpenService: (hostname: string) => void;
  /** Writes the ask for a database into the composer; none for a reader. */
  readonly onAskForDatabase?: (() => void) | undefined;
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col" data-zerops-data-panel="picker">
      <DataPageBar onRefresh={onRefresh} whose={whose} />
      {state.kind === "failed" ? (
        <PanelFailure cause="The database didn't answer." onRetry={onRefresh} why={state.reason} />
      ) : state.kind === "reading" ? (
        <ServiceRowsReading />
      ) : state.kind === "none" ? (
        <PanelEmpty
          action={
            onAskForDatabase === undefined ? undefined : (
              <Button
                data-zerops-data-ask=""
                onClick={onAskForDatabase}
                size="sm"
                variant="secondary"
              >
                {`Ask ${mateName ?? "the Mate"} to add one`}
              </Button>
            )
          }
          mark={<DatabaseIcon />}
          title="No database yet"
        >
          Add one when the app has something to remember.
        </PanelEmpty>
      ) : (
        <PanelPageBody>
          <ServiceRows onOpenService={onOpenService} rows={state.rows} />
          {notice}
        </PanelPageBody>
      )}
    </div>
  );
}
