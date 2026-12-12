import { Link, useNavigate } from "@tanstack/react-router";
import { mateCardState, type MateCardRead } from "@t3tools/client-runtime/data/mateCard";
import type { ProjectMate } from "@t3tools/client-runtime/data/projections/mate";
import { zeropsProjectUrl } from "@t3tools/client-runtime/zerops/gui";

import { mateOperationPresses } from "~/components/zerops/mateActions/mateMenu.logic";
import { useMateActions } from "~/components/zerops/mateActions/useMateActions";
import { MateCard } from "~/components/zerops/primitives/MateCard";

import { mateSettingsLocation } from "./mates.logic";
import { MateRowReading } from "./useMateConfigurationReading";

/**
 * One Mate's card: its answer (`mateCards`) joined with its one state (`MateRowReading`'s
 * `canWork`) through `mateCardState`. Its fix opens the Mate's page, which carries the same fix
 * as its primary with the verb's own dialog; its stopped operation's End and Continue
 * (`mateOperationPresses`) act here, with their own dialogs.
 */
export function MateCardItem({
  groupId,
  member,
  card,
  whose,
}: {
  readonly groupId: string;
  readonly member: ProjectMate;
  readonly card: MateCardRead;
  readonly whose: boolean;
}) {
  const navigate = useNavigate();
  const page = mateSettingsLocation(groupId, member.key);
  const actions = useMateActions();
  return (
    <>
      <MateRowReading member={member}>
        {(read) =>
          read === undefined ? null : (
            <MateCard
              automated={card.automated}
              cost={card.costCents}
              face={card.opens || read.coming ? read.face : { ...read.face, state: "idle" }}
              name={read.name}
              onFix={card.opens ? () => void navigate(page) : undefined}
              operation={
                read.coming || read.candidate === undefined
                  ? undefined
                  : mateOperationPresses(actions.actionsFor(read.candidate).entries)
              }
              // The reader who opens its page reads its project, on Zerops too.
              platformHref={
                card.opens && card.projectId !== null ? zeropsProjectUrl(card.projectId) : undefined
              }
              render={card.opens ? <Link {...page} /> : undefined}
              state={mateCardState(card, read.chip)}
              whose={whose ? card.whose : undefined}
              work={card.work}
            />
          )
        }
      </MateRowReading>
      {actions.dialogs}
    </>
  );
}
