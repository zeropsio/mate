import { WS_METHODS, type WsRpcGroup } from "@t3tools/contracts";
import type * as Rpc from "effect/rpc/Rpc";
import type * as RpcGroup from "effect/rpc/RpcGroup";

import type { RpcAdmit } from "../RpcUpdateAdmission.ts";
import type { Voice } from "./Voice.ts";

type VoiceRpcTag =
  | typeof WS_METHODS.subscribeVoice
  | typeof WS_METHODS.voiceSetKey
  | typeof WS_METHODS.voiceRemoveKey
  | typeof WS_METHODS.voiceSetLanguage
  | typeof WS_METHODS.voiceTranscribe
  | typeof WS_METHODS.subscribeVoiceCall;

type VoiceRpc = Extract<RpcGroup.Rpcs<typeof WsRpcGroup>, { readonly _tag: VoiceRpcTag }>;

type VoiceRpcHandlers = {
  readonly [Current in VoiceRpc as Rpc.Tag<Current>]: Rpc.ToHandlerFn<Current>;
};

/**
 * Voice's RPCs for one socket: whose the key is comes from the socket's own session, never from
 * the input. A call is not admitted against an update: it holds no work, and an update ends it.
 */
export const registerVoiceRpc = ({
  voice,
  subject,
  admit,
}: {
  readonly voice: Voice["Service"];
  readonly subject: string;
  readonly admit: RpcAdmit;
}) =>
  ({
    [WS_METHODS.subscribeVoice]: () => voice.state(subject),
    [WS_METHODS.voiceSetKey]: (input) =>
      admit(WS_METHODS.voiceSetKey, voice.setKey(subject, input)),
    [WS_METHODS.voiceRemoveKey]: () => admit(WS_METHODS.voiceRemoveKey, voice.removeKey),
    [WS_METHODS.voiceSetLanguage]: (input) =>
      admit(WS_METHODS.voiceSetLanguage, voice.setLanguage(subject, input.language)),
    [WS_METHODS.voiceTranscribe]: (input) =>
      admit(WS_METHODS.voiceTranscribe, voice.transcribe(subject, input)),
    [WS_METHODS.subscribeVoiceCall]: (input) => voice.call(subject, input),
  }) satisfies VoiceRpcHandlers;
