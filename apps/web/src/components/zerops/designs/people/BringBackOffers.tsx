/**
 * What did not stand of the person's where somebody else changed the same thing, offered back over
 * the canvas until they answer or it changes again: a sentence lost is never only a line that
 * fades. One card however many there are. It stands at the canvas's foot, and at its head while the
 * foot is where the person works.
 */
import { XIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";

import {
  screenBox,
  useDesignSession,
  useDesignSessionStore,
  type BringBackOffer,
  type DesignSession,
} from "../designSession";
import { sameThingsLine } from "./clashLines";

/** The room the card takes, px: from the canvas's edge, and from its middle to either side. */
const ROOM = { height: 200, side: 300 };

/** Whether the element being written in or selected stands where the card would, with the head free. */
function worksAtFoot(s: DesignSession): boolean {
  const { editingText, selection, view, viewport } = s;
  const at =
    editingText ??
    (selection.kind === "nodes"
      ? { screen: selection.screen, node: selection.nodes.at(-1)! }
      : null);
  const box = at === null ? undefined : s.boxes.get(at.screen)?.[at.node];
  const place = at === null ? null : screenBox(s, at.screen);
  if (!box || !place) return false;
  const left = view.x + (place.x + box.x) * view.zoom;
  const top = view.y + (place.y + box.y) * view.zoom;
  const middle = viewport.width / 2;
  return (
    top > ROOM.height &&
    top < viewport.height &&
    top + box.height * view.zoom > viewport.height - ROOM.height &&
    left < middle + ROOM.side &&
    left + box.width * view.zoom > middle - ROOM.side
  );
}

export function BringBackOffers({ at }: { readonly at: "head" | "foot" }) {
  const offers = useDesignSession((s) => s.offers);
  const brought = useDesignSession((s) => s.brought);
  const here = useDesignSession(
    (s) => s.offers.length > 0 && (worksAtFoot(s) ? "head" : "foot") === at,
  );
  if (!here) return null;
  const [only] = offers;
  const whos = new Set(offers.map((offer) => offer.who));
  return (
    <div
      className="pointer-events-auto max-w-140 animate-arrive motion-reduce:animate-none"
      data-canvas-chrome
      role="status"
    >
      <Card variant="float">
        {offers.length === 1 && brought === null ? (
          <Offer offer={only!} press={only!.press ?? "Bring mine back"}>
            {only!.line}
          </Offer>
        ) : (
          <div className="flex max-h-44 flex-col overflow-y-auto pb-1">
            <span className="px-3 pt-2 pb-1 text-caption text-foreground">
              {brought === null ? sameThingsLine(whos) : `${brought} Your own changes since:`}
            </span>
            {offers.map((offer) => (
              <Offer key={offer.id} offer={offer} press={offer.press ?? "Bring back"}>
                <span className="block text-muted-foreground first-letter:uppercase">
                  {whos.size === 1 ? offer.what : `${offer.what}, by ${offer.who}`}
                </span>
              </Offer>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

function Offer({
  offer,
  press,
  children,
}: {
  readonly offer: BringBackOffer;
  readonly press: string;
  readonly children: ReactNode;
}) {
  const mayEdit = useDesignSession((s) => s.mayEdit);
  const store = useDesignSessionStore();
  return (
    <div className="flex items-center gap-2 py-1.5 ps-3 pe-1.5">
      <span className="min-w-0 flex-1 text-caption text-foreground">{children}</span>
      <Button
        disabled={!mayEdit}
        onClick={() => store.getState().answerOffer(offer.id, true)}
        size="sm"
        variant="secondary"
      >
        {press}
      </Button>
      <Button
        aria-label="Leave it as it is"
        onClick={() => store.getState().answerOffer(offer.id, false)}
        size="icon-sm"
        variant="ghost"
      >
        <XIcon aria-hidden />
      </Button>
    </div>
  );
}
