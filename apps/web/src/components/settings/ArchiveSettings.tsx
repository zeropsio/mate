/**
 * The chats a person put away, each with its Mate's face, the way to open it and the way to bring
 * it back; the Mates whose archives cannot be read now say so on their own rows.
 */
import { Link } from "@tanstack/react-router";
import { ArchiveIcon, ArchiveRestoreIcon } from "lucide-react";
import { useMemo, useState } from "react";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { recordedMateFace, type ZeropsMateFace } from "@t3tools/client-runtime/zerops";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { MATE_WORD } from "@t3tools/client-runtime/zerops/mateWord";
import { environmentMates } from "@t3tools/client-runtime/data/projections/mate";
import { failureWords } from "@t3tools/shared/failureWords";
import { oneOrMany } from "@t3tools/shared/listWords";
import { agoWords } from "@t3tools/shared/timeWords";

import { useThreadActions } from "../../hooks/useThreadActions";
import { useArchivedThreadSnapshots } from "../../lib/archivedThreadsState";
import { useProjects } from "../../state/entities";
import { buildThreadRouteParams } from "../../threadRoutes";
import { useProjection } from "../../zerops/accountData";
import { NO_MATE_ROWS } from "../../zerops/mateRowFallback";
import { useNowMs } from "../../zerops/useNowMs";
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

/** Whose a chat is: its Mate's name and face, and the project it works in where one is known. */
export interface ArchiveMate {
  readonly name: string;
  readonly face: ZeropsMateFace;
  readonly project: string | undefined;
}

export interface ArchivedChat {
  readonly thread: ScopedThreadRef;
  readonly title: string;
  readonly mate: ArchiveMate;
  /** When it was put away, in words. */
  readonly when: string | undefined;
}

/** A connected Mate whose archive could not be read. */
export interface UnreadArchive {
  readonly environmentId: ArchivedChat["thread"]["environmentId"];
  readonly mate: ArchiveMate;
  readonly message: string;
}

export interface ArchiveViewProps {
  /** A connected Mate's archive is still on its way. */
  readonly reading: boolean;
  /** Newest put away first. */
  readonly chats: ReadonlyArray<ArchivedChat>;
  readonly unread: ReadonlyArray<UnreadArchive>;
  /** The person's Mates that are not connected, whose chats therefore are not here. */
  readonly notConnected: number;
  /** Brings a chat back; its refusal in the person's words, or null once it is back. */
  readonly onBringBack: (thread: ArchivedChat["thread"]) => Promise<string | null>;
  /** Reads one Mate's archive again. */
  readonly onReadAgain: (environmentId: UnreadArchive["environmentId"]) => void;
}

const threadKey = (thread: ArchivedChat["thread"]) => `${thread.environmentId}:${thread.threadId}`;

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

function notConnectedWords(count: number): string {
  return oneOrMany(
    count,
    "1 Mate is not connected, so its chats are not here",
    `${String(count)} Mates are not connected, so their chats are not here`,
  );
}

/** The archive as it stands: on one card, its rows, or what keeps them away. */
export function ArchiveView({
  reading,
  chats,
  unread,
  notConnected,
  onBringBack,
  onReadAgain,
}: ArchiveViewProps) {
  const { id } = searchableSetting("archive");
  const targetRef = useSettingsSearchTarget<HTMLDivElement>(id);
  const nothing = chats.length === 0 && unread.length === 0;
  return (
    <SettingsPageContainer>
      <div id={id} ref={targetRef} tabIndex={-1}>
        <SettingsLines>
          {reading && chats.length === 0 ? (
            <div className="px-3 py-1">
              <Loading height={168} label="Archived chats" shape="area" />
            </div>
          ) : null}
          {chats.map((chat) => (
            <ArchivedChatRow chat={chat} key={threadKey(chat.thread)} onBringBack={onBringBack} />
          ))}
          {unread.map((archive) => (
            <UnreadArchiveRow
              archive={archive}
              key={archive.environmentId}
              onReadAgain={onReadAgain}
            />
          ))}
          {/* With every Mate away, the line under it says why the archive is empty. */}
          {!reading && nothing && notConnected === 0 ? (
            <div className="px-3 py-1">
              <EmptyState mark={<ArchiveIcon />} size="row">
                No archived chats. A chat you archive shows up here.
              </EmptyState>
            </div>
          ) : null}
          {!reading && notConnected > 0 ? (
            <Text className="block px-5 py-4" render={<p />} variant="description">
              {notConnectedWords(notConnected)}
            </Text>
          ) : null}
        </SettingsLines>
      </div>
    </SettingsPageContainer>
  );
}

const UNKNOWN_MATE_FACE = recordedMateFace(undefined);

/** The archive of every Mate the app is connected to, newest put away first. */
export function ArchiveSettingsPanel() {
  const projects = useProjects();
  const { unarchiveThread } = useThreadActions();
  const now = useNowMs();
  const environmentIds = useMemo(
    () => [...new Set(projects.map((project) => project.environmentId))],
    [projects],
  );
  const { snapshots, failures, isLoading, notConnected, readAgain } =
    useArchivedThreadSnapshots(environmentIds);
  const mates = useProjection(environmentMates, environmentIds, NO_MATE_ROWS);

  const mateOf = (environmentId: string, workspace: string | undefined): ArchiveMate => {
    const row = mates[environmentId];
    return {
      name: row?.name ?? MATE_WORD,
      face: row?.face ?? UNKNOWN_MATE_FACE,
      project: row?.application?.name ?? workspace,
    };
  };

  const chats = snapshots
    .flatMap(({ environmentId, snapshot }) =>
      snapshot.threads.map((thread) => ({
        thread,
        environmentId,
        workspace: snapshot.projects.find((project) => project.id === thread.projectId)?.title,
      })),
    )
    .toSorted(
      (left, right) =>
        (right.thread.archivedAt ?? right.thread.createdAt).localeCompare(
          left.thread.archivedAt ?? left.thread.createdAt,
        ) || right.thread.id.localeCompare(left.thread.id),
    )
    .map(({ thread, environmentId, workspace }): ArchivedChat => ({
      thread: scopeThreadRef(environmentId, thread.id),
      title: thread.title,
      mate: mateOf(environmentId, workspace),
      when: agoWords(thread.archivedAt ?? thread.createdAt, now, { style: "sentence" }),
    }));

  return (
    <ArchiveView
      chats={chats}
      notConnected={notConnected}
      onBringBack={async (thread) => {
        const result = await unarchiveThread(thread);
        if (result._tag === "Success" || isAtomCommandInterrupted(result)) return null;
        return failureWords(squashAtomCommandFailure(result), "Couldn’t bring it back.");
      }}
      onReadAgain={readAgain}
      reading={isLoading}
      unread={failures.map((failure) => ({
        environmentId: failure.environmentId,
        mate: mateOf(failure.environmentId, undefined),
        message: failure.message,
      }))}
    />
  );
}
