import { AudioLinesIcon } from "lucide-react";

import { Text } from "~/components/ui/text";

/**
 * Over a message the Mate wrote for the person on a call and sent: the conversation reads true to
 * someone who was not on the call.
 */
export function FromCallNote() {
  return (
    <Text
      className="flex items-center justify-end gap-1.5 pb-1.5"
      data-message-from-call=""
      render={<p />}
      variant="voice"
    >
      <AudioLinesIcon aria-hidden="true" className="size-3.5" />
      From your call
    </Text>
  );
}
