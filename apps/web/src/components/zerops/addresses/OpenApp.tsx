/**
 * The one button that opens an app, the same wherever a running copy of it is named: a place's row
 * and page, a Mate's row and page, a change's card and sheet, a turn's report, a release, the
 * overview. **Open** opens the front door at once, beside the chat where it can be framed there and
 * in a new tab where not (as a link, so a middle or modified click always gives a tab); its arrow
 * lists every part with every address, each with its new tab and its copy. One word and one width
 * whatever it opens: the globe before the word gives way to a moon while the app sleeps (opening
 * wakes it), to a turning ring while it is built, and a stopped one is started by the same button.
 * A part that did not build is a red dot on the arrow; what it means is said by the row it stands on.
 */
import { CHANGE_CARD_WORDS } from "@t3tools/client-runtime/zerops/work/changeCard";
import {
  CHANGE_SITES_WORDS,
  type ChangePart,
  type ChangePlace,
} from "@t3tools/client-runtime/zerops/changeSites";
import {
  ArrowUpRightIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  GlobeIcon,
  MoonIcon,
  PlayIcon,
  SignpostIcon,
} from "lucide-react";
import { useContext, useRef, useState, type MouseEvent, type ReactNode } from "react";

import { PlacePageLink } from "~/components/settingsNext/SettingsSubPage";
import { Button } from "~/components/ui/button";
import { CopyButton } from "~/components/ui/copy-button";
import { Dot } from "~/components/ui/dot";
import { Group, GroupSeparator } from "~/components/ui/group";
import { Input } from "~/components/ui/input";
import { Popover, PopoverPopup, PopoverTrigger } from "~/components/ui/popover";
import { formatElapsed } from "~/components/ui/progress.logic";
import { RealName } from "~/components/ui/real-name";
import { Separator } from "~/components/ui/separator";
import { Spinner } from "~/components/ui/spinner";
import { Text } from "~/components/ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { cn } from "~/lib/utils";
import { useSecondsNowMs } from "~/zerops/useNowMs";

import { LeaveDialogContext } from "../gitBrowser/GitBrowserLink";
import { useCopyStart } from "../mateBrowser/usePreviewWake";
import { ADDRESS_LINK_WORDS, NewTabTip, TipAddress, useAddressOpening } from "./AddressLink";
import {
  addressesOf,
  appGroups,
  findApps,
  frontApp,
  SEARCHED_FROM,
  startable,
  type AppGroupHead,
  type AppPart,
  type StartablePart,
} from "./openApp.logic";
import { PartMark } from "./PartMark";
import { COPY_START_WORDS, type CopyStartView } from "./partMark.logic";

export const OPEN_APP_WORDS = {
  open: "Open",
  every: "Every app and address",
  first: "opens first",
  find: "Find an app",
  none: "No app with that name",
} as const;

const HEAD: Record<NonNullable<AppGroupHead>, string> = {
  changed: CHANGE_SITES_WORDS.changedHere,
  beside: CHANGE_SITES_WORDS.beside,
  main: CHANGE_CARD_WORDS.onMain,
};

/**
 * Its sizes, each one width whatever it says: in a row, among a card's own presses, and tight, on
 * a phone's overview card, whose line holds the place's name, its version and its Vault too.
 */
const SIZE = {
  tight: { seat: "w-26", press: "xs", arrow: "icon-xs" },
  row: { seat: "w-27 pointer-coarse:w-31", press: "sm", arrow: "icon-sm" },
  // Under a finger its arrow is 36 px wide and 44 high: the press before it needs the rest.
  card: { seat: "w-28 pointer-coarse:w-31", press: "seat", arrow: "icon-md" },
} as const;
export type OpenAppSize = keyof typeof SIZE;

interface OpenAppProps {
  /** Where they run: a Production part opens only in a new tab (`framedPlace`). */
  readonly place: ChangePlace;
  readonly parts: ReadonlyArray<AppPart>;
  readonly size?: OpenAppSize;
  /** How long their addresses last, where they do not stay. */
  readonly lasts?: string | undefined;
  /** The place whose domains page its list ends with, where the surface does not lead there itself. */
  readonly manage?: { readonly groupId: string; readonly environmentId: string } | undefined;
  /** Its list stands open as it draws, for a surface that shows it open. */
  readonly open?: boolean;
}

/** Its room with nothing in it: where nothing opens, or it is not read yet, the column stays. */
export function OpenAppSeat({ size = "row" }: { readonly size?: OpenAppSize }) {
  return <span aria-hidden="true" className={cn("shrink-0", SIZE[size].seat)} />;
}

/** Nothing where no part runs: whoever keeps a column of them draws `OpenAppSeat` there. */
export function OpenApp(props: OpenAppProps) {
  const front = frontApp(props.parts);
  if (front === undefined) return null;
  return startable(front) ? (
    <StartsFirst {...props} front={front} />
  ) : (
    <OpenAppView {...props} front={front} />
  );
}

/** Its front door stopped: the button starts it, and its line in the list says the same start. */
function StartsFirst({ front, ...props }: OpenAppProps & { readonly front: StartablePart }) {
  return <OpenAppView {...props} front={front} start={useCopyStart(front.start)} />;
}

type Start = ReturnType<typeof useCopyStart>;

/** The button over what it is told, its front door's start among it (`useCopyStart`). */
export function OpenAppView({
  place,
  parts,
  front,
  start,
  size = "row",
  lasts,
  manage,
  open: openAtFirst = false,
}: OpenAppProps & { readonly front: AppPart; readonly start?: Start | undefined }) {
  const [open, setOpen] = useState(openAtFirst);
  const outer = useContext(LeaveDialogContext);
  // It opens with focus on itself, not on its first line, whose tooltip would cover its head.
  const popup = useRef<HTMLDivElement>(null);
  // A start HQ refused says why where the list says it: the press that failed opens it.
  const reason = start?.view.reason;
  const [refused, setRefused] = useState(reason);
  if (reason !== refused) {
    setRefused(reason);
    if (reason !== undefined) setOpen(true);
  }
  const leave = () => {
    setOpen(false);
    outer?.();
  };
  const wrong = reason !== undefined || parts.some(({ mark }) => mark === "failed");
  return (
    <span className={cn("relative flex shrink-0", SIZE[size].seat)} data-open-app={front.mark}>
      <Group className="min-w-0 flex-1">
        {start === undefined ? (
          <OpensPress
            lasts={lasts}
            part={front}
            place={place}
            several={parts.length > 1}
            size={size}
          />
        ) : (
          <StartPress size={size} start={start} />
        )}
        <GroupSeparator />
        <Popover onOpenChange={setOpen} open={open}>
          <PopoverTrigger
            render={
              <Button
                aria-label={OPEN_APP_WORDS.every}
                className={size === "card" ? "pointer-coarse:w-9" : undefined}
                size={SIZE[size].arrow}
                variant="secondary"
              />
            }
          >
            <ChevronDownIcon aria-hidden="true" />
          </PopoverTrigger>
          <PopoverPopup
            align="end"
            aria-label={OPEN_APP_WORDS.every}
            collisionPadding={8}
            initialFocus={popup}
            padding="compact"
            ref={popup}
            sideOffset={6}
          >
            <LeaveDialogContext value={leave}>
              <EveryApp front={front} manage={manage} parts={parts} place={place} start={start} />
            </LeaveDialogContext>
          </PopoverPopup>
        </Popover>
      </Group>
      {wrong ? (
        <span className="pointer-events-none">
          <Dot corner="box-top-end" size="sm" tone="danger" />
        </span>
      ) : null}
    </span>
  );
}

/** The mark before the word, one seat whatever it is. */
function Glyph({ part }: { readonly part: ChangePart }) {
  if (part.mark === "busy") return <Spinner size="xs" />;
  return part.mark === "asleep" ? (
    <MoonIcon aria-hidden="true" />
  ) : (
    <GlobeIcon aria-hidden="true" />
  );
}

/** A plain press: a modified one is the browser's own (a new tab, a new window). */
const plain = (event: MouseEvent): boolean =>
  event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;

/** Open itself: the front door's first address, held while it has none. */
function OpensPress({
  part,
  place,
  several,
  size,
  lasts,
}: {
  readonly part: AppPart;
  readonly place: ChangePlace;
  readonly several: boolean;
  readonly size: OpenAppSize;
  readonly lasts: string | undefined;
}) {
  const label = `${OPEN_APP_WORDS.open}: ${part.name}`;
  const tip = (
    <TooltipPopup>
      <span className="grid gap-0.5">
        {several ? <span className="font-medium">{part.name}</span> : null}
        {part.words === undefined ? null : (
          <span className="flex items-center gap-1.5">
            <PartMark inTip mark={part.mark} />
            {part.words}
          </span>
        )}
        {part.address === undefined ? null : <TipAddress url={part.address.url} />}
        {part.address === undefined || lasts === undefined ? null : <span>{lasts}</span>}
      </span>
    </TooltipPopup>
  );
  return (
    <Tooltip disabled={part.address === undefined && part.words === undefined}>
      <TooltipTrigger
        render={
          part.address === undefined ? (
            // Held, not off: it still takes the pointer, so its tooltip can say what it waits for.
            <Button
              aria-disabled
              aria-label={label}
              className="min-w-0 flex-1"
              size={SIZE[size].press}
              variant="secondary"
            />
          ) : (
            <OpensLink
              address={{ ...part.address, place }}
              className="min-w-0 flex-1"
              label={label}
              size={SIZE[size].press}
              variant="secondary"
            />
          )
        }
      >
        <Glyph part={part} />
        {OPEN_APP_WORDS.open}
      </TooltipTrigger>
      {tip}
    </Tooltip>
  );
}

/** An address as a press: a link to it, which a plain press opens beside the chat where it can. */
function OpensLink({
  address,
  label,
  ...button
}: {
  readonly address: Parameters<typeof useAddressOpening>[0];
  readonly label: string;
} & Omit<React.ComponentProps<typeof Button>, "render" | "aria-label">) {
  const beside = useAddressOpening(address);
  return (
    <Button
      {...button}
      aria-label={label}
      onClick={(event) => {
        button.onClick?.(event);
        if (beside === null || !plain(event)) return;
        event.preventDefault();
        beside();
      }}
      render={<a href={address.url} rel="noopener noreferrer" target="_blank" />}
    />
  );
}

/** A stopped front door's start, in Open's own box: once it runs, Open stands there. */
function StartPress({ start, size }: { readonly start: Start; readonly size: OpenAppSize }) {
  const { view, press } = start;
  return (
    <Button
      aria-label={view.action ?? view.words}
      className="min-w-0 flex-1"
      disabled={press === undefined}
      onClick={press}
      size={SIZE[size].press}
      variant="secondary"
    >
      {view.mark === "busy" ? <Spinner size="xs" /> : <PlayIcon aria-hidden="true" />}
      {COPY_START_WORDS.start}
    </Button>
  );
}

/** Behind the arrow: every part under its group's word, every address of it, then its place's domains. */
function EveryApp({
  parts,
  front,
  start,
  place,
  manage,
}: {
  readonly parts: ReadonlyArray<AppPart>;
  readonly front: AppPart;
  readonly start: Start | undefined;
  readonly place: ChangePlace;
  readonly manage: OpenAppProps["manage"];
}) {
  const leave = useContext(LeaveDialogContext);
  const [typed, setTyped] = useState("");
  const found = findApps(parts, typed);
  return (
    <div className="grid w-120 max-w-full min-w-0 gap-1.5">
      {parts.length < SEARCHED_FROM ? null : (
        <Input
          aria-label={OPEN_APP_WORDS.find}
          onChange={(event) => setTyped(event.currentTarget.value)}
          placeholder={OPEN_APP_WORDS.find}
          size="sm"
          value={typed}
        />
      )}
      {/* A line's own ground reaches past its words, as a pressable row's does. */}
      <div className="-mx-1.5 grid max-h-92 overflow-y-auto overscroll-contain">
        {found.length === 0 ? (
          <Text className="px-2.5 py-3" render={<p />} variant="description">
            {OPEN_APP_WORDS.none}
          </Text>
        ) : (
          appGroups(found).map(({ head, parts: listed }) => (
            <div className="grid" key={head ?? "own"}>
              {head === undefined ? null : (
                <Text className="px-2.5 pt-2 pb-1" render={<p />} variant="label">
                  {HEAD[head]}
                </Text>
              )}
              {listed.map((part) => (
                <AppLines
                  key={part.key}
                  leads={part === front && parts.length > 1}
                  part={part}
                  place={place}
                  start={part === front ? start : undefined}
                />
              ))}
            </div>
          ))
        )}
      </div>
      {manage === undefined ? null : (
        <>
          <Separator />
          <div className="-mx-1.5 flex">
            <Button
              className="flex-1 justify-start"
              onClick={() => leave?.()}
              render={
                <PlacePageLink
                  groupId={manage.groupId}
                  place={manage.environmentId}
                  sub="addresses"
                />
              }
              size="sm"
              variant="ghost"
            >
              <SignpostIcon aria-hidden="true" />
              {CHANGE_SITES_WORDS.manage}
              <ChevronRightIcon aria-hidden="true" className="ms-auto" />
            </Button>
          </div>
        </>
      )}
    </div>
  );
}

/** A part's lines: one per address, its name on the first; with none, how it stands or its start. */
function AppLines({
  part,
  place,
  leads,
  start,
}: {
  readonly part: AppPart;
  readonly place: ChangePlace;
  /** Open opens it, among several. */
  readonly leads: boolean;
  readonly start: Start | undefined;
}) {
  if (startable(part))
    return start === undefined ? (
      <OwnStartLine part={part} />
    ) : (
      <StartLine name={part.name} start={start} />
    );
  const { address } = part;
  if (address === undefined)
    return (
      <Line name={part.name}>
        <Standing part={part} />
      </Line>
    );
  return addressesOf(part).map(({ url, host }, index) => (
    <AddressOfApp
      address={{ ...address, url, place }}
      first={index === 0}
      host={host}
      key={url}
      leads={leads && index === 0}
      part={part}
    />
  ));
}

/** The line itself: the name's column, what stands after it, and its end. On a phone they stack. */
function Line({
  name,
  leads = false,
  press,
  end,
  children,
}: {
  /** Its part's name; none on a line that lists another address of the part above. */
  readonly name: string | undefined;
  readonly leads?: boolean;
  /** Under it all: the press the whole line is. */
  readonly press?: ReactNode;
  readonly end?: ReactNode;
  readonly children: ReactNode;
}) {
  return (
    <div className="group/app relative grid min-h-9 min-w-0 grid-cols-[9rem_minmax(0,1fr)_auto] items-center gap-x-2 px-2.5 pointer-coarse:min-h-11 max-sm:grid-cols-[minmax(0,1fr)_auto] max-sm:py-1.5">
      {press}
      <span
        className={cn(
          "pointer-events-none relative flex min-w-0 items-baseline gap-2 max-sm:col-start-1",
          name === undefined && "max-sm:hidden",
        )}
      >
        {name === undefined ? null : <span className="truncate font-medium text-body">{name}</span>}
        {leads ? (
          <Text className="shrink-0" render={<span />} variant="meta">
            {OPEN_APP_WORDS.first}
          </Text>
        ) : null}
      </span>
      <span className="pointer-events-none relative flex min-w-0 items-center gap-2 max-sm:col-start-1">
        {children}
      </span>
      {end === undefined ? null : (
        <span className="relative flex items-center max-sm:col-start-2 max-sm:row-span-2 max-sm:row-start-1">
          {end}
        </span>
      )}
    </div>
  );
}

/** One address of a part, the whole line opening it; its new tab and its copy at its end. */
function AddressOfApp({
  address,
  host,
  part,
  first,
  leads,
}: {
  readonly address: Parameters<typeof useAddressOpening>[0];
  readonly host: string;
  readonly part: AppPart;
  readonly first: boolean;
  readonly leads: boolean;
}) {
  const beside = useAddressOpening(address);
  return (
    <Line
      end={
        <>
          {first && part.mark !== "running" ? <Standing part={part} /> : null}
          {/* They take their room under the pointer alone: at rest it is the address's. */}
          <span className="flex w-0 items-center overflow-hidden opacity-0 group-focus-within/app:w-auto group-focus-within/app:overflow-visible group-focus-within/app:opacity-100 group-hover/app:w-auto group-hover/app:overflow-visible group-hover/app:opacity-100 pointer-coarse:w-auto pointer-coarse:gap-3 pointer-coarse:overflow-visible pointer-coarse:opacity-100">
            {beside === null ? null : (
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      aria-label={`${ADDRESS_LINK_WORDS.window}: ${host}`}
                      render={<a href={address.url} rel="noopener noreferrer" target="_blank" />}
                      size="icon-xs"
                      variant="ghost-muted"
                    />
                  }
                >
                  <ArrowUpRightIcon aria-hidden="true" />
                </TooltipTrigger>
                <TooltipPopup>
                  <NewTabTip url={address.url} />
                </TooltipPopup>
              </Tooltip>
            )}
            <CopyButton label={host} size="icon-xs" value={address.url} />
          </span>
        </>
      }
      leads={leads}
      name={first ? part.name : undefined}
      press={
        <OpensLink
          address={address}
          className="absolute inset-0 size-full"
          label={`${beside === null ? ADDRESS_LINK_WORDS.window : ADDRESS_LINK_WORDS.beside}: ${host}`}
          size="sm"
          variant="ghost"
        />
      }
    >
      <Text className="min-w-0" render={<span />} truncate variant="meta">
        <RealName>{host}</RealName>
      </Text>
    </Line>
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

/** A stopped part that is not the front door: its own start. */
function OwnStartLine({ part }: { readonly part: StartablePart }) {
  return <StartLine name={part.name} start={useCopyStart(part.start)} />;
}

/** A stopped part's line: that it is stopped with its start, that it starts, or why it did not. */
function StartLine({ name, start }: { readonly name: string; readonly start: Start }) {
  const { view, press }: { view: CopyStartView; press: Start["press"] } = start;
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
        name={name}
      >
        <Text className="flex items-center gap-1.5" render={<span />} variant="meta">
          {view.mark === "busy" ? <Spinner size="xs" /> : <PartMark mark={view.mark} />}
          {view.words}
        </Text>
      </Line>
      {view.reason === undefined ? null : (
        <Text className="px-2.5 pb-2 wrap-break-word" render={<p role="alert" />} variant="note">
          {view.reason}
        </Text>
      )}
    </>
  );
}
