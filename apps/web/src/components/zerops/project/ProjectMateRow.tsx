/**
 * A Mate on its project's page, one of the page's rows (`PageRow`): its 40 px face carrying its
 * state as the menu's does, whose it is on the face's corner where it is not the reader's; its
 * name, the automated mark and when it last moved beside it, giving way before the name does;
 * its last words on one line (two on a phone). At its end its app's button (under its words on a
 * phone), its Vault (none on a colleague's, its room kept so the arrows stand in one column) and
 * the arrow: the row opens the Mate's page. What it needs of the person is one press before them.
 */
import {
  mateMainPreviewOf,
  type MateMainPreviewRead,
} from "@t3tools/client-runtime/data/projections/work";
import { Atom } from "effect/reactivity";
import { useMemo, type ReactElement, type ReactNode } from "react";

import { PageRow, RowOpens } from "~/components/settingsNext/pageRows";
import { Text } from "~/components/ui/text";
import { useIsMobile } from "~/hooks/useMediaQuery";
import { cn } from "~/lib/utils";
import { useAccountOrgId, useProjection } from "~/zerops/accountData";

import { ChangeSiteTiles } from "../addresses/ChangeSiteTiles";
import { PlaceDoors } from "../place/PlaceDoors";
import type { MateRowProps } from "../system/MateRow";

export type ProjectMateRowProps = Omit<MateRowProps, "actions" | "crew"> & {
  /** The verb its container needs, one press: Sign in, Start. Its conversation is the menu's. */
  readonly fix?: ReactNode;
  /** Whose app its button opens (`MateAppTile`); none while it comes up, goes or is outside HQ. */
  readonly app?: { readonly groupId: string; readonly mateProjectId: string } | undefined;
  /** Its vault's page, as a link element. */
  readonly vault?: ReactElement | undefined;
  /** A colleague's: its Vault is not drawn, its room kept. */
  readonly theirs: boolean;
};

export function ProjectMateRow({
  name,
  face,
  time,
  reading,
  line,
  onOpen,
  mark,
  fix,
  app: of,
  vault,
  theirs,
}: ProjectMateRowProps) {
  const phone = useIsMobile();
  const app =
    of === undefined ? undefined : (
      <MateAppTile groupId={of.groupId} mateProjectId={of.mateProjectId} />
    );
  const said = line ?? reading.text;
  const door =
    vault === undefined ? null : (
      <span className={cn("flex", theirs && "invisible max-sm:hidden")}>
        <PlaceDoors look="row" name={name} vault={{ link: vault }} />
      </span>
    );
  return (
    <div data-zerops-surface="card-mate">
      <PageRow
        badges={
          <span className="flex items-center gap-1.5 text-muted-foreground">
            {mark}
            {time === null || time === undefined ? null : (
              <Text
                className="flex items-center gap-1.5 whitespace-nowrap"
                render={<span />}
                variant="meta"
              >
                {time}
              </Text>
            )}
          </span>
        }
        below={phone ? app : undefined}
        end={<RowOpens />}
        fix={fix}
        lead={<span className="relative flex size-8 items-center justify-center">{face}</span>}
        line={
          said === undefined ? undefined : (
            <span
              className={cn(
                "line-clamp-1 max-sm:line-clamp-2",
                reading.tone === "failed"
                  ? "text-status-failed-text"
                  : reading.tone === "ink" && line === undefined
                    ? "text-foreground"
                    : undefined,
              )}
            >
              {said}
            </span>
          )
        }
        onPress={onOpen}
        reach={
          phone ? (
            (door ?? undefined)
          ) : (
            <>
              {app}
              {door}
            </>
          )
        }
        title={name}
      />
    </div>
  );
}

const READING = Atom.make<MateMainPreviewRead>({
  name: "",
  standing: "reading",
  sites: undefined,
  update: "no",
});

/**
 * A Mate's app on its row: its merged code running in its workspace, by its parts as named
 * buttons, the main part only and the rest behind `+N` (`ChangeSiteTiles`). Nothing where nothing
 * of it opens; its own page says why (`MateMainPreview`).
 */
function MateAppTile({
  groupId,
  mateProjectId,
}: {
  readonly groupId: string;
  readonly mateProjectId: string;
}) {
  const orgId = useAccountOrgId();
  const key = useMemo(
    () => (orgId === null ? null : { orgId, appId: groupId, mateProjectId }),
    [groupId, mateProjectId, orgId],
  );
  const read = useProjection(mateMainPreviewOf, key, READING);
  // Stopped, nothing of it serves; with nothing merged, nothing runs.
  if (read.standing === "stopped" || read.standing === "none") return null;
  if (read.sites === undefined || read.sites.changed.length === 0) return null;
  return <ChangeSiteTiles most={1} oneLine parts={read.sites.changed} place={read.sites.place} />;
}
