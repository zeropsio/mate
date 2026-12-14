import type { ComponentProps, ReactNode } from "react";

import { Button } from "~/components/ui/button";

/**
 * A press that floats over content scrolling under it, such as the way back to a conversation's
 * end: one round icon press, raised on a soft shadow. It stays in the document and `shown` eases
 * it in, rising 6 px and growing from 96%, and out the same way (200 ms); hidden, it is inert, out
 * of the tab order and the tree a reader hears, and a press still focused as it goes lets the focus
 * go with it. Its parent places it; it takes no look of its own.
 *
 * With `words` it is a pill: its mark, the words on one line, cut to the room its parent gives it,
 * and its icon last (the way to a card that waits further up). Its label still names what it does.
 *
 * A press that belongs to a row or a card and shows on its hover is that row's or card's; a press
 * over a picture on the dark stage is `DialogMediaStep` or the `scrim` button.
 */
function FloatingAction({
  shown,
  label,
  words,
  mark,
  children,
  ...props
}: Omit<
  ComponentProps<typeof Button>,
  "aria-label" | "children" | "className" | "inert" | "shape" | "size" | "variant"
> & {
  readonly shown: boolean;
  /** What it does, for the reader: it shows only its icon, or its words. */
  readonly label: string;
  /** Its words, which make it a pill; absent, it is its icon alone. */
  readonly words?: ReactNode;
  /** What stands before its words (a state's `Dot`). */
  readonly mark?: ReactNode;
  /** Its icon. */
  readonly children: ReactNode;
}) {
  return (
    <span
      className="pointer-events-auto flex max-w-full min-w-0 rounded-full shadow-lg/8 transition-[opacity,translate,scale] duration-200 ease-out-strong not-data-shown:pointer-events-none not-data-shown:translate-y-1.5 not-data-shown:scale-96 not-data-shown:opacity-0 motion-reduce:not-data-shown:translate-y-0 motion-reduce:not-data-shown:scale-100"
      data-shown={shown ? "" : undefined}
      data-slot="floating-action"
    >
      {words === undefined ? (
        <Button
          aria-label={label}
          inert={!shown}
          shape="round"
          size="icon-md"
          variant="secondary"
          {...props}
        >
          {children}
        </Button>
      ) : (
        <Button
          aria-label={label}
          className="max-w-full min-w-0 shrink"
          inert={!shown}
          shape="round"
          size="md"
          variant="secondary"
          {...props}
        >
          {mark}
          <span className="min-w-0 truncate">{words}</span>
          {children}
        </Button>
      )}
    </span>
  );
}

export { FloatingAction };
