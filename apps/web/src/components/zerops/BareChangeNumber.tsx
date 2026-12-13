/**
 * Review doors for bare change numbers and the bold change verbs in a turn's answer.
 */
import { useAtomValue } from "@effect/atom-react";
import { shownHqAppChangesAtom } from "@t3tools/client-runtime/data";
import type { ScopedThreadRef, ServerProviderSkill } from "@t3tools/contracts";
import type { ZeropsOperationPullRequest } from "@t3tools/client-runtime/zerops/model";
import {
  Children,
  cloneElement,
  createContext,
  Fragment,
  isValidElement,
  type ReactNode,
  use,
  useMemo,
} from "react";

import { useMateOfEnvironment } from "~/zerops/accountEnvironments";
import type { ChangeVerb } from "~/zerops/flowVerbs";
import { ReplyOwnDraftsContext } from "./ZeropsChangeLinkChip";
import { useOpenReview } from "~/zerops/review";
import { useHqAppDetails } from "~/zerops/useHqAppDetail";
import { useKnownMate } from "~/zerops/useZeropsMates";
import { renderSkillInlineMarkdownChildren } from "../chat/SkillInlineText";
import { InlineButton } from "../ui/button";
import { ChangeToken } from "./ChangeToken";
import {
  changeActionOf,
  indexChangeNumbers,
  resolveChangeNumbers,
  turnChangeTarget,
} from "./BareChangeNumber.logic";
import { useMateRow } from "~/zerops/useMateRow";

interface ConversationChanges {
  readonly appId: string;
  readonly byNumber: ReturnType<typeof indexChangeNumbers>;
}

const ConversationChangesContext = createContext<ConversationChanges | null>(null);

/**
 * The last change the turn whose answer this is left for the person; none in
 * any other words, whose bold presses stay words.
 */
export const TurnChangeContext = createContext<ZeropsOperationPullRequest | null>(null);

/** One read per conversation; it does not hold or fetch application detail. */
function ConversationChangesProvider({
  threadRef,
  children,
}: {
  readonly threadRef: ScopedThreadRef;
  readonly children: ReactNode;
}) {
  const mate = useKnownMate(threadRef.environmentId);
  const location = useMateOfEnvironment(threadRef.environmentId);
  const mateProjectId = location?.projectId ?? mate?.projectId;
  const appId = useMateRow(mateProjectId).application?.id;
  const appIds = useMemo(() => (appId === undefined ? [] : [appId]), [appId]);
  const listed = useAtomValue(shownHqAppChangesAtom, (open) =>
    appId === undefined ? undefined : open[appId],
  );
  const detail = useHqAppDetails(appIds)[appId ?? ""];
  const recent = detail?.failure === null ? detail.changes : undefined;
  const byNumber = useMemo(() => indexChangeNumbers(listed, recent), [listed, recent]);
  const value = useMemo(
    () => (appId === undefined ? null : { appId, byNumber }),
    [appId, byNumber],
  );
  return <ConversationChangesContext value={value}>{children}</ConversationChangesContext>;
}

export function BareChangeNumbersProvider({
  threadRef,
  children,
}: {
  readonly threadRef: ScopedThreadRef | null;
  readonly children: ReactNode;
}) {
  return threadRef === null ? (
    children
  ) : (
    <ConversationChangesProvider threadRef={threadRef}>{children}</ConversationChangesProvider>
  );
}

function BareChangeText({
  text,
  skills,
}: {
  readonly text: string;
  readonly skills: ReadonlyArray<Pick<ServerProviderSkill, "name" | "displayName">>;
}) {
  const context = use(ConversationChangesContext);
  const own = use(ReplyOwnDraftsContext);
  const openReview = useOpenReview();
  if (context === null) return renderSkillInlineMarkdownChildren(text, skills);
  let offset = 0;
  return resolveChangeNumbers(text, context.appId, context.byNumber).map(({ text, target }) => {
    const start = offset;
    offset += text.length;
    return (
      <Fragment key={start}>
        {target === undefined ||
        // The reply's own Draft: its head carries the number, the words name it plainly.
        own.has(`${target.groupId}#${String(target.number)}`) ? (
          renderSkillInlineMarkdownChildren(text, skills)
        ) : (
          // A change's number is its token (`ChangeToken`), the face its card and side panel wear.
          <ChangeToken
            appId={target.groupId}
            data-markdown-copy={text}
            number={target.number}
            onClick={(press) => openReview(target, { from: press.currentTarget })}
          />
        )}
      </Fragment>
    );
  });
}

/** The press a Mate names in bold, bound to the change its turn left for the person. */
function ChangeActionButton({
  action,
  children,
}: {
  readonly action: ChangeVerb;
  readonly children: ReactNode;
}) {
  const context = use(ConversationChangesContext);
  const change = use(TurnChangeContext);
  const openReview = useOpenReview();
  if (context === null || change === null) return children;
  const target = turnChangeTarget(context.appId, context.byNumber, change, action);
  if (target === undefined) return children;
  return (
    <InlineButton onClick={(press) => openReview(target, { from: press.currentTarget })}>
      {children}
    </InlineButton>
  );
}

/** The words of markdown children, as a block reads them. */
const textOf = (children: ReactNode): string =>
  Children.toArray(children)
    .map((child) =>
      typeof child === "string" || typeof child === "number"
        ? String(child)
        : isValidElement<{ children?: ReactNode }>(child)
          ? textOf(child.props.children)
          : "",
    )
    .join("");

function linkChanges(
  children: ReactNode,
  skills: ReadonlyArray<Pick<ServerProviderSkill, "name" | "displayName">>,
): ReactNode {
  return Children.map(children, (child) => {
    if (typeof child === "string")
      return child.includes("#") ? <BareChangeText text={child} skills={skills} /> : child;
    if (!isValidElement<{ children?: ReactNode; node?: { tagName?: string } }>(child)) return child;
    // Custom markdown components replace the intrinsic type; the hast node names the tag.
    const tag = typeof child.type === "string" ? child.type : child.props.node?.tagName;
    if (tag === "code" || tag === "a" || !("children" in child.props)) return child;
    const action = tag === "strong" ? changeActionOf(textOf(child.props.children)) : undefined;
    if (action !== undefined)
      return <ChangeActionButton action={action}>{child}</ChangeActionButton>;
    return cloneElement(child, undefined, linkChanges(child.props.children, skills));
  });
}

/**
 * Markdown children with known bare change numbers linked outside code and existing links, and
 * their bold presses bound to the change of the turn they answer.
 */
export function renderBareChangeNumbers(
  children: ReactNode,
  enabled: boolean,
  skills: ReadonlyArray<Pick<ServerProviderSkill, "name" | "displayName">> = [],
): ReactNode {
  if (!enabled) return children;
  return linkChanges(children, skills);
}
