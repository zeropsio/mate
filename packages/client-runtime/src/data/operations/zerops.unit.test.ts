import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Result from "effect/Result";
import { AtomRegistry } from "effect/reactivity";
import { ZeropsApiClient } from "../../zerops/api.ts";
import { makeHqApi } from "../../zerops/hq/client.ts";
import { liveProjects, liveZerops, ORG, zeropsVersion } from "../__fixtures__/account.ts";
import { accountOf } from "../__fixtures__/operations.ts";
import { seedHqNavigation } from "../__fixtures__/hqNavigation.ts";
import { projectServicesScope } from "../families/service.ts";
import { makeAccountStore, type AccountStore } from "../store.ts";
import { DELETION_NOT_STOPPED, DELETION_UNCHECKED } from "./executors/serviceWrites.ts";
import { makeZeropsExecutor } from "./executors/zerops.ts";

function executorFor(
  client: ZeropsApiClient,
  store: AccountStore,
  active: () => boolean,
  serviceDeletion: Parameters<typeof makeZeropsExecutor>[0]["serviceDeletion"] = () =>
    Promise.reject(new Error("not asked here")),
  readDetail: () => Promise<boolean> = async () => false,
) {
  return makeZeropsExecutor({
    client,
    store,
    active,
    viewerOf: () => ({ id: "org", name: "Org", membershipId: "member", roleCode: "ADMIN" }),
    readDetail,
    demandDetail: () => () => undefined,
    revalidate: () => undefined,
    vaultReceipt: async () => undefined,
    serviceDeletion,
  });
}

// witness: packages/client-runtime/src/data/operations/executors/zerops.ts | startProject(source.door, id, check) → startProject(source.door, id)
it.effect(
  "OP22: A queued Zerops Start checks access and ownership after token renewal and cannot start a project newly held by HQ",
  () =>
    Effect.gen(function* () {
      const startAfter = (change: "closed" | "denied" | "placed" | "allowed") =>
        Effect.gen(function* () {
          const registry = AtomRegistry.make();
          const store = makeAccountStore(registry);
          for (const input of liveProjects("org", [{ id: "p", name: "Before" }]))
            store.dispatch(input);
          let active = true;
          const requests: string[] = [];
          const session = {
            accessToken: "access-before",
            refreshToken: "refresh",
            expiresAt: "2099-01-01T00:00:00Z",
            expiresIn: 3600,
            userId: "user",
          };
          const client = new ZeropsApiClient({
            baseUrl: "https://api.example.test",
            fetch: async (url, init) => {
              const path = new URL(url).pathname;
              if (path.endsWith("/auth/refresh") && init?.method === "POST") {
                requests.push("refresh");
                if (change === "closed") active = false;
                if (change === "denied")
                  store.dispatch({ kind: "access", family: "project", id: "p", access: "denied" });
                if (change === "placed")
                  seedHqNavigation(store, "org", {
                    structure: {
                      apps: [],
                      ungrouped: [{ projectId: "p", name: "Project", mate: { face: "" } }],
                    },
                  });
                return Response.json({ ...session, accessToken: "access-after" });
              }
              expect(path).toMatch(/\/project\/p\/start$/u);
              expect(init?.method).toBe("PUT");
              const bearer = new Headers(init?.headers).get("Authorization");
              requests.push(`start with ${bearer}`);
              return bearer === "Bearer access-before"
                ? Response.json({ error: { code: "notAuthorized" } }, { status: 401 })
                : Response.json({});
            },
          });
          client.restoreSession(session);
          const executor = executorFor(client, store, () => active);
          const result = yield* Effect.result(
            executor.submit("start", {
              kind: "start-project",
              orgId: "org",
              projectId: "p",
            }),
          );
          if (Result.isFailure(result)) expect(result.failure.outcome).toBe("definitive-refusal");
          registry.dispose();
          return { accepted: Result.isSuccess(result), requests };
        });
      const refused = ["start with Bearer access-before", "refresh"];
      expect(yield* startAfter("closed")).toEqual({ accepted: false, requests: refused });
      expect(yield* startAfter("denied")).toEqual({ accepted: false, requests: refused });
      expect(yield* startAfter("placed")).toEqual({ accepted: false, requests: refused });
      expect(yield* startAfter("allowed")).toEqual({
        accepted: true,
        requests: [...refused, "start with Bearer access-after"],
      });
    }),
);

// witness: packages/client-runtime/src/data/operations/executors/serviceWrites.ts | if (!answer.deletable) throw → if (false) throw
it.effect(
  "OP-DELETE-ASKS: A service's deletion is sent only after HQ says yes for that very service and while Zerops says it is stopped, asked again before a resend; breaks: a page left open deletes a service, with its data, that the setup has again or a person started again",
  () =>
    Effect.gen(function* () {
      const REASON = "The setup may still use worker, so it stays.";
      const yes = () => Response.json({ deletable: true, reason: null });
      const no = () => Response.json({ deletable: false, reason: REASON });
      const deletion = (
        answers: ReadonlyArray<() => Response>,
        status: "STOPPED" | "ACTIVE" = "STOPPED",
        renewed = false,
        /** What Zerops answers when asked again; none where it does not. */
        now: "STOPPED" | "ACTIVE" | "no answer" = status,
      ) =>
        Effect.gen(function* () {
          const service = { id: "s1", projectId: "p1", status };
          const store = accountOf(
            liveZerops({ running: [], projects: [{ id: "p1" }], services: [service] }),
          );
          const sent: string[] = [];
          const asked: string[] = [];
          const session = {
            accessToken: "before",
            refreshToken: "refresh",
            expiresAt: "2099-01-01T00:00:00Z",
            expiresIn: 3600,
            userId: "user",
          };
          const client = new ZeropsApiClient({
            baseUrl: "https://api.example.test",
            fetch: async (url, init) => {
              const path = new URL(url).pathname;
              if (path.endsWith("/auth/refresh"))
                return Response.json({ ...session, accessToken: "after" });
              const bearer = new Headers(init?.headers).get("Authorization");
              sent.push(`${init?.method} ${path.slice(path.indexOf("/service-stack"))}`);
              return renewed && bearer === "Bearer before"
                ? Response.json({ error: { code: "notAuthorized" } }, { status: 401 })
                : Response.json({ id: "proc" });
            },
          });
          client.restoreSession(session);
          const hq = makeHqApi({
            reloadRequired: () => {},
            address: "https://hq.invalid",
            orgId: "org",
            fetch: async (url) => {
              asked.push(new URL(String(url)).pathname);
              return (answers[asked.length - 1] ?? no)();
            },
            accessToken: () => Promise.resolve({ token: "access", expiresAt: session.expiresAt }),
            openSocket: () => {
              throw new Error("no socket");
            },
            now: () => 0,
            kept: {
              read: () => ({ token: "session", expiresAtMs: Number.MAX_SAFE_INTEGER }),
              keep: () => {},
              forget: () => {},
            },
          });
          const executor = executorFor(
            client,
            store,
            () => true,
            (_, projectId, serviceId) => hq.serviceDeletion(projectId, serviceId),
            async () => {
              if (now === "no answer") return false;
              store.dispatch({
                kind: "rows",
                scope: projectServicesScope(ORG, "p1"),
                generation: 1,
                method: "push",
                via: "zerops-realtime",
                rows: [
                  {
                    family: "service",
                    id: "s1",
                    value: { name: "s1", ...service, status: now },
                    revision: zeropsVersion(2),
                  },
                ],
              });
              return true;
            },
          );
          const result = yield* Effect.result(
            executor.submit("r1", {
              kind: "delete-service",
              orgId: "org",
              projectId: "p1",
              serviceId: "s1",
            }),
          );
          return {
            said: Result.isFailure(result) ? result.failure.message : "sent",
            sent: sent.length,
            asked,
          };
        });
      const path = "/api/projects/p1/services/s1/deletion";
      expect(yield* deletion([yes])).toEqual({ said: "sent", sent: 1, asked: [path] });
      expect(yield* deletion([no])).toEqual({ said: REASON, sent: 0, asked: [path] });
      const silent: Record<string, () => Response> = {
        unreachable: () => {
          throw new TypeError("Failed to fetch");
        },
        broken: () => new Response("Bad gateway", { status: 502 }),
        unknown: () => Response.json({ error: "environment_not_found" }, { status: 404 }),
        unreadable: () => Response.json({ deletable: "yes" }),
      };
      for (const [how, answer] of Object.entries(silent))
        expect(yield* deletion([answer, answer, answer]), how).toMatchObject({
          said: DELETION_UNCHECKED,
          sent: 0,
        });
      expect(yield* deletion([yes], "ACTIVE")).toMatchObject({
        said: DELETION_NOT_STOPPED,
        sent: 0,
      });
      // The page still held it as stopped, its stream down, while a person started it in Zerops.
      for (const now of ["ACTIVE", "no answer"] as const)
        expect(yield* deletion([yes], "STOPPED", false, now)).toMatchObject({
          said: DELETION_NOT_STOPPED,
          sent: 0,
        });
      // Zerops refused the first send for its token; the setup took the service back meanwhile.
      expect(yield* deletion([yes, no], "STOPPED", true)).toEqual({
        said: REASON,
        sent: 1,
        asked: [path, path],
      });
    }),
);
