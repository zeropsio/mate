import { WS_METHODS, type WsRpcGroup } from "@t3tools/contracts";
import type * as Rpc from "effect/rpc/Rpc";
import type * as RpcGroup from "effect/rpc/RpcGroup";

import type { RpcAdmit } from "../RpcUpdateAdmission.ts";
import type { Voice } from "./Voice.ts";

type VoiceRpcTag =
  | typeof WS_METHODS.subscribeVoice
  | typeof WS_METHODS.voiceSetKey
  | typeof WS_METHODS.voiceRemoveKey
  | typeof WS_METHODS.voiceSetSpeech
  | typeof WS_METHODS.voiceCallOpen
  | typeof WS_METHODS.voiceCallEnded
  | typeof WS_METHODS.subscribeVoiceCall;

type VoiceRpc = Extract<RpcGroup.Rpcs<typeof WsRpcGroup>, { readonly _tag: VoiceRpcTag }>;

type VoiceRpcHandlers = {
  readonly [Current in VoiceRpc as Rpc.Tag<Current>]: Rpc.ToHandlerFn<Current>;
};

/**
 * Voice's RPCs for one socket: whose the key is comes from the socket's own session, never from
 * the input.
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
    [WS_METHODS.voiceRemoveKey]: () => admit(WS_METHODS.voiceRemoveKey, voice.removeKey(subject)),
    [WS_METHODS.voiceSetSpeech]: (input) =>
      admit(WS_METHODS.voiceSetSpeech, voice.setSpeech(subject, input)),
    [WS_METHODS.voiceCallOpen]: (input) =>
      admit(WS_METHODS.voiceCallOpen, voice.openCall(subject, input)),
    [WS_METHODS.voiceCallEnded]: ({ callId, trace }) =>
      admit(WS_METHODS.voiceCallEnded, voice.callEnded(subject, callId, trace)),
    [WS_METHODS.subscribeVoiceCall]: ({ callId }) => voice.watchCall(subject, callId),
  }) satisfies VoiceRpcHandlers;
