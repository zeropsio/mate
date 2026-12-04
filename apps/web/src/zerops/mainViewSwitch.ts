import { changeWorkKey, workReference } from "@t3tools/shared/hqWork";

import type { WorkSelection } from "../rightPanelStore";
import { resolveThreadRouteTarget } from "../threadRoutes";

export type MainView = "chat" | "board";
export type ChatTarget = NonNullable<ReturnType<typeof resolveThreadRouteTarget>>;

export interface WorkSearch {
  readonly work?: string;
  readonly workApp?: string;
}

export function workSelection(key: string): WorkSelection | null {
  const { task, change } = workReference(key);
  if (task !== null && /^[A-Za-z0-9_-]{1,64}$/u.test(task)) return { taskId: task };
  return change !== null && Number.isSafeInteger(change.number)
    ? { repository: change.repo, number: change.number }
    : null;
}

export function workKey(work: WorkSelection): string {
  return "taskId" in work ? `t:${work.taskId}` : changeWorkKey(work.repository, work.number);
}

export function workSearch(raw: Record<string, unknown>): WorkSearch {
  if (typeof raw.work !== "string" || workSelection(raw.work) === null) return {};
  return {
    work: raw.work,
    ...(typeof raw.workApp === "string" && raw.workApp !== "" ? { workApp: raw.workApp } : {}),
  };
}

export function chatKey(target: ChatTarget): string {
  return target.kind === "draft"
    ? `/draft/${encodeURIComponent(target.draftId)}`
    : `/${encodeURIComponent(target.threadRef.environmentId)}/${encodeURIComponent(target.threadRef.threadId)}`;
}

function chatTarget(key: string | undefined): ChatTarget | null {
  const parts = key === undefined ? null : /^\/([^/]+)\/([^/]+)$/u.exec(key);
  if (parts === null) return null;
  try {
    const [door, id] = [decodeURIComponent(parts[1]!), decodeURIComponent(parts[2]!)];
    return resolveThreadRouteTarget(
      door === "draft" ? { draftId: id } : { environmentId: door, threadId: id },
    );
  } catch {
    return null;
  }
}

export function boardSearch(raw: Record<string, unknown>) {
  const chat = typeof raw.chat === "string" ? chatTarget(raw.chat) : null;
  return {
    ...workSearch(raw),
    ...(chat === null ? {} : { chat: chatKey(chat) }),
    ...(raw.domain === true ? { domain: true as const } : {}),
  };
}

/** The destination offered by the other view. The open detail goes with it. */
export function mainViewSwitch({
  view,
  chat,
  menuTarget,
  work,
}: {
  readonly view: MainView;
  readonly chat: string | undefined;
  readonly menuTarget: string | undefined;
  readonly work: string | undefined;
}) {
  if (view === "chat") return { view: "board", chat, work } as const;
  const conversation = chatTarget(chat);
  if (conversation !== null) return { view: "chat", conversation, work } as const;
  return menuTarget === undefined ? null : ({ view: "chat", mate: menuTarget, work } as const);
}
