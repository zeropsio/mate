import { expect, it } from "vite-plus/test";
import { birthRefusalWords, hqRefusalWords } from "@t3tools/client-runtime/zerops/hq";

import { createRefusalWay, newProjectComing } from "../../zerops/newProjectBirth.ts";

/** Every refusal of `POST /api/births`, as the spec's row S13a lists them. */
const S13A = [
  ["invalid", undefined, "start-again"],
  ["invalid", "client_outdated", "start-again"],
  ["invalid", "intent_length", "edit"],
  ["invalid", "face_length", "edit"],
  ["invalid", "name_length", "edit"],
  ["invalid", "persona", "edit"],
  ["token_required", undefined, "start-again"],
  ["zerops_person_required", undefined, "start-again"],
  ["forbidden", "cannot_create_projects", "start-again"],
  ["forbidden", "not_birth_maker", "start-again"],
  ["app_not_found", "app_not_found", "start-again"],
  ["project_not_found", "project_gone", "start-again"],
  ["conflict", "birth_ended", "start-again"],
  ["conflict", "birth_id_taken", "start-again"],
  ["conflict", "app_name_taken", "edit"],
  ["conflict", "birth_exists", "start-again"],
  ["conflict", "chief_already_registered", "start-again"],
  ["conflict", "recipe_declares_zcp", "start-again"],
  ["conflict", "recipe_tier_absent", "start-again"],
  ["conflict", "service_not_buildable", "start-again"],
  ["conflict", "operation_in_flight", "try-again"],
  ["conflict", "operation_running", "try-again"],
  ["zerops_refused", "forbidden", "start-again"],
  ["repo_unavailable", undefined, "try-again"],
  ["unavailable", undefined, "try-again"],
] as const;

/** The two HQ answers with 503: nothing was refused, so no code is kept of them. */
const UNANSWERED = new Set(["repo_unavailable", "unavailable"]);

// witness: apps/web/src/zerops/newProjectBirth.ts | (CREATE_WAYS.get(failed.code) ?? "start-again") → (CREATE_WAYS.get(failed.code) ?? "try-again")
it("MN257: HQ's Create refusals have plain words and distinguish an edit, a retry, and returning to an idle form", () => {
  const words = S13A.map(
    ([code, reason]) => birthRefusalWords({ code, reason }) ?? hqRefusalWords({ code, reason }),
  );
  expect(words.filter((said) => said.startsWith("This was refused for a reason"))).toEqual([]);
  const ways = S13A.map(([code, reason], index) =>
    createRefusalWay({
      reason: words[index] ?? "",
      uncertain: false,
      code: UNANSWERED.has(code) ? undefined : (reason ?? code),
    }),
  );
  expect(S13A.map(([code, reason], index) => [code, reason, ways[index]])).toEqual(S13A);
  const refused = (code: string) => ({ reason: "No.", uncertain: false, code });
  expect(createRefusalWay(refused("a_code_this_build_does_not_know"))).toBe("start-again");
  expect(createRefusalWay({ reason: "No answer came.", uncertain: true })).toBe("go-to-projects");
  expect(
    createRefusalWay({
      reason: "Zerops refused: Verify your account by topping up credit.",
      uncertain: false,
      code: "zerops_refused",
    }),
  ).toBe("add-credit");
  const verb = (code: string) => {
    const coming = newProjectComing({
      organizationId: "org-1",
      creator: "user-1",
      birthId: "birth-1",
      name: "shop",
      botName: "Ada",
      face: { tint: "slate", shape: "squircle" },
      locationId: null,
      agents: [],
      startedAt: 0,
      hq: { projectId: "hq-1", address: "https://hq.example" },
      appId: null,
      intent: null,
      step: "registry",
      failed: refused(code),
      projectId: null,
    });
    return coming.kind === "failed" ? coming.verb : undefined;
  };
  expect([verb("app_name_taken"), verb("birth_ended"), verb("operation_running")]).toEqual([
    null,
    null,
    "try-again",
  ]);
});
