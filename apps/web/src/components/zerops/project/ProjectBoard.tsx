/**
 * The project's Task Board on its page: the drawing that heads the Board, everyone's work counted
 * at each step of its way from the Backlog to what production runs (`workWay`), as one card whose
 * press opens the Board. The drawing is a picture there: the whole card is the one press. Where HQ cannot say the work, a row in its words leads
 * there.
 */
import { BoardHelp } from "../projectAutomation/BoardHelp";
import { workWay, type WorkWayRead } from "@t3tools/client-runtime/data/projections/work";
import { MATE_BAR_WORDS } from "@t3tools/client-runtime/zerops/mateBar";
import { Link } from "@tanstack/react-router";
import { Atom } from "effect/reactivity";
import { ChevronRightIcon } from "lucide-react";

import { PageRow, PageRows, RowOpens } from "~/components/settingsNext/pageRows";
import { Card } from "~/components/ui/card";
import { Loading } from "~/components/ui/loading";
import { Section } from "~/components/ui/section";
import { useAccountOrgId, useProjection } from "~/zerops/accountData";

import { EVERYONE_LEAD } from "../projectAutomation/BoardWay";
import { WayFrame, WayFrameHeld } from "../workWay/WorkWay";
import { WAY_AT_REST, type WayPlace } from "../workWay/workWay.logic";

const READING = Atom.make<WorkWayRead>({ kind: "reading" });

export function ProjectBoard({
  groupId,
  merged,
  places,
}: {
  /** The project (HQ's application). */
  readonly groupId: string;
  /** Merged changes the next release carries, as HQ counts them; `null`: none said. */
  readonly merged: number | null;
  /** The places main and other branches build (`wayPlacesOf`). */
  readonly places: ReadonlyArray<WayPlace>;
}) {
  const orgId = useAccountOrgId();
  const way = useProjection(workWay, orgId === null ? null : { orgId, appId: groupId }, READING);
  const board = <Link params={{ groupId }} to="/group/$groupId/board" />;
  return (
    <Section data-zerops-step="board" help={<BoardHelp />} title={MATE_BAR_WORDS.taskBoard}>
      {way.kind === "unavailable" ? (
        <PageRows>
          <PageRow
            end={<RowOpens />}
            line="Its work could not be read."
            render={board}
            title={MATE_BAR_WORDS.openBoard}
          />
        </PageRows>
      ) : (
        <Card aria-label={MATE_BAR_WORDS.openBoard} pressable render={board}>
          {/* The arrow stands in the rows' end column, 20 px from the card's edge; the drawing keeps
              clear of it, and as much on its other side, so it stays centred. */}
          <div className="relative px-12 py-4 max-sm:px-3">
            {way.kind === "reading" ? (
              <>
                <WayFrameHeld merged={merged} places={places} />
                <Loading className="absolute inset-0" label="Reading the Board" shape="area" />
              </>
            ) : (
              <WayFrame
                backlog={way.backlog}
                drafts={way.drafts}
                lead={EVERYONE_LEAD}
                merged={merged}
                places={places}
                review={way.review}
                shown={WAY_AT_REST}
              />
            )}
            <ChevronRightIcon
              aria-hidden="true"
              className="absolute inset-y-0 end-5 my-auto size-4 text-muted-foreground max-sm:hidden"
            />
          </div>
        </Card>
      )}
    </Section>
  );
}
