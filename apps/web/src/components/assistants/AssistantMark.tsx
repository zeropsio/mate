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
 * letter. The name is what the assistant says of itself, so where trust is decided the host it
 * returns to stands beside it.
 */
export function AssistantMark({
  name,
  size,
}: {
  readonly name: string;
  readonly size?: React.ComponentProps<typeof LogoTile>["size"];
}) {
  const Logo = LOGOS.find(({ word }) => word.test(name))?.Logo;
  return (
    <LogoTile size={size}>
      {Logo === undefined ? (name.trim().charAt(0) || "?").toUpperCase() : <Logo />}
    </LogoTile>
  );
}
