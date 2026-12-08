import {
  projectServicesByPlace,
  type ServicesByPlace,
  type ServicesByPlaceCell,
  type ServicesByPlaceColumn,
  type ServicesByPlaceRow,
} from "@t3tools/client-runtime/data/projections/project";
import { formatUsd } from "@t3tools/shared/usageFormat";
import { Atom } from "effect/reactivity";

import { Card } from "~/components/ui/card";
import { List } from "~/components/ui/list";
import { SectionHeader } from "~/components/ui/section";
import { Skeleton } from "~/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "~/components/ui/table";
import { Text } from "~/components/ui/text";
import { useAccountOrgId, useProjection } from "~/zerops/accountData";

/** What each place and each Mate cost over the last 30 days, as the bands say it (`placeTotals`). */
interface PlaceCosts {
  readonly devUsd: number;
  readonly byProject: Readonly<Record<string, number>>;
  readonly byMate: Readonly<Record<string, number>>;
}

const NO_TABLE = Atom.make<ServicesByPlace | undefined>(undefined);

/** Services by place as the project's door answers it, with the bands' costs. */
export function ServicesByPlaceRead({
  groupId,
  spend,
}: {
  readonly groupId: string;
  readonly spend: PlaceCosts | undefined;
}) {
  const orgId = useAccountOrgId();
  const table = useProjection(
    projectServicesByPlace,
    orgId === null ? null : { orgId, appId: groupId },
    NO_TABLE,
  );
  return table === undefined ? null : <ServicesByPlaceView spend={spend} table={table} />;
}

/** A column's cost: Dev's or its project's, none while it is not known. */
function columnCost(column: ServicesByPlaceColumn, spend: PlaceCosts | undefined) {
  const usd =
    spend === undefined || column.cost === undefined
      ? undefined
      : column.cost.kind === "dev"
        ? spend.devUsd
        : spend.byProject[column.cost.projectId];
  return usd === undefined ? undefined : formatUsd(usd);
}

function CellWords({
  cell,
  cost,
}: {
  readonly cell: ServicesByPlaceCell;
  /** A Mate's own cost, beside its computer in Dev. */
  readonly cost: number | undefined;
}) {
  switch (cell.kind) {
    case "runs":
      return (
        <span>
          {cell.said}
          {cost === undefined ? null : <Text variant="note">{` · ${formatUsd(cost)}`}</Text>}
        </span>
      );
    case "lacks":
      return <Text variant="note">—</Text>;
    case "reading":
      return <Skeleton className="h-3 w-16" />;
    case "unknown":
      return <Text variant="note">Couldn't read</Text>;
  }
}

/** A Mate's own cost stands in its Dev cell. */
const mateCost = (
  row: ServicesByPlaceRow,
  column: ServicesByPlaceColumn | undefined,
  spend: PlaceCosts | undefined,
) => (row.mate === undefined || column?.cost?.kind !== "dev" ? undefined : spend?.byMate[row.mate]);

const COST_ROW = "Last 30 days";

/** A row's name: a Mate's, or a service's hostname. */
function RowTitle({ row }: { readonly row: ServicesByPlaceRow }) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      <Text variant="heading">{row.title}</Text>
    </span>
  );
}

/**
 * What each place runs, side by side: where Places is `@2xl` wide (the width at which its bands
 * set their columns side by side) a table with a column per place, below it one block per row
 * with a line per place, so nothing scrolls sideways.
 */
export function ServicesByPlaceView({
  table,
  spend,
}: {
  readonly table: ServicesByPlace;
  readonly spend: PlaceCosts | undefined;
}) {
  const { columns, rows } = table;
  const costs = spend !== undefined;
  return (
    <section className="flex min-w-0 flex-col gap-2" data-services-by-place="">
      <SectionHeader
        line="What each place runs, side by side. A dash: that place does not run it."
        title="Services by place"
      />
      <Card className="@2xl/places:hidden" size="rows">
        <List>
          {rows.map((row) => (
            <div
              className="flex flex-col gap-1 px-3 py-2.5"
              data-services-by-place-row={row.key}
              key={row.key}
            >
              <span className="flex min-w-0 items-center gap-2">
                <RowTitle row={row} />
                {row.type === undefined ? null : <Text variant="note">{row.type}</Text>}
              </span>
              {row.cells.map((cell, at) => (
                <div
                  className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-2 text-caption"
                  key={columns[at]?.key}
                >
                  <Text variant="label">{columns[at]?.title}</Text>
                  {columns[at]?.note === undefined ? (
                    <CellWords cell={cell} cost={mateCost(row, columns[at], spend)} />
                  ) : (
                    <Text variant="note">{columns[at]?.note}</Text>
                  )}
                </div>
              ))}
            </div>
          ))}
          {costs ? (
            <div className="flex flex-col gap-1 px-3 py-2.5">
              <Text variant="label">{COST_ROW}</Text>
              {columns.map((column) => (
                <div className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-2" key={column.key}>
                  <Text variant="label">{column.title}</Text>
                  <Text variant="heading">{columnCost(column, spend)}</Text>
                </div>
              ))}
            </div>
          ) : null}
        </List>
      </Card>
      <Card className="hidden @2xl/places:flex" size="rows">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead />
              {columns.map((column) => (
                <TableHead data-services-by-place-column={column.key} key={column.key}>
                  {column.title}
                  {column.note === undefined ? null : (
                    <Text render={<div />} variant="note">
                      {column.note}
                    </Text>
                  )}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow data-services-by-place-row={row.key} key={row.key}>
                <TableCell className="align-top">
                  <RowTitle row={row} />
                  {row.type === undefined ? null : (
                    <Text render={<div />} variant="note">
                      {row.type}
                    </Text>
                  )}
                </TableCell>
                {row.cells.map((cell, at) => (
                  <TableCell
                    className="align-top"
                    data-services-by-place-cell={cell.kind}
                    key={columns[at]?.key}
                  >
                    <CellWords cell={cell} cost={mateCost(row, columns[at], spend)} />
                  </TableCell>
                ))}
              </TableRow>
            ))}
            {costs ? (
              <TableRow>
                <TableCell>
                  <Text variant="label">{COST_ROW}</Text>
                </TableCell>
                {columns.map((column) => (
                  <TableCell key={column.key}>
                    <Text variant="heading">{columnCost(column, spend)}</Text>
                  </TableCell>
                ))}
              </TableRow>
            ) : null}
          </TableBody>
        </Table>
      </Card>
    </section>
  );
}
