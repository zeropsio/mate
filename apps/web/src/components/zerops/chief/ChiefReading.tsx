/**
 * The person's Chief as the menu's capsule draws it (`CapsuleChief`): once it is listed, read as a
 * Mate's row reads its Mate (`MenuMateLine`), and before that by its setup — one name and one face
 * before and after it comes up. Its press opens its conversation, or the Chief page while there is
 * none to open (`chiefRowOpens`). None where the person has none (`chiefTopShown`).
 */
import type { MateComing } from "@t3tools/client-runtime/data";
import { chiefMenuName } from "@t3tools/client-runtime/zerops/chief";
import type { CandidateRow } from "@t3tools/client-runtime/zerops/projections";
import type { TimestampFormat } from "@t3tools/contracts/settings";
import type { ReactNode } from "react";

import { useZeropsSessionOptional } from "~/zerops/sessionContext";

import type { CapsuleChief } from "../SidebarCapsule";
import { MenuMateLine } from "../SidebarZeropsTree";
import { chiefRowLine, chiefRowOpens } from "./chiefTop.logic";

export function ChiefReading<T extends CandidateRow>({
  shown,
  chief,
  coming,
  conversationsRead,
  timestampFormat,
  setup,
  currentMate,
  currentPage,
  onOpenMate,
  onOpenPage,
  children,
}: {
  /** `chiefTopShown`. */
  readonly shown: boolean;
  /** The person's own Chief among the listed Mates; undefined while it is not listed. */
  readonly chief: T | undefined;
  readonly coming: MateComing | undefined;
  readonly conversationsRead: boolean;
  readonly timestampFormat: TimestampFormat;
  /** `chiefSetupLine`. */
  readonly setup: "offer" | "running" | "stopped" | null;
  /** The Chief's conversation is open. */
  readonly currentMate: boolean;
  /** The Chief page is open. */
  readonly currentPage: boolean;
  readonly onOpenMate: (chief: T) => void;
  readonly onOpenPage: () => void;
  readonly children: (chief: CapsuleChief | null) => ReactNode;
}) {
  const session = useZeropsSessionOptional();
  const name = chiefMenuName(session?.status === "signed-in" ? session.user : null);
  if (!shown) return children(null);
  if (chief === undefined) {
    const line = chiefRowLine({ setup, mate: undefined });
    return children({
      name,
      works: false,
      dot: setup === "stopped" ? "attention" : null,
      setup: line?.kind === "setup" ? line.state : null,
      current: currentPage,
      onOpen: onOpenPage,
    });
  }
  return (
    <MenuMateLine
      candidate={chief}
      coming={coming}
      conversationsRead={conversationsRead}
      timestampFormat={timestampFormat}
    >
      {(read) => {
        const line = chiefRowLine({ setup, mate: read });
        const opens = chiefRowOpens({ listed: true, line });
        return children({
          name,
          face: read.face,
          works: read.state === "working",
          dot:
            setup === "stopped" || read.state === "needs" || read.second.kind === "sign-in"
              ? "attention"
              : read.unseen
                ? "unread"
                : null,
          setup: line?.kind === "setup" ? line.state : null,
          line: line?.kind === "mate" && line.second.kind === "coming" ? read.line : undefined,
          current: currentPage || currentMate,
          onOpen: opens === "mate" ? () => onOpenMate(chief) : onOpenPage,
        });
      }}
    </MenuMateLine>
  );
}
