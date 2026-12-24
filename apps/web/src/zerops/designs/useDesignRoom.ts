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

import { useAccountDataOptional, useAccountOrgId, useProjection } from "../accountData";
import { useEnvironmentProjectRef } from "../useZeropsFeeds";
import { useRecordedMateFaces } from "../mateFaces";
import { readHere, type DesignRoom, type RoomMate, type RoomSeat } from "./designRoom";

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
  // The room is entered when the canvas first listens (an effect, so a render alone never joins)
  // and left when it stops; what was said before is said on entering.
  return useMemo(() => {
    if (room === undefined || appId === null || design === null) return undefined;
    let shown: DesignRoomShown | null = null;
    let ears = 0;
    let said: Record<string, unknown> = {};
    const designRoom: DesignRoom = {
      pictureOf: (id) => facesNow.current?.people.get(id)?.avatarUrl ?? null,
      reader: () => ({ personId: facesNow.current?.viewer ?? null, mateId: mate ?? null }),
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
      hear: (listener) => {
        ears += 1;
        if (shown === null) {
          shown = room({ appId, design, mate });
          if (Object.keys(said).length > 0) shown.say(said);
        }
        const stop = shown.hear((people) => {
          const known = facesNow.current;
          const seats: RoomSeat[] = people.map((person) => {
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
          listener(seats);
        });
        return () => {
          stop();
          ears -= 1;
          if (ears === 0 && shown !== null) {
            shown.leave();
            shown = null;
          }
        };
      },
    };
    return designRoom;
  }, [appId, design, mate, room]);
}
