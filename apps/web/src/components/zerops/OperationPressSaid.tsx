/**
 * What a waiting operation's Continue or End came to, under its presses (`useOperationPresses`):
 * HQ's refusal in its words as the kit's failure line, else how long it waits on HQ or what is
 * known of a lost answer as a quiet line; nothing while there is nothing to say.
 */
import type { OperationPresses } from "~/zerops/useOperationPresses";

import { Failure } from "../ui/failure";
import { Text } from "../ui/text";

export function OperationPressSaid({
  presses,
}: {
  readonly presses: Pick<OperationPresses, "failure" | "line"> | undefined;
}) {
  if (presses === undefined) return null;
  if (presses.failure !== null) return <Failure cause={presses.failure} role="alert" size="line" />;
  if (presses.line !== null)
    return (
      <Text render={<p />} role="status" variant="remark">
        {presses.line}
      </Text>
    );
  return null;
}

/** Whether it has anything to say. */
export const operationPressSays = (
  presses: Pick<OperationPresses, "failure" | "line"> | undefined,
): boolean => presses !== undefined && (presses.failure !== null || presses.line !== null);
