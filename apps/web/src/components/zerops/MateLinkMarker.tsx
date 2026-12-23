import { InlineButton } from "../ui/button";
import { Spinner } from "../ui/spinner";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { Text } from "~/components/ui/text";
import { cn } from "~/lib/utils";

/**
 * A Mate whose link is being made again, beside its name in the conversation's header: a small
 * spinner and one word, in the seat its status takes, so nothing in the conversation moves when it
 * comes or goes. Once the link is slow (`onTryNow`) that word is the press that asks again: one
 * state, one word, never an action standing without the state it acts on. Its cause opens
 * beside it on hover, and on the same press or tap; without one, the whole line does.
 */
export function MateLinkMarker({
  words,
  cause,
  onTryNow,
}: {
  /** The link's one line in the Mate's name ("Reconnecting to Juno…"), read out and opened beside it. */
  readonly words: string;
  /** The raw cause, where the link said one: in the opened words only. */
  readonly cause?: string | undefined;
  readonly onTryNow?: (() => void) | undefined;
}) {
  return (
    <Text
      aria-label={words}
      className="inline-flex min-w-0 items-center"
      data-mate-link="reconnecting"
      role="status"
      variant="label"
    >
      <Popover>
        <PopoverTrigger
          delay={150}
          openOnHover
          render={
            // One press through the whole wait, so its opened words stay when *Try now* comes or goes.
            <InlineButton
              aria-label={onTryNow === undefined ? words : `${words} Try now`}
              className={cn(
                "min-w-0",
                onTryNow === undefined
                  ? "cursor-default"
                  : "@max-sm/header-actions:h-6 @max-sm/header-actions:min-w-6 @max-sm/header-actions:justify-center",
              )}
              data-mate-link-try={onTryNow === undefined ? undefined : ""}
              onClick={onTryNow}
              tone={onTryNow === undefined ? "muted" : "default"}
            />
          }
        >
          <Spinner size="xs" />
          {/* On a phone's header the word would draw over the Mate's name: the spinner stays. */}
          <span className="truncate @max-sm/header-actions:hidden">Reconnecting…</span>
        </PopoverTrigger>
        <PopoverPopup className="max-w-80" initialFocus={false} variant="tooltip">
          {words}
          {cause === undefined ? null : <span className="block">{cause}</span>}
        </PopoverPopup>
      </Popover>
    </Text>
  );
}
