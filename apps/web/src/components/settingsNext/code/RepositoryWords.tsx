import { ArrowUpRightIcon } from "lucide-react";
import type { ReactNode } from "react";

import { InlineButton } from "~/components/ui/button";

/**
 * A repository's line with where its code goes (`acme/app` on GitHub) as a link to that page, ↗
 * because it leaves Mate; the line's other words stay text. Above a row that opens a page of its own
 * it stands over that row's press.
 */
export function RepositoryWords({
  text,
  destination,
  href,
}: {
  readonly text: string;
  readonly destination: string | undefined;
  readonly href: string | undefined;
}): ReactNode {
  const at = destination === undefined || href === undefined ? -1 : text.indexOf(destination);
  if (at < 0 || destination === undefined) return text;
  return (
    <>
      {text.slice(0, at)}
      <InlineButton
        className="relative z-10"
        render={<a href={href} rel="noreferrer" target="_blank" />}
      >
        {destination}
        <ArrowUpRightIcon aria-hidden="true" />
      </InlineButton>
      {text.slice(at + destination.length)}
    </>
  );
}
