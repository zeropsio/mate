/**
 * A design's card picture in the list. Its design is read (`read`) only while the card is in or
 * near view (`useInNearView`): scrolled away, the list hidden or kept away, the reading goes and
 * lets its design go, which closes the design's stream as any design let go does
 * (`DESIGN_LINGER_MS`); the card keeps the last picture it drew, so one scrolled back shows it at
 * once and changes as the design is read again. Until its first read its sheets stand waiting,
 * as many as the list says it has (`screens`); once read, the card tells how many pages it has.
 */
import type { ReactNode } from "react";
import { useEffect, useMemo, useState } from "react";

import { useInNearView } from "~/hooks/useInNearView";

import type { DesignSource } from "../source";
import { cardSheetsOf, DesignPicture } from "./DesignPicture";

/** A design's files as its card last drew them. */
export type DesignCardRead = Pick<DesignSource, "files" | "assets" | "library">;

export function CardPicture(props: {
  /** What reads the design while the card may be seen: it tells each read that has screens. */
  readonly read: (onRead: (read: DesignCardRead) => void) => ReactNode;
  /** The screens the list says it has: the sheets that wait before it is read. */
  readonly screens: number;
  /** The design's folder: its pages' pictures are forgotten with it. */
  readonly path: string;
  /** Told how many pages it has once its files are read: a shape lying loose is none. */
  readonly onPages?: ((pages: number) => void) | undefined;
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
  const sheets = useMemo(() => (last === null ? null : cardSheetsOf(last.files)), [last]);
  const { onPages } = props;
  const pages = sheets?.pages ?? null;
  useEffect(() => {
    if (pages !== null) onPages?.(pages);
  }, [onPages, pages]);
  return (
    <span className="block h-full min-w-0" ref={ref}>
      {near ? props.read(keep) : null}
      <DesignPicture
        assets={last?.assets ?? NO_ASSETS}
        files={last?.files ?? NO_FILES}
        library={last?.library ?? null}
        path={props.path}
        sheets={sheets}
        waiting={props.screens}
      />
    </span>
  );
}

const NO_FILES: DesignCardRead["files"] = new Map();
const NO_ASSETS: DesignCardRead["assets"] = new Map();
