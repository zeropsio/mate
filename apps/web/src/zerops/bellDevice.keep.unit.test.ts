import type { HqApi } from "@t3tools/client-runtime/zerops/hq";
import type { HqBellDeviceRequest } from "@t3tools/shared/hqIntake";
import { afterEach, expect, it } from "vite-plus/test";

import { createMemoryStorage } from "../lib/storage";
import { startAppShellWorker } from "../appShell/appShellClient";
import { closeAccountLifetime, openAccountLifetime } from "./accountLifetime";
import {
  keepRingingHere,
  ringHere,
  ringHereAsAllowed,
  ringsNow,
  stopRingingHere,
} from "./bellDevice";
import { ringer } from "./bellRingers";
import { endKeptSessionsOf } from "./keptSessions";

const originals = (["navigator", "window", "document", "Notification"] as const).map(
  (name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)] as const,
);
const stub = (name: (typeof originals)[number][0], value: unknown) =>
  Object.defineProperty(globalThis, name, { configurable: true, value });
const { locks } = navigator;
const clock = Date.now;
afterEach(async () => {
  Date.now = clock;
  await closeAccountLifetime();
  for (const [name, original] of originals)
    if (original) Object.defineProperty(globalThis, name, original);
    else Reflect.deleteProperty(globalThis, name);
});

// witness: apps/web/src/zerops/bellDevice.ts | if (kept === null) { → if (kept === null) return; {
it("CDS-BELL-OWN: A browser's subscription the open account does not keep ends when Mate opens; breaks: whoever signs in on a shared browser is told what the previous person's Mates wait for.", async () => {
  let ended = 0;
  const held = {
    endpoint: "https://web.push.apple.com/another-persons",
    unsubscribe: async () => {
      ended += 1;
      return true;
    },
  };
  const registration = { pushManager: { getSubscription: async () => held } };
  stub("window", {});
  stub("navigator", { serviceWorker: { getRegistration: async () => registration } });
  await keepRingingHere({} as HqApi);
  expect(ended).toBe(1);
});

/** HQ's id of a device: the first 16 bytes of its address's sha256. */
async function idOf(address: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(address));
  return [...new Uint8Array(digest, 0, 16)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

/** The iPhone app around the page, and an HQ that rings it. */
function phone({ app = "app.example", refuses = false, answered = async () => {} } = {}) {
  const address = "https://api.push.apple.com/3/device/0a";
  const here = {
    on: false,
    asked: [] as HqBellDeviceRequest[],
    devices: [] as string[],
  };
  const bell = {
    app,
    permission: async () => "granted" as const,
    ask: async () => "granted" as const,
    on: async () => here.on,
    turnOn: async () => {
      here.on = true;
      return address;
    },
    turnOff: async () => {
      here.on = false;
    },
  };
  const page = { localStorage: createMemoryStorage(), CustomEvent, mateShell: { bell } };
  stub("window", Object.assign(new EventTarget(), page));
  stub("navigator", {
    userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X)",
    locks,
  });
  const api = {
    bell: async () => ({
      key: "browsers",
      iphone: "app.example",
      devices: here.devices.map((id) => ({
        id,
        kind: "iphone",
        label: "",
        addedAt: "",
        seenAt: "",
      })),
    }),
    keepBellDevice: async (request: HqBellDeviceRequest) => {
      here.asked.push(request);
      await answered();
      if (refuses) throw new Error("no answer");
      const id = await idOf(address);
      here.devices = [id];
      return id;
    },
    forgetBellDevice: async () => {
      here.devices = [];
    },
  } as unknown as HqApi;
  return { api, here };
}

// witness: apps/web/src/zerops/bellRingers.ts | end: bell.turnOff, → end: async () => undefined,
it("CDS-BELL-PHONE: The iPhone app rings from the person's press until they turn it off or sign out, and rings again once they sign in; breaks: a phone somebody signed out of still shows what their Mates ask.", async () => {
  const { api, here } = phone();
  openAccountLifetime("ana");
  expect(await ringHere(api, "app.example")).toBe("on");
  expect(here.asked).toEqual([
    { kind: "iphone", address: "https://api.push.apple.com/3/device/0a", label: "Mate on iPhone" },
  ]);
  await stopRingingHere(api);
  expect([here.on, here.devices]).toEqual([false, []]);
  await ringHere(api, "app.example");
  await closeAccountLifetime();
  await expect.poll(() => here.on).toBe(false);
  openAccountLifetime("kim");
  await keepRingingHere(api);
  expect(here.on).toBe(false);
  await closeAccountLifetime();
  openAccountLifetime("ana");
  await keepRingingHere(api);
  expect(here.on).toBe(true);
});

// witness: apps/web/src/zerops/bellDevice.ts | if (before === null && open()) → if (before === null)
it("CDS-BELL-NEXT-PERSON: HQ's late answer to somebody who signed out, a refusal too, leaves the next person's phone ringing; breaks: the next person's switch says on and nothing rings.", async () => {
  for (const refuses of [false, true]) {
    let answer = () => {};
    const late = new Promise<void>((resolve) => {
      answer = resolve;
    });
    let asked = 0;
    const former = phone({ refuses, answered: () => ((asked += 1), late) });
    openAccountLifetime("ana");
    const press = ringHere(former.api, "app.example").catch(() => "refused");
    await expect.poll(() => asked).toBe(1);
    await closeAccountLifetime();
    await expect.poll(() => former.here.on).toBe(false);
    openAccountLifetime("kim");
    const kim = { ...former.api, keepBellDevice: async () => "kims" } as unknown as HqApi;
    expect(await ringHere(kim, "app.example")).toBe("on");
    answer();
    await press;
    expect(former.here.on).toBe(true);
    await closeAccountLifetime();
  }
});

// witness: apps/web/src/zerops/bellDevice.ts | if (!open()) return; →
it("CDS-BELL-NEXT-PERSON-OFF: What somebody asked of HQ before they signed out, answered late, turns nothing off for the next person; breaks: the next person's switch goes off by itself and nothing rings.", async () => {
  const asks = [
    { of: "forgetBellDevice", act: stopRingingHere },
    { of: "bell", act: keepRingingHere },
    { of: "bell", act: ringHereAsAllowed },
  ] as const;
  for (const { of, act } of asks) {
    let answer = () => {};
    const late = new Promise<void>((resolve) => {
      answer = resolve;
    });
    let asked = 0;
    const { api, here } = phone();
    openAccountLifetime("ana");
    await ringHere(api, "app.example");
    // iOS dropped the address since: her next load asks HQ again.
    here.on = false;
    let given = 0;
    const slow = {
      ...api,
      // HQ lists her phone no more, and refuses the one who is signed out.
      [of]: async () => {
        asked += 1;
        await late;
        return { key: "browsers", iphone: "app.example", devices: [] };
      },
      keepBellDevice: async () => {
        given += 1;
        throw new Error("signed out");
      },
    } as unknown as HqApi;
    const former = act(slow).catch(() => "refused");
    await expect.poll(() => asked).toBe(1);
    await closeAccountLifetime();
    await expect.poll(() => here.on).toBe(false);
    openAccountLifetime("kim");
    const kim = { ...api, keepBellDevice: async () => "kims" } as unknown as HqApi;
    expect(await ringHere(kim, "app.example")).toBe("on");
    answer();
    await former;
    expect([act.name, here.on, given]).toEqual([act.name, true, 0]);
    await closeAccountLifetime();
  }
});

// witness: apps/web/src/zerops/bellDevice.ts | if (before === null && open()) await outcomeOf(here.end()); →
it("CDS-BELL-PHONE-LOST: A phone HQ gave no answer about is off as the switch shows it; breaks: a phone rings whose switch says it does not.", async () => {
  const { api, here } = phone({ refuses: true });
  openAccountLifetime("ana");
  await expect(ringHere(api, "app.example")).rejects.toThrow();
  expect(here.on).toBe(false);
});

// witness: apps/web/src/zerops/keptSessions.ts | void outcomeOf(endRinging()); →
it("CDS-BELL-PHONE-ENDED: A person whose login ended while the app was closed is rung there no more once it opens; breaks: a phone on its sign-in page shows what the former person's Mates ask.", async () => {
  const { api, here } = phone();
  openAccountLifetime("ana");
  await ringHere(api, "app.example");
  await closeAccountLifetime();
  here.on = true;
  await endKeptSessionsOf("ana");
  expect(here.on).toBe(false);
});

// witness: apps/web/src/zerops/bellRingers.ts | (iphone === bell.app ? iphone : null) → (iphone ?? null)
it("CDS-BELL-PHONE-OFFERED: The app offers to ring only where HQ rings the very app it is; breaks: a switch turns on and nothing ever rings, or an HQ without Apple's key shows one.", () => {
  phone();
  expect(ringer().keyIn({ key: "browsers", iphone: "app.example", devices: [] })).toBe(
    "app.example",
  );
  expect(ringer().keyIn({ key: "browsers", iphone: "another.example", devices: [] })).toBeNull();
  expect(ringer().keyIn({ key: "browsers", iphone: null, devices: [] })).toBeNull();
  expect(ringer().keyIn({ key: "browsers", devices: [] })).toBeNull();
});

/** HQ holds its answer to `of` back until `answer`: once asked, and again never. */
function slowAt(api: HqApi, of: "bell" | "keepBellDevice" | "forgetBellDevice") {
  const late = Promise.withResolvers<void>();
  let asked = 0;
  const slow = {
    ...api,
    [of]: async (request: never) => {
      const said = await api[of](request);
      asked += 1;
      await late.promise;
      return said;
    },
  } as unknown as HqApi;
  return { slow, asked: () => asked, answer: late.resolve };
}

// witness: apps/web/src/zerops/bellDevice.ts | return inTurn(() => upkeepHere(api, open)); → return upkeepHere(api, open);
it("CDS-BELL-OFF-STAYS: What the person pressed last stands whatever a load was doing meanwhile; breaks: a phone whose notifications were just turned off rings again, or one just turned on goes silent.", async () => {
  const DAY = 24 * 60 * 60_000;
  const cells = [
    { load: keepRingingHere, at: "bell", listed: true, press: "off" },
    { load: keepRingingHere, at: "keepBellDevice", listed: true, press: "off" },
    { load: keepRingingHere, at: "forgetBellDevice", listed: false, press: "off" },
    { load: ringHereAsAllowed, at: "bell", listed: true, press: "off" },
    { load: ringHereAsAllowed, at: "keepBellDevice", listed: true, press: "off" },
    { load: keepRingingHere, at: "bell", listed: true, press: "on" },
    { load: keepRingingHere, at: "bell", listed: false, press: "on" },
    { load: keepRingingHere, at: "forgetBellDevice", listed: false, press: "on" },
  ] as const;
  for (const { load, at, listed, press } of cells) {
    Date.now = () => 0;
    const { api, here } = phone();
    openAccountLifetime("ana");
    await ringHere(api, "app.example");
    // A day later her next load tells HQ of the phone again; not listed, she removed it elsewhere.
    Date.now = () => 2 * DAY;
    if (!listed) here.devices = [];
    const { slow, asked, answer } = slowAt(api, at);
    const loading = load(slow);
    await expect.poll(asked).toBe(1);
    const pressed = press === "off" ? stopRingingHere(api) : ringHere(api, "app.example");
    // The press goes as far as it can before HQ answers the load.
    await new Promise((resolve) => setImmediate(resolve));
    answer();
    await Promise.all([loading, pressed]);
    await keepRingingHere(api);
    expect({ load: load.name, at, listed, press, on: here.on, kept: here.devices.length }).toEqual({
      load: load.name,
      at,
      listed,
      press,
      on: press === "on",
      kept: press === "on" ? 1 : 0,
    });
    await closeAccountLifetime();
    await expect.poll(() => here.on).toBe(false);
  }
});

// witness: apps/web/src/zerops/bellDevice.ts | devices.some(({ id }) => id === ids) → true
it("CDS-BELL-SILENT-PAGE: A page behind leaves its sound to HQ only while this device takes pushes and HQ lists it; breaks: after Turn off on another device, or a permission taken and given back, a crew's question is heard by nobody until the next load.", async () => {
  const { api, here } = phone();
  openAccountLifetime("ana");
  await ringHere(api, "app.example");
  const said: Record<string, boolean> = { "it rings": await ringsNow(api) };
  here.on = false;
  said["it takes no pushes"] = await ringsNow(api);
  here.on = true;
  const failing = { bell: () => Promise.reject(new Error("no answer")) } as unknown as HqApi;
  said["HQ does not answer"] = await ringsNow(failing);
  here.devices = [];
  said["turned off on another device"] = await ringsNow(api);
  expect(said).toEqual({
    "it rings": true,
    "it takes no pushes": false,
    "HQ does not answer": false,
    "turned off on another device": false,
  });
});

// witness: apps/web/src/zerops/bellDevice.ts | if (told && here.madeFor === null) return; → if (told) return;
it("CDS-BELL-NEW-KEY: A browser that rings takes HQ's new key at its next load, however lately HQ heard of it, and is left as it is while the key stands; breaks: after HQ's key changes, nobody's browser rings for up to a day.", async () => {
  let made = 0;
  let held: { endpoint: string; options: object; toJSON: () => object } | null = null;
  const pushManager = {
    getSubscription: async () => held,
    subscribe: async ({ applicationServerKey }: { applicationServerKey: Uint8Array }) => {
      made += 1;
      const endpoint = `https://push.example.com/${made}`;
      return (held = Object.assign(
        {
          endpoint,
          options: { applicationServerKey: applicationServerKey.buffer },
          toJSON: () => ({ endpoint, keys: { p256dh: "p", auth: "a" } }),
        },
        {
          unsubscribe: async () => {
            held = null;
            return true;
          },
        },
      ));
    },
  };
  const registration = { active: {}, pushManager };
  const page = { localStorage: createMemoryStorage(), CustomEvent, PushManager: {} };
  stub("window", Object.assign(new EventTarget(), page));
  stub("navigator", {
    userAgent: "Mozilla/5.0 (X11; Linux x86_64) Chrome/140.0",
    locks,
    serviceWorker: { getRegistration: async () => registration },
  });
  stub("document", { readyState: "loading" });
  stub("Notification", { permission: "granted", requestPermission: async () => "granted" });
  startAppShellWorker("app-shell");
  const told: HqBellDeviceRequest[] = [];
  let key = "AAAA";
  const api = {
    bell: async () => ({ key, iphone: null, devices: [] }),
    keepBellDevice: async (request: HqBellDeviceRequest) => {
      told.push(request);
      return idOf(request.address);
    },
  } as unknown as HqApi;
  try {
    openAccountLifetime("ana");
    expect(await ringHere(api, key)).toBe("on");
    await keepRingingHere(api);
    expect([made, told.length]).toEqual([1, 1]);
    key = "BBBB";
    const listed = await idOf("https://push.example.com/1");
    const now = { ...api, bell: async () => ({ key, iphone: null, devices: [{ id: listed }] }) };
    await keepRingingHere(now as unknown as HqApi);
    expect([made, told[1]]).toEqual([
      2,
      expect.objectContaining({ address: "https://push.example.com/2", replaces: listed }),
    ]);
  } finally {
    startAppShellWorker("none");
  }
});
