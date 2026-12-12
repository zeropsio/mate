import { useAtomValue } from "@effect/atom-react";
import type { MateCardsRead } from "@t3tools/client-runtime/data/mateCard";
import {
  projectMatesInOrder,
  type ProjectMate,
} from "@t3tools/client-runtime/data/projections/mate";
import { mateCards } from "@t3tools/client-runtime/data/projections/work";
import type { ApplicationLadder } from "@t3tools/client-runtime/zerops";
import { Atom } from "effect/reactivity";
import type { ReactElement } from "react";

import { AddCard, AddCardStandIn } from "~/components/ui/add-card";
import { useAccountDataOptional, useAccountOrgId, useProjection } from "~/zerops/accountData";
import { useAddMateDoor } from "~/zerops/addMateDoor";
import { menuTreeAtom } from "~/zerops/menuRows";
import { useAddMate } from "~/zerops/newMate";
import { useAppMergers } from "~/zerops/useAppMergers";
import { usePersonNames } from "~/zerops/useZeropsMateOwners";

import { MateCardItem } from "./MateCardItem";
import { MatesDraftRule } from "./MatesDraftRule";
import { MatesView } from "./MatesView";
import { mateTabOffers } from "./mates.logic";

const NO_PROJECT_MATES = Atom.make<ReadonlyArray<ProjectMate> | undefined>(undefined);
const NO_CARDS = Atom.make<MateCardsRead>({ read: "reading", cards: [], whoseTogether: undefined });

export function MatesSection({
  groupId,
  ladder,
}: {
  readonly groupId: string;
  /** The application's ladder, which words how its drafts start. */
  readonly ladder: ApplicationLadder | undefined;
}) {
  const tree = useAtomValue(menuTreeAtom);
  const orgId = useAccountOrgId();
  const members = useProjection(
    projectMatesInOrder,
    orgId === null ? null : { orgId, groupId },
    NO_PROJECT_MATES,
  );
  const cards = useProjection(
    mateCards,
    orgId === null ? null : { orgId, groupId, cost: true },
    NO_CARDS,
  );
  const retry = useAccountDataOptional()?.retry;
  const app = useAppMergers(groupId);
  const names = usePersonNames(orgId ?? undefined);
  const add = <AddMateCard groupId={groupId} wide={(members?.length ?? 0) === 0} />;

  if (tree.state === "refused" || tree.state === "unreachable") {
    return (
      <MatesView
        kind="failure"
        add={add}
        retry={retry}
        cause={
          tree.state === "refused"
            ? "HQ refused the Mates list."
            : "HQ couldn’t read the Mates list."
        }
      />
    );
  }
  if (members === undefined || cards.read === "reading") {
    return <MatesView add={add} count={members?.length} kind="loading" />;
  }
  const items = members.flatMap((member) => {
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
  });
  return (
    <MatesView
      kind="list"
      cards={items}
      whoseTogether={cards.whoseTogether}
      add={add}
      drafts={<MatesDraftRule app={app} ladder={ladder} nameOf={names} />}
    />
  );
}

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

/** `Add a Mate` at a list of Mates' end, where the project's door offers it (`mateTabOffers`). */
export function AddMateCard({
  groupId,
  wide,
}: {
  readonly groupId: string;
  readonly wide: boolean;
}) {
  const door = useAddMateDoor()(groupId);
  const addMate = useAddMate();
  // While HQ has not said, its place is held, so the list does not grow when it says.
  if (door.kind === "unknown") return <AddCardStandIn wide={wide} />;
  if (!mateTabOffers(door.kind).addMate) return null;
  return (
    <AddCard
      line="Its own workspace and Previews"
      onSelect={() => addMate(groupId)}
      title="Add a Mate"
      wide={wide}
    />
  );
}
