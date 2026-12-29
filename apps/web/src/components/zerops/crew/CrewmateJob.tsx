/**
 * One crewmate, opened in the Crew tab in place of the crews (`CrewmatePage` draws it): who it is,
 * what it runs on, its persona, its job in this crew, its seat and, for a builder of a project
 * with several places, where it works: Anywhere by default, or one place, which pins it there as
 * that part's builder. (One of the Mate's crewmates is seated from a ghost seat's menu by the
 * Crew tab, `crewmateSeated`; its page opens once it sits.)
 *
 * Edits to a crewmate on the crew home apply as they are made: each is written to the crew home,
 * and a crewmate of a standing crew picks it up with its next message (`jobSave`), in a fresh
 * conversation where its login, seat or copy changed (`crewmateNeedsFresh`); one added to a
 * standing crew joins it at once (`apply`). Someone new is the page's own until *Add to <crew>*:
 * nothing is written before that press, and going back leaves nothing. A login the viewer may not
 * run is not saved onto a crewmate (D6): the edit is refused, saying why.
 */
import type { CrewLock } from "@t3tools/client-runtime/zerops/crew/crewAccess";
import { crewLockWords, crewShowFailedWords } from "@t3tools/client-runtime/zerops/crew/phrases";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type {
  CrewDevHost,
  CrewMemberKind,
  Crewmate,
  EnvironmentId,
  ServerProvider,
} from "@t3tools/contracts";
import type { MateTintId } from "@t3tools/shared/brand";
import { crewHandleFor } from "@t3tools/shared/crewTemplates";
import {
  CREW_HOME_FILE,
  crewJobFile,
  crewTints,
  withSharedDatabase,
  type CrewDefinition,
} from "@t3tools/shared/crewHome";
import { useNavigate } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";

import { buildThreadRouteParams } from "../../../threadRoutes";
import {
  crewmateDraftOf,
  crewmateDraftOfStanding,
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
  crewNewRunsOn,
  crewPersonaKept,
} from "./CrewEditors.logic";
import { useMateModel } from "../../../zerops/useBoardTasks";
import { useMateAgentPicker } from "../../chat/ModelListPanel";
import { CrewmatePage } from "./CrewmatePage";
import { CREW_ORIGIN } from "./CrewRows.logic";

/** The key someone new is given a face under, among the crew's. */
const NEW = "";

export interface CrewmateTarget {
  /** The crewmate's handle; `null` seats someone new. */
  readonly handle: string | null;
  /** The seat a new crewmate takes. */
  readonly seat: CrewMemberKind;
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
  mateCrewmates,
  onBack,
  onOpened,
  onRemove,
  need,
  refused: agentRefused,
}: {
  readonly environmentId: EnvironmentId;
  readonly target: CrewmateTarget;
  readonly definition: CrewDefinition;
  readonly save: CrewHomeRead["save"];
  readonly commands: UseCrewCommand;
  /** The crew's name; `null` while a new crew has none yet. */
  readonly crewName: string | null;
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
  /** The Mate's crewmates of every crew: a new one takes a handle and a face none of them has. */
  readonly mateCrewmates: ReadonlyArray<{
    readonly handle: string;
    readonly tint?: string | null | undefined;
  }>;
  readonly onBack: () => void;
  /** A crewmate seated here now has a handle: the page follows it. */
  readonly onOpened: (handle: string) => void;
  /** *Remove from <crew>*, for a crewmate on the crew home. */
  readonly onRemove: (handle: string) => void;
  /** What of its crew waits on the reader at it, as its crew's card presses it; `null` for nothing. */
  readonly need: ReactNode;
  /** Why its agent refused its piece on what it runs on, in the agent's words; `null` for none. */
  readonly refused: string | null;
}) {
  const navigate = useNavigate();
  const org = useOrgPersonaTemplates();
  const known = definition.members.find((member) => member.handle === target.handle);
  const standing = crewmates.find((row) => row.handle === target.handle);
  const fresh = target.handle === null;
  const mateModel = useMateModel(environmentId);
  const [someoneNew] = useState<CrewmateDraft>(() => ({
    ...emptyCrewmateDraft(false),
    // Someone new runs on what the Mate itself runs, until its Runs on is picked.
    ...crewNewRunsOn(providers ?? [], target.seat === "lead", mateModel),
    displayName: "",
    handle: "",
    // Someone new is given a face no crewmate of the Mate wears, at once.
    tint: crewTints(
      [...definition.members, { handle: NEW }],
      mateTint,
      mateCrewmates.map((crewmate) => crewmate.tint),
    ).get(NEW),
  }));
  // What the person changed here lies over who it is, which the crew's files say once they are
  // read and the crew's feed says until then: the page is never drawn as someone new's.
  const [edits, setEdits] = useState<Partial<CrewmateDraft>>({});
  const [seatPicked, setSeatPicked] = useState<CrewMemberKind | null>(null);
  const draft: CrewmateDraft = {
    ...(known !== undefined
      ? crewmateDraftOf(known)
      : standing !== undefined
        ? crewmateDraftOfStanding(
            standing,
            devHosts.map((host) => host.host),
          )
        : someoneNew),
    ...edits,
  };
  const seat = seatPicked ?? known?.kind ?? standing?.kind ?? target.seat;
  const [refused, setRefused] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const catalog = providers ?? [];
  // Its picker reads each agent's sign-in as the composer's does: an agent that needs one says so.
  const agentPicker = useMateAgentPicker(environmentId, providers);
  const places = [...devHosts.map((host) => host.host), ...(pools ?? [])];
  const tint =
    draft.tint ??
    (known === undefined ? undefined : crewTints(definition.members, mateTint).get(known.handle)) ??
    "slate";
  const page = crewmatePage({
    fresh,
    name: draft.displayName,
    seat,
    threadId: standing?.currentThreadId ?? null,
    otherLead:
      [...definition.members, ...crewmates].find(
        (member) => member.kind === "lead" && member.handle !== target.handle,
      )?.displayName ?? null,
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
      target.handle ??
      crewHandleFor(
        next.displayName,
        new Set([
          ...mateCrewmates.map((crewmate) => crewmate.handle),
          ...definition.members.map((member) => member.handle),
        ]),
      );
    const writes = nextSeat === "writer";
    // A builder takes the one place there is, or the first of several until it is moved; never
    // while the project's dev pools are still read.
    const placed =
      writes && next.host === "" && next.pool === "" && pools !== undefined && places.length > 0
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
    // The crewmate written and its save applied, one job of the Mate's.
    const command = crewmateSaveCommand({
      handle: spec.handle,
      onRoster: applied.has(spec.handle),
      crewApplied,
      fresh: crewmateNeedsFresh(known, spec),
    });
    const saved = await save(
      withSharedDatabase(withMember(definition, known?.handle ?? null, spec), databaseHosts),
      [CREW_HOME_FILE, crewJobFile(spec.handle)],
      command === null ? [] : [command],
      CREW_ORIGIN.crewmate(spec.handle),
    );
    if (!saved) return;
    if (known === undefined) onOpened(spec.handle);
  };

  /** A change: someone new keeps it until *Add*; one on the crew home is written at once. */
  const change = (fields: Partial<CrewmateDraft>, nextSeat = seat) => {
    const next = { ...draft, ...fields };
    setEdits((current) => ({ ...current, ...fields }));
    if (nextSeat !== seat) setSeatPicked(nextSeat);
    if (!fresh) void apply(next, nextSeat);
  };

  const job = draft.howItWorks === "" ? draft.job : `${draft.job}\n${draft.howItWorks}`;
  return (
    <>
      <CrewmatePage
        need={need}
        agentRefused={agentRefused}
        showFailed={standing === undefined ? null : crewShowFailedWords(standing)}
        // Add holds until the project's dev pools are read: a builder is never seated from unread ones.
        busy={adding || commands.pending || pools === undefined}
        catalog={catalog}
        agentPanel={agentPicker.panel}
        crewName={crewName}
        job={job}
        model={page}
        name={draft.displayName}
        onAdd={() => {
          if (pools === undefined) return;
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
          setEdits((current) => ({ ...current, job: first, howItWorks: rest.join("\n") }));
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
      {/* Outside the picker, which closes as its sign-in opens. */}
      {agentPicker.dialog}
    </>
  );
}
