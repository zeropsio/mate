import { describe, expect, it } from "vite-plus/test";

import { openDoor } from "./callDoor";
import { rulesItem, takeRules } from "./callRules";

const RULES = `${"Pošli jen to, co řekl.\n".repeat(400)}\n${"slovo ".repeat(1_500)}\nTENHLE HOVOR\nMluvíš s Petrem.`;
const SESSION = {
  model: "voice",
  instructions: "Jsi Nova.",
  delegation: {
    type: "responses",
    responses: { model: "head", instructions: RULES, tools: [{ name: "send" }] },
  },
};

describe("the head's rules", () => {
  // witness: apps/web/src/zerops/voice/call/callRules.ts | rules: responses.instructions, → rules: null,
  it("VCH-RULES-TAKEN: They are taken out of the session whole, and nothing else of it changes", () => {
    for (const czech of [true, false]) {
      const { session, rules } = takeRules(JSON.stringify(SESSION), czech);
      expect(rules).toBe(RULES);
      const left = JSON.parse(session);
      // Without them the head may call nothing.
      expect(left.delegation.responses.instructions).toMatch(
        czech ? /nevolej žádnou funkci.*"\(nic\)"/u : /call no function.*"\(nothing\)"/u,
      );
      left.delegation.responses.instructions = RULES;
      expect(left).toEqual(SESSION);
    }
    expect(takeRules("{}", true)).toEqual({ session: "{}", rules: null });
  });

  // witness: apps/web/src/zerops/voice/call/callRules.ts | const PART_CHARS = 3_500; → const PART_CHARS = 9_500;
  it("VCH-RULES-WHOLE: Through the call's door they reach the head to the letter, however long", () => {
    const sent: string[] = [];
    const wire = {
      readyState: "open",
      send: (raw: string) => sent.push(raw),
      addEventListener: () => undefined,
    };
    const door = openDoor({ createDataChannel: () => wire as unknown as RTCDataChannel });
    door.post({ type: "response.item.create", item: rulesItem(RULES) });
    const { item } = JSON.parse(sent[0]!);
    expect(item.role).toBe("developer");
    expect(item.content.map(({ text }: { readonly text: string }) => text).join("")).toBe(RULES);
  });
});
