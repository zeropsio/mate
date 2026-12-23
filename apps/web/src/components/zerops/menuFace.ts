/**
 * A colleague's Mate's face, as the menu, the rail and a card wear it: the seat of its owner's
 * mark (`MateOwnerMark`) cut out of the face — a 2 px gap all round the 16 px badge, centred 30 px
 * across and down the 36 px face, whatever the face's shape reaches into that corner — rather than
 * laid on it, so it holds on the hover band and the open Mate's band alike. The mask reaches 12 px
 * past the face on every side, for the line around one at work (`WorkRing`).
 */
export const FACE_CUT =
  "[mask-clip:no-clip] [mask-image:radial-gradient(circle_10px_at_42px_42px,transparent_9.5px,currentColor_10px)] [mask-position:-12px_-12px] [mask-repeat:no-repeat] [mask-size:calc(100%+24px)_calc(100%+24px)]";

/** Under its project's row the face stands 28 px, 4 px into its column: the seat moves with it. */
export const FACE_CUT_KID =
  "[mask-clip:no-clip] [mask-image:radial-gradient(circle_10px_at_38px_38px,transparent_9.5px,currentColor_10px)] [mask-position:-12px_-12px] [mask-repeat:no-repeat] [mask-size:calc(100%+24px)_calc(100%+24px)]";

/**
 * A Mate that is not the viewer's — a colleague's, or nobody's yet — and its crew's faces wear one
 * neutral grey, the same whatever their colour, with their eyes and mouth faded into it: greyed
 * out, never read as a grey Mate (the owner, 2026-12-10), so the owner's picture is the strongest
 * mark on its row (the owner's board, 2026-09-30, A). Their own colours come back, whole, under the
 * pointer or the keyboard on its row or rail tile.
 */
/**
 * How a face eases into the grey and out of it (150 ms): worn by a face that can turn grey while it
 * stands, so it eases back too (a crew's face receding while another works, `FaceCluster`).
 */
export const FACE_PAINT_EASE = [
  "[&_[data-mate-face-body]_path]:transition-[fill]",
  "[&_[data-mate-face-look]_svg]:transition-opacity",
  "[&_:is([data-mate-face-body]_path,[data-mate-face-look]_svg)]:duration-150",
  "[&_:is([data-mate-face-body]_path,[data-mate-face-look]_svg)]:ease-out-strong",
  "motion-reduce:[&_:is([data-mate-face-body]_path,[data-mate-face-look]_svg)]:transition-none",
].join(" ");

/** A Mate that is off: its own colour stepped back, whole again under the pointer or the keyboard. */
export const FACE_OFF =
  "opacity-55 transition-opacity duration-150 ease-out-strong group-hover/row:opacity-100 group-focus-visible/row:opacity-100 motion-reduce:transition-none";

export const FACE_GREY = [
  "[--mate-face-paint:color-mix(in_oklab,var(--zerops-mate-face-ink)_24%,var(--menu-ground,var(--color-sidebar)))]",
  "[&_[data-mate-face-look]_svg]:opacity-45",
  FACE_PAINT_EASE,
  "group-hover/row:[--mate-face-paint:initial]",
  "group-hover/row:[&_[data-mate-face-look]_svg]:opacity-100",
  "group-focus-visible/row:[--mate-face-paint:initial]",
  "group-focus-visible/row:[&_[data-mate-face-look]_svg]:opacity-100",
  "group-hover/rail:[--mate-face-paint:initial]",
  "group-hover/rail:[&_[data-mate-face-look]_svg]:opacity-100",
  "group-focus-visible/rail:[--mate-face-paint:initial]",
  "group-focus-visible/rail:[&_[data-mate-face-look]_svg]:opacity-100",
].join(" ");
