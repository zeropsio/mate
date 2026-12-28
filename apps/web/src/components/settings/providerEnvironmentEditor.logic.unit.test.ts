import {
  DEFAULT_SERVER_SETTINGS,
  ProviderDriverKind,
  type ProviderInstanceEnvironmentVariable,
  ProviderInstanceId,
} from "@t3tools/contracts";
import { applyServerSettingsWrite } from "@t3tools/shared/serverSettingsEdits";
import { OPENCODE_KEY_PROVIDERS } from "@t3tools/shared/openCodeKeyProviders";
import * as Result from "effect/Result";
import { expect, it } from "vite-plus/test";

import { environmentBesideKeys } from "./openCodeKeys.logic";
import type { EnvironmentDraftRow } from "./providerEnvironment.logic";
import {
  type EnvironmentDoor,
  type EnvironmentSaved,
  makeEnvironmentEditor,
} from "./providerEnvironmentEditor.logic";
import type { AgentChange } from "./providerInstanceChange.logic";

type Variable = ProviderInstanceEnvironmentVariable;
const secret = (name: string, value: string): Variable => ({ name, value, sensitive: true });
const plain = (name: string, value: string): Variable => ({ name, value, sensitive: false });

/** A Mate's stored variables behind the real write, and an editor whose saves wait for the test. */
function rig(first: ReadonlyArray<Variable>, agent = "claudeAgent") {
  const instanceId = ProviderInstanceId.make(agent);
  const driver = ProviderDriverKind.make(agent);
  let environment = first;
  const stored = () =>
    environmentBesideKeys(instanceId, {
      driver,
      environment: environment.map((variable) =>
        variable.sensitive && variable.value !== ""
          ? { ...variable, value: "", valueRedacted: true }
          : variable,
      ),
    });
  const write = (change: AgentChange): string | null => {
    const result = applyServerSettingsWrite(
      {
        ...DEFAULT_SERVER_SETTINGS,
        providerInstances: { [instanceId]: { driver, environment } },
      },
      { providerInstance: { kind: "change", instanceId, driver, change } },
    );
    if (Result.isFailure(result)) return result.failure.detail;
    environment = result.success.providerInstances[instanceId]?.environment ?? [];
    return null;
  };
  const asked: Array<{ change: AgentChange; answer: (saved: EnvironmentSaved) => void }> = [];
  const unseen: Array<string> = [];
  let reads = 0;
  const door: EnvironmentDoor = {
    save: (change) => new Promise((answer) => asked.push({ change, answer })),
    // The first read goes the way of the save it follows: no answer either.
    read: () => Promise.resolve((reads += 1) === 1 ? null : stored()),
    pause: () => Promise.resolve(),
    refusedUnseen: (reason) => unseen.push(reason),
  };
  const editor = makeEnvironmentEditor(stored());
  const settled = async () => {
    for (let turn = 0; turn < 20; turn += 1) await Promise.resolve();
  };
  const next = () => {
    const save = asked.shift();
    if (save === undefined) throw new Error("no save was sent");
    return save;
  };
  return {
    editor,
    door,
    asked,
    unseen,
    take: next,
    stored,
    settled,
    values: () => Object.fromEntries(environment.map(({ name, value }) => [name, value])),
    /** Another tab's write. */
    elsewhere: (variables: ReadonlyArray<Variable>) => {
      environment = variables;
      editor.arrived(stored());
    },
    /** Another tab's write before this tab hears of it. */
    unheard: (variables: ReadonlyArray<Variable>) => {
      environment = variables;
    },
    hear: () => editor.arrived(stored()),
    row: (name: string) => editor.state().rows.find((row) => row.name === name)!,
    type: (id: string, patch: Partial<Omit<EnvironmentDraftRow, "id">>) =>
      void editor.edit(id, patch, door),
    add: ({ name, value, sensitive }: Variable) => {
      editor.add();
      void editor.edit(editor.state().rows.at(-1)!.id, { name, value, sensitive }, door);
    },
    remove: (name: string) =>
      void editor.remove(editor.state().rows.find((row) => row.name === name)!.id, door),
    /** The Mate applies the oldest save and answers it. */
    answer: async () => {
      const { change, answer } = next();
      const reason = write(change);
      answer(reason === null ? { kind: "saved", stored: stored() } : { kind: "refused", reason });
      await settled();
    },
    /** The answer of the oldest save is lost; `applied`: after the Mate wrote it. */
    lose: async (applied: boolean) => {
      const { change, answer } = next();
      if (applied) write(change);
      answer({ kind: "unanswered" });
      await settled();
    },
    /** The oldest save is refused for a reason of the Mate's own. */
    refuse: async (reason: string) => {
      next().answer({ kind: "refused", reason });
      await settled();
    },
  };
}

// witness: apps/web/src/components/settings/providerEnvironmentEditor.logic.ts | const latest = arrivals.at(-1) ?? base; → const latest = base;
it("TI-ENVONEBASE: A key another tab stored while this tab's save of the same name was refused stays, whichever name the person corrects theirs to, and what they typed stays with the reason; breaks: correcting the row deletes or overwrites the other tab's key", async () => {
  for (const name of ["NEW_API_KEY", "API_KEY"]) {
    const r = rig([secret("API_KEY", "")]);
    const { id } = r.row("API_KEY");
    r.type(id, { value: "mine" });
    r.type(id, { name: "API-KEY" });
    r.elsewhere([secret("API_KEY", "theirs")]);
    await r.answer();
    expect(r.editor.state().reason).toBe(
      "API_KEY is already stored as a secret. Use another name.",
    );
    expect(r.row("API-KEY")).toMatchObject({ id, value: "mine" });
    r.type(id, { name });
    if (name === "NEW_API_KEY") await r.answer();
    expect(r.asked).toEqual([]);
    expect(r.values()).toEqual(
      name === "NEW_API_KEY" ? { API_KEY: "theirs", NEW_API_KEY: "mine" } : { API_KEY: "theirs" },
    );
    expect(r.row(name).value).toBe(name === "NEW_API_KEY" ? "" : "mine");
    expect(r.editor.unsaved()).toBe(name === "API_KEY");
  }
});

// witness: apps/web/src/components/settings/providerEnvironmentEditor.logic.ts | if (running !== null) return; →
it("TI-ENVTYPEDSINCE: What a person types while a save runs goes out after its answer, once, with the editor on screen or not; breaks: it is lost when they leave the settings, or races the save before it", async () => {
  const r = rig([secret("API_KEY", "old"), plain("REGION", "eu")]);
  const { id } = r.row("API_KEY");
  r.type(id, { value: "first" });
  r.type(id, { value: "second" });
  r.type(r.row("REGION").id, { value: "us" });
  expect(r.asked).toHaveLength(1);
  expect(r.editor.unsaved()).toBe(true);
  await r.answer();
  expect(r.asked).toHaveLength(1);
  await r.answer();
  await r.answer();
  expect(r.asked).toEqual([]);
  expect(r.values()).toEqual({ API_KEY: "second", REGION: "us" });
  expect(r.row("API_KEY")).toMatchObject({ value: "", valueRedacted: true });
  expect(r.editor.unsaved()).toBe(false);
});

// witness: apps/web/src/components/settings/providerEnvironmentEditor.logic.ts | if (running !== null) arrivals = [...arrivals, next]; → if (running !== null) settle(next);
it("TI-ENVOWNSECRET: A secret that arrives with the settings before the answer of the save that stored it stays one row; breaks: the person's own new key is listed twice under their hands", async () => {
  const r = rig([plain("REGION", "eu")]);
  r.add(secret("API_KEY", "mine"));
  const { change, answer } = r.take();
  r.elsewhere([plain("REGION", "eu"), secret("API_KEY", "mine")]);
  expect(change.environment).toEqual([secret("API_KEY", "mine")]);
  expect(r.editor.state().rows.map(({ name }) => name)).toEqual(["REGION", "API_KEY"]);
  answer({ kind: "saved", stored: r.stored() });
  await r.settled();
  expect(r.editor.state().rows.map(({ name, value }) => [name, value])).toEqual([
    ["REGION", "eu"],
    ["API_KEY", ""],
  ]);
  expect(r.editor.unsaved()).toBe(false);
});

// witness: apps/web/src/components/settings/providerEnvironmentEditor.logic.ts | const change = refusedAt === edits ? null : difference(); → const change = difference();
it("TI-ENVREFUSED: A refused save leaves the typed value in its row with the reason and is not sent again by itself, and says itself aloud when nobody has the editor open; breaks: the value vanishes, or the refusal repeats without end", async () => {
  const r = rig([]);
  r.add(secret("API_KEY", "mine"));
  r.unheard([secret("API_KEY", "theirs")]);
  await r.answer();
  const reason = "API_KEY is already stored as a secret. Use another name.";
  expect(r.editor.state().reason).toBe(reason);
  expect(r.unseen).toEqual([reason]);
  expect(r.asked).toEqual([]);
  r.hear();
  expect(r.editor.state().rows.map(({ value }) => value)).toEqual(["mine", ""]);
  expect(r.values()).toEqual({ API_KEY: "theirs" });
});

// witness: apps/web/src/components/settings/providerEnvironmentEditor.logic.ts | const next = read === null ? latest : newest(read); → const next = latest;
it("TI-ENVLOSTANSWER: After an answer that never came the settings are read again and what still differs is sent, so nothing already saved goes twice; breaks: the row waits for ever, or a save that stood is sent over again", async () => {
  const r = rig([secret("API_KEY", "old"), plain("REGION", "eu")]);
  r.type(r.row("REGION").id, { value: "us" });
  await r.lose(true);
  expect(r.asked).toEqual([]);
  expect(r.editor.state().reason).toBeNull();
  expect(r.editor.unsaved()).toBe(false);
  r.add(secret("TOKEN", "t"));
  await r.lose(false);
  expect(r.asked).toHaveLength(1);
  await r.answer();
  expect(r.values()).toEqual({ API_KEY: "old", REGION: "us", TOKEN: "t" });
});

// witness: apps/web/src/components/settings/providerEnvironment.logic.ts | return [...standing, ...storedRows(arrived)]; → return standing;
it("TI-ENVLOSTSECRET: A new secret found stored after a lost answer is not overwritten, since it may be another tab's: both rows stand and the person keeps one; breaks: the other tab's key is replaced without a word", async () => {
  const r = rig([]);
  r.add(secret("API_KEY", "mine"));
  r.elsewhere([secret("API_KEY", "theirs")]);
  await r.lose(false);
  expect(r.asked).toEqual([]);
  expect(r.editor.state().rows.map(({ name, value }) => [name, value])).toEqual([
    ["API_KEY", "mine"],
    ["API_KEY", ""],
  ]);
  expect(r.unseen).toEqual(["API_KEY is listed twice. Rename or remove one to save."]);
  expect(r.values()).toEqual({ API_KEY: "theirs" });
});

// witness: apps/web/src/components/settings/providerEnvironmentEditor.logic.ts | base = { ...base, shown: now.map(asStored) }; →
it("TI-ENVKEYLINE: An OpenCode key saved from a row, masked or not, leaves the rows for its key line, and another change arriving first holds back nothing; breaks: every later edit says the name is already set", async () => {
  const name = OPENCODE_KEY_PROVIDERS[0]!.variable;
  for (const saved of [secret(name, "k"), plain(name, "k")]) {
    const r = rig([plain("REGION", "eu")], "opencode");
    r.add(saved);
    r.elsewhere([plain("REGION", "us")]);
    await r.answer();
    expect(r.editor.state().rows.map((row) => row.name)).toEqual(["REGION"]);
    r.type(r.row("REGION").id, { value: "eu" });
    await r.answer();
    expect(r.values()).toEqual({ REGION: "eu", [name]: "k" });
  }
});

// witness: apps/web/src/components/settings/providerEnvironmentEditor.logic.ts | round += 1; →
it("TI-ENVDROPPED: Once a coding agent is removed, what was typed for it is not sent after the save under way; breaks: the removed agent comes back", async () => {
  const r = rig([plain("REGION", "eu")]);
  r.type(r.row("REGION").id, { value: "us" });
  r.type(r.row("REGION").id, { value: "ap" });
  r.editor.drop();
  await r.answer();
  expect(r.asked).toEqual([]);
  expect(r.editor.unsaved()).toBe(false);
});

// witness: apps/web/src/components/settings/providerEnvironmentEditor.logic.ts | const asks = askAgain(acts); → const asks = false;
it("TI-ENVTAKENONCE: A stored secret replaced or removed by a save with no answer is not taken again by the page: its row is as stored and one sentence says what to do again, while plain variables go out by themselves; breaks: a key another tab stored meanwhile is overwritten or removed", async () => {
  const taken = [
    {
      act: (r: ReturnType<typeof rig>) => r.type(r.row("API_KEY").id, { value: "mine" }),
      words: "The Mate did not answer. Enter the value of API_KEY again.",
    },
    {
      act: (r: ReturnType<typeof rig>) => r.remove("API_KEY"),
      words: "The Mate did not answer. Not removed: API_KEY.",
    },
  ];
  for (const { act, words } of taken) {
    // Sent with the lost save, or pressed while its answer was awaited.
    for (const queued of [false, true]) {
      const r = rig([secret("API_KEY", "old"), plain("REGION", "eu")]);
      if (!queued) act(r);
      r.type(r.row("REGION").id, { value: "us" });
      if (queued) act(r);
      r.unheard([secret("API_KEY", "theirs"), plain("REGION", "eu")]);
      await r.lose(false);
      expect(r.editor.state().reason).toBe(words);
      expect(r.unseen).toEqual([words]);
      expect(r.row("API_KEY")).toMatchObject({ value: "", valueRedacted: true });
      expect(r.asked).toHaveLength(1);
      await r.answer();
      expect(r.asked).toEqual([]);
      expect(r.values()).toEqual({ API_KEY: "theirs", REGION: "us" });
      expect(r.editor.state().reason).toBe(words);
      expect(r.editor.unsaved()).toBe(false);
      r.type(r.row("API_KEY").id, { value: "again" });
      expect(r.editor.state().reason).toBeNull();
      await r.answer();
      expect(r.values()).toEqual({ API_KEY: "again", REGION: "us" });
    }
  }
});

// witness: apps/web/src/components/settings/providerEnvironmentEditor.logic.ts | if (done) stood(save); →
it("TI-ENVTAKENDONE: A removal or a rename of a secret that the settings show as done after a lost answer says nothing, and a value typed over the new name since is asked for again; breaks: the renamed key is listed twice, or the page asks for what is already done", async () => {
  const removed = rig([secret("API_KEY", "old")]);
  removed.remove("API_KEY");
  await removed.lose(true);
  expect(removed.editor.state()).toMatchObject({ rows: [], reason: null });
  for (const typedSince of [false, true]) {
    const r = rig([secret("API_KEY", "old")]);
    const { id } = r.row("API_KEY");
    r.type(id, { name: "TOKEN" });
    r.type(id, { value: "new" });
    if (typedSince) r.type(id, { value: "newer" });
    await r.lose(true);
    expect(r.asked).toEqual([]);
    expect(r.editor.state().rows).toEqual([
      { id, name: "TOKEN", value: "", sensitive: true, valueRedacted: true },
    ]);
    expect(r.editor.state().reason).toBe(
      typedSince ? "The Mate did not answer. Enter the value of TOKEN again." : null,
    );
    expect(r.values()).toEqual({ TOKEN: "new" });
  }
});

// witness: apps/web/src/components/settings/providerEnvironment.logic.ts | if (edited || !held → if (!held
it("TI-ENVASKEDSTAYS: A renamed secret still asked for its value never takes a variable stored under its new name, and the secret it was stays until the new one is saved; breaks: the next save of any other variable removes the secret", async () => {
  const r = rig([secret("API_KEY", "old"), plain("REGION", "eu")]);
  const { id } = r.row("API_KEY");
  r.type(id, { name: "TOKEN" });
  r.elsewhere([secret("API_KEY", "old"), plain("REGION", "eu"), secret("TOKEN", "")]);
  r.type(r.row("REGION").id, { value: "us" });
  expect(r.asked).toEqual([]);
  expect(r.values()).toEqual({ API_KEY: "old", REGION: "eu", TOKEN: "" });
  expect(r.editor.state().rows.find((row) => row.id === id)).toMatchObject({ valueAsked: true });
  expect(r.editor.unsaved()).toBe(true);
});

// witness: apps/web/src/components/settings/providerEnvironmentEditor.logic.ts | refuse(door, row, answer.reason); → if (row === null) return;
it("TI-ENVREFUSEDTAKE: A refused replacement stays in its row with the reason and goes again only from that row, while the other variables are saved, and a secret refused its removal is back; breaks: an edit of another variable replaces the secret", async () => {
  const r = rig([secret("API_KEY", "old"), plain("REGION", "eu")]);
  const { id } = r.row("API_KEY");
  const reason = "The key store is full.";
  r.type(id, { value: "mine" });
  await r.refuse(reason);
  r.type(r.row("REGION").id, { value: "us" });
  await r.answer();
  expect(r.asked).toEqual([]);
  expect(r.values()).toEqual({ API_KEY: "old", REGION: "us" });
  expect(r.row("API_KEY")).toMatchObject({ value: "mine", refused: reason });
  expect(r.editor.unsaved()).toBe(true);
  r.type(id, { value: "mine" });
  await r.answer();
  expect(r.values()).toEqual({ API_KEY: "mine", REGION: "us" });
  expect(r.row("API_KEY").refused).toBeUndefined();
  r.remove("API_KEY");
  await r.refuse(reason);
  expect(r.row("API_KEY")).toMatchObject({ valueRedacted: true });
  expect(r.editor.state().reason).toBe(reason);
  expect(r.editor.unsaved()).toBe(false);
});

// witness: apps/web/src/components/settings/providerEnvironmentEditor.logic.ts | if (row?.valueRedacted === true) press(row.name, null); →
it("TI-ENVACTATONCE: A stored secret is replaced or removed at the press though another row holds the plain variables back, and is used up by that; breaks: the act waits for the other row and then takes a key another tab stored since", async () => {
  for (const act of ["remove", "replace"] as const) {
    const r = rig([secret("API_KEY", "old"), plain("REGION", "eu")]);
    r.add(plain("REGION", "x"));
    if (act === "remove") r.remove("API_KEY");
    else r.type(r.row("API_KEY").id, { value: "mine" });
    expect(r.asked).toHaveLength(1);
    await r.answer();
    expect(r.values()).toEqual({ ...(act === "replace" && { API_KEY: "mine" }), REGION: "eu" });
    r.elsewhere([secret("API_KEY", "theirs"), plain("REGION", "eu")]);
    r.type(r.editor.state().rows.find((row) => row.value === "x")!.id, { name: "ZONE" });
    await r.answer();
    expect(r.asked).toEqual([]);
    expect(r.values()).toEqual({ API_KEY: "theirs", REGION: "eu", ZONE: "x" });
  }
});

// witness: apps/web/src/components/settings/providerEnvironmentEditor.logic.ts | edited(withStoredSecret(state.rows, secret, base.shown) ?? others); → edited(others);
it("TI-ENVUNRENAMED: Removing the row of a secret renamed and not saved brings the secret back, and typing its value sends the removal and the new name as one act, unless the name is taken; breaks: the row's removal deletes the stored secret", async () => {
  const r = rig([secret("API_KEY", "old")]);
  const { id } = r.row("API_KEY");
  r.type(id, { name: "NEXT" });
  r.elsewhere([secret("API_KEY", "old"), secret("NEXT", "theirs")]);
  r.type(id, { value: "mine" });
  expect(r.asked).toEqual([]);
  expect(r.unseen[0]).toBe(
    "NEXT is already set. Use another name, or free it and enter the value again.",
  );
  void r.editor.remove(id, r.door);
  expect(r.asked).toEqual([]);
  expect(r.values()).toEqual({ API_KEY: "old", NEXT: "theirs" });
  expect(r.row("API_KEY")).toMatchObject({ id, valueRedacted: true });
  expect(r.editor.unsaved()).toBe(false);
  r.type(id, { name: "TOKEN" });
  r.type(id, { value: "new" });
  await r.answer();
  expect(r.asked).toEqual([]);
  expect(r.values()).toEqual({ TOKEN: "new", NEXT: "theirs" });
});

// witness: apps/web/src/components/settings/providerEnvironmentEditor.logic.ts | const asks = askAgain(acts); → const asks = askAgain(act === null ? [] : [act]);
it("TI-ENVACTNOTKEPT: A removal pressed behind a save with no answer is given up though another row holds the plain variables back; breaks: correcting that row later removes a key another tab stored since", async () => {
  const r = rig([secret("API_KEY", "old"), plain("REGION", "eu")]);
  r.type(r.row("REGION").id, { value: "us" });
  r.remove("API_KEY");
  r.add(plain("BAD-NAME", "x"));
  r.unheard([secret("API_KEY", "theirs"), plain("REGION", "us")]);
  await r.lose(false);
  expect(r.row("API_KEY")).toMatchObject({ valueRedacted: true });
  r.type(r.row("BAD-NAME").id, { name: "GOOD" });
  await r.answer();
  expect(r.asked).toEqual([]);
  expect(r.values()).toEqual({ API_KEY: "theirs", REGION: "us", GOOD: "x" });
});

// witness: apps/web/src/components/settings/providerEnvironmentEditor.logic.ts | if (since?.valueRedacted !== true) press(secret, since ?? null); →
it("TI-ENVPRESSEDSINCE: A new secret removed or typed again while its save runs is removed or replaced after the answer; breaks: what the person pressed is forgotten", async () => {
  for (const act of ["remove", "replace"] as const) {
    const r = rig([]);
    r.add(secret("API_KEY", "first"));
    if (act === "remove") r.remove("API_KEY");
    else r.type(r.row("API_KEY").id, { value: "second" });
    await r.answer();
    await r.answer();
    expect(r.asked).toEqual([]);
    expect(r.values()).toEqual(act === "remove" ? {} : { API_KEY: "second" });
    expect(r.editor.unsaved()).toBe(false);
  }
});

// witness: apps/web/src/components/settings/providerEnvironmentEditor.logic.ts | if (row?.secret !== undefined && !running?.sent.some((one) => one.id === id)) { → if (row?.secret !== undefined) {
it("TI-ENVREMOVEDSINCE: A secret's row removed while its new value is being saved is removed after the answer, and is as stored again when the save is refused; breaks: the value the person took back stays and the row says the old secret stands", async () => {
  for (const name of ["API_KEY", "TOKEN"]) {
    const saved = rig([secret("API_KEY", "old")]);
    const act = (r: ReturnType<typeof rig>) => {
      r.type(r.row("API_KEY").id, { name });
      r.type(r.row(name).id, { value: "mine" });
      r.remove(name);
    };
    act(saved);
    expect(saved.editor.state().rows).toEqual([]);
    await saved.answer();
    await saved.answer();
    expect(saved.asked).toEqual([]);
    expect(saved.values()).toEqual({});
    const refused = rig([secret("API_KEY", "old")]);
    act(refused);
    await refused.refuse("The key store is full.");
    expect(refused.asked).toEqual([]);
    expect(refused.row("API_KEY")).toMatchObject({ valueRedacted: true });
    expect(refused.editor.state().reason).toBe("The key store is full.");
  }
});

// witness: apps/web/src/components/settings/providerEnvironmentEditor.logic.ts | sent: state.rows.filter(isPlainOrNew) → sent: state.rows
it("TI-ENVSTILLASKED: A renamed secret still asked for its value stays asked when another tab removed the secret, and nothing empty is stored under its new name; breaks: the row turns into an empty variable by itself", async () => {
  const r = rig([secret("API_KEY", "old"), plain("REGION", "eu")]);
  const { id } = r.row("API_KEY");
  r.type(id, { name: "TOKEN" });
  r.elsewhere([plain("REGION", "eu")]);
  r.type(r.row("REGION").id, { value: "us" });
  await r.answer();
  expect(r.asked).toEqual([]);
  expect(r.values()).toEqual({ REGION: "us" });
  expect(r.row("TOKEN")).toMatchObject({ id, value: "", valueAsked: true });
});

// witness: apps/web/src/components/settings/providerEnvironment.logic.ts | if (reserved.has(name)) return { name, elsewhere: true }; →
it("TI-ENVNAMERESERVED: The name of a stored secret whose rename is not saved is not free for another variable: nothing is sent and the page says so; breaks: a Mate that does not know kept names deletes the secret", async () => {
  const r = rig([secret("API_KEY", "old"), plain("REGION", "eu")]);
  r.type(r.row("API_KEY").id, { name: "NEXT" });
  r.type(r.row("REGION").id, { name: "API_KEY" });
  expect(r.asked).toEqual([]);
  expect(r.unseen).toEqual([
    "API_KEY is already set for this coding agent. Use another name to save.",
  ]);
  r.type(r.row("API_KEY").id, { name: "ZONE" });
  await r.answer();
  expect(r.values()).toEqual({ API_KEY: "old", ZONE: "eu" });
});
