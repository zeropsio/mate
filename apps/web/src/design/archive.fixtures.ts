import type { EnvironmentId, ScopedThreadRef, ThreadId } from "@t3tools/contracts";
import type { ArchiveViewProps } from "~/components/settings/ArchiveSettings";
import type { ArchiveMate, ArchivedChat } from "~/zerops/mateArchives";

type ArchiveProps = ArchiveViewProps;

const lark: ArchiveMate = {
  name: "Lark",
  face: { tint: "sky", shape: "hexagon" },
  project: "Plant shop",
};
const wren: ArchiveMate = {
  name: "Wren",
  face: { tint: "violet", shape: "flower" },
  project: "Northwind",
};
const fen: ArchiveMate = {
  name: "Fen",
  face: { tint: "slate", shape: "squircle" },
  project: "Ferry times",
};

const thread = (environment: string, id: string): ScopedThreadRef => ({
  environmentId: environment as EnvironmentId,
  threadId: id as ThreadId,
});

const chat = (
  environment: string,
  id: string,
  title: string,
  mate: ArchiveMate,
  when: string,
): ArchivedChat => ({ thread: thread(environment, id), title, mate, when, left: undefined });

const CHATS: ReadonlyArray<ArchivedChat> = [
  chat("env-lark", "t1", "First ideas for the shop", lark, "2 weeks ago"),
  chat("env-wren", "t2", "Opening hours, first try", wren, "3 weeks ago"),
  chat("env-fen", "t3", "Old photo import", fen, "2 months ago"),
  chat("env-lark", "t4", "Try a darker header", lark, "2 months ago"),
];

const base: ArchiveProps = {
  reading: false,
  chats: CHATS,
  unread: [],
  away: [],
  pending: 0,
  onBringBack: async () => null,
  onReadAgain: () => {},
};

const asleep = (projectId: string, mate: ArchiveMate, why: string) => ({ projectId, mate, why });

export const archiveMany: ArchiveProps = {
  ...base,
  away: [
    asleep(
      "p-moss",
      { ...fen, name: "Moss" },
      "Stopped. Its archived chats show here once it runs.",
    ),
    asleep(
      "p-pip",
      { ...lark, name: "Pip" },
      "Not answering right now. Its archived chats show here once it runs.",
    ),
  ],
};
export const archiveMore: ArchiveProps = { ...base, reading: true, pending: 12 };
export const archiveOne: ArchiveProps = { ...base, chats: CHATS.slice(0, 1) };
export const archiveNothing: ArchiveProps = { ...base, chats: [] };
export const archiveReading: ArchiveProps = { ...base, chats: [], reading: true };
export const archiveUnread: ArchiveProps = {
  ...base,
  chats: CHATS.slice(0, 2),
  unread: [
    {
      environmentId: "env-fen" as EnvironmentId,
      mate: fen,
      message: "The Mate did not answer in time.",
    },
  ],
};
export const archiveRefused: ArchiveProps = {
  ...base,
  onBringBack: async () => "The Mate refused: the chat's Mate is being restarted.",
};
export const archiveLeft: ArchiveProps = {
  ...base,
  chats: [
    {
      ...CHATS[0]!,
      left: "3 changed files and 1 commit are still in its copy. Bring it back to save them.",
    },
    { ...CHATS[1]!, left: "Its copy is still in use." },
    { ...CHATS[2]!, left: "Its copy could not be checked." },
    CHATS[3]!,
  ],
};
export const archiveLongNames: ArchiveProps = {
  ...base,
  chats: [
    chat(
      "env-wren",
      "t5",
      "Rework the whole booking flow so that a returning guest sees their last table, their usual time and the menu they liked",
      {
        name: "Wren of the north wing",
        face: wren.face,
        project: "Northwind seasonal reservations and catering",
      },
      "2 weeks ago",
    ),
    ...CHATS.slice(1, 3),
  ],
};
export const archiveAllAway: ArchiveProps = {
  ...base,
  chats: [],
  away: [
    asleep("p-lark", lark, "Stopped. Its archived chats show here once it runs."),
    asleep("p-wren", wren, "Not answering right now. Its archived chats show here once it runs."),
    asleep("p-fen", fen, "Starting… Its archived chats show here once it runs."),
  ],
};
