/**
 * The vault values a made-up conversation waits on, for `waiting-pointer.flow.tsx`: how many
 * wait, the one a press goes to (`nextWaitingCard`) and which way its card lies (`pointerWay`).
 */
import type { CardSide, PointedCard, PointerWay } from "~/components/chat/waitingPointer.logic";

interface Pointed {
  readonly count: number;
  readonly next: Pick<PointedCard, "key" | "title"> | undefined;
  readonly seen?: CardSide;
  readonly way: PointerWay;
}

const vault = { key: "request-vault", title: "Add Test account password" } as const;

export const waitingPointerFixtures = {
  none: { count: 0, next: undefined, way: null },
  "one-vault": { count: 1, next: vault, way: "up" },
  below: { count: 1, next: vault, way: "down" },
  "way-unknown": { count: 1, next: vault, way: null },
  "in-view": { count: 1, next: vault, seen: "whole", way: "up" },
  "two-vault": { count: 2, next: vault, way: "up" },
  "long-title": {
    count: 1,
    next: {
      key: "request-long",
      title: "Add Payment provider secret key for the staging checkout and the order emails",
    },
    way: "up",
  },
} as const satisfies Record<string, Pointed>;
