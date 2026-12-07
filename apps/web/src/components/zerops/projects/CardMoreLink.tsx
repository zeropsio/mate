import { Link } from "@tanstack/react-router";

import { InlineButton } from "~/components/ui/button";
import { Text } from "~/components/ui/text";

/**
 * "+ N more": the rest of a card's list where it is all, named for a screen reader by what and
 * where ("2 more waiting in Tea Shop"): the project's page, or its Board for its tasks. A card
 * holds one such link to a page: where another already opens it, the count stands as words.
 */
export function CardMoreLink({
  groupId,
  more,
  label,
  linked = true,
  to = "/group/$groupId/settings",
}: {
  readonly groupId: string;
  readonly more: number;
  readonly label: string;
  readonly linked?: boolean;
  readonly to?: "/group/$groupId/settings" | "/group/$groupId/board";
}) {
  // Its room stands around the words, as the rows' own over and beside it.
  return (
    <Text className="justify-self-start px-1.5 py-0.5" variant="description">
      {linked ? (
        <InlineButton
          aria-label={label}
          render={<Link params={{ groupId }} to={to} />}
          tone="muted"
        >
          + {more} more
        </InlineButton>
      ) : (
        <>+ {more} more</>
      )}
    </Text>
  );
}
