/**
 * The one line over every page under a project: the way back, the page's name, whose it is where it
 * is not the reader's, and at most one press. The bar above it is the project page's own and says
 * nothing of the page under it. What else a place or a Mate has stands on its page as rows
 * (`DoorRow`), never up here: no tabs, no state, no menu.
 */
import { Link } from "@tanstack/react-router";
import type { ReactElement, ReactNode } from "react";

import { PageHeader } from "~/components/ui/page-header";

export interface PageTopProps {
  /** The page in words that say whose it is: "Production’s domains"; `undefined` while unread. */
  readonly name: string | undefined;
  /** The page above it, as a link element (`BackToProject` for a page right under the project). */
  readonly back: ReactElement;
  /** The person whose Mate it is, as their picture. */
  readonly by?: ReactNode;
  /** What its words mean (`SectionHelp`), where its title uses one of ours. */
  readonly help?: ReactNode;
  /** The one thing done here; none for somebody it would refuse. */
  readonly press?: ReactNode;
}

export function PageTop({ name, back, by, help, press }: PageTopProps) {
  return (
    // 32 px over what it names, where the page's sections stand 48 px apart (`PageBody`).
    <div className="-mb-4 min-w-0">
      <PageHeader actions={press} back={back} help={help} tag={by} title={name} />
    </div>
  );
}

/** The way back from a page right under the project. */
export function backToProject(groupId: string) {
  return <Link params={{ groupId }} to="/group/$groupId/settings" />;
}
