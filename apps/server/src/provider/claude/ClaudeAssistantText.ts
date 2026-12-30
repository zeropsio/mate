import type { SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import * as Effect from "effect/Effect";
import {
  PROVIDER,
  type AssistantTextBlockState,
  type ClaudeSessionContext,
  type ClaudeTurnState,
  type ClaudeAdapterKit,
  asRuntimeItemId,
  nativeProviderRefs,
} from "./ClaudeSessionState.ts";
import {
  isClaudePlaceholder,
  extractAssistantTextBlocks,
  extractAssistantThinkingBlocks,
} from "./ClaudeSdkMessages.ts";

const isPlaceholderBlock = (block: AssistantTextBlockState) =>
  !block.emittedTextDelta && isClaudePlaceholder(block.heldText || block.fallbackText);

export const placeholderOnly = (turn: ClaudeTurnState) => {
  const blocks = turn.assistantTextBlockOrder;
  return (
    turn.summarised === undefined &&
    (!turn.synthetic || turn.messageTaken) &&
    blocks.length > 0 &&
    blocks.every(isPlaceholderBlock)
  );
};

/** The Mate's streamed reply and thinking, block by block. */
export const makeClaudeAssistantText = (kit: ClaudeAdapterKit) => {
  const { randomUUIDv4, makeEventStamp, offerRuntimeEvent } = kit;

  const ensureAssistantTextBlock = Effect.fn("ensureAssistantTextBlock")(function* (
    context: ClaudeSessionContext,
    blockIndex: number,
    options?: {
      readonly fallbackText?: string;
      readonly streamClosed?: boolean;
    },
  ) {
    const turnState = context.turnState;
    if (!turnState) {
      return undefined;
    }

    const existing = turnState.assistantTextBlocks.get(blockIndex);
    if (existing && existing.responseId === turnState.responseId && !existing.completionEmitted) {
      if (existing.fallbackText.length === 0 && options?.fallbackText) {
        existing.fallbackText = options.fallbackText;
      }
      if (options?.streamClosed) {
        existing.streamClosed = true;
      }
      return { blockIndex, block: existing };
    }

    const block: AssistantTextBlockState = {
      responseId: turnState.responseId,
      itemId: yield* randomUUIDv4,
      blockIndex,
      emittedTextDelta: false,
      fallbackText: options?.fallbackText ?? "",
      streamClosed: options?.streamClosed ?? false,
      completionEmitted: false,
      heldText: "",
    };
    turnState.assistantTextBlocks.set(blockIndex, block);
    turnState.assistantTextBlockOrder.push(block);
    return { blockIndex, block };
  });

  const createSyntheticAssistantTextBlock = Effect.fn("createSyntheticAssistantTextBlock")(
    function* (context: ClaudeSessionContext, fallbackText: string) {
      const turnState = context.turnState;
      if (!turnState) {
        return undefined;
      }

      const blockIndex = turnState.nextSyntheticAssistantBlockIndex;
      turnState.nextSyntheticAssistantBlockIndex -= 1;
      return yield* ensureAssistantTextBlock(context, blockIndex, {
        fallbackText,
        streamClosed: true,
      });
    },
  );

  const completeAssistantTextBlock = Effect.fn("completeAssistantTextBlock")(function* (
    context: ClaudeSessionContext,
    block: AssistantTextBlockState,
    options?: {
      readonly force?: boolean;
      readonly rawMethod?: string;
      readonly rawPayload?: unknown;
    },
  ) {
    const turnState = context.turnState;
    if (!turnState || block.completionEmitted) {
      return;
    }

    if (!options?.force && !block.streamClosed) {
      return;
    }

    if (isPlaceholderBlock(block)) {
      block.completionEmitted = true;
      if (turnState.assistantTextBlocks.get(block.blockIndex) === block) {
        turnState.assistantTextBlocks.delete(block.blockIndex);
      }
      return;
    }
    if (!block.emittedTextDelta && block.heldText) block.fallbackText = block.heldText;

    if (!block.emittedTextDelta && block.fallbackText.length > 0) {
      const deltaStamp = yield* makeEventStamp();
      yield* offerRuntimeEvent({
        type: "content.delta",
        eventId: deltaStamp.eventId,
        provider: PROVIDER,
        createdAt: deltaStamp.createdAt,
        threadId: context.session.threadId,
        turnId: turnState.turnId,
        itemId: asRuntimeItemId(block.itemId),
        payload: {
          streamKind: "assistant_text",
          delta: block.fallbackText,
        },
        providerRefs: nativeProviderRefs(context),
        ...(options?.rawMethod || options?.rawPayload
          ? {
              raw: {
                source: "claude.sdk.message" as const,
                ...(options.rawMethod ? { method: options.rawMethod } : {}),
                payload: options?.rawPayload,
              },
            }
          : {}),
      });
    }

    block.completionEmitted = true;
    if (turnState.assistantTextBlocks.get(block.blockIndex) === block) {
      turnState.assistantTextBlocks.delete(block.blockIndex);
    }

    const stamp = yield* makeEventStamp();
    yield* offerRuntimeEvent({
      type: "item.completed",
      eventId: stamp.eventId,
      provider: PROVIDER,
      createdAt: stamp.createdAt,
      itemId: asRuntimeItemId(block.itemId),
      threadId: context.session.threadId,
      turnId: turnState.turnId,
      payload: {
        itemType: "assistant_message",
        status: "completed",
        title: "Assistant message",
        ...(block.fallbackText.length > 0 ? { detail: block.fallbackText } : {}),
      },
      providerRefs: nativeProviderRefs(context),
      ...(options?.rawMethod || options?.rawPayload
        ? {
            raw: {
              source: "claude.sdk.message" as const,
              ...(options.rawMethod ? { method: options.rawMethod } : {}),
              payload: options?.rawPayload,
            },
          }
        : {}),
    });
  });

  const backfillAssistantTextBlocksFromSnapshot = Effect.fn(
    "backfillAssistantTextBlocksFromSnapshot",
  )(function* (context: ClaudeSessionContext, message: SDKMessage) {
    const turnState = context.turnState;
    if (!turnState || message.type !== "assistant") return;

    const texts = extractAssistantTextBlocks(message);
    if (texts.length === 0) return;

    const responseId = message.message.id ?? message.uuid;
    const blocks = turnState.assistantTextBlockOrder.filter(
      (block) => block.responseId === undefined || block.responseId === responseId,
    );
    for (const [position, text] of texts.entries()) {
      const block =
        blocks[position] ?? (yield* createSyntheticAssistantTextBlock(context, text))?.block;
      if (!block) continue;
      block.responseId = responseId;
      if (!block.fallbackText) block.fallbackText = text;
      if (block.streamClosed && !block.completionEmitted) {
        yield* completeAssistantTextBlock(context, block, {
          rawMethod: "claude/assistant",
          rawPayload: message,
        });
      }
    }
  });

  const emitReasoningSummaryDelta = Effect.fn("emitReasoningSummaryDelta")(function* (
    context: ClaudeSessionContext,
    input: {
      readonly delta: string;
      readonly contentIndex?: number;
      readonly rawMethod: string;
      readonly rawPayload: SDKMessage;
    },
  ) {
    const turnState = context.turnState;
    if (!turnState || input.delta.length === 0) {
      return;
    }
    turnState.emittedThinkingText = true;
    const stamp = yield* makeEventStamp();
    yield* offerRuntimeEvent({
      type: "content.delta",
      eventId: stamp.eventId,
      provider: PROVIDER,
      createdAt: stamp.createdAt,
      threadId: context.session.threadId,
      turnId: turnState.turnId,
      payload: {
        streamKind: "reasoning_summary_text",
        delta: input.delta,
        ...(input.contentIndex !== undefined ? { contentIndex: input.contentIndex } : {}),
      },
      providerRefs: nativeProviderRefs(context),
      raw: {
        source: "claude.sdk.message",
        method: input.rawMethod,
        payload: input.rawPayload,
      },
    });
  });

  const backfillThinkingFromSnapshot = Effect.fn("backfillThinkingFromSnapshot")(function* (
    context: ClaudeSessionContext,
    message: SDKMessage,
  ) {
    const turnState = context.turnState;
    if (!turnState || message.type !== "assistant") {
      return;
    }
    const snapshotId = message.uuid;
    const alreadyEmitted =
      turnState.emittedThinkingText || turnState.thinkingSnapshotIds.has(snapshotId);
    turnState.thinkingSnapshotIds.add(snapshotId);
    turnState.emittedThinkingText = false;
    if (alreadyEmitted) {
      return;
    }

    for (const [index, delta] of extractAssistantThinkingBlocks(message).entries()) {
      yield* emitReasoningSummaryDelta(context, {
        delta,
        contentIndex: index,
        rawMethod: "claude/assistant/thinking",
        rawPayload: message,
      });
    }
    turnState.emittedThinkingText = false;
  });

  return {
    ensureAssistantTextBlock,
    completeAssistantTextBlock,
    backfillAssistantTextBlocksFromSnapshot,
    emitReasoningSummaryDelta,
    backfillThinkingFromSnapshot,
  };
};

export type ClaudeAssistantText = ReturnType<typeof makeClaudeAssistantText>;
