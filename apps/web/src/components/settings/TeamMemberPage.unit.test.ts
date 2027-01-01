import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterContextProvider,
} from "@tanstack/react-router";
import type { ProjectGrantsRead } from "@t3tools/client-runtime/data";
import { act, createElement, type ComponentProps } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { expect, it } from "vite-plus/test";

import { teamMemberFixtures } from "../../design/team-member.fixtures";
import { adminMembership, pavel } from "../../design/team.fixtures";
import { ConfirmDialog } from "../ConfirmDialog";
import { AccessOperationRow } from "./AccessOperationRow";
import { TeamRoleEditor } from "./TeamRoleEditor";
import { Button } from "../ui/button";
import { Select, SelectPopup } from "../ui/select";
import { MemberProjectAccess } from "./MemberProjectAccess";
import { MemberTakeOverView } from "./MemberTakeOver";
import { accessProjects, editedAccess, NO_EDITS, withChoice } from "./teamMember.logic";
import { teamPeople, type TeamRemoval } from "./teamSettings.logic";
import { TeamMemberPageView } from "./TeamMemberPage";

const { detail } = teamMemberFixtures.member.state;
type Detail = Extract<
  ComponentProps<typeof TeamMemberPageView>["state"],
  { kind: "member" }
>["detail"];
type Save = NonNullable<Detail["actions"]>["saveAccess"];

function openMember() {
  const router = createRouter({ routeTree: createRootRoute(), history: createMemoryHistory() });
  const answer = Promise.withResolvers<void>();
  const writes: Parameters<Save>[0][] = [];
  const removals: TeamRemoval[] = [];
  const remove: NonNullable<Detail["actions"]>["remove"] = async (change) => {
    removals.push(change);
  };
  const cancelled: string[] = [];
  const deleteChange = async (id: string) => {
    cancelled.push(id);
  };
  const saveAccess: Save = (changes) => {
    writes.push(changes);
    return answer.promise;
  };
  let view!: ReactTestRenderer;
  const page = (more: Partial<Detail> = {}) =>
    createElement(RouterContextProvider, {
      router,
      children: createElement(TeamMemberPageView, {
        embedded: true,
        state: {
          kind: "member",
          detail: {
            ...detail,
            ...more,
            actions: { ...detail.actions, saveAccess, deleteChange, remove },
          },
        },
      }),
    });
  act(() => {
    view = create(page());
  });
  const editor = () =>
    view.root.findByType(MemberProjectAccess).props as ComponentProps<typeof MemberProjectAccess>;
  const button = (label: string) =>
    view.root.find((node) => node.type === Button && node.props.children === label).props;
  const save = () => button("Save project access");
  return {
    answer,
    writes,
    removals,
    danger: () =>
      view.root.find((node) => node.type === Button && node.props.variant === "destructive").props,
    dialog: () => view.root.findAllByType(ConfirmDialog).find((node) => node.props.open)?.props,
    cancelled,
    editor,
    save,
    view: () => view.root,
    button,
    read: (more: Partial<Detail>) => act(() => view.update(page(more))),
    close: () => act(() => view.unmount()),
  };
}

// witness: apps/web/src/components/settings/TeamMemberPage.tsx | await actions?.saveAccess(changes); → await actions?.saveAccess(changes); setEdits(NO_EDITS);
it("TI-ACCESS-SAVE: If I edit a second project while saving the first, the next save sends only the second.", async () => {
  for (const editFirst of [true, false]) {
    const { answer, writes, editor, save, close } = openMember();
    try {
      act(() => editor().onChoose("brook-prod", "full"));
      act(() => save().onClick());
      if (!editFirst) {
        await act(async () => answer.resolve());
        expect(save().disabled).toBe(true);
      }
      act(() => editor().onAdd({ "shop-prod": "read" }));
      if (editFirst) await act(async () => answer.resolve());
      expect(save().disabled).toBe(false);
      await act(async () => save().onClick());
      expect(writes[1]).toEqual([
        { projectId: "shop-prod", roleCode: "READ_ONLY", from: { roleCode: null } },
      ]);
    } finally {
      close();
    }
  }
});

// witness: apps/web/src/components/settings/TeamMemberPage.tsx | setEdits(NO_EDITS); → setEdits(edits);
it("TI-ACCESS-UNDO: Reversing a grant during a save changes it back from the submitted level.", async () => {
  const { answer, writes, editor, save, read, close } = openMember();
  try {
    act(() => editor().onChoose("brook-prod", "full"));
    act(() => save().onClick());
    act(() => editor().onChoose("brook-prod", "read"));
    read({ grants: { ...detail.grants, "brook-prod": "ADMIN" } });
    await act(async () => answer.resolve());
    expect(save().disabled).toBe(false);
    await act(async () => save().onClick());
    expect(writes[1]).toEqual([
      { projectId: "brook-prod", roleCode: "READ_ONLY", from: { roleCode: "ADMIN" } },
    ]);
  } finally {
    close();
  }
});

// witness: apps/web/src/components/settings/TeamMemberPage.tsx | setEdits((later) => restoreAccessEdits(edits, later)); → setEdits(edits);
it("TI-ACCESS-REFUSED: If HQ refuses a save, retry sends the latest choices against the grants I first saw.", async () => {
  const { answer, writes, editor, save, close } = openMember();
  try {
    act(() => editor().onChoose("brook-prod", "full"));
    act(() => editor().onChoose("snap-prod", "read"));
    act(() => editor().onAdd({ "brook-stage": "read" }));
    act(() => save().onClick());
    act(() => editor().onChoose("brook-stage", "remove"));
    act(() => editor().onChoose("brook-prod", "remove"));
    act(() => editor().onAdd({ "shop-prod": "read" }));
    await act(async () => answer.reject(new Error("Refused")));
    await act(async () => save().onClick());
    expect(writes[1]?.toSorted((a, b) => a.projectId.localeCompare(b.projectId))).toEqual([
      { projectId: "brook-prod", roleCode: null, from: { roleCode: "READ_ONLY" } },
      { projectId: "shop-prod", roleCode: "READ_ONLY", from: { roleCode: null } },
      { projectId: "snap-prod", roleCode: "READ_ONLY", from: { roleCode: "ADMIN" } },
    ]);
  } finally {
    close();
  }
});

// witness: apps/web/src/components/settings/TeamMemberPage.tsx | const saveDisabled = busy || changes.length === 0; → const saveDisabled = access.pending || changes.length === 0;
it("TI-ACCESS-WAIT: While a change runs or waits for sign-in, Team holds the person's next save.", () => {
  const { editor, read, save, close } = openMember();
  try {
    act(() => editor().onChoose("brook-prod", "full"));
    for (const state of [
      "member-op-running",
      "member-op-waiting",
      "member-op-other",
      "member-op-failed",
    ] as const) {
      read({ operations: teamMemberFixtures[state].state.detail.operations });
      expect(save().disabled).toBe(state !== "member-op-failed");
    }
    read({ operations: [] });
    expect(save().disabled).toBe(false);
  } finally {
    close();
  }
});

// witness: apps/web/src/components/settings/TeamMemberPage.tsx | const sending = role.pending || access.pending || removal.pending; → const sending = role.pending || removal.pending;
it("TI-ACCESS-MEMBER: Updating or removing a member waits for their grant save and any change HQ still holds.", async () => {
  const { answer, editor, save, button, read, view, close } = openMember();
  try {
    act(() => view().findByType(TeamRoleEditor).props.onChange(adminMembership));
    act(() => editor().onChoose("brook-prod", "full"));
    const controls = () => [
      button("Update user").disabled,
      view()
        .findAllByType(ConfirmDialog)
        .find((node) => node.props.confirm === "Remove")?.props.disabled,
    ];
    expect(controls()).toEqual([false, false]);
    act(() => save().onClick());
    expect(controls()).toEqual([true, true]);
    read({ operations: teamMemberFixtures["member-op-waiting"].state.detail.operations });
    await act(async () => answer.resolve());
    expect(controls()).toEqual([true, true]);
    read({ operations: [] });
    expect(controls()).toEqual([false, false]);
  } finally {
    close();
  }
});

// witness: apps/web/src/components/settings/TeamMemberPage.tsx | if (sentAccess !== null && held === null) { → if (sentAccess !== null && held === null && grants !== sentAccess.before) {
it("TI-ACCESS-DISMISS: Dismissing a failed change keeps the original grant and leaves my next edit ready.", async () => {
  const { answer, editor, save, read, close } = openMember();
  try {
    act(() => editor().onChoose("brook-prod", "full"));
    act(() => save().onClick());
    await act(async () => answer.resolve());
    act(() => editor().onAdd({ "shop-prod": "read" }));
    const failed = teamMemberFixtures["member-op-failed"].state.detail.operations;
    read({ operations: failed.map((row) => ({ ...row, kind: "projects" })) });
    const brook = () => editor().chips.find((chip) => chip.projectId === "brook-prod");
    expect(brook()?.level).toBe("read");
    read({ operations: [] });
    expect(brook()?.level).toBe("read");
    expect(save().disabled).toBe(false);
  } finally {
    close();
  }
});

// witness: apps/web/src/components/settings/TeamMemberPage.tsx | const was = from === (draft[id] ?? null) ? (before[id] ?? null) : from; → const was = from;
it("TI-ACCESS-STOPPED: A choice made during a save that HQ then stops goes out against the grant the person still has.", async () => {
  const { answer, writes, editor, save, read, close } = openMember();
  try {
    act(() => editor().onChoose("brook-prod", "full"));
    act(() => save().onClick());
    act(() => editor().onChoose("brook-prod", "remove"));
    await act(async () => answer.resolve());
    const failed = teamMemberFixtures["member-op-failed"].state.detail.operations;
    read({ operations: failed.map((row) => ({ ...row, kind: "projects" })) });
    await act(async () => save().onClick());
    expect(writes[1]).toEqual([
      { projectId: "brook-prod", roleCode: null, from: { roleCode: "READ_ONLY" } },
    ]);
  } finally {
    close();
  }
});

// witness: apps/web/src/components/settings/TeamMemberPage.tsx | onDelete: deleteChange })} → onDelete: actions.deleteChange })}
it("TI-ACCESS-CANCEL: Cancelling a change that waits for sign-in shows the grant the person still has.", async () => {
  const { answer, cancelled, editor, save, read, view, close } = openMember();
  try {
    act(() => editor().onChoose("brook-prod", "full"));
    act(() => save().onClick());
    await act(async () => answer.resolve());
    const waiting = teamMemberFixtures["member-op-waiting"].state.detail.operations.map((row) => ({
      ...row,
      kind: "projects" as const,
    }));
    read({ operations: waiting });
    const brook = () => editor().chips.find((chip) => chip.projectId === "brook-prod");
    expect(brook()?.level).toBe("full");
    await act(async () => view().findByType(AccessOperationRow).props.onDelete(waiting[0]?.id));
    read({ operations: [] });
    expect(cancelled).toEqual([waiting[0]?.id]);
    expect(brook()?.level).toBe("read");
  } finally {
    close();
  }
});

// witness: apps/web/src/components/settings/MemberTakeOver.tsx | const picks = item.kind === "mate-key" && item.inUse; → const picks = item.kind === "mate-key" && item.inUse && owner === null;
it("TI-TAKEOVER-PICK: A leaver's key on another person's Mate stays with them, or goes to whom I pick.", () => {
  const { takeOver } = teamMemberFixtures["member-take-over"].state.detail;
  const sent: unknown[][] = [];
  let view!: ReactTestRenderer;
  act(() => {
    view = create(
      createElement(MemberTakeOverView, { ...takeOver, onReplace: (...press) => sent.push(press) }),
    );
  });
  try {
    const row = () => view.root.find((node) => node.props.item?.tokenId === "key-brook");
    const replace = () => act(() => row().findByType(Button).props.onClick());
    replace();
    expect(row().findAllByType(Select)).toHaveLength(1);
    act(() => row().findByType(Select).props.onValueChange(pavel.userId));
    replace();
    expect(sent).toEqual([
      ["key-brook", undefined],
      ["key-brook", pavel.userId],
    ]);
  } finally {
    act(() => view.unmount());
  }
});

function takeOverWithGrants() {
  const { takeOver } = teamMemberFixtures["member-take-over"].state.detail;
  const item = takeOver.read.list.list.items.find(
    (key) => key.kind === "mate-key" && key.ownerUserId !== takeOver.member,
  )!;
  const people = takeOver.people.map((person, index) => ({
    ...person,
    membership: { id: String(index), roleCode: "BASIC_USER" },
  }));
  const owner = people.find((person) => person.userId === item.ownerUserId)!;
  const next = people.find((person) => person !== owner && person.userId !== takeOver.member)!;
  const page = (roleCode: string, status: ProjectGrantsRead["status"] = "ready") => {
    const props = {
      ...takeOver,
      people,
      grants: {
        [item.projectId]: {
          status,
          grants: [
            { clientUserId: owner.membership.id, roleCode: "READ_ONLY" },
            { clientUserId: next.membership.id, roleCode },
          ],
        },
      },
    };
    return createElement(MemberTakeOverView, props);
  };
  return { item, next, page };
}

// witness: apps/web/src/components/settings/MemberTakeOver.tsx | grantRead?.status === "ready" ? grantRead.grants : undefined → grantRead?.grants
it("TI-TAKEOVER-REFRESH: A retained read-only grant cannot block Replace while the refresh is pending or has failed.", () => {
  const { item, page } = takeOverWithGrants();
  let view!: ReactTestRenderer;
  act(() => {
    view = create(page("ADMIN"));
  });
  try {
    for (const [status, disabled] of [
      ["failed", false],
      ["loading", false],
      ["ready", true],
    ] as const) {
      act(() => view.update(page("ADMIN", status)));
      const row = view.root.find((node) => node.props.item === item);
      expect(row.findByType(Button).props.disabled).toBe(disabled);
    }
  } finally {
    act(() => view.unmount());
  }
});

// witness: apps/web/src/components/settings/MemberTakeOver.tsx | cannotOpen(person.membership, byMember) → cannotOpen(person.membership, undefined)
it("TI-TAKEOVER-ACCESS: A key cannot stay with or go to someone who can only read its project or has no access.", () => {
  const { item, next, page } = takeOverWithGrants();
  let view!: ReactTestRenderer;
  act(() => {
    view = create(page("ADMIN"));
  });
  try {
    const row = () => view.root.find((node) => node.props.item === item);
    const replace = () => row().findByType(Button).props.disabled;
    expect(replace()).toBe(true);
    act(() => row().findByType(Select).props.onValueChange(next.userId));
    for (const [role, disabled] of [
      ["ADMIN", false],
      ["NO_ACCESS", true],
      ["READ_ONLY", true],
    ] as const) {
      act(() => view.update(page(role)));
      const choices = row().findByType(SelectPopup).props.children;
      expect(choices).toContainEqual(
        expect.objectContaining({
          props: expect.objectContaining({ value: next.userId, disabled }),
        }),
      );
      expect(replace()).toBe(disabled);
    }
  } finally {
    act(() => view.unmount());
  }
});

// witness: apps/web/src/components/settings/teamMember.logic.ts | owned.has(projectId) || sameGrant(now, to) → sameGrant(now, to)
it("TI-OWNERGRANT: Team protects a person’s own Mates in the menu, picker and save while a former owner can lose full access; breaks: a handover leaves the old owner in control", async () => {
  const { read, editor, save, writes, close } = openMember();
  try {
    const userId = detail.person.userId!;
    const grants = {
      former: "OWNER",
      outside: "OWNER",
      own: "OWNER",
      admin: "ADMIN",
      waiting: "OWNER",
    };
    const show = (owner: string, placementsComplete = true) => {
      const owners = {
        former: "other",
        own: userId,
        admin: owner,
        waiting: undefined,
        missing: userId,
      };
      const mates = Object.keys(owners);
      read({
        grants,
        projects: accessProjects({
          groups: [],
          roster: [...mates, "outside", "available"].map((id) => ({ id, name: id })),
          chiefs: new Set(),
          mates: Object.fromEntries(mates.map((name) => [name, { mate: true, name }])),
          owners: placementsComplete ? { ...owners, outside: null, available: null } : owners,
        }),
      });
    };
    show("other", false);
    expect(editor().chips.find((chip) => chip.projectId === "outside")?.actions).toEqual([]);
    show("other");
    act(() => editor().onChoose("admin", "remove"));
    show(userId);
    const menu = [
      { choice: "read", label: "Make read only" },
      { choice: "remove", label: "Remove" },
    ];
    expect(editor().chips).toMatchObject([
      { projectId: "admin", level: "owner", actions: [] },
      { projectId: "former", level: "full", actions: menu },
      { projectId: "outside", level: "full", actions: menu },
      { projectId: "own", level: "owner", actions: [] },
      { projectId: "waiting", level: "owner", actions: [] },
    ]);
    expect(editor().candidates.map((p) => p.projectId)).toEqual(["available", "missing"]);
    act(() => editor().onChoose("former", "read"));
    act(() => editor().onChoose("outside", "remove"));
    await act(async () => save().onClick());
    expect(writes[0]).toEqual([
      { projectId: "former", roleCode: "READ_ONLY", from: { roleCode: "OWNER" } },
      { projectId: "outside", roleCode: null, from: { roleCode: "OWNER" } },
    ]);
  } finally {
    close();
  }
});

// witness: apps/web/src/components/settings/teamMember.logic.ts | sameGrant(from, to) → from === to
it("TI-KEEPFULL: Choosing Read and then Full keeps a former owner's grant. Saving also leaves a new OWNER grant alone.", () => {
  const saved = { mate: "OWNER" };
  const lower = withChoice(NO_EDITS, saved, "mate", "read");
  expect(withChoice(lower, saved, "mate", "full")).toEqual({});
  const raise = withChoice(NO_EDITS, { mate: "READ_ONLY" }, "mate", "full");
  expect(editedAccess(saved, raise, new Set())).toEqual([]);
});

// witness: apps/web/src/components/settings/teamMember.logic.ts | grants[projectId], memberRole → grants[projectId], "BASIC_USER"
it("TI-OWNERREAD: Team can give Full to a Mate owner who inherits Read, while an owner who can work stays protected.", async () => {
  const { read, editor, save, writes, close } = openMember();
  try {
    const { person } = detail;
    const projects = [{ projectId: "mate", label: "Mate", ownerUserId: person.userId }];
    const show = (roleCode: "READ_ONLY" | "BASIC_USER") =>
      read({
        projects,
        grants: {},
        person: { ...person, membership: { ...person.membership, roleCode } },
      });
    show("BASIC_USER");
    expect(editor().chips).toMatchObject([{ level: "owner", actions: [] }]);
    expect(editor().candidates).toEqual([]);
    show("READ_ONLY");
    expect(editor().chips).toMatchObject([{ level: "read", changed: false }]);
    expect(editor().chips[0]?.actions.map((a) => a.choice)).toContain("full");
    expect(editor().candidates).toEqual(projects);
    expect(editor().levels).toContain("full");
    act(() => editor().onAdd({ mate: "full" }));
    await act(async () => save().onClick());
    expect(writes[0]).toEqual([{ projectId: "mate", roleCode: "ADMIN", from: { roleCode: null } }]);
  } finally {
    close();
  }
});

const rights = {
  roleCode: "READ_ONLY",
  canCreateProjects: false,
  canViewFinances: true,
  canEditFinances: false,
};
const member = { id: "m1", userId: "u1", status: "ACTIVE", ...rights };
const direct = [
  { projectId: "p1", roleCode: "NO_ACCESS" },
  { projectId: "p2", roleCode: "OWNER" },
];
function personRead(
  row: Pick<typeof member, "id"> & Partial<typeof member> = member,
  value: typeof direct | null = direct,
  status: "ready" | "loading" | "failed" = "ready",
) {
  const view = teamPeople({
    members: { known: true, refused: false, status: "ready", list: [row] },
    grants: { m1: { status, value: value ?? undefined } },
    viewer: { membershipId: "m2", roleCode: "OWNER" },
    viewerUserId: "u2",
    pictures: {},
    places: {},
  });
  if (view.kind !== "people") throw new Error("Missing team");
  return view.people[0]!;
}

// witness: apps/web/src/components/settings/teamSettings.logic.ts | membership: member.id, → membership: userId,
it("TI-SEEN: Removal sends the displayed membership and every direct grant even after I edit the draft.", async () => {
  const { read, editor, danger, dialog, removals, close } = openMember();
  try {
    read({
      person: personRead(),
      grants: { p1: "NO_ACCESS", p2: "OWNER" },
      projects: [{ projectId: "p1", label: "1", ownerUserId: null }],
    });
    act(() => editor().onChoose("p1", "full"));
    act(() => danger().onClick());
    await act(async () => dialog()!.onConfirm());
    expect(removals).toEqual([
      {
        kind: "remove",
        userId: "u1",
        membership: "m1",
        status: "ACTIVE",
        from: rights,
        seen: direct,
      },
    ]);
  } finally {
    close();
  }
});

// witness: apps/web/src/components/settings/TeamMemberPage.tsx | actions.remove(asking.change) → actions.remove(change ?? asking.change)
it("TI-CONFIRM: Accepting an invitation during confirmation leaves Withdraw bound to the invitation I saw.", async () => {
  const { read, danger, dialog, removals, close } = openMember();
  try {
    read({ person: personRead({ ...member, status: "WAITING_AUTHORIZATION" }) });
    act(() => danger().onClick());
    read({ person: personRead({ ...member, roleCode: "BASIC_USER" }, []) });
    expect(dialog()?.confirm).toBe("Withdraw");
    await act(async () => dialog()!.onConfirm());
    expect(removals).toMatchObject([
      { status: "WAITING_AUTHORIZATION", from: rights, seen: direct },
    ]);
  } finally {
    close();
  }
});

// witness: apps/web/src/components/settings/teamSettings.logic.ts | grants.status === "loading" → grants.status === "failed"
it("TI-SEEN-EMPTY: Removal waits for complete facts and sends an empty list only after reading one.", async () => {
  const { read, danger, dialog, removals, close } = openMember();
  try {
    for (const person of [
      personRead(member, null),
      personRead(member, [], "loading"),
      personRead(member, direct, "failed"),
      personRead({ id: "m1", userId: "u1", ...rights }),
      personRead({ id: "m1", userId: "u1", status: "ACTIVE", roleCode: "READ_ONLY" }),
      personRead({ ...member, id: "" }),
      personRead({ ...member, userId: "" }),
    ]) {
      read({ person });
      expect(danger().disabled).toBe(true);
    }
    read({ person: personRead(member, []), grants: {} });
    expect(danger().disabled).toBe(false);
    act(() => danger().onClick());
    await act(async () => dialog()!.onConfirm());
    expect(removals).toMatchObject([{ seen: [] }]);
  } finally {
    close();
  }
});

// witness: apps/web/src/components/settings/TeamMemberPage.tsx | state.detail.person.userId, → state.detail.person.key,
it("TI-RELOAD: A different account closes the question and a changed membership needs a new confirmation.", async () => {
  const { read, danger, dialog, removals, close } = openMember();
  try {
    read({ person: personRead() });
    act(() => danger().onClick());
    read({ person: personRead({ ...member, userId: "u3" }) });
    expect(dialog()).toBeUndefined();
    expect(removals).toEqual([]);
    read({ person: personRead() });
    act(() => danger().onClick());
    await act(async () => {
      const open = dialog()!;
      open.onConfirm();
      open.onOpenChange(false);
    });
    const failed = teamMemberFixtures["member-op-failed"].state.detail.operations;
    read({
      person: personRead({ ...member, canCreateProjects: true }, []),
      operations: failed.map((row) => ({ ...row, kind: "remove", userId: member.userId })),
    });
    expect(dialog()).toBeUndefined();
    expect(removals).toHaveLength(1);
    act(() => danger().onClick());
    await act(async () => dialog()!.onConfirm());
    expect(removals).toMatchObject([
      { from: rights, seen: direct },
      { from: { canCreateProjects: true }, seen: [] },
    ]);
  } finally {
    close();
  }
});
