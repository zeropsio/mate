/**
 * What waits in a made-up conversation, for `waiting-pointer.flow.tsx`: the cards as the pointer
 * lists them (`waitingPointer`), top to bottom.
 */
import type { PointedCard } from "~/components/chat/waitingPointer.logic";

type Cards = ReadonlyArray<Pick<PointedCard, "key" | "title">>;

const vault = { key: "request-vault", title: "Add Test account password" } as const;

export const waitingPointerCards = {
  none: [],
  "one-vault": [vault],
  several: [
    vault,
    { key: "request-mirror", title: "Connect shop-api to GitHub" },
    { key: "change-7", title: "Checkout shows the delivery date" },
  ],
  "long-title": [
    {
      key: "change-12",
      title:
        "The order history page lists every order with its delivery address, payment and the items in it",
    },
  ],
} as const satisfies Record<string, Cards>;
