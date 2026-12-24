/**
 * The chats a person put away, each with its Mate's face, the way to open it and the way to bring
 * it back; each Mate whose archive cannot be read now says why on its own row.
 */
import { Link } from "@tanstack/react-router";
import { ArchiveIcon, ArchiveRestoreIcon } from "lucide-react";
import { useState } from "react";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { failureWords } from "@t3tools/shared/failureWords";
import { oneOrMany } from "@t3tools/shared/listWords";
import { keepPlaced } from "@t3tools/shared/usageLimits";

import { useThreadActions } from "../../hooks/useThreadActions";
import { buildThreadRouteParams } from "../../threadRoutes";
import {
  archivedChatKey,
  useMateArchives,
  type ArchiveMate,
  type ArchivedChat,
  type AwayArchive,
  type MateArchives,
  type UnreadArchive,
} from "../../zerops/mateArchives";
import { Button } from "../ui/button";
import { EmptyState } from "../ui/empty";
import { Failure } from "../ui/failure";
import { Loading } from "../ui/loading";
import { Spinner } from "../ui/spinner";
import { Text } from "../ui/text";
import { MateFace } from "../zerops/primitives";
import {
  SettingsLines,
  SettingsPageContainer,
  SettingsRow,
  useSettingsSearchTarget,
} from "./settingsLayout";
import { searchableSetting } from "./settingsSearch";

export interface ArchiveViewProps extends Omit<MateArchives, "readAgain" | "broughtBack"> {
  /** Brings a chat back; its refusal in the person's words, or null once it is back. */
  readonly onBringBack: (thread: ArchivedChat["thread"]) => Promise<string | null>;
  /** Reads one Mate's archive again. */
  readonly onReadAgain: (environmentId: UnreadArchive["environmentId"]) => void;
}

function MateLead({ mate }: { readonly mate: ArchiveMate }) {
  return <MateFace shape={mate.face.shape} size={32} state="idle" tint={mate.face.tint} />;
}

function ArchivedChatRow({
  chat,
  onBringBack,
}: {
  readonly chat: ArchivedChat;
  readonly onBringBack: ArchiveViewProps["onBringBack"];
}) {
  const [bringing, setBringing] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const bringBack = async () => {
    setBringing(true);
    setRefused(null);
    const refusal = await onBringBack(chat.thread);
    // Once it is back the archive's read drops the row; a refusal stays on it with the press.
    setRefused(refusal);
    setBringing(false);
  };
  return (
    <SettingsRow
      lead={<MateLead mate={chat.mate} />}
      title={
        <Link
          className="hover:underline"
          params={buildThreadRouteParams(chat.thread)}
          to="/$environmentId/$threadId"
        >
          {chat.title}
        </Link>
      }
      description={[chat.mate.project, chat.mate.name, chat.when]
        .filter((part) => part !== undefined)
        .join(" · ")}
      status={refused === null ? undefined : <Text variant="error">{refused}</Text>}
      control={
        <Button disabled={bringing} onClick={() => void bringBack()} size="sm" variant="secondary">
          {bringing ? <Spinner /> : <ArchiveRestoreIcon />}
          Bring back
        </Button>
      }
    />
  );
}

function UnreadArchiveRow({
  archive,
  onReadAgain,
}: {
  readonly archive: UnreadArchive;
  readonly onReadAgain: ArchiveViewProps["onReadAgain"];
}) {
  return (
    <SettingsRow
      lead={<MateLead mate={archive.mate} />}
      title={archive.mate.name}
      description={
        <Failure cause="Couldn’t read its archive" details={archive.message} size="line" />
      }
      control={
        <Button onClick={() => onReadAgain(archive.environmentId)} size="sm" variant="secondary">
          Try again
        </Button>
      }
    />
  );
}

function AwayArchiveRow({ archive }: { readonly archive: AwayArchive }) {
  return (
    <SettingsRow
      lead={
        <MateFace
          shape={archive.mate.face.shape}
          size={32}
          state="sleep"
          tint={archive.mate.face.tint}
        />
      }
      title={
        <Link
          className="hover:underline"
          params={{ projectId: archive.projectId }}
          to="/mate/$projectId"
        >
          {archive.mate.name}
        </Link>
      }
      description={archive.why}
    />
  );
}

function pendingWords(count: number): string {
  return oneOrMany(count, "Reading 1 more Mate…", `Reading ${String(count)} more Mates…`);
}

type ArchiveLine =
  | { readonly key: string; readonly kind: "chat"; readonly chat: ArchivedChat }
  | { readonly key: string; readonly kind: "unread"; readonly archive: UnreadArchive }
  | { readonly key: string; readonly kind: "away"; readonly archive: AwayArchive };

/**
 * The archive as it stands: on one card, its rows, or what keeps them away. Mates answer one after
 * another, so a row once drawn keeps its place (`keepPlaced`): a later Mate's chats join under what
 * stands, and the Mates that are not up under them once every archive is in.
 */
export function ArchiveView({
  reading,
  chats,
  unread,
  away,
  pending,
  onBringBack,
  onReadAgain,
}: ArchiveViewProps) {
  const { id } = searchableSetting("archive");
  const targetRef = useSettingsSearchTarget<HTMLDivElement>(id);
  const [placed, setPlaced] = useState<readonly string[]>([]);
  const lines = keepPlaced(
    placed,
    [
      ...chats.map((chat): ArchiveLine => ({
        key: `chat:${archivedChatKey(chat.thread)}`,
        kind: "chat",
        chat,
      })),
      ...unread.map((archive): ArchiveLine => ({
        key: `unread:${archive.environmentId}`,
        kind: "unread",
        archive,
      })),
      ...(reading
        ? []
        : away.map((archive): ArchiveLine => ({
            key: `away:${archive.projectId}`,
            kind: "away",
            archive,
          }))),
    ],
    (line) => line.key,
  );
  const keys = lines.map((line) => line.key);
  if (keys.join("\n") !== placed.join("\n")) setPlaced(keys);
  return (
    <SettingsPageContainer>
      <div id={id} ref={targetRef} tabIndex={-1}>
        <SettingsLines>
          {reading && lines.length === 0 ? (
            <div className="px-3 py-1">
              <Loading height={168} label="Archived chats" shape="area" />
            </div>
          ) : null}
          {lines.map((line) =>
            line.kind === "chat" ? (
              <ArchivedChatRow chat={line.chat} key={line.key} onBringBack={onBringBack} />
            ) : line.kind === "unread" ? (
              <UnreadArchiveRow archive={line.archive} key={line.key} onReadAgain={onReadAgain} />
            ) : (
              <AwayArchiveRow archive={line.archive} key={line.key} />
            ),
          )}
          {!reading && lines.length === 0 ? (
            <div className="px-3 py-1">
              <EmptyState mark={<ArchiveIcon />} size="row">
                No archived chats. A chat you archive shows up here.
              </EmptyState>
            </div>
          ) : null}
          {lines.length > 0 && pending > 0 ? (
            <Text className="block px-5 py-4" render={<p />} variant="description">
              {pendingWords(pending)}
            </Text>
          ) : null}
        </SettingsLines>
      </div>
    </SettingsPageContainer>
  );
}

/** The archive of every Mate the person may open, newest put away first. */
export function ArchiveSettingsPanel() {
  const { unarchiveThread } = useThreadActions();
  const { broughtBack, readAgain, ...archives } = useMateArchives();
  return (
    <ArchiveView
      {...archives}
      onBringBack={async (thread) => {
        const result = await unarchiveThread(thread);
        if (result._tag === "Success") {
          broughtBack(thread);
          return null;
        }
        if (isAtomCommandInterrupted(result)) return null;
        return failureWords(squashAtomCommandFailure(result), "Couldn’t bring it back.");
      }}
      onReadAgain={readAgain}
    />
  );
}
