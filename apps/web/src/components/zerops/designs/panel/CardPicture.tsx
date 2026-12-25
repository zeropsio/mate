/**
 * A design's card picture in the list. Its design is read (`read`) only while the card is in or
 * near view (`useInNearView`): scrolled away, the list hidden or kept away, the reading goes and
 * lets its design go, which closes the design's stream as any design let go does
 * (`DESIGN_LINGER_MS`); the card keeps the last picture it drew, so one scrolled back shows it at
 * once and changes as the design is read again.
 */
import type { ReactNode } from "react";
import { useState } from "react";

import { useInNearView } from "~/hooks/useInNearView";

import type { DesignSource } from "../source";
import { DesignPicture } from "./DesignPicture";

/** A design's files as its card last drew them. */
export type DesignCardRead = Pick<DesignSource, "files" | "assets" | "library">;

export function CardPicture(props: {
  /** What reads the design while the card may be seen: it tells each read that has screens. */
  readonly read: (onRead: (read: DesignCardRead) => void) => ReactNode;
}) {
  const { ref, near } = useInNearView<HTMLSpanElement>();
  const [last, setLast] = useState<DesignCardRead | null>(null);
  // The same read told again changes nothing: the picture is drawn again only when it changed.
  const keep = (read: DesignCardRead) =>
    setLast((was) =>
      was !== null &&
      was.files === read.files &&
      was.assets === read.assets &&
      was.library === read.library
        ? was
        : read,
    );
  return (
    <span className="block h-full min-w-0" ref={ref}>
      {near ? props.read(keep) : null}
      {last === null ? null : (
        <DesignPicture assets={last.assets} files={last.files} library={last.library} />
      )}
    </span>
  );
}
