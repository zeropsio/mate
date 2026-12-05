import { afterEach, beforeEach, expect, it } from "vite-plus/test";
import { createMemoryStorage } from "../lib/storage";
import { accountStorageKeyOf, closeAccountLifetime, openAccountLifetime } from "./accountLifetime";
import { readToldAddressKeys, rememberToldAddressKeys } from "./addressTurnMemory";
import { changeSeenKey, markChangeSeen } from "./changeSeen";
import { createAccountProjectFoldsStore, projectFolded } from "./collapsedProjects";
import { dismissComposerReview, dismissedComposerReview } from "./composerReviewDismissal";
import { invitedNames, markWelcomed, rememberInvitedName, wasWelcomed } from "./invitationMemory";
import { readMateMemory, rememberedMateOf, writeMateMemory } from "./mateIdentityMemory";

const ACCOUNT = "mate-memories";
let storage: ReturnType<typeof createMemoryStorage>;
const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");

beforeEach(() => {
  storage = createMemoryStorage();
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: Object.assign(new EventTarget(), { localStorage: storage, CustomEvent }),
  });
  openAccountLifetime(ACCOUNT);
});

afterEach(async () => {
  await closeAccountLifetime();
  if (originalWindow) Object.defineProperty(globalThis, "window", originalWindow);
  else Reflect.deleteProperty(globalThis, "window");
});

const save = (key: string, value: unknown) =>
  storage.setItem(accountStorageKeyOf(ACCOUNT, key), JSON.stringify(value));
const saved = (key: string): unknown =>
  JSON.parse(storage.getItem(accountStorageKeyOf(ACCOUNT, key)) ?? "null");

// witness: apps/web/src/zerops/composerReviewDismissal.ts | ForwardCompatibleRecord(Schema.String) → Schema.Record(Schema.String, Schema.String)
it("CDS6: An unreadable review dismissal leaves dismissals in other conversations in effect", () => {
  save("mate:composer-review-dismissals", { "mate:first": "change-1", "mate:broken": 42 });

  expect(dismissedComposerReview("mate:first")).toBe("change-1");
  expect(dismissedComposerReview("mate:broken")).toBeUndefined();
  dismissComposerReview("mate:other", "change-2");
  expect(dismissedComposerReview("mate:first")).toBe("change-1");
  expect(dismissedComposerReview("mate:other")).toBe("change-2");
});

// witness: apps/web/src/zerops/mateIdentityMemory.ts | ForwardCompatibleRecord(Identity) → Schema.Record(Schema.String, Identity)
it("CDS7: An unreadable Mate identity leaves the other Mates' names and faces available on reload", () => {
  const fern = {
    projectId: "fern-project",
    name: "Fern",
    tint: "olive",
    shape: "hexagon",
    projectUrl: "https://console.example.test/fern",
  };
  const linden = {
    projectId: "linden-project",
    name: "Linden",
    tint: "rose",
    shape: "flower",
    project: "Shop",
    projectUrl: "https://console.example.test/linden",
    automated: true,
  };
  save("mate:identities:v1", {
    fern,
    broken: { ...fern, name: 7 },
    linden,
  });

  const memory = readMateMemory();
  expect(Object.keys(memory)).toEqual(["fern", "linden"]);
  expect(rememberedMateOf(memory, "fern-project", "fern")).toEqual(fern);
  expect(rememberedMateOf(memory, "linden-project", "linden")).toEqual(linden);
  writeMateMemory(memory);
  expect(saved("mate:identities:v1")).toEqual({ fern, linden });
});

// witness: apps/web/src/zerops/collapsedProjects.ts | ForwardCompatibleArray(Schema.String) → Schema.Array(Schema.String)
it("CDS8: An unreadable project fold leaves the other projects open or folded as the person left them", () => {
  save("zerops.sidebar.openedProjects", ["shop", 42, "blog"]);
  save("zerops.sidebar.collapsedProjects", ["archive"]);
  const { useFolds } = createAccountProjectFoldsStore();
  const { folds } = useFolds.getState();

  expect([...folds.opened]).toEqual(["shop", "blog"]);
  expect([...folds.closed]).toEqual(["archive"]);
  expect(projectFolded(folds, "shop")).toBe(false);
  expect(projectFolded(folds, "archive")).toBe(true);
});

// witness: apps/web/src/zerops/changeSeen.ts | ForwardCompatibleRecord(Schema.String) → Schema.Record(Schema.String, Schema.String)
it("CDS9: An unreadable comment mark leaves the other changes marked when another review is opened", () => {
  const key = "mate:change-seen";
  const at = "2026-12-01T10:00:00Z";
  const later = "2026-12-01T11:00:00Z";
  const first = changeSeenKey("shop", "site", 1);
  const broken = changeSeenKey("shop", "site", 2);
  const newest = changeSeenKey("shop", "site", 3);
  save(key, { [first]: at, [broken]: 42 });

  markChangeSeen(newest, later);

  expect(saved(key)).toEqual({ [first]: at, [newest]: later });
});

// witness: apps/web/src/zerops/addressTurnMemory.ts | ForwardCompatibleArray(Schema.String) → Schema.Array(Schema.String)
it("CDS10: An unreadable address digest leaves the conversation's other remembered addresses available for its next note", () => {
  const key = "mate:told-addresses";
  const thread = "mate:first";
  const previous = "previous-address-digest";
  save(key, {
    [thread]: { prod: [previous, 42], stage: ["stage-digest"] },
  });

  expect(readToldAddressKeys(thread)).toEqual({ prod: [previous], stage: ["stage-digest"] });
  rememberToldAddressKeys("mate:other", { prod: ["other-digest"] });
  expect(saved(key)).toEqual({
    [thread]: { prod: [previous], stage: ["stage-digest"] },
    "mate:other": { prod: ["other-digest"] },
  });
});

// witness: apps/web/src/zerops/invitationMemory.ts | ForwardCompatibleRecord(ForwardCompatibleRecord(Schema.String)) → ForwardCompatibleRecord(Schema.Record(Schema.String, Schema.String))
it("CDS11: An unreadable invitation name leaves the names of other invitees available", () => {
  save("mate:invited-names", {
    shop: { "fern@example.test": "Fern", "broken@example.test": 42 },
    blog: { "linden@example.test": "Linden" },
  });

  expect(invitedNames("shop")).toEqual({ "fern@example.test": "Fern" });
  rememberInvitedName("shop", " Ivy@example.test ", "Ivy");
  expect(invitedNames("shop")).toEqual({ "fern@example.test": "Fern", "ivy@example.test": "Ivy" });
  expect(invitedNames("blog")).toEqual({ "linden@example.test": "Linden" });
});

// witness: apps/web/src/zerops/invitationMemory.ts | ForwardCompatibleArray(Schema.String) → Schema.Array(Schema.String)
it("CDS12: An unreadable welcome entry leaves other organizations marked as already welcomed", () => {
  save("mate:welcomed-organizations", ["shop", 42, "blog"]);

  expect(wasWelcomed("shop")).toBe(true);
  expect(wasWelcomed("blog")).toBe(true);
  expect(wasWelcomed("garden")).toBe(false);
  markWelcomed("garden");
  expect(saved("mate:welcomed-organizations")).toEqual(["shop", "blog", "garden"]);
});
