/**
 * Dictation in a message box: press, speak, Done, and the words wait at the cursor. It never
 * sends. What was said belongs to the draft it was said into: with another conversation open, or a
 * question over the draft, or with the box gone, it is written down there all the same, by the Mate
 * it was said to.
 */
import {
  type SpokenInsertion,
  type VoiceDraft,
  VoiceInputController,
  VoiceInputFailure,
  type VoiceInputState,
} from "@t3tools/client-runtime/voice-input";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId } from "@t3tools/contracts";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import {
  composerTargetKey,
  type ComposerThreadTarget,
  readComposerDraftWords,
  useComposerDraftStore,
} from "~/composerDraftStore";
import { mateTintStyle } from "~/components/zerops/mateTint";
import { useMateSettingsLocation } from "~/components/settingsNext/mates/useMateSettingsLocation";
import { isElectron } from "~/env";
import { inShell } from "~/shell";
import { voiceEnvironment } from "~/state/voice";
import { useProjectServices } from "~/zerops/accountData";
import { useMateCommand } from "~/zerops/accountEnvironments";
import { useKnownMate } from "~/zerops/useZeropsMates";
import {
  type BrowserRecorder,
  createBrowserRecorder,
  type VoiceRecording,
} from "~/zerops/voice/browserRecorder";
import { dictationNames } from "~/zerops/voice/dictationNames";
import { useVoiceState, voiceRefusalOf } from "~/zerops/voice/useMateVoice";
import { voiceFailureLine } from "~/zerops/voice/voice.logic";

import { DictationEdge, type DictationEdgeHandle } from "./DictationEdge";
import { type ComposerDictation, DictationLine, DictationPresses } from "./DictationParts";
import { tintLanded } from "./landedTint";

const IDLE: VoiceInputState = { phase: "idle" };
const QUIET = { reportFailure: false, reportDefect: false } as const;

const base64Of = (sound: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener("load", () => {
      const url = String(reader.result);
      resolve(url.slice(url.indexOf(",") + 1));
    });
    reader.addEventListener("error", () => reject(new VoiceInputFailure("microphone-failed")));
    reader.readAsDataURL(sound);
  });

interface DictationBox {
  readonly environmentId: EnvironmentId;
  readonly target: ComposerThreadTarget;
  /** The question whose answer the field holds, in place of the draft. */
  readonly question: string | null;
  /** The field takes words now. */
  readonly open: boolean;
  /** Where the line over the box is drawn; the shell's room above it. */
  readonly lane: HTMLElement | null;
  /** The box's text and the cursor in it. */
  readonly read: () => { readonly text: string; readonly cursor: number };
  /** Puts words in the field at `at`. */
  readonly put: (at: number, words: string) => void;
  /** Words landed: the phone's folded box shows them whole. */
  readonly onLanded: () => void;
  /** Names the conversation knows, the likeliest first, and its messages, oldest first. */
  readonly names: () => {
    readonly known: ReadonlyArray<string | null | undefined>;
    readonly messages: ReadonlyArray<string>;
  };
}

/** What the running dictation was started in: its draft, and the Mate that writes it down. */
interface DictationStart {
  readonly owner: string;
  readonly environmentId: EnvironmentId;
  readonly names: () => ReadonlyArray<string>;
  readonly target: ComposerThreadTarget;
  readonly question: string | null;
}

export function useComposerDictation(box: DictationBox): ComposerDictation {
  const voice = useVoiceState(box.environmentId);
  const mate = useKnownMate(box.environmentId);
  const { services } = useProjectServices(mate?.projectId);
  const settings = useMateSettingsLocation(mate?.groupId, mate?.projectId);
  const navigate = useNavigate();
  // It holds its Mate's connection: with another Mate opened, the one spoken to still answers.
  const transcribe = useMateCommand(voiceEnvironment.transcribe, QUIET);
  const owner = `${composerTargetKey(box.target)} ${box.question ?? ""}`;
  const [state, setState] = useState<VoiceInputState>(IDLE);
  const [started, setStarted] = useState<DictationStart | null>(null);
  const edgeRef = useRef<DictationEdgeHandle>(null);
  const tintRef = useRef<HTMLDivElement>(null);

  const key = voice?.key ?? null;
  const offered = key?.mine === true;
  // What a press or an answer reads: the box as it is then.
  const now = { box, owner, started, transcribe, language: key?.language };
  const nowRef = useRef(now);
  useLayoutEffect(() => {
    nowRef.current = now;
  });

  /** The box is on the page. */
  const drawnRef = useRef(false);

  const [{ controller, recorder }] = useState(() => {
    const microphone: BrowserRecorder = createBrowserRecorder(() => edgeRef.current?.wake());
    /** The draft the words belong to while the field holds something else, or nothing. */
    const behind = (): DictationStart | null => {
      const { box: at, owner: atOwner, started: start } = nowRef.current;
      return start !== null && (!drawnRef.current || start.owner !== atOwner || !at.open)
        ? start
        : null;
    };
    const readDraft = (): VoiceDraft | null => {
      const start = behind();
      if (start === null) return { owner: nowRef.current.owner, ...nowRef.current.box.read() };
      // An answer to a question that has gone is nobody's.
      if (start.question !== null) return null;
      const text = readComposerDraftWords(start.target);
      return { owner: start.owner, text, cursor: text.length };
    };
    const insert = (at: number, spoken: SpokenInsertion) => {
      const start = behind();
      if (start !== null) {
        const text = readComposerDraftWords(start.target);
        useComposerDraftStore
          .getState()
          .setPrompt(start.target, text.slice(0, at) + spoken.insertion + text.slice(at));
        return;
      }
      const { put, onLanded } = nowRef.current.box;
      put(at, spoken.insertion);
      onLanded();
      const words = spoken.insertion.trim();
      // The editor draws its new words on the next frame and takes the cursor with them.
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          const layer = tintRef.current;
          const field = layer
            ?.closest("[data-chat-composer-main-surface]")
            ?.querySelector<HTMLElement>('[contenteditable="true"]');
          if (layer && field) tintLanded(field, layer, words, spoken.words.start);
        }),
      );
    };
    return {
      recorder: microphone,
      controller: new VoiceInputController<VoiceRecording>({
        recorder: {
          ...microphone,
          // A key from before languages were asked for: said before anybody speaks in vain.
          start: async (options) => {
            if (nowRef.current.language === undefined) throw new VoiceInputFailure("no-language");
            await microphone.start(options);
          },
        },
        transcribe: async ({ sound, type }) => {
          const { started: start, transcribe: send } = nowRef.current;
          if (start === null) throw new VoiceInputFailure("unreachable");
          const result = await send({
            environmentId: start.environmentId,
            input: { audio: await base64Of(sound), type, names: start.names() },
          });
          if (result._tag === "Success") return result.value.text;
          if (isAtomCommandInterrupted(result)) throw new VoiceInputFailure("unreachable");
          const cause = squashAtomCommandFailure(result);
          throw new VoiceInputFailure(voiceRefusalOf(cause) ?? "unreachable", { cause });
        },
        readDraft,
        insert,
        onChange: setState,
      }),
    };
  });
  // The page went elsewhere: what was said is written down in its draft, as below.
  useEffect(() => {
    drawnRef.current = true;
    return () => {
      drawnRef.current = false;
      if (controller.state.phase === "recording") void controller.finish();
      else if (controller.state.phase !== "writing") controller.cancel();
    };
  }, [controller]);

  const here = started === null || started.owner === owner;
  const running = state.phase !== "idle" && state.phase !== "failed";
  // The box went to something else while it listened: what was said is written down, and the
  // microphone is not left open where nothing shows it.
  const left = running && (!here || !box.open || !offered);
  useEffect(() => {
    if (left) void controller.finish();
  }, [controller, left]);

  const start = () => {
    const { environmentId, target, question, names } = box;
    const mine: DictationStart = {
      owner,
      environmentId,
      target,
      question,
      names: () => {
        const { known, messages } = names();
        return dictationNames({
          first: [mate?.name, mate?.project, ...known, ...(services ?? []).map(({ name }) => name)],
          messages,
        });
      },
    };
    nowRef.current = { ...nowRef.current, started: mine };
    setStarted(mine);
    void controller.start();
  };
  const shown = here ? state : IDLE;
  const failure =
    shown.phase === "failed"
      ? voiceFailureLine(shown.code, {
          mateName: mate?.name ?? "The agent",
          kept: shown.kept,
          appSettings:
            isElectron ||
            inShell() ||
            (navigator as { readonly standalone?: boolean }).standalone === true,
        })
      : null;
  const listening = shown.phase === "recording" && offered;
  return {
    running: here && running,
    placeholder: listening
      ? "Speak, then Done."
      : shown.phase === "writing"
        ? "Writing it down…"
        : null,
    presses: (thumb) =>
      offered && box.open ? (
        <DictationPresses
          phase={shown.phase}
          busy={!here && running}
          thumb={thumb}
          onStart={start}
          onDone={() => void controller.finish()}
          onCancel={() => controller.cancel()}
        />
      ) : null,
    edge: offered ? (
      <>
        {listening || shown.phase === "writing" ? (
          <DictationEdge ref={edgeRef} level={recorder.level} />
        ) : null}
        <div
          ref={tintRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={mate === undefined ? undefined : mateTintStyle(mate.tint)}
        />
        <span role="status" className="sr-only">
          {listening ? "Listening" : shown.phase === "writing" ? "Writing it down" : ""}
        </span>
      </>
    ) : null,
    line:
      failure === null || box.lane === null
        ? null
        : createPortal(
            <DictationLine
              failure={failure}
              onAgain={() => void controller.retry()}
              onSettings={
                settings === null
                  ? null
                  : () => {
                      controller.cancel();
                      void navigate({
                        ...settings,
                        search: { ...settings.search, sub: "voice" as const },
                      });
                    }
              }
            />,
            box.lane,
          ),
    dismiss: () => {
      if (controller.state.phase === "failed") controller.cancel();
    },
  };
}
