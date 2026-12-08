/**
 * How a project's *Put it live* stands: HQ's `put_live` operation on the application, as its
 * navigation shows it to every device (`putLiveOf`). Its sheet is asked for through `placeSheet.ts`.
 */
import { useAtomValue } from "@effect/atom-react";

import { putLiveOf, type PutLiveStanding } from "./putLive.logic";
import { applicationOperationAtom } from "./useEnvironmentOperation";

/** How a project's *Put it live* stands at HQ, for the person signed in (`putLiveOf`). */
export function usePutLiveStanding(groupId: string): PutLiveStanding {
  return putLiveOf(useAtomValue(applicationOperationAtom(groupId)));
}
