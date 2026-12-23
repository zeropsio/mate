/**
 * A design file named in a Mate's answer: the file's own link, which shows the screen or element
 * on the canvas when pressed and marks it there while hovered. With Design off, or in a folder that
 * is no design the Mate lists, it stays a file link.
 */
import type { ReactNode } from "react";

import { useDesignReveal } from "../panel/designReveal";
import type { PointedPlace } from "../panel/designPointing";
import { useDesignList } from "../panel/designData";
import { useDesignOpens } from "../people/useDesignDoor";
import { namedHover } from "./namedInReply";

export function DesignNamed({
  place,
  environmentId,
  children,
}: {
  readonly place: PointedPlace;
  /** The Mate whose designs the link may name. */
  readonly environmentId: Parameters<typeof useDesignList>[0];
  readonly children: ReactNode;
}) {
  const on = useDesignOpens(environmentId);
  const list = useDesignList(environmentId);
  // Only a design the Mate lists is one: any other `design/` folder's file opens as the file it is.
  const known = list.state === "known" && list.designs.some((one) => one.path === place.design);
  if (!on || !known) return children;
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
