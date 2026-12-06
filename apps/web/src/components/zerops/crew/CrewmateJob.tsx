/**
 * One crewmate, opened in the Crew tab in place of the crew's seats: its face and name with its
 * ··· (Remove), then its seat (Leads · Builds · Reviews), its job, what it runs on (the agent, its
 * model and its effort, in one control), and where it works — only for a builder, and only where
 * the project has several places: Anywhere by default, or one place, which pins it there as that
 * part's builder (its copy stays where it stands under Anywhere). A crewmate seated by a "+" starts from its name; one of the Mate's
 * crewmates seated from another crew keeps who it is (its name, face and what it runs on) and gets
 * its job in this crew, which its label names.
 *
 * Edits apply as they are made: each is written to the crew home, and a crewmate of a standing
 * crew picks it up with its next message (`jobSave`), a changed login in a fresh conversation
 * (`fresh`); one added to a standing crew joins it at once (`apply`). The commands a builder's copy
 * is set up, checked and run with stay in the crew home, written by the Mate. A login the viewer
 * may not run is not saved onto a crewmate (D6): the edit is refused, saying why.
 */
import type { CrewLock } from "@t3tools/client-runtime/zerops/crew/crewAccess";
import {
  CREW_WORDS,
  CREWMATE_WORDS,
  crewLockWords,
} from "@t3tools/client-runtime/zerops/crew/phrases";
import type { CrewDevHost, CrewMemberKind, ServerProvider } from "@t3tools/contracts";
import type { MateTintId } from "@t3tools/shared/brand";
import {
  CREW_HOME_FILE,
  crewJobFile,
  crewTints,
  withSharedDatabase,
  type CrewDefinition,
  type CrewMemberSpec,
  type MateCrewmate,
} from "@t3tools/shared/crewHome";
import { ChevronLeftIcon, EllipsisIcon } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { PROVIDER_ICON_BY_PROVIDER } from "../../chat/providerIconUtils";
import { Button } from "../../ui/button";
import { Failure } from "../../ui/failure";
import { Input } from "../../ui/input";
import {
  Menu,
  MenuGroup,
  MenuItem,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuTrigger,
} from "../../ui/menu";
import { SelectButton } from "../../ui/select";
import { Text } from "../../ui/text";
import { Textarea } from "../../ui/textarea";
import { Toggle, ToggleGroup } from "../../ui/toggle-group";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../../ui/tooltip";
import {
  crewHandleFor,
  crewmateDraftOf,
  crewmateSpecOf,
  emptyCrewmateDraft,
  withMember,
  type CrewmateDraft,
} from "../../../zerops/crew/crewHome";
import type { UseCrewCommand } from "../../../zerops/crew/useCrewCommand";
import type { CrewHomeRead } from "../../../zerops/crew/useCrewHome";
import { MateFace } from "../primitives";
import {
  crewEffortOptions,
  crewLoginOptions,
  crewModelOptions,
  crewmateSaveCommand,
} from "./CrewEditors.logic";

/** The seat control's order, as the crew's picture draws its groups. */
const SEATS: ReadonlyArray<CrewMemberKind> = ["lead", "writer", "reader"];
/** The select's value for "the login's own default". */
const DEFAULT = "default";
/** Works in's value for Anywhere: no hostname or pool name can be it. */
const ANYWHERE = "*";

export interface CrewmateTarget {
  /** The crewmate's handle; `null` seats someone new. */
  readonly handle: string | null;
  /** The seat a new crewmate takes. */
  readonly seat: CrewMemberKind;
  /** The Mate's crewmate a new seat is given to, from its other crews; absent for someone new. */
  readonly from?: MateCrewmate | undefined;
}

export function CrewmateJob({
  target,
  definition,
  save,
  commands,
  crewName,
  applied,
  crewApplied,
  providers,
  devHosts,
  pools,
  mateTint,
  saveLock,
  mateHandles,
  jobLabel,
  onBack,
  onOpened,
  onRemove,
}: {
  readonly target: CrewmateTarget;
  readonly definition: CrewDefinition;
  readonly save: CrewHomeRead["save"];
  readonly commands: UseCrewCommand;
  readonly crewName: string;
  /** Handles the standing crew has: a save applies their job. */
  readonly applied: ReadonlySet<string>;
  /** The crew stands: a crewmate it lacks joins at once. */
  readonly crewApplied: boolean;
  /** The Mate's coding agents; `undefined` while its config is not read. */
  readonly providers: ReadonlyArray<ServerProvider> | undefined;
  /** The dev services a builder's copy may live on, with whether each reaches a database. */
  readonly devHosts: ReadonlyArray<CrewDevHost>;
  readonly pools: ReadonlyArray<string> | undefined;
  readonly mateTint: MateTintId | undefined;
  /** What a save onto `login` meets for this viewer (D6); `null` where it is theirs. */
  readonly saveLock: (login: string) => CrewLock | null;
  /** Every handle the Mate's crewmates hold: someone new never takes another's. */
  readonly mateHandles: ReadonlySet<string>;
  /** The job's label: "Job", or "Job in Fix crew" for a crewmate who sits in several crews. */
  readonly jobLabel: string;
  readonly onBack: () => void;
  /** A crewmate seated here now has a handle: the editor follows it. */
  readonly onOpened: (handle: string) => void;
  /** *Remove*, for a crewmate on the crew home. */
  readonly onRemove: (handle: string) => void;
}) {
  const before = definition.members.find((member) => member.handle === target.handle);
  const from = before === undefined ? target.from : undefined;
  // Who it is, as the Mate's crewmates record it: what a spec of this crew does not show is kept.
  const known: CrewMemberSpec | undefined =
    before ??
    (from === undefined
      ? undefined
      : {
          ...from,
          kind: target.seat,
          readOnly: target.seat !== "writer",
          restartAfterMerge: false,
          afterLandRestart: false,
          env: {},
          migrations: [],
          job: "",
        });
  const [draft, setDraft] = useState<CrewmateDraft>(() =>
    known === undefined
      ? { ...emptyCrewmateDraft(false), displayName: "", handle: "" }
      : crewmateDraftOf(known),
  );
  const [seat, setSeat] = useState<CrewMemberKind>(before?.kind ?? target.seat);
  const [refused, setRefused] = useState<string | null>(null);
  const catalog = providers ?? [];
  const driver = agentDriver(catalog, draft.login);
  const Mark = driver === undefined ? undefined : PROVIDER_ICON_BY_PROVIDER[driver];
  const lead = seat === "lead";
  const places = [...devHosts.map((host) => host.host), ...(pools ?? [])];
  const anotherLead = definition.members.some(
    (member) => member.kind === "lead" && member.handle !== target.handle,
  );
  const tint =
    draft.tint ??
    (before === undefined
      ? undefined
      : crewTints(definition.members, mateTint).get(before.handle)) ??
    "slate";

  /** Writes the crewmate as `next` and applies it where the crew stands. */
  const apply = async (next: CrewmateDraft, nextSeat: CrewMemberKind) => {
    setRefused(null);
    const lock = saveLock(next.login);
    if (lock !== null) {
      setRefused(crewLockWords(lock.ownership));
      return;
    }
    const handle =
      known?.handle ??
      crewHandleFor(
        next.displayName,
        new Set([...mateHandles, ...definition.members.map((member) => member.handle)]),
      );
    const writes = nextSeat === "writer";
    // A builder takes the one place there is, or the first of several until it is moved.
    const placed =
      writes && next.host === "" && next.pool === "" && places.length > 0
        ? devHosts.length > 0
          ? { ...next, host: devHosts[0]!.host }
          : { ...next, pool: places[0]! }
        : next;
    const spec = crewmateSpecOf(
      { ...placed, handle, readOnly: !writes },
      nextSeat === "lead",
      known,
    );
    const databaseHosts = devHosts.flatMap((host) => (host.database === true ? [host.host] : []));
    const saved = await save(
      withSharedDatabase(withMember(definition, before?.handle ?? null, spec), databaseHosts),
      [CREW_HOME_FILE, crewJobFile(spec.handle)],
    );
    if (!saved) return;
    const command = crewmateSaveCommand({
      handle: spec.handle,
      onRoster: applied.has(spec.handle),
      crewApplied,
      loginChanged: before !== undefined && (before.login ?? "claudeAgent") !== spec.login,
    });
    if (command !== null) await commands.send(command);
    if (before === undefined) onOpened(spec.handle);
  };

  const change = (fields: Partial<CrewmateDraft>, nextSeat = seat) => {
    const next = { ...draft, ...fields };
    setDraft(next);
    setSeat(nextSeat);
    // A crewmate seated by a "+" is written once it has a name.
    if (next.displayName.trim() !== "") void apply(next, nextSeat);
  };

  // One of the Mate's crewmates has its name already: it sits as soon as it is picked.
  const seated = useRef(false);
  useEffect(() => {
    if (from === undefined || seated.current) return;
    seated.current = true;
    void apply(draft, seat);
  });

  return (
    <div className="flex min-h-0 flex-1 flex-col px-6 pt-4" data-crewmate-editor="">
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              className="-ms-2.5 self-start"
              onClick={onBack}
              size="sm"
              variant="ghost-muted"
            />
          }
        >
          <ChevronLeftIcon aria-hidden="true" />
          {CREWMATE_WORDS.back(crewName)}
        </TooltipTrigger>
        <TooltipPopup>{CREWMATE_WORDS.backTip}</TooltipPopup>
      </Tooltip>
      <div className="mt-5 flex min-w-0 items-center gap-4">
        <span className="relative shrink-0">
          <MateFace size={56} state="idle" tint={tint} />
          {Mark === undefined ? null : (
            <span className="absolute -end-0.75 -bottom-0.75 grid size-5 place-items-center rounded-full bg-background text-foreground ring-1 ring-border">
              <Mark aria-hidden="true" className="size-3 fill-current" />
            </span>
          )}
        </span>
        {known === undefined ? (
          <Input
            aria-label={CREWMATE_WORDS.name}
            autoFocus
            onBlur={(event) => change({ displayName: event.target.value })}
            onKeyDown={(event) => {
              if (event.key === "Enter") change({ displayName: event.currentTarget.value });
            }}
            placeholder={CREWMATE_WORDS.namePlaceholder}
            size="sm"
          />
        ) : (
          <Text render={<h2 />} truncate variant="title">
            {draft.displayName}
          </Text>
        )}
        <span className="grow" />
        {known === undefined ? null : (
          <Menu>
            <MenuTrigger
              render={
                <Button
                  aria-label={CREWMATE_WORDS.menu}
                  className="-me-1.5"
                  size="icon-sm"
                  variant="ghost"
                />
              }
            >
              <EllipsisIcon aria-hidden="true" />
            </MenuTrigger>
            <MenuPopup align="end" width="sm">
              <MenuItem onClick={() => onRemove(known.handle)} variant="destructive">
                {CREWMATE_WORDS.remove}
              </MenuItem>
            </MenuPopup>
          </Menu>
        )}
      </div>
      <div className="mt-8 grid min-w-0 gap-7">
        <Field label={CREWMATE_WORDS.seat}>
          <div className="flex">
            <ToggleGroup
              aria-label={CREWMATE_WORDS.seat}
              onValueChange={(value) => {
                const picked = SEATS.find((kind) => kind === value[0]);
                if (picked !== undefined && picked !== seat) change({}, picked);
              }}
              value={[seat]}
            >
              {SEATS.map((kind) => (
                <Toggle disabled={kind === "lead" && anotherLead} key={kind} value={kind}>
                  {CREW_WORDS.seats[kind]}
                </Toggle>
              ))}
            </ToggleGroup>
          </div>
        </Field>
        <Field label={jobLabel}>
          <Textarea
            aria-label={jobLabel}
            onBlur={() => change({})}
            onChange={(event) => {
              const [first = "", ...rest] = event.target.value.split("\n");
              setDraft((current) => ({ ...current, job: first, howItWorks: rest.join("\n") }));
            }}
            size="tall"
            placeholder={CREWMATE_WORDS.jobPlaceholder(
              draft.displayName.trim() === "" ? CREW_WORDS.unnamed : draft.displayName,
              crewName,
            )}
            value={draft.howItWorks === "" ? draft.job : `${draft.job}\n${draft.howItWorks}`}
          />
        </Field>
        <Field label={CREWMATE_WORDS.runsOn}>
          <RunsOn
            catalog={catalog}
            draft={draft}
            lead={lead}
            onChange={(fields) => change(fields)}
          />
        </Field>
        {seat === "writer" && places.length > 1 ? (
          <Field label={CREWMATE_WORDS.worksIn}>
            <div className="flex">
              <ToggleGroup
                aria-label={CREWMATE_WORDS.worksIn}
                onValueChange={(value) => {
                  const place = value[0];
                  if (typeof place !== "string") return;
                  // Anywhere keeps its copy where it stands; a place pins it there.
                  if (place === ANYWHERE) return change({ pinned: false });
                  change(
                    devHosts.some((host) => host.host === place)
                      ? { host: place, pool: "", pinned: true }
                      : { host: "", pool: place, pinned: true },
                  );
                }}
                value={[draft.pinned ? draft.pool || draft.host : ANYWHERE]}
              >
                <Toggle value={ANYWHERE}>{CREWMATE_WORDS.anywhere}</Toggle>
                {places.map((place) => (
                  <Toggle key={place} value={place}>
                    {place}
                  </Toggle>
                ))}
              </ToggleGroup>
            </div>
          </Field>
        ) : null}
        {refused === null ? null : <Failure cause={refused} role="alert" size="line" />}
      </div>
    </div>
  );
}

/** The agent a login runs, whose mark it wears; `undefined` for a login not read. */
const agentDriver = (catalog: ReadonlyArray<ServerProvider>, login: string) =>
  catalog.find((provider) => provider.instanceId === login)?.driver;

function Field({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  return (
    <div className="grid min-w-0 gap-2">
      <Text render={<span />} variant="heading">
        {label}
      </Text>
      {children}
    </div>
  );
}

/** What it runs on, as one control: the agent's mark and name, its model, its effort; one menu holds all three. */
function RunsOn({
  catalog,
  draft,
  lead,
  onChange,
}: {
  readonly catalog: ReadonlyArray<ServerProvider>;
  readonly draft: CrewmateDraft;
  readonly lead: boolean;
  readonly onChange: (fields: Partial<CrewmateDraft>) => void;
}) {
  const logins = crewLoginOptions(catalog, lead);
  const models = crewModelOptions(catalog, draft.login);
  const efforts = crewEffortOptions(catalog, draft.login, draft.model);
  const login = logins.find((option) => option.id === draft.login);
  const driver = agentDriver(catalog, draft.login);
  const Mark = driver === undefined ? undefined : PROVIDER_ICON_BY_PROVIDER[driver];
  const model = models.find((option) => option.slug === draft.model);
  const effort = efforts.find((option) => option.id === draft.effort);
  return (
    <Menu>
      <MenuTrigger render={<SelectButton aria-label={CREWMATE_WORDS.runsOnTip} />}>
        <span className="flex min-w-0 items-center gap-2">
          {Mark === undefined ? null : (
            <Mark
              aria-hidden="true"
              className="size-4 shrink-0 fill-current text-foreground opacity-100"
            />
          )}
          <span className="truncate font-medium">{login?.label ?? draft.login}</span>
          {model === undefined ? null : <span className="truncate">{model.name}</span>}
          {effort === undefined ? null : (
            <span className="truncate text-muted-foreground">{effort.label}</span>
          )}
        </span>
      </MenuTrigger>
      <MenuPopup align="start" width="anchor">
        <MenuGroup>
          <MenuRadioGroup
            onValueChange={(value) => {
              if (typeof value === "string" && value !== draft.login) {
                onChange({ login: value, model: null, effort: null });
              }
            }}
            value={draft.login}
          >
            {logins.map((option) => (
              <MenuRadioItem key={option.id} value={option.id}>
                {option.label}
              </MenuRadioItem>
            ))}
          </MenuRadioGroup>
        </MenuGroup>
        {models.length === 0 ? null : (
          <>
            <MenuSeparator />
            <MenuGroup>
              <MenuRadioGroup
                onValueChange={(value) => {
                  if (typeof value !== "string") return;
                  onChange({ model: value === DEFAULT ? null : value, effort: null });
                }}
                value={draft.model ?? DEFAULT}
              >
                {models.map((option) => (
                  <MenuRadioItem key={option.slug} value={option.slug}>
                    {option.name}
                  </MenuRadioItem>
                ))}
              </MenuRadioGroup>
            </MenuGroup>
          </>
        )}
        {efforts.length === 0 ? null : (
          <>
            <MenuSeparator />
            <MenuGroup>
              <MenuRadioGroup
                onValueChange={(value) => {
                  if (typeof value !== "string") return;
                  onChange({ effort: value === DEFAULT ? null : value });
                }}
                value={draft.effort ?? DEFAULT}
              >
                {efforts.map((option) => (
                  <MenuRadioItem key={option.id} value={option.id}>
                    {option.label}
                  </MenuRadioItem>
                ))}
              </MenuRadioGroup>
            </MenuGroup>
          </>
        )}
      </MenuPopup>
    </Menu>
  );
}
