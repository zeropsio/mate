import { InlineButton } from "../ui/button";
import { Spinner } from "../ui/spinner";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { Text } from "~/components/ui/text";

/**
 * A Mate whose link is being made again, beside its name in the conversation's header: a small
 * spinner and one word, in the seat its status takes, so nothing in the conversation moves when it
 * comes or goes. Once the link is slow (`onTryNow`) that word is the press that asks again: one
 * state, one word, never an action standing without the state it acts on.
 */
export function MateLinkMarker({
  words,
  cause,
  onTryNow,
}: {
  /** The link's one line in the Mate's name ("Reconnecting to Juno…"), read out and on hover. */
  readonly words: string;
  /** The raw cause, where the link said one: on hover only. */
  readonly cause?: string | undefined;
  readonly onTryNow?: (() => void) | undefined;
}) {
  const said = cause === undefined ? words : `${words} ${cause}`;
  return (
    <Text
      aria-label={words}
      className="inline-flex min-w-0 items-center"
      data-mate-link="reconnecting"
      role="status"
      variant="label"
    >
      <Tooltip>
        <TooltipTrigger
          render={
            onTryNow === undefined ? (
              <span className="inline-flex min-w-0 items-center gap-1.5" />
            ) : (
              <InlineButton
                tone="act"
                aria-label={`${words} Try now`}
                className="min-w-0"
                data-mate-link-try=""
                onClick={onTryNow}
              />
            )
          }
        >
          <Spinner size="xs" />
          {/* On a phone's header the word would draw over the Mate's name: the spinner stays. */}
          <span className="truncate @max-sm/header-actions:hidden">Reconnecting…</span>
        </TooltipTrigger>
        <TooltipPopup>{onTryNow === undefined ? said : `${said} Press to try now.`}</TooltipPopup>
      </Tooltip>
    </Text>
  );
}
