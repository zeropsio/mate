import type { AppAddress, VersionsFrom } from "@t3tools/client-runtime/zerops";
import {
  runVersionLiterals,
  sitesStandingLiterals,
} from "@t3tools/client-runtime/zerops/standingLiterals";
import { expect, it } from "vite-plus/test";

import { environmentIdFromPathname } from "../../../routes/-environmentRoute";
import { fullpageRunning } from "~/design/work/fullpage.states";
import { previewFrameNavigation } from "~/zerops/previewFrame";
import { previewAddressSearch, previewWindowLocation } from "~/zerops/previewWindowLocation";
import {
  previewWindowBackLabel,
  previewWindowView,
  previewWindowWork,
  workPreviewWindow,
  workVersionRun,
} from "./previewWindow.logic";

const addresses: ReadonlyArray<AppAddress> = [
  {
    key: "sprig.example",
    host: "sprig.example",
    url: "https://sprig.example",
    place: "production",
    kind: "production",
    answers: "unknown",
    tab: "Production v1.8.0",
    line: ["Production", "v1.8.0"],
    versionKey: "v1.8.0",
  },
  {
    key: "stage.sprig.example",
    host: "stage.sprig.example",
    url: "https://stage.sprig.example",
    place: "stage",
    kind: "stage",
    answers: "unknown",
    tab: "Stage",
    line: ["Stage", "Add a guestbook"],
    versionKey: "0ca11ab",
  },
];
const application = { kind: "application" } satisfies VersionsFrom;

// witness: apps/web/src/zerops/previewWindowLocation.ts | const address = at === undefined ? {} : { at: typeof at === "string" ? at : "" }; → const address = typeof at === "string" ? { at } : {};
it("PW2: The preview window refuses an explicit hostname outside the application's known addresses.", () => {
  for (const at of [
    ["sprig.example"],
    true,
    { host: "sprig.example" },
    "https://sprig.example.other.test/notes",
  ]) {
    expect(
      previewWindowView(addresses, previewAddressSearch({ at }).at, "ready", application).kind,
    ).toBe("unknown-host");
  }
});

// witness: apps/web/src/components/zerops/previewWindow/previewWindow.logic.ts | { ...link, url: at } → link
it("PW3: An address-only link opens its selected target on the application's preview window route.", () => {
  const page = "http://stage.sprig.example:444/notes?lang=en#intro";
  for (const [at, expected] of [
    ["stage.sprig.example", "https://stage.sprig.example"],
    [page, page],
  ] as const) {
    const selection = previewWindowLocation("sprig", at);
    expect(selection.to).toBe("/view/$groupId");
    expect(selection.params.groupId).toBe("sprig");
    expect(
      environmentIdFromPathname(selection.to.replace("$groupId", selection.params.groupId)),
    ).toBeNull();
    const view = previewWindowView(
      addresses,
      previewAddressSearch(selection.search).at,
      "ready",
      application,
    );
    expect(view.kind === "target" ? view.target.url : undefined).toBe(expected);
  }
});

// witness: apps/web/src/components/zerops/previewWindow/previewWindow.logic.ts | return offered(explicit) → return explicit.answers !== "stopped"
it("PW7: An explicit link to a known empty Preview does not open a frame or fall back to another address.", () => {
  const preview: AppAddress = {
    key: "preview.sprig.example",
    host: "preview.sprig.example",
    url: "https://preview.sprig.example",
    place: "preview",
    kind: "preview",
    mate: { projectId: "sprig-wren", name: "Wren" },
    answers: "empty",
    tab: "Preview · Wren",
    line: ["Preview", "nothing accepted yet"],
    versionKey: undefined,
  };
  for (const read of ["reading", "ready"] as const) {
    expect(previewWindowView([...addresses, preview], preview.host, read, application).kind).toBe(
      "closed-address",
    );
  }
});

// witness: apps/web/src/zerops/previewWindowLocation.ts | search: { ...origin, ...work, ...(at === undefined ? {} : { at }) }, → search: { ...origin, from: "application", ...work, ...(at === undefined ? {} : { at }) },
it("PW8: The Versions link carries the conversation it was opened from to the preview window.", () => {
  const selection = previewWindowLocation("sprig", undefined, {
    from: "conversation",
    mateProjectId: "sprig-wren",
    conversationId: "chat-1",
  });
  expect(previewAddressSearch(selection.search)).toEqual({
    from: "conversation",
    mateProjectId: "sprig-wren",
    conversationId: "chat-1",
  });
  expect(previewAddressSearch({ from: "conversation", mateProjectId: ["sprig-wren"] })).toEqual({
    from: "application",
  });
});

// witness: apps/web/src/zerops/previewFrame.ts | src.searchParams.set("_mate_preview", key); → src.searchParams.set("_mate_preview", previewKey(versionKey, 0));
it("PW9: A static Preview, Stage or Production frame loads a distinct URL for each version and manual reload.", () => {
  for (const [place, serviceType] of [
    ["preview", "static"],
    ["stage", "ubuntu/nginx@latest"],
    ["production", "alpine/static"],
  ]) {
    const page = `https://${place}.sprig.example/notes?lang=en`;
    const address = { url: `${page}#intro`, serviceType, versionKey: "old" };
    expect(previewFrameNavigation(address, 0).src).toBe(`${page}&_mate_preview=old.0#intro`);

    const updated = { ...address, versionKey: "new" };
    expect(previewFrameNavigation(updated, 0).src).toBe(`${page}&_mate_preview=new.0#intro`);
    expect(previewFrameNavigation(updated, 1).src).toBe(`${page}&_mate_preview=new.1#intro`);
  }
});

// witness: apps/web/src/zerops/previewFrame.ts | if (type !== "static" && type !== "nginx") → if (type === null)
it("PW10: The preview frame uses the exact address when the service type is dynamic or unknown.", () => {
  const url = "https://sprig.example/notes?filter=recent%20picks#intro";
  for (const serviceType of ["alpine/nodejs@22", "php-nginx@8.4", undefined]) {
    expect(previewFrameNavigation({ url, serviceType, versionKey: "new" }, 1).src).toBe(url);
  }
});

// witness: apps/web/src/zerops/previewWindowLocation.ts | ? { repository, number } → ? { repository, number: number + 1 }
it("PW11: A full-page work link preserves its repository and number when it carries an opening conversation.", () => {
  const source = {
    from: "conversation",
    mateProjectId: "sprig-wren",
    conversationId: "chat-1",
  } as const;
  const work = { repository: "web", number: 3 };
  const link = previewWindowLocation("sprig", undefined, source, work);
  expect(previewAddressSearch(link.search)).toEqual({ ...source, ...work });
  expect(previewAddressSearch({ repository: "web", number: -3 })).toEqual({ from: "application" });
});

const draft = sitesStandingLiterals.work.change;
const draftAddress: AppAddress = {
  key: "draft.sprig.example",
  host: "draft.sprig.example",
  url: "https://draft.sprig.example",
  place: "draft",
  kind: "draft",
  answers: "serves",
  mate: { projectId: draft.mateProjectId, name: "Wren" },
  change: { repo: draft.repo, number: draft.number },
  tab: "Draft",
  line: ["Draft", draft.title],
  versionKey: draft.head,
};

// witness: apps/web/src/components/zerops/previewWindow/previewWindow.logic.ts | const open = workOpenOffer(addresses, change, look, offer); → const open = workOpenOffer(addresses.slice(0, 1), change, look, offer);
it("PW12: The full page opens the named work's serving draft even when another work already has an address.", () => {
  const unrelated = {
    ...draftAddress,
    host: "other.sprig.example",
    url: "https://other.sprig.example",
    change: { repo: "other-repo", number: draft.number },
  };
  const view = workPreviewWindow([unrelated, draftAddress], "ready", draft, undefined, {});
  expect(view).toMatchObject({
    work: { number: draft.number },
    view: { kind: "running", target: { url: draftAddress.url } },
  });
  const work = { repository: draft.repo, number: draft.number };
  expect(previewWindowWork({ kind: "target", target: unrelated }, unrelated.host, work)).toEqual({
    work,
  });
  expect(
    previewWindowWork({ kind: "target", target: draftAddress }, draftAddress.host, work),
  ).toEqual({
    work,
    address: draftAddress,
  });
});

// witness: apps/web/src/components/zerops/previewWindow/previewWindow.logic.ts | if (look.draft) return { kind: "opening" }; → if (look.draft && read === "reading") return { kind: "opening" };
it("PW13: A draft whose address has yet to arrive waits in its own full page.", () => {
  expect(workPreviewWindow(addresses, "ready", draft, undefined, {}).view).toEqual({
    kind: "opening",
  });
});

const runs = runVersionLiterals;

// witness: apps/web/src/components/zerops/previewWindow/previewWindow.logic.ts | const stop = offer?.kind === "active" ? (offer.stop ?? undefined) : undefined; → const stop = offer?.kind === "active" && offer.running ? (offer.stop ?? undefined) : undefined;
it("PW14: A starting accepted version shows its current step and offers Stop on the viewer's run.", () => {
  const peer = { ...runs.starting, id: "peer-run", person: runs.otherRun.person };
  const starting = workVersionRun(runs.change, [peer, runs.starting], true, runs.starting.person);
  expect(workPreviewWindow(addresses, "ready", runs.change, undefined, starting).view).toEqual({
    kind: "starting",
    phase: "checkout",
    stop: runs.starting.id,
  });
  const pending = workVersionRun(runs.change, [runs.failed], true, runs.starting.person, {
    id: "new-request",
    version: runs.version.number,
    builtTree: runs.version.builtTree,
    progress: { stage: "submitting" },
  });
  expect(workPreviewWindow(addresses, "ready", runs.change, undefined, pending).view.kind).toBe(
    "starting",
  );
});

// witness: apps/web/src/components/zerops/previewWindow/previewWindow.logic.ts | if (start || run?.state === "stopped") return { kind: "stopped", start }; → if (start || run?.state === "stopped") return { kind: "stopped", start: run?.state !== "stopped" && start };
it("PW15: A stopped accepted version with no serving copy offers Start to a reader of its Mate.", () => {
  const viewer = runs.otherRun.person;
  const stopped = { ...runs.running, person: viewer, state: "stopped", parts: [] } as const;
  const version = workVersionRun(runs.change, [runs.starting, stopped], true, viewer);
  expect(workPreviewWindow(addresses, "ready", runs.change, undefined, version).view).toEqual({
    kind: "stopped",
    start: true,
  });
});

// witness: apps/web/src/components/zerops/previewWindow/previewWindow.logic.ts | reason: launch?.reason ?? run?.reason ?? "The version did not start.", → reason: launch?.reason ?? "The version did not start.",
it("PW16: The full page keeps the Mate's reason when the accepted version fails to start.", () => {
  const failed = workVersionRun(runs.change, [runs.failed], true, runs.failed.person);
  expect(workPreviewWindow(addresses, "ready", runs.change, undefined, failed).view).toEqual({
    kind: "did-not-start",
    reason: runs.failed.reason,
    start: true,
  });
});

// witness: apps/web/src/components/zerops/previewWindow/previewWindow.logic.ts | address.place === phase && offered(address) → address.place === "stage" && offered(address)
it("PW17: When its work reaches Merged and then Live, the full page follows it from Stage to production.", () => {
  const change = { ...draft, state: "merged", mergedAt: draft.updatedAt } as const;
  const work = { repository: draft.repo, number: draft.number };
  const oldCopy = previewWindowView(addresses, draftAddress.host, "ready", application);
  expect(previewWindowWork(oldCopy, draftAddress.host, work)).toEqual({ work });
  expect(workPreviewWindow(addresses, "ready", change, "merged", {})).toMatchObject({
    work: undefined,
    view: { kind: "running", target: { place: "stage" } },
  });
  expect(workPreviewWindow(addresses, "ready", change, "live", {})).toMatchObject({
    work: undefined,
    view: { kind: "running", target: { place: "production" } },
  });
  const secondHost = "www.sprig.example";
  const alternate = {
    ...addresses[0]!,
    key: secondHost,
    host: secondHost,
    url: `https://${secondHost}`,
  };
  expect(
    previewWindowView([...addresses, alternate], secondHost, "ready", application),
  ).toMatchObject({ kind: "target", target: { host: secondHost } });
  expect(workPreviewWindow([], "ready", change, "live", {})).toMatchObject({
    work: undefined,
    view: { kind: "empty" },
  });
});

// witness: apps/web/src/components/zerops/previewWindow/previewWindow.logic.ts | return target.sourceMateName ?? workMateName ?? addressLabel ?? "Back"; → return target.sourceMateName ?? addressLabel ?? "Back";
it("PW18: Work opened from the application board names its Mate in the full-page back button.", () => {
  const {
    groupName,
    work: { bar },
  } = fullpageRunning;
  expect(
    previewWindowBackLabel({ kind: "origin" }, application, groupName, bar.reader.mateName),
  ).toBe(bar.reader.mateName);
});

// witness: apps/web/src/components/zerops/previewWindow/previewWindow.logic.ts | if (target.kind === "project") return groupName ?? "Back"; → if (target.kind === "project") return workMateName ?? groupName ?? "Back";
it("PW19: A full-page Back button that returns to the project takes its label from that project.", () => {
  const conversation = { kind: "conversation", mateProjectId: "sprig-mate" } as const;
  expect(previewWindowBackLabel({ kind: "project" }, conversation, "Sprig", "Wren")).toBe("Sprig");
});
