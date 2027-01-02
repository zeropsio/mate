/**
 * The one button that opens an app, the same wherever a running copy of it is named: a place's row
 * and page, a Mate's row and page, a change's card and sheet, a turn's report, a release, the
 * overview. **Open** opens the list of the apps that run there (`AppsList`), for one app as for
 * twelve, and picks none for the person. One word, one face and one width whatever it lists: how
 * each app stands is on its line, and what is wrong is said by the row or card the button is on.
 */
import {
  CHANGE_SITES_WORDS,
  type ChangePart,
  type ChangePlace,
} from "@t3tools/client-runtime/zerops/changeSites";
import { PLACE_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import {
  ArrowUpRightIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  GlobeIcon,
  PlayIcon,
  SignpostIcon,
} from "lucide-react";
import { useContext, useRef, useState, type ReactNode } from "react";

import { PlacePageLink } from "~/components/settingsNext/SettingsSubPage";
import { Button } from "~/components/ui/button";
import { CopyButton } from "~/components/ui/copy-button";
import { Input } from "~/components/ui/input";
import { Popover, PopoverPopup, PopoverTrigger } from "~/components/ui/popover";
import { formatElapsed } from "~/components/ui/progress.logic";
import { RealName } from "~/components/ui/real-name";
import { ScrollArea } from "~/components/ui/scroll-area";
import { Spinner } from "~/components/ui/spinner";
import { Text } from "~/components/ui/text";
import { cn } from "~/lib/utils";
import { useSecondsNowMs } from "~/zerops/useNowMs";

import { LeaveDialogContext } from "../gitBrowser/GitBrowserLink";
import { useCopyStart } from "../mateBrowser/usePreviewWake";
import { AddressNewTab, AddressPress } from "./AddressLink";
import {
  addressesOf,
  appGroups,
  findApps,
  listedApps,
  SEARCHED_FROM,
  startable,
  type AppPart,
  type StartablePart,
} from "./openApp.logic";
import { PartMark } from "./PartMark";

export const OPEN_APP_WORDS = {
  open: "Open",
  find: "Find an app",
  none: "No app with that name",
} as const;

/**
 * Its sizes, each one width: in a row, among a card's own presses, and tight, on a phone's overview
 * card, whose line holds the place's name, its version and its Vault too.
 */
const SIZE = {
  tight: { seat: "w-22", press: "xs" },
  row: { seat: "w-24 pointer-coarse:w-26.5", press: "sm" },
  card: { seat: "w-25 pointer-coarse:w-28", press: "seat" },
} as const;
export type OpenAppSize = keyof typeof SIZE;

interface AppsListProps {
  /** Where they run: a Production part opens only in a new tab (`framedPlace`). */
  readonly place: ChangePlace;
  readonly parts: ReadonlyArray<AppPart>;
  /** Whose copy it is, over the list: "Juno's app", "Draft #12". Production and Stage name themselves. */
  readonly of?: string | undefined;
  /** What the Mate's own app is called, where a reply lists its parts after the reply's. */
  readonly mainOf?: string | undefined;
  /** How long their addresses last, where they do not stay. */
  readonly lasts?: string | undefined;
  /** The place whose domains page the list ends with, where the surface does not lead there itself. */
  readonly manage?: { readonly groupId: string; readonly environmentId: string } | undefined;
}

interface OpenAppProps extends AppsListProps {
  readonly size?: OpenAppSize;
  /** It stands in a column of them: with nothing to open its room stays. */
  readonly keeps?: boolean;
  /** Its list stands open as it draws, for a surface that shows it open. */
  readonly open?: boolean;
}

/** Its room with nothing in it: where nothing opens, or it is not read yet, the column stays. */
export function OpenAppSeat({ size = "row" }: { readonly size?: OpenAppSize }) {
  return <span aria-hidden="true" className={cn("shrink-0", SIZE[size].seat)} />;
}

/** Nothing, or its room (`keeps`), where no part is an app to open. */
export function OpenApp({
  size = "row",
  keeps = false,
  open: openAtFirst = false,
  ...list
}: OpenAppProps) {
  const [open, setOpen] = useState(openAtFirst);
  const outer = useContext(LeaveDialogContext);
  // It opens with focus on itself: Tab goes to its first line.
  const popup = useRef<HTMLDivElement>(null);
  const leave = () => {
    setOpen(false);
    outer?.();
  };
  if (listedApps(list.parts).length === 0) return keeps ? <OpenAppSeat size={size} /> : null;
  return (
    <span className={cn("flex shrink-0", SIZE[size].seat)} data-open-app="">
      <Popover onOpenChange={setOpen} open={open}>
        <PopoverTrigger
          render={
            <Button
              className="min-w-0 flex-1 justify-between"
              size={SIZE[size].press}
              variant="secondary"
            />
          }
        >
          <span className="flex items-center gap-2">
            <GlobeIcon aria-hidden="true" />
            {OPEN_APP_WORDS.open}
          </span>
          <ChevronDownIcon aria-hidden="true" />
        </PopoverTrigger>
        <PopoverPopup
          align="end"
          aria-label={list.of ?? OPEN_APP_WORDS.open}
          collisionPadding={8}
          initialFocus={popup}
          padding="compact"
          ref={popup}
          sideOffset={6}
        >
          <LeaveDialogContext value={leave}>
            {/* As wide as its longest line, to a cap: past it an address breaks to a second line. */}
            <div className="w-max max-w-[min(34rem,calc(100vw-2.5rem))] min-w-64">
              <AppsList {...list} />
            </div>
          </LeaveDialogContext>
        </PopoverPopup>
      </Popover>
    </span>
  );
}

/** Production and Stage say themselves; any other copy is somebody's, which its surface says. */
const placeName = (place: ChangePlace): string | undefined =>
  place === "production" || place === "stage" ? PLACE_WORDS[place] : undefined;

/**
 * The apps that run there: whose copy it is, then every app by name with every address it answers
 * at, one a line, then its place's domains. Behind Open, or where a pop is open already, in it.
 */
export function AppsList({
  parts,
  place,
  of = placeName(place),
  mainOf,
  lasts,
  manage,
}: AppsListProps) {
  const [typed, setTyped] = useState("");
  const apps = listedApps(parts);
  const found = findApps(apps, typed);
  // A reply that left nothing of its own to open lists its Mate's app alone, under that name.
  const mainAlone = apps.every(({ main }) => main === true);
  const title = mainAlone ? mainOf : of;
  // A rule between apps only where one has several addresses: one line each, they need none.
  const ruled = apps.some((part) => addressesOf(part).length > 1);
  return (
    <div className="grid min-w-0">
      {title === undefined ? null : (
        <div className="-mx-3 mb-1 flex min-h-8 items-center justify-between gap-6 border-b border-rule px-3 pt-0.5 pb-2 max-sm:px-4">
          <Text render={<h3 />} truncate variant="heading">
            {title}
          </Text>
          {lasts === undefined ? null : (
            <Text className="shrink-0" render={<span />} variant="meta">
              {lasts}
            </Text>
          )}
        </div>
      )}
      {apps.length < SEARCHED_FROM ? null : (
        <div className="py-1.5">
          <Input
            aria-label={OPEN_APP_WORDS.find}
            onChange={(event) => setTyped(event.currentTarget.value)}
            placeholder={OPEN_APP_WORDS.find}
            size="sm"
            value={typed}
          />
        </div>
      )}
      {/* A line's own ground reaches past its words. Its edge fades while more lies past it. */}
      <div className="-mx-1.5 flex min-w-0 flex-col max-sm:px-1">
        <ScrollArea className="max-h-86" radius="none" scrollFade viewportTabIndex={-1}>
          {found.length === 0 ? (
            <Text className="px-1.5 py-3" render={<p />} variant="description">
              {OPEN_APP_WORDS.none}
            </Text>
          ) : (
            <div className="grid grid-cols-[fit-content(13rem)_minmax(0,1fr)_auto] gap-x-4">
              {appGroups(found).map(({ head, parts: listed }, group) => {
                const word =
                  head === "changed"
                    ? CHANGE_SITES_WORDS.changedHere
                    : head === "beside"
                      ? CHANGE_SITES_WORDS.beside
                      : head === "main" && !mainAlone
                        ? mainOf
                        : undefined;
                return (
                  <div
                    className={cn("col-span-3 grid grid-cols-subgrid", group > 0 && "pt-3")}
                    key={head ?? "own"}
                  >
                    {word === undefined ? null : (
                      <Text className="col-span-3 px-1.5 pt-2" render={<p />} variant="label">
                        {word}
                      </Text>
                    )}
                    {listed.map((part, index) => (
                      <div
                        className={cn(
                          "col-span-3 grid grid-cols-subgrid",
                          ruled && index > 0 && "mt-1 border-t border-rule pt-1",
                        )}
                        key={part.key}
                      >
                        <AppLines part={part} place={place} />
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          )}
        </ScrollArea>
      </div>
      {manage === undefined ? null : <ManageDomains {...manage} />}
    </div>
  );
}

/**
 * A place's domains, ruled off across the list as its head is: no address, the way to them all. Its
 * sign stands on the names' edge, its arrow under the lines' own.
 */
function ManageDomains({ groupId, environmentId }: NonNullable<AppsListProps["manage"]>) {
  const leave = useContext(LeaveDialogContext);
  return (
    <div className="-mx-3 mt-1.5 flex border-t border-rule px-0.75 pt-1.5 max-sm:ps-0.25 max-sm:pe-2.75">
      <Button
        className="min-h-9 flex-1 justify-start"
        onClick={() => leave?.()}
        render={<PlacePageLink groupId={groupId} place={environmentId} sub="addresses" />}
        size="sm"
        variant="ghost"
      >
        <SignpostIcon aria-hidden="true" />
        {CHANGE_SITES_WORDS.manage}
        <ChevronRightIcon aria-hidden="true" className="-me-0.5 ms-auto" />
      </Button>
    </div>
  );
}

/** Several running copies in one list (`AppCopy`), their names and addresses in shared columns. */
export function AppCopies({
  children,
  manage,
}: {
  readonly children: ReactNode;
  readonly manage?: AppsListProps["manage"];
}) {
  return (
    <div className="grid min-w-0">
      <div className="-mx-1.5 flex min-w-0 flex-col max-sm:px-1">
        <ScrollArea
          className="max-h-[min(30rem,70vh)]"
          radius="none"
          scrollFade
          viewportTabIndex={-1}
        >
          <div className="grid grid-cols-[fit-content(13rem)_minmax(0,1fr)_auto] gap-x-4 gap-y-3">
            {children}
          </div>
        </ScrollArea>
      </div>
      {manage === undefined ? null : <ManageDomains {...manage} />}
    </div>
  );
}

/** One copy in the list: whose it is, with its own press at the end, then its apps' lines. */
export function AppCopy({
  name,
  end,
  parts,
  place,
  stands,
}: {
  readonly name: string;
  /** Beside its name: its vault. */
  readonly end?: ReactNode;
  readonly parts: ReadonlyArray<AppPart>;
  readonly place: ChangePlace;
  /** How it stands, where it has nothing to open. */
  readonly stands: ReactNode;
}) {
  const apps = listedApps(parts);
  return (
    <section className="col-span-3 grid grid-cols-subgrid">
      <div className="col-span-3 flex min-h-8 items-center justify-between gap-6 px-1.5">
        <Text render={<h3 />} truncate variant="label">
          {name}
        </Text>
        {/* Its word ends where the lines' arrows do. */}
        {end === undefined ? null : <span className="-me-1.5 flex shrink-0">{end}</span>}
      </div>
      {apps.length === 0 ? (
        <Text className="col-span-3 px-1.5 pb-2" render={<p />} variant="meta">
          {stands}
        </Text>
      ) : (
        apps.map((part) => <AppLines key={part.key} part={part} place={place} />)
      )}
    </section>
  );
}

/** What a line offers under the pointer or the keys alone; a finger has neither, so always there. */
const ON_LINE =
  "opacity-0 group-focus-within/app:opacity-100 group-hover/app:opacity-100 pointer-coarse:opacity-100";

/** A part's lines: one per address, its name on the first; with none, how it stands or its start. */
function AppLines({ part, place }: { readonly part: AppPart; readonly place: ChangePlace }) {
  if (startable(part)) return <StartLine part={part} />;
  const { address } = part;
  if (address === undefined)
    return (
      <Line name={part.name}>
        <Standing part={part} />
      </Line>
    );
  return addressesOf(part).map(({ url, host }, index) => {
    const to = { ...address, url, place };
    return (
      <Line
        end={
          <>
            <span className={ON_LINE}>
              <CopyButton label={host} size="icon-xs" value={url} />
            </span>
            {/* Every line ends with its new tab: a press of its own where the line opens beside. */}
            <AddressNewTab
              address={to}
              host={host}
              otherwise={
                <span className="pointer-events-none flex size-6 items-center justify-center pointer-coarse:size-8">
                  <ArrowUpRightIcon aria-hidden="true" className="size-4 text-muted-foreground" />
                </span>
              }
            />
          </>
        }
        key={url}
        name={index === 0 ? part.name : undefined}
        press={
          <AddressPress
            address={to}
            className="absolute inset-0 size-full"
            host={host}
            size="sm"
            variant="ghost"
          />
        }
        state={index > 0 || part.mark === "running" ? undefined : <Standing part={part} />}
      >
        <Text className="min-w-0 [overflow-wrap:anywhere]" render={<span />} variant="meta">
          <RealName>{host}</RealName>
        </Text>
      </Line>
    );
  });
}

/**
 * The line itself: the name's column, its address, how it stands and its end. On a phone the
 * address takes the line under the name, and how it stands goes beside the name.
 */
function Line({
  name,
  state,
  press,
  end,
  children,
}: {
  /** Its part's name; none on a line that lists another address of the part above. */
  readonly name: string | undefined;
  readonly state?: ReactNode;
  /** Under it all: the press the whole line is. */
  readonly press?: ReactNode;
  readonly end?: ReactNode;
  readonly children: ReactNode;
}) {
  return (
    <div className="group/app relative col-span-3 grid min-h-9 min-w-0 grid-cols-subgrid items-center px-1.5 py-1.5 pointer-coarse:min-h-11">
      {press}
      <span
        className={cn(
          "pointer-events-none relative flex min-w-0 items-center gap-3 max-sm:col-span-2",
          name === undefined && "max-sm:hidden",
        )}
      >
        <span className="min-w-0 font-medium text-body text-foreground [overflow-wrap:anywhere]">
          {name}
        </span>
        {state === undefined ? null : <span className="sm:hidden">{state}</span>}
      </span>
      <span className="pointer-events-none relative flex min-w-0 items-center gap-2 max-sm:col-span-2 max-sm:col-start-1">
        {children}
      </span>
      <span
        className={cn(
          "relative flex items-center justify-end pointer-coarse:gap-3 max-sm:col-start-3 max-sm:row-span-2 max-sm:row-start-1",
          // Its icons' ink ends where a start's box does.
          press !== undefined && "-me-1.5 pointer-coarse:me-0",
        )}
      >
        {state === undefined ? null : <span className="max-sm:hidden">{state}</span>}
        {end}
      </span>
    </div>
  );
}

/** How a part that does not simply run stands: its mark, its words, and its build's clock. */
function Standing({ part }: { readonly part: ChangePart }) {
  const now = useSecondsNowMs(part.build !== undefined);
  if (part.words === undefined) return null;
  return (
    <Text
      className="flex shrink-0 items-center gap-1.5 whitespace-nowrap"
      render={<span />}
      variant={part.mark === "failed" ? "error" : "meta"}
    >
      {part.mark === "busy" ? <Spinner size="xs" /> : <PartMark mark={part.mark} />}
      {part.words}
      {part.build === undefined ? null : (
        <span className="tabular-nums">{formatElapsed(now - Date.parse(part.build.since))}</span>
      )}
    </Text>
  );
}

/** A stopped part's line: that it is stopped with its start, that it starts, or why it did not. */
function StartLine({ part }: { readonly part: StartablePart }) {
  const { view, press } = useCopyStart(part.start);
  return (
    <>
      <Line
        end={
          view.action === undefined ? undefined : (
            <Button disabled={press === undefined} onClick={press} size="xs" variant="secondary">
              <PlayIcon aria-hidden="true" />
              {view.action}
            </Button>
          )
        }
        name={part.name}
      >
        <Text className="flex items-center gap-1.5" render={<span />} variant="meta">
          {view.mark === "busy" ? <Spinner size="xs" /> : <PartMark mark={view.mark} />}
          {view.words}
        </Text>
      </Line>
      {view.reason === undefined ? null : (
        <Text
          className="col-span-3 px-1.5 pb-2 wrap-break-word"
          render={<p role="alert" />}
          variant="note"
        >
          {view.reason}
        </Text>
      )}
    </>
  );
}
