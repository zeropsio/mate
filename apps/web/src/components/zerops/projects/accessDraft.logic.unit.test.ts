import { expect, it } from "vite-plus/test";

import { draftPeople, draftShown } from "./accessDraft.logic";

// witness: apps/web/src/components/zerops/projects/accessDraft.logic.ts | read?.status !== "ready" → read === undefined
it("ARR-DRAFT-MATES: An app that has only Mates starts a new project once each Mate's grants are read, and never from grants held while they are read again; breaks: production is set up without the people who reach the app, or with someone taken off it", () => {
  const read = (
    grants?: ReadonlyArray<{ clientUserId: string; roleCode: string }>,
    status: "loading" | "ready" | "failed" = grants === undefined ? "loading" : "ready",
  ) =>
    draftPeople({
      members: {
        known: true,
        status: "ready",
        refused: false,
        list: [{ id: "colleague", roleCode: "NO_ACCESS", status: "ACTIVE" }],
      } as never,
      kind: "production",
      app: {
        projects: [{ projectId: "m", kind: "mate", mate: true, name: "Rhea" }],
        grants: { m: { grants, status } },
        owners: {},
      },
      pictures: {},
      creator: { membershipId: "me", userId: "me" },
      list: [],
    });
  const roles = [{ clientUserId: "colleague", roleCode: "BASIC_USER" }];
  expect(read()).toEqual({ kind: "reading" });
  expect(read(roles)).toEqual({ kind: "ready", userRoles: roles });
  // Held from before a dropped connection: whoever was taken off since would be let in.
  expect(read(roles, "loading")).toEqual({ kind: "reading" });
  expect(read(roles, "failed")).toEqual({ kind: "failed" });
});

// witness: apps/web/src/components/zerops/projects/accessDraft.logic.ts | if (list !== null || view.kind !== "people") return view; → if (view.kind !== "people") return view;
it("ARR-DRAFT-SHOWN: A new project's people are drawn, and so changed, only from a list read now; breaks: changing one person's access while the app's people are read makes a project without the rest of them", () => {
  const input = {
    members: { known: true, status: "ready", refused: false, list: [] } as never,
    kind: "stage" as const,
    app: { projects: [], grants: {}, owners: {} },
    pictures: {},
    creator: { membershipId: "me", userId: "me" },
    list: [],
  };
  expect(draftShown(input, { kind: "reading" }, null).kind).toBe("reading");
  expect(draftShown(input, { kind: "failed" }, null).kind).toBe("unreadable");
  // Read again under a draft on screen: it stays drawn.
  expect(draftShown(input, { kind: "reading" }, []).kind).toBe("people");
});
