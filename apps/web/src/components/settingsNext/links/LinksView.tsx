/**
 * A project's public links, its page under the project: everything a Mate or a person put at a link
 * anyone may open without signing in, newest first. Each its title, who made it, until when it
 * opens, and Copy; to whoever may push to the project's code, Extend and Turn off, which asks once.
 */
import { CalendarPlusIcon, LinkIcon } from "lucide-react";
import type { ReactNode } from "react";

import { linkMakerWords } from "~/zerops/appLinks.logic";
import type { LinkMaker, LinkRowView, LinksPageView } from "~/zerops/useAppLinks";

import { MateFace, PersonAvatar } from "../../zerops/primitives";
import { Button } from "../../ui/button";
import { CopyButton } from "../../ui/copy-button";
import { Failure } from "../../ui/failure";
import { Loading } from "../../ui/loading";
import { LogoTile } from "../../ui/logo-tile";
import { PageBody } from "../../ui/page";
import { Spinner } from "../../ui/spinner";
import { Text } from "../../ui/text";
import { TurnOffLink } from "../../zerops/TurnOffLink";
import { PageRow, PageRows } from "../pageRows";

/** Who made a link: their face, as every surface draws a Mate or a person. */
function MakerFace({ maker }: { readonly maker: LinkMaker }) {
  if (maker.kind === "mate")
    return <MateFace shape={maker.shape} size={32} state="idle" tint={maker.tint} />;
  if (maker.kind === "person")
    return <PersonAvatar name={maker.name} picture={maker.picture} size={32} />;
  return <PersonAvatar nobody size={32} />;
}

/** A press's icon, or its spinner while that press is under way. */
function PressIcon({ busy, children }: { readonly busy: boolean; readonly children: ReactNode }) {
  return busy ? <Spinner aria-label="Working" /> : children;
}

function LinkRow({
  row,
  may,
  onExtend,
  onTurnOff,
}: {
  readonly row: LinkRowView;
  readonly may: boolean | undefined;
  readonly onExtend: () => void;
  readonly onTurnOff: () => void;
}) {
  const held = row.busy !== null || may !== true;
  return (
    <div className="grid min-w-0" data-zerops-link={row.id}>
      <PageRow
        end={
          <span className="flex items-center gap-1">
            <CopyButton label={`the link of ${row.title}`} value={row.url} />
            {may === false ? null : (
              <>
                <Button disabled={held} onClick={onExtend} size="sm" variant="ghost">
                  <PressIcon busy={row.busy === "extend"}>
                    <CalendarPlusIcon />
                  </PressIcon>
                  Extend
                </Button>
                <TurnOffLink busy={row.busy === "withdraw"} disabled={held} onTurnOff={onTurnOff} />
              </>
            )}
          </span>
        }
        lead={<MakerFace maker={row.maker} />}
        line={`${linkMakerWords(row.maker)} · ${row.until}`}
        title={row.title}
      />
      {row.alert === null ? null : (
        <div className="ps-16 pe-5 pb-2.5">
          <Failure cause={row.alert} role="alert" size="line" />
        </div>
      )}
    </div>
  );
}

/** The project's public links under its page's one line: the rows, or how to make one. */
export function LinksView({
  view,
  onExtend,
  onTurnOff,
  onAgain,
}: {
  readonly view: LinksPageView;
  readonly onExtend: (row: LinkRowView) => void;
  readonly onTurnOff: (row: LinkRowView) => void;
  readonly onAgain: () => void;
}) {
  return (
    <PageBody data-zerops-surface="project-links">
      {view.kind === "reading" ? (
        <PageRows>
          <Loading count={2} label="Reading the project's links" />
        </PageRows>
      ) : view.kind === "failed" ? (
        <Failure
          action={
            <Button onClick={onAgain} size="sm" variant="secondary">
              Try again
            </Button>
          }
          cause={view.words}
          size="line"
        />
      ) : (
        <div className="grid min-w-0 gap-3">
          <PageRows>
            {view.rows.length === 0 ? (
              <PageRow
                lead={
                  <LogoTile>
                    <LinkIcon />
                  </LogoTile>
                }
                line="Make one beside a page's title in a conversation, or ask your Mate"
                title={<span className="text-muted-foreground">No public links yet</span>}
              />
            ) : (
              view.rows.map((row) => (
                <LinkRow
                  key={row.id}
                  may={view.may}
                  onExtend={() => {
                    onExtend(row);
                  }}
                  onTurnOff={() => {
                    onTurnOff(row);
                  }}
                  row={row}
                />
              ))
            )}
          </PageRows>
          {view.stale ? (
            <Text render={<p />} variant="note">
              The links could not be read again just now: these are the last ones read.
            </Text>
          ) : null}
        </div>
      )}
    </PageBody>
  );
}
