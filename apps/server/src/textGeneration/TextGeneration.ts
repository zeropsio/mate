import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import type { ChatAttachment, ModelSelection } from "@t3tools/contracts";
import { TextGenerationError } from "@t3tools/contracts";

export interface ThreadTitleGenerationInput {
  cwd: string;
  message: string;
  /** Present when replacing an existing title from the current thread history. */
  previousTitle?: string | undefined;
  attachments?: ReadonlyArray<ChatAttachment> | undefined;
  /** What model and provider to use for generation. */
  modelSelection: ModelSelection;
}

export interface ThreadTitleGenerationResult {
  title: string;
  needsRefinement?: boolean | undefined;
}

/**
 * TextGeneration - what a provider instance generates as text: thread titles.
 */
export class TextGeneration extends Context.Service<
  TextGeneration,
  {
    /** Generate a concise thread title from a first message or thread history. */
    readonly generateThreadTitle: (
      input: ThreadTitleGenerationInput,
    ) => Effect.Effect<ThreadTitleGenerationResult, TextGenerationError>;
  }
>()("t3/textGeneration/TextGeneration") {}
