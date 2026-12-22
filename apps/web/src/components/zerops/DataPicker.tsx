/**
 * The Data page before a database is open: the Mate's data services, or what stands while there are none, while they are read, or when the
 * console did not answer. A Mate with one database never stands here: its tables open at once
 * (`ZeropsDataPanel`).
 */
import type { ZeropsTopologyService } from "@t3tools/client-runtime/zerops/topology";
import { serviceStatusTone } from "@t3tools/client-runtime/zerops/serviceMap";
import { platformLabel } from "@t3tools/client-runtime/zerops/platformStatus";
import { DatabaseIcon, RefreshCwIcon } from "lucide-react";
import type { ReactNode } from "react";

import { RightPanelPageEdge } from "../RightPanelPage";
import {
  PanelEmpty,
  PanelFailure,
  PanelPageBody,
  PanelReading,
  PanelRowEnd,
  PanelRows,
} from "../sidePanel/PanelPageParts";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { LogoTile } from "../ui/logo-tile";
import { Row } from "../ui/row";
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

/** Read again at the page's edge, over its list and over an open database alike. */
export function DataReadAgain({ onRefresh }: { readonly onRefresh: () => void }) {
  return (
    <RightPanelPageEdge>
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
    </RightPanelPageEdge>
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
    <PanelRows data-zerops-data-services="">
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
          control={<PanelRowEnd does={row.canBrowse ? "opens" : "none"} />}
          lead={
            <LogoTile>
              <DatabaseIcon />
            </LogoTile>
          }
          line={
            row.vpnGateReason === undefined ? (
              row.typeWords
            ) : (
              <>
                {row.typeWords} · <span data-zerops-data-service-vpn-hint>{row.vpnGateReason}</span>
              </>
            )
          }
          onClick={() => (row.canBrowse ? onOpenService(row.hostname) : undefined)}
          pressable
          render={<button disabled={!row.canBrowse} type="button" />}
          title={row.hostname}
        />
      ))}
    </PanelRows>
  );
}

export function DataPicker({
  state,
  mateName,
  notice,
  onRefresh,
  onOpenService,
  onAskForDatabase,
}: {
  readonly state: DataPickerState;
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
      <DataReadAgain onRefresh={onRefresh} />
      {state.kind === "failed" ? (
        <PanelFailure cause="The database didn't answer." onRetry={onRefresh} why={state.reason} />
      ) : state.kind === "reading" ? (
        <PanelReading label="The databases" />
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
