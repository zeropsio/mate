/**
 * What this browser keeps of inviting people, account-scoped, never a source's answer:
 *
 * - The names an inviter typed, by organization and address, until those people join. Zerops lists
 *   an invitation not joined yet by its address alone (measured 2026-10-15: names fill in once the
 *   person joins) and HQ keeps no record of people, so the typed name is the inviter's own words,
 *   shown in place of the address; a member's own name always wins once Zerops has one.
 * - Whether the person was welcomed to an organization: the arrival line is said once, on the
 *   first visit, and later visits are quiet.
 */
import { ForwardCompatibleArray, ForwardCompatibleRecord } from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import { storedValue } from "../lib/storedState";

const names = storedValue(
  "mate:invited-names",
  ForwardCompatibleRecord(ForwardCompatibleRecord(Schema.String)),
  {},
);
const welcomed = storedValue(
  "mate:welcomed-organizations",
  ForwardCompatibleArray(Schema.String),
  [],
);

const addressKey = (email: string) => email.trim().toLocaleLowerCase();

/** The names typed for `orgId`'s invitations, by address in lower case. */
export function invitedNames(orgId: string): Readonly<Record<string, string>> {
  return names.read()[orgId] ?? {};
}

/** Keeps the name typed for an invitation sent to `email`. */
export function rememberInvitedName(orgId: string, email: string, name: string): void {
  const typed = name.trim();
  if (typed === "") return;
  const held = names.read();
  names.write({ ...held, [orgId]: { ...held[orgId], [addressKey(email)]: typed } });
}

/** Whether this person was already welcomed to `orgId`. */
export function wasWelcomed(orgId: string): boolean {
  return welcomed.read().includes(orgId);
}

/** Notes that the welcome to `orgId` was decided: shown once, or not owed. */
export function markWelcomed(orgId: string): void {
  const held = welcomed.read();
  if (held.includes(orgId)) return;
  welcomed.write([...held, orgId]);
}
