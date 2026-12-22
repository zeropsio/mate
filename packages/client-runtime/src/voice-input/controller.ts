/**
 * One dictation: press, speak, done, and the words land at the cursor of the text they were
 * dictated into. It never sends anything. A recording is kept until its text has arrived, so an
 * attempt that failed costs a press, not the speech.
 */
import type { VoiceRefusal } from "@t3tools/contracts";

import { type SpokenInsertion, spokenInsertion } from "./spokenText.ts";

export const VOICE_RECORDING_LIMIT_SECONDS = 5 * 60;

/** Why a dictation gave no text; its owner turns it into words. */
export type VoiceInputFailureCode =
  | VoiceRefusal
  /** The person or the browser does not let the page hear. */
  | "microphone-blocked"
  /** No microphone, or one another program holds. */
  | "microphone-failed"
  /** The Mate did not answer. */
  | "unreachable";

export class VoiceInputFailure extends Error {
  readonly code: VoiceInputFailureCode;
  constructor(code: VoiceInputFailureCode, options?: ErrorOptions) {
    super(code, options);
    this.name = "VoiceInputFailure";
    this.code = code;
  }
}

export type VoiceInputState =
  | { readonly phase: "idle" }
  | { readonly phase: "preparing" }
  | { readonly phase: "recording" }
  | { readonly phase: "writing" }
  | {
      readonly phase: "failed";
      readonly code: VoiceInputFailureCode;
      /** The recording is kept: trying again sends it, without speaking again. */
      readonly kept: boolean;
    };

/** The text a dictation goes into, as it stands now. */
export interface VoiceDraft {
  /** The one box and conversation it belongs to: words never land in another. */
  readonly owner: string;
  readonly text: string;
  readonly cursor: number;
}

export interface VoiceRecorder<Recording> {
  /** Resolves once it hears; fails with a {@link VoiceInputFailure}. */
  readonly start: (options: {
    readonly limitSeconds: number;
    /** It stopped by itself: the limit, or the system took the microphone. */
    readonly onEnded: () => void;
  }) => Promise<void>;
  /** Ends the recording and lets the microphone go; null when nothing was recorded. */
  readonly stop: () => Promise<Recording | null>;
  /** Lets the microphone go and forgets what was recorded, also while it is starting. */
  readonly discard: () => void;
}

export interface VoiceInputDependencies<Recording> {
  readonly recorder: VoiceRecorder<Recording>;
  /** The recording's text; fails with a {@link VoiceInputFailure}. */
  readonly transcribe: (recording: Recording) => Promise<string>;
  /** Null when the box takes no text now. */
  readonly readDraft: () => VoiceDraft | null;
  readonly insert: (at: number, spoken: SpokenInsertion) => void;
  readonly onChange: (state: VoiceInputState) => void;
}

/** A recording that holds nothing to write down: speaking again is the only way on. */
const NOTHING_TO_RESEND: ReadonlySet<VoiceInputFailureCode> = new Set([
  "nothing-heard",
  "language-unclear",
]);

const codeOf = (cause: unknown, otherwise: VoiceInputFailureCode): VoiceInputFailureCode =>
  cause instanceof VoiceInputFailure ? cause.code : otherwise;

/** The dictation that holds the microphone: a page has one, whatever boxes it draws. */
let listening: { readonly finish: () => Promise<void> } | null = null;

export class VoiceInputController<Recording> {
  private readonly deps: VoiceInputDependencies<Recording>;
  private current: VoiceInputState = { phase: "idle" };
  /** The run an answer belongs to; whatever comes back for an earlier one is dropped. */
  private run = 0;
  private owner: string | null = null;
  private kept: Recording | null = null;

  constructor(deps: VoiceInputDependencies<Recording>) {
    this.deps = deps;
  }

  get state(): VoiceInputState {
    return this.current;
  }

  /** Starts listening; anything kept from before is let go. */
  async start(): Promise<void> {
    if (this.current.phase !== "idle" && this.current.phase !== "failed") return;
    const draft = this.deps.readDraft();
    if (draft === null) return;
    const run = ++this.run;
    this.owner = draft.owner;
    this.kept = null;
    this.set({ phase: "preparing" });
    // Another box was listening: what was said there is written down there.
    if (listening !== null && listening !== this) await listening.finish();
    if (run !== this.run) return;
    listening = this;
    try {
      await this.deps.recorder.start({
        limitSeconds: VOICE_RECORDING_LIMIT_SECONDS,
        onEnded: () => {
          if (run === this.run) void this.finish();
        },
      });
    } catch (cause) {
      this.letGo();
      if (run === this.run) this.fail(codeOf(cause, "microphone-failed"));
      return;
    }
    if (run === this.run) this.set({ phase: "recording" });
  }

  /** Done speaking: writes it down and puts it at the cursor. */
  async finish(): Promise<void> {
    if (this.current.phase === "preparing") return this.cancel();
    if (this.current.phase !== "recording") return;
    const run = this.run;
    this.set({ phase: "writing" });
    const recording = await this.deps.recorder.stop().catch(() => null);
    this.letGo();
    if (run !== this.run) return;
    if (recording === null) return this.fail("nothing-heard");
    await this.write(recording);
  }

  /** Once more after a failure: the kept recording, or listening anew. */
  async retry(): Promise<void> {
    if (this.current.phase !== "failed") return;
    if (this.kept === null) return this.start();
    this.run += 1;
    this.set({ phase: "writing" });
    await this.write(this.kept);
  }

  /** Lets everything go: the microphone, the recording and an answer on its way. */
  cancel(): void {
    if (this.current.phase === "idle") return;
    this.run += 1;
    this.kept = null;
    this.owner = null;
    if (this.current.phase === "preparing" || this.current.phase === "recording") {
      this.deps.recorder.discard();
    }
    this.letGo();
    this.set({ phase: "idle" });
  }

  private async write(recording: Recording): Promise<void> {
    const run = this.run;
    this.kept = recording;
    let text: string;
    try {
      text = await this.deps.transcribe(recording);
    } catch (cause) {
      if (run === this.run) this.fail(codeOf(cause, "openai-failed"));
      return;
    }
    if (run !== this.run) return;
    const draft = this.deps.readDraft();
    if (draft === null || draft.owner !== this.owner) return this.cancel();
    // The cursor as it is now: what was typed meanwhile stays where it is.
    const spoken = spokenInsertion(draft.text, draft.cursor, text);
    if (spoken === undefined) return this.fail("nothing-heard");
    this.kept = null;
    this.owner = null;
    this.set({ phase: "idle" });
    this.deps.insert(draft.cursor, spoken);
  }

  private fail(code: VoiceInputFailureCode): void {
    if (NOTHING_TO_RESEND.has(code)) this.kept = null;
    this.set({ phase: "failed", code, kept: this.kept !== null });
  }

  private letGo(): void {
    if (listening === this) listening = null;
  }

  private set(state: VoiceInputState): void {
    this.current = state;
    this.deps.onChange(state);
  }
}
