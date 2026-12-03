/**
 * An app's access as one table: people down, the app's places across — Production, each Stage,
 * then each Mate with its owner's face. A cell is a person's level on one place; an organization
 * owner or admin picks another from it, one place at a time, or the same for every place from the
 * person's *Same everywhere…*. A grant that differs from the organization's default carries
 * a *set here* badge. A Mate's owner is its Owner and stays so.
 *
 * With many places the table scrolls sideways inside its card, the people column standing still;
 * on a phone each person opens a page with one row per place. A place's own page and a Mate's
 * *Access* show one column of it, read only
 * (`PlaceAccessSummary`), linked back here.
 *
 * A pure view: the table (`accessTable.logic.ts`) and what is being changed arrive; each choice
 * goes back to the caller, which writes it.
 */
import { Link } from "@tanstack/react-router";
import { ChevronDownIcon, ChevronRightIcon, MoreHorizontalIcon } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { useIsMobile } from "~/hooks/useMediaQuery";

import {
  WorkspaceBreadcrumb,
  WorkspaceBreadcrumbItem,
  WorkspaceBreadcrumbSeparator,
} from "../../WorkspaceBreadcrumb";
import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from "../../ui/alert-dialog";
import { Badge } from "../../ui/badge";
import { Button, InlineButton } from "../../ui/button";
import {
  Menu,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuTrigger,
} from "../../ui/menu";
import { Row } from "../../ui/row";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../../ui/table";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../../ui/tooltip";
import { PersonAvatar } from "../primitives";
import {
  accessColumnAnchor,
  CELL_WORDS,
  cellIsSetHere,
  rowSummary,
  type AccessCell,
  type AccessColumn,
  type AccessRow,
  type AccessTableView,
  type CellChoice,
  type CellLevel,
  type columnPeople,
} from "./accessTable.logic";
import {
  ADD_TROUBLE,
  AccessBadge,
  AddAccess,
  CARD_SECTION,
  type AccessPick,
} from "./ProjectAccessChips";
import { cn } from "~/lib/utils";
import { LEVEL_MEANING, selfLowerWords } from "./projectPeople.logic";
import { Loading } from "~/components/ui/loading";

import { EmptyState } from "~/components/ui/empty";
import { Failure } from "~/components/ui/failure";
import { Text } from "~/components/ui/text";
import { List } from "~/components/ui/list";
import { SectionHeader } from "~/components/ui/section";

/** The key a cell's write is held under while it saves, and its refusal said by. */
export const cellKey = (row: Pick<AccessRow, "key">, projectId: string): string =>
  `${row.key}:${projectId}`;

interface ProjectAccessTableProps {
  readonly view: AccessTableView;
  readonly groupId: string;
  readonly personId?: string | undefined;
  readonly label?: string;
  readonly action?: ReactNode;
  /** Cells (`cellKey`) and rows (their key) being written now. */
  readonly saving?: ReadonlySet<string>;
  /** What a refusal said, by cell or row key; `add` for adding people. */
  readonly troubles?: Readonly<Record<string, string>>;
  readonly onCell?: (row: AccessRow, column: AccessColumn, choice: CellChoice) => void;
  readonly onEverywhere?: (row: AccessRow, choice: CellChoice) => void;
  readonly onWithdraw?: (row: AccessRow) => void;
  readonly onAdd?: (picks: ReadonlyArray<AccessPick>) => void;
  readonly adding?: boolean;
  /** Whether a person's face leads to their Team page. */
  readonly personPage?: (clientUserId: string) => boolean;
  /** The column a place's page linked to: brought into view and marked. */
  readonly focus?: string | undefined;
}

/** A pending choice that gives up the viewer's own full access, asked first. */
interface Asking {
  readonly row: AccessRow;
  readonly column: AccessColumn | null;
  readonly choice: CellChoice;
}

const lowersOwn = (row: AccessRow, choice: CellChoice, cells: ReadonlyArray<AccessCell>) =>
  row.self &&
  (choice === "read" || choice === "none") &&
  cells.some(({ level }) => level === "full" || level === "owner");

export function ProjectAccessTable({
  view,
  groupId,
  personId,
  label = "People",
  action,
  saving,
  troubles,
  onCell,
  onEverywhere,
  onWithdraw,
  onAdd,
  adding = false,
  personPage,
  focus,
}: ProjectAccessTableProps) {
  const phone = useIsMobile();
  const [asking, setAsking] = useState<Asking | null>(null);
  const rows = view.kind === "table" ? view.rows : [];
  const columns = view.kind === "table" ? view.columns : [];
  const person = personId === undefined ? undefined : rows.find(({ key }) => key === personId);
  const phoneFocusIndex = phone ? columns.findIndex(({ projectId }) => projectId === focus) : -1;
  const phoneFocus = columns[phoneFocusIndex];

  const chooseCell = (row: AccessRow, column: AccessColumn, choice: CellChoice) => {
    const cell = row.cells.find(({ projectId }) => projectId === column.projectId);
    if (cell !== undefined && lowersOwn(row, choice, [cell])) setAsking({ row, column, choice });
    else onCell?.(row, column, choice);
  };
  const chooseEverywhere = (row: AccessRow, choice: CellChoice) => {
    if (lowersOwn(row, choice, row.cells)) setAsking({ row, column: null, choice });
    else onEverywhere?.(row, choice);
  };
  const handlers: RowHandlers = {
    ...(onCell === undefined ? {} : { onCell: chooseCell }),
    ...(onEverywhere === undefined ? {} : { onEverywhere: chooseEverywhere }),
    ...(onWithdraw === undefined ? {} : { onWithdraw }),
  };

  const said = Object.entries(troubles ?? {}).flatMap(([key, line]) => {
    if (key === ADD_TROUBLE) return personId === undefined ? [{ key, line }] : [];
    const row = rows.find(
      (one) =>
        (personId === undefined || one.key === personId) &&
        (key === one.key || key.startsWith(`${one.key}:`)),
    );
    if (row === undefined) return [];
    const column = columns.find(({ projectId }) => key === cellKey(row, projectId));
    return [
      { key, line: `${row.name}${column === undefined ? "" : ` · ${column.label}`}: ${line}` },
    ];
  });
  const addable =
    personId === undefined &&
    view.kind === "table" &&
    view.invite &&
    onAdd !== undefined &&
    view.candidates.length > 0
      ? { candidates: view.candidates, onAdd }
      : null;
  const lower = selfLowerWords("ADMIN");

  return (
    <section
      aria-label={person?.name ?? label}
      className={cn(CARD_SECTION, "min-w-0 grid-cols-1")}
      data-zerops-surface="access-table"
    >
      {personId === undefined ? (
        <SectionHeader
          action={action}
          id={phoneFocus === undefined ? undefined : accessColumnAnchor(phoneFocus.projectId)}
          level={3}
          line={phoneFocus === undefined ? undefined : `Access to ${phoneFocus.label}`}
          size="panel"
          title={label}
        />
      ) : (
        <WorkspaceBreadcrumb ariaLabel="People and access">
          <WorkspaceBreadcrumbItem>
            <InlineButton
              render={
                <Link params={{ groupId }} search={{ setup: "people" }} to="/group/$groupId/flow" />
              }
              tone="muted"
            >
              {label}
            </InlineButton>
          </WorkspaceBreadcrumbItem>
          <WorkspaceBreadcrumbSeparator />
          <WorkspaceBreadcrumbItem current>
            <span className="truncate">{person?.name ?? "Access"}</span>
          </WorkspaceBreadcrumbItem>
        </WorkspaceBreadcrumb>
      )}
      {view.kind === "reading" ? (
        <Loading count={3} label="Who has access" shape="rows" />
      ) : view.kind === "unreadable" ? (
        <Failure cause={view.line} size="line" />
      ) : personId !== undefined ? (
        person === undefined ? (
          <EmptyState size="line">This person’s access isn’t listed.</EmptyState>
        ) : (
          <PersonAccess
            columns={columns}
            handlers={handlers}
            linked={personPage?.(person.key) === true}
            row={person}
            saving={saving}
          />
        )
      ) : phone ? (
        <List aria-label={label} edges render={<ul />}>
          {rows.map((row) => (
            <PersonAccessLink
              columns={columns}
              focusedCell={row.cells[phoneFocusIndex]}
              groupId={groupId}
              key={row.key}
              row={row}
            />
          ))}
        </List>
      ) : (
        <AccessGrid
          columns={columns}
          focus={focus}
          handlers={handlers}
          label={label}
          personPage={personPage}
          rows={rows}
          saving={saving}
        />
      )}
      {said.map(({ key, line }) => (
        <Failure cause={line} key={key} role="alert" size="line" />
      ))}
      {addable === null ? null : (
        <span className="-ms-2.5 flex items-center gap-1">
          <AddAccess adding={adding} candidates={addable.candidates} onAdd={addable.onAdd} />
        </span>
      )}
      <AlertDialog
        onOpenChange={(open) => {
          if (!open) setAsking(null);
        }}
        open={asking !== null}
      >
        <AlertDialogPopup>
          <AlertDialogHeader>
            <AlertDialogTitle>{lower.title}</AlertDialogTitle>
            <AlertDialogDescription>{lower.description}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogClose render={<Button variant="secondary" />}>Cancel</AlertDialogClose>
            <Button
              onClick={() => {
                if (asking !== null) {
                  if (asking.column === null) onEverywhere?.(asking.row, asking.choice);
                  else onCell?.(asking.row, asking.column, asking.choice);
                }
                setAsking(null);
              }}
              variant="destructive"
            >
              Give it up
            </Button>
          </AlertDialogFooter>
        </AlertDialogPopup>
      </AlertDialog>
    </section>
  );
}

interface RowHandlers {
  readonly onCell?: (row: AccessRow, column: AccessColumn, choice: CellChoice) => void;
  readonly onEverywhere?: (row: AccessRow, choice: CellChoice) => void;
  readonly onWithdraw?: (row: AccessRow) => void;
}

/** The table proper: sticky people column, one column per place, scrolling inside its card. */
function AccessGrid({
  rows,
  columns,
  handlers,
  saving,
  label,
  personPage,
  focus,
}: {
  readonly rows: ReadonlyArray<AccessRow>;
  readonly columns: ReadonlyArray<AccessColumn>;
  readonly handlers: RowHandlers;
  readonly saving: ReadonlySet<string> | undefined;
  readonly label: string;
  readonly personPage: ((clientUserId: string) => boolean) | undefined;
  readonly focus: string | undefined;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  // A place's page linked to its column: bring it into view once, where the person asked for it.
  useEffect(() => {
    if (focus === undefined) return;
    scroller.current
      ?.querySelector(`#${CSS.escape(accessColumnAnchor(focus))}`)
      ?.scrollIntoView({ block: "center", inline: "center" });
  }, [focus]);
  return (
    // It scrolls sideways inside its card, reaching out so its words stand on the section's edge;
    // it holds its own screen-reader words, which would otherwise widen the page. The column a
    // place's page linked to is lit.
    <div
      className="relative -mx-2 mt-0.5 min-w-0 max-w-full [&_[data-focus]]:bg-item-picked [&_thead_th[data-focus]]:text-foreground"
      ref={scroller}
    >
      <Table aria-label={label} size="md">
        <TableHeader>
          <TableRow>
            <TableHead className="w-px min-w-55" scope="col" sticky>
              <span className="sr-only">Person</span>
            </TableHead>
            {columns.map((column) => (
              <TableHead
                className="min-w-28"
                data-focus={focus === column.projectId || undefined}
                data-kind={column.kind}
                id={accessColumnAnchor(column.projectId)}
                key={column.projectId}
                scope="col"
              >
                <ColumnHead column={column} />
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row.key}>
              <TableHead className="w-px min-w-55" scope="row" sticky>
                <span className="flex min-w-0 items-center justify-between gap-2">
                  <Who linked={personPage?.(row.key) === true} row={row} />
                  <RowMenu busy={saving?.has(row.key) === true} handlers={handlers} row={row} />
                </span>
              </TableHead>
              {row.cells.map((cell, index) => {
                const column = columns[index]!;
                return (
                  <TableCell
                    data-focus={focus === column.projectId || undefined}
                    key={cell.projectId}
                  >
                    <Cell
                      busy={
                        saving?.has(row.key) === true ||
                        saving?.has(cellKey(row, cell.projectId)) === true
                      }
                      cell={cell}
                      column={column}
                      onChoose={handlers.onCell}
                      row={row}
                    />
                  </TableCell>
                );
              })}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

/** A column's head: the place's word, or a Mate's name with its owner's face. */
const COLUMN_HEAD = "inline-flex max-w-45 items-center gap-1.5 overflow-hidden text-ellipsis";

/** A person's face and words, a press to their Team page where they have one. */
const FACE = "grid min-w-0 cursor-default grid-cols-[24px_minmax(0,1fr)] items-center gap-x-2.5";

function ColumnHead({ column }: { readonly column: AccessColumn }) {
  if (column.kind !== "mate" || column.owner === null)
    return (
      <span className={COLUMN_HEAD}>
        <span data-part="label">{column.label}</span>
      </span>
    );
  return (
    <Tooltip>
      <TooltipTrigger render={<span className={COLUMN_HEAD} />}>
        <PersonAvatar name={column.owner.name} picture={column.owner.avatarUrl} size={16} />
        <span data-part="label">{column.label}</span>
      </TooltipTrigger>
      <TooltipPopup side="top">
        {column.label} is {column.owner.name}’s Mate
      </TooltipPopup>
    </Tooltip>
  );
}

/** A person: face, name, and an invitation said as one. */
function Who({ row, linked }: { readonly row: AccessRow; readonly linked: boolean }) {
  const inner = (
    <>
      <PersonAvatar name={row.name} picture={row.avatarUrl} size={24} />
      <span className="grid min-w-0">
        <span
          className="overflow-hidden font-medium text-ellipsis text-foreground underline-offset-2 group-hover/face:underline"
          data-part="name"
        >
          {row.you ? `${row.short} (you)` : row.short}
        </span>
        {row.pending ? (
          <span className="overflow-hidden text-caption leading-4 text-ellipsis text-muted-foreground">
            Invited
          </span>
        ) : null}
      </span>
    </>
  );
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          linked ? (
            <Link
              className={cn(FACE, "group/face cursor-pointer", row.pending && "opacity-55")}
              params={{ clientUserId: row.key }}
              to="/settings/team/$clientUserId"
            />
          ) : (
            <span className={cn(FACE, row.pending && "opacity-55")} />
          )
        }
      >
        {inner}
      </TooltipTrigger>
      <TooltipPopup variant="rich" side="bottom">
        <span className="grid min-w-45 gap-0.5 px-0.5 py-1 text-left">
          <span className="text-body leading-4.5 font-semibold">{row.name}</span>
          {row.email === null || row.email === row.name ? null : (
            <Text variant="note">{row.email}</Text>
          )}
          <Text variant="meta">
            {[row.role, ...(row.pending ? ["invited, not joined yet"] : [])].join(" · ")}
          </Text>
        </span>
      </TooltipPopup>
    </Tooltip>
  );
}

/** *Same everywhere…*: a level for every place but their own Mates; withdrawing an invitation. */
function RowMenu({
  row,
  busy,
  handlers,
}: {
  readonly row: AccessRow;
  readonly busy: boolean;
  readonly handlers: RowHandlers;
}) {
  const { onEverywhere, onWithdraw } = handlers;
  const everywhere = onEverywhere === undefined ? [] : row.everywhere;
  const withdraw = row.withdraw && onWithdraw !== undefined;
  if (everywhere.length === 0 && !withdraw) return null;
  return (
    <Menu>
      <MenuTrigger
        aria-label={`Access actions for ${row.name}`}
        disabled={busy}
        render={<Button size="icon-sm" variant="ghost" />}
      >
        <MoreHorizontalIcon aria-hidden="true" />
      </MenuTrigger>
      <MenuPopup align="start">
        {everywhere.length === 0 ? null : (
          <MenuGroup>
            <MenuGroupLabel>Same everywhere…</MenuGroupLabel>
            {everywhere.map(({ choice, label }) => (
              <MenuItem key={choice} onClick={() => onEverywhere?.(row, choice)}>
                {label}
              </MenuItem>
            ))}
          </MenuGroup>
        )}
        {withdraw ? (
          <>
            {everywhere.length === 0 ? null : <MenuSeparator />}
            <MenuItem onClick={() => onWithdraw?.(row)} variant="destructive">
              Withdraw invite
            </MenuItem>
          </>
        ) : null}
      </MenuPopup>
    </Menu>
  );
}

function SetHereBadge() {
  return <Badge>set here</Badge>;
}

/** The level and the badge that marks a grant overriding the organization's default. */
function Level({
  cell,
  busy,
  detail,
  setHere,
}: {
  readonly cell: AccessCell;
  readonly busy: boolean;
  readonly detail: boolean;
  readonly setHere: boolean;
}) {
  if (busy) return <AccessBadge busy level="read" />;
  if (cell.level === "owner") return <AccessBadge level="owner" />;
  if (!detail && cell.level === "none" && !setHere)
    return (
      <span className="text-caption leading-5 font-normal text-muted-foreground">
        <span aria-hidden="true">–</span>
        <span className="sr-only">{CELL_WORDS[cell.level]}</span>
      </span>
    );
  return (
    <>
      <Text variant={setHere ? "heading" : "note"}>
        {CELL_WORDS[cell.level]}
        {cell.byDefault ? <span className="sr-only">, organization default</span> : null}
      </Text>
      {setHere ? <SetHereBadge /> : null}
    </>
  );
}

/** What a level means, in one line: owner and unknown cells say why they stand as they do. */
const meaningOf = (level: CellLevel): string | null =>
  level === "owner" || level === "unknown" ? null : LEVEL_MEANING[level];

/**
 * What a cell says when hovered: its level and what it lets them do, then where it comes from —
 * the organization, by their role, or this place — and why it's fixed.
 */
const cellTip = (cell: AccessCell, column: AccessColumn, row: AccessRow): string => {
  const meaning = meaningOf(cell.level);
  if (meaning === null) return cell.fixed ?? `${column.label} is ${row.name}’s Mate.`;
  return [
    `${CELL_WORDS[cell.level]} on ${column.label}: ${meaning}`,
    cell.byDefault ? `From the organization (${row.role}).` : "Set for this place.",
    ...(cell.fixed === null ? [] : [cell.fixed]),
  ].join(" ");
};

function Cell({
  row,
  column,
  cell,
  busy,
  detail = false,
  onChoose,
}: {
  readonly row: AccessRow;
  readonly column: AccessColumn;
  readonly cell: AccessCell;
  readonly busy: boolean;
  readonly detail?: boolean;
  readonly onChoose: RowHandlers["onCell"];
}) {
  const tip = cellTip(cell, column, row);
  const setHere = cellIsSetHere(cell, row.roleCode);
  const level = <Level busy={busy} cell={cell} detail={detail} setHere={setHere} />;
  if (cell.choices.length === 0 || onChoose === undefined)
    return (
      <Tooltip>
        <TooltipTrigger
          render={
            <span className="-ms-1.5 inline-flex min-h-7 cursor-default items-center gap-1.5 rounded-control ps-1.5 pe-1" />
          }
        >
          {level}
        </TooltipTrigger>
        <TooltipPopup variant="rich" side="top">
          {tip}
        </TooltipPopup>
      </Tooltip>
    );
  const held = cell.choices.find(({ checked }) => checked)?.choice ?? "";
  return (
    <Menu>
      <Tooltip>
        <MenuTrigger
          aria-label={`Change ${row.name}’s access on ${column.label} from ${CELL_WORDS[cell.level]}${setHere ? ", set here" : cell.byDefault ? ", organization default" : ""}`}
          disabled={busy}
          render={
            <TooltipTrigger
              render={<Button className="group/cell -ms-2.5" size="sm" variant="ghost" />}
            />
          }
        >
          {level}
          <ChevronDownIcon
            aria-hidden="true"
            className={cn(
              "size-3.5 text-muted-foreground",
              !detail &&
                "opacity-0 transition-opacity duration-150 ease-out-strong group-hover/cell:opacity-100 group-focus-visible/cell:opacity-100 group-data-popup-open/cell:opacity-100",
            )}
          />
        </MenuTrigger>
        <TooltipPopup variant="rich" side="top">
          {tip}
        </TooltipPopup>
      </Tooltip>
      <MenuPopup align="start">
        <MenuGroup>
          <MenuGroupLabel>
            {row.short} on {column.label}
          </MenuGroupLabel>
          <MenuRadioGroup
            onValueChange={(value) => {
              if (value !== held) onChoose(row, column, value as CellChoice);
            }}
            value={held}
          >
            {cell.choices.map((entry) => (
              <MenuRadioItem key={entry.choice} value={entry.choice} variant="check">
                {entry.label}
              </MenuRadioItem>
            ))}
          </MenuRadioGroup>
        </MenuGroup>
      </MenuPopup>
    </Menu>
  );
}

/** A phone's person row opens their access within this project. */
function PersonAccessLink({
  columns,
  focusedCell,
  groupId,
  row,
}: {
  readonly columns: ReadonlyArray<AccessColumn>;
  readonly focusedCell: AccessCell | undefined;
  readonly groupId: string;
  readonly row: AccessRow;
}) {
  const { line, setHere } = rowSummary(row, columns, focusedCell);
  return (
    <li>
      <Row
        lead={
          <PersonAvatar
            className={row.pending ? "opacity-55" : undefined}
            name={row.name}
            picture={row.avatarUrl}
            size={24}
          />
        }
        line={
          <>
            {line}
            {setHere ? (
              <>
                {" "}
                <SetHereBadge />
              </>
            ) : null}
          </>
        }
        lineWraps
        meta={<ChevronRightIcon aria-hidden="true" className="size-4" />}
        pressable
        render={
          <Link
            params={{ groupId }}
            search={{ setup: "people", person: row.key }}
            to="/group/$groupId/flow"
          />
        }
        size="sm"
        title={row.you ? `${row.name} (you)` : row.name}
      />
    </li>
  );
}

/** One row per place, with the same access choices as the table. */
function PersonAccess({
  row,
  columns,
  handlers,
  saving,
  linked,
}: {
  readonly row: AccessRow;
  readonly columns: ReadonlyArray<AccessColumn>;
  readonly handlers: RowHandlers;
  readonly saving: ReadonlySet<string> | undefined;
  readonly linked: boolean;
}) {
  const busy = saving?.has(row.key) === true;
  return (
    <>
      <SectionHeader
        action={<RowMenu busy={busy} handlers={handlers} row={row} />}
        level={3}
        line={row.pending ? "Invited" : undefined}
        size="panel"
        title="Access"
      />
      <List aria-label="Access by place" edges render={<ul />}>
        {row.cells.map((cell, index) => {
          const column = columns[index]!;
          return (
            <li key={cell.projectId}>
              <Row
                control={
                  <Cell
                    busy={busy || saving?.has(cellKey(row, cell.projectId)) === true}
                    cell={cell}
                    column={column}
                    detail
                    onChoose={handlers.onCell}
                    row={row}
                  />
                }
                controlStays
                size="sm"
                title={column.label}
              />
            </li>
          );
        })}
      </List>
      {linked ? (
        <InlineButton
          className="justify-self-start"
          render={<Link params={{ clientUserId: row.key }} to="/settings/team/$clientUserId" />}
        >
          Team profile <ChevronRightIcon aria-hidden="true" />
        </InlineButton>
      ) : null}
    </>
  );
}

/** A face's hover on a place's page: what their level lets them do, and where it comes from. */
function summaryTip(
  person: NonNullable<ReturnType<typeof columnPeople>>["people"][number],
  label: string,
): string {
  const meaning = meaningOf(person.level);
  if (meaning === null) return `${label} is ${person.name}’s Mate.`;
  return [
    `${person.name}, ${CELL_WORDS[person.level]}: ${meaning}`,
    person.byDefault ? `From the organization (${person.role}).` : "Set for this place.",
  ].join(" ");
}

/** What stands for a place's people while they are read, or where they can't be. */
export function AccessUnread({ view }: { readonly view: AccessTableView }) {
  if (view.kind === "reading") return <Loading label="Reading who has access" shape="words" />;
  if (view.kind === "unreadable") return <Failure cause={view.line} size="line" />;
  return null;
}

/**
 * Who reaches one place, read only: faces with their level there, and the way to change it on the
 * app's page — a place's own page, a Mate's *Access*.
 */
export function PlaceAccessSummary({
  summary,
  unread,
  change,
}: {
  /** The column's people; `null` while they are read or can't be. */
  readonly summary: ReturnType<typeof columnPeople>;
  /** What stands for them while they are read or can't be (`AccessUnread`). */
  readonly unread: ReactNode;
  /** The link to the column on the app's page. */
  readonly change: ReactNode;
}) {
  return (
    <section
      aria-label="Who has access"
      className="grid gap-1.5 pb-3"
      data-zerops-surface="place-access"
    >
      {summary === null ? (
        unread
      ) : summary.people.length === 0 ? (
        <EmptyState size="line">Nobody has access yet.</EmptyState>
      ) : (
        <ul aria-label="Who has access" className="flex flex-wrap gap-x-4 gap-y-2">
          {summary.people.map((person) => (
            <Tooltip key={person.key}>
              <TooltipTrigger
                render={<li className="inline-flex items-center gap-1.5 text-body leading-4.5" />}
              >
                <PersonAvatar
                  className={person.pending ? "opacity-55" : undefined}
                  name={person.name}
                  picture={person.avatarUrl}
                  size={20}
                />
                <span className={person.pending ? "opacity-55" : undefined} data-part="name">
                  {person.short}
                </span>
                <span
                  className={
                    person.byDefault
                      ? "text-caption leading-4.5 font-normal text-muted-foreground"
                      : "text-caption leading-4.5 font-medium text-foreground"
                  }
                  data-part="level"
                >
                  {CELL_WORDS[person.level]}
                  {person.byDefault ? (
                    <span className="sr-only">, organization default</span>
                  ) : null}
                </span>
              </TooltipTrigger>
              <TooltipPopup variant="rich" side="top">
                {summaryTip(person, summary.label)}
              </TooltipPopup>
            </Tooltip>
          ))}
        </ul>
      )}
      {change}
    </section>
  );
}
