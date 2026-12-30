import { loginTurnRefusal } from "@t3tools/shared/zeropsAgentAuth";
import {
  type MateMessage,
  SessionSubject,
  ZEROPS_SUBJECT_PREFIX,
  ZeropsUserId,
} from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";
import {
  admissionVerdict,
  asksStanding,
  type AdmissionFacts,
  bestAnswer,
  limitedAnswer,
  signInInProgress,
} from "./admissionVerdict.ts";
import { keepHeard, standingNow } from "./heldStanding.ts";

const JAN = ZeropsUserId.make("jan-user-id");
const EVA = ZeropsUserId.make("eva-user-id");
type Principal = AdmissionFacts["principal"];

const session = (userId: ZeropsUserId): Principal => ({
  kind: "session",
  subject: SessionSubject.make(`${ZEROPS_SUBJECT_PREFIX}${userId}`),
});

const signedAgent = {
  kind: "agent",
  agentId: "claude-code",
  token: false,
  refusal: undefined,
  signingIn: false,
} as const;
const tokenAgent = { ...signedAgent, token: true } as const;
const signedLogin = {
  kind: "login",
  login: { id: "claudeAgent-work", agent: "claude-code", kind: "subscription", label: "work" },
  refusal: undefined,
  signingIn: false,
} as const;

const janTurn = {
  principal: session(JAN),
  target: signedAgent,
  organizationKeyOnly: false,
  standing: undefined,
} satisfies AdmissionFacts;
const crew = { kind: "crew", startedBy: JAN } as const;

// witness: apps/server/src/zerops/admission/admissionVerdict.ts | organizationKeyOnly && → (organizationKeyOnly || (target.kind === "agent" && target.token)) &&
it("TA1: A turn on a login its person signed in here, or on an agent a project token authorizes, is admitted", () => {
  const person = { ...janTurn, principal: session(EVA) };
  expect(admissionVerdict({ ...person, target: signedLogin })._tag).toBe("Admit");
  expect(admissionVerdict({ ...person, target: tokenAgent })._tag).toBe("Admit");
});

// witness: apps/server/src/zerops/admission/admissionVerdict.ts | target.kind === "login" ? target.login.id : target.agentId, → target.kind === "login" ? target.login.agent : target.agentId,
it("TA2: A turn on a login that is not signed in or that another member signed in is refused and names that login: an agent's own login by its agent id, a login beyond the defaults by its own id", () => {
  for (const [refusal, reason] of [
    [{ kind: "not-signed-in", auth: "not-authorized" }, "missing-sign-in"],
    [{ kind: "someone-else" }, "not-permitted"],
  ] as const) {
    expect(
      admissionVerdict({
        ...janTurn,
        principal: session(EVA),
        target: { ...signedAgent, refusal },
      }),
    ).toMatchObject({
      _tag: "Refuse",
      kind: refusal.kind,
      agentAdmission: { loginId: "claude-code", reason },
    });
  }
  expect(
    admissionVerdict({
      ...janTurn,
      target: { ...signedLogin, refusal: { kind: "someone-else" } },
    }),
  ).toMatchObject({
    _tag: "Refuse",
    kind: "someone-else",
    agentAdmission: { loginId: "claudeAgent-work", reason: "not-permitted" },
  });
});

// witness: apps/server/src/zerops/admission/admissionVerdict.ts | refusal.auth === "needs-reauth" || refusal.auth === "reconnect" → refusal.auth === "needs-reauth"
it("TA3: A login whose sign-in must be renewed or reconnected is refused as expired; any other login that is not signed in, as missing its sign-in", () => {
  for (const [auth, reason] of [
    ["needs-reauth", "expired-login"],
    ["reconnect", "expired-login"],
    ["not-authorized", "missing-sign-in"],
  ] as const) {
    expect(
      admissionVerdict({
        ...janTurn,
        target: { ...signedLogin, refusal: { kind: "not-signed-in", auth } },
      }),
    ).toMatchObject({
      _tag: "Refuse",
      kind: "not-signed-in",
      agentAdmission: { loginId: "claudeAgent-work", reason },
    });
  }
});

// witness: apps/server/src/zerops/admission/admissionVerdict.ts | case "left": →
it("TA5: A crew turn on a login its starter signed runs only while HQ says the starter may run turns here: lost access refuses, and HQ's silence is undetermined", () => {
  const turn = { ...janTurn, principal: crew };
  expect(admissionVerdict({ ...turn, standing: "may" })._tag).toBe("Admit");
  for (const standing of ["no_access", "left"] as const) {
    expect(admissionVerdict({ ...turn, standing })).toMatchObject({
      _tag: "Refuse",
      kind: "access-lost",
    });
  }
  expect(admissionVerdict({ ...turn, standing: undefined })._tag).toBe("Undetermined");
});

// witness: apps/server/src/zerops/admission/heldStanding.ts | (kept.get(userId)?.heardAtMs ?? -Infinity) <= heardAtMs → (kept.get(userId)?.heardAtMs ?? -Infinity) >= heardAtMs
it("TA11: While HQ cannot say a starter's standing, the last standing heard for them decides for at most 15 minutes and nothing decides after; a later answer replaces an earlier one, and a verdict the server does not know never clears one heard", () => {
  const holds = 15 * 60 * 1000;
  const lost = keepHeard(new Map(), { [JAN]: "no_access" }, 0);
  expect(standingNow(undefined, lost.get(JAN), holds, holds)).toBe("no_access");
  expect(standingNow(undefined, lost.get(JAN), holds + 1, holds)).toBeUndefined();

  const may = keepHeard(new Map(), { [JAN]: "may" }, 10);
  expect(keepHeard(may, { [JAN]: "no_access" }, 5).get(JAN)?.standing).toBe("may");

  // An answer saying `unknown` for Jan reaches the hold without him (the server keeps only what it knows).
  const unknownForJan = keepHeard(lost, { [EVA]: "may" }, 60_000);
  expect(standingNow(undefined, unknownForJan.get(JAN), 60_000, holds)).toBe("no_access");
});

// witness: apps/server/src/zerops/admission/admissionVerdict.ts | return (principal.kind === "crew" || principal.kind === "mate") && signedByPrincipal(target); → return principal.kind !== "session" && signedByPrincipal(target);
it("TA6: HQ's standing is asked only for a crew turn or a Mate's message on a login its person signed: a stand-up, a person's own session and a run on a project token go on whatever HQ says", () => {
  for (const [principal, target] of [
    [{ kind: "standup", startedBy: JAN }, signedAgent],
    [session(JAN), signedAgent],
    [crew, tokenAgent],
    [{ kind: "mate", messageId: conflict.id, ownerUserId: JAN }, tokenAgent],
  ] as const) {
    expect(asksStanding(principal, target)).toBe(false);
    expect(
      admissionVerdict({
        ...janTurn,
        principal,
        target,
        standing: "no_access",
        mateMessage: conflict,
      })._tag,
    ).toBe("Admit");
  }
});

// witness: apps/server/src/zerops/admission/admissionVerdict.ts | (target.kind === "login" && target.login.kind === "subscription")) → target.kind === "login")
it("TA7: Where only the organization's key may run, a subscription sign-in or login is refused even for its own signer; an API key login and an instance with no agent run", () => {
  const keyOnly = { ...janTurn, organizationKeyOnly: true };
  const task = { kind: "task", taskId: "task-1" } as const;
  for (const [principal, target] of [
    [session(JAN), signedAgent],
    [session(EVA), signedLogin],
    [task, signedAgent],
  ] as const) {
    expect(admissionVerdict({ ...keyOnly, principal, target })).toMatchObject({
      _tag: "Refuse",
      kind: "organization-key",
    });
  }
  expect(admissionVerdict({ ...keyOnly, principal: task, target: { kind: "none" } })._tag).toBe(
    "Admit",
  );
  expect(
    admissionVerdict({
      ...keyOnly,
      principal: session(EVA),
      target: { ...signedLogin, login: { ...signedLogin.login, kind: "apiKey" } },
    })._tag,
  ).toBe("Admit");
});

// witness: apps/server/src/zerops/admission/admissionVerdict.ts | (target.kind === "login" && target.login.kind === "subscription")) → (target.kind === "login" && target.login.kind === "subscription" && target.refusal === undefined))
it("TA8: A turn refused for more than one reason is refused for the first of: its starter's standing, the organization's key, its login", () => {
  const keyOnly = { ...janTurn, organizationKeyOnly: true };
  expect(admissionVerdict({ ...keyOnly, principal: crew, standing: "no_access" })).toMatchObject({
    _tag: "Refuse",
    kind: "access-lost",
  });
  expect(
    admissionVerdict({
      ...keyOnly,
      principal: session(EVA),
      target: { ...signedLogin, refusal: { kind: "someone-else" } },
    }),
  ).toMatchObject({ _tag: "Refuse", kind: "organization-key" });
});

const change = {
  appId: "example-app",
  repo: "app",
  number: 11,
  branch: "beta-route",
  head: "a".repeat(40),
};
const conflict = {
  id: "conflict-11-v1",
  chainId: "conflict-11-v1",
  hop: 1,
  kind: "notice",
  sentAt: "2026-11-29T03:33:43.680Z",
  words:
    "Merge main into the branch for change #11 of app, resolve the conflicts, and push the branch.",
  about: { ...change, conflict: { version: 1, paths: ["index.ts"] } },
} satisfies MateMessage;
const checks = (failed: ReadonlyArray<"preview-build" | "github">): MateMessage => ({
  ...conflict,
  about: { ...change, failed },
});
const refusal = {
  ...conflict,
  about: { ...change, refused: "files_past_bound" },
} satisfies MateMessage;
const mergedChecks = {
  ...conflict,
  about: {
    ...change,
    mergedChecks: "failed",
    checks: [{ name: "verdict", conclusion: "failure", url: "https://github.com/o/r/runs/1" }],
  },
} satisfies MateMessage;
const service = {
  ...conflict,
  about: { service: { name: "worker", serviceId: "s-1", processId: "p-1", code: "buildFailed" } },
} satisfies MateMessage;
const comment = {
  ...conflict,
  about: { ...change, commentId: "c-1" },
} satisfies MateMessage;
const peer = {
  ...conflict,
  kind: "ask",
  from: { projectId: "peer-project", projectName: "Peer", mateName: "Wren" },
} satisfies MateMessage;

const own = [signedAgent, signedLogin] as const;
const openCode = { kind: "none", listed: true, driver: "opencode" } as const;
const project = [tokenAgent, openCode] as const;
const refused = [{ kind: "someone-else" }, { kind: "not-signed-in", auth: "not-authorized" }].map(
  (refusal) => ({ ...signedAgent, refusal }) as AdmissionFacts["target"],
);
const signingIn = refused.map((target) => ({ ...target, signingIn: true }) as typeof target);
const unlisted = { kind: "unlisted-agent" } as const;
const notLive = { kind: "none", listed: true } as const;
const removed = { kind: "none", listed: false } as const;

/** What admission answers JAN's message on each of `targets`. */
const answers = (
  message: MateMessage | undefined,
  targets: ReadonlyArray<AdmissionFacts["target"]>,
  organizationKeyOnly = false,
  { standing }: Pick<AdmissionFacts, "standing"> = { standing: "may" },
) =>
  targets.map((target) => {
    const verdict = admissionVerdict({
      ...janTurn,
      standing,
      principal: { kind: "mate", messageId: conflict.id, ownerUserId: JAN },
      target,
      organizationKeyOnly,
      mateMessage: message,
    });
    if (verdict._tag === "Admit") return "run";
    if (verdict.answer?.kind === "wait") return `wait for ${verdict.answer.until}`;
    return verdict.answer?.kind === "end" ? `end ${verdict.answer.reason}` : "unanswered";
  });
const each = (targets: ReadonlyArray<unknown>, answer: string) => targets.map(() => answer);

// witness: apps/server/src/zerops/admission/admissionVerdict.ts | && target.token) return "token"; → && target.token) return "keyless";
it("TA18: Another Mate's message runs on a login its owner signed in here and on the project's token; on OpenCode, another member's login, one not signed in, one nobody can answer for yet, or any token of an automated Mate it waits; breaks: an ask waits for an owner who is signed out though the project has a token, or a peer spends a key or a sign-in nobody gave it", () => {
  for (const message of [peer, { ...peer, kind: "answer" } as const, undefined]) {
    for (const target of [...own, tokenAgent]) expect(answers(message, [target])).toEqual(["run"]);
    for (const target of [openCode, ...refused, ...signingIn, unlisted])
      expect(answers(message, [target])).toEqual(["wait for sign-in"]);
    for (const target of [notLive, removed])
      expect(answers(message, [target])).toEqual(["wait for provider"]);
    expect(answers(message, [tokenAgent], true)).toEqual(["wait for sign-in"]);
  }
});

// witness: apps/server/src/zerops/admission/admissionVerdict.ts | if (conflictOf(message) !== undefined) return "conflict"; → if (conflictOf(message) !== undefined) return "peer";
it("TA19: HQ's conflict notice runs on a login its owner signed in here, on a project token and on OpenCode, and waits on any other; breaks: the Mate takes the Ask and waits for a personal sign-in its agent does not use", () => {
  for (const target of [...own, ...project]) expect(answers(conflict, [target])).toEqual(["run"]);
  for (const target of [...refused, ...signingIn, unlisted])
    expect(answers(conflict, [target])).toEqual(["wait for sign-in"]);
  for (const target of [notLive, removed])
    expect(answers(conflict, [target])).toEqual(["wait for provider"]);
  // Only the organization's key runs on an automated Mate.
  for (const target of project)
    expect(answers(conflict, [target], true)).toEqual(["wait for sign-in"]);
});

// witness: apps/server/src/zerops/admission/admissionVerdict.ts |   if (refusalOf(message) !== undefined) return "refusal"; →   if (message === undefined) return "refusal";
it("TA-REFUSALCLASS: HQ's notice that Core refused the Mate's setup change runs as a conflict notice does: on a login its owner signed in here, a project token or OpenCode, and waits on any other, never ended; breaks: the refusal is ended no-agent on another member's login and the change hangs with nobody fixing it", () => {
  for (const target of [...own, ...project]) expect(answers(refusal, [target])).toEqual(["run"]);
  for (const target of [...refused, ...signingIn, unlisted])
    expect(answers(refusal, [target])).toEqual(["wait for sign-in"]);
  for (const target of [notLive, removed])
    expect(answers(refusal, [target])).toEqual(["wait for provider"]);
});

// witness: apps/server/src/zerops/admission/admissionVerdict.ts | return "mergedChecks" in message.about ? "merged-checks" : "check"; → return "check";
it("TA-MERGEDCHECKS: HQ's notice that a change merged unchecked and its GitHub checks then failed on main runs as a conflict notice does, waits on any other login and is never ended; breaks: the Mate never hears its forced merge broke main", () => {
  for (const target of [...own, ...project])
    expect(answers(mergedChecks, [target])).toEqual(["run"]);
  for (const target of [...refused, ...signingIn, unlisted])
    expect(answers(mergedChecks, [target])).toEqual(["wait for sign-in"]);
});

// witness: apps/server/src/zerops/admission/admissionVerdict.ts | if ("commentId" in message.about) return "comment"; → if ("commentId" in message.about) return "check";
it("TA-COMMENT: HQ's notice of a person's comment on the Mate's change runs on a login its owner signed in here, a project token or OpenCode, and waits on any other, never ended; breaks: a change sent back with a note stays as it is, since its Mate ended the note as a check's", () => {
  for (const target of [...own, ...project]) expect(answers(comment, [target])).toEqual(["run"]);
  for (const target of [...refused, ...signingIn, unlisted])
    expect(answers(comment, [target])).toEqual(["wait for sign-in"]);
});

// witness: apps/server/src/zerops/admission/admissionVerdict.ts | if ("service" in message.about) return "service"; → if ("service" in message.about) return "check";
it("TA-SERVICE: HQ's notice that a service its project was made with did not come up runs on a login its owner signed in here, a project token or OpenCode, and waits on any other, never ended; breaks: a Mate nobody signed in to yet never hears its worker did not build", () => {
  for (const target of [...own, ...project]) expect(answers(service, [target])).toEqual(["run"]);
  for (const target of [...refused, ...signingIn, unlisted])
    expect(answers(service, [target])).toEqual(["wait for sign-in"]);
});

// witness: apps/server/src/zerops/admission/admissionVerdict.ts | "merged-checks" : "check"; → "merged-checks" : "conflict";
it("TA20: HQ's notice of a failed Preview build or failed checks runs on a login its owner signed in here, on a project token and on OpenCode, ends no-agent on another member's login or one not signed in, and waits only while its owner is signing in or nobody can answer yet; breaks: the Mate is told of a failed build and never works it, though its agent needs no personal sign-in", () => {
  for (const message of [
    checks(["preview-build"]),
    checks(["github"]),
    checks(["preview-build", "github"]),
  ]) {
    expect(answers(message, own)).toEqual(each(own, "run"));
    expect(answers(message, project)).toEqual(each(project, "run"));
    expect(answers(message, refused)).toEqual(each(refused, "end no-agent"));
    expect(answers(message, signingIn)).toEqual(each(signingIn, "wait for sign-in"));
    for (const target of [unlisted])
      expect(answers(message, [target])).toEqual(["wait for sign-in"]);
  }
});

// witness: apps/server/src/zerops/admission/admissionVerdict.ts | until: onStanding → until: false
it("TA-MESSAGE-STANDING: A Mate's message on a login its owner signed runs only while HQ says the owner may run turns here: with HQ silent it waits for the standing, and with access lost a check ends and any other message waits for the standing; the project's token asks nobody, and a caller that does not ask changes nothing; breaks: a failed check or another Mate's ask starts a turn on a departed person's sign-in, or HQ's silence ends the message", () => {
  for (const message of [peer, conflict, refusal, mergedChecks, comment, service]) {
    for (const standing of ["no_access", "left", undefined] as const)
      expect(answers(message, own, false, { standing })).toEqual(each(own, "wait for standing"));
    expect(answers(message, own, false, { standing: "unasked" })).toEqual(each(own, "run"));
    expect(answers(message, [tokenAgent], false, { standing: "left" })).toEqual(["run"]);
  }
  const check = checks(["github"]);
  expect(answers(check, own, false, { standing: undefined })).toEqual(
    each(own, "wait for standing"),
  );
  expect(answers(check, own, false, { standing: "left" })).toEqual(each(own, "end no-agent"));
  // The engine sends a message refused at its door back to waiting rather than fail it.
  expect(
    admissionVerdict({
      ...janTurn,
      principal: { kind: "mate", messageId: peer.id, ownerUserId: JAN },
      standing: "left",
      mateMessage: peer,
    }),
  ).toMatchObject({ _tag: "Refuse", kind: "access-lost", forNow: true });
});

// witness: apps/server/src/zerops/admission/admissionVerdict.ts | return absent ? "refused" : "unknown"; → return "unknown";
it("TA23: A check notice on an instance no longer in the settings ends no-agent, and one on an instance listed but not live waits for its snapshot; breaks: a failed check waits forever on a login its person removed", () => {
  expect(answers(checks(["preview-build"]), [removed])).toEqual(["end no-agent"]);
  expect(answers(checks(["preview-build"]), [notLive])).toEqual(["wait for provider"]);
});

// witness: apps/server/src/zerops/admission/admissionVerdict.ts | if (row?.verification?.status === "checking") return true; → if (row?.verification?.status === "unknown") return true;
it("TA24: A login's sign-in is in progress while its person is signing it in, its registration is pending or its check has not answered, and no longer once the attempt ended, the registration failed or the check answered; breaks: a restart hands a failed check to a person before a second login's check has answered", () => {
  const progress = (
    row: Parameters<typeof signInInProgress>[0],
    attempt?: Parameters<typeof signInInProgress>[1],
  ) => signInInProgress(row, attempt, JAN);
  expect(progress({ state: "not-authorized", verification: { status: "checking" } })).toBe(true);
  expect(progress({ state: "not-authorized", verification: { status: "unauthenticated" } })).toBe(
    false,
  );
  expect(progress({ state: "registering" })).toBe(true);
  expect(progress({ state: "registering", registration: { status: "failed" } })).toBe(false);
  expect(progress(undefined, { phase: "awaiting-code", startedBy: JAN })).toBe(true);
  expect(progress(undefined, { phase: "awaiting-code", startedBy: EVA })).toBe(false);
  for (const phase of ["succeeded", "failed", "cancelled"] as const)
    expect(progress(undefined, { phase, startedBy: JAN })).toBe(false);
});

const run = { kind: "run" } as const;
const wait = { kind: "wait", until: "sign-in", reason: "Not yet." } as const;
const end = { kind: "end", reason: "no-agent" } as const;

// witness: apps/server/src/zerops/admission/admissionVerdict.ts | answers.find((answer) => answer.kind === "wait") ?? → answers.find((answer) => answer.kind === "end") ??
it("TA21: A message to a conversation with no agent runs where one login may run it, waits while one may yet, and ends only where every login ends it; breaks: a failure is handed to a person while a sign-in that could repair it is in progress", () => {
  expect(bestAnswer([end, wait, run])).toEqual(run);
  expect(bestAnswer([end, wait])).toEqual(wait);
  expect(bestAnswer([end, end])).toEqual(end);
  expect(bestAnswer([])).toMatchObject({ kind: "wait", until: "sign-in" });
});

// witness: apps/server/src/zerops/admission/admissionVerdict.ts | answer !== undefined && answer.kind !== "wait" → answer !== undefined && answer.kind !== "wait" && !resumes
it("TA22: A check notice held at a usage limit ends usage-limit at once, a wake or not, on any login admission can speak for; every other message waits for the wake that resumes its run and fails with none; breaks: a failed check waits out a limit in silence", () => {
  const check = checks(["preview-build"]);
  for (const resumes of [true, false]) {
    const otherwise = resumes ? "wait" : "failed";
    for (const answer of [run, end])
      expect(limitedAnswer(check, answer, resumes)).toBe("usage-limit");
    expect(limitedAnswer(check, wait, resumes)).toBe(otherwise);
    for (const message of [peer, conflict])
      expect(limitedAnswer(message, undefined, resumes)).toBe(otherwise);
  }
});

// witness: apps/server/src/zerops/admission/admissionVerdict.ts | return { _tag: "Admit" }; → return target.kind === "unlisted-agent" ? { _tag: "Undetermined", message: ACCESS_UNCONFIRMED } : { _tag: "Admit" };
it("TA10: A turn whose instance resolves to no agent, or to an agent the auth feed does not list, passes unjudged", () => {
  for (const target of [{ kind: "none" }, { kind: "unlisted-agent" }] as const) {
    expect(admissionVerdict({ ...janTurn, target })._tag).toBe("Admit");
  }
});

// witness: packages/shared/src/zeropsAgentAuth.ts | const state = mateLoginState(input.state, input.token, input.signer); → const state = input.state;
it("TA25: A credential without a recorded signer refuses a turn for missing sign-in", () => {
  const refusal = loginTurnRefusal({
    state: "authorized",
    token: false,
    signer: undefined,
    person: JAN,
  });
  expect(admissionVerdict({ ...janTurn, target: { ...signedAgent, refusal } })).toMatchObject({
    _tag: "Refuse",
    kind: "not-signed-in",
    agentAdmission: { loginId: "claude-code", reason: "missing-sign-in" },
  });
});

// witness: apps/server/src/zerops/admission/admissionVerdict.ts | login !== briefLogin → false
it("TA-LOGIN-BRIEF: Only the original personal login and current project access admit a brief without another press", () => {
  const brief = { ...janTurn, briefLogin: "claude-code", standing: "may" } as const;
  expect(
    (
      [
        brief,
        { ...brief, target: signedLogin },
        { ...brief, target: tokenAgent },
        { ...brief, standing: "left" },
        { ...brief, standing: undefined },
      ] as const
    ).map((facts) => admissionVerdict(facts)._tag),
  ).toEqual(["Admit", "Refuse", "Refuse", "Refuse", "Undetermined"]);
});
