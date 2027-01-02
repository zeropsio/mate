/**
 * A Mate on its project's page, one of the page's rows (`PageRow`): its 40 px face carrying its
 * state as the menu's does, whose it is on the face's corner where it is not the reader's; its
 * name, the automated mark and when it last moved beside it, giving way before the name does;
 * its last words on one line (two on a phone). At its end its Vault (none on a colleague's, its room
 * kept) and its app's button (its room kept too), so they stand in straight columns down the list,
 * then the arrow: the row opens the Mate's page. On a phone both stand on a line under its words.
 * What it needs of the person is one press before them. A part of its app that did not build is
 * said on its line in red, in its last words' place.
 */
import {
  mateMainPreviewOf,
  type MateMainPreviewRead,
} from "@t3tools/client-runtime/data/projections/work";
import type { ChangeSites } from "@t3tools/client-runtime/zerops/changeSites";
import { MAIN_PREVIEW_WORDS } from "@t3tools/client-runtime/zerops/mainPreview";
import { Atom } from "effect/reactivity";
import { useMemo, type ReactElement, type ReactNode } from "react";

import { PageRow, RowOpens } from "~/components/settingsNext/pageRows";
import { Dot } from "~/components/ui/dot";
import { Text } from "~/components/ui/text";
import { useIsMobile } from "~/hooks/useMediaQuery";
import { cn } from "~/lib/utils";
import { useAccountOrgId, useProjection } from "~/zerops/accountData";

import { OpenApp, OpenAppSeat } from "../addresses/OpenApp";
import { PlaceDoors } from "../place/PlaceDoors";
import type { MateRowProps } from "../system/MateRow";

export type ProjectMateRowProps = Omit<MateRowProps, "actions" | "crew"> & {
  /** The verb its container needs, one press: Sign in, Start. Its conversation is the menu's. */
  readonly fix?: ReactNode;
  /** Whose app its button opens (`useMateApp`); none while it comes up, goes or is outside HQ. */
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
  const app = useMateApp(of);
  const broken = app?.changed.find(({ mark }) => mark === "failed");
  const said = line ?? reading.text;
  const doors =
    phone && app === undefined && (vault === undefined || theirs) ? undefined : (
      <PlaceDoors
        look="row"
        name={name}
        opens={
          app === undefined ? (
            <OpenAppSeat />
          ) : (
            <OpenApp
              keeps
              of={MAIN_PREVIEW_WORDS.title(name)}
              parts={app.changed}
              place={app.place}
            />
          )
        }
        vault={vault === undefined ? undefined : { link: vault }}
        vaultHidden={theirs}
      />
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
        below={phone ? doors : undefined}
        end={<RowOpens />}
        fix={fix}
        lead={<span className="relative flex size-8 items-center justify-center">{face}</span>}
        line={
          broken !== undefined && line === undefined ? (
            <span className="inline-flex min-w-0 items-center gap-2 text-status-failed-text">
              <Dot tone="danger" />
              {didntBuild(broken.name)}
            </span>
          ) : said === undefined ? undefined : (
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
        reach={phone ? undefined : doors}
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

const didntBuild = (part: string) => `Didn’t build: ${part}`;

/**
 * A Mate's app, for its row: its merged code running in its workspace, by its parts. None where
 * nothing of it opens; its own page says why (`MateMainPreview`).
 */
function useMateApp(of: ProjectMateRowProps["app"]): ChangeSites | undefined {
  const orgId = useAccountOrgId();
  const groupId = of?.groupId;
  const mateProjectId = of?.mateProjectId;
  const key = useMemo(
    () =>
      orgId === null || groupId === undefined || mateProjectId === undefined
        ? null
        : { orgId, appId: groupId, mateProjectId },
    [groupId, mateProjectId, orgId],
  );
  const read = useProjection(mateMainPreviewOf, key, READING);
  // Stopped, nothing of it serves; with nothing merged, nothing runs.
  if (read.standing === "stopped" || read.standing === "none") return undefined;
  return read.sites === undefined || read.sites.changed.length === 0 ? undefined : read.sites;
}
