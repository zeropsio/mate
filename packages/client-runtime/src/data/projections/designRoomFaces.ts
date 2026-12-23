/**
 * Who the people in a design's room are, as the client's own read of the organization's members
 * names and pictures them (`zeropsPeople`): HQ's room names each only by Zerops user id. With the
 * viewer's own id, so a page never shows its person to themselves.
 */
import type { Projection } from "../store.ts";
import { sameValue } from "./equal.ts";
import { zeropsPeople, zeropsViewerId } from "./zeropsPeople.ts";

export interface DesignRoomFaces {
  readonly viewer: string | undefined;
  readonly people: ReadonlyMap<
    string,
    { readonly called: string; readonly avatarUrl: string | null }
  >;
}

export const designRoomFaces: Projection<string, DesignRoomFaces> = {
  name: "designRoomFaces",
  keyOf: (orgId) => orgId,
  equals: sameValue,
  derive: (read, orgId) => {
    const people = new Map<string, { called: string; avatarUrl: string | null }>();
    for (const [userId, person] of zeropsPeople(read, orgId)) {
      people.set(userId, { called: person.called, avatarUrl: person.avatarUrl });
    }
    return { viewer: zeropsViewerId(read, orgId), people };
  },
};
