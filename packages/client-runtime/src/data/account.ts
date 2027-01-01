/**
 * Where an app starts the data layer for its signed-in account: the organization's Zerops
 * navigation, supervised for as long as the app shows that organization. The app owns the store
 * (one per account) and stops the navigation when the organization or the account changes.
 *
 * @module data/account
 */
import type { CompareQuery, CompareResponse } from "@t3tools/shared/hqChanges";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";

import type { ZeropsUser } from "../zerops/api/account.ts";
import {
  HQ_KEPT_MS,
  hqNavigationLink,
  type HqKept,
  type HqMoveOffers,
  type HqOpened,
  type HqRoomAsk,
  type HqRoomListener,
  type HqRoomStepsListener,
  type HqRoomStepsSaid,
  type HqWire,
} from "./adapters/hq.ts";
import type { HqRoomMateHands, HqRoomPerson } from "@t3tools/shared/hqStream";

/** A design's room as a screen shows it: what its person says there, and who else is there. */
export interface DesignRoomShown {
  readonly say: (here: Readonly<Record<string, unknown>>) => void;
  /** Who else is there, and every Mate drawing there with its hands. */
  readonly hear: (listener: HqRoomListener) => () => void;
  /** The seat's drawing steps to the other seats, where HQ carries them; else nothing. */
  readonly saySteps: (steps: HqRoomStepsSaid) => void;
  /** The other seats' drawing steps, with the seat. */
  readonly hearSteps: (listener: HqRoomStepsListener) => () => void;
  readonly leave: () => void;
}
import { zeropsNavigationLink, type ZeropsWire } from "./adapters/zerops.ts";
import {
  detailScopeOf,
  type DetailDemand,
  type ReadAfresh,
  type ReadAfreshOptions,
} from "./demand.ts";
import { familySpec } from "./families/index.ts";
import { rereadOnAccessChangeEnds } from "./operations/accessChangeEnds.ts";
import type { RegisteredOperationKind } from "./operations/kind.ts";
import { holdStandingDemands } from "./operations/standing.ts";
import { holdMateComputers } from "./mateComputers.ts";
import { holdPlacedProjectRows } from "./placedRows.ts";
import { detailReadAnswer } from "./projections/detailRead.ts";
import { linkKeys } from "./model.ts";
import { streamOf } from "./reducer.ts";
import type { AccountStore } from "./store.ts";
import type { StreamFault } from "./streamMachine.ts";
import { superviseLink, type LinkSignal } from "./supervisor.ts";

interface RunningLink {
  /** The person's "try now", or a changed input a refusal was decided over. */
  readonly signal: (signal: LinkSignal) => void;
  /** A screen's hold on a detail while it is drawn; the release lets it go. */
  readonly demandDetail: (demand: DetailDemand) => () => void;
  /**
   * A detail changed (our own write), or a caller needs the owner's facts as they are now: it is
   * read again now, or on its next demand.
   */
  readonly revalidate: (demand: DetailDemand) => void;
  /** The read a `revalidate` still owes this detail, until a read begun after it has ended. */
  readonly owedRead: (demand: DetailDemand) => Promise<void> | null;
  /** The person's "try again" on one detail. */
  readonly retryDetail: (demand: DetailDemand) => void;
  /** Renew a held own row without reviving a refusal. */
  readonly renew: (demand: DetailDemand) => void;
  /**
   * The viewer's access may have changed: every scope is registered again now, on a new receiver,
   * and a link refused or waiting to retry tries at once.
   */
  readonly reread: () => void;
  /** The tab was hidden or shown: hidden, it follows no process (`DetailListing.follow`). */
  readonly visibility: (hidden: boolean) => void;
  /** Ends the demand: the link and its scopes pause, their facts stay. */
  readonly stop: () => void;
}

function startZeropsNavigation(options: {
  readonly orgId: string;
  readonly store: AccountStore;
  readonly wire: ZeropsWire;
  readonly repairSession: Effect.Effect<void, StreamFault>;
  readonly verifiedUser?: ZeropsUser | undefined;
  readonly hidden: boolean;
}): RunningLink {
  const { store } = options;
  // Subscription names only need to differ within one receiver.
  let subscriptions = 0;
  const link = zeropsNavigationLink({
    orgId: options.orgId,
    wire: options.wire,
    store,
    verifiedUser: options.verifiedUser,
    hidden: options.hidden,
    makeId: () => `subscription-${(subscriptions += 1)}`,
  });
  const supervisor = Effect.runSync(
    superviseLink({ ...link, store, repairSession: options.repairSession }),
  );
  const fiber = Effect.runFork(supervisor.run);
  return {
    signal: (signal) => void Effect.runFork(supervisor.signal(signal)),
    demandDetail: link.demandDetail,
    renew: link.renew,
    revalidate: link.revalidate,
    owedRead: link.owedRead,
    retryDetail: link.retryDetail,
    reread: () => {
      link.reread();
      Effect.runFork(supervisor.signal("input-changed"));
    },
    visibility: link.visibility,
    stop: () => {
      Effect.runSync(supervisor.release);
      Effect.runFork(Fiber.interrupt(fiber));
    },
  };
}

interface RunningHq extends Omit<
  RunningLink,
  "stop" | "revalidate" | "owedRead" | "renew" | "reread" | "visibility"
> {
  /** The same organization's HQ reached over a new wire: the next socket opens over it. */
  readonly rewire: (wire: HqWire) => void;
  /** Ends the link, its facts forgotten; what the next link to the organization may draw again. */
  readonly stop: () => HqKept | null;
  /** Asks HQ where a Mate may move, as the move opens. */
  readonly moveOffers: (projectId: string) => Promise<HqMoveOffers>;
  /** Asks HQ what lies between two commits; rejects with HQ's words for why it did not answer. */
  readonly compare: (ask: CompareAsk) => Promise<CompareResponse>;
  /** Tells HQ the reader saw these results of a Mate. */
  readonly seen: (projectId: string, resultIds: ReadonlyArray<string>) => void;
  /** Tells HQ a conversation open the page timed. */
  readonly opened: (open: HqOpened) => void;
  /** Asks HQ to read a held detail again; it stays live until the answer. */
  readonly askAgain: (demand: DetailDemand) => void;
  /** Shows a design's room (`HqRoomShown`): the person is there, and hears the others. */
  readonly room: (ask: HqRoomAsk) => DesignRoomShown;
  /** The person's access moved on these projects, or their membership alone: HQ reads again. */
  readonly accessChanged: (projects: ReadonlyArray<string>, membershipChanged?: boolean) => void;
  /** The person's again on an HQ detail, read whole; whether a read begun after it answered. */
  readonly readAfresh: (demand: DetailDemand, options: ReadAfreshOptions) => Promise<ReadAfresh>;
}

/** A comparison asked of an application's repository, by its name: git's `base..head`. */
export type CompareAsk = { readonly appId: string; readonly repo: string } & CompareQuery;

/**
 * The organization's HQ navigation over its wire: one socket, its scopes resumed from their
 * cursors across segments and attempts. A session HQ ended (`4401`) is forgotten by the wire, so
 * the next attempt enters HQ's door. Only an actual refusal stops recovery.
 */
function startHqNavigation(options: {
  readonly orgId: string;
  readonly store: AccountStore;
  readonly wire: HqWire;
  readonly kept?: HqKept | undefined;
}): RunningHq {
  const { store } = options;
  const link = hqNavigationLink(options);
  const supervisor = Effect.runSync(superviseLink({ ...link, store, repairSession: Effect.void }));
  const fiber = Effect.runFork(supervisor.run);
  return {
    signal: (signal) => void Effect.runFork(supervisor.signal(signal)),
    demandDetail: link.demandDetail,
    retryDetail: link.retryDetail,
    readAfresh: link.readAfresh,
    moveOffers: (projectId) => Effect.runPromise(link.moveOffers(projectId)),
    compare: (ask) =>
      // HQ's words for why it did not answer, as what the promise rejects with.
      Effect.runPromise(
        Effect.catch(link.compare(ask), (fault) => Effect.die(new Error(fault.message))),
      ),
    seen: (projectId, resultIds) => void Effect.runFork(link.seen(projectId, resultIds)),
    opened: (open) => void Effect.runFork(link.opened(open)),
    askAgain: link.askAgain,
    room: (ask) => {
      const shown = link.room(ask);
      Effect.runFork(shown.join);
      return {
        say: (here) => void Effect.runFork(shown.say(here)),
        hear: shown.hear,
        saySteps: (steps) => void Effect.runFork(shown.saySteps(steps)),
        hearSteps: shown.hearSteps,
        leave: () => void Effect.runFork(shown.leave()),
      };
    },
    accessChanged: link.accessChanged,
    rewire: link.rewire,
    stop: () => {
      const kept = link.stop();
      Effect.runSync(supervisor.release);
      Effect.runFork(Fiber.interrupt(fiber));
      return kept;
    },
  };
}

/** An organization's HQ as the app names it.
 * ownerId identifies the accepting project and address; a new owner replaces its observation.
 */
interface ShownHq {
  readonly orgId: string;
  readonly wire: HqWire;
  readonly ownerId?: string;
}

/** The account's observation, as an app holds it: the organization shown, and the details held. */
export interface AccountObservation {
  /** The organization shown, with the session's verified user when first opening it. */
  readonly show: (orgId: string | null, verifiedUser?: ZeropsUser) => void;
  /**
   * The organization's HQ once known, observed while its organization is the one shown — named
   * before, from then on.
   * Letting it go returns the completion of the queued release decision.
   */
  readonly showHq: (hq: ShownHq | null) => void | Promise<void>;
  /** Reads the shown organization's HQ navigation after this ask. */
  /** Asks the shown organization's HQ where a Mate may move; refused without one. */
  readonly moveOffers: (projectId: string) => Promise<HqMoveOffers>;
  /** Asks the shown organization's HQ what lies between two commits; refused without one. */
  readonly compare: (ask: CompareAsk) => Promise<CompareResponse>;
  /** Tells the shown organization's HQ the reader saw these results of a Mate. */
  readonly seen: (projectId: string, resultIds: ReadonlyArray<string>) => void;
  /** Tells the shown organization's HQ a conversation open the page timed; none without one. */
  readonly opened: (open: HqOpened) => void;
  /**
   * Shows a design's room in the shown organization's HQ, following it as it changes: the person
   * is there while HQ serves rooms, and hears who else is.
   */
  readonly room: (ask: HqRoomAsk) => DesignRoomShown;
  /**
   * A screen's hold on a detail while it is drawn, whichever organization is shown: held before
   * one is, it is read once one is; a switch reads it again under the new one.
   */
  readonly demandDetail: (demand: DetailDemand) => () => void;
  /**
   * Holds a detail of the organization shown until its read settles, then lets it go: `true` once
   * it is read, or held read by another screen with no read asked afresh still owed; `false` once
   * it failed, was refused or let go — and at once with no organization shown, or with its link
   * down or refused: a flow that awaits it never waits for a link.
   */
  readonly readDetail: (demand: DetailDemand) => Promise<boolean>;
  /**
   * Our own write changed a detail of the organization shown, or a caller needs the owner's facts
   * as they are now: read it again.
   */
  readonly revalidate: (demand: DetailDemand) => void;
  /** The person's "try again" on one detail of the organization shown. */
  readonly retryDetail: (demand: DetailDemand) => void;
  /**
   * The person's again on one of the shown organization's HQ details, when what they see must be
   * HQ's records as they are now: it is asked whole once HQ's link is open, so nothing held of it
   * answers. `true` once a read begun after the ask answered it; `false` once that read failed or
   * was refused, at once for a detail that is not HQ's or with no HQ, on `signal`, and past
   * `within` ms.
   */
  readonly readAfresh: (demand: DetailDemand, options: ReadAfreshOptions) => Promise<ReadAfresh>;
  /**
   * The person's access moved in the live Zerops data of the organization shown, on these
   * projects or on their membership alone (`followAccessChanges`): its HQ reads again the
   * navigation and what it holds of those projects, a refusal among them asked again. A re-door
   * is no access change and lifts no refusal.
   */
  readonly accessChanged: (projects: ReadonlyArray<string>, membershipChanged?: boolean) => void;
  /**
   * The person's view may have changed in this organization (`topic: "inventory"`): its Zerops
   * listing is read again while it is the one shown; another organization's is read when shown.
   */
  readonly rereadListing: (orgId: string) => void;
  /** The person's "try now". */
  readonly retry: () => void;
  /** Network or renderer returned: retry a recovering source without reviving refusals. */
  readonly resume: () => void;
  /** The tab was hidden or shown: hidden, it follows no process; shown again, it looks once. */
  readonly visibility: (hidden: boolean) => void;
  /**
   * Renews each held member row no push keeps current (a project's own row, whose grants only it
   * names): an access round's renewal of what the account knows of everybody's grants.
   */
  readonly renewHeld: () => void;
  /** Ends the observation: no organization shown, and its operations' standing demands let go. */
  readonly stop: () => void;
  /**
   * Ends it with its account: stopped, and its store closed, so the account's registry may be
   * disposed right after — whatever still arrives publishes nothing.
   */
  readonly close: () => void;
  /** Whether it was closed with its account: its registry may be gone. */
  readonly closed: () => boolean;
}

export function observeAccount(options: {
  readonly store: AccountStore;
  readonly wire: ZeropsWire;
  readonly repairSession: Effect.Effect<void, StreamFault>;
  /** The operation kinds whose open operations hold their details; the account's registry. */
  readonly kinds?: ReadonlyArray<RegisteredOperationKind>;
}): AccountObservation {
  let shown: { readonly orgId: string; readonly link: RunningLink } | null = null;
  let hidden = false;
  /**
   * Lets go of what the shown organization holds beside its link: the own rows of the Mates HQ
   * places that the roster does not list yet, and the member list that names HQ's people.
   */
  let stopPlaced: (() => void) | null = null;
  /** The HQ the app named last: observed while it is the shown organization's. */
  let wantedHq: ShownHq | null = null;
  /** Each observed HQ, by organization: the shown one's. */
  const hqs = new Map<
    string,
    { wire: HqWire; readonly ownerId?: string; readonly link: RunningHq }
  >();
  /**
   * What HQ said of the organization last left, in memory alone: a return within
   * {@link HQ_KEPT_MS} draws it again. Beside it, for a switch's one turn, that of the organization
   * now opening.
   */
  const keptOrgs = new Map<
    string,
    {
      readonly ownerId: string | undefined;
      readonly rows: HqKept;
      readonly expiry: Fiber.Fiber<void>;
    }
  >();
  const dropKept = (orgId: string) => {
    const held = keptOrgs.get(orgId);
    if (held === undefined) return;
    keptOrgs.delete(orgId);
    Effect.runFork(Fiber.interrupt(held.expiry));
  };
  const keepLeft = (orgId: string, ownerId: string | undefined, rows: HqKept | null) => {
    for (const other of [...keptOrgs.keys()])
      if (other === orgId || (other !== shown?.orgId && other !== wantedHq?.orgId)) dropKept(other);
    if (rows === null || closed || shown === null) return;
    const expiry = Effect.runFork(
      Effect.delay(
        Effect.sync(() => dropKept(orgId)),
        HQ_KEPT_MS,
      ),
    );
    keptOrgs.set(orgId, { ownerId, rows, expiry });
  };
  const recall = ({ orgId, ownerId }: ShownHq): HqKept | undefined => {
    const held = keptOrgs.get(orgId);
    dropKept(orgId);
    return held?.ownerId === ownerId ? held?.rows : undefined;
  };
  /** The shown organization's HQ link, which carries the screens' HQ holds. */
  let hq: RunningHq | null = null;
  // Every accepted operation holds the detail its handle is observed in until it settles: a
  // standing demand at its owner, whichever organization is shown, from the first shown on until
  // the observation stops — and again if it is shown after that.
  let stopStanding: (() => void) | null = null;
  let closed = false;
  /** A screen's hold, carried by the link of its family's source while one runs. */
  interface Hold {
    readonly demand: DetailDemand;
    readonly source: "zerops" | "hq";
    release: (() => void) | null;
    /** Let go this turn: it goes on until the turn ends, and moves to no other link. */
    letGo: boolean;
  }
  const holds = new Set<Hold>();
  const linkOf = (source: Hold["source"]): Pick<RunningLink, "demandDetail"> | null =>
    source === "hq" ? hq : (shown?.link ?? null);
  const attach = (source: Hold["source"]) => {
    for (const hold of holds)
      if (hold.source === source && !hold.letGo)
        hold.release = linkOf(source)?.demandDetail(hold.demand) ?? null;
  };
  const detach = (source: Hold["source"]) => {
    for (const hold of holds) {
      if (hold.source !== source) continue;
      hold.release?.();
      hold.release = null;
    }
  };
  /** The design rooms the screens show: each in the shown HQ's link while one runs. */
  interface RoomHold {
    readonly ask: HqRoomAsk;
    /** What the person said there, merged: said whole to a new link. */
    said: Record<string, unknown>;
    readonly listeners: Set<HqRoomListener>;
    readonly stepListeners: Set<HqRoomStepsListener>;
    /** Who is there, as HQ last said. */
    people: ReadonlyArray<HqRoomPerson>;
    mates: ReadonlyArray<HqRoomMateHands>;
    in: {
      readonly shown: DesignRoomShown;
      readonly stopHearing: () => void;
      readonly stopHearingSteps: () => void;
    } | null;
  }
  const roomHolds = new Set<RoomHold>();
  const tellRoomHold = (
    hold: RoomHold,
    people: ReadonlyArray<HqRoomPerson>,
    mates: ReadonlyArray<HqRoomMateHands>,
  ) => {
    hold.people = people;
    hold.mates = mates;
    for (const listener of hold.listeners) listener(people, mates);
  };
  const enterRoom = (hold: RoomHold) => {
    if (hq === null) return;
    const shown = hq.room(hold.ask);
    if (Object.keys(hold.said).length > 0) shown.say(hold.said);
    hold.in = {
      shown,
      stopHearing: shown.hear((people, mates) => tellRoomHold(hold, people, mates)),
      stopHearingSteps: shown.hearSteps((steps, userId, mate) => {
        for (const listener of hold.stepListeners) listener(steps, userId, mate);
      }),
    };
  };
  const leaveRoom = (hold: RoomHold) => {
    if (hold.in === null) return;
    hold.in.stopHearing();
    hold.in.stopHearingSteps();
    hold.in.shown.leave();
    hold.in = null;
    tellRoomHold(hold, [], []);
  };
  /** The screens' HQ holds move to `link`. */
  const attachHq = (link: RunningHq | null) => {
    if (hq === link) return;
    if (hq !== null) {
      detach("hq");
      for (const hold of roomHolds) leaveRoom(hold);
    }
    hq = link;
    if (link !== null) {
      attach("hq");
      for (const hold of roomHolds) enterRoom(hold);
    }
  };
  /**
   * Observes the HQ named for the organization shown: one link, one socket.
   */
  const followHq = () => {
    const wanted = new Map<string, ShownHq>();
    if (!closed && wantedHq !== null && wantedHq.orgId === shown?.orgId)
      wanted.set(wantedHq.orgId, wantedHq);
    for (const [orgId, running] of hqs) {
      const next = wanted.get(orgId);
      if (next !== undefined && next.ownerId === running.ownerId) {
        // Its HQ reached anew: the link and what it holds go on, its next socket over the new wire.
        if (running.wire !== next.wire) {
          running.link.rewire(next.wire);
          running.wire = next.wire;
        }
        continue;
      }
      if (hq === running.link) attachHq(null);
      keepLeft(orgId, running.ownerId, running.link.stop());
      hqs.delete(orgId);
    }
    for (const [orgId, next] of wanted)
      if (!hqs.has(orgId))
        hqs.set(orgId, {
          wire: next.wire,
          ...(next.ownerId === undefined ? {} : { ownerId: next.ownerId }),
          link: startHqNavigation({ ...next, store: options.store, kept: recall(next) }),
        });
    attachHq(shown === null ? null : (hqs.get(shown.orgId)?.link ?? null));
  };
  const observation: AccountObservation = {
    show: (orgId, verifiedUser) => {
      if (shown?.orgId === orgId || (closed && orgId !== null)) return;
      if (shown !== null) {
        attachHq(null);
        detach("zerops");
        stopPlaced?.();
        stopPlaced = null;
        shown.link.stop();
        shown = null;
      }
      if (orgId === null) {
        followHq();
        for (const kept of [...keptOrgs.keys()]) dropKept(kept);
        return;
      }
      stopStanding ??= holdStandingDemands({
        store: options.store,
        demandDetail: observation.demandDetail,
        revalidate: (demand) => shown?.link.revalidate(demand),
        ...(options.kinds === undefined ? {} : { kinds: options.kinds }),
      });
      const link = startZeropsNavigation({ ...options, orgId, verifiedUser, hidden });
      shown = { orgId, link };
      attach("zerops");
      const stopRows = holdPlacedProjectRows({
        store: options.store,
        orgId,
        demandDetail: observation.demandDetail,
      });
      // HQ names people by Zerops user id alone: the member list names and pictures them.
      const stopMembers = observation.demandDetail({
        family: "organizationMembers",
        ownerId: orgId,
      });
      // A team change HQ ended moved grants no stream carries: they are read again (accessChangeEnds).
      const stopAccessEnds = rereadOnAccessChangeEnds({
        store: options.store,
        orgId,
        revalidate: link.revalidate,
      });
      const stopComputers = holdMateComputers({
        store: options.store,
        orgId,
        demandDetail: observation.demandDetail,
        askAgain: (demand) => hq?.askAgain(demand),
      });
      stopPlaced = () => {
        stopComputers();
        stopRows();
        stopMembers();
        stopAccessEnds();
      };
      followHq();
    },
    showHq: (next) => {
      wantedHq = next;
      if (next !== null) return followHq();
      // Let go at the end of this turn, not at once: what names the HQ remounting names it again
      // in the same turn, and its link and socket go on.
      return new Promise<void>((resolve) => {
        queueMicrotask(() => {
          if (wantedHq === null) followHq();
          resolve();
        });
      });
    },
    moveOffers: (projectId) =>
      hq === null
        ? Promise.reject(new Error("This organization isn't open here."))
        : hq.moveOffers(projectId),
    compare: (ask) =>
      hq === null
        ? Promise.reject(new Error("This organization isn't open here."))
        : hq.compare(ask),
    seen: (projectId, resultIds) => hq?.seen(projectId, resultIds),
    opened: (open) => hq?.opened(open),
    room: (ask) => {
      const hold: RoomHold = {
        ask,
        said: {},
        listeners: new Set(),
        stepListeners: new Set(),
        people: [],
        mates: [],
        in: null,
      };
      roomHolds.add(hold);
      enterRoom(hold);
      return {
        say: (here) => {
          const said: Record<string, unknown> = { ...hold.said };
          for (const [member, value] of Object.entries(here)) {
            if (value === null) delete said[member];
            else said[member] = value;
          }
          hold.said = said;
          hold.in?.shown.say(here);
        },
        hear: (listener) => {
          hold.listeners.add(listener);
          listener(hold.people, hold.mates);
          return () => {
            hold.listeners.delete(listener);
          };
        },
        // Steps are drawing only: a link that comes later is told none of those before.
        saySteps: (steps) => hold.in?.shown.saySteps(steps),
        hearSteps: (listener) => {
          hold.stepListeners.add(listener);
          return () => {
            hold.stepListeners.delete(listener);
          };
        },
        leave: () => {
          roomHolds.delete(hold);
          leaveRoom(hold);
        },
      };
    },
    demandDetail: (demand) => {
      const source = familySpec(demand.family).scope.source === "hq" ? "hq" : "zerops";
      const hold: Hold = { demand, source, release: null, letGo: false };
      hold.release = linkOf(source)?.demandDetail(demand) ?? null;
      holds.add(hold);
      const end = () => {
        // The releases of one turn are one publication: the first opens it, the others queued in
        // this turn join it, and it settles after them (`gather`).
        options.store.gather();
        holds.delete(hold);
        hold.release?.();
      };
      // Let go at the end of this turn, not at once: a reader rebuilt by an answer lets go of what
      // it reads and holds it again in the same turn, and what it held already is not asked again.
      return () => {
        if (hold.letGo) return;
        hold.letGo = true;
        queueMicrotask(end);
      };
    },
    renewHeld: () => {
      if (shown === null) return;
      for (const { demand } of holds)
        if (
          familySpec(demand.family).details?.some(
            ({ suffix, member }) => suffix === demand.listing && member === true,
          ) === true
        )
          shown.link.renew(demand);
    },
    readDetail: (demand) =>
      new Promise((resolve) => {
        if (shown === null) return resolve(false);
        const scope = detailScopeOf(shown.orgId, demand);
        const link = linkKeys.zerops(shown.orgId);
        const release = observation.demandDetail(demand);
        // A read asked afresh before this call is the answer, not what the detail held before it.
        const owedRead = shown.link.owedRead(demand);
        let owed = owedRead !== null;
        // Waits only for a read the live link will make; a link down or refused is no answer.
        const answerNow = () =>
          detailReadAnswer(
            streamOf(options.store.state(), scope).phase,
            streamOf(options.store.state(), link).phase,
            owed,
          );
        let stopHearing = () => {};
        let answered = false;
        const hear = () => {
          if (answered) return;
          const heard = answerNow();
          if (heard === null) return;
          answered = true;
          stopHearing();
          release();
          resolve(heard);
        };
        hear();
        if (answered) return;
        stopHearing = options.store.subscribe(hear);
        void owedRead?.then(() => {
          owed = false;
          hear();
        });
      }),
    revalidate: (demand) => shown?.link.revalidate(demand),
    retryDetail: (demand) => {
      if (familySpec(demand.family).scope.source === "hq") hq?.retryDetail(demand);
      else shown?.link.retryDetail(demand);
    },
    readAfresh: (demand, options) =>
      familySpec(demand.family).scope.source === "hq" && hq !== null
        ? hq.readAfresh(demand, options)
        : Promise.resolve<ReadAfresh>("unanswered"),
    accessChanged: (projects, membershipChanged) => hq?.accessChanged(projects, membershipChanged),
    rereadListing: (orgId) => {
      if (shown?.orgId === orgId) shown.link.reread();
    },
    retry: () => {
      shown?.link.signal("manual-retry");
      for (const { link } of hqs.values()) link.signal("manual-retry");
    },
    resume: () => {
      shown?.link.signal("resume");
      for (const { link } of hqs.values()) link.signal("resume");
    },
    visibility: (now) => {
      hidden = now;
      shown?.link.visibility(now);
    },
    stop: () => {
      stopStanding?.();
      stopStanding = null;
      observation.show(null);
    },
    close: () => {
      closed = true;
      observation.stop();
      options.store.close();
    },
    closed: () => closed,
  };
  return observation;
}
