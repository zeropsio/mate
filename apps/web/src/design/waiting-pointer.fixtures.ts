/**
 * The vault values a made-up conversation waits on, for `waiting-pointer.flow.tsx`: the cards as
 * the pointer lists them (`waitingPointer`), top to bottom.
 */
import type { PointedCard } from "~/components/chat/waitingPointer.logic";

type Cards = ReadonlyArray<Pick<PointedCard, "key" | "title">>;

const vault = { key: "request-vault", title: "Add Test account password" } as const;

export const waitingPointerCards = {
  none: [],
  "one-vault": [vault],
  "two-vault": [vault, { key: "request-smtp", title: "Add SMTP password" }],
  "long-title": [
    {
      key: "request-long",
      title: "Add Payment provider secret key for the staging checkout and the order emails",
    },
  ],
} as const satisfies Record<string, Cards>;
