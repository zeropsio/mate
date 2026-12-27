/**
 * A design's room over the organization's HQ (`AccountObservation.room`): the person is in it while
 * the design is shown and HQ serves rooms, and hears who else is there, each named and pictured
 * from the client's own read of the organization's members and their Mates by HQ's record. Each is
 * a seat, a person at one Mate (`seatNames`): the same person's other tab at this Mate is this seat,
 * never shown; their seat at another Mate is shown as anybody's. Off (undefined) without an account,
 * an application or a design.
 */
import { Atom } from "effect/reactivity";
import {
  designRoomFaces,
  type DesignRoomFaces,
  type DesignRoomShown,
} from "@t3tools/client-runtime/data";
import { useEffect, useMemo, useRef } from "react";

import type { EnvironmentId } from "@t3tools/contracts";
import type { HqRoomPerson } from "@t3tools/shared/hqStream";

import { useAccountDataOptional, useAccountOrgId, useProjection } from "../accountData";
import { useEnvironmentProjectRef } from "../useZeropsFeeds";
import { useRecordedMateFaces } from "../mateFaces";
import { readToldHands } from "@t3tools/shared/design/toldHands";
import type { HqRoomMateHands } from "@t3tools/shared/hqStream";
import type { OpStep } from "@t3tools/shared/design/ops";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import {
  readHere,
  type DesignRoom,
  type RoomMate,
  type RoomMateHands,
  type RoomSeat,
} from "./designRoom";
import { StepOnFile } from "./unsentSteps";

/** Another seat's steps as the canvas folds them; a word that is not (another web's) is passed by. */
const readSteps = Schema.decodeUnknownOption(Schema.Array(StepOnFile));

const NO_FACES = Atom.make<DesignRoomFaces>({ viewer: undefined, people: new Map() });

export function useDesignRoom(input: {
  /** The application (HQ's `appId`) the design belongs to. */
  readonly appId: string | null;
  /** The design's folder: `app-designs/design/checkout`; HQ names it by `checkout`. */
  readonly path: string | null;
  /** The person's own Mate the design is shown through. */
  readonly environmentId: EnvironmentId | null;
}): DesignRoom | undefined {
  const mate = useEnvironmentProjectRef(input.environmentId)?.projectId;
  const account = useAccountDataOptional();
  const orgId = useAccountOrgId();
  const faces = useProjection(designRoomFaces, orgId, NO_FACES);
  const facesNow = useRef(faces);
  const matesRecorded = useRecordedMateFaces();
  const matesNow = useRef(matesRecorded);
  useEffect(() => {
    facesNow.current = faces;
    matesNow.current = matesRecorded;
  }, [faces, matesRecorded]);
  const design =
    input.path === null ? null : (/(?:^|\/)design\/([^/]+)\/*$/u.exec(input.path)?.[1] ?? null);
  const room = account?.room;
  const { appId } = input;
  // One room for the design, whatever the Mate turns out to be: the Mate the design is shown through
  // is often read after the canvas stands, and a room that changed with it left every part of the
  // canvas holding the one before (nobody heard it, what was said to it went nowhere). The seat
  // moves instead: the room is entered again naming the Mate.
  const mateNow = useRef(mate);
  const entered = useMemo(() => {
    if (room === undefined || appId === null || design === null) return undefined;
    let shown: DesignRoomShown | null = null;
    let stopHearing: (() => void) | null = null;
    let said: Record<string, unknown> = {};
    let heard: ReadonlyArray<RoomSeat> = [];
    let heardHands: ReadonlyArray<RoomMateHands> = [];
    const ears = new Set<(seats: ReadonlyArray<RoomSeat>) => void>();
    const stepEars = new Set<(steps: ReadonlyArray<OpStep>, seat: string) => void>();
    let stopHearingSteps: (() => void) | null = null;
    const handEars = new Set<(mates: ReadonlyArray<RoomMateHands>) => void>();
    const tell = (people: ReadonlyArray<HqRoomPerson>, mates: ReadonlyArray<HqRoomMateHands>) => {
      const hands = mates.flatMap((one) => {
        const told = readToldHands(one.hands);
        return told.length === 0 ? [] : [{ mate: one.mate, hands: told }];
      });
      if (JSON.stringify(hands) !== JSON.stringify(heardHands)) {
        heardHands = hands;
        for (const ear of handEars) ear(heardHands);
      }
      const known = facesNow.current;
      heard = people.map((person) => {
        const face = known?.people.get(person.userId);
        return {
          id: `${person.userId}\u0000${person.mate ?? ""}`,
          personId: person.userId,
          called: face?.called ?? "Someone",
          picture: face?.avatarUrl ?? null,
          mateId: person.mate,
          here: readHere(person.here),
        };
      });
      for (const ear of ears) ear(heard);
    };
    const enter = () => {
      shown = room({ appId, design, mate: mateNow.current });
      if (Object.keys(said).length > 0) shown.say(said);
      stopHearing = shown.hear(tell);
      stopHearingSteps = shown.hearSteps((said, userId, mate) => {
        const steps = Option.getOrUndefined(readSteps(said));
        if (steps === undefined) return;
        for (const ear of stepEars) ear(steps, `${userId}\u0000${mate}`);
      });
    };
    const leave = () => {
      stopHearing?.();
      stopHearingSteps?.();
      shown?.leave();
      stopHearing = null;
      stopHearingSteps = null;
      shown = null;
    };
    const designRoom: DesignRoom = {
      pictureOf: (id) => facesNow.current?.people.get(id)?.avatarUrl ?? null,
      reader: () => ({
        personId: facesNow.current?.viewer ?? null,
        mateId: mateNow.current ?? null,
      }),
      mateOf: (mateId): RoomMate | null => {
        const recorded = matesNow.current[mateId];
        return recorded === undefined
          ? null
          : { name: recorded.name, tint: recorded.tint, shape: recorded.shape };
      },
      say: (here) => {
        const next: Record<string, unknown> = { ...said };
        for (const [member, value] of Object.entries(here)) {
          if (value === undefined) continue;
          if (value === null) delete next[member];
          else next[member] = value;
        }
        said = next;
        shown?.say(here as Readonly<Record<string, unknown>>);
      },
      saySteps: (steps) => shown?.saySteps(steps.map((step) => ({ ...step }))),
      hearSteps: (listener) => {
        stepEars.add(listener);
        if (shown === null) enter();
        return () => {
          stepEars.delete(listener);
          if (ears.size === 0 && handEars.size === 0 && stepEars.size === 0) leave();
        };
      },
      hear: (listener) => {
        ears.add(listener);
        if (shown === null) enter();
        else listener(heard);
        return () => {
          ears.delete(listener);
          if (ears.size === 0 && handEars.size === 0 && stepEars.size === 0) leave();
        };
      },
      hearHands: (listener) => {
        handEars.add(listener);
        if (shown === null) enter();
        else listener(heardHands);
        return () => {
          handEars.delete(listener);
          if (ears.size === 0 && handEars.size === 0 && stepEars.size === 0) leave();
        };
      },
    };
    // The Mate read anew: the person is seated at it, if they are in the room.
    const seatAt = (next: typeof mate) => {
      if (mateNow.current === next) return;
      mateNow.current = next;
      if (shown === null) return;
      leave();
      enter();
    };
    return { designRoom, seatAt };
  }, [appId, design, room]);
  useEffect(() => {
    if (entered) entered.seatAt(mate);
    else mateNow.current = mate;
  }, [entered, mate]);
  return entered?.designRoom;
}
