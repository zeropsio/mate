/**
 * What stands in place of an agent's models in the picker, on a quiet ground under the agent's own
 * head: what is going on, one line more where it helps, and the press that moves it. The head
 * names the agent, so the words here never repeat it.
 */
import type { ReactNode } from "react";

import { Card } from "../ui/card";
import { Text } from "../ui/text";

export function AgentPanelGround({
  words,
  note,
  children,
  ...data
}: {
  readonly words: ReactNode;
  readonly note?: ReactNode;
  /** The press or presses, the one that moves it first. */
  readonly children?: ReactNode;
  readonly [data: `data-${string}`]: string;
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col px-2 pb-2">
      <Card
        className="min-h-36 flex-1 items-center justify-center text-center"
        role="status"
        size="md"
        variant="well"
        {...data}
      >
        <div className="flex max-w-64 flex-col items-center gap-4">
          <div className="flex flex-col gap-1">
            <Text render={<p />} variant="heading">
              {words}
            </Text>
            {note === undefined ? null : (
              <Text render={<p />} variant="note">
                {note}
              </Text>
            )}
          </div>
          {children === undefined || children === null ? null : (
            <div className="flex items-center gap-2">{children}</div>
          )}
        </div>
      </Card>
    </div>
  );
}
