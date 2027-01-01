/**
 * The project's designs on its page (the owner, 27 Dec: "5 last active with list to show all on my
 * mate"): the five HQ says were touched last, in HQ's order, each the Design panel list's own card
 * (`DesignRow`): its name, who drew it last and when, its first page; *Show all* opens that list.
 * Both open on the person's own Mate in the project, the one they used last (`fixMateChoice`);
 * with none of their own, the press is the page's own *Add a Mate*: never a colleague's Mate.
 *
 * Everything but the pictures comes with the navigation that brings the project's Mates
 * (`projectDesigns`), so the section stands with the page while every Mate sleeps, and nothing else
 * is asked in the opening. A project with no design has no section, and none stands while HQ has
 * not said, nor once it withdraws them: never "none" before it knows, no waiting state.
 *
 * A card's menu copies its design to another project or downloads it, in place (`DesignOut`).
 *
 * A card's picture comes after the page has opened, and only for a card in sight
 * (`ProjectDesignPicture`). Until then the list's own waiting sheet stands.
 */
import { lazy, Suspense, useCallback, useMemo, useState } from "react";

import { Button } from "~/components/ui/button";
import { PictureFrame } from "~/components/ui/picture-frame";
import { Section } from "~/components/ui/section";
import { useRightPanelStore } from "~/rightPanelStore";
import { useAccountOrgId, useProjection } from "~/zerops/accountData";
import { useConnectedMate, useGroupMates } from "~/zerops/fixMates";
import { fixMateChoice } from "~/zerops/fixRequest";
import { useDesignDrawers } from "~/zerops/designs/useDesign";
import { useNowMs } from "~/zerops/useNowMs";
import { useOpenMate } from "~/zerops/useOpenMate";
import {
  projectDesigns,
  type ProjectDesignsRead,
} from "@t3tools/client-runtime/data/projections/project";
import { Atom } from "effect/reactivity";

import { DesignDrawers } from "../designs/panel/DesignDrawers";
import type { DesignAct } from "../designs/panel/DesignActs";
import { DesignRow } from "../designs/panel/DesignRow";

const UNSAID = Atom.make<ProjectDesignsRead | undefined>(undefined);
/** The pictures' code comes once the page has a design to picture: the opening never loads it. */
const FirstPage = lazy(() =>
  import("./ProjectDesignPicture").then((module) => ({ default: module.FirstPage })),
);

const CopyDesignDialog = lazy(() =>
  import("../designs/panel/DesignOut").then((module) => ({ default: module.CopyDesignDialog })),
);
const DownloadDesign = lazy(() =>
  import("../designs/panel/DesignOut").then((module) => ({ default: module.DownloadDesign })),
);

export function ProjectDesigns(props: {
  /** The project (HQ's application). */
  readonly groupId: string;
  /** The page's own *Add a Mate*: what a press offers where the person has no Mate here. */
  readonly onAddMate: () => void;
}) {
  const { groupId, onAddMate } = props;
  const orgId = useAccountOrgId();
  const designs = useProjection(
    projectDesigns,
    orgId === null ? null : { orgId, appId: groupId },
    UNSAID,
  );
  // Not known as the page drew (HQ's first read of the project's designs still runs): they come
  // at its next opening, never pushing the page down under the person now.
  const [knownAsDrawn] = useState(designs !== undefined);
  const mates = useGroupMates(groupId);
  const mate = useMemo(() => (mates === null ? null : (fixMateChoice(mates)[0] ?? null)), [mates]);
  const openMate = useOpenMate();
  // A design's files are its Mate's to give: taken out of the project while that Mate is there.
  const files = useConnectedMate(mate?.mateProjectId);
  const [taking, setTaking] = useState<{
    readonly act: DesignAct;
    readonly path: string;
    readonly name: string;
  } | null>(null);
  const out =
    taking === null || files === null
      ? null
      : {
          environmentId: files,
          path: taking.path,
          name: taking.name,
          onClose: () => setTaking(null),
        };
  // One press, one outcome: the person's own Mate, else the page's Add a Mate; nothing until known.
  const open = useCallback(
    (then: Parameters<typeof openMate>[1]) => {
      if (mates === null) return;
      if (mate === null) {
        onAddMate();
        return;
      }
      openMate({ projectId: mate.mateProjectId }, then);
    },
    [mate, mates, onAddMate, openMate],
  );
  const drawersOf = useDesignDrawers(null);
  const now = useNowMs();
  if (!knownAsDrawn || designs === undefined || designs.recent.length === 0) return null;
  return (
    <Section
      action={
        // Its words end at the column's edge, its press's room past it.
        <span className="-me-2.5 flex">
          <Button
            disabled={mates === null}
            // The list itself, whatever tab was last in hand: its own tab (the one a design's ‹
            // turns into), beside every design open there, which all stay.
            onClick={() =>
              open((conversation) => {
                const panel = useRightPanelStore.getState();
                panel.addDesign(conversation);
                panel.startDesign(conversation, null);
              })
            }
            size="sm"
            variant="ghost"
          >
            Show all
          </Button>
        </span>
      }
      count={designs.count > 1 ? designs.count : undefined}
      data-zerops-step="designs"
      title="Designs"
    >
      {/* One row of five equal cells, the page's own 12 px between them, the first and the last
          flush with the column; fewer stand from the left. On a phone a sideways row, the last
          card cut by the edge. */}
      <ul
        aria-label="Designs"
        className="grid grid-cols-5 gap-3 max-sm:-mx-4 max-sm:flex max-sm:snap-x max-sm:snap-mandatory max-sm:overflow-x-auto max-sm:scroll-px-4 max-sm:px-4"
      >
        {designs.recent.map((design) => (
          <li
            className="min-w-0 max-sm:w-40 max-sm:flex-none max-sm:snap-start"
            key={design.summary.path}
          >
            <DesignRow
              design={design.summary}
              drawers={<DesignDrawers by={drawersOf(design.summary)} />}
              mate=""
              now={now}
              onAct={
                files === null
                  ? undefined
                  : (act) =>
                      setTaking({ act, path: design.summary.path, name: design.summary.name })
              }
              onOpen={() =>
                open((conversation) =>
                  useRightPanelStore
                    .getState()
                    .openDesign(conversation, design.summary.path, design.summary.name),
                )
              }
              picture={() => (
                <Suspense fallback={<WaitingSheet />}>
                  <FirstPage design={design} groupId={groupId} />
                </Suspense>
              )}
              size="small"
              waiting={false}
            />
          </li>
        ))}
      </ul>
      {out === null ? null : (
        <Suspense fallback={null}>
          {taking?.act === "download" ? (
            <DownloadDesign {...out} key={out.path} />
          ) : (
            <CopyDesignDialog {...out} groupId={groupId} />
          )}
        </Suspense>
      )}
    </Section>
  );
}

/** The card's waiting sheet, its frame's size already, while the pictures' code comes. */
function WaitingSheet() {
  return (
    <PictureFrame className="aspect-[16/10] w-full" render={<span />} size="control" waiting />
  );
}
