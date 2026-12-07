/**
 * One crewmate, opened in the Crew tab in place of the crews (`CrewmatePage` draws it): who it is,
 * what it runs on, its persona, its job in this crew, its seat and, for a builder of a project
 * with several places, where it works: Anywhere by default, or one place, which pins it there as
 * that part's builder. One of the Mate's crewmates seated from another crew keeps who it is (its
 * name, face, what it runs on and its persona) and gets its job in this crew.
 *
 * Edits to a crewmate on the crew home apply as they are made: each is written to the crew home,
 * and a crewmate of a standing crew picks it up with its next message (`jobSave`), in a fresh
 * conversation where its login, seat or copy changed (`crewmateNeedsFresh`); one added to a
 * standing crew joins it at once (`apply`). Someone new is the page's own until *Add to <crew>*:
 * nothing is written before that press, and going back leaves nothing. A login the viewer may not
 * run is not saved onto a crewmate (D6): the edit is refused, saying why.
 */
import type { CrewLock } from "@t3tools/client-runtime/zerops/crew/crewAccess";
import { crewLockWords } from "@t3tools/client-runtime/zerops/crew/phrases";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type {
  CrewDevHost,
  CrewMemberKind,
  Crewmate,
  EnvironmentId,
  ServerProvider,
} from "@t3tools/contracts";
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
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";

import { buildThreadRouteParams } from "../../../threadRoutes";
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
import { useOrgPersonaTemplates } from "../../../zerops/usePersonaTemplates";
import {
  crewmateNeedsFresh,
  crewmatePage,
  crewmateSaveCommand,
  crewPersonaKept,
} from "./CrewEditors.logic";
import { CrewmatePage } from "./CrewmatePage";
import { CREW_ORIGIN } from "./CrewRows.logic";

/** The key someone new is given a face under, among the crew's. */
const NEW = "";

export interface CrewmateTarget {
  /** The crewmate's handle; `null` seats someone new. */
  readonly handle: string | null;
  /** The seat a new crewmate takes. */
  readonly seat: CrewMemberKind;
  /** The Mate's crewmate a new seat is given to, from its other crews; absent for someone new. */
  readonly from?: MateCrewmate | undefined;
}

export function CrewmateJob({
  environmentId,
  target,
  definition,
  save,
  commands,
  crewName,
  applied,
  crewApplied,
  crewmates,
  providers,
  devHosts,
  pools,
  mateTint,
  saveLock,
  mateHandles,
  onBack,
  onOpened,
  onRemove,
}: {
  readonly environmentId: EnvironmentId;
  readonly target: CrewmateTarget;
  readonly definition: CrewDefinition;
  readonly save: CrewHomeRead["save"];
  readonly commands: UseCrewCommand;
  readonly crewName: string;
  /** Handles the standing crew has: a save applies their job. */
  readonly applied: ReadonlySet<string>;
  /** The crew stands: a crewmate it lacks joins at once. */
  readonly crewApplied: boolean;
  /** The standing crew's crewmates: their conversations here, and whether the Mate keeps personas. */
  readonly crewmates: ReadonlyArray<Crewmate>;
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
  readonly onBack: () => void;
  /** A crewmate seated here now has a handle: the page follows it. */
  readonly onOpened: (handle: string) => void;
  /** *Remove from <crew>*, for a crewmate on the crew home. */
  readonly onRemove: (handle: string) => void;
}) {
  const navigate = useNavigate();
  const org = useOrgPersonaTemplates();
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
  const fresh = known === undefined;
  const [draft, setDraft] = useState<CrewmateDraft>(() =>
    known === undefined
      ? {
          ...emptyCrewmateDraft(false),
          displayName: "",
          handle: "",
          // Someone new is given its face among the crew's at once.
          tint: crewTints([...definition.members, { handle: NEW }], mateTint).get(NEW),
        }
      : crewmateDraftOf(known),
  );
  const [seat, setSeat] = useState<CrewMemberKind>(before?.kind ?? target.seat);
  const [refused, setRefused] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const catalog = providers ?? [];
  const places = [...devHosts.map((host) => host.host), ...(pools ?? [])];
  const tint =
    draft.tint ??
    (before === undefined
      ? undefined
      : crewTints(definition.members, mateTint).get(before.handle)) ??
    "slate";
  const standing = crewmates.find((row) => row.handle === known?.handle);
  const page = crewmatePage({
    fresh,
    name: draft.displayName,
    seat,
    threadId: standing?.currentThreadId ?? null,
    otherLead:
      definition.members.find((member) => member.kind === "lead" && member.handle !== known?.handle)
        ?.displayName ?? null,
    places: places.length,
    personaKept: crewPersonaKept(crewmates),
  });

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
      fresh: crewmateNeedsFresh(before, spec),
    });
    if (command !== null) await commands.send(command, CREW_ORIGIN.crewmate(spec.handle));
    if (before === undefined) onOpened(spec.handle);
  };

  /** A change: someone new keeps it until *Add*; one on the crew home is written at once. */
  const change = (fields: Partial<CrewmateDraft>, nextSeat = seat) => {
    const next = { ...draft, ...fields };
    setDraft(next);
    setSeat(nextSeat);
    if (!fresh) void apply(next, nextSeat);
  };

  // One of the Mate's crewmates has its name already: it sits as soon as it is picked.
  const seated = useRef(false);
  useEffect(() => {
    if (from === undefined || seated.current) return;
    seated.current = true;
    void apply(draft, seat);
  });

  const job = draft.howItWorks === "" ? draft.job : `${draft.job}\n${draft.howItWorks}`;
  return (
    <CrewmatePage
      busy={adding || commands.pending}
      catalog={catalog}
      crewName={crewName}
      job={job}
      model={page}
      name={draft.displayName}
      onAdd={() => {
        setAdding(true);
        void apply(draft, seat).finally(() => setAdding(false));
      }}
      onBack={onBack}
      onClear={() => {
        if (known !== undefined) {
          void commands.send(
            { _tag: "startFresh", handle: known.handle },
            CREW_ORIGIN.crewmate(known.handle),
          );
        }
      }}
      onJob={(text) => {
        const [first = "", ...rest] = text.split("\n");
        setDraft((current) => ({ ...current, job: first, howItWorks: rest.join("\n") }));
      }}
      onJobDone={() => change({})}
      onName={(displayName) => change({ displayName })}
      onOpenConversation={() => {
        if (standing?.currentThreadId == null) return;
        void navigate({
          to: "/$environmentId/$threadId",
          params: buildThreadRouteParams(scopeThreadRef(environmentId, standing.currentThreadId)),
        });
      }}
      onPersona={(persona) => change({ persona })}
      onPlace={(place) =>
        // Anywhere keeps its copy where it stands; a place pins it there.
        change(
          place === null
            ? { pinned: false }
            : devHosts.some((host) => host.host === place)
              ? { host: place, pool: "", pinned: true }
              : { host: "", pool: place, pinned: true },
        )
      }
      onRemove={() => {
        if (known !== undefined) onRemove(known.handle);
      }}
      onRunsOn={(runsOn) => change(runsOn)}
      onSeat={(kind) => change({}, kind)}
      onTint={(next) => change({ tint: next })}
      org={org}
      persona={draft.persona}
      place={draft.pinned ? draft.pool || draft.host : null}
      places={places}
      refused={
        refused ??
        (known === undefined ? null : commands.errorAt(CREW_ORIGIN.crewmate(known.handle)))
      }
      runsOn={{ login: draft.login, model: draft.model, effort: draft.effort }}
      seat={seat}
      tint={tint}
    />
  );
}
