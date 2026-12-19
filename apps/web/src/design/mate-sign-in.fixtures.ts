import { EnvironmentId, ZeropsUserId, type ZeropsLoginState } from "@t3tools/contracts";
import type { EvidenceFixture, FlowEvidence } from "./mount";

type Commit = NonNullable<FlowEvidence["account"]>["commits"][number];
type Baseline = Extract<Commit, { kind: "baseline-commit" }>;
type Row = NonNullable<Baseline["rows"]>[number];

const orgId = "sign-in-org";
const user = { id: ZeropsUserId.make("viewer"), email: "viewer@example.test" };
const owner = ZeropsUserId.make("colleague");
const projectId = "wren";
const service = { id: "wren-zcp", name: "zcp", status: "ACTIVE" } as const;
const project = {
  id: projectId,
  name: "Wren",
  clientId: orgId,
  status: "ACTIVE",
  tagList: [],
} as const;
const hqRevision = { kind: "hq", incarnation: "fixture", revision: 1 } as const;
const zeropsRevision = { kind: "zerops", version: 1 } as const;

const baseline = (scope: Baseline["scope"], rows: ReadonlyArray<Row>): Baseline => ({
  kind: "baseline-commit",
  scope,
  generation: 0,
  via: scope.startsWith("hq:") ? "hq-stream" : "zerops-read",
  members: rows.map(({ id }) => id),
  rows,
});

function fixture(
  state: ZeropsLoginState | undefined,
  options: {
    readonly watcher?: boolean;
    readonly signer?: boolean;
  } = {},
): EvidenceFixture<Record<string, never>> {
  const person = options.watcher ? owner : user.id;
  const signedInBy = options.signer ? person : null;
  const signers = options.signer ? { "claude-code": person } : {};
  const environmentId = EnvironmentId.make("wren-environment");
  return {
    kind: "evidence",
    props: {},
    route: { path: "/zerops", entry: "/zerops" },
    evidence: {
      viewer: {
        user,
        activeOrganization: {
          id: orgId,
          name: "Acme",
          membershipId: "viewer-member",
          roleCode: "OWNER",
          canCreateProjects: true,
        },
      },
      atomSeeds: {
        candidates: {
          state: "known",
          asOf: { ordinal: 1, atMs: 0 },
          coverage: "complete",
          freshness: { kind: "live" },
          value: [
            {
              key: projectId,
              group: "connected",
              project,
              environmentId,
              service,
              presence: "known",
            },
          ],
        },
      },
      account: {
        orgId,
        commits: [
          baseline(`zerops:${orgId}:projects`, [
            { family: "project", id: projectId, value: project, revision: zeropsRevision },
          ]),
          baseline(`hq:${orgId}:hq-apps`, []),
          baseline(`hq:${orgId}:hq-structures`, []),
          baseline(`hq:${orgId}:hq-app-changes`, []),
          baseline(`hq:${orgId}:hq-app-releases`, []),
          baseline(`hq:${orgId}:hq-app-deploys`, []),
          baseline(`hq:${orgId}:hq-app-board`, []),
          baseline(`hq:${orgId}:hq-births`, []),
          baseline(`hq:${orgId}:hq-placements`, [
            {
              family: "placement",
              id: projectId,
              revision: hqRevision,
              value: {
                projectId,
                appId: null,
                name: "Wren",
                kind: "mate",
                mate: { face: "sky:pick", madeBy: person, standupRequestedBy: null },
                person: {
                  mine: !options.watcher,
                  ownerUserId: person,
                  waitsOnViewer: false,
                  unseen: null,
                  entry: options.watcher ? "watches" : "operates",
                },
              },
            },
          ]),
          baseline(`hq:${orgId}:hq-mate-parts`, [
            {
              family: "mateParts",
              id: projectId,
              revision: hqRevision,
              value: { everSignedIn: signers },
            },
          ]),
          baseline(`hq:${orgId}:hq-mates`, [
            {
              family: "hqMate",
              id: projectId,
              revision: hqRevision,
              value: {
                presence: { online: true, since: "2026-11-29T09:00:00Z", overview: "live" },
                overview: {
                  identity: {
                    environmentId,
                    serverVersion: "0.16.400",
                    ...(state === undefined
                      ? {}
                      : {
                          signIn:
                            options.signer && state === "authorized" ? "not-needed" : "needed",
                          runsWithoutSignIn: false,
                        }),
                  },
                  main: null,
                  threads: { list: [], omitted: 0 },
                  crew: { status: "off" },
                  logins:
                    state === undefined
                      ? {}
                      : {
                          "claude-code": {
                            signedInBy,
                            present: state !== "not-authorized",
                            state,
                            token: false,
                          },
                        },
                },
                attention: null,
                attentionState: "none",
                unread: [],
              },
            },
          ]),
        ],
      },
    },
  };
}

export const mateSignInFixtures = {
  "first-sign-in": fixture("authorized"),
  watcher: fixture("not-authorized", { watcher: true }),
  "signed-in": fixture("authorized", { signer: true }),
  expired: fixture("needs-reauth", { signer: true }),
  unknown: fixture(undefined),
};
