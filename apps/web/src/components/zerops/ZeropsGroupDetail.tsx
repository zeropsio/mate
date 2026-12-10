/**
 * A change's own page, at its own route and in a conversation's panel: its review under the
 * project's pill. Structural only: what the review says is `ZeropsChangeReview`'s.
 */
import { useId } from "react";

import { ProjectPagePill } from "./ProjectPagePill";
import { ZeropsHostedFrame } from "./landing/ZeropsHostedFrame";
import { Crumbs, usePageTrail } from "./system";
import { ZeropsChangeReview } from "./review/ZeropsChangeReview";
import { useProjectName } from "~/zerops/projectDoor";

/**
 * A change's own page: its review, at its own address (pass 17).
 *
 * The page and the dialog that opens over the conversation are one surface in two frames — the
 * same sections, in the same words, in a column the conversation's width. The page is the review:
 * nothing opens over it, and its one button is pinned in view.
 *
 * `#4` used to be a link into Gitea, which was a sign-in page for everybody. Everything a change is
 * — its description, files, conversation and commits — is read here from HQ, as the person.
 */
export function ZeropsChangeDetailPage({
  groupId,
  repository,
  number,
  pill,
}: {
  readonly groupId: string;
  readonly repository: string;
  readonly number: number;
  /**
   * The project's pill over the page, given by its route (`ZeropsChangeRoutePage`). In a conversation's
   * panel the page stands under the conversation's own pill and takes none: one pill per surface.
   */
  readonly pill?: React.ReactNode;
}) {
  // A pill names the project, the page's own or the conversation's: the trail holds no step of it.
  const trail = usePageTrail({ here: `#${String(number)}` });
  const titleId = useId();
  return (
    // The trail heads the review's title, as a project's page heads its own: no bar of its own
    // over it, which in the panel stood a second strip under the panel's tabs.
    <ChangePageFrame pill={pill}>
      <ZeropsChangeReview
        frame="page"
        trail={<Crumbs trail={trail} />}
        onClose={STAYS}
        target={{ kind: "change", groupId, repository, number }}
        titleId={titleId}
      />
    </ChangePageFrame>
  );
}

/**
 * A change page's frame, a column under the project's pill, or under none in a conversation's
 * panel; the change design page draws its page states in it.
 */
export function ChangePageFrame({
  pill,
  children,
}: {
  readonly pill?: React.ReactNode;
  readonly children: React.ReactNode;
}) {
  return (
    <ZeropsHostedFrame {...(pill === undefined ? { bar: false } : { pill })} width="column">
      {children}
    </ZeropsHostedFrame>
  );
}

/** A change's page at its own route: the review under the project's pill. */
export function ZeropsChangeRoutePage(props: {
  readonly groupId: string;
  readonly repository: string;
  readonly number: number;
}) {
  const groupName = useProjectName(props.groupId);
  return (
    <ZeropsChangeDetailPage
      {...props}
      pill={<ProjectPagePill groupId={props.groupId} page="change" projectName={groupName} />}
    />
  );
}

/** The page has nothing to close: what would close a dialog leaves it where it is. */
const STAYS = () => {};
