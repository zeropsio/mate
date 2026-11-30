import { expect, it } from "vite-plus/test";
import { birthRefusalWords, hqRefusalWords } from "@t3tools/client-runtime/zerops/hq";

import { createRefusalWay, newProjectComing } from "../../zerops/newProjectBirth.ts";

/** Every refusal of `POST /api/births`, as the spec's row S13a lists them. */
const S13A = [
  ["invalid", undefined, "none"],
  ["invalid", "client_outdated", "none"],
  ["invalid", "intent_length", "edit"],
  ["invalid", "face_length", "edit"],
  ["invalid", "name_length", "edit"],
  ["invalid", "persona", "edit"],
  ["token_required", undefined, "none"],
  ["zerops_person_required", undefined, "none"],
  ["forbidden", "cannot_create_projects", "none"],
  ["forbidden", "not_birth_maker", "none"],
  ["app_not_found", "app_not_found", "none"],
  ["project_not_found", "project_gone", "none"],
  ["conflict", "birth_ended", "none"],
  ["conflict", "birth_id_taken", "none"],
  ["conflict", "app_name_taken", "edit"],
  ["conflict", "birth_exists", "none"],
  ["conflict", "chief_already_registered", "none"],
  ["conflict", "recipe_declares_zcp", "none"],
  ["conflict", "recipe_tier_absent", "none"],
  ["conflict", "service_not_buildable", "none"],
  ["conflict", "operation_in_flight", "try-again"],
  ["conflict", "operation_running", "try-again"],
  ["zerops_refused", "forbidden", "none"],
  ["repo_unavailable", undefined, "try-again"],
  ["unavailable", undefined, "try-again"],
] as const;

/** The two HQ answers with 503: nothing was refused, so no code is kept of them. */
const UNANSWERED = new Set(["repo_unavailable", "unavailable"]);

// witness: apps/web/src/zerops/newProjectBirth.ts | (CREATE_WAYS.get(failed.code) ?? "none") → (CREATE_WAYS.get(failed.code) ?? "try-again")
it("MN257: Every refusal of a Create HQ's spec lists is said in words and has one way on: what was asked is edited, only an unanswered or a busy one is sent again, and any other, one this build does not know included, offers no press; breaks: Try again resends a Create HQ refused for certain, or a person reads a bare code", () => {
  const words = S13A.map(
    ([code, reason]) => birthRefusalWords({ code, reason }) ?? hqRefusalWords({ code, reason }),
  );
  expect(words.filter((said) => said.includes("HQ refused this ("))).toEqual([]);
  const ways = S13A.map(([code, reason], index) =>
    createRefusalWay({
      reason: words[index] ?? "",
      uncertain: false,
      code: UNANSWERED.has(code) ? undefined : (reason ?? code),
    }),
  );
  expect(S13A.map(([code, reason], index) => [code, reason, ways[index]])).toEqual(S13A);
  const refused = (code: string) => ({ reason: "No.", uncertain: false, code });
  expect(createRefusalWay(refused("a_code_this_build_does_not_know"))).toBe("none");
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
