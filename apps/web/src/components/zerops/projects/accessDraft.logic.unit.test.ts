import { expect, it } from "vite-plus/test";

import { draftPeople, draftShown } from "./accessDraft.logic";

// witness: apps/web/src/components/zerops/projects/accessDraft.logic.ts | ({ clientUserId }) => clientUserId !== creator?.membershipId, → () => true,
it("ARR-DRAFT-MATES: A new project starts with exactly whom HQ says would reach it, its maker aside, and with nobody while HQ has not answered or could not; breaks: the dialog shows a guess of who opens the project, or its maker twice", () => {
  const members = {
    known: true,
    status: "ready",
    refused: false,
    list: [{ id: "colleague", roleCode: "NO_ACCESS", status: "ACTIVE" }],
  } as const;
  const creator = { membershipId: "me", userId: "me" };
  const started = (read: Parameters<typeof draftPeople>[1]) =>
    draftPeople({ members, creator }, read);
  const colleague = { clientUserId: "colleague", roleCode: "BASIC_USER" };
  expect(started({ kind: "reading" })).toEqual({ kind: "reading" });
  expect(started({ kind: "failed" })).toEqual({ kind: "failed" });
  expect(
    started({ kind: "ready", access: [{ clientUserId: "me", roleCode: "OWNER" }, colleague] }),
  ).toEqual({ kind: "ready", userRoles: [colleague] });
});

// witness: apps/web/src/components/zerops/projects/accessDraft.logic.ts | if (list !== null || view.kind !== "people") return view; → if (view.kind !== "people") return view;
it("ARR-DRAFT-SHOWN: A new project's people are drawn, and so changed, only from a list read now; breaks: changing one person's access while the app's people are read makes a project without the rest of them", () => {
  const input = {
    members: { known: true, status: "ready", refused: false, list: [] } as never,
    kind: "stage" as const,
    pictures: {},
    creator: { membershipId: "me", userId: "me" },
    list: [],
  };
  expect(draftShown(input, { kind: "reading" }, null).kind).toBe("reading");
  expect(draftShown(input, { kind: "failed" }, null).kind).toBe("unreadable");
  // Read again under a draft on screen: it stays drawn.
  expect(draftShown(input, { kind: "reading" }, []).kind).toBe("people");
});
