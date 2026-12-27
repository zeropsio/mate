/**
 * Shell commands as a runtime hands them on.
 *
 * @module shellCommand
 */

/**
 * A shell a runtime runs a command through — `/usr/bin/zsh -lc "…"`,
 * `bash -c '…'`, `sh -c …` — its last flag the one that hands it the command.
 */
const SHELL_CALL = /^(?:\S*\/)?(?:ba|z|da|k)?sh((?:\s+-[A-Za-z]+)+)\s+(\S[\s\S]*)$/u;

/**
 * The first word of what a shell was handed, as the shell reads it: quoted,
 * its quotes gone — `'…'` literal, `"…"` with its `\"` undone (how the
 * runtime writes a command's arguments out), a `\` escaping what follows —
 * up to the first space outside them, and where it ended. Null for a word
 * that never closes.
 */
function firstShellWord(text: string): { readonly word: string; readonly end: number } | null {
  let word = "";
  let index = 0;
  while (index < text.length && !/\s/u.test(text[index]!)) {
    const character = text[index]!;
    if (character === "'") {
      const close = text.indexOf("'", index + 1);
      if (close < 0) return null;
      word += text.slice(index + 1, close);
      index = close + 1;
    } else if (character === '"') {
      let cursor = index + 1;
      let quoted = "";
      while (cursor < text.length && text[cursor] !== '"') {
        if (text[cursor] === "\\" && text[cursor + 1] === '"') {
          quoted += '"';
          cursor += 2;
        } else {
          quoted += text[cursor];
          cursor += 1;
        }
      }
      if (cursor >= text.length) return null;
      word += quoted;
      index = cursor + 1;
    } else if (character === "\\" && index + 1 < text.length) {
      word += text[index + 1];
      index += 2;
    } else {
      word += character;
      index += 1;
    }
  }
  return { word, end: index };
}

/**
 * A command as the shell it ran through got it: Codex runs every command as
 * `/usr/bin/zsh -lc "…"` and says nothing of it, so the command a person
 * reads is the one inside, unquoted. Only when that is the shell's whole
 * argument: whatever follows it — a pipe, a fallback, a second command — is
 * the command too, and the call stands as it is.
 */
export function unwrapShell(command: string): string {
  const match = SHELL_CALL.exec(command.trim());
  if (match === null) return command;
  const lastFlag = match[1]!.trim().split(/\s+/u).at(-1) ?? "";
  if (!lastFlag.includes("c")) return command;
  const handed = firstShellWord(match[2]!);
  if (handed === null || handed.word.trim().length === 0) return command;
  return match[2]!.slice(handed.end).trim().length === 0 ? handed.word : command;
}
