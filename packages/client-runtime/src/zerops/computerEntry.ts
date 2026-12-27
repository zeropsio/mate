/**
 * The person lets a computer into their Mate's project: Zerops takes the public half of the key the
 * computer made for itself. Zerops takes a new key only from a session in sudo mode, so the person
 * confirms it's them first; the press is theirs alone and no Mate can make it.
 */
import type { ZeropsDoor } from "./api.ts";
import { ZeropsApiError } from "./errors.ts";

/** HQ's sudo prompts, as the web has them (`zeropsHq.ts`). */
export interface SudoPrompts {
  readonly sudoAhead: () => Promise<"confirmed" | "cancelled">;
  readonly sudo: () => Promise<"confirmed" | "cancelled">;
}

/** `POST /project/{id}/vpn`: one that is there already stays as it is. */
const addKey = (door: ZeropsDoor, projectId: string, key: string) =>
  door(
    `/project/${projectId}/vpn`,
    { method: "POST", body: JSON.stringify({ publicKey: key }) },
    { clearSessionOnUnauthorized: false, operationKind: "project-write" },
  );

/** Whether the computer's key is in; it is not where the person closed Zerops' prompt. */
export async function letComputerIn(
  door: ZeropsDoor,
  prompts: SudoPrompts,
  projectId: string,
  key: string,
): Promise<boolean> {
  if ((await prompts.sudoAhead()) === "cancelled") return false;
  try {
    await addKey(door, projectId, key);
  } catch (cause) {
    if (!(cause instanceof ZeropsApiError) || cause.code !== "notInSudoMode") throw cause;
    // The session was thought to be in sudo and is not any more.
    if ((await prompts.sudo()) === "cancelled") return false;
    await addKey(door, projectId, key);
  }
  return true;
}
