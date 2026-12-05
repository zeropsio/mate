import type { GroupEnvironmentTier } from "@t3tools/client-runtime/zerops";

/** The environment setup form named by the Projects address. */
export interface EnvironmentSetUp {
  readonly groupId: string;
  readonly role: "stage" | "prod";
}

export interface EnvironmentSetUpForm extends EnvironmentSetUp {
  readonly close: () => void;
}

export function parseEnvironmentSetUp(value: unknown): EnvironmentSetUp | undefined {
  if (typeof value !== "string") return undefined;
  const [groupId, role, extra] = value.split(":");
  if (!groupId || /\s/u.test(groupId) || extra !== undefined) return undefined;
  return role === "stage" || role === "prod" ? { groupId, role } : undefined;
}

export function environmentSetUpSearch(raw: Record<string, unknown>): { readonly setUp?: string } {
  return typeof raw.setUp === "string" && parseEnvironmentSetUp(raw.setUp) !== undefined
    ? { setUp: raw.setUp }
    : {};
}

export function environmentSetUpLocation(groupId: string, tier: GroupEnvironmentTier) {
  const role = tier === "production" ? "prod" : "stage";
  return {
    to: "/zerops" as const,
    search: (previous: Record<string, unknown>) => ({
      ...previous,
      setUp: `${groupId}:${role}`,
    }),
  };
}

export const closeEnvironmentSetUpLocation = {
  to: "/zerops",
  replace: true,
  search: ({ setUp: _closed, ...remaining }: Record<string, unknown>) => remaining,
} as const;

/** The setup form submits to the mounted account's one coordinator, never directly to HQ. */
export interface GitEnvironmentSetup {
  readonly connect: (
    repo: string,
    url: string,
    token: string,
    replace: boolean,
    branch?: string,
  ) => Promise<import("@t3tools/shared/hqChanges").HqRemoteProbe>;
  readonly preview: (
    branch: string,
  ) => Promise<ReadonlyArray<import("@t3tools/shared/hqChanges").HqGitAdoption>>;
  readonly add: (
    request: import("@t3tools/shared/hqChanges").AddGitEnvironmentRequest,
  ) => Promise<void>;
}

export function gitEnvironmentSetup(input: {
  readonly orgId: string;
  readonly appId: string;
  readonly hqProjectId: string;
  readonly operations: Pick<
    import("./accountOperations").AccountOperations,
    "run" | "runGitCandidate"
  >;
}): GitEnvironmentSetup {
  const { operations, ...scope } = input;
  return {
    connect: (repo, url, token, replace, branch) => {
      if (operations.runGitCandidate === undefined)
        return Promise.reject(new Error("Update the client to connect a Git remote."));
      return operations.runGitCandidate(
        replace
          ? {
              kind: "replace-git-remote-token",
              ...scope,
              repo,
              ...(branch === undefined ? {} : { branch }),
            }
          : {
              kind: "connect-git-remote",
              ...scope,
              repo,
              url,
              ...(branch === undefined ? {} : { branch }),
            },
        token,
      );
    },
    preview: (branch) =>
      operations.run(
        {
          kind: "preview-git-environment",
          ...scope,
          request: { target: { kind: "git", branch, delivery: "direct" } },
        },
        {
          orgId: scope.orgId,
          unobserved: "HQ isn't answering. Review the branch again when it returns.",
        },
      ),
    add: async (request) => {
      await operations.run(
        { kind: "add-git-environment", ...scope, request },
        {
          orgId: scope.orgId,
          unobserved:
            "HQ isn't answering. It may have added the environment; check its record before trying again.",
        },
      );
    },
  };
}
