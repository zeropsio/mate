/**
 * Whether a Mate answers its board ask from HQ's `board-put` delivery (`capabilities.boardPutTold`).
 *
 * A put or plan that names the ask (`from.ask`) is then told to the Mate by HQ in the put's own
 * write, so the card's answer waits on no tab. An older Mate leaves that delivery unread, and the
 * tab tells it after the put.
 */
import type { EnvironmentId } from "@t3tools/contracts";

import { useEnvironment } from "~/state/environments";

export function useHqTellsBoardPut(environmentId: EnvironmentId): boolean {
  return (
    useEnvironment(environmentId)?.serverConfig?.environment?.capabilities?.boardPutTold === true
  );
}
