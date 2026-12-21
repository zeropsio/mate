/**
 * The one crews card of a Mate, opened from its top bar's crews and from its crew line over the
 * composer (`ConversationCrewLine`): one popover whose root the top bar holds, and whose card
 * stands at whichever of the two opened it.
 */
import { PopoverCreateHandle, type PopoverHandle } from "~/components/ui/popover";

/** Where the card was opened from, where not the top bar: the crew line, under which it opens upward. */
export type CrewsCardFrom = "line";

const handles = new Map<string, PopoverHandle<CrewsCardFrom>>();

/** The handle that joins a Mate's crews card to its triggers, by the Mate's environment. */
export function crewsCardHandle(environmentId: string): PopoverHandle<CrewsCardFrom> {
  let handle = handles.get(environmentId);
  if (handle === undefined) {
    handle = PopoverCreateHandle<CrewsCardFrom>();
    handles.set(environmentId, handle);
  }
  return handle;
}
