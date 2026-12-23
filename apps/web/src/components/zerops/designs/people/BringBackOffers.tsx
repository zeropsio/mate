/**
 * What did not stand of the person's where somebody else changed the same thing, offered back over
 * the canvas until they answer or it changes again: a sentence lost is never only a line that
 * fades. One card however many there are, in one place: at the canvas's foot over the tools,
 * between the cards. While the words being written lie under it, it lets them be seen and stays
 * where it is (5.10).
 */
import { XIcon } from "lucide-react";
import { useRef, type ReactNode } from "react";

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

/** Whether the words being written stand under the card, both in the canvas's own pixels. */
function coversWriting(s: DesignSession, card: HTMLElement | null): boolean {
  const { editingText, view } = s;
  const stage = card?.closest<HTMLElement>("[role=application]");
  if (editingText === null || !card || !stage) return false;
  const box = s.boxes.get(editingText.screen)?.[editingText.node];
  const place = screenBox(s, editingText.screen);
  if (!box || !place) return false;
  const [own, from] = [card.getBoundingClientRect(), stage.getBoundingClientRect()];
  const left = view.x + (place.x + box.x) * view.zoom;
  const top = view.y + (place.y + box.y) * view.zoom;
  return (
    left < own.right - from.left &&
    left + box.width * view.zoom > own.left - from.left &&
    top < own.bottom - from.top &&
    top + box.height * view.zoom > own.top - from.top
  );
}

/** `room`: the most it may be wide, px, where it stands in the middle of a wide canvas. */
export function BringBackOffers({ room }: { readonly room: number | undefined }) {
  const card = useRef<HTMLDivElement>(null);
  const offers = useDesignSession((s) => s.offers);
  const brought = useDesignSession((s) => s.brought);
  const aside = useDesignSession((s) => coversWriting(s, card.current));
  if (offers.length === 0) return null;
  const [only] = offers;
  const whos = new Set(offers.map((offer) => offer.who));
  return (
    <div
      className="max-w-140 animate-arrive transition-opacity duration-150 data-aside:pointer-events-none data-aside:opacity-0 not-data-aside:pointer-events-auto motion-reduce:animate-none"
      data-aside={aside ? "" : undefined}
      data-canvas-chrome
      ref={card}
      role="status"
      style={room === undefined ? undefined : { maxWidth: `min(35rem, ${String(room)}px)` }}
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
