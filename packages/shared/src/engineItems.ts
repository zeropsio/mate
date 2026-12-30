/**
 * How the conversation names an engine record's item where it draws it: the id a reader joins an
 * attached object's anchor on, the same on the Mate and in the client.
 *
 * Pure: no I/O.
 */

import type { EngineSendInput } from "@t3tools/contracts";
import { usageDigest as digest } from "./agentUsage.ts";

/** Send and Steer name the same message before the server claims its uploads. */
export const messageKey = ({
  text,
  attachments,
  about,
}: Pick<EngineSendInput, "text" | "attachments" | "about">) =>
  digest([
    text,
    (attachments ?? []).map((file) => [
      file.type,
      file.id,
      file.type === "image" ? (file.sourceAttachmentId ?? null) : null,
    ]),
    about ?? null,
  ]);

const RESENT = "#next";

/**
 * The send id of a message whose steer the engine refused as its run ended: it goes as the next
 * run instead, under its own id with this mark, since the engine keeps the steer's refusal as the
 * receipt of the message's id (a duplicate returns it).
 */
export const engineResendId = (messageId: string) => `${messageId}${RESENT}`;

/**
 * The id a message its Mate did not take goes again under: made from the last one, so two tabs that
 * both hold it send one message and the engine's receipt takes it once.
 */
export const engineAgainId = <Id extends string>(messageId: Id) => `${messageId}#again` as Id;

/** The engine's refusals of a steer that mean its run no longer takes one: it goes as the next run. */
const STEER_MISSED: ReadonlySet<string> = new Set(["run-not-running", "steer-unsupported"]);

/** Whether a steer's refusal sent its message as the next run (`engineResendId`). */
export const engineSteerMissed = (code: string | undefined | null) =>
  code != null && STEER_MISSED.has(code);

/**
 * The id an item is drawn by: a person's message by its send's own id (so its pending bubble is
 * that row), a resend by the message's; any other item by its own id.
 */
export const drawnItemId = (item: { readonly id: string; readonly sendId?: string | null }) => {
  const id = item.sendId ?? item.id;
  return id.endsWith(RESENT) ? id.slice(0, -RESENT.length) : id;
};
