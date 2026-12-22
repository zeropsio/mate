import { Link } from "@tanstack/react-router";

import { InlineButton } from "~/components/ui/button";
import { Text } from "~/components/ui/text";

/**
 * "+ N more": the rest of a card's list where it is all, named for a screen reader by what and
 * where ("2 more Mates in Tea Shop"): the project's page, or its Board for its tasks.
 */
export function CardMoreLink({
  groupId,
  more,
  label,
  to = "/group/$groupId/settings",
}: {
  readonly groupId: string;
  readonly more: number;
  readonly label: string;
  readonly to?: "/group/$groupId/settings" | "/group/$groupId/board";
}) {
  // Its room stands around the words, as the rows' own: what follows it stands as far as after a row.
  return (
    <Text className="justify-self-start px-1.5 pt-0.5 pb-2.5" variant="description">
      <InlineButton aria-label={label} render={<Link params={{ groupId }} to={to} />} tone="muted">
        + {more} more
      </InlineButton>
    </Text>
  );
}
