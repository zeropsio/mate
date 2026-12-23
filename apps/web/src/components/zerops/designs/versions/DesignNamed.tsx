/**
 * A design file named in a Mate's answer: the file's own link, which shows the screen or element
 * on the canvas when pressed and marks it there while hovered. With Design off it stays a file link.
 */
import type { ReactNode } from "react";

import { useDesignReveal } from "../panel/designReveal";
import type { PointedPlace } from "../panel/designPointing";
import { useDesignOn } from "../panel/useDesignOn";
import { namedHover } from "./namedInReply";

export function DesignNamed({
  place,
  children,
}: {
  readonly place: PointedPlace;
  readonly children: ReactNode;
}) {
  const on = useDesignOn();
  if (!on) return children;
  return (
    <span
      className="contents"
      onClickCapture={(event) => {
        // ⌘ or Ctrl still opens the file in the editor, as on any file link.
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        event.stopPropagation();
        useDesignReveal.getState().show(place);
      }}
      onPointerEnter={() => namedHover.getState().hover(place)}
      onPointerLeave={() => namedHover.getState().hover(null)}
    >
      {children}
    </span>
  );
}
