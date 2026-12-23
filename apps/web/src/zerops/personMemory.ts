/**
 * The person a page draws. Zerops' answer to the tab's read of them, and until it comes the
 * person as Zerops last answered this browser, kept under their account: a reload draws their
 * account on the session host's answer. What is kept opens nothing: the account opens on the
 * host's answer, and HQ and Zerops decide every read. It is forgotten at sign-out with the rest
 * of what a load remembers (`mateIdentityMemory.ts`).
 */
import type { ZeropsUser } from "@t3tools/client-runtime/zerops";
import {
  type ZeropsSessionState,
  zeropsSessionDrawn,
} from "@t3tools/client-runtime/zerops/account";
import { ZeropsUserId } from "@t3tools/contracts";
import * as Schema from "effect/Schema";

import { storedValue } from "../lib/storedState";

const text = Schema.optionalKey(Schema.String);
const flag = Schema.optionalKey(Schema.Boolean);

const Avatar = Schema.optionalKey(
  Schema.Struct({ smallAvatarUrl: text, largeAvatarUrl: text, externalAvatarUrl: text }),
);

const Membership = Schema.Struct({
  id: Schema.String,
  clientId: text,
  userId: text,
  status: text,
  roleCode: text,
  canCreateProjects: flag,
  canViewFinances: flag,
  canEditFinances: flag,
  client: Schema.optionalKey(
    Schema.Struct({ id: text, accountName: text, companyName: text, avatar: Avatar }),
  ),
});

const Person = Schema.Struct({
  id: ZeropsUserId,
  email: Schema.String,
  fullName: text,
  firstName: text,
  lastName: text,
  avatar: Avatar,
  createdByApp: Schema.optionalKey(Schema.Literals(["PLATFORM", "MATE", "BOX"])),
  clientUserList: Schema.optionalKey(Schema.Array(Membership)),
});

const kept = storedValue("mate:person:v1", Schema.NullOr(Person), null);

let drawn: { readonly json: string; readonly person: ZeropsUser } | null = null;

/**
 * The person the page draws in `state`, nobody while the session names none. One object while
 * the record reads the same: an answer that repeats what was kept draws nothing again.
 */
export function drawnPerson(state: ZeropsSessionState): ZeropsUser | null {
  const person = zeropsSessionDrawn(state, state.status === "signed-in" ? null : kept.read());
  if (person === null) return null;
  const json = JSON.stringify(person);
  if (drawn?.json !== json) drawn = { json, person };
  return drawn.person;
}

let remembered: ZeropsUser | null = null;

/**
 * Keeps `user`, as Zerops answered the read of them, for their next load. A member Zerops answers
 * as null is kept as absent, which draws the same.
 */
export function rememberPerson(user: ZeropsUser): void {
  if (remembered === user) return;
  remembered = user;
  kept.write(JSON.parse(JSON.stringify(user), (_key, value: unknown) => value ?? undefined));
}
