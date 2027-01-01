import { FoldButton } from "~/components/ui/opens";
import type { ServerProviderSkill } from "@t3tools/contracts";
import { Fragment, memo, use, type ReactNode } from "react";
import { ReviewCommentDiff } from "./ReviewCommentDiff";
import ChatMarkdown, { MESSAGE_HEADING_LEVEL } from "../ChatMarkdown";
import { Card } from "../ui/card";
import { TerminalContextInlineChip } from "./TerminalContextInlineChip";
import { pointedPlace } from "../zerops/designs/panel/designPointing";
import { PointedThing } from "../zerops/designs/panel/PointedThing";
import { useDesignReveal } from "../zerops/designs/panel/designReveal";
import { useTurnThread } from "../zerops/designs/app/turnThread";
import type { ParsedTerminalContextEntry } from "~/lib/terminalContext";
import { cn } from "~/lib/utils";
import {
  buildInlineTerminalContextText,
  formatInlineTerminalContextLabel,
  textContainsInlineTerminalContextLabels,
} from "./userMessageTerminalContexts";
import { SkillInlineText } from "./SkillInlineText";
import { MateMentionsContext } from "./MateMentionChip";
import { FOLD_FADE_MASK, FOLD_HEIGHT, foldsLikeAMessage } from "./messageFold";
import { TimelineRowCtx } from "./timelineContext";
import { useKeptOpen } from "./keptOpens";
import { formatWorkspaceRelativePath } from "../../filePathDisplay";
import {
  formatReviewCommentFence,
  parseReviewCommentMessageSegments,
  type ReviewCommentContext,
} from "../../reviewCommentContext";

const UserMessageTerminalContextInlineLabel = memo(
  function UserMessageTerminalContextInlineLabel(props: { context: ParsedTerminalContextEntry }) {
    // A design's chip opens its design and shows what it pointed at.
    // On a colleague's Mate a design opens in the person's own, or the chip stands as it is.
    const place = pointedPlace(props.context);
    const tooltipText =
      props.context.body.length > 0
        ? `${props.context.header}\n${props.context.body}`
        : props.context.header;

    return (
      <TerminalContextInlineChip
        label={props.context.header}
        tooltipText={tooltipText}
        kind={props.context.kind}
        {...(place === null ? {} : { onPress: () => useDesignReveal.getState().show(place) })}
      />
    );
  },
);

export const CollapsibleUserMessageBody = memo(function CollapsibleUserMessageBody(props: {
  text: string;
  terminalContexts: ParsedTerminalContextEntry[];
  skills: ReadonlyArray<Pick<ServerProviderSkill, "name" | "displayName">>;
  markdownCwd: string | undefined;
  footer?: ReactNode;
  /** Which of its row's bodies it is: shown whole, it stays so while the conversation is kept. */
  part?: string;
}) {
  const [expanded, setExpanded] = useKeptOpen(`full:${props.part ?? ""}`, false);
  const hasVisibleBody = props.text.trim().length > 0 || props.terminalContexts.length > 0;
  // The person's words fold as the Mate's do in its run's chat: one rule for both.
  const canCollapse = hasVisibleBody && foldsLikeAMessage(props.text);
  const isCollapsed = canCollapse && !expanded;

  return (
    <div>
      {hasVisibleBody ? (
        <div
          className={cn("relative", isCollapsed && [FOLD_HEIGHT, "overflow-hidden"])}
          data-user-message-body="true"
          data-user-message-collapsed={isCollapsed ? "true" : "false"}
          data-user-message-collapsible={canCollapse ? "true" : "false"}
          data-user-message-fade={isCollapsed ? "true" : "false"}
          style={
            isCollapsed
              ? {
                  WebkitMaskImage: FOLD_FADE_MASK,
                  maskImage: FOLD_FADE_MASK,
                }
              : undefined
          }
        >
          <UserMessageBody
            text={props.text}
            terminalContexts={props.terminalContexts}
            skills={props.skills}
            markdownCwd={props.markdownCwd}
          />
        </div>
      ) : null}
      {canCollapse || props.footer ? (
        <div
          className={cn(
            "mt-1.5 flex items-center gap-2",
            canCollapse && props.footer ? "justify-between" : "justify-end",
          )}
          data-user-message-footer="true"
        >
          {canCollapse ? (
            <FoldButton
              type="button"
              size="sm"
              aria-expanded={expanded}
              onClick={() => setExpanded(!expanded)}
            >
              {expanded ? "Show less" : "Show full message"}
            </FoldButton>
          ) : null}
          {props.footer ? (
            <div className="ml-auto flex items-center gap-2">{props.footer}</div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
});

interface UserMessageBodyProps {
  text: string;
  terminalContexts: ParsedTerminalContextEntry[];
  skills: ReadonlyArray<Pick<ServerProviderSkill, "name" | "displayName">>;
  markdownCwd: string | undefined;
}

/**
 * A person's words: each `@Name` of one of their other Mates draws as that Mate. What they pointed
 * at on a design's canvas (a design's context named nowhere in the words) stands on top, larger.
 */
export const UserMessageBody = memo(function UserMessageBody(props: UserMessageBodyProps) {
  const { mateMentions } = use(TimelineRowCtx);
  const pointed = props.terminalContexts.filter(
    (context) =>
      context.kind === "design" && !props.text.includes(formatInlineTerminalContextLabel(context)),
  );
  const named = props.terminalContexts.filter((context) => !pointed.includes(context));
  return (
    <MateMentionsContext value={mateMentions ?? null}>
      {pointed.length === 0 ? null : (
        <div className="mb-2 flex flex-wrap gap-3" data-user-message-pointed="">
          {pointed.map((context) => (
            <SentPointedThing context={context} key={context.header} />
          ))}
        </div>
      )}
      <UserMessageWords {...props} terminalContexts={named} />
    </MateMentionsContext>
  );
});

/** One thing a sent message pointed at, as its design stands now; pressed, it shows on the canvas. */
function SentPointedThing({ context }: { readonly context: ParsedTerminalContextEntry }) {
  const environmentId = useTurnThread()?.environmentId ?? null;
  const place = pointedPlace(context);
  return (
    <PointedThing
      body={context.body}
      environmentId={environmentId}
      label={context.header}
      {...(place === null ? {} : { onOpen: () => useDesignReveal.getState().show(place) })}
    />
  );
}

function UserMessageWords(props: UserMessageBodyProps) {
  const ctx = use(TimelineRowCtx);
  const renderInlineMarkdownSegment = (text: string, key: string) => {
    const leadingWhitespace = /^\s+/.exec(text)?.[0] ?? "";
    const textWithoutLeadingWhitespace = text.slice(leadingWhitespace.length);
    const trailingWhitespace = /\s+$/.exec(textWithoutLeadingWhitespace)?.[0] ?? "";
    const content = textWithoutLeadingWhitespace.slice(
      0,
      textWithoutLeadingWhitespace.length - trailingWhitespace.length,
    );

    return (
      <Fragment key={key}>
        {leadingWhitespace ? <span aria-hidden="true">{leadingWhitespace}</span> : null}
        {content ? (
          <ChatMarkdown
            text={content}
            cwd={props.markdownCwd}
            AgentCard={null}
            threadRef={ctx.threadRef ?? undefined}
            skills={props.skills}
            className="text-message-foreground"
            variant="person"
            lineBreaks
            parseRawHtml={false}
            headingLevelOffset={MESSAGE_HEADING_LEVEL}
          />
        ) : null}
        {trailingWhitespace ? <span aria-hidden="true">{trailingWhitespace}</span> : null}
      </Fragment>
    );
  };

  const reviewCommentSegments = parseReviewCommentMessageSegments(props.text);
  if (reviewCommentSegments.some((segment) => segment.kind === "review-comment")) {
    return (
      <div className="space-y-3 text-message-foreground">
        {reviewCommentSegments.map((segment) =>
          segment.kind === "text" ? (
            segment.text.trim().length > 0 ? (
              <div key={segment.id} className="wrap-break-word">
                <ChatMarkdown
                  text={segment.text.trim()}
                  cwd={props.markdownCwd}
                  AgentCard={null}
                  threadRef={ctx.threadRef ?? undefined}
                  skills={props.skills}
                  className="text-message-foreground"
                  variant="person"
                  lineBreaks
                  parseRawHtml={false}
                  headingLevelOffset={MESSAGE_HEADING_LEVEL}
                />
              </div>
            ) : null
          ) : (
            <UserMessageReviewCommentCard key={segment.comment.id} comment={segment.comment} />
          ),
        )}
      </div>
    );
  }

  if (props.terminalContexts.length > 0) {
    const hasEmbeddedInlineLabels = textContainsInlineTerminalContextLabels(
      props.text,
      props.terminalContexts,
    );
    const inlinePrefix = buildInlineTerminalContextText(props.terminalContexts);
    const inlineNodes: ReactNode[] = [];

    if (hasEmbeddedInlineLabels) {
      let cursor = 0;

      for (const context of props.terminalContexts) {
        const label = formatInlineTerminalContextLabel(context);
        const matchIndex = props.text.indexOf(label, cursor);
        if (matchIndex === -1) {
          inlineNodes.length = 0;
          break;
        }
        if (matchIndex > cursor) {
          inlineNodes.push(
            renderInlineMarkdownSegment(
              props.text.slice(cursor, matchIndex),
              `user-terminal-context-inline-before:${context.header}:${cursor}`,
            ),
          );
        }
        inlineNodes.push(
          <UserMessageTerminalContextInlineLabel
            key={`user-terminal-context-inline:${context.header}`}
            context={context}
          />,
        );
        cursor = matchIndex + label.length;
      }

      if (inlineNodes.length > 0) {
        if (cursor < props.text.length) {
          inlineNodes.push(
            renderInlineMarkdownSegment(
              props.text.slice(cursor),
              `user-message-terminal-context-inline-rest:${cursor}`,
            ),
          );
        }

        return (
          <div className="whitespace-pre-wrap wrap-break-word text-message-foreground text-body leading-relaxed">
            {inlineNodes}
          </div>
        );
      }
    }

    for (const context of props.terminalContexts) {
      inlineNodes.push(
        <UserMessageTerminalContextInlineLabel
          key={`user-terminal-context-inline:${context.header}`}
          context={context}
        />,
      );
      inlineNodes.push(
        <span key={`user-terminal-context-inline-space:${context.header}`} aria-hidden="true">
          {" "}
        </span>,
      );
    }

    if (props.text.length > 0) {
      inlineNodes.push(
        <ChatMarkdown
          key="user-message-terminal-context-inline-text"
          text={props.text}
          cwd={props.markdownCwd}
          AgentCard={null}
          threadRef={ctx.threadRef ?? undefined}
          skills={props.skills}
          className="text-message-foreground"
          variant="person"
          lineBreaks
          parseRawHtml={false}
          headingLevelOffset={MESSAGE_HEADING_LEVEL}
        />,
      );
    } else if (inlinePrefix.length === 0) {
      return null;
    }

    return (
      <div className="whitespace-pre-wrap wrap-break-word text-message-foreground text-body leading-relaxed">
        {inlineNodes}
      </div>
    );
  }

  if (props.text.length === 0) {
    return null;
  }

  return (
    <ChatMarkdown
      text={props.text}
      cwd={props.markdownCwd}
      AgentCard={null}
      threadRef={ctx.threadRef ?? undefined}
      skills={props.skills}
      className="text-message-foreground"
      variant="person"
      lineBreaks
      parseRawHtml={false}
      headingLevelOffset={MESSAGE_HEADING_LEVEL}
    />
  );
}

function UserMessageReviewCommentCard({ comment }: { comment: ReviewCommentContext }) {
  const ctx = use(TimelineRowCtx);
  const fenceLanguage = comment.fenceLanguage ?? "diff";

  return (
    <Card size="sm" variant="flat">
      <div className="space-y-1">
        <div className="text-message-foreground text-caption font-medium">
          {formatWorkspaceRelativePath(comment.filePath, ctx.workspaceRoot)}
        </div>
        <div className="text-secondary-label text-2xs">
          {comment.sectionTitle} · {comment.rangeLabel}
        </div>
      </div>
      {comment.text.length > 0 && (
        <div className="whitespace-pre-wrap wrap-break-word text-body">
          <SkillInlineText text={comment.text} skills={ctx.skills} />
        </div>
      )}
      {fenceLanguage !== "diff" && comment.diff.trim().length > 0 && (
        <ChatMarkdown
          text={formatReviewCommentFence(fenceLanguage, comment.diff)}
          cwd={ctx.markdownCwd}
          AgentCard={null}
          threadRef={ctx.threadRef ?? undefined}
          skills={ctx.skills}
          className="text-message-foreground"
        />
      )}
      {fenceLanguage === "diff" && comment.diff.trim().length > 0 && (
        <ReviewCommentDiff comment={comment} theme={ctx.resolvedTheme} />
      )}
    </Card>
  );
}
