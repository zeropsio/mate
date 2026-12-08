import { useAtomValue } from "@effect/atom-react";
import { Link } from "@tanstack/react-router";
import {
  projectMatesInOrder,
  type ProjectMate,
} from "@t3tools/client-runtime/data/projections/mate";
import type { ApplicationLadder } from "@t3tools/client-runtime/zerops";
import { Atom } from "effect/reactivity";

import { useAccountDataOptional, useAccountOrgId, useProjection } from "~/zerops/accountData";
import { useAddMateDoor } from "~/zerops/addMateDoor";
import { menuTreeAtom } from "~/zerops/menuRows";
import { useAddMate } from "~/zerops/newMate";
import { useAppMergers } from "~/zerops/useAppMergers";
import { usePersonNames } from "~/zerops/useZeropsMateOwners";

import { MatesDraftRule } from "./MatesDraftRule";
import { AddMateButton, MatesView, SettingsMateRow } from "./MatesView";
import { mateSettingsLocation, mateTabOffers } from "./mates.logic";
import { MateRowReading } from "./useMateConfigurationReading";

const NO_PROJECT_MATES = Atom.make<ReadonlyArray<ProjectMate> | undefined>(undefined);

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
  // In the order the menu's group draws them (`projectMatesInOrder`).
  const members = useProjection(
    projectMatesInOrder,
    orgId === null ? null : { orgId, groupId },
    NO_PROJECT_MATES,
  );
  const door = useAddMateDoor()(groupId);
  const retry = useAccountDataOptional()?.retry;
  const addMate = useAddMate();
  const app = useAppMergers(groupId);
  const names = usePersonNames(orgId ?? undefined);
  const offers = mateTabOffers(door.kind);
  const add = offers.addMate && <AddMateButton onSelect={() => addMate(groupId)} />;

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
  if (members === undefined) return <MatesView kind="loading" add={add} />;

  // Each row from its Mates row reading (`MateRowReading`): it opens the Mate's page where the
  // reader may open it.
  function row(member: ProjectMate) {
    return (
      <MateRowReading key={member.key} member={member}>
        {(read) =>
          read === undefined ? null : (
            <SettingsMateRow
              name={read.name}
              face={read.reading.opens || read.coming ? read.face : { ...read.face, state: "idle" }}
              state={read.reading.state}
              meta={read.reading.meta}
              automated={read.reading.automated}
              render={
                read.reading.opens ? (
                  <Link {...mateSettingsLocation(groupId, member.key)} />
                ) : undefined
              }
            />
          )
        }
      </MateRowReading>
    );
  }
  return (
    <MatesView
      kind="list"
      rows={members.map(row)}
      add={add}
      drafts={<MatesDraftRule app={app} ladder={ladder} nameOf={names} />}
    />
  );
}
