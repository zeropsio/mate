import type { CSSProperties } from "react";

import { Dot, type DotTone } from "~/components/ui/dot";
import { cn } from "~/lib/utils";

/**
 * One meaning per colour, in `Dot`'s tones: amber (`warning`) needs you, red (`danger`) broken.
 * An unseen result takes the blue of what clicks (`info-foreground`). `Dot`'s `info` is the busy blue of work under way, and on the menu's light
 * ground it is 2.4:1, too faint for a 6 px dot; the link blue is 6.1:1.
 */
const TONE = {
  attention: "warning",
  unread: "current",
  failed: "danger",
} as const satisfies Record<string, DotTone>;

type MateDotTone = keyof typeof TONE;

/**
 * The ground a corner dot is cut out of: the menu's (`--menu-ground`), its row's (`--row-ground`),
 * the conversation's header (the toolbar's), a popover's or the capsule's.
 */
const GROUND = {
  menu: "var(--menu-ground)",
  row: "var(--row-ground)",
  toolbar: "var(--color-toolbar)",
  popover: "var(--color-popover)",
  capsule: "var(--color-capsule)",
} as const;

/**
 * A Mate's state as one dot, the same wherever a Mate is drawn: amber waits on you, blue an
 * unseen result, red stopped on an error. It is a `Dot`: this only says which tone each state is
 * and where the dot hangs.
 *
 * - `before` stands in the line just before the text it marks, 5 px apart: a menu row's time,
 *   whose measured width holds it, so the places' tag before the time never covers it. 6 px.
 * - `corner` sits on a face's corner, cut out of the ground the face is drawn on (`ground`): the
 *   rail, the Chief's row, a crewmate on the conversation's line. 8 px.
 * - `inline` stands in the line: a card's time. 6 px.
 */
export function MateDot({
  tone,
  place,
  ground = "menu",
  surface,
  className,
}: {
  readonly tone: MateDotTone;
  readonly place: "before" | "corner" | "inline";
  /** A corner dot's cut: the menu's ground, or the row's it sits in. */
  readonly ground?: keyof typeof GROUND;
  readonly surface?: string | undefined;
  /** Its seat on a face of another size. */
  readonly className?: string | undefined;
}) {
  const style = (place === "corner" ? { "--mark-ground": GROUND[ground] } : undefined) as
    | CSSProperties
    | undefined;
  const dot =
    place === "corner" ? (
      <Dot
        className={cn("z-6", className)}
        corner="top-end"
        data-zerops-surface={surface}
        style={style}
        tone={TONE[tone]}
      />
    ) : (
      <Dot
        className={cn(place === "before" && "me-1.25", className)}
        data-zerops-surface={surface}
        size="sm"
        tone={TONE[tone]}
      />
    );
  // The wrapper gives an unseen result its ink and draws no box, so a placed dot still hangs from
  // its own positioned parent.
  return tone === "unread" ? <span className="contents text-info-foreground">{dot}</span> : dot;
}
