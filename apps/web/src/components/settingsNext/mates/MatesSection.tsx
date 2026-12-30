import type { MateCardsRead } from "@t3tools/client-runtime/data/mateCard";
import {
  projectMatesInOrder,
  type ProjectMate,
} from "@t3tools/client-runtime/data/projections/mate";
import { mateCards } from "@t3tools/client-runtime/data/projections/work";
import { Atom } from "effect/reactivity";
import type { ReactElement } from "react";

import { useAccountOrgId, useProjection } from "~/zerops/accountData";

import { MateCardItem } from "./MateCardItem";

const NO_PROJECT_MATES = Atom.make<ReadonlyArray<ProjectMate> | undefined>(undefined);
const NO_CARDS = Atom.make<MateCardsRead>({ read: "reading", cards: [], whoseTogether: undefined });

/**
 * The project's Mates as cards in the project's order (`projectMatesInOrder`, `mateCards`), with
 * their cost where `cost` asks; `reading` until both are read. Overview and Places draw them.
 */
export function useProjectMateCards(
  groupId: string,
  cost: boolean,
):
  | { readonly read: "reading" }
  | {
      readonly read: "known";
      readonly whoseTogether: string | undefined;
      readonly cards: ReadonlyArray<ReactElement>;
    } {
  const orgId = useAccountOrgId();
  const members = useProjection(
    projectMatesInOrder,
    orgId === null ? null : { orgId, groupId },
    NO_PROJECT_MATES,
  );
  const cards = useProjection(
    mateCards,
    orgId === null ? null : { orgId, groupId, cost },
    NO_CARDS,
  );
  if (members === undefined || cards.read === "reading") return { read: "reading" };
  return {
    read: "known",
    whoseTogether: cards.whoseTogether,
    cards: members.flatMap((member) => {
      const card = cards.cards.find(({ key }) => key === member.key);
      return card === undefined
        ? []
        : [
            <MateCardItem
              card={card}
              groupId={groupId}
              key={member.key}
              member={member}
              whose={cards.whoseTogether === undefined}
            />,
          ];
    }),
  };
}
