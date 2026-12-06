/**
 * One of the Crew tab's crews: the crew (`CrewSection`) or, in place of the crews, one of its
 * crewmates (`CrewmateJob`; the panel's `useCrewView`: a crewmate's menu on the conversation's line
 * asks for one too), and the commands and confirmations behind every press, all at this crew.
 *
 * The crew is its crew home as written until it stands, then the standing crew with anyone the
 * home lists that it lacks. Its slot follows `crewSetupStep`: *Create crew* writes each builder
 * onto its place and applies the home; the set-up's steps follow its copies; *Give it a task*
 * hands it a Board task (`useCrewGive`); while it works, that task and its meter; while its task
 * waits for the Mate's other crew, that task, Up next, and Put back (`useTaskPutBack`), which
 * returns it to the Board and drops it. A "+" seat offers the Mate's crewmates from
 * its other crews first. *Remove crew* asks in place, dimming whoever sits only here.
 *
 * Nothing that runs or changes the crew is offered to a viewer who may not run the logins it
 * reaches (`crewAccess`, D6): the seats stand without their "+", and the slot says why, with the
 * one way out.
 */
import {
  crewMetered,
  crewShowsMoney,
  crewShowsPlan,
} from "@t3tools/client-runtime/zerops/crew/crewMeter";
import type {
  CrewAccess,
  CrewLock,
  CrewLoginLock,
} from "@t3tools/client-runtime/zerops/crew/crewAccess";
import {
  crewRunActive,
  crewRunStanding,
} from "@t3tools/client-runtime/zerops/crew/crewRunStanding";
import { crewSetupStep } from "@t3tools/client-runtime/zerops/crew/crewSetupStep";
import { crewSeatCandidates } from "@t3tools/client-runtime/zerops/crew/crews";
import { crewmatesOfMate } from "@t3tools/client-runtime/data";
import { crewStartOf } from "@t3tools/client-runtime/zerops/crew/crewValues";
import type { ProcessPress } from "@t3tools/client-runtime/zerops/work/processSteps";
import {
  CREW_LOCK_ACTION,
  CREW_WORDS,
  CREWMATE_WORDS,
  crewFixCopyAsk,
  crewLockWords,
  crewNamingTheMate,
  crewRemoveConfirm,
  crewRemoveUnlandedConfirm,
} from "@t3tools/client-runtime/zerops/crew/phrases";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import type { CrewView } from "@t3tools/client-runtime/zerops/projections/crew";
import type {
  CrewMemberKind,
  CrewSnapshot,
  EnvironmentId,
  ServerProvider,
} from "@t3tools/contracts";
import type { MateShapeId, MateTintId } from "@t3tools/shared/brand";
import {
  CREW_HOME_FILE,
  renderCrewHome,
  withBuildersPlaced,
  type CrewDefinition,
} from "@t3tools/shared/crewHome";
import { crewFromTemplate } from "@t3tools/shared/crewTemplates";
import { useNavigate } from "@tanstack/react-router";
import { LockIcon } from "lucide-react";
import { useState } from "react";

import { useClientSettings } from "../../../hooks/useSettings";

import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { buildThreadRouteParams } from "../../../threadRoutes";

import { requestConfirmDialog } from "../../../confirmDialog";
import type { CrewTabView } from "../../../zerops/crew/crewTab";
import { useCrewValues } from "../../../zerops/crew/crewValues";
import { useCrewCommand } from "../../../zerops/crew/useCrewCommand";
import { useCrewGive } from "../../../zerops/crew/useCrewGive";
import { useCrewHome } from "../../../zerops/crew/useCrewHome";
import type { CrewMeterRead } from "../../../zerops/crew/useCrewMeter";
import { useCrewPools } from "../../../zerops/crew/useCrewPools";
import { useCrewRunTask } from "../../../zerops/crew/useCrewRunTask";
import { useTaskPutBack } from "../../../zerops/crew/useTaskPutBack";
import { useMateAppId } from "../../../zerops/useTaskSession";
import { Button } from "../../ui/button";
import { crewDevHosts } from "./CrewEditors.logic";
import { CREW_ORIGIN } from "./CrewRows.logic";
import type { CrewSeatsReader } from "./CrewSeats";
import { ProcessBlock } from "../process/ProcessBlock";
import {
  CREW_DEFAULT_LOGIN,
  crewCopiesStand,
  crewProcessReader,
  crewSeatOpens,
  crewSeatsOf,
  crewSetupProcess,
} from "./CrewSeats.logic";
import { CrewGiveMenu, CrewSection } from "./CrewSection";
import { CrewmateJob } from "./CrewmateJob";

interface CrewSectionHostProps {
  readonly environmentId: EnvironmentId;
  /** The crew this host draws and every press reaches. */
  readonly crewId: string;
  readonly snapshot: CrewSnapshot;
  /** `null` while no crew stands. */
  readonly view: CrewView<EnvironmentThreadShell> | null;
  /** The snapshot is current: a press acts on what is shown. */
  readonly current: boolean;
  /** The Mate who lives here: Fen, in its face. */
  readonly mate:
    | { readonly name: string; readonly tint: MateTintId; readonly shape?: MateShapeId }
    | undefined;
  /** The person, who reviews while no crewmate does. */
  readonly reader: CrewSeatsReader | null;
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
  /** The crewmate shown in place of the crews, when it is this crew's; `null` draws the crew. */
  readonly tabView: CrewTabView | null;
  readonly setView: (view: CrewTabView | null) => void;
  /** The Mate has more than this crew: Discard and Remove take this one's home away. */
  readonly several: boolean;
  /** Just added by New crew: its name opens edited in place. */
  readonly naming: boolean;
  /** Handles seated in the Mate's other crews: they stay when this crew goes. */
  readonly elsewhere: ReadonlySet<string>;
  /** Remove crew asks in place, until Keep it or the removal. */
  readonly removing: boolean;
  readonly onRemoving: (asks: boolean) => void;
  /** The crew went: removed, or discarded before it stood. */
  readonly onGone: () => void;
}

export function CrewSectionHost({
  environmentId,
  crewId,
  snapshot,
  view: crew,
  current,
  mate,
  reader,
  onAskMate,
  providers,
  access,
  onSignIn,
  cost,
  tabView: asked,
  setView,
  several,
  naming,
  elsewhere,
  removing,
  onRemoving,
  onGone,
}: CrewSectionHostProps) {
  const navigate = useNavigate();
  const commands = useCrewCommand(environmentId, mate?.tint, crewId);
  const editorCommands = useCrewCommand(environmentId, mate?.tint, crewId);
  const home = useCrewHome(editorCommands);
  const pools = useCrewPools(environmentId);
  const give = useCrewGive(environmentId, crewId, commands);
  const appId = useMateAppId(environmentId);
  const putBack = useTaskPutBack(environmentId, appId);
  // Put back on the task up next is on its way: the slot's presses wait.
  const [puttingBack, setPuttingBack] = useState(false);
  const runTask = useCrewRunTask(environmentId, snapshot.run);
  const [failure, setFailure] = useState<string | null>(null);
  // The press Give it a task's menu opened from; `null` while it is closed.
  const [giveFrom, setGiveFrom] = useState<Element | null>(null);
  // The moment the set-up is read at: it shows no wait, so the tab's opening is enough.
  const [now] = useState(() => Date.now());
  const timestampFormat = useClientSettings((s) => s.timestampFormat);
  const mateName = mate?.name ?? "the Mate";
  const created = crew !== null;
  const run = snapshot.run;
  const atWork = crewRunActive(run);
  const devHosts = crewDevHosts(snapshot);
  const places = {
    devHosts: devHosts.map((host) => host.host),
    databaseHosts: devHosts.flatMap((host) => (host.database === true ? [host.host] : [])),
    pools: pools ?? [],
  };
  const emptyHome: CrewDefinition = {
    ...crewFromTemplate({
      template: "empty",
      crew: crewId,
      ...places,
      ...(mate?.tint === undefined ? {} : { mateTint: mate.tint }),
    }),
    name: CREW_WORDS.unnamed,
  };
  const definition = home.definition ?? emptyHome;
  // A crew home not written yet is written whole; after that, only the files a change touches.
  const save = (next: CrewDefinition, paths: ReadonlyArray<string>) =>
    home.save(
      next,
      home.definition === null ? renderCrewHome(next).map((file) => file.path) : paths,
    );

  // A view that changes the crew opens only for one who may change what it changes.
  const viewLock = (view: CrewTabView): CrewLock | null =>
    view.handle !== null ? access.crewmate(view.handle) : access.crew;
  const view = asked === null || viewLock(asked) !== null ? null : asked;
  const changeLock = access.crew;
  const busy =
    !current || commands.pending || editorCommands.pending || puttingBack || access.reading;

  // Who sits where: the standing crew, then anyone its home lists that it lacks.
  const standing = new Set(snapshot.crewmates.map((row) => row.handle));
  const seats = crewSeatsOf({
    crewmates: created ? snapshot.crewmates : [],
    members: definition.members,
    mateTint: mate?.tint,
    providers,
    atWork,
  });
  const hasLead = seats.some((seat) => seat.kind === "lead");
  const locked = changeLock !== null;
  const setup = crewSetupProcess({
    name: definition.name,
    createdAt: snapshot.crew?.createdAt,
    crewmates: snapshot.crewmates,
    mate: { id: environmentId, name: mateName, tint: mate?.tint ?? "slate", shape: mate?.shape },
    // The crew runs on one person's sign-ins: only they could have created it.
    by:
      reader === null || locked
        ? undefined
        : { id: reader.id, name: reader.name, picture: reader.picture },
    next: "task",
  });
  const step = crewSetupStep({
    created,
    seats,
    atWork,
    ready: crewCopiesStand(snapshot.crewmates),
    ...(snapshot.upNext === undefined ? {} : { upNext: snapshot.upNext.task ?? null }),
  });
  // The Mate's crewmates, from every crew: a "+" offers those this crew does not seat yet.
  // `null` until the files are read: a "+" then seats someone new only.
  const mateCrewmates = crewmatesOfMate(editorCommands.files);
  const candidates =
    mateCrewmates === null
      ? undefined
      : crewSeatCandidates(
          mateCrewmates,
          definition.members.map((member) => member.handle),
        ).map((crewmate) => ({
          handle: crewmate.handle,
          name: crewmate.displayName,
          tint: crewmate.tint ?? "slate",
        }));

  const logins = seats.map(
    (seat) =>
      snapshot.crewmates.find((row) => row.handle === seat.key)?.login.id ??
      definition.members.find((member) => member.handle === seat.key)?.login ??
      CREW_DEFAULT_LOGIN,
  );
  const meter = created ? cost.meter : crewMetered(logins, providers);
  const showsMoney = crewShowsMoney(meter);
  const [values, pick] = useCrewValues(environmentId, run);

  const create = async () => {
    setFailure(null);
    const placed = withBuildersPlaced(definition, places);
    const saved = placed === home.definition || (await save(placed, [CREW_HOME_FILE]));
    if (saved) await commands.send({ _tag: "apply" }, CREW_ORIGIN.run);
  };

  /**
   * Discard: a crew among others goes with its home, one never written simply goes; a Mate's only
   * crew goes back to nobody.
   */
  const discard = async () => {
    setFailure(null);
    if (several && home.definition === null) return onGone();
    if (several) {
      if ((await commands.send({ _tag: "removeCrew" }, CREW_ORIGIN.run)) !== null) onGone();
      return;
    }
    await save(
      emptyHome,
      renderCrewHome(emptyHome).map((file) => file.path),
    );
  };

  const rename = async (name: string) => {
    if (await save({ ...definition, name }, [CREW_HOME_FILE])) {
      if (created) await commands.send({ _tag: "apply" }, CREW_ORIGIN.run);
    }
  };

  /** Remove <crew>, answered in place: the crew and its home go, its crewmates stay the Mate's. */
  const removeCrew = async () => {
    if (!created && home.definition === null) return onGone();
    if ((await commands.send({ _tag: "removeCrew" }, CREW_ORIGIN.run)) === null) return;
    onRemoving(false);
    if (several) onGone();
    else await home.reload();
  };

  /**
   * Remove (PRD §5.6): one the crew home lists but the crew lacks leaves the home; a copy whose
   * work all went in goes with it; one with work not in the Mate's code is kept and the removal
   * refused, and only then is dropping that work offered.
   */
  const remove = async (handle: string) => {
    const name = seats.find((seat) => seat.key === handle)?.name ?? "";
    if (!(await requestConfirmDialog(crewRemoveConfirm(name)))) return;
    if (!created || !standing.has(handle)) {
      const saved = await save(
        { ...definition, members: definition.members.filter((member) => member.handle !== handle) },
        [CREW_HOME_FILE],
      );
      if (saved) setView(null);
      return;
    }
    const origin = CREW_ORIGIN.crewmate(handle);
    if (
      (await commands.send({ _tag: "removeCrewmate", handle, discardUnlanded: false }, origin)) !==
      null
    ) {
      setView(null);
      return;
    }
    if (commands.lastFailure()?.reason !== "unlanded-commits") return;
    const drop = await requestConfirmDialog(crewRemoveUnlandedConfirm(name, mateName), {
      variant: "destructive",
    });
    if (!drop) return;
    if (
      (await commands.send({ _tag: "removeCrewmate", handle, discardUnlanded: true }, origin)) !==
      null
    ) {
      setView(null);
    }
  };

  const giveTask = async (taskId: string) => {
    setFailure(null);
    const start = crewStartOf(values, {
      hasLead,
      showsMoney,
      showsPlan: crewShowsPlan(meter),
    });
    const given = await give.give(taskId, start);
    if (!given.given) setFailure(given.words ?? commands.error ?? null);
  };

  // Put back on the task up next: the Board task goes back at HQ, then this crew drops it. It
  // waits while the Mate's Board cannot be written yet.
  const upNextTask = snapshot.upNext?.from?.task;
  const putUpNextBack = async (taskId: string) => {
    if (putBack === null) return;
    setFailure(null);
    setPuttingBack(true);
    const failed = await putBack(taskId, crewId);
    setPuttingBack(false);
    if (failed !== null) setFailure(failed.words);
  };

  const askFix = (name: string, reason: string | null) => {
    void onAskMate(crewFixCopyAsk(name, reason)).then(setFailure);
  };

  if (view !== null) {
    const from =
      view.from === undefined
        ? undefined
        : mateCrewmates?.find((crewmate) => crewmate.handle === view.from);
    const shared = from !== undefined || (view.handle !== null && elsewhere.has(view.handle));
    return (
      <section className="flex flex-1 flex-col" data-zerops-crew>
        <div
          className="flex flex-1 flex-col motion-safe:animate-crew-view-forward"
          data-crew-screen={`crewmate:${view.handle ?? "new"}`}
        >
          <CrewmateJob
            applied={standing}
            commands={editorCommands}
            crewApplied={created}
            crewName={definition.name}
            definition={definition}
            devHosts={devHosts}
            jobLabel={shared ? CREWMATE_WORDS.jobIn(definition.name) : CREWMATE_WORDS.job}
            key={view.handle ?? `new:${view.seat ?? "writer"}:${view.from ?? ""}`}
            mateHandles={new Set(mateCrewmates?.map((crewmate) => crewmate.handle))}
            mateTint={mate?.tint}
            onBack={() => setView(null)}
            onOpened={(handle) => setView({ kind: "crewmate", handle, crew: crewId })}
            onRemove={(handle) => void remove(handle)}
            pools={pools}
            providers={providers}
            save={save}
            saveLock={(login) => viewLock(view) ?? access.login(login)}
            target={{ handle: view.handle, seat: view.seat ?? "writer", from }}
          />
        </div>
      </section>
    );
  }

  const slot = step.slot;
  // The set-up's presses, by what each does: Ask to fix and Rebuild name their builder, Give opens
  // the menu.
  const onSetupPress = (press: ProcessPress) => {
    if (press.act === "ask-to-fix") {
      const row = snapshot.crewmates.find((crewmate) => crewmate.handle === press.target);
      if (row !== undefined) askFix(row.displayName, row.lane?.detail ?? null);
    }
    if (press.act === "rebuild-copy" && press.target !== undefined) {
      void commands.send(
        { _tag: "rebuildCopy", handle: press.target },
        CREW_ORIGIN.crewmate(press.target),
      );
    }
    if (press.act === "give-task") setGiveFrom(document.activeElement);
  };
  const progress = atWork
    ? crewRunStanding(
        {
          snapshot,
          mateName,
          nowMs: 0,
          working: new Set<string>(),
          meter: cost.meter,
          acts: false,
          canFix: () => false,
        },
        run,
      ).progress
    : null;
  const lastError =
    failure ??
    commands.errorAt(CREW_ORIGIN.run) ??
    (snapshot.lastError === null ? null : crewNamingTheMate(snapshot.lastError, mateName));

  return (
    <section data-crew-id={crewId} data-zerops-crew>
      <div
        className="motion-safe:animate-crew-view-back"
        data-crew-screen="crew"
        data-crew-step={slot?.kind ?? "none"}
      >
        <CrewSection
          error={lastError}
          lock={
            changeLock === null
              ? null
              : {
                  words: crewLockWords(changeLock.ownership),
                  press:
                    changeLock.ownership === "reads-along" ? null : (
                      <Button onClick={() => onSignIn(changeLock)} size="md" variant="secondary">
                        {CREW_LOCK_ACTION}
                      </Button>
                    ),
                  icon: <LockIcon aria-hidden="true" />,
                }
          }
          menu={
            (!created && !several) || locked
              ? null
              : {
                  removable: step.removable,
                  onRename: (name) => void rename(name),
                  onRemove: () => onRemoving(true),
                }
          }
          name={definition.name}
          naming={naming}
          onAdd={
            locked
              ? undefined
              : (kind: CrewMemberKind) =>
                  setView({ kind: "crewmate", handle: null, seat: kind, crew: crewId })
          }
          candidates={candidates}
          onPick={
            locked
              ? undefined
              : (kind, handle) =>
                  setView({
                    kind: "crewmate",
                    handle: null,
                    seat: kind,
                    crew: crewId,
                    from: handle,
                  })
          }
          onSeat={(key) => {
            const seat = seats.find((row) => row.key === key);
            const opens =
              seat === undefined || !created
                ? ({ kind: "crewmate" } as const)
                : crewSeatOpens(seat, seats, snapshot.crewmates);
            if (opens.kind === "conversation") {
              void navigate({
                to: "/$environmentId/$threadId",
                params: buildThreadRouteParams(scopeThreadRef(environmentId, opens.threadId)),
              });
            } else if (!locked) setView({ kind: "crewmate", handle: key, crew: crewId });
          }}
          reader={reader}
          removal={
            removing
              ? {
                  busy,
                  onRemove: () => void removeCrew(),
                  onKeep: () => onRemoving(false),
                }
              : null
          }
          seats={
            removing ? seats.map((seat) => ({ ...seat, leaving: !elsewhere.has(seat.key) })) : seats
          }
          slot={
            locked || slot === null
              ? null
              : {
                  slot,
                  busy: busy || (upNextTask !== undefined && putBack === null),
                  onCreate: () => void create(),
                  onDiscard: () => void discard(),
                  onPutBack: upNextTask === undefined ? null : () => void putUpNextBack(upNextTask),
                  setup:
                    slot.kind === "setup" ? (
                      <>
                        <ProcessBlock
                          onPress={onSetupPress}
                          process={setup}
                          reader={crewProcessReader(reader, now, timestampFormat)}
                        />
                        <CrewGiveMenu
                          anchor={giveFrom}
                          onClose={() => setGiveFrom(null)}
                          onGive={(taskId) => {
                            setGiveFrom(null);
                            void giveTask(taskId);
                          }}
                          tasks={give.tasks}
                        />
                      </>
                    ) : null,
                  work:
                    slot.kind === "work"
                      ? {
                          title: runTask?.title ?? snapshot.crew?.briefTitle ?? null,
                          done: progress?.inCode ?? 0,
                          total: progress?.total ?? 0,
                        }
                      : null,
                }
          }
          values={
            // The values a task holds mean something once a lead and a builder sit.
            !hasLead || !seats.some((seat) => seat.kind === "writer")
              ? null
              : {
                  values,
                  showsMoney,
                  onPick: locked ? null : pick,
                }
          }
        />
      </div>
    </section>
  );
}
