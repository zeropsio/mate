/**
 * The rules the head of a call decides by, moved to where OpenAI's cache takes them. A model from
 * GPT-6.2 on reads `instructions` after the whole talk, so they are paid in full with every answer
 * (developers.openai.com/api/docs/guides/prompt-caching). As the first message of the head's own
 * conversation they are written once and read from the cache from then on.
 */

/** What stays in `instructions`: a head that never got its rules sends nothing by guess. */
const RULES_STAND = {
  cs: 'Tvoje pravidla pro tenhle hovor jsou celá v první zprávě téhle konverzace. Drž se jich do slova po celý hovor. Když tam nejsou, nevolej žádnou funkci a vrať jen "(nic)".',
  en: 'Your rules for this call stand whole in the first message of this conversation. Keep to them word for word for the whole call. If they are not there, call no function and return only "(nothing)".',
};

/** The door cuts one text at 4,000 characters; its mask may make a text a little longer. */
const PART_CHARS = 3_500;

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** The session without the head's rules, and the rules; a session that holds none stays as it is. */
export function takeRules(
  session: string,
  czech: boolean,
): { readonly session: string; readonly rules: string | null } {
  const built: unknown = JSON.parse(session);
  const delegation = isRecord(built) ? built.delegation : undefined;
  const responses = isRecord(delegation) ? delegation.responses : undefined;
  if (
    !isRecord(built) ||
    !isRecord(delegation) ||
    !isRecord(responses) ||
    typeof responses.instructions !== "string"
  )
    return { session, rules: null };
  return {
    session: JSON.stringify({
      ...built,
      delegation: {
        ...delegation,
        responses: { ...responses, instructions: RULES_STAND[czech ? "cs" : "en"] },
      },
    }),
    rules: responses.instructions,
  };
}

/** The rules as one message for the head: its parts, put together, are the rules to the letter. */
export function rulesItem(rules: string) {
  const content: { readonly type: "input_text"; readonly text: string }[] = [];
  for (let rest = rules; rest !== "";) {
    const line = rest.lastIndexOf("\n", PART_CHARS - 1) + 1;
    const end = rest.length <= PART_CHARS ? rest.length : line > 0 ? line : PART_CHARS;
    content.push({ type: "input_text", text: rest.slice(0, end) });
    rest = rest.slice(end);
  }
  return { type: "message", role: "developer", content };
}
