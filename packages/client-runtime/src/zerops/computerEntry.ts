/**
 * The person lets a computer into their Mate's project. Their Mate writes that down first, and only then
 * Zerops takes the public half of the key the computer made for itself: a key at Zerops that no Mate
 * knows of would be nobody's to take back. Zerops takes a new key only from a session in sudo mode, so
 * the person confirms it's them before both.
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

/** What came of it: `left` where the person closed Zerops' prompt, a sentence where the Mate said no. */
export type LetIn = "in" | "left" | { readonly refused: string };

/** `yes` has the Mate write the person's yes down; it says why where it did not. */
export async function letComputerIn(
  door: ZeropsDoor,
  prompts: SudoPrompts,
  projectId: string,
  key: string,
  yes: () => Promise<string | undefined>,
): Promise<LetIn> {
  const press = async (): Promise<LetIn> => {
    const refused = await yes();
    if (refused !== undefined) return { refused };
    await addKey(door, projectId, key);
    return "in";
  };
  if ((await prompts.sudoAhead()) === "cancelled") return "left";
  try {
    return await press();
  } catch (cause) {
    if (!(cause instanceof ZeropsApiError) || cause.code !== "notInSudoMode") throw cause;
    // The session was thought to be in sudo and is not any more. The prompt may stand for long.
    if ((await prompts.sudo()) === "cancelled") return "left";
    return await press();
  }
}
