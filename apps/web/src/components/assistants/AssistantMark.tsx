import type * as React from "react";

import { ClaudeAI, GrokIcon, OpenAI } from "../Icons";
import { LogoTile } from "../ui/logo-tile";

/** The makers whose assistants people connect, by the word an assistant's own name holds. */
const LOGOS = [
  { word: /chatgpt|openai|codex/iu, Logo: OpenAI },
  { word: /claude/iu, Logo: ClaudeAI },
  { word: /grok/iu, Logo: GrokIcon },
] as const;

/**
 * A connected assistant (an AI app outside Mate) on its tile: its maker's logo, else its name's first
 * letter. The name is what the assistant says of itself: where its host does not back it
 * (`assistantNamed`), `backed` is false and no maker's logo is drawn, whatever words it holds.
 */
export function AssistantMark({
  name,
  size,
  backed = true,
}: {
  readonly name: string;
  readonly backed?: boolean;
  readonly size?: React.ComponentProps<typeof LogoTile>["size"];
}) {
  const Logo = backed ? LOGOS.find(({ word }) => word.test(name))?.Logo : undefined;
  return (
    <LogoTile size={size}>
      {Logo === undefined ? (name.trim().charAt(0) || "?").toUpperCase() : <Logo />}
    </LogoTile>
  );
}
