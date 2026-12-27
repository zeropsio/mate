import {
  DEFAULT_VOICE_SOUND,
  type VoiceCallSessionInput,
  WS_METHODS,
  type WsRpcGroup,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import type * as Rpc from "effect/rpc/Rpc";
import type * as RpcGroup from "effect/rpc/RpcGroup";

import type { RpcAdmit } from "../RpcUpdateAdmission.ts";
import type { ServerSettingsService } from "../serverSettings.ts";
import { callSessionBody } from "./callPrompts.ts";

type VoiceRpc = Extract<
  RpcGroup.Rpcs<typeof WsRpcGroup>,
  { readonly _tag: typeof WS_METHODS.voiceCallSession }
>;

type VoiceRpcHandlers = {
  readonly [Current in VoiceRpc as Rpc.Tag<Current>]: Rpc.ToHandlerFn<Current>;
};

/** What a call with this Mate is to be, for HQ to open it with: its persona and its voice. */
export const callSession = (
  settings: Pick<ServerSettingsService["Service"], "getSettings">,
  { language, ...input }: VoiceCallSessionInput,
) =>
  settings.getSettings.pipe(
    Effect.map(({ persona, voiceSound }) => ({ persona, voiceSound })),
    // Settings that cannot be read never cost a call.
    Effect.orElseSucceed(() => ({ persona: undefined, voiceSound: undefined })),
    Effect.map(({ persona, voiceSound }) => ({
      session: JSON.stringify(
        callSessionBody({
          input,
          language,
          sound: voiceSound ?? DEFAULT_VOICE_SOUND,
          persona: persona?.instructions,
        }),
      ),
    })),
  );

/** Voice's one RPC: HQ opens the call and keeps its keys, the Mate says only who it is. */
export const registerVoiceRpc = ({
  settings,
  admit,
}: {
  readonly settings: ServerSettingsService["Service"];
  readonly admit: RpcAdmit;
}) =>
  ({
    [WS_METHODS.voiceCallSession]: (input) =>
      admit(WS_METHODS.voiceCallSession, callSession(settings, input)),
  }) satisfies VoiceRpcHandlers;
