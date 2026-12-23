/**
 * A project's public links, its Links page under the project: everything a Mate or a person put at
 * a link anyone may open without signing in, newest first. Each its title, who made it, until when it
 * opens, and Copy; to whoever may push to the project's code, Extend and Turn off.
 */
import { CalendarPlusIcon, Link2Icon, Link2OffIcon } from "lucide-react";
import type { ReactNode } from "react";

import { linkMakerWords } from "~/zerops/appLinks.logic";
import type { LinkMaker, LinkRowView, LinksPageView } from "~/zerops/useAppLinks";

import { MateFace, PersonAvatar } from "../../zerops/primitives";
import { Button } from "../../ui/button";
import { Card } from "../../ui/card";
import { CopyButton } from "../../ui/copy-button";
import { EmptyState } from "../../ui/empty";
import { Failure } from "../../ui/failure";
import { List } from "../../ui/list";
import { Loading } from "../../ui/loading";
import { LogoTile } from "../../ui/logo-tile";
import { Row } from "../../ui/row";
import { Section } from "../../ui/section";
import { Spinner } from "../../ui/spinner";
import { Text } from "../../ui/text";

/** What the page is for, under its title. */
const LINKS_LINE =
  "Anyone with a link can open what is behind it, without signing in. A link opens for 90 days after it was made or last changed.";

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
    <div className="grid min-w-0 gap-1 py-1" data-zerops-link={row.id}>
      <Row
        control={
          <div className="flex items-center gap-1">
            <CopyButton label={`the link of ${row.title}`} value={row.url} />
            {may === false ? null : (
              <>
                <Button disabled={held} onClick={onExtend} size="sm" variant="ghost">
                  <PressIcon busy={row.busy === "extend"}>
                    <CalendarPlusIcon />
                  </PressIcon>
                  Extend
                </Button>
                <Button disabled={held} onClick={onTurnOff} size="sm" variant="destructive-ghost">
                  <PressIcon busy={row.busy === "withdraw"}>
                    <Link2OffIcon />
                  </PressIcon>
                  Turn off
                </Button>
              </>
            )}
          </div>
        }
        lead={<MakerFace maker={row.maker} />}
        line={`${linkMakerWords(row.maker)} · ${row.until}`}
        title={row.title}
      />
      {row.alert === null ? null : (
        <div className="px-3">
          <Failure cause={row.alert} role="alert" size="line" />
        </div>
      )}
    </div>
  );
}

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
    <Section
      {...(view.kind === "known" && view.rows.length > 0 ? { count: view.rows.length } : {})}
      data-zerops-surface="project-links"
      line={LINKS_LINE}
      title="Public links"
    >
      {view.kind === "reading" ? (
        <Card size="rows">
          <Loading count={2} label="Reading the project's links" />
        </Card>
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
      ) : view.rows.length === 0 ? (
        <Card variant="well">
          <EmptyState
            mark={
              <LogoTile>
                <Link2Icon />
              </LogoTile>
            }
            size="list"
          >
            No public links. Make one beside a page's title in a conversation, or ask your Mate for
            one.
          </EmptyState>
        </Card>
      ) : (
        <Card size="rows">
          <List>
            {view.rows.map((row) => (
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
            ))}
          </List>
        </Card>
      )}
      {view.kind === "known" && view.stale ? (
        <Text render={<p />} variant="note">
          The links could not be read again just now: these are the last ones read.
        </Text>
      ) : null}
    </Section>
  );
}
