import { ProviderDriverKind, ProviderInstanceId, ZeropsUserId } from "@t3tools/contracts";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { expect, it } from "vite-plus/test";

import {
  crewTints,
  mateCrewmates,
  parseCrewHome,
  renderCrewHome,
  validateCrewTopology,
  unplacedBuilders,
  withBuildersPlaced,
  withSharedDatabase,
} from "./crewHome.ts";
import { crewFromAsk } from "./crewTemplates.ts";
import { boardPutRequestId, boardTaskOf, HqAppTasksView, type HqAppTask } from "./hqIntake.ts";
import { Says } from "./says.ts";
import { hqOffer, HQ_FOLLOW_VERB, HQ_REMOTE_WRITE_VERB } from "./hqOffers.ts";
import { HqPersonFacts } from "./hqStream.ts";
import { HqChangeLifecycleFields, leaseMayBeOf } from "./hqChanges.ts";
import { HqMateParts } from "./hqStream.ts";
import { KeyLinkDown, MateStateAnswer, readLinkUp } from "./mateLink.ts";
import {
  loginSeat,
  signInIdentity,
  standInSeat,
  standsInForSignIn,
  tokenSeat,
  type SignInSeat,
} from "./mateSignInAnswer.ts";
import { loginTurnRefusal, turnRefusal } from "./zeropsAgentAuth.ts";
import { conversationOfBranch, type ZeropsConversationCandidate } from "./primaryConversation.ts";
import { nextReadState } from "./readState.ts";
import { THEME_COLOR_ROLES, ZEROPS_THEME, type ThemeColorRole } from "./themePalettes.ts";
import { contrastRatio, parseThemeColor } from "./themeColor.ts";
import { resolveThreadStatus } from "./threadStatus.ts";
import { rowKind } from "./conversationKind.ts";
import { pathNames } from "./messagePreview.ts";
import { isMateStandUpAsk, mateStandUpAsk } from "./userAsk.ts";
import { backgroundAfterErrorVector, threadStatusVectors } from "./threadStatus.vectors.ts";
import {
  addMatePermission,
  appPermission,
  attachPermission,
  changePermission,
  createAppPermission,
  deleteProjectPermission,
  deployPermission,
  detachPermission,
  doneTaskPermission,
  dropNeedPermission,
  mateRecordPermission,
  putTaskPermission,
  taskEditable,
  operateMatePermission,
  releaseTaskPermission,
  stopTaskPermission,
  structurePermission,
  takeTaskPermission,
  type BoardTask,
  type Decision,
  type PermissionFacts,
} from "./zeropsPermissions.ts";
import {
  PROJECT_COLUMNS,
  ROLE_ROWS,
  STATUS_ROWS,
  VECTOR_PROJECT_ID,
  VECTOR_USER_ID,
  permissionVectors,
  type PermissionCall,
} from "./zeropsPermissions.vectors.ts";
import {
  applicationOffers,
  organizationOffers,
  placementOffers,
  type ApplicationFacts,
} from "./zeropsOffers.ts";
import { mateReach } from "./mateReach.ts";
import { mayCreateProjects, projectReach } from "./zeropsRoles.ts";

const AT = "2026-10-03T10:00:00.000Z";

// witness: packages/shared/src/primaryConversation.ts | (leases ?? []).some((lease) => lease.branch === branch && mayBeOf(lease.repo)), → (leases ?? []).some((lease) => mayBeOf(lease.repo)),
it("SH10: Among a Mate's conversations a change's own is the chat bound to a lease of its branch in its repository, the more primary of two; a lease of another repository at the same HQ, another branch or no branch is not it", () => {
  const chat = { id: "chat", archivedAt: null, createdAt: AT, updatedAt: AT };
  const own = { appId: "app-a", repo: "repo" };
  const lease = { branch: "b", repo: "https://hq.example/git/org/app-a/repo.git" };
  const primary = { ...chat, id: "primary", pinnedAt: AT, leases: [lease] };
  const table: ReadonlyArray<
    readonly [
      ReadonlyArray<
        ZeropsConversationCandidate & {
          readonly leases?: ReadonlyArray<{
            readonly branch: string | null;
            readonly repo?: string;
          }>;
        }
      >,
      string | undefined,
    ]
  > = [
    [[{ ...chat, leases: [lease] }], "chat"],
    [[{ ...chat, leases: [lease] }, primary], "primary"],
    [[{ ...chat, leases: [{ branch: "b" }] }], "chat"],
    [[{ ...chat, leases: [{ branch: "b", repo: "https://other.example/project.git" }] }], "chat"],
    [[{ ...chat, leases: [{ ...lease, branch: "other" }, lease] }], "chat"],
    [
      [{ ...chat, leases: [{ branch: "b", repo: "https://hq.example/git/org/app-b/repo.git" }] }],
      undefined,
    ],
    [
      [
        { ...chat, leases: [{ ...lease, branch: "other" }] },
        { ...chat, id: "no-branch", leases: [{ ...lease, branch: null }] },
        { ...chat, id: "none", leases: [] },
      ],
      undefined,
    ],
    [
      [
        { ...chat, leases: [lease], crew: { crew: "crew", crewmate: "worker", stint: 1 } },
        { ...chat, id: "archived", archivedAt: AT, leases: [lease] },
      ],
      undefined,
    ],
  ];
  for (const [threads, expected] of table)
    expect(conversationOfBranch(threads, "b", (repo) => leaseMayBeOf(repo, own))?.id).toBe(
      expected,
    );
});

/** A Mate's whole overview, every section in it: its main chat waits on a question. */
const overview = {
  identity: { environmentId: "env-ada", serverVersion: "0.11.90" },
  main: {
    id: "t1",
    title: "Add a login page",
    hasPendingApprovals: false,
    hasPendingUserInput: true,
    hasActionableProposedPlan: false,
    interactionMode: "default",
    backgroundLiveness: null,
    session: { status: "ready", lastError: null },
    latestTurn: {
      turnId: "turn-1",
      state: "completed",
      requestedAt: AT,
      startedAt: AT,
      completedAt: AT,
    },
    latestUserMessageAt: AT,
    updatedAt: AT,
    latestUserMessagePreview: { text: "Add a login page" },
    latestMessagePreview: { role: "assistant", text: "Which provider should it use?" },
    planProgress: null,
    pendingQuestion: "Which provider should it use?",
    usagePause: null,
    liveStep: {
      kind: "calls",
      since: AT,
      calls: [
        {
          id: "call-1",
          activityKind: "tool.updated",
          itemType: "command_execution",
          title: "Command run",
          detail: "Bash: pnpm build",
          toolName: "Bash",
          command: "pnpm build",
          startedAt: AT,
        },
      ],
    },
  },
  threads: {
    list: [
      {
        id: "t1",
        title: "Add a login page",
        kind: "input",
        turnId: "turn-1",
        turnState: "completed",
        completedAt: AT,
      },
    ],
    omitted: 3,
  },
  logins: { "claude-code": { signedInBy: "U1", present: true, token: false } },
  crew: {
    status: "applied",
    crewmates: [
      {
        handle: "fen",
        displayName: "Fen",
        tint: "teal",
        lead: true,
        threadId: "t9",
        threadKind: "working",
        loginKey: "claude-code",
      },
    ],
    attention: [{ id: "question:a1", kind: "question", handle: "fen" }],
    readyTasks: [{ id: "task-1", owner: "fen" }],
    personLands: true,
  },
};

/** HQ's state of a Mate, as this build's HQ sends it. */
const mate = {
  projectId: "P_MATE",
  name: "Ada",
  face: "face-1",
  standupRequestedBy: null,
  chief: null,
  appId: "A1",
  appName: "Shop",
  changes: [
    {
      number: 7,
      repos: [
        {
          repo: "appdev",
          head: "a".repeat(40),
          mergedSha: "b".repeat(40),
          landedHead: "a".repeat(40),
        },
      ],
      title: "Add a login page",
      state: "merged",
    },
  ],
};

const decodeDown = Schema.decodeUnknownExit(Schema.fromJsonString(KeyLinkDown));

// witness: packages/shared/src/mateLink.ts | if (!UP_TYPES.has(type)) return { kind: "unknown", type }; → if (!UP_TYPES.has(type)) return INVALID;
it("SH1: A link frame from a newer HQ or Mate is read by the keys this build knows, a frame of an unknown type is passed by, and a known type whose body does not decode is refused", () => {
  // A newer Mate's overview: its keys this build does not know are passed by, the rest read.
  const newer = {
    ...overview,
    identity: { ...overview.identity, later: { protocol: 9 } },
    laterSection: [{ id: "x" }],
  };
  expect(
    readLinkUp(JSON.stringify({ type: "values", overview: { full: true, overview: newer } })),
  ).toEqual({
    kind: "message",
    message: { type: "values", overview: { full: true, overview } },
  });
  // A newer HQ's welcome, read the same way down the link.
  const welcome = decodeDown(
    JSON.stringify({
      type: "welcome",
      admission: "admission",
      pingIntervalMs: 30_000,
      relinkSpreadMs: 0,
      laterExtra: 1,
    }),
  );
  expect(welcome._tag === "Success" ? welcome.value : welcome._tag).toEqual({
    type: "welcome",
    admission: "admission",
    pingIntervalMs: 30_000,
    relinkSpreadMs: 0,
  });

  // A frame of a type this build does not know is passed by, the link kept.
  expect(readLinkUp(JSON.stringify({ type: "later-frame", windows: [] }))).toEqual({
    kind: "unknown",
    type: "later-frame",
  });
  const request = { type: "auto-update-policy", requestId: "request" };
  const policy = { orgId: "org", enabled: true, revision: 1 };
  expect(readLinkUp(JSON.stringify(request))).toEqual({ kind: "unknown", type: request.type });
  expect(decodeDown(JSON.stringify({ ...request, policy }))._tag).toBe("Failure");
  expect(decodeDown(JSON.stringify({ type: "ping" }))).toMatchObject({
    _tag: "Success",
    value: { type: "ping" },
  });

  // A known type whose body does not decode is refused, up and down.
  const long = { ...overview, main: { ...overview.main, title: "x".repeat(121) } };
  const { crew: _crew, ...partial } = overview;
  for (const frame of [
    JSON.stringify({ type: "values", overview: { full: true, overview: long } }),
    JSON.stringify({ type: "values", overview: { full: true, overview: partial } }),
    JSON.stringify({ type: "values", overview: { full: false, overview } }),
    JSON.stringify({ kind: "overview" }),
    JSON.stringify(["pong"]),
    "not a frame",
  ]) {
    expect(readLinkUp(frame), frame.slice(0, 60)).toEqual({ kind: "invalid" });
  }
  const broken = decodeDown(
    JSON.stringify({
      type: "welcome",
      admission: "admission",
      pingIntervalMs: 0,
      relinkSpreadMs: 0,
    }),
  );
  expect(broken._tag).toBe("Failure");
});

// witness: packages/shared/src/mateLink.ts | stopId: TaskStopId, → stopId: Schema.optionalKey(TaskStopId),
it("SH44: A taken task stop preserves its stop ID on the link and its acknowledgment requires that ID", () => {
  const taskId = "board-7";
  const stopId = "f027ed8e-1ae9-4be6-accf-e49073987621";
  const stop = { type: "task-stop", taskId, reason: "Released", requeued: true, take: 41 };
  for (const take of [null, 0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1, "41"])
    expect(decodeDown(JSON.stringify({ ...stop, take }))._tag).toBe("Failure");
  expect(decodeDown(JSON.stringify({ ...stop, stopId }))).toMatchObject({
    _tag: "Success",
    value: { ...stop, stopId },
  });
  expect(decodeDown(JSON.stringify(stop))).toMatchObject({ _tag: "Success", value: stop });
  const ack = { type: "task-stop-ack", taskId, stopId };
  expect(readLinkUp(JSON.stringify(ack))).toEqual({ kind: "message", message: ack });
  expect(readLinkUp(JSON.stringify({ type: "task-stop-ack", taskId }))).toEqual({
    kind: "invalid",
  });
});

// witness: packages/shared/src/zeropsRoles.ts | roleAtLeast(member.roleCode, "ADMIN") || member.canCreateProjects === true → member.canCreateProjects === true
it("SH2: Projects may be created by Zerops' own flag on the account or by an owner's or admin's role, and by no other role", () => {
  const roles = ["OWNER", "ADMIN", "BASIC_USER", "READ_ONLY", "NO_ACCESS", "SUPERUSER"];
  for (const roleCode of roles)
    for (const canCreateProjects of [false, true])
      for (const status of ["ACTIVE", "INVITED"]) {
        const creates =
          status === "ACTIVE" &&
          (roleCode === "OWNER" || roleCode === "ADMIN" || canCreateProjects);
        expect(
          mayCreateProjects({ roleCode, status, canCreateProjects }),
          `${roleCode}, flag ${canCreateProjects}, ${status}`,
        ).toBe(creates);
      }
});

// witness: packages/shared/src/zeropsRoles.ts | OWNER: "administer", → OWNER: "work",
it("SH5: A role reaches a project as none, read, work or administer: an owner as far as an admin, and a role this build does not know, or none at all, reaches nothing", () => {
  const table = [
    ["OWNER", "administer"],
    ["ADMIN", "administer"],
    ["BASIC_USER", "work"],
    ["READ_ONLY", "read"],
    ["NO_ACCESS", "none"],
    ["SUPERUSER", "none"],
    [undefined, "none"],
  ] as const;
  for (const [role, reach] of table) expect(projectReach(role), String(role)).toBe(reach);
});

// witness: packages/shared/src/mateReach.ts | work: works, → work: reach !== "none",
it("SH52: A person's reach in a Mate opens read from Read only up, work and administer from Basic user up, and operate to the conversation's operator alone; breaks: a Read-only colleague opens the project's files, or a colleague's role lets them write in the owner's conversation or open its terminal", () => {
  // role, conversation → read, work, administer, operate
  const table = [
    ["READ_ONLY", "reads", [true, false, false, false]],
    ["READ_ONLY", "operates", [true, false, false, true]],
    ["BASIC_USER", "reads", [true, true, true, false]],
    ["BASIC_USER", "operates", [true, true, true, true]],
    ["ADMIN", "reads", [true, true, true, false]],
    ["ADMIN", "operates", [true, true, true, true]],
    ["OWNER", "reads", [true, true, true, false]],
    ["OWNER", "operates", [true, true, true, true]],
  ] as const;
  for (const [role, conversation, [read, work, administer, operate]] of table)
    expect(mateReach({ conversation, role }), `${role} ${conversation}`).toEqual({
      read,
      work,
      administer,
      operate,
    });
});

/** A vectors grid: its header, and each `<role> <status>` row's remaining cells. */
function readGrid(grid: string) {
  const [header = [], ...rows] = grid
    .trim()
    .split("\n")
    .map((line) => line.trim().split(/\s+/u));
  return {
    header,
    rows: new Map(rows.map(([role, status, ...cells]) => [`${role} ${status}`, cells])),
  };
}

const gridRows = ROLE_ROWS.flatMap((role) => STATUS_ROWS.map((status) => [role, status] as const));

function decide(call: PermissionCall, facts: PermissionFacts): Decision {
  switch (call.fn) {
    case "createAppPermission":
      return createAppPermission(facts);
    case "appPermission":
      return appPermission(facts, call.verb, call.projectIds);
    case "structurePermission":
      return structurePermission(facts);
    case "addMatePermission":
      return addMatePermission(facts, call.projectIds);
    case "operateMatePermission":
      return operateMatePermission(facts, call.projectId);
    case "mateRecordPermission":
      return mateRecordPermission(facts, call.projectId, call);
    case "attachPermission":
      return attachPermission(facts, call.target);
    case "changePermission":
      return changePermission(facts, call.verb, call.projectIds);
    case "deployPermission":
      return deployPermission(facts, call.verb, call.projectId, call.productionMergers);
    case "detachPermission":
      return detachPermission(facts, call.projectId, call.held);
    case "deleteProjectPermission":
      return deleteProjectPermission(facts, call.projectId);
  }
}

// witness: packages/shared/src/zeropsPermissions.ts | if (!administers(roleOn(facts, member, projectId))) return refuse("not_project_admin"); → if (administers(roleOn(facts, member, projectId))) return refuse("not_project_admin");
it("SH6: Every verb the rule decides answers each organization role, project override, membership status and listed or gone project as the vectors HQ's twin replays say, so the client never offers what HQ refuses", () => {
  for (const vector of permissionVectors) {
    const { header, rows } = readGrid(vector.grid);
    expect(header, vector.name).toEqual(["role", "status", ...PROJECT_COLUMNS]);
    expect([...rows.keys()], vector.name).toEqual(gridRows.map((row) => row.join(" ")));
    for (const [roleCode, status] of gridRows) {
      const answered = PROJECT_COLUMNS.map((column) => {
        const decision = decide(vector.call, {
          member: {
            userId: VECTOR_USER_ID,
            roleCode,
            status,
            canCreateProjects: vector.canCreateProjects,
          },
          project: (id) =>
            id !== VECTOR_PROJECT_ID || column === "gone"
              ? undefined
              : column === "none"
                ? {}
                : { override: column },
        });
        return decision.allow ? "allow" : decision.reason;
      });
      expect(answered, `${vector.name}: ${roleCode} ${status}`).toEqual(
        rows.get(`${roleCode} ${status}`),
      );
    }
  }
});

// witness: packages/shared/src/zeropsOffers.ts | origin_remote: structure, → origin_remote: createAppPermission(facts),
it("SH8: Setting the automated Mates' key and making the GitHub app for a repository's origin are offered to an active owner or admin, refused to any other role, one who may create projects included, or to a member not active, and neither while the membership is not read", () => {
  const verbs = ["add_automated_mate", "origin_remote"];
  // role, status, its answer once the membership is read; a row without a role is no member row.
  const table = [
    ["OWNER", "ACTIVE", "allowed"],
    ["OWNER", "INVITED", "not_active_member"],
    ["ADMIN", "ACTIVE", "allowed"],
    ["ADMIN", "INVITED", "not_active_member"],
    ["BASIC_USER", "ACTIVE", "not_structure_writer"],
    ["BASIC_USER", "INVITED", "not_active_member"],
    ["READ_ONLY", "ACTIVE", "not_structure_writer"],
    ["READ_ONLY", "INVITED", "not_active_member"],
    ["NO_ACCESS", "ACTIVE", "not_structure_writer"],
    ["NO_ACCESS", "INVITED", "not_active_member"],
    [undefined, undefined, "not_active_member"],
  ] as const;
  for (const [roleCode, status, known] of table)
    for (const membership of ["known", "unread"] as const) {
      const facts: PermissionFacts = {
        member: roleCode === undefined ? undefined : { roleCode, status, canCreateProjects: true },
        project: () => undefined,
      };
      // Not read: the organization carries no `can` record (`decided`), so nothing is said.
      const can = membership === "known" ? organizationOffers(facts) : undefined;
      const expected =
        membership === "unread"
          ? { kind: "unknown" }
          : known === "allowed"
            ? { kind: "allowed" }
            : { kind: "refused", reason: known };
      for (const verb of verbs)
        expect(hqOffer(can, verb), `${roleCode} ${status} ${membership}: ${verb}`).toEqual(
          expected,
        );
    }
});

// witness: packages/shared/src/threadStatus.ts | if (thread.hasPendingUserInput) return status("input"); → if (thread.hasPendingUserInput) return status("approval");
it("SH3: Every thread status resolves to one phrase through the one resolver, the same for the web row and the palette pill", () => {
  for (const vector of threadStatusVectors) {
    // The rows and the palette read the resolver's own answer.
    const status = resolveThreadStatus(vector.input);
    expect(status, vector.name).toEqual(vector.expected);
  }
});

// witness: packages/shared/src/conversationKind.ts | if (state.on === "plan") return "planReady"; → if (state.on === "plan") return "input";
it("SH41: A conversation's kind comes from the engine row, with its pause read as idle; breaks: two readers give the same row different kinds", () => {
  const rows: ReadonlyArray<readonly [Parameters<typeof rowKind>[0], ReturnType<typeof rowKind>]> =
    [
      [{ kind: "waiting", on: "approval", words: null }, "approval"],
      [{ kind: "waiting", on: "plan", words: null }, "planReady"],
      ...(["question", "vault", "origin", "mirror", "start", "board", "unknown"] as const).map(
        (on) => [{ kind: "waiting", on, words: null }, "input"] as const,
      ),
      [{ kind: "working", waitsOnHelpers: false, since: 1 }, "working"],
      [{ kind: "working", waitsOnHelpers: true, since: 1 }, "working"],
      [{ kind: "queued", since: 1 }, "working"],
      [{ kind: "paused" }, "idle"],
      [{ kind: "failed", errorLine: "Model not found" }, "failed"],
      [{ kind: "idle" }, "idle"],
      [{ kind: "unknown" }, "idle"],
    ];
  for (const [state, kind] of rows) expect(rowKind(state), JSON.stringify(state)).toBe(kind);
});

// witness: packages/shared/src/threadStatus.ts | (!backgroundWorking && thread.latestTurn?.state === "error") → thread.latestTurn?.state === "error"
it("SH42: A V1 shell's work on helpers outlasts an ended error; breaks: a running Mate's row turns red after its turn ends", () => {
  expect(resolveThreadStatus(backgroundAfterErrorVector.input)).toEqual(
    backgroundAfterErrorVector.expected,
  );
});

/** Each named pair: ink on its ground, and the ratio it meets in both appearances. */
const contrastPairs = [
  ["text", "canvas", 4.5],
  ["text", "surface", 4.5],
  ["text", "surfaceRaised", 4.5],
  ["messageActionForeground", "messageAction", 4.5],
  ["messageActionForeground", "error", 4.5],
  ["accentSurfaceForeground", "accentSurface", 4.5],
  ["errorForeground", "errorSurface", 4.5],
  ["warningForeground", "warningSurface", 4.5],
  ["updateForeground", "updateSurface", 4.5],
  ["messageForeground", "messageSurface", 4.5],
  ["secondaryForeground", "secondary", 4.5],
  ["mutedForeground", "muted", 4.5],
  ["toolbarForeground", "toolbar", 4.5],
  ["sidebarForeground", "sidebar", 4.5],
  ["sidebarMutedForeground", "sidebar", 4.5],
  ["codeForeground", "codeBackground", 4.5],
  ["terminalForeground", "terminalBackground", 4.5],
  ["secondaryLabel", "canvas", 4.5],
  ["secondaryLabel", "surface", 4.5],
  ["focus", "canvas", 3],
  ["terminalCursor", "terminalBackground", 3],
] as const satisfies ReadonlyArray<readonly [ThemeColorRole, ThemeColorRole, number]>;

// witness: packages/shared/src/themePalettes.ts | text: "oklch(0.217787 0 0)", → text: "oklch(0.7 0 0)",
it("SH4: The theme defines every colour role in both appearances at full alpha, and each named contrast pair meets its ratio", () => {
  const light = ZEROPS_THEME.colors;
  const dark = ZEROPS_THEME.variants?.dark;
  expect(dark).toBeDefined();
  for (const [appearance, colors] of [
    ["light", light],
    ["dark", dark ?? light],
  ] as const) {
    expect(Object.keys(colors), appearance).toEqual(THEME_COLOR_ROLES);
    for (const [role, value] of Object.entries(colors))
      expect(parseThemeColor(value)?.alpha, `${appearance}/${role}`).toBe(1);
    for (const [ink, ground, ratio] of contrastPairs)
      expect(
        contrastRatio(colors[ink], colors[ground]),
        `${appearance}/${ink}/${ground}`,
      ).toBeGreaterThanOrEqual(ratio);
  }
  // The light placeholder is read on its input; the dark one is the Zerops exclusion.
  expect(contrastRatio(light.placeholder, light.input)).toBeGreaterThanOrEqual(4.5);
});

// witness: packages/shared/src/zeropsOffers.ts |   app.putLive === undefined ? {} : { add_production: app.putLive }; →   ({});
it("SH-PUT-LIVE-HQ: The doors' Put live offer is HQ's verdict on the reader's start alone, refused with HQ's words and code or allowed, and unsaid to everyone where HQ sends none; breaks: a person HQ refuses the start is offered Put live, and refused only after answering who production is for", () => {
  const facts: PermissionFacts = {
    member: { roleCode: "BASIC_USER", status: "ACTIVE", canCreateProjects: true, userId: "U1" },
    project: (id) => (id === "mate" ? {} : undefined),
  };
  const offer = (putLive: ApplicationFacts["putLive"]) =>
    hqOffer(
      applicationOffers(facts, {
        projectIds: ["mate"],
        placements: [{ projectId: "mate", kind: "mate" }],
        production: null,
        ...(putLive === undefined ? {} : { putLive }),
      }),
      "add_production",
    );
  const refused = {
    allow: false,
    reason: "Releasing needs the right to merge changes and access to Production.",
    code: "not_app_merger",
  } as const;
  expect(offer(refused)).toMatchObject({ kind: "refused", reason: refused.reason });
  expect(offer({ allow: true }).kind).toBe("allowed");
  expect(offer(undefined).kind).toBe("unknown");
});

// witness: packages/shared/src/zeropsOffers.ts |       : appPermission(facts, "push_repo", app.projectIds, creator), →       : structure,
it("SH-FOLLOW-MEMBER: Bringing a GitHub repository's code into Mate is offered to an Owner, an Admin and whoever develops in the application, connecting GitHub to an Owner or Admin alone, and neither to a reader; breaks: a Basic user's Mate waits for an Admin to keep a public repository's code, or a reader presses what HQ refuses", () => {
  const offered = (["OWNER", "ADMIN", "BASIC_USER", "READ_ONLY"] as const).map((roleCode) => {
    const can = applicationOffers(
      {
        member: { roleCode, status: "ACTIVE", canCreateProjects: false },
        project: (id) => (id === "mate" ? {} : undefined),
      },
      {
        projectIds: ["mate"],
        placements: [{ projectId: "mate", kind: "mate" }],
        production: null,
      },
    );
    return [hqOffer(can, HQ_FOLLOW_VERB).kind, hqOffer(can, HQ_REMOTE_WRITE_VERB).kind];
  });
  expect(offered).toEqual([
    ["allowed", "allowed"],
    ["allowed", "allowed"],
    ["allowed", "refused"],
    ["refused", "refused"],
  ]);
});

// witness: packages/shared/src/zeropsPermissions.ts |     app.listed === true && →     false &&
it("SH-P5-CREATOR: A member with no other access who made an application, listed to them while it holds no project, is offered its changes and Add Mate where they may create projects, as HQ's P5 allows; one HQ does not list them, or one holding a project they can't read, stays unseen; breaks: the Git page drops the maker's own application and New Mate stays closed although HQ lets them add one", () => {
  const facts: PermissionFacts = {
    member: { roleCode: "NO_ACCESS", status: "ACTIVE", canCreateProjects: true, userId: "U1" },
    project: (id) => (id === "p" ? {} : undefined),
  };
  const offers = (projectIds: ReadonlyArray<string>, listed: boolean) => {
    const can = applicationOffers(facts, {
      projectIds,
      placements: projectIds.map((projectId) => ({ projectId, kind: "plain" })),
      production: null,
      listed,
    });
    return (["read_change", "comment_change", "add_mate"] as const).map((verb) => {
      return hqOffer(can, verb).kind;
    });
  };
  expect([offers([], true), offers([], false), offers(["p"], true)]).toEqual([
    ["allowed", "allowed", "allowed"],
    ["refused", "refused", "refused"],
    ["refused", "refused", "refused"],
  ]);
});

// witness: packages/shared/src/zeropsPermissions.ts | return attachPermission(facts, { projectId, projectIds, kind: "mate", held, slotTaken: false }); → return adds;
it("SH9: Set up Mate on a held Mate is offered exactly to whom HQ's start admits: who may create projects and owns the project's attach, an owner or admin of the organization or an Admin grant on it; breaks: a Basic user presses it and HQ refuses, or an Admin has no way to set it up", () => {
  const table = [
    ["OWNER", false, undefined, "allowed"],
    ["ADMIN", true, undefined, "allowed"],
    ["BASIC_USER", false, undefined, "cannot_create_projects"],
    ["BASIC_USER", true, undefined, "not_own_new_mate"],
    ["BASIC_USER", true, "ADMIN", "allowed"],
  ] as const;
  for (const [roleCode, canCreateProjects, override, want] of table) {
    const facts: PermissionFacts = {
      member: { roleCode, status: "ACTIVE", canCreateProjects },
      project: (id) => (id === "p" ? (override === undefined ? {} : { override }) : undefined),
    };
    const can = placementOffers(facts, { projectId: "p", kind: "mate" }, { projectIds: ["p"] });
    const said = hqOffer(can, "set_up");
    expect([roleCode, override, said.kind === "refused" ? said.reason : said.kind]).toEqual([
      roleCode,
      override,
      want,
    ]);
  }
});

// witness: packages/shared/src/zeropsOffers.ts | if (kind === "plain") return { delete_project: deleteProjectPermission(facts, projectId) }; → if (false) return { delete_project: deleteProjectPermission(facts, projectId) };
it("SH12: A Zerops project placed without a Mate offers exactly its deletion with its project, to an Admin of that Zerops project; breaks: the deletion page offers its switch to someone HQ then refuses, or withholds it from an Admin.", () => {
  const table: ReadonlyArray<readonly [string, string, string | undefined, boolean, Decision]> = [
    ["OWNER", "ACTIVE", undefined, true, { allow: true }],
    ["ADMIN", "ACTIVE", undefined, true, { allow: true }],
    ["BASIC_USER", "ACTIVE", "ADMIN", true, { allow: true }],
    ["BASIC_USER", "ACTIVE", undefined, true, { allow: false, reason: "not_project_admin" }],
    ["OWNER", "ACTIVE", undefined, false, { allow: false, reason: "project_gone" }],
    ["OWNER", "INACTIVE", undefined, true, { allow: false, reason: "not_active_member" }],
  ];
  for (const [roleCode, status, override, listed, decision] of table) {
    const facts: PermissionFacts = {
      member: { roleCode, status },
      project: (id) =>
        id === "p" && listed ? (override === undefined ? {} : { override }) : undefined,
    };
    expect(
      placementOffers(facts, { projectId: "p", kind: "plain" }, { projectIds: ["p"] }),
    ).toEqual({ delete_project: decision });
  }
});

// witness: packages/shared/src/mateSignInAnswer.ts | (provider.driver !== "opencode" || → (true ||
it("SH11: OpenCode stands in for a person's sign-in only on a model key they set or once they chose it as the Mate's default model, never on its free models alone; breaks: a new Mate starts on a free model before its person signs in", () => {
  const ready = (driver: string, models: ReadonlyArray<string>) => ({
    instanceId: ProviderInstanceId.make(driver),
    driver: ProviderDriverKind.make(driver),
    enabled: true,
    installed: true,
    availability: "available" as const,
    status: "ready" as const,
    auth: { status: "authenticated" as const },
    models: models.map((slug) => ({ slug })),
  });
  const free = ready("opencode", ["opencode/beam-free", "opencode/big-pickle"]);
  const keyed = ready("opencode", ["opencode/beam-free", "nebius/some-model"]);
  const chosen = { instanceId: ProviderInstanceId.make("opencode") };
  const other = { instanceId: ProviderInstanceId.make("claudeAgent") };
  expect([
    standsInForSignIn(free, null),
    standsInForSignIn(free, other),
    standsInForSignIn(free, chosen),
    standsInForSignIn(keyed, null),
  ]).toEqual([false, false, true, true]);
});

// witness: packages/shared/src/mateSignInAnswer.ts | alternativePending || logins.includes("pending") → alternativePending && logins.includes("pending")
it("SH38: A Mate reports sign-in needed when every seat says no, not needed once any seat says yes, and no answer while it has a pending seat and none says yes; breaks: a restart reports a sign-out before a read finishes", () => {
  const needed = { signIn: "needed", runsWithoutSignIn: false } as const;
  const signedIn = { signIn: "not-needed", runsWithoutSignIn: false } as const;
  const alternative = { signIn: "not-needed", runsWithoutSignIn: true } as const;
  const cases: ReadonlyArray<
    [
      scenario: string,
      logins: ReadonlyArray<SignInSeat>,
      alternatives: ReadonlyArray<SignInSeat>,
      answer: ReturnType<typeof signInIdentity>,
    ]
  > = [
    ["default login answered authorized", ["yes"], ["no"], signedIn],
    ["answered OpenCode probe with no stand-in", ["no"], ["no"], needed],
    ["extra login still registering", ["no", "pending"], ["no"], {}],
    ["OpenCode with a key before its probe answers", ["no"], ["pending"], {}],
    ["OpenCode probe failed", ["no"], ["no"], needed],
    ["free models discovered without a selection", ["no"], ["no"], needed],
    ["extra login list unreadable with an authorized default", ["yes"], ["no"], signedIn],
    ["extra login list unreadable with defaults signed out", ["no"], ["no"], needed],
    ["settings unreadable with OpenCode ready on a key", ["no"], ["yes"], alternative],
    ["settings unreadable with free models only", ["no"], ["no"], needed],
    ["project token check pending", ["no"], ["pending"], {}],
    ["project token checked authenticated", ["no"], ["yes"], alternative],
    ["default with flag and credential but no check answer yet", ["pending"], ["no"], {}],
    ["default with flag and an inconclusive check", ["yes"], ["no"], signedIn],
    ["only extra login checked inconclusive", ["no"], [], needed],
    [
      "authorized default and OpenCode probe pending",
      ["yes"],
      ["pending"],
      { signIn: "not-needed" },
    ],
  ];
  for (const [scenario, logins, alternatives, answer] of cases) {
    expect(signInIdentity({ logins, alternatives }), scenario).toStrictEqual(answer);
  }
});

// witness: packages/shared/src/mateSignInAnswer.ts | mateLoginState(row.state, false, row.signedInBy) → row.state
it("SH-NOBODY: A login with nobody recorded asks for a sign-in, as its turn is refused: a login's seat is yes only where its signer's turn may start, and never yes or pending where that turn is refused; breaks: HQ is told no sign-in is needed, nobody is asked, and every message is refused", () => {
  const person = ZeropsUserId.make("person");
  const agent = {
    state: "authorized",
    credPresent: true,
    providerAuth: "authenticated",
    flagToken: false,
  } as const;
  const further = { kind: "subscription", state: "authorized" } as const;
  const checking = { verification: { status: "checking" } } as const;
  const agents = [
    ["working", agent, "yes"],
    ["no answer to its check", { ...agent, providerAuth: "unknown" }, "yes"],
    ["first check running", { ...agent, providerAuth: "unknown", ...checking }, "pending"],
    ["expired", { ...agent, providerAuth: "unauthenticated" }, "no"],
    ["credential gone", { ...agent, state: "reconnect", credPresent: false }, "no"],
    ["never signed in", { ...agent, state: "not-authorized", credPresent: false }, "no"],
  ] as const;
  const furthers = [
    ["working", further, "yes"],
    ["first check running", { ...further, state: "registering", ...checking }, "pending"],
    ["expired", { ...further, state: "needs-reauth" }, "no"],
    ["never signed in", { ...further, state: "not-authorized" }, "no"],
    ["API key", { ...further, kind: "apiKey" }, "yes"],
  ] as const;
  const runs = (refusal: unknown) => refusal === undefined;
  for (const [name, row, seat] of agents) {
    const signed = { ...row, authorizedBy: { subject: person } };
    expect(loginSeat(signed), name).toBe(seat);
    expect(runs(turnRefusal({ agent: signed, signer: person, person })), name).toBe(seat !== "no");
    expect(loginSeat(row), `${name}, nobody recorded`).toBe("no");
    expect(runs(turnRefusal({ agent: row, signer: undefined, person })), name).toBe(false);
  }
  for (const [name, row, seat] of furthers) {
    const turn = { state: row.state, token: false, person };
    expect(loginSeat({ ...row, signedInBy: person }), name).toBe(seat);
    expect(runs(loginTurnRefusal({ ...turn, signer: person })), name).toBe(seat !== "no");
    expect(loginSeat(row), `${name}, nobody recorded`).toBe("no");
    expect(runs(loginTurnRefusal({ ...turn, signer: undefined })), name).toBe(false);
  }
});

// witness: packages/shared/src/mateSignInAnswer.ts | row.verification?.status === "checking" && row.providerAuth === "unknown" → false
it("SH39: A login check with no earlier answer leaves its seat pending, an inconclusive check follows the login flag when there is one, and a stand-in counts once its probe answers; breaks: an expired login reads signed in at each restart", () => {
  const signer = ZeropsUserId.make("person");
  const oauth = {
    state: "authorized",
    credPresent: true,
    providerAuth: "unknown",
    authorizedBy: { subject: signer },
  } as const;
  // Claude's `loggedIn` true and false answers in agentSignIn's ZS1 reach this seam as providerAuth.
  const loggedIn = { ...oauth, providerAuth: "authenticated" } as const;
  const loggedOut = { ...oauth, providerAuth: "unauthenticated" } as const;
  const checking = { status: "checking" } as const;
  const unknown = { status: "unknown" } as const;
  const refused = { status: "unauthenticated" } as const;
  const authenticated = { status: "authenticated" } as const;
  const projectToken = { state: "authorized-token" } as const;
  const extra = { kind: "subscription", state: "registering", signedInBy: signer } as const;
  const apiKey = { kind: "apiKey", signedInBy: signer } as const;
  const loginCases = [
    [{ ...loggedIn, verification: authenticated }, "yes"],
    [{ ...loggedOut, verification: refused }, "no"],
    [{ ...oauth, verification: checking }, "pending"],
    [{ ...loggedIn, verification: checking }, "yes"],
    [{ ...oauth, verification: unknown }, "yes"],
    [{ ...oauth, state: "not-authorized", verification: unknown }, "no"],
    [{ ...oauth, state: "reconnect", credPresent: false, verification: checking }, "no"],
    [{ ...loggedIn, ...projectToken, verification: authenticated }, "no"],
    [{ ...extra, verification: checking }, "pending"],
    [{ ...extra, verification: unknown }, "no"],
    [{ ...extra, state: "authorized", verification: authenticated }, "yes"],
    [{ ...extra, state: "needs-reauth", verification: refused }, "no"],
    [{ ...extra, state: "not-authorized", verification: unknown }, "no"],
    [{ ...apiKey, state: "authorized", verification: checking }, "yes"],
    [{ ...apiKey, state: "not-authorized", verification: unknown }, "no"],
  ] as const;
  for (const [row, seat] of loginCases) expect(loginSeat(row), JSON.stringify(row)).toBe(seat);
  const tokenCases = [
    [{ ...projectToken, verification: checking }, "pending"],
    [{ ...projectToken, verification: authenticated }, "yes"],
    [{ ...projectToken, verification: refused }, "no"],
    [{ ...projectToken, verification: unknown }, "no"],
    [{ ...projectToken }, "no"],
    [{ state: "authorized", verification: authenticated }, "no"],
  ] as const;
  for (const [row, seat] of tokenCases) expect(tokenSeat(row), JSON.stringify(row)).toBe(seat);

  const initial = {
    instanceId: ProviderInstanceId.make("opencode"),
    driver: ProviderDriverKind.make("opencode"),
    enabled: true,
    installed: false,
    status: "warning",
    auth: { status: "unknown" },
    models: [],
  } as const;
  const ready = {
    ...initial,
    installed: true,
    status: "ready",
    auth: { status: "authenticated" },
  } as const;
  const free = { ...ready, models: [{ slug: "opencode/big-pickle" }] };
  const keyed = { ...ready, models: [{ slug: "nebius/some-model" }] };
  const chosen = { instanceId: initial.instanceId };
  const standInCases = [
    [initial, "pending", null, "pending"],
    [keyed, "pending", null, "pending"],
    [keyed, "failed", null, "no"],
    [initial, "answered", null, "no"],
    [keyed, "answered", null, "yes"],
    [free, "answered", null, "no"],
    [free, "answered", chosen, "yes"],
    [{ ...initial, driver: ProviderDriverKind.make("claudeAgent") }, "pending", null, "no"],
  ] as const;
  for (const [provider, probe, model, seat] of standInCases) {
    expect(standInSeat(provider, probe, model), JSON.stringify({ provider, probe, model })).toBe(
      seat,
    );
  }
});

// witness: packages/shared/src/readState.ts | return state === "answered" ? state : event; → return event;
it("SH40: A failed probe ends its wait, a late answer replaces failure, and a failed refresh keeps a known answer; breaks: a Mate whose provider never answers waits for good", () => {
  const cases = [
    ["pending", "answered", "answered"],
    ["pending", "failed", "failed"],
    ["failed", "answered", "answered"],
    ["failed", "failed", "failed"],
    ["answered", "answered", "answered"],
    ["answered", "failed", "answered"],
  ] as const;
  for (const [state, event, next] of cases) expect(nextReadState(state, event)).toBe(next);
});

// witness: packages/shared/src/crewHome.ts | unplaced(member) ? { ...member, ...only } : member → member
it("SH13: A crew drafted before the Mate's dev services are read keeps every crewmate, and its builder is placed on the only dev service, sharing the database it reaches, before Apply admits it; breaks: a crew card pressed on a Mate with a new dev service saves nobody, or a builder starts with nowhere for its copy", () => {
  const drafted = crewFromAsk({
    crew: "crew",
    devHosts: [],
    seats: [
      { name: "Lead", kind: "lead", part: "Plans the work." },
      { name: "Builder", kind: "writer", part: "Builds the app." },
      { name: "Reviewer", kind: "reader", part: "Reviews the work." },
    ],
  });
  const saved = parseCrewHome("crew", renderCrewHome(drafted));
  const read = saved.definition!;
  const project = { devHosts: ["appdev"], databaseHosts: ["appdev"] };
  const placed = withBuildersPlaced(read, project);
  expect({
    saved: saved.issues,
    unplaced: validateCrewTopology(read, project).map((issue) => [issue.code, issue.handle]),
    placed: placed.members.map((member) => [member.handle, member.host, member.database]),
    admitted: validateCrewTopology(placed, project),
  }).toEqual({
    saved: [],
    unplaced: [["host-missing", "builder"]],
    placed: [
      ["lead", undefined, undefined],
      ["builder", "appdev", "shared"],
      ["reviewer", undefined, undefined],
    ],
    admitted: [],
  });
});

// witness: packages/shared/src/crewHome.ts | if (places.devHosts.length + pools.length !== 1) return null; → if (places.devHosts.length + pools.length === 0) return null;
it("SH14: Among several dev services and dev pools a crew's builder is placed only where its crew card or the person named it, a named pool as a pool, and never by itself: it stays unplaced until the person picks; breaks: a builder starts on a service nobody chose, or a card's pool is taken for a service", () => {
  const places = { devHosts: ["appdev", "apidev"], pools: ["tinypool"] };
  const drafted = crewFromAsk({
    crew: "crew",
    ...places,
    seats: [
      { name: "Lead", kind: "lead", part: "Plans the work." },
      { name: "Api", kind: "writer", part: "Builds the API.", place: "apidev" },
      { name: "Pages", kind: "writer", part: "Builds the pages.", place: "tinypool" },
      { name: "Admin", kind: "writer", part: "Builds the admin." },
    ],
  });
  const placed = withBuildersPlaced(drafted, places);
  expect({
    placed: placed.members.map((member) => [member.handle, member.host, member.pool]),
    toPick: unplacedBuilders(placed).map((member) => member.handle),
  }).toEqual({
    placed: [
      ["lead", undefined, undefined],
      ["api", "apidev", undefined],
      ["pages", undefined, "tinypool"],
      ["admin", undefined, undefined],
    ],
    toPick: ["admin"],
  });
});

// witness: packages/shared/src/crewTemplates.ts | input.devHosts.includes(seat.place) → true
it("SH-NOPLACE: A builder whose card names a place this Mate does not have is placed as one that names none: on the only dev service, else by the person; breaks: a card is drawn whose press is refused because its host is no dev service", () => {
  const draftedOn = (devHosts: ReadonlyArray<string>) => {
    const drafted = crewFromAsk({
      crew: "crew",
      devHosts,
      seats: [{ name: "Api", kind: "writer", part: "Builds the API.", place: "api" }],
    });
    return withBuildersPlaced(drafted, { devHosts }).members.map((member) => member.host);
  };
  expect([draftedOn(["apidev"]), draftedOn(["apidev", "appdev"])]).toEqual([
    ["apidev"],
    [undefined],
  ]);
});

// witness: packages/shared/src/crewHome.ts |     [...members.map((member) => member.tint), ...elsewhere].flatMap((tint) => named(tint) ?? []), →     [...elsewhere].flatMap((tint) => named(tint) ?? []),
it("SH15: A crewmate its crew home gives no tint wears the first of the crew's tints no other crewmate wears, named or given before it, never its Mate's, in the crew's order, and one that names a tint keeps it; breaks: a hand-written crew's crewmates share a colour or their Mate's, or wear one in the top bar and another in the editor", () => {
  expect([
    ...crewTints(
      [{ handle: "lead" }, { handle: "builds", tint: "sky" }, { handle: "reviews", tint: null }],
      "violet",
    ),
  ]).toEqual([
    ["lead", "coral"],
    ["builds", "sky"],
    ["reviews", "olive"],
  ]);
});

// witness: packages/shared/src/crewHome.ts |     [...members.map((member) => member.tint), ...elsewhere].flatMap((tint) => named(tint) ?? []), →     [...members.map((member) => member.tint)].flatMap((tint) => named(tint) ?? []),
it("SH-TINTMATE: Someone new in a crew wears a tint no crewmate of the Mate wears, of this crew nor of its other crews, never its Mate's; breaks: a new crewmate in a second crew takes the face a crewmate of the first already wears, and the app bar's crews cannot tell them apart", () => {
  expect(
    crewTints([{ handle: "lead", tint: "coral" }, { handle: "kip" }], "violet", [
      "sky",
      "olive",
      null,
    ]).get("kip"),
  ).toBe("rose");
});

const CAREFUL = {
  name: "Careful engineer",
  instructions: "Work in small steps.\nSay what you checked.",
  template: { source: "premade" as const, id: "careful", revision: 2 },
};

/** A crew of one reviewer who carries the careful persona. */
const personaCrew = {
  crew: "guestbook",
  name: "Guestbook crew",
  brief: { title: "Guestbook", text: "Ship the guestbook.", doneWhen: [] },
  members: [
    {
      handle: "theo",
      displayName: "Theo",
      kind: "reader" as const,
      readOnly: true,
      restartAfterMerge: false,
      afterLandRestart: false,
      env: {},
      migrations: [],
      persona: CAREFUL,
      job: "Review every change.\n",
    },
  ],
};

// witness: packages/shared/src/crewHome.ts | persona: member.persona, → persona: undefined,
it("SH50: crewmates.yaml keeps a crewmate's persona, its template reference included, from one save to the next read; breaks: saving a crew drops the persona the person gave a crewmate", () => {
  const read = parseCrewHome("guestbook", renderCrewHome(personaCrew));
  expect([read.issues, read.definition?.members[0]?.persona]).toEqual([[], CAREFUL]);
});

// witness: packages/shared/src/crewHome.ts | persona: readPersona(who, CREWMATES_FILE, issues, handle), → persona: undefined,
it("SH51: A crewmate of the Mate read from crewmates.yaml carries its persona, its template reference included, so a seat in another crew keeps it; breaks: seating a crewmate in a second crew writes its record back without its persona", () => {
  expect(mateCrewmates(renderCrewHome(personaCrew)).map((crewmate) => crewmate.persona)).toEqual([
    CAREFUL,
  ]);
});

/** A member active in the organization with `roleCode`, as Zerops user `userId`. */
const boardMember = (userId: string, roleCode: string): PermissionFacts => ({
  member: { userId, roleCode, status: "ACTIVE" },
  project: () => undefined,
});

// witness: packages/shared/src/zeropsPermissions.ts | if (!writer(member) && !puts(member, task) && !takes(member, task)) → if (!writer(member) && !takes(member, task))
it("SH16: A task still on the Board is offered Stop by an owner or admin, by the person who put it and by the person who took it, and by no other member, and no task off the Board is; breaks: a putter cannot stop their own task, or any member stops another's", () => {
  const task = (state: string): BoardTask => ({
    stored: state,
    putBy: "ana",
    givenBack: false,
    protocol: 1,
    taker: { kind: "person", userId: "ben", mateProjectId: "mate-ben" },
    dropped: false,
    forMate: null,
  });
  const who = [
    ["owner", boardMember("olga", "OWNER")],
    ["admin", boardMember("adam", "ADMIN")],
    ["putter", boardMember("ana", "BASIC_USER")],
    ["taker", boardMember("ben", "BASIC_USER")],
    ["colleague", boardMember("cyril", "BASIC_USER")],
  ] as const;
  const answers = (state: string) =>
    who.map(([name, facts]) => {
      const decision = stopTaskPermission(facts, task(state));
      return [name, decision.allow ? "allow" : decision.reason];
    });
  expect({ taken: answers("taken"), queued: answers("queued"), done: answers("done") }).toEqual({
    taken: [
      ["owner", "allow"],
      ["admin", "allow"],
      ["putter", "allow"],
      ["taker", "allow"],
      ["colleague", "not_task_stopper"],
    ],
    queued: [
      ["owner", "allow"],
      ["admin", "allow"],
      ["putter", "allow"],
      ["taker", "allow"],
      ["colleague", "not_task_stopper"],
    ],
    done: [
      ["owner", "task_not_live"],
      ["admin", "task_not_live"],
      ["putter", "task_not_live"],
      ["taker", "task_not_live"],
      ["colleague", "not_task_stopper"],
    ],
  });
});

// witness: packages/shared/src/zeropsPermissions.ts | !mate.automated && → (mate.automated || true) &&
it("SH17: Take is offered on a queued task only to a person with a Mate of their own in the application, never for an automated Mate or another person's, and never on a task already taken or at work; breaks: a person's Take spends a colleague's Mate or the pool's", () => {
  const mates = [
    { projectId: "mate-ana", ownerUserId: "ana", automated: false, boardProtocol: 2 },
    { projectId: "mate-ben", ownerUserId: "ben", automated: false, boardProtocol: 2 },
    { projectId: "pool-1", ownerUserId: "cyril", automated: true, boardProtocol: 2 },
  ];
  const queued: BoardTask = {
    stored: "queued",
    putBy: null,
    givenBack: false,
    protocol: 1,
    taker: null,
    dropped: false,
    forMate: null,
  };
  const answer = (facts: PermissionFacts, task: BoardTask, mateProjectId?: string) => {
    const decision = takeTaskPermission(facts, task, mates, mateProjectId);
    return decision.allow ? "allow" : decision.reason;
  };
  expect({
    anaAny: answer(boardMember("ana", "BASIC_USER"), queued),
    anaOwn: answer(boardMember("ana", "BASIC_USER"), queued, "mate-ana"),
    anaBens: answer(boardMember("ana", "BASIC_USER"), queued, "mate-ben"),
    cyrilPool: answer(boardMember("cyril", "OWNER"), queued),
    dan: answer(boardMember("dan", "ADMIN"), queued),
    anaTaken: answer(boardMember("ana", "BASIC_USER"), { ...queued, stored: "taken" }),
    anaWorking: answer(boardMember("ana", "BASIC_USER"), { ...queued, stored: "working" }),
  }).toEqual({
    anaAny: "allow",
    anaOwn: "allow",
    anaBens: "no_own_mate",
    cyrilPool: "no_own_mate",
    dan: "no_own_mate",
    anaTaken: "task_not_queued",
    anaWorking: "task_not_queued",
  });
});

// witness: packages/shared/src/hqIntake.ts | task.takenAt != null → false
it("SH18: A person can still release, finish or stop a task they took when every linked change closed unmerged or its selected change is open; an ended task offers none of these presses; breaks: a taken task is stranded on the Board or an ended task is released back to the queue", () => {
  const record = (patch: Partial<HqAppTask>): HqAppTask => ({
    id: "t-1",
    title: "Cache the menu",
    label: "a conversation",
    url: null,
    state: "closed",
    mate: null,
    requestedBy: null,
    createdAt: "2026-11-20T10:00:00Z",
    startedAt: null,
    endedAt: null,
    spentUsd: null,
    workedMs: null,
    detail: null,
    change: null,
    pullRequest: null,
    link: null,
    // HQ files a closed task whose Work nothing moved as ended, in the stopped lane.
    work: { key: "t:t-1", title: "Cache the menu", state: "ended", stands: null },
    lane: "stopped",
    ...patch,
  });
  const ben = boardMember("ben", "BASIC_USER");
  const verbs = (task: HqAppTask) => {
    const board = boardTaskOf(task);
    return [
      releaseTaskPermission(ben, board),
      doneTaskPermission(ben, board),
      stopTaskPermission(ben, board),
    ].map((decision) => (decision.allow ? "allow" : decision.reason));
  };
  expect({
    takenClosed: verbs(
      record({
        taker: { kind: "person", userId: "ben", mateProjectId: "mate-ben" },
        takenAt: "2026-11-21T10:00:00Z",
        changes: [4],
      }),
    ),
    poolClosed: verbs(record({ taker: { kind: "pool", mateProjectId: "pool-1" }, takenAt: null })),
    takenReview: verbs(
      record({
        state: "review",
        taker: { kind: "person", userId: "ben", mateProjectId: "mate-ben" },
        takenAt: "2026-11-21T10:00:00Z",
        changes: [5],
      }),
    ),
    doneReview: verbs(record({ state: "review", taker: null, takenAt: null })),
  }).toEqual({
    takenClosed: ["allow", "allow", "allow"],
    poolClosed: ["not_task_taker", "not_task_taker", "not_task_stopper"],
    takenReview: ["allow", "allow", "allow"],
    doneReview: ["not_task_taker", "not_task_taker", "not_task_stopper"],
  });
});

// witness: packages/shared/src/hqIntake.ts | `${from.mateProjectId}\n${from.conversationId}\n${card}` → `${from.mateProjectId}\n${from.conversationId}`
it("SH19: One card's Put on board names the same request on every send, from any tab or device, and no other card or chat shares it; breaks: a put sent again after a lost answer makes a second task, or a second card's put answers the first card's task", () => {
  const ana = { mateProjectId: "mate-ana", conversationId: "chat-1" };
  const first = boardPutRequestId(ana, "request-1");
  expect({
    again: boardPutRequestId({ ...ana }, "request-1") === first,
    otherCard: boardPutRequestId(ana, "request-2") === first,
    otherChat: boardPutRequestId({ ...ana, conversationId: "chat-2" }, "request-1") === first,
    uuid: /^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u.test(first),
  }).toEqual({ again: true, otherCard: false, otherChat: false, uuid: true });
});

/** A task of the Board as HQ's Board view answers it, `patch` aside. */
const boardRecord = (patch: Partial<HqAppTask>): HqAppTask => ({
  id: "t-2",
  title: "Offer gift wrapping",
  label: "the Board",
  url: null,
  state: "queued",
  mate: null,
  requestedBy: null,
  createdAt: "2026-11-20T10:00:00Z",
  startedAt: null,
  endedAt: null,
  spentUsd: null,
  workedMs: null,
  detail: null,
  change: null,
  pullRequest: null,
  link: null,
  // HQ files a queued task as not started, in its first lane.
  work: { key: "t:t-2", title: "Offer gift wrapping", state: "notStarted", stands: null },
  lane: "notStarted",
  ...patch,
});

// witness: packages/shared/src/zeropsPermissions.ts | mate.boardProtocol >= task.protocol && → mate.boardProtocol >= 1 &&
it("SH20: Take of a task put on the Board directly is offered only into a person's own Mate whose server reads such a task, while a task put from a conversation is offered into any of theirs that takes the Board; breaks: a Take sends a New task to an older Mate that drops it, or every Mate not yet updated loses Take", () => {
  const mates = [
    { projectId: "mate-old", ownerUserId: "ana", automated: false, boardProtocol: 1 },
    { projectId: "mate-new", ownerUserId: "ana", automated: false, boardProtocol: 2 },
  ];
  const direct = boardTaskOf(
    boardRecord({ source: { kind: "board", putBy: "ben", title: "Offer gift wrapping" } }),
  );
  const fromChat = boardTaskOf(
    boardRecord({
      label: "a conversation",
      source: {
        kind: "conversation",
        putBy: "ben",
        mateProjectId: "mate-ben",
        conversationId: "chat-1",
        title: "Offer gift wrapping",
      },
    }),
  );
  const ana = boardMember("ana", "BASIC_USER");
  const answer = (task: BoardTask, mateProjectId: string) => {
    const decision = takeTaskPermission(ana, task, mates, mateProjectId);
    return decision.allow ? "allow" : decision.reason;
  };
  expect({
    directOld: answer(direct, "mate-old"),
    directNew: answer(direct, "mate-new"),
    chatOld: answer(fromChat, "mate-old"),
    chatNew: answer(fromChat, "mate-new"),
  }).toEqual({
    directOld: "no_own_mate",
    directNew: "allow",
    chatOld: "allow",
    chatNew: "allow",
  });
});

// witness: packages/shared/src/hqIntake.ts | task.source?.kind === "conversation" || task.source?.kind === "board" → task.source?.kind === "conversation"
it("SH21: Among basic members, only its putter can stop a task put directly on the Board while a pool Mate holds it; breaks: a New task's putter loses Stop or another basic member can stop that task", () => {
  const task = boardTaskOf(
    boardRecord({
      state: "waiting",
      source: { kind: "board", putBy: "ana", title: "Offer gift wrapping" },
      taker: { kind: "pool", mateProjectId: "pool-1" },
    }),
  );
  expect({
    putter: stopTaskPermission(boardMember("ana", "BASIC_USER"), task),
    colleague: stopTaskPermission(boardMember("ben", "BASIC_USER"), task),
  }).toEqual({
    putter: { allow: true },
    colleague: { allow: false, reason: "not_task_stopper" },
  });
});

// witness: packages/shared/src/hqIntake.ts | ? `board\n${card}` → ? "board"
it("SH22: A New task on the Board names one request per draft, the same on every send of it, and no other draft or card shares it; breaks: a second New task is answered with the first one's task, or a draft sent again after a lost answer makes a second task", () => {
  const first = boardPutRequestId(undefined, "draft-1");
  expect({
    again: boardPutRequestId(undefined, "draft-1") === first,
    otherDraft: boardPutRequestId(undefined, "draft-2") === first,
    card:
      boardPutRequestId({ mateProjectId: "mate-ana", conversationId: "chat-1" }, "draft-1") ===
      first,
    uuid: /^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u.test(first),
  }).toEqual({ again: true, otherDraft: false, card: false, uuid: true });
});

// witness: packages/shared/src/zeropsPermissions.ts | if (!writer(member) && !puts(member, task)) return refuse("not_need_dropper"); → if (!writer(member)) return refuse("not_need_dropper");
it("SH23: A held task's need is dropped by the person who put it or by an owner or admin, by no other member and on no task that is not held; breaks: a putter cannot free their own task from a need that broke, or any member drops what another's task waits for", () => {
  const task = (state: string): BoardTask => ({
    stored: state,
    putBy: "ana",
    givenBack: false,
    protocol: 1,
    taker: null,
    dropped: false,
    forMate: null,
  });
  const who = [
    ["owner", boardMember("olga", "OWNER")],
    ["admin", boardMember("adam", "ADMIN")],
    ["putter", boardMember("ana", "BASIC_USER")],
    ["colleague", boardMember("cyril", "BASIC_USER")],
  ] as const;
  const answers = (state: string) =>
    who.map(([name, facts]) => {
      const decision = dropNeedPermission(facts, task(state));
      return [name, decision.allow ? "allow" : decision.reason];
    });
  expect({ held: answers("held"), queued: answers("queued") }).toEqual({
    held: [
      ["owner", "allow"],
      ["admin", "allow"],
      ["putter", "allow"],
      ["colleague", "not_need_dropper"],
    ],
    queued: [
      ["owner", "task_not_held"],
      ["admin", "task_not_held"],
      ["putter", "task_not_held"],
      ["colleague", "not_need_dropper"],
    ],
  });
});

// witness: packages/shared/src/hqIntake.ts |   history: Schema.optionalKey(Schema.Array(KnownTaskEvent)), →   history: Schema.optionalKey(Schema.Array(HqTaskEvent)),
it("SH24: A Board read whose task history holds a moment of a kind this client does not know reads, that moment skipped and every other kept; breaks: a newer HQ's history kind blanks every Board", () => {
  const read = Schema.decodeUnknownOption(HqAppTasksView)({
    tasks: [
      {
        ...boardRecord({}),
        history: [
          { kind: "asked", at: "2026-11-27T10:00:00.000Z", question: "Weekly or all-time?" },
          { kind: "reopened", at: "2026-11-27T10:05:00.000Z" },
          { kind: "answered", at: "2026-11-27T10:10:00.000Z" },
        ],
      },
    ],
  });
  expect(Option.getOrUndefined(read)?.tasks[0]?.history?.map((event) => event?.kind)).toEqual([
    "asked",
    undefined,
    "answered",
  ]);
});

// witness: packages/shared/src/hqIntake.ts |   progress: Schema.optionalKey(KnownTaskProgress), →   progress: Schema.optionalKey(Schema.NullOr(HqTaskProgress)),
it("SH35: A Board read carries a taken task's crew progress as HQ answers it, and reads none where HQ answers none or a state this client does not know, every other field kept; breaks: a newer HQ's crew state blanks every Board", () => {
  // As the spec's Board view answers a taken task's progress: `{state,done,total,at}` or `null`.
  const word = { state: "working", done: 3, total: 17, at: "2026-12-02T10:00:00.000Z" };
  const read = Schema.decodeUnknownOption(HqAppTasksView)({
    tasks: [
      { ...boardRecord({ id: "a" }), progress: word },
      { ...boardRecord({ id: "b" }), progress: null },
      boardRecord({ id: "c" }),
      { ...boardRecord({ id: "d" }), progress: { ...word, state: "resting" } },
    ],
  });
  expect(
    Option.getOrUndefined(read)?.tasks.map((task) => [task.id, task.progress ?? null]),
  ).toEqual([
    ["a", word],
    ["b", null],
    ["c", null],
    ["d", null],
  ]);
});

// witness: packages/shared/src/hqChanges.ts |   "asleep", →   "sleeping",
it("SH54: A Mate's navigation value reads its runs report whole, a stopped preview and a run zcp could not read among them, and a change reads HQ's open and its Accept build's parts with each preview's service, commit and address; breaks: a Mate whose newer work stopped a preview loses every run, or the change card cannot open its preview", () => {
  const head = "a".repeat(40);
  const main = "b".repeat(40);
  const at = "2026-12-09T15:00:00.000Z";
  const change = 15;
  const runs = {
    at,
    runs: [
      {
        slot: "preview",
        repo: "web",
        part: "webstage",
        host: "webc15",
        change,
        role: "changed",
        commit: head,
        address: "https://webc15-a001-3000.prg1.zerops.app",
        state: "running",
      },
      {
        slot: "preview",
        repo: "api",
        part: "apistage",
        host: "apic15",
        change,
        role: "caller",
        commit: main,
        state: "asleep",
      },
      {
        slot: "dev",
        repo: "web",
        part: "webstage",
        host: "webpool-2",
        branch: "colours",
        change: 16,
        commit: null,
        state: "unknown",
      },
    ],
  };
  const open = { slot: "preview", address: runs.runs[0]!.address!, state: "running" };
  const build = {
    id: "accept",
    number: change,
    repos: [{ repo: "web", head, main }],
    origin: "accept",
    version: 2,
    state: "passed",
    at,
    parts: [
      {
        repo: "web",
        part: "webstage",
        setup: "webstage",
        role: "changed",
        service: "webc15",
        commit: head,
        main,
        address: open.address,
        outcome: "ok",
      },
    ],
  };
  expect(Option.getOrUndefined(Schema.decodeUnknownOption(HqMateParts.fields.runs)(runs))).toEqual(
    runs,
  );
  const lifecycle = Schema.Struct({
    open: HqChangeLifecycleFields.open,
    previewBuild: HqChangeLifecycleFields.previewBuild,
  });
  expect(
    Option.getOrUndefined(Schema.decodeUnknownOption(lifecycle)({ open, previewBuild: build })),
  ).toEqual({ open, previewBuild: build });
});

// witness: packages/shared/src/hqStream.ts | Schema.Literals(["operates", "watches", "read_only", "none"]) → Schema.Literals(["operates", "read_only", "none"])
it("SH28: HQ person facts decode a watcher's entry without replacing it with the old role refusal", () => {
  const fact = {
    entry: "watches",
    mine: false,
    ownerUserId: "opener",
  };
  expect(Option.getOrUndefined(Schema.decodeUnknownOption(HqPersonFacts)(fact))).toEqual(fact);
});

// witness: packages/shared/src/zeropsPermissions.ts | return task.stored === "held" || (task.stored === "queued" && !task.givenBack) → return task.stored === "held" || task.stored === "queued"
it("SH37: The Board offers Edit on a person's put to its putter or an owner or admin while held or queued with no Mate still on it; breaks: a brief changes under a Mate's work or a putter cannot fix the words of a task nobody took", () => {
  const putByAna = (stored: string, more: Partial<BoardTask> = {}): BoardTask => ({
    stored,
    putBy: "ana",
    givenBack: false,
    protocol: 1,
    taker: null,
    dropped: false,
    forMate: null,
    ...more,
  });
  const ana = boardMember("ana", "BASIC_USER");
  const adam = boardMember("adam", "ADMIN");
  const cyril = boardMember("cyril", "BASIC_USER");
  const pool = { kind: "pool", mateProjectId: "sol" } as const;
  expect({
    putterQueued: taskEditable(ana, putByAna("queued")),
    adminHeld: taskEditable(adam, putByAna("held")),
    memberQueued: taskEditable(cyril, putByAna("queued")),
    putterGivenBack: taskEditable(ana, putByAna("queued", { givenBack: true })),
    putterWorking: taskEditable(ana, putByAna("working", { taker: pool })),
    adminWorking: taskEditable(adam, putByAna("working", { taker: pool })),
    putterTaken: taskEditable(
      ana,
      putByAna("taken", { taker: { kind: "person", userId: "ben", mateProjectId: "mate-ben" } }),
    ),
    ownerIssue: taskEditable(boardMember("olga", "OWNER"), { ...putByAna("queued"), putBy: null }),
  }).toEqual({
    putterQueued: "edit",
    adminHeld: "edit",
    memberQueued: "none",
    putterGivenBack: "none",
    putterWorking: "none",
    adminWorking: "none",
    putterTaken: "none",
    ownerIssue: "none",
  });
});

const decodeMateState = Schema.decodeUnknownSync(MateStateAnswer);

// witness: packages/shared/src/mateLink.ts | standupPersona: LinkedMate.fields.standupPersona, →
it("SH53: HQ's answer to GET /api/mate/state is read with the Mate's name, who asked for its stand-up, the persona chosen then and whether it is automated, the rest of the answer passed by; breaks: a Mate made with a persona stands up as its default, or an automated one waits for a person's sign-in", () => {
  const persona = { name: "Reviewer", instructions: "Review each change before it ships." };
  const answer = decodeMateState({
    mate: {
      ...mate,
      repos: [{ name: "appdev", mainHead: "b".repeat(40), mirror: "kept" }],
      standupRequestedBy: "owner",
      standupPersona: persona,
      automated: true,
      rev: 7,
    },
    later: {},
  });
  expect(answer.mate).toEqual({
    name: mate.name,
    appId: mate.appId,
    changes: mate.changes,
    repos: [{ name: "appdev", mainHead: "b".repeat(40) }],
    standupRequestedBy: "owner",
    standupPersona: persona,
    automated: true,
  });
});

// witness: packages/shared/src/mateLink.ts | standupUnset: LinkedMate.fields.standupUnset, →
it("SH-UNSET: HQ's answer to GET /api/mate/state is read with the keys of the project variables the Mate's birth did not set, in HQ's order; breaks: a Mate stands up on a project missing values its tier declares and nobody is told", () => {
  const answer = decodeMateState({
    mate: {
      ...mate,
      repos: [],
      standupRequestedBy: "owner",
      standupUnset: ["SMTP_PASS", "SEED"],
      rev: 7,
    },
  });
  expect(answer.mate.standupUnset).toEqual(["SMTP_PASS", "SEED"]);
});

// witness: packages/shared/src/userAsk.ts | rest.trimStart().startsWith(UNSET_OPENER) → true
it("SH-STANDUP-ASK: The stand-up ask names the project variables the Mate's birth did not set for its agent to ask for or set, and reads as the stand-up whether or not it names any and whether a preview folds its paragraph, while a person's ask that only begins alike, words of their own after the sentence included, does not; breaks: the stand-up that names variables shows as the person's own message and its run as their task", () => {
  const ask = mateStandUpAsk(["SMTP_PASS", "SEED"]);
  expect(ask).toBe(
    "Stand up development of the project.\n\nThese project variables are declared but not set: SMTP_PASS, SEED. Ask the person for them, or set them.",
  );
  expect(mateStandUpAsk([])).toBe("Stand up development of the project.");
  expect(
    [
      ask,
      ask.replace("\n\n", " "),
      mateStandUpAsk([]),
      "Stand up development of the project.x",
      "Stand up development of the project. Then add a blog page.",
    ].map(isMateStandUpAsk),
  ).toEqual([true, true, true, false, false]);
});

// witness: packages/shared/src/zeropsPermissions.ts | if (task.forMate !== null && !own.some → if (false && !own.some
it("SH55: Take of a task its put named a Mate for is offered only into that Mate, and a task named for nobody into any of the person's own; breaks: a person takes a task put for one Mate onto another of theirs, or a task for any Mate loses Take", () => {
  const mates = [
    { projectId: "mate-moss", ownerUserId: "ana", automated: false, boardProtocol: 5 },
    { projectId: "mate-wren", ownerUserId: "ana", automated: false, boardProtocol: 5 },
    { projectId: "mate-ben", ownerUserId: "ben", automated: false, boardProtocol: 5 },
  ];
  const queued = (forMate: string | null): BoardTask => ({
    stored: "queued",
    putBy: "ben",
    givenBack: false,
    protocol: 1,
    taker: null,
    dropped: false,
    forMate,
  });
  const answer = (facts: PermissionFacts, task: BoardTask, mateProjectId?: string) => {
    const decision = takeTaskPermission(facts, task, mates, mateProjectId);
    return decision.allow ? "allow" : decision.reason;
  };
  const ana = boardMember("ana", "BASIC_USER");
  expect({
    forMossIntoMoss: answer(ana, queued("mate-moss"), "mate-moss"),
    forMossIntoWren: answer(ana, queued("mate-moss"), "mate-wren"),
    forMossAny: answer(ana, queued("mate-moss")),
    forBensAny: answer(ana, queued("mate-ben")),
    forAnyIntoWren: answer(ana, queued(null), "mate-wren"),
  }).toEqual({
    forMossIntoMoss: "allow",
    forMossIntoWren: "task_for_other_mate",
    forMossAny: "allow",
    forBensAny: "task_for_other_mate",
    forAnyIntoWren: "allow",
  });
});

// witness: packages/shared/src/zeropsPermissions.ts | const develops = appPermission(facts, "push_repo", projectIds); → const develops = appPermission(facts, "read_app", projectIds);
it("SH56: A Reader of an application puts no task on its Board, directly or from a conversation, while a Basic user of one of its projects does; breaks: a Reader is offered a put HQ refuses not_app_developer", () => {
  const onProject = (roleCode: string): PermissionFacts => ({
    member: { userId: "ana", roleCode, status: "ACTIVE" },
    project: (projectId) => (projectId === "p-app" ? {} : undefined),
  });
  const answer = (facts: PermissionFacts, mateProjectId?: string) => {
    const decision = putTaskPermission(facts, ["p-app", "mate-moss"], mateProjectId);
    return decision.allow ? "allow" : decision.reason;
  };
  expect({
    readerDirect: answer(onProject("READ_ONLY")),
    readerFromChat: answer(onProject("READ_ONLY"), "mate-moss"),
    basicDirect: answer(onProject("BASIC_USER")),
    basicFromChat: answer(onProject("BASIC_USER"), "mate-moss"),
  }).toEqual({
    readerDirect: "not_app_developer",
    readerFromChat: "not_app_developer",
    basicDirect: "allow",
    basicFromChat: "allow",
  });
});

// witness: packages/shared/src/messagePreview.ts | const FILE_PATH = /(?<![\w.:/~-])~?(?:\/\.?[\w@-](?:[\w.@-]*[\w@-])?){2,}\/?/gu; → const FILE_PATH = /(?<![\w.~-])~?(?:\/\.?[\w@-](?:[\w.@-]*[\w@-])?){2,}\/?/gu;
it("SH-PATHNAME: A row's words say each file path by its last part, as its chip in the conversation does, and leave an address, a relative path and a lone root alone; breaks: a Mate's line spells /var/www/app/… in full, or an address is cut to its last part", () => {
  expect(
    [
      "The three files under /var/www/app/web/src are ready.",
      "Edited ~/www/app/index.html, ~/.config/mate and /srv/site/.",
      "Live at https://app.example.com/docs/start and in docs/start.",
      "Run it from /tmp.",
    ].map(pathNames),
  ).toEqual([
    "The three files under src are ready.",
    "Edited index.html, mate and site.",
    "Live at https://app.example.com/docs/start and in docs/start.",
    "Run it from /tmp.",
  ]);
});

/** A crewmate as written before any stance: no `database:`. */
const withoutStance = <M extends { readonly database?: "shared" }>(member: M) => {
  const { database: _database, ...written } = member;
  return written;
};

// witness: packages/shared/src/crewHome.ts |   if (member.pool !== undefined) return true; →   if (member.pool !== undefined) return false;
it("SH-DB-STANCE: Every builder the setup writes states its database stance, one on a dev service that reaches a database and one from a pool alike, unless it says how it reaches its own; a reader and a builder on a service without one state none; breaks: a pool builder's copy that reaches a database is refused at its lease, so the crew never starts", () => {
  const places = { devHosts: ["appdev", "webdev"], databaseHosts: ["appdev"], pools: ["apppool"] };
  const drafted = crewFromAsk({
    crew: "crew",
    ...places,
    seats: [
      { name: "Lead", kind: "lead", part: "Plans the work." },
      { name: "Api", kind: "writer", part: "Builds the API.", place: "appdev" },
      { name: "Web", kind: "writer", part: "Builds the pages.", place: "webdev" },
      { name: "Pool", kind: "writer", part: "Builds the app.", place: "apppool" },
      { name: "Reviewer", kind: "reader", part: "Reviews the work." },
    ],
  });
  const placed = withBuildersPlaced(drafted, places);
  const own = withSharedDatabase(
    {
      ...drafted,
      members: drafted.members.map((member) =>
        member.handle === "pool"
          ? { ...withoutStance(member), env: { DB_HOST: "own" } }
          : withoutStance(member),
      ),
    },
    places.databaseHosts,
  );
  expect({
    placed: placed.members.map((member) => [member.handle, member.database]),
    own: own.members.find((member) => member.handle === "pool")?.database,
  }).toEqual({
    placed: [
      ["lead", undefined],
      ["api", "shared"],
      ["web", undefined],
      ["pool", "shared"],
      ["reviewer", undefined],
    ],
    own: undefined,
  });
});

// witness: packages/contracts/src/says.ts | (isSaysTone(tone) ? tone : "neutral") → (isSaysTone(tone) ? tone : "info")
it("SH-SAYS: HQ's answer to where a thing stands is read with a word nobody met, and with a tone nobody met as neutral; breaks: HQ adds one state and every Board that holds such a task fails to read", () => {
  const read = Schema.decodeUnknownSync(Says);
  const said = {
    word: "paused-by-budget",
    label: "Paused",
    line: "The month's budget is spent.",
    moving: false,
    since: null,
    seen: "2026-12-29T10:00:00Z",
  };
  expect([read({ ...said, tone: "violet" }), read({ ...said, tone: "danger" })]).toEqual([
    { ...said, tone: "neutral" },
    { ...said, tone: "danger" },
  ]);
});

// witness: packages/shared/src/mateLink.ts | origin: Schema.optionalKey(RepoOrigin), →
it("SH-ORIGINASK: Mate state retains the current origin and accepts repositories with no origin or an older answer", () => {
  const origin = { url: "https://github.com/example/web", mode: "github", main: "paused" };
  const repos = [
    { name: "web", mainHead: null, origin },
    { name: "api", mainHead: null, origin: null },
    { name: "job", mainHead: null },
  ];
  expect(decodeMateState({ mate: { ...mate, repos } }).mate.repos).toEqual(repos);
});
