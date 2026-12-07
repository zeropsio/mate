/**
 * The project's places: where the project runs and what each place holds, one row per stop from
 * Live back to work (`projectPlaces`). Each row is a link to its site in the panel beside the chat;
 * its up mark says whether the place answers, its stop's word which stop it is, its chip and title
 * what it holds. Hover adds Copy and the row's menu before its end, over the row, so nothing in it
 * moves; the menu floats over the rows. A row's chevron opens what it holds in place. Trouble
 * opens a block under its row: what went wrong and the presses that mend it.
 *
 * It draws what `projectPlaces` answers; every door is the caller's.
 */
import {
  PLACE_STATE_WORDS,
  PLACE_TROUBLE_WORDS,
  PLACE_WORDS,
  PROJECT_PLACES_WORDS as WORDS,
  WORK_PRESS_WORDS,
} from "@t3tools/client-runtime/zerops/phaseWords";
import {
  projectPlaces,
  type PlaceAddress,
  type PlaceChange,
  type PlaceRow,
  type PlaceStart,
  type ProjectPlaces,
  type ProjectPlacesInput,
} from "@t3tools/client-runtime/zerops/work/projectPlaces";
import {
  CheckIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  ChevronUpIcon,
  CopyIcon,
  GithubIcon,
  MoreHorizontalIcon,
  PanelRightIcon,
  SettingsIcon,
} from "lucide-react";
import {
  useEffect,
  useMemo,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type ReactElement,
  type ReactNode,
} from "react";

import { useMediaQuery } from "~/hooks/useMediaQuery";
import { cn } from "~/lib/utils";
import type { BoardFace } from "~/zerops/useBoardTasks";

import { Button } from "../ui/button";
import { Alert } from "../ui/alert";
import { Badge } from "../ui/badge";
import { Chip } from "../ui/chip";
import { Collapsible, CollapsiblePanel } from "../ui/collapsible";
import { Dot } from "../ui/dot";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../ui/menu";
import { Meter } from "../ui/meter";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { Sheet, SheetPopup, SheetTrigger } from "../ui/sheet";
import { Spinner } from "../ui/spinner";
import { Row } from "../ui/row";
import { Text } from "../ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { MateFace } from "./primitives";

/** Every way out of the places, the caller's: an absent door draws no press. */
export interface ProjectPlacesDoors {
  /** The project's page. */
  readonly onOpenPage?: (() => void) | undefined;
  /** The project's domains (its addresses sheet); `add-domain` from Live's quiet offer. */
  readonly onDomains?: ((intent?: "add-domain") => void) | undefined;
  readonly onVersions?: (() => void) | undefined;
  readonly onSettings?: (() => void) | undefined;
  /** Opens an address in the panel beside the chat. */
  readonly onOpen: (row: PlaceRow, address: PlaceAddress) => void;
  /** A place's own page (Production's, a stage's). */
  readonly onPlacePage?: ((row: PlaceRow) => void) | undefined;
  /** A place's addresses sheet, for who may manage addresses. */
  readonly onManageAddresses?: ((row: PlaceRow) => void) | undefined;
  /** Starts a stopped place's project; absent, its Start is drawn and holds. */
  readonly onStartProject?:
    | ((start: Extract<PlaceStart, { readonly kind: "project" }>) => void)
    | undefined;
  /** Starts a stopped Draft's service; absent, its Start is drawn and holds. */
  readonly onStartService?:
    | ((start: Extract<PlaceStart, { readonly kind: "service" }>) => void)
    | undefined;
  /** Sends the Mate what failed. */
  readonly onAskToFix?: ((row: PlaceRow) => void) | undefined;
  readonly onRollBack?: ((row: PlaceRow) => void) | undefined;
  readonly onReleaseAgain?: (() => void) | undefined;
  /** The Platform's page of a place's project. */
  readonly platformUrl?: ((projectId: string) => string) | undefined;
}

export interface ProjectPlacesPanelProps {
  readonly projectName: string;
  /** The places' facts from their owners (`projectPlaces`); `undefined` while they are read. */
  readonly facts: ProjectPlacesInput | undefined;
  readonly faces: ReadonlyMap<string, BoardFace>;
  /** What the reader's role offers: addresses to manage, releases, a stopped place to start. */
  readonly may: {
    readonly manageAddresses: boolean;
    readonly release: boolean;
    readonly start: boolean;
  };
  /** The Mate a fix is asked of, by name. */
  readonly fixer: string | undefined;
  readonly doors: ProjectPlacesDoors;
  /** A finger: taller rows, each answering row's menu always in sight, no Copy. */
  readonly touch?: boolean | undefined;
  /** Rows opened as it draws, by key (`others` for the other Mates). */
  readonly initialOpen?: ReadonlyArray<string> | undefined;
  /**
   * `popover`: its head (the project's name, its menu) over rows that scroll in what the popup
   * leaves; `section`: the rows alone, in a card of the project's page that holds them whole.
   */
  readonly form?: "popover" | "section" | undefined;
}

const COPIED_MS = 1_200;

export function ProjectPlacesPanel({
  projectName,
  facts,
  faces,
  may,
  fixer,
  doors,
  touch = false,
  initialOpen,
  form = "popover",
}: ProjectPlacesPanelProps) {
  const places = useMemo(() => (facts === undefined ? undefined : projectPlaces(facts)), [facts]);
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set(initialOpen));
  const toggle = (key: string) => {
    setOpen((was) => {
      const next = new Set(was);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  };
  const context: RowContext = { faces, may, fixer, doors, touch, open, toggle };
  const rows =
    places === undefined ? (
      <Reading inset={form === "popover"} />
    ) : (
      <div
        className={cn(
          "grid grid-cols-[20px_auto_minmax(0,1fr)_24px_32px] gap-y-0.5 [--row-pad-x:--spacing(2)] [--row-pad-y:0px]",
          form === "popover" && "px-1.5 pb-1.5",
        )}
        role="list"
      >
        {places.rows.map((row) => (
          <PlaceEntry context={context} key={row.key} row={row} />
        ))}
        {places.others.rows.length === 0 ? null : (
          <Others context={context} others={places.others} />
        )}
      </div>
    );
  if (form === "section")
    return (
      <div className="text-line" data-touch={touch ? "" : undefined}>
        {rows}
      </div>
    );
  return (
    <div
      className="flex max-h-[min(560px,70vh,var(--available-height))] min-h-0 flex-col text-line"
      data-touch={touch ? "" : undefined}
    >
      <div className="flex flex-none items-center justify-between gap-2 pt-2.5 pr-2 pb-1 pl-2.5">
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                className="min-w-0"
                data-zerops-surface="project-places-page"
                disabled={doors.onOpenPage === undefined}
                onClick={doors.onOpenPage}
                size="sm"
                variant="ghost"
              />
            }
          >
            <h3 className="min-w-0 truncate text-emphasis font-semibold">{projectName}</h3>
            <ChevronRightIcon aria-hidden="true" className="size-3.5 text-muted-foreground" />
          </TooltipTrigger>
          <TooltipPopup>{WORDS.openPage(projectName)}</TooltipPopup>
        </Tooltip>
        <HeadMenu doors={doors} />
      </div>
      <div className="min-h-0 flex-auto overflow-y-auto overscroll-contain">{rows}</div>
    </div>
  );
}

interface RowContext {
  readonly faces: ReadonlyMap<string, BoardFace>;
  readonly may: ProjectPlacesPanelProps["may"];
  readonly fixer: string | undefined;
  readonly doors: ProjectPlacesDoors;
  readonly touch: boolean;
  readonly open: ReadonlySet<string>;
  readonly toggle: (key: string) => void;
}

/** The project's own menu, beside its name. */
function HeadMenu({ doors }: { readonly doors: ProjectPlacesDoors }) {
  return (
    <Menu>
      <MenuTrigger
        render={
          <Button
            aria-label={WORDS.more}
            data-zerops-surface="project-places-more"
            size="icon-xs"
            variant="ghost-muted"
          />
        }
      >
        <MoreHorizontalIcon aria-hidden="true" />
      </MenuTrigger>
      <MenuPopup align="end" width="sm">
        <MenuItem disabled={doors.onDomains === undefined} onClick={() => doors.onDomains?.()}>
          {WORDS.domains}
        </MenuItem>
        <MenuItem disabled={doors.onVersions === undefined} onClick={doors.onVersions}>
          {WORDS.versions}
        </MenuItem>
        <MenuItem disabled={doors.onSettings === undefined} onClick={doors.onSettings}>
          {WORDS.settings}
        </MenuItem>
      </MenuPopup>
    </Menu>
  );
}

/** The rows' bones while the places are read: no words. */
/** The rows' room while the places are read; `inset` in the popover, under its head. */
function Reading({ inset }: { readonly inset: boolean }) {
  return (
    <div aria-busy="true" aria-label={WORDS.reading} className={inset ? "px-1.5 pb-1.5" : ""}>
      {[0, 1, 2, 3].map((index) => (
        <div className="flex min-h-9 items-center gap-2.5 px-2" key={index}>
          <Dot hollow />
          <span className="h-2 w-11 rounded-full bg-foreground/9" />
          <span className="h-2 w-12 rounded-full bg-foreground/9" />
          <span className="h-2 w-32 rounded-full bg-foreground/9" />
        </div>
      ))}
    </div>
  );
}

/** A row and what opens under it: its trouble block, its addresses, what it holds. */
function PlaceEntry({ row, context }: { readonly row: PlaceRow; readonly context: RowContext }) {
  const opened = context.open.has(row.key);
  const block = troubleBlock(row, context);
  return (
    <>
      <PlaceLine context={context} row={row} />
      {block}
      {row.state === "down" && row.addresses.length > 0 ? (
        <Inside>
          <AddressRows addresses={row.addresses} context={context} row={row} />
        </Inside>
      ) : null}
      {row.state === "down" ? null : (
        <Fold open={opened}>
          <Inside>
            {row.more > 0 ? (
              <AddressRows addresses={row.addresses} context={context} row={row} />
            ) : null}
            {row.holds.length === 0 ? null : <Changes changes={row.holds} faces={context.faces} />}
          </Inside>
        </Fold>
      )}
    </>
  );
}

/**
 * What a row's chevron opens and closes: clipped in from its top and back (the kit's collapsible,
 * as every fold), the popup's height following; drawn only while open. Shut, it is no row of the
 * list, and the rows' 2 px gap above it opens and closes inside it.
 */
function Fold({ open, children }: { readonly open: boolean; readonly children: ReactNode }) {
  return (
    <div className="col-span-full -mt-0.5 min-w-0 [&:not(:has([data-slot=collapsible-panel]))]:hidden">
      <Collapsible open={open}>
        <CollapsiblePanel>
          <div className="pt-0.5">{children}</div>
        </CollapsiblePanel>
      </Collapsible>
    </div>
  );
}

/** What a row holds beyond its line, in place under it: one indent, a rule in the marks' column. */
function Inside({ children }: { readonly children: ReactNode }) {
  return (
    <div className="relative col-span-full grid grid-cols-[minmax(0,1fr)] pb-0.5 pl-5 before:absolute before:top-0.5 before:bottom-1.5 before:left-3.25 before:w-px before:bg-border">
      {children}
    </div>
  );
}

/** The changes a place carries or that wait for its release: who made it, then its title. */
function Changes({
  changes,
  faces,
}: {
  readonly changes: ReadonlyArray<PlaceChange>;
  readonly faces: ReadonlyMap<string, BoardFace>;
}) {
  return changes.map((change) => {
    const face = change.by.kind === "mate" ? faces.get(change.by.projectId) : undefined;
    return (
      <div
        className="flex min-h-7 min-w-0 items-center gap-2.5 px-2"
        key={change.key}
        aria-label={WORDS.change(change.title, change.by.name)}
      >
        {change.by.kind === "git" ? (
          <GithubIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
        ) : (
          <MateFace shape={face?.shape} size={16} state="idle" tint={face?.tint ?? "slate"} />
        )}
        <span className="min-w-0 truncate">{change.title}</span>
      </div>
    );
  });
}

/** Whether the place answers, and nothing else. */
function UpMark({ row }: { readonly row: Pick<PlaceRow, "up"> }) {
  const said = WORDS.up[row.up];
  return (
    <span aria-label={said} className="flex h-4 w-3 items-center justify-center" role="img">
      {row.up === "coming" ? (
        <Spinner aria-hidden="true" size="sm" tone="busy" />
      ) : row.up === "answers" ? (
        <Dot tone="success" />
      ) : row.up === "down" ? (
        <Dot tone="danger" />
      ) : (
        <Dot hollow />
      )}
    </span>
  );
}

function chipOf(row: PlaceRow) {
  const { chip } = row;
  if (chip === undefined) return null;
  if (chip.form === "next")
    return (
      <Chip count={chip.count} form="next">
        {chip.text}
      </Chip>
    );
  if (chip.form === "change") return <Chip form="change">{chip.text}</Chip>;
  return <Chip muted={chip.muted}>{chip.text}</Chip>;
}

/** A row's name of its place, for its menu and its labels. */
function placeName(row: PlaceRow): string {
  if (row.at === "live") return PLACE_WORDS.production;
  if (row.at === "merged") return PLACE_WORDS.stage;
  if (row.at === "stage") return row.word;
  return row.chip?.text === undefined ? PLACE_WORDS.draft : WORDS.draft(row.chip.text);
}

/** One place: its mark, its stop's word, what it holds; its end a word in trouble, a chevron, open. */
function PlaceLine({
  row,
  context,
  face,
}: {
  readonly row: PlaceRow;
  readonly context: RowContext;
  readonly face?: ReactNode;
}) {
  const { doors, may, touch, open, toggle } = context;
  const opens = row.opens;
  const strong = row.at === "live";
  const stopped = row.state === "stopped";
  // A place that is down lists its addresses under its block: no count of them.
  const more = row.state === "down" ? 0 : row.more;
  const holds = !stopped && (row.holds.length > 0 || (more > 0 && row.domain !== undefined));
  const countAtEnd = !stopped && more > 0 && row.domain === undefined && !holds;
  const [menu, setMenu] = useState(false);
  const press = (event: MouseEvent | KeyboardEvent) => {
    // A press inside the row (copy, its menu, the chevron) is its own.
    if (opens === undefined || (event.target as HTMLElement).closest("button,a") !== null) return;
    doors.onOpen(row, opens);
  };
  const state = stateWord(row);
  const ends = state !== undefined || row.meter !== undefined;
  // A row that holds nothing more gives its end's empty cells to its line.
  const bodySpan =
    stopped || holds || countAtEnd ? "" : opens === undefined ? "col-span-3" : "col-span-2";
  return (
    <Row
      aria-label={opens === undefined ? undefined : WORDS.open(placeName(row))}
      className={cn("relative items-center", touch ? "min-h-11" : "min-h-9")}
      columns
      data-highlighted={menu ? "" : undefined}
      data-place={row.at}
      data-state={row.state}
      data-zerops-surface="project-places-row"
      ground={row.state === "down" ? "failed" : "none"}
      onClick={press}
      onKeyDown={(event) => {
        if (event.key === "Enter" && event.target === event.currentTarget) press(event);
      }}
      pressable={opens !== undefined && row.state !== "down"}
      role={opens === undefined ? "listitem" : "link"}
      tabIndex={opens === undefined ? undefined : 0}
    >
      {face === undefined ? (
        <UpMark row={row} />
      ) : (
        <span className="flex items-center gap-2">
          {face}
          <UpMark row={row} />
        </span>
      )}
      <span
        className={cn(
          "px-2 whitespace-nowrap",
          strong ? "font-semibold text-foreground" : "text-muted-foreground",
          row.state === "nothing" && "opacity-50",
        )}
      >
        {row.word}
      </span>
      <span
        className={cn(
          "flex min-w-0 items-center gap-1.5",
          bodySpan,
          touch && opens !== undefined && "pe-6.5",
          // An end word keeps its own room clear; a line without one fades under the presses.
          opens !== undefined && !touch && !ends && FADE_UNDER_PRESSES,
        )}
      >
        {chipOf(row)}
        {row.title === undefined ? null : (
          <span className="min-w-0 truncate font-medium">{row.title}</span>
        )}
        {row.domain === undefined ? null : <span className="min-w-0 truncate">{row.domain}</span>}
        {more > 0 && row.domain !== undefined ? (
          <MoreCount down={row.moreDown} more={more} onPress={() => toggle(row.key)} />
        ) : null}
        {strong && row.state === "calm" && row.domain !== undefined && may.manageAddresses ? (
          <DomainsPress onPress={() => doors.onDomains?.()} />
        ) : null}
        {strong &&
        row.state === "calm" &&
        row.domain === undefined &&
        may.manageAddresses &&
        doors.onDomains !== undefined ? (
          // A press inside the row's line, in the link's ink, so it never reads as the row's status.
          <Button onClick={() => doors.onDomains?.("add-domain")} size="xs" variant="link">
            {WORDS.putOnDomain}
          </Button>
        ) : null}
        {stopped ? <Text variant="remark">{PLACE_STATE_WORDS.stopped}</Text> : null}
        {holds && more > 0 && row.domain === undefined ? (
          <span className="ms-auto">
            <MoreCount down={row.moreDown} more={more} onPress={() => toggle(row.key)} />
          </span>
        ) : null}
        {!ends ? null : (
          <span
            className={cn(
              "ms-auto inline-flex flex-none items-center gap-2.5 ps-1.5 whitespace-nowrap",
              // Its word keeps clear of the presses hover adds over the body's end.
              opens !== undefined && !touch ? "pe-16" : "pe-0.5",
            )}
          >
            {state}
            {row.meter === undefined ? null : (
              <span className="inline-flex items-center gap-2">
                <Meter className="w-10" tone="primary" value={row.meter.done / row.meter.of} />
                <Text variant="meta">{`${row.meter.done}/${row.meter.of}`}</Text>
              </span>
            )}
          </span>
        )}
      </span>
      {stopped ? (
        <span className="col-span-2 flex justify-end">
          {may.start ? <StartPress doors={doors} start={row.start} /> : null}
        </span>
      ) : (
        <>
          {holds ? (
            <span className="flex size-6 items-center justify-center">
              <Button
                aria-expanded={open.has(row.key)}
                aria-label={row.at === "live" ? WORDS.carried : WORDS.waits}
                onClick={() => toggle(row.key)}
                size="icon-xs"
                variant="ghost-muted"
              >
                {open.has(row.key) ? (
                  <ChevronUpIcon aria-hidden="true" />
                ) : (
                  <ChevronDownIcon aria-hidden="true" />
                )}
              </Button>
            </span>
          ) : countAtEnd ? (
            <span className="flex size-6 items-center justify-center">
              <MoreCount down={row.moreDown} more={more} onPress={() => toggle(row.key)} />
            </span>
          ) : null}
          {opens === undefined && !holds && !countAtEnd ? null : (
            <span aria-hidden="true" className="flex h-6 items-center justify-end pe-1">
              {opens === undefined ? null : (
                <PanelRightIcon className="size-3.5 text-muted-foreground" />
              )}
            </span>
          )}
          {opens === undefined ? null : (
            <RowPresses
              context={context}
              menu={menu}
              onMenu={setMenu}
              row={row}
              wide={!holds && !countAtEnd}
            />
          )}
        </>
      )}
    </Row>
  );
}

/** Hover or focus fades a row's line out under the presses it adds, so its words never collide. */
const FADE_UNDER_PRESSES =
  "group-hover/row:[mask-image:linear-gradient(to_right,currentColor_calc(100%-68px),transparent_calc(100%-52px))] group-focus-within/row:[mask-image:linear-gradient(to_right,currentColor_calc(100%-68px),transparent_calc(100%-52px))]";

/** A trouble word at the body's end, in the failure ink; Releasing in the muted ink. */
function stateWord(row: PlaceRow): ReactNode {
  switch (row.state) {
    case "down":
    case "release-failed":
    case "build-failed":
      return (
        <span className="font-medium text-status-failed-text">{PLACE_STATE_WORDS[row.state]}</span>
      );
    case "releasing":
    case "building":
      return <Text variant="remark">{PLACE_STATE_WORDS[row.state]}</Text>;
    default:
      return undefined;
  }
}

/** Several addresses: a quiet count of the rest, a red dot before it when one does not answer. */
function MoreCount({
  more,
  down,
  onPress,
}: {
  readonly more: number;
  readonly down: boolean;
  readonly onPress: () => void;
}) {
  return (
    <Button
      aria-label={WORDS.moreAddresses(more, down)}
      onClick={onPress}
      size="2xs"
      variant="ghost-muted"
    >
      {down ? <Dot size="sm" tone="danger" /> : null}
      {`+${more}`}
    </Button>
  );
}

/** Domains and addresses: always on a calm Live for who may manage addresses. */
function DomainsPress({ onPress }: { readonly onPress: () => void }) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            aria-label={WORDS.domainsAndAddresses}
            onClick={onPress}
            size="icon-xs"
            variant="ghost-muted"
          />
        }
      >
        <SettingsIcon aria-hidden="true" />
      </TooltipTrigger>
      <TooltipPopup>{WORDS.domainsAndAddresses}</TooltipPopup>
    </Tooltip>
  );
}

/** Start, at a stopped place's end: it holds where nothing can start it from here. */
function StartPress({
  start,
  doors,
}: {
  readonly start: PlaceStart | undefined;
  readonly doors: ProjectPlacesDoors;
}) {
  const press =
    start?.kind === "project"
      ? doors.onStartProject === undefined
        ? undefined
        : () => doors.onStartProject?.(start)
      : start?.kind === "service" && doors.onStartService !== undefined
        ? () => doors.onStartService?.(start)
        : undefined;
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            aria-disabled={press === undefined ? true : undefined}
            data-zerops-surface="project-places-start"
            onClick={press}
            size="xs"
            variant="secondary"
          />
        }
      >
        {WORDS.start}
      </TooltipTrigger>
      <TooltipPopup>{WORDS.startHint}</TooltipPopup>
    </Tooltip>
  );
}

/** What hover or focus adds before a row's end: Copy and the place's menu; a finger sees the menu. */
function RowPresses({
  row,
  context,
  menu,
  onMenu,
  wide,
}: {
  readonly row: PlaceRow;
  readonly context: RowContext;
  readonly menu: boolean;
  readonly onMenu: (open: boolean) => void;
  readonly wide: boolean;
}) {
  const { doors, may, touch } = context;
  const opens = row.opens;
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copied]);
  if (opens === undefined) return null;
  return (
    <span
      className={cn(
        "absolute top-1/2 hidden -translate-y-1/2 items-center group-focus-within/row:inline-flex group-hover/row:inline-flex",
        wide ? "right-10" : "right-16",
        (menu || touch || copied) && "inline-flex",
      )}
    >
      {touch ? null : (
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                aria-label={WORDS.copy}
                onClick={() => {
                  void navigator.clipboard?.writeText(opens.url).then(() => setCopied(true));
                }}
                size="icon-xs"
                variant="ghost-muted"
              />
            }
          >
            {copied ? <CheckIcon aria-hidden="true" /> : <CopyIcon aria-hidden="true" />}
          </TooltipTrigger>
          <TooltipPopup>{copied ? WORDS.copied : WORDS.copy}</TooltipPopup>
        </Tooltip>
      )}
      <Menu onOpenChange={onMenu} open={menu}>
        <MenuTrigger
          render={<Button aria-label={WORDS.more} size="icon-xs" variant="ghost-muted" />}
        >
          <MoreHorizontalIcon aria-hidden="true" />
        </MenuTrigger>
        <MenuPopup align="start" width="sm">
          <MenuItem render={<a href={opens.url} rel="noreferrer" target="_blank" />}>
            {WORDS.openInTab}
          </MenuItem>
          <MenuItem
            onClick={() => {
              window.open(opens.url, "_blank", "popup,noopener,noreferrer");
            }}
          >
            {WORDS.openInWindow}
          </MenuItem>
          {doors.onPlacePage === undefined || row.mate !== undefined ? null : (
            <MenuItem onClick={() => doors.onPlacePage?.(row)}>
              {WORDS.placePage(placeName(row))}
            </MenuItem>
          )}
          {doors.onManageAddresses === undefined || !may.manageAddresses ? null : (
            <MenuItem onClick={() => doors.onManageAddresses?.(row)}>
              {WORDS.manageAddresses}
            </MenuItem>
          )}
          {doors.platformUrl === undefined || row.projectId === undefined ? null : (
            <MenuItem
              render={
                <a href={doors.platformUrl(row.projectId)} rel="noreferrer" target="_blank" />
              }
            >
              {WORDS.openInPlatform}
            </MenuItem>
          )}
        </MenuPopup>
      </Menu>
    </span>
  );
}

/** A place's addresses, one link row each, each with its own mark. */
function AddressRows({
  row,
  addresses,
  context,
}: {
  readonly row: PlaceRow;
  readonly addresses: ReadonlyArray<PlaceAddress>;
  readonly context: RowContext;
}) {
  return (
    <div className="grid grid-cols-[20px_auto_minmax(0,1fr)_32px] items-center [--row-pad-x:--spacing(2)] [--row-pad-y:0px]">
      {addresses.map((address, index) => {
        const answers = address.up === "answers";
        const first = index === 0 || addresses[index - 1]?.service !== address.service;
        return (
          <Row
            aria-label={answers ? WORDS.open(address.host) : WORDS.addressDown(address.host)}
            className="min-h-7 items-center"
            columns
            key={address.key}
            onClick={answers ? () => context.doors.onOpen(row, address) : undefined}
            onKeyDown={(event) => {
              if (answers && event.key === "Enter") context.doors.onOpen(row, address);
            }}
            pressable={answers}
            role={answers ? "link" : "listitem"}
            tabIndex={answers ? 0 : undefined}
          >
            <UpMark row={address} />
            <span className="ps-2 pe-3 font-medium whitespace-nowrap">
              {first ? address.service : ""}
            </span>
            <span className="min-w-0 truncate text-muted-foreground">
              {address.ownDomain ? address.host : ""}
            </span>
            <span aria-hidden="true" className="flex h-6 items-center justify-end pe-1">
              {answers ? <PanelRightIcon className="size-3.5 text-muted-foreground" /> : null}
            </span>
          </Row>
        );
      })}
    </div>
  );
}

/** Trouble opens in place under its row: what went wrong, then the presses that mend it. */
function troubleBlock(row: PlaceRow, context: RowContext): ReactNode {
  const { doors, may, fixer } = context;
  const askFix =
    fixer === undefined || doors.onAskToFix === undefined ? null : (
      <Button
        onClick={() => doors.onAskToFix?.(row)}
        size="sm"
        variant={row.state === "release-failed" ? "ghost" : "primary"}
      >
        {WORK_PRESS_WORDS.fix(fixer)}
      </Button>
    );
  if (row.state === "down") {
    return (
      <TroubleBlock cause={PLACE_TROUBLE_WORDS.down(row.failed)}>
        {askFix}
        {row.rollBackTo === undefined || !may.release || doors.onRollBack === undefined ? null : (
          <Button onClick={() => doors.onRollBack?.(row)} size="sm" variant="secondary">
            {WORDS.backTo(row.rollBackTo)}
          </Button>
        )}
      </TroubleBlock>
    );
  }
  if (row.state === "release-failed" && row.chip !== undefined) {
    return (
      <TroubleBlock
        cause={PLACE_TROUBLE_WORDS.releaseFailed(row.release ?? row.chip.text, row.chip.text)}
        quiet={askFix}
      >
        {doors.onReleaseAgain === undefined || !may.release ? null : (
          <Button onClick={doors.onReleaseAgain} size="sm" variant="primary">
            {WORDS.releaseAgain}
          </Button>
        )}
      </TroubleBlock>
    );
  }
  if (row.state === "build-failed") {
    return <TroubleBlock cause={PLACE_TROUBLE_WORDS.buildFailed}>{askFix}</TroubleBlock>;
  }
  return null;
}

function TroubleBlock({
  cause,
  quiet,
  children,
}: {
  readonly cause: string;
  readonly quiet?: ReactNode;
  readonly children: ReactNode;
}) {
  return (
    <Alert className="col-span-full mt-0.5 mb-1.5" surface="block" variant="error">
      <div className="grid min-w-0 gap-2.5">
        <p className="m-0">{cause}</p>
        <div className="flex min-w-0 flex-wrap items-center gap-2 pt-0.5">
          {children}
          {quiet === null || quiet === undefined ? null : (
            <span className="ms-auto flex shrink-0 items-center">{quiet}</span>
          )}
        </div>
      </div>
    </Alert>
  );
}

/** The other Mates' work: one row of their faces and a count; opened, the same rows by Mate. */
function Others({
  others,
  context,
}: {
  readonly others: ProjectPlaces["others"];
  readonly context: RowContext;
}) {
  const opened = context.open.has("others");
  return (
    <>
      <Row
        aria-expanded={opened}
        aria-label={WORDS.others(
          others.mates.map(({ name }) => name),
          others.rows.length,
        )}
        className={cn("items-center", context.touch ? "min-h-11" : "min-h-9")}
        columns
        data-zerops-surface="project-places-others"
        onClick={() => context.toggle("others")}
        pressable
        render={<button type="button" />}
      >
        <span className="col-span-3 flex items-center gap-2">
          <span className="inline-flex items-center">
            {others.mates.map((mate, index) => {
              const face = context.faces.get(mate.projectId);
              return (
                <span
                  className={cn("inline-flex rounded-full bg-popover", index > 0 && "-ms-1")}
                  key={mate.projectId}
                >
                  <MateFace
                    shape={face?.shape}
                    size={16}
                    state="idle"
                    tint={face?.tint ?? "slate"}
                  />
                </span>
              );
            })}
          </span>
          <Badge count>{others.rows.length}</Badge>
        </span>
        <span className="flex size-6 items-center justify-center text-muted-foreground">
          {opened ? (
            <ChevronUpIcon aria-hidden="true" className="size-3.5" />
          ) : (
            <ChevronDownIcon aria-hidden="true" className="size-3.5" />
          )}
        </span>
        <span />
      </Row>
      <Fold open={opened}>
        <div className="grid grid-cols-[40px_auto_minmax(0,1fr)_24px_32px] gap-y-0.5">
          {others.rows.map((row) => {
            const face = row.mate === undefined ? undefined : context.faces.get(row.mate.projectId);
            return (
              <PlaceLine
                context={context}
                face={
                  <MateFace
                    shape={face?.shape}
                    size={16}
                    state="idle"
                    tint={face?.tint ?? "slate"}
                  />
                }
                key={row.key}
                row={row}
              />
            );
          })}
        </div>
      </Fold>
    </>
  );
}

/** A press or a finger opens the places calm, nothing lit as if picked; the keyboard lands on its first press. */
const pressOpensCalm = (openType: string) => openType === "keyboard";

/**
 * The places in a popover under the press that opens them (the app bar's project, the menu's
 * globe), 448 px wide and clamped 8 px inside the window; on a phone, in a sheet from the bottom.
 * `renderContent` draws only while it is open, so nothing is read for a closed one.
 */
export function ProjectPlacesPopup({
  trigger,
  children,
  label,
  renderContent,
  open,
  onOpenChange,
  defaultOpen,
  surface,
  align = "start",
}: {
  readonly trigger: ReactElement;
  readonly children?: ReactNode;
  /** Its accessible name: the project's places. */
  readonly label: string;
  /** What it holds, told whether a finger holds it (`ProjectPlacesPanel`'s `touch`). */
  readonly renderContent: (touch: boolean) => ReactNode;
  /** Held by the caller, or left to the popup (`defaultOpen`). */
  readonly open?: boolean | undefined;
  readonly onOpenChange?: ((open: boolean) => void) | undefined;
  readonly defaultOpen?: boolean | undefined;
  /** Where it was opened from, for its surface name. */
  readonly surface: string;
  readonly align?: "start" | "center" | "end";
}) {
  const phone = useMediaQuery("max-sm");
  if (phone) {
    return (
      <Sheet defaultOpen={defaultOpen} onOpenChange={onOpenChange} open={open}>
        <SheetTrigger render={trigger}>{children}</SheetTrigger>
        <SheetPopup
          aria-label={label}
          data-zerops-surface={surface}
          grab
          initialFocus={pressOpensCalm}
          showCloseButton={false}
          side="bottom"
        >
          {renderContent(true)}
        </SheetPopup>
      </Sheet>
    );
  }
  return (
    <Popover defaultOpen={defaultOpen} onOpenChange={onOpenChange} open={open}>
      <PopoverTrigger render={trigger}>{children}</PopoverTrigger>
      <PopoverPopup
        align={align}
        aria-label={label}
        collisionPadding={8}
        data-zerops-surface={surface}
        initialFocus={pressOpensCalm}
        padding="none"
        side="bottom"
        sideOffset={6}
        width="xl"
      >
        {renderContent(false)}
      </PopoverPopup>
    </Popover>
  );
}
