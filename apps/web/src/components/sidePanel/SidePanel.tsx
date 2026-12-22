/**
 * A conversation's side panel: reads where the person left it (`rightPanelStore`) and which
 * versions the Mate's app has, asks `panelSubject` which one heads it, and draws the frame around
 * the page the table holds for its place or its visit (`PANEL_PAGES`). The App's page stays
 * mounted under every other page and visit, so an open app never loads again as the person moves.
 */
import type { ScopedThreadRef } from "@t3tools/contracts";
import { PLACE_WORDS as VERSION_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import {
  useCallback,
  useLayoutEffect,
  useRef,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";

import { useMediaQuery } from "~/hooks/useMediaQuery";
import { selectThreadRightPanelState, shownPlace, useRightPanelStore } from "~/rightPanelStore";
import { useChangeReviewRead } from "~/zerops/useChangeSheet";

import { useMateDraftRows } from "../chat/appBar/projectTaskReads";
import type { PreviewPanelMode } from "../RightPanelShell";
import { TabCount } from "../ui/tab-strip";
import {
  PANEL_PAGES,
  PanelConversationProvider,
  visitDrawn,
  type PanelConversation,
  type PanelMate,
  type PanelPageInput,
} from "./panelPages";
import { SidePanelFrame, type FrameControls, type FrameHead } from "./SidePanelFrame";
import {
  chosenOf,
  sidePanelPlaces,
  panelSubject,
  panelVersions,
  panelVisits,
  PANEL_PLACE_WORDS,
  placeOfLetter,
  type PanelSubject,
  type PanelVersions,
} from "./sidePanel.logic";
import { MergedChangesCount } from "./MergedChanges";
import { SubjectMenu } from "./SubjectMenu";

/** What a visit's way back says: where it goes. */
function backWords(subject: PanelSubject | null): string {
  if (subject === null) return "Back";
  switch (subject.kind) {
    case "draft":
      return `#${String(subject.number)}`;
    case "main":
    case "stage":
      return VERSION_WORDS[subject.kind];
    case "elsewhere":
      return subject.address.tab;
  }
}

/** How many files a Draft changed, as its change's held review counts them. */
function DraftFilesCount({ appId, number }: { readonly appId: string; readonly number: number }) {
  const { read } = useChangeReviewRead({ appId, number });
  const files = read.kind === "read" ? read.detail.review.files : null;
  return files === null || files.length === 0 ? null : <TabCount>{files.length}</TabCount>;
}

/** Whether a key is typed into something: a field takes its letters. */
const typing = (target: EventTarget) =>
  target instanceof Element &&
  target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])') !==
    null;

/**
 * The version heading a conversation's panel (`panelSubject`) and the versions its menu lists: the
 * panel's head, and the conversation, whose card of the change the panel shows on Changes steps
 * back, read this one answer.
 */
export function usePanelSubject({
  threadRef,
  chief,
  mate,
  addresses,
}: {
  readonly threadRef: ScopedThreadRef | null;
  readonly chief: boolean;
  readonly mate: PanelMate;
  readonly addresses: PanelConversation["app"]["addresses"];
}): { readonly subject: PanelSubject | null; readonly versions: PanelVersions } {
  const stored = useRightPanelStore((state) =>
    selectThreadRightPanelState(state.byThreadKey, threadRef),
  );
  const drafts = useMateDraftRows(chief ? undefined : mate.groupId, mate.projectId);
  const versions = panelVersions(drafts, addresses);
  const subject = chief
    ? null
    : panelSubject({
        chosen: stored.subject,
        site: stored.site,
        versions,
        addresses,
        draftsRead: drafts !== null,
        mate: mate.projectId ?? "",
      });
  return { subject, versions };
}

export function SidePanel({
  threadRef,
  chief,
  mate,
  may,
  conversation,
  mode,
  maximized,
  widthStorageKey,
  defaultWidth,
  controls,
  edgeControls,
}: {
  readonly threadRef: ScopedThreadRef;
  /** A Chief's conversation: its organization's overview and its shell, no app. */
  readonly chief: boolean;
  readonly mate: PanelMate;
  readonly may: PanelPageInput["may"];
  readonly conversation: PanelConversation;
  readonly mode: PreviewPanelMode;
  readonly maximized: boolean;
  readonly widthStorageKey?: string | undefined;
  readonly defaultWidth?: number | undefined;
  readonly controls?: FrameControls | undefined;
  readonly edgeControls?: ReactNode;
}) {
  const stored = useRightPanelStore((state) =>
    selectThreadRightPanelState(state.byThreadKey, threadRef),
  );
  const phone = useMediaQuery("max-sm");
  const { subject, versions } = usePanelSubject({
    threadRef,
    chief,
    mate,
    addresses: conversation.app.addresses,
  });
  const places = sidePanelPlaces(chief);
  const place = shownPlace(stored, places);
  const visit =
    stored.visit !== undefined &&
    panelVisits(stored.visit.kind, chief) &&
    visitDrawn(stored.visit.kind, may)
      ? stored.visit
      : undefined;
  const panel = useRightPanelStore.getState();

  // A visit gives the focus to its way back, and its way back gives it to what opened it.
  const opener = useRef<HTMLElement | null>(null);
  const frame = useRef<HTMLDivElement | null>(null);
  const visiting = visit?.kind;
  useLayoutEffect(() => {
    if (visiting === undefined) return;
    const active = document.activeElement;
    if (
      active instanceof HTMLElement &&
      active !== document.body &&
      frame.current?.contains(active) !== true
    )
      opener.current = active;
    frame.current?.querySelector<HTMLElement>("[data-panel-back]")?.focus({ preventScroll: true });
  }, [visiting]);
  const back = useCallback(() => {
    const leavesToChat = visit?.fromChat === true && phone;
    panel.back(threadRef);
    if (leavesToChat) panel.close(threadRef);
    const to = opener.current;
    opener.current = null;
    requestAnimationFrame(() => {
      if (to?.isConnected === true) to.focus({ preventScroll: true });
      else
        frame.current
          ?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"], [data-panel-back]')
          ?.focus({ preventScroll: true });
    });
  }, [panel, phone, threadRef, visit]);

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.defaultPrevented || event.nativeEvent.isComposing) return;
    if (event.metaKey || event.ctrlKey || event.altKey || typing(event.target)) return;
    if (event.key === "Escape" && visit !== undefined) {
      event.preventDefault();
      back();
      return;
    }
    if (event.key.length !== 1 || event.target instanceof HTMLIFrameElement) return;
    const lettered = placeOfLetter(event.key, places);
    if (lettered === null) return;
    event.preventDefault();
    panel.openPlace(threadRef, lettered);
  };

  // A visit comes from the side after the places; along the strip, from the side it lies on.
  const sequence: ReadonlyArray<string> = [...places, ...(visit === undefined ? [] : [visit.kind])];
  const order = (target: string) => sequence.indexOf(target);
  const pageKey = visit?.kind ?? place;
  const lastKey = useRef(pageKey);
  const direction: 1 | -1 = order(pageKey) >= order(lastKey.current) ? 1 : -1;
  useLayoutEffect(() => {
    lastKey.current = pageKey;
  }, [pageKey]);

  const input: PanelPageInput = { threadRef, mate, subject, versions, may };
  const head: FrameHead =
    visit === undefined
      ? {
          kind: "places",
          subject: chief ? null : (
            <SubjectMenu
              groupId={mate.groupId}
              onChoose={(chosen) => panel.choose(threadRef, chosenOf(chosen))}
              subject={subject}
              versions={versions}
            />
          ),
          place,
          ...(mate.groupId === undefined
            ? {}
            : subject?.kind === "draft"
              ? {
                  counts: {
                    changes: (
                      <DraftFilesCount
                        appId={mate.groupId}
                        key={subject.number}
                        number={subject.number}
                      />
                    ),
                  },
                }
              : subject?.kind === "main" || subject?.kind === "stage"
                ? // The merged app's Changes counts the changes that wait for a release.
                  { counts: { changes: <MergedChangesCount groupId={mate.groupId} /> } }
                : {}),
          onPlace: (next) => panel.openPlace(threadRef, next),
        }
      : {
          kind: "visit",
          visit: visit.kind,
          // Back always returns to the version and place under the visit, and names both.
          backTo:
            visit.fromChat === true && phone
              ? "Chat"
              : chief || subject === null
                ? PANEL_PLACE_WORDS[place]
                : `${backWords(subject)} · ${PANEL_PLACE_WORDS[place]}`,
          onBack: back,
        };
  const Page = PANEL_PAGES[visit?.kind ?? place];
  const appShown = !chief && visit === undefined && place === "app";
  return (
    <PanelConversationProvider value={conversation}>
      <div className="contents" onKeyDown={onKeyDown} ref={frame}>
        <SidePanelFrame
          controls={controls}
          defaultWidth={defaultWidth}
          edgeControls={edgeControls}
          head={head}
          mate={mate.name}
          maximized={maximized}
          mode={mode}
          pageDirection={direction}
          pageKey={pageKey}
          widthStorageKey={widthStorageKey}
        >
          {chief ? null : (
            // The open app keeps its page under every other page.
            <div className={appShown ? "flex min-h-0 flex-1 flex-col" : "hidden"}>
              <PANEL_PAGES.app {...input} />
            </div>
          )}
          {appShown || (chief && Page === PANEL_PAGES.app) ? null : <Page {...input} />}
        </SidePanelFrame>
      </div>
    </PanelConversationProvider>
  );
}
