/**
 * One of the Crew tab's crews: its card (`CrewSection`) or, in place of the crews, one of its
 * crewmates (`CrewmateJob`; the panel's `useCrewView`: a crewmate's menu on the conversation's line
 * asks for one too), and the commands and confirmations behind every press, all at this crew.
 *
 * A standing crew's line follows `crewTabLine`: *Give it a task* hands it a Board task
 * (`useCrewGive`), or one written there in the Board's New task dialog (`NewBoardTaskDialog`); while it works, its task and its meter; while its task waits for the Mate's other
 * crew, that task, Up next, and Put back (`useTaskPutBack`); while its copies are made, Setting up;
 * a copy that could not be made, *Ask <Mate> to fix it*; not at work, what waits on the reader opens
 * where it is answered (`crewSeatOpens`). Edited, its changes go in as they are
 * made: a renamed crew, a crewmate seated from a ghost seat's menu or taken off by its remove mark
 * is written to its home and applied.
 *
 * A crew not created yet is a new crew's card: the page's own (`held`), of which nothing is written
 * until *Create crew*, or one whose home the Mate's proposal wrote. *Create crew* writes its whole
 * home, each builder placed, and applies it; Cancel leaves nothing. A Mate with no crew at all is
 * the page's empty state, No crew yet, with what a crew is for and its first press (`firstPress`).
 *
 * Nothing that runs or changes the crew is offered to a viewer who may not run the logins it
 * reaches (`crewAccess`, D6): its line says why, with the one way out, and it offers no Edit.
 */
import { firstLineWords } from "@t3tools/shared/messagePreview";
import { MATE_SHAPE_OF_TINT, MATE_TINT_IDS } from "@t3tools/shared/brand";
import { useCrewRunSheet } from "~/components/ask/useCrewRunSheet";
import { crewCommandKey, useCrewAct } from "../../../zerops/crew/crewAct";
import { Failure } from "../../ui/failure";
import { useHourClock } from "../../../hooks/useHourClock";
import {
  crewCardKind,
  crewTabLine,
  crewCardSeats,
  crewCopies,
  crewLeftPieces,
  crewPlannedPieces,
  crewRemovable,
  crewmateNeed,
  crewAgentRefusal,
  type CrewCardMode,
} from "@t3tools/client-runtime/zerops/crew/crewTabLine";
import { crewFacesAtWork } from "@t3tools/client-runtime/zerops/crew/crewPulse";
import { crewLineUp, type CrewLineUpReader } from "@t3tools/client-runtime/zerops/crew/crewLineUp";
import { crewMetered } from "@t3tools/client-runtime/zerops/crew/crewMeter";
import {
  crewRunLock,
  type CrewAccess,
  type CrewLoginLock,
} from "@t3tools/client-runtime/zerops/crew/crewAccess";
import {
  crewAsking,
  crewRunActive,
  crewRunStanding,
  crewStartOptions,
  crewWaitLine,
} from "@t3tools/client-runtime/zerops/crew/crewRunStanding";
import {
  crewNameFor,
  crewSeatCandidates,
  crewmatesOnlyHere,
  crewWorkDroppedWithCrew,
} from "@t3tools/client-runtime/zerops/crew/crews";
import {
  CREW_TASK_WORDS,
  CREW_CARRY_ON_MESSAGE,
  CREW_LOCK_ACTION,
  CREW_WORDS,
  crewFixCopyAsk,
  crewLockWords,
  crewNamingTheMate,
  crewPlannedWords,
  crewRemoveQuestion,
} from "@t3tools/client-runtime/zerops/crew/phrases";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import type { CrewView } from "@t3tools/client-runtime/zerops/projections/crew";
import type {
  CrewDevHost,
  CrewMemberKind,
  CrewSnapshot,
  EnvironmentId,
  ServerProvider,
} from "@t3tools/contracts";
import type { MateShapeId, MateTintId } from "@t3tools/shared/brand";
import {
  CREW_HOME_FILE,
  crewJobFile,
  crewTints,
  renderCrewHome,
  withBuildersPlaced,
  withSharedDatabase,
  type CrewDefinition,
} from "@t3tools/shared/crewHome";
import { crewFromTemplate } from "@t3tools/shared/crewTemplates";
import { useNavigate } from "@tanstack/react-router";
import { LockIcon, PlusIcon, UsersIcon } from "lucide-react";
import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { cn } from "~/lib/utils";

import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { buildThreadRouteParams } from "../../../threadRoutes";
import { crewTaskCardOf } from "../../chat/conversationCards.logic";
import { useShowCrewTask } from "./useShowCrewTask";
import { useOpenCrewWork } from "~/zerops/crew/useOpenCrewWork";
import { crewRunOpen } from "@t3tools/client-runtime/zerops/mateBar";
import { crewRunsOnMarks } from "@t3tools/client-runtime/zerops/crew/crewRunsOn";

import { askConfirm } from "../../../confirmDialog";
import { TAKEN_TASK_PRESSES } from "../projectAutomation/taskBoard.logic";
import { removeCrewAsking, removeCrewmateAsking } from "../../../zerops/crew/crewRemoval";
import type { CrewTabView } from "../../../zerops/crew/crewTab";
import { crewmateSeated, withMember } from "../../../zerops/crew/crewHome";
import { useCrewCommand } from "../../../zerops/crew/useCrewCommand";
import { useCrewLandingRead } from "../../../zerops/crew/useCrewLandingRead";
import { useCrewHome, useMateCrewmates } from "../../../zerops/crew/useCrewHome";
import type { CrewMeterRead } from "../../../zerops/crew/useCrewMeter";
import { useCrewPools } from "../../../zerops/crew/useCrewPools";
import { useCrewRunTask } from "../../../zerops/crew/useCrewRunTask";
import { useTaskPutBack } from "../../../zerops/crew/useTaskPutBack";
import { useMateAppId } from "../../../zerops/useTaskSession";
import { PanelEmpty, PanelPageBody } from "../../sidePanel/PanelPageParts";
import { Button } from "../../ui/button";
import { MenuItem, MenuPopup, MenuSeparator } from "../../ui/menu";
import { MateFace } from "../primitives";
import { CREW_DEFAULT_LOGIN, crewAsksFirst, crewmateSaveCommand } from "./CrewEditors.logic";
import { useCrewRunFrom } from "./useCrewRunFrom";
import { CREW_ORIGIN, crewDeliveryFix, crewNeedFixable } from "./CrewRows.logic";
import { useCrewGiving } from "../../../zerops/crew/useCrewGiving";
import { NewBoardTaskDialog } from "../projectAutomation/NewBoardTask";
import { useCrewOpenLogins } from "./useCrewLimit";
import { type CrewPlanned, CrewSection, NeedPress } from "./CrewSection";
import { CrewmateJob } from "./CrewmateJob";

/** No crewmate asks: a crew not made yet, or one whose feed has not answered. */
const NOBODY_ASKS: ReadonlySet<string> = new Set();

/** A new crew the page holds: nothing of it is written until *Create crew*. */
interface CrewHeld {
  readonly definition: CrewDefinition | null;
  readonly onChange: (definition: CrewDefinition) => void;
  /** Create crew wrote it as a new crew under the id the Mate picked. */
  readonly onCreated: (crewId: string) => void;
}

interface CrewSectionHostProps {
  readonly environmentId: EnvironmentId;
  /** The crew this host draws and every press reaches. */
  readonly crewId: string;
  /** Its feed; `null` for a new crew the page holds, which the Mate does not list yet. */
  readonly snapshot: CrewSnapshot | null;
  /** `null` while no crew stands. */
  readonly view: CrewView<EnvironmentThreadShell> | null;
  /** The snapshot is current: a press acts on what is shown. */
  readonly current: boolean;
  /** Who works as HQ says now, while the snapshot is not current (`CrewRead.relayed`). */
  readonly relayed: ReadonlyArray<string> | null;
  /** The Mate who lives here: Fen, in its face. */
  readonly mate:
    | { readonly name: string; readonly tint: MateTintId; readonly shape?: MateShapeId }
    | undefined;
  /** The person, who reviews while no crewmate does. */
  readonly reader: CrewLineUpReader | null;
  /** Sends a request to the Mate and answers with any refusal from the conversation. */
  readonly onAskMate: (draft: string) => Promise<string | null>;
  /** The Mate's coding agents; `undefined` while its config is not read. */
  readonly providers: ReadonlyArray<ServerProvider> | undefined;
  /** What this viewer may run or change on the crew. */
  readonly access: CrewAccess;
  /** A closed crew's one way out: the viewer's own sign-in. */
  readonly onSignIn: (lock: CrewLoginLock) => void;
  /** What the run costs: money only where the crew's logins are metered, else its plan's usage. */
  readonly cost: CrewMeterRead;
  /** Where the Mate's builders can work: its dev services, as any of its crews reads them. */
  readonly devHosts: ReadonlyArray<CrewDevHost>;
  /** The Mate's other crews' seated crewmates, by handle: who leaves with this crew is the rest. */
  readonly elsewhere: ReadonlyArray<ReadonlyArray<string>>;
  /** The Mate's other crews' names: a crew made without a name takes one none of them holds. */
  readonly otherNames: ReadonlyArray<string>;
  /** The crewmate shown in place of the crews, when it is this crew's; `null` draws the crew. */
  readonly tabView: CrewTabView | null;
  readonly setView: (view: CrewTabView | null) => void;
  /** The Mate has more than this crew: Cancel and Remove take this one's home away. */
  readonly several: boolean;
  /** The page's state of a standing crew's card: shown, edited, or asked to be removed. */
  readonly mode: Exclude<CrewCardMode, "new">;
  readonly onMode: (mode: Exclude<CrewCardMode, "new">) => void;
  /** A new crew the page holds; `null` for a crew whose home the Mate has. */
  readonly held: CrewHeld | null;
  /**
   * The crew whose files are read for the Mate's crewmates (`crewmates.yaml`, which each crew's files
   * carry): this crew's own once it stands, a standing one for a new crew; `null` for none.
   */
  readonly crewmatesFrom: string | null;
  /** New crew on the empty page, if the reader may create one. */
  readonly firstPress: ReactNode;
  /** The only thing on the page: the crew draws the page's body itself, or its empty state. */
  readonly alone: boolean;
  /** What stands under the page's one crew: New crew. */
  readonly foot?: ReactNode;
  /** The crew went: removed, or a new one cancelled. */
  readonly onGone: () => void;
  /** The app bar asked for this crew: its card is brought into view. */
  readonly inView: boolean;
  /** A Needs you row of this crew's asked for its task's card (`CrewTabAsk` `task`). */
  readonly showsTask: boolean;
  /** How the tab stepped to what this host draws; `null` where it opened on it. */
  readonly moved: CrewTabStep;
}

/** A step of the Crew tab between its crews and a crewmate's page, which slides it in. */
export type CrewTabStep = "forward" | "back" | null;

const NOTHING_TO_CLOSE = () => {};

export function CrewSectionHost({
  environmentId,
  crewId,
  snapshot,
  view: crew,
  current,
  relayed,
  mate,
  reader,
  onAskMate,
  providers,
  access,
  onSignIn,
  cost,
  devHosts,
  elsewhere,
  otherNames,
  tabView: asked,
  setView,
  several,
  mode,
  onMode,
  held,
  crewmatesFrom,
  firstPress,
  alone,
  foot = null,
  onGone,
  inView,
  showsTask,
  moved,
}: CrewSectionHostProps) {
  const navigate = useNavigate();
  const clock = useHourClock();
  const commands = useCrewCommand(environmentId, mate?.tint, crewId);
  const crewAct = useCrewAct(`${environmentId}:${crewId}`, snapshot, commands);
  const fromMain = useCrewRunFrom(environmentId);
  // A new crew the page holds has no files on the Mate to read until Create crew writes them.
  const editorCommands = useCrewCommand(environmentId, mate?.tint, crewId, held === null);
  const home = useCrewHome(editorCommands);
  const pools = useCrewPools(environmentId);
  const appId = useMateAppId(environmentId);
  const putBack = useTaskPutBack(appId);
  // Put back on the task up next is on its way: the line's presses wait.
  const [puttingBack, setPuttingBack] = useState(false);
  const run = snapshot?.run ?? null;
  const runTask = useCrewRunTask(environmentId, run);
  // At its task it stands here as its card in the chat draws it.
  const atTask = useCrewRunSheet({ environmentId, crewId }, NOTHING_TO_CLOSE);
  // What a crewmate held by its agent's usage limit can go on with: whether its run waits on you.
  const openLogins = useCrewOpenLogins(environmentId);
  const [failure, setFailure] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (inView) cardRef.current?.scrollIntoView({ block: "nearest" });
  }, [inView]);
  // The card of the task its run works, in the conversation the run reports to.
  const taskCard = run === null ? null : crewTaskCardOf(run);
  const showTask = useShowCrewTask(environmentId);
  const openWork = useOpenCrewWork(environmentId, appId);
  // A Needs you row of this crew's asked for its task's card: shown once the crew is read, then
  // the ask is spent.
  useEffect(() => {
    if (!showsTask || snapshot === null) return;
    if (taskCard !== null) showTask(taskCard);
    setView(null);
  }, [setView, showTask, showsTask, snapshot, taskCard]);
  const mateName = mate?.name ?? "the Mate";
  const created = crew !== null;
  // A start still on its way holds the crew's task as its run will: the crew is at work on it.
  const starting = snapshot?.starting;
  const atWork = crewRunActive(run) || starting !== undefined;
  const devHostNames = devHosts.map((host) => host.host);
  // Where its builders can work; `null` while the project's dev pools are still read: the tab's
  // one gate, so nothing that places a builder (Create, a seat's pick) is written from unread pools.
  const places =
    pools === undefined
      ? null
      : {
          devHosts: devHostNames,
          databaseHosts: devHosts.flatMap((host) => (host.database === true ? [host.host] : [])),
          pools,
        };
  // An empty crew seats nobody: nobody to place.
  const emptyHome: CrewDefinition = {
    ...crewFromTemplate({
      template: "empty",
      crew: crewId,
      devHosts: devHostNames,
      ...(mate?.tint === undefined ? {} : { mateTint: mate.tint }),
    }),
    name: CREW_WORDS.unnamed,
  };
  const kind = crewCardKind({
    made: created,
    held: held !== null,
    seated: (home.definition?.members.length ?? 0) > 0,
  });
  const fresh = kind === "held" && held !== null;
  // A new crew the page holds starts with nobody and no name: its field asks for one.
  const definition = fresh
    ? (held.definition ?? { ...emptyHome, name: "" })
    : (home.definition ?? emptyHome);
  // Until its files are read a standing crew is called what the Mate calls it.
  const crewName = fresh || home.definition ? definition.name : (snapshot?.crew?.name ?? "");
  /**
   * Writes `next`'s files among `paths`: into the page's own state for a new crew it holds; for a
   * standing crew only once its files are read (`useCrewHome`'s save says which it writes), with
   * `then` pressed by the Mate in the same job.
   */
  const save = async (
    next: CrewDefinition,
    paths: ReadonlyArray<string>,
    then: Parameters<typeof commands.sendAll>[0] = [],
    origin?: string,
  ) => {
    if (fresh) {
      held.onChange(next);
      return true;
    }
    if (!home.read) {
      setFailure(CREW_WORDS.homeReading);
      return false;
    }
    return home.save(next, paths, then, origin);
  };

  // A view that changes the crew opens only for one who may change what it changes.
  const viewLock = (view: CrewTabView) =>
    view.handle !== null ? access.crewmate(view.handle) : access.crew;
  const permitted = asked === null || viewLock(asked) !== null ? null : asked;
  // Its page is drawn from the crew's files, or from the crew's feed until they are read: one that
  // neither knows is gone once they are read, and the crew stands in its place, never a new one's page.
  const viewKnown =
    permitted === null ||
    permitted.handle === null ||
    definition.members.some((member) => member.handle === permitted.handle) ||
    (created && snapshot?.crewmates.some((row) => row.handle === permitted.handle) === true);
  const view = viewKnown || !home.read ? permitted : null;
  const changeLock = access.crew;
  const locked = changeLock !== null;
  const busy =
    !current || commands.pending || editorCommands.pending || puttingBack || access.reading;

  const standing = new Set(snapshot?.crewmates.map((row) => row.handle));
  const tints = crewTints(definition.members, mate?.tint);
  // Whose turn runs: a piece waiting in review spins nobody, nor does a frame that is not current.
  const working = crewFacesAtWork({ snapshot, view: crew, current, relayed });
  const seats = crewCardSeats({
    crewmates: created && snapshot !== null ? snapshot.crewmates : [],
    members: definition.members.map((member) => ({
      handle: member.handle,
      displayName: member.displayName,
      kind: member.kind,
      tint: member.tint ?? tints.get(member.handle) ?? "slate",
    })),
    working,
    asks:
      created && snapshot !== null
        ? crewAsking(snapshot.attention, snapshot.crewmates)
        : NOBODY_ASKS,
  });
  // Who goes from the Mate with this crew, or with their removal from it: no other crew seats them.
  const onlyHere = crewmatesOnlyHere(
    seats.map((seat) => seat.handle),
    elsewhere,
  );
  // What a removal drops: the crew's work not landed, named by its question and dropped by its press.
  const crewDrops =
    created && snapshot !== null
      ? crewWorkDroppedWithCrew(snapshot.crewmates, snapshot.board.tasks, snapshot.attention)
      : [];
  // Asked to be removed, the crew stands as shown: its question is on its line.
  const editing = !created || mode === "editing";
  const line = crewTabLine({
    mode: created ? mode : "new",
    seats,
    atWork,
    upNext: snapshot?.upNext === undefined ? undefined : (snapshot.upNext.task ?? null),
    upNextGoes: snapshot?.upNext?.key !== undefined,
    copies: crewCopies(created && snapshot !== null ? snapshot.crewmates : []),
    crewId,
    needs: created && snapshot !== null ? snapshot.attention : [],
    crewmates: created && snapshot !== null ? snapshot.crewmates : [],
    leaving: onlyHere.map((handle) => seats.find((seat) => seat.handle === handle)?.name ?? handle),
    drops: crewDrops,
    placesUnread: places === null,
  });
  const hasLead = seats.some((seat) => seat.kind === "lead");
  // The Mate's crewmates, from every crew: a ghost seat offers those this crew does not seat yet.
  // `null` until the files are read: a ghost seat then offers someone new only.
  const mateCrewmates = useMateCrewmates(environmentId, crewmatesFrom);
  const candidates =
    mateCrewmates === null
      ? []
      : crewSeatCandidates(
          mateCrewmates,
          definition.members.map((member) => member.handle),
        );

  const logins = seats.map(
    (seat) =>
      snapshot?.crewmates.find((row) => row.handle === seat.handle)?.login.id ??
      definition.members.find((member) => member.handle === seat.handle)?.login ??
      CREW_DEFAULT_LOGIN,
  );
  const meter = created ? cost.meter : crewMetered(logins, providers);

  /**
   * Create crew: its whole home, each builder placed, written as a new crew the Mate names, then
   * the Mate applies it under that name; a crew home written before (one the Mate proposed) is
   * written and applied where it is.
   */
  const create = async (name: string) => {
    // Its press holds until the places are read (`placesUnread`).
    if (places === null) return;
    setFailure(null);
    // Said on its press from now until the crew stands and its card sets up; a refusal frees it.
    setCreating(true);
    const placed = withBuildersPlaced(
      { ...definition, name: name.trim() === "" ? crewNameFor(otherNames) : name.trim() },
      places,
    );
    const files = { files: renderCrewHome(placed) };
    if (!fresh) {
      const saved = await home.save(
        placed,
        files.files.map((file) => file.path),
        [{ _tag: "apply" }],
        CREW_ORIGIN.run,
      );
      if (!saved) setCreating(false);
      return;
    }
    const made = await commands.createCrew(files, CREW_ORIGIN.run);
    if (made === null) return setCreating(false);
    held.onCreated(made);
  };

  /**
   * Cancel: a new crew the page holds simply goes; one whose home is written on the Mate and was
   * never made goes with its home (Remove crew, which the Mate takes for a crew never made).
   */
  const cancel = async () => {
    setFailure(null);
    if (fresh) return onGone();
    if ((await commands.send({ _tag: "removeCrew" }, CREW_ORIGIN.run)) === null) return;
    if (several) onGone();
    else await home.reload();
  };

  const rename = async (name: string) => {
    await save(
      { ...definition, name },
      [CREW_HOME_FILE],
      created ? [{ _tag: "apply" }] : [],
      CREW_ORIGIN.run,
    );
  };

  /**
   * *Lead asks before building*, the crew's own setting: written to its home as its name is (on
   * is `leadAsksFirst: true`, off leaves it out), then applied; the Mate's next run reads it.
   */
  const setAsksFirst = async (on: boolean) => {
    const { leadAsksFirst: _was, ...rest } = definition;
    await save(
      on ? { ...rest, leadAsksFirst: true } : rest,
      [CREW_HOME_FILE],
      created ? [{ _tag: "apply" }] : [],
      CREW_ORIGIN.run,
    );
  };

  const leaving = {
    commands,
    drops: crewDrops,
    mateName,
    nameOf: (handle: string) => seats.find((row) => row.handle === handle)?.name ?? handle,
  };

  /**
   * Remove crew, answered on its line: the crew and its home go, its crewmates stay the Mate's. One
   * with a Board task up next is not removed: the line offers its Put back, and the Mate refuses.
   */
  const removeCrew = async () => {
    const removed = await removeCrewAsking(
      { ...leaving, origin: CREW_ORIGIN.run },
      snapshot?.crewmates ?? [],
    );
    if (removed === "failed") return;
    if (removed === "kept") return onMode("shown");
    onMode("shown");
    if (several) onGone();
    else await home.reload();
  };

  /** A ghost seat's pick: one of the Mate's crewmates sits in `seat` at once. */
  const seat = async (kind: CrewMemberKind, handle: string) => {
    const from = mateCrewmates?.find((crewmate) => crewmate.handle === handle);
    // Its pick holds until the places are read, as Create does.
    if (from === undefined || places === null) return;
    setFailure(null);
    const spec = crewmateSeated(from, kind, places);
    const lock = access.login(spec.login ?? CREW_DEFAULT_LOGIN);
    if (lock !== null) return setFailure(crewLockWords(lock.ownership));
    const next = withSharedDatabase(withMember(definition, null, spec), places.databaseHosts);
    const command = crewmateSaveCommand({
      handle: spec.handle,
      onRoster: false,
      crewApplied: created,
      fresh: false,
    });
    await save(next, [CREW_HOME_FILE, crewJobFile(spec.handle)], command === null ? [] : [command]);
  };

  /**
   * A crewmate taken off (PRD §5.6): one the crew home lists but the crew lacks leaves the home; a
   * copy whose work all went in goes with it; work not in the Mate's code goes only where a question
   * named it, and the Mate refuses what none did. Its page's Remove always asks; a remove mark on the
   * edited card asks only where work goes with the crewmate, or no other crew seats it, since its
   * name, face and persona go from the Mate with its last seat.
   */
  const remove = async (handle: string, from: "page" | "card") => {
    const name = seats.find((row) => row.handle === handle)?.name ?? "";
    const last = onlyHere.includes(handle);
    // Its work not finished goes with it: the removal names it and asks, from any press. A copy
    // nobody can read has its own question, which names its commits too.
    const drops = crewDrops.filter((drop) => drop.copy.handle === handle);
    const unread = drops.some((drop) => drop.unread === true);
    const work = drops.filter((drop) => drop.kind === "piece").map((drop) => drop.name);
    const unlanded = !unread && drops.some((drop) => drop.kind === "copy");
    const confirm = crewRemoveQuestion({ name, work, unlanded, mateName, last, from });
    if (
      confirm !== null &&
      !(await askConfirm({
        title: confirm,
        confirm: "Remove",
        tone: work.length > 0 || unlanded ? "destructive" : "primary",
      }))
    )
      return;
    if (!created || !standing.has(handle)) {
      const saved = await save(
        { ...definition, members: definition.members.filter((member) => member.handle !== handle) },
        [CREW_HOME_FILE],
      );
      if (saved) setView(null);
      return;
    }
    const removed = await removeCrewmateAsking(
      { ...leaving, origin: CREW_ORIGIN.crewmate(handle) },
      handle,
      snapshot?.crewmates.find((row) => row.handle === handle),
    );
    if (removed) setView(null);
  };

  const { giving: give, newTask } = useCrewGiving({
    environmentId,
    crewId,
    crewName,
    meter,
    hasLead,
    mateName,
    landing: snapshot?.landing,
    onAskMate,
    onFailure: setFailure,
  });

  /** Start on what its lead planned: a run with no task of its own, reporting to the Mate's chat. */
  const startPlanned = () => {
    setFailure(null);
    void commands.send(
      {
        _tag: "start",
        ...crewStartOptions(meter, hasLead),
        ...(fromMain === undefined ? {} : { from: fromMain }),
      },
      CREW_ORIGIN.run,
    );
  };

  // Put back on the task up next: the Board task goes back at HQ, whose word has the Mate's crew
  // let go of it; HQ's refusal is said on the line. It waits while the Board cannot be written yet.
  const upNextTask = snapshot?.upNext?.from?.task;
  const upNextKey = snapshot?.upNext?.key;
  const putUpNextBack = async (taskId: string) => {
    if (putBack === null) return;
    setFailure(null);
    setPuttingBack(true);
    try {
      const refused = await putBack(taskId);
      if (refused !== null) setFailure(refused);
    } finally {
      setPuttingBack(false);
    }
  };

  /** Ask <Mate> to fix it: the builder whose copy failed, and why, go to the Mate. */
  const askFix = () => {
    if (line.kind !== "setup-failed") return;
    const row = snapshot?.crewmates.find((crewmate) => crewmate.handle === line.handle);
    if (row === undefined) return;
    void onAskMate(crewFixCopyAsk(row.displayName, row.lane?.detail ?? null)).then(setFailure);
  };

  /** What waits on the reader opens where it is answered: a crewmate's conversation, or its page. */
  const onNeed: ComponentProps<typeof NeedPress>["onNeed"] = (opens) =>
    opens.kind === "conversation"
      ? void navigate({
          to: "/$environmentId/$threadId",
          params: buildThreadRouteParams(scopeThreadRef(environmentId, opens.thread)),
        })
      : setView({ kind: "crewmate", handle: opens.handle, crew: opens.crewId });
  // A crewmate's page says what of its crew waits on the reader at it, as the card's line does.
  const delivery =
    view?.handle == null || !created || snapshot === null
      ? null
      : crewDeliveryFix(snapshot, view.handle, view.deliveryId, mateName, clock);
  const fix = crewRunLock(access) === null ? delivery?.action : null;
  const pageNeed =
    view?.handle == null || !created || snapshot === null
      ? null
      : crewmateNeed(
          { crewId, needs: snapshot.attention, crewmates: snapshot.crewmates },
          view.handle,
        );

  // Its agent refused its piece on what it runs on: its page says why, by the picker that fixes it.
  const pageRefused =
    view?.handle == null || !created || snapshot === null
      ? null
      : (snapshot.attention
          .map((row) => (row.handle === view.handle ? crewAgentRefusal(row) : null))
          .find((reason) => reason !== null) ?? null);

  useCrewLandingRead(environmentId, snapshot?.crewId, snapshot?.landing?.refusal ?? null);

  if (view !== null) {
    if (!viewKnown) return null;
    return (
      <section className="flex min-h-0 flex-1 flex-col overflow-y-auto" data-zerops-crew>
        <div
          className={cn(
            "flex flex-1 flex-col",
            moved === "forward" && "motion-safe:animate-crew-view-forward",
          )}
          data-crew-screen={`crewmate:${view.handle ?? "new"}`}
        >
          <CrewmateJob
            applied={standing}
            commands={editorCommands}
            crewApplied={created}
            crewName={crewName.trim() === "" ? null : crewName}
            definition={definition}
            devHosts={devHosts}
            crewmates={created && snapshot !== null ? snapshot.crewmates : []}
            environmentId={environmentId}
            need={
              delivery !== null ? (
                <Failure
                  action={
                    fix == null ? null : (
                      <Button
                        disabled={busy || crewAct.pressing !== null}
                        onClick={() => crewAct.press(fix.command)}
                        size="sm"
                        variant="ghost"
                      >
                        {crewAct.pressing?.key === crewCommandKey(fix.command)
                          ? crewAct.pressing.word
                          : fix.label}
                      </Button>
                    )
                  }
                  cause={delivery.words}
                  size="line"
                >
                  {commands.errorAt(null)}
                </Failure>
              ) : view.deliveryId === undefined && pageNeed?.opens.kind === "conversation" ? (
                <NeedPress need={pageNeed} onNeed={onNeed} pushed={false} />
              ) : null
            }
            refused={pageRefused}
            key={view.handle ?? `new:${view.seat ?? "writer"}`}
            mateCrewmates={mateCrewmates ?? []}
            mateTint={mate?.tint}
            onBack={() => setView(null)}
            // Added, it stands in its crew's card: the page that made it is done.
            onOpened={() => setView(null)}
            onRemove={(handle) => void remove(handle, "page")}
            pools={pools}
            providers={providers}
            save={save}
            saveLock={(login) => viewLock(view) ?? access.login(login)}
            target={{ handle: view.handle, seat: view.seat ?? "writer" }}
          />
        </div>
      </section>
    );
  }

  // Why this viewer may not change the crew, with the one way out where there is one.
  const lockRow =
    changeLock === null
      ? null
      : {
          words: crewLockWords(changeLock.ownership),
          press:
            changeLock.ownership === "reads-along" ? null : (
              <Button onClick={() => onSignIn(changeLock)} size="sm" variant="secondary">
                {CREW_LOCK_ACTION}
              </Button>
            ),
          icon: <LockIcon aria-hidden="true" />,
        };

  // A crew not made, nobody seated in its home and not one the page holds: no crew yet, where the
  // Mate has no other, saying what a crew is for, or why this viewer may not make one; beside
  // others it is nothing to show.
  if (kind === "none") {
    if (several) return null;
    return (
      <PanelEmpty
        action={lockRow === null ? firstPress : lockRow.press}
        mark={<UsersIcon />}
        title={CREW_WORDS.noCrew}
      >
        {lockRow === null ? CREW_WORDS.noCrewLine : lockRow.words}
      </PanelEmpty>
    );
  }

  // The run as its card reads it, for this reader: its count, and what it waits on them for.
  const runStanding =
    atWork && snapshot !== null
      ? crewRunStanding(
          {
            snapshot,
            mateName,
            nowMs: 0,
            clock,
            working,
            meter: cost.meter,
            plan: cost.plan,
            acts: crewRunLock(access) === null,
            canFix: (need) => crewNeedFixable(need, snapshot, mateName, openLogins),
          },
          run,
        )
      : null;
  const lastError =
    failure ??
    commands.errorAt(CREW_ORIGIN.run) ??
    // A write's presses (Create, rename, a setting) answer on the editor's own requests.
    editorCommands.errorAt(CREW_ORIGIN.run) ??
    (snapshot?.lastError == null ? null : crewNamingTheMate(snapshot.lastError, mateName));
  /** A crewmate's face beside its piece; `null` for one gone from the crew. */
  const faceOf = (handle: string): CrewPlanned["pieces"][number]["face"] | null => {
    const crewmate = snapshot?.crewmates.find((each) => each.handle === handle);
    if (crewmate === undefined) return null;
    const tint = MATE_TINT_IDS.find((id) => id === crewmate.tint) ?? MATE_TINT_IDS[0];
    return { tint, shape: MATE_SHAPE_OF_TINT[tint], name: crewmate.displayName };
  };
  const pressing = busy || give.giving !== null || (upNextTask !== undefined && putBack === null);
  // A plan its lead asks about first waits on the line's own press (`need`) until it is accepted.
  const planned = (snapshot === null ? [] : crewPlannedPieces(snapshot)).flatMap((piece) => {
    const face = piece.state === "queued" ? faceOf(piece.owner) : null;
    return face === null ? [] : [{ taskId: piece.id, title: piece.title, face }];
  });

  const left = (snapshot === null ? [] : crewLeftPieces(snapshot)).flatMap((piece) => {
    const face = faceOf(piece.owner);
    return face === null
      ? []
      : [{ taskId: piece.id, title: piece.title, handle: piece.owner, face }];
  });
  const sendLeft = (command: Parameters<typeof commands.send>[0]) => {
    setFailure(null);
    void commands.send(command, CREW_ORIGIN.run);
  };

  /** A ghost seat's menu: the Mate's crewmates not in this crew, then someone new. */
  const seatMenu = (kind: CrewMemberKind) => (
    <MenuPopup align="start" width="sm">
      {candidates.map((crewmate) => (
        <MenuItem
          disabled={places === null}
          key={crewmate.handle}
          onClick={() => void seat(kind, crewmate.handle)}
        >
          <MateFace
            size={20}
            state="idle"
            tint={crewmate.tint ?? tints.get(crewmate.handle) ?? "slate"}
          />
          {crewmate.displayName}
        </MenuItem>
      ))}
      {candidates.length === 0 ? null : <MenuSeparator />}
      <MenuItem
        onClick={() => setView({ kind: "crewmate", handle: null, seat: kind, crew: crewId })}
      >
        <PlusIcon aria-hidden="true" />
        {CREW_WORDS.newCrewmate}
      </MenuItem>
    </MenuPopup>
  );

  const section = (
    <div
      className={moved === "back" ? "motion-safe:animate-crew-view-back" : undefined}
      data-crew-id={crewId}
      data-crew-screen="crew"
      data-zerops-crew
      ref={cardRef}
    >
      <CrewSection
        error={lastError}
        ghostMenu={locked ? undefined : seatMenu}
        line={line}
        lineUp={crewLineUp({ seats, you: reader, editing, size: 44 })}
        atTask={atTask.read}
        planned={
          planned.length === 0
            ? null
            : {
                pieces: planned,
                start:
                  changeLock !== null ||
                  crewRunLock(access) !== null ||
                  snapshot?.upNext !== undefined ||
                  give.held !== null
                    ? null
                    : { pending: pressing || line.kind === "setup", onStart: startPlanned },
                words: crewPlannedWords({
                  lock: changeLock?.ownership ?? null,
                  owner: reader?.colleague === true ? reader.name : null,
                  upNext: snapshot?.upNext !== undefined,
                  held: give.held?.words ?? null,
                }),
              }
        }
        left={
          left.length === 0
            ? null
            : {
                pieces: left,
                acts:
                  changeLock !== null || crewRunLock(access) !== null
                    ? null
                    : {
                        pending: pressing,
                        onContinue: (taskId) => {
                          const piece = left.find((each) => each.taskId === taskId);
                          if (piece === undefined) return;
                          sendLeft({
                            _tag: "message",
                            handle: piece.handle,
                            text: CREW_CARRY_ON_MESSAGE,
                            attachments: [],
                          });
                        },
                        onDrop: (taskId) => sendLeft({ _tag: "discard", taskId }),
                      },
              }
        }
        lock={lockRow}
        runsOn={crewRunsOnMarks(snapshot?.crewmates ?? [], providers ?? [])}
        removable={
          created
            ? crewRemovable({
                atWork,
                upNext: snapshot?.upNext === undefined ? undefined : (snapshot.upNext.task ?? null),
                upNextGoes: upNextKey !== undefined,
              })
            : null
        }
        name={crewName}
        onFace={
          locked ? undefined : (handle) => setView({ kind: "crewmate", handle, crew: crewId })
        }
        onName={(name) => void rename(name)}
        onRemoveFace={locked ? undefined : (handle) => void remove(handle, "card")}
        presses={{
          busy: pressing,
          mateName,
          give,
          work:
            line.kind === "work"
              ? {
                  title: firstLineWords(runTask?.title ?? snapshot?.crew?.briefTitle ?? "") ?? "",
                  need: runStanding?.waits == null ? null : crewWaitLine(runStanding.waits),
                  // What a start waits on its Mate for.
                  waits:
                    starting?.held?.[0] === undefined
                      ? null
                      : crewNamingTheMate(starting.held[0].text, mateName),
                  // The work itself, as its row in the app bar's cards opens it.
                  onOpen:
                    run === null || !crewRunActive(run)
                      ? null
                      : () =>
                          openWork(
                            crewRunOpen(crewId, {
                              draft: run.draft?.number ?? null,
                              taskId: run.from?.task ?? null,
                            }),
                          ),
                  // Its task's card where it stands; a run that names no conversation is words.
                  onAnswer: taskCard === null ? null : () => showTask(taskCard),
                }
              : null,
          takesOff:
            upNextTask !== undefined
              ? {
                  label: TAKEN_TASK_PRESSES.release,
                  name: TAKEN_TASK_PRESSES.releaseName,
                  press: () => void putUpNextBack(upNextTask),
                }
              : upNextKey === undefined
                ? null
                : {
                    label: CREW_TASK_WORDS.dontStart,
                    name: CREW_TASK_WORDS.dontStart,
                    press: () => sendLeft({ _tag: "dropUpNext", key: upNextKey }),
                  },
          onFix: askFix,
          onNeed,
          onEdit: () => onMode("editing"),
          onDone: () => onMode("shown"),
          onRemoveCrew: () => onMode("removing"),
          onRemove: () => void removeCrew(),
          onKeep: () => onMode("shown"),
          onCreate: (name) => void create(name),
          creating,
          onCancel: () => void cancel(),
          asksFirst: {
            ...crewAsksFirst(definition, hasLead),
            onChange: (on) => void setAsksFirst(on),
          },
        }}
      />
      {newTask === null ? null : <NewBoardTaskDialog {...newTask} />}
      {atTask.dialog}
    </div>
  );
  return alone ? (
    <PanelPageBody>
      {section}
      {foot}
    </PanelPageBody>
  ) : (
    section
  );
}
