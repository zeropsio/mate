import { ZeropsUserId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { resolveActiveZeropsOrganization } from "./accountScope.ts";
import { zeropsClientsFromUser } from "./api.ts";

const membership = (id: string, clientId: string, accountName: string) => ({
  id,
  clientId,
  status: "ACTIVE",
  roleCode: "OWNER",
  client: { id: clientId, accountName },
});

const user = (clientUserList: ReadonlyArray<ReturnType<typeof membership>>) => ({
  id: ZeropsUserId.make("user-1"),
  email: "a@b.c",
  clientUserList: [...clientUserList],
});

const first = membership("cu-1", "org-1", "First");
const second = membership("cu-2", "org-2", "Second");
const third = membership("cu-3", "org-3", "Third");

/** The decision in one word: the selected organization's id, `choose` or `wait`. */
const decided = (...input: Parameters<typeof resolveActiveZeropsOrganization>) => {
  const decision = resolveActiveZeropsOrganization(...input);
  return decision.kind === "selected" ? decision.organization.id : decision.kind;
};

// witness: packages/client-runtime/src/zerops/accountScope.ts | return taken(remembered ?? organizations[0]); → return taken(remembered ?? (organizations.length === 1 ? organizations[0] : undefined));
it("ZV156: An organisation whose membership reads none is not offered by the switcher, and the selection moves to the next; once the person is a member again, under a new membership id, it is offered again and, still remembered, selected; breaks: a removed person is offered an organisation every action refuses", () => {
  const remembered = (storedClientId: string) => ({
    preferredClientId: null,
    storedClientId,
    answered: true,
  });
  expect(decided(zeropsClientsFromUser(user([first, second, third])), remembered("org-2"))).toBe(
    "org-2",
  );

  const removed = zeropsClientsFromUser(user([first, third]));
  expect(removed.map((organization) => organization.id)).toEqual(["org-1", "org-3"]);
  expect(decided(removed, remembered("org-2"))).toBe("org-1");

  expect(decided(zeropsClientsFromUser(user([])), remembered("org-2"))).toBe("choose");

  const rejoined = zeropsClientsFromUser(
    user([first, membership("cu-9", "org-2", "Second"), third]),
  );
  expect(rejoined.map((organization) => organization.id)).toEqual(["org-1", "org-2", "org-3"]);
  expect(decided(rejoined, remembered("org-2"))).toBe("org-2");
  expect(decided(rejoined, remembered("org-1"))).toBe("org-1");
});

// witness: packages/client-runtime/src/zerops/accountScope.ts | if (!input.answered) return { kind: "wait" }; → if (input.answered === undefined) return { kind: "wait" };
it("ZV-ORGADDRESS: The organization an address names is selected ahead of the remembered one and the choice; one the list kept from an earlier load lacks waits for Zerops' answer, and one that answer lacks too decides nothing; breaks: a link to an organization made a moment before opens the one the browser had last.", () => {
  const kept = zeropsClientsFromUser(user([first, second]));
  const answered = zeropsClientsFromUser(user([first, second, third]));
  const named = (organizations: typeof kept, isAnswer: boolean, storedClientId: string | null) =>
    decided(organizations, { preferredClientId: "org-3", storedClientId, answered: isAnswer });

  expect(named(answered, true, "org-1")).toBe("org-3");
  expect(named(answered, true, null)).toBe("org-3");
  expect(named(answered, false, "org-1")).toBe("org-3");

  expect(named(kept, false, "org-1")).toBe("wait");
  expect(named(kept, false, null)).toBe("wait");

  expect(named(kept, true, "org-1")).toBe("org-1");
  expect(named(kept, true, null)).toBe("choose");
});
