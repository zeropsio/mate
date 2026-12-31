import type { ServerProvider } from "@t3tools/contracts";
import { expect, it } from "@effect/vitest";

import { home, lead, reader, writer } from "./crewDecideFixture.ts";
import { onChatAccount } from "./chatAccount.ts";

const account = (instanceId: string, status: "authenticated" | "unauthenticated") =>
  ({
    instanceId,
    driver: instanceId.split("-")[0],
    enabled: true,
    auth: { status },
  }) as unknown as ServerProvider;

const BOTH = [
  account("claudeAgent", "authenticated"),
  account("codex", "authenticated"),
  account("claudeAgent-second", "authenticated"),
];
const FIRST_GONE = [account("claudeAgent", "unauthenticated"), ...BOTH.slice(1)];

const crew = (backend: string, reviewer: string) =>
  home(lead(), writer("backend", { login: backend }), {
    ...reader("reviewer"),
    login: reviewer,
  });

// witness: apps/server/src/zerops/crew/engine/chatAccount.ts | open.find((account) => account.instanceId === chat) ?? (gone ? open[0] : undefined); → undefined;
it("CD-CHATACCOUNT: As a run begins or goes on, each crewmate runs on the account of its agent the Mate's chat runs on, and off one nobody is signed in to any more; a crewmate on another agent stays, and so does a crew spread over several accounts; breaks: a person switches their chat to another account and the crew spends the old one, or stands on a signed-out one with no way on", () => {
  const on = (
    definition: ReturnType<typeof crew>,
    accounts: typeof BOTH,
    chat: string | undefined,
  ) => {
    const { members } = onChatAccount(definition, accounts, chat)?.definition ?? definition;
    return members.map((member) => member.login ?? "claudeAgent");
  };
  const first = crew("codex", "claudeAgent");
  const spread = crew("claudeAgent", "claudeAgent-second");
  expect({
    chatOnSecond: on(first, BOTH, "claudeAgent-second"),
    chatOnFirst: on(first, BOTH, "claudeAgent"),
    chatOnCodex: on(first, BOTH, "codex"),
    spread: on(spread, BOTH, "claudeAgent-second"),
    signedOut: on(first, FIRST_GONE, "codex"),
    spreadSignedOut: on(spread, FIRST_GONE, "claudeAgent-second"),
  }).toEqual({
    chatOnSecond: ["claudeAgent-second", "codex", "claudeAgent-second"],
    chatOnFirst: ["claudeAgent", "codex", "claudeAgent"],
    chatOnCodex: ["claudeAgent", "codex", "claudeAgent"],
    spread: ["claudeAgent", "claudeAgent", "claudeAgent-second"],
    signedOut: ["claudeAgent-second", "codex", "claudeAgent-second"],
    spreadSignedOut: ["claudeAgent-second", "claudeAgent-second", "claudeAgent-second"],
  });
});
