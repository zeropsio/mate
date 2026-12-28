import { describe, expect, it } from "vite-plus/test";
import {
  PRODUCTION,
  doorOfNavigation,
  doorOfNewWindow,
  doorOfSignIn,
  mayUse,
  type Door,
} from "./addresses.ts";

type Row = readonly [address: string, door: Door];

describe("where an address opens", () => {
  it.each<Row>([
    ["https://mate.zerops.io/mate/x", "app"],
    ["https://hq.zerops.io/embed/oauth/github", "sign-in"],
    ["https://hq.zerops.io/settings", "browser"],
    ["https://github.com/zeropsio/mate/pull/1", "browser"],
    ["https://mate.zerops.io.example.com/", "browser"],
    ["http://mate.zerops.io/", "browser"],
    ["mailto:team@zerops.io", "browser"],
    ["file:///etc/passwd", "nowhere"],
    ["javascript:alert(1)", "nowhere"],
    ["vscode://vscode-remote/ssh-remote+mate/var/www", "nowhere"],
    ["not an address", "nowhere"],
  ])("a new window for %s: %s", (address, door) => {
    expect(doorOfNewWindow(address, PRODUCTION)).toBe(door);
  });

  it.each<Row>([
    ["https://mate.zerops.io/settings", "app"],
    ["https://github.com/apps/zerops/installations/new", "sign-in"],
    ["https://hq.zerops.io/github-auth?code=x", "sign-in"],
    ["https://example.com/", "browser"],
    ["vscode://vscode-remote/ssh-remote+mate/var/www", "browser"],
    ["zed://ssh/mate/var/www", "browser"],
    ["vscode://extension/install", "nowhere"],
    ["file:///Applications", "nowhere"],
  ])("the window's page leaves for %s: %s", (address, door) => {
    expect(doorOfNavigation(address, PRODUCTION)).toBe(door);
  });

  it.each<Row>([
    ["https://github.com/login/oauth/authorize", "sign-in"],
    ["https://gitlab.com/users/sign_in", "sign-in"],
    ["https://hq.zerops.io/github-auth?code=x", "sign-in"],
    ["https://mate-hq.zerops.io/api/github/app/created?code=x&state=y", "sign-in"],
    ["https://mate-hq.zerops.io/api/github/app/installed/x?installation_id=1", "sign-in"],
    ["https://mate.zerops.io/?github=connected", "app"],
    ["https://docs.github.com/", "browser"],
  ])("a sign-in window leaves for %s: %s", (address, door) => {
    expect(doorOfSignIn(address, PRODUCTION)).toBe(door);
  });
});

describe("what a page may use", () => {
  const web = PRODUCTION.web;
  const ask = (permission: string, origin: string, media: ReadonlyArray<string> = []) =>
    mayUse({ permission, origin, web, media });

  it("gives our web the microphone and notifications, and no camera", () => {
    expect(ask("notifications", `${web}/`)).toBe(true);
    expect(ask("media", web, ["audio"])).toBe(true);
    expect(ask("media", web, ["audio", "video"])).toBe(false);
    expect(ask("media", web)).toBe(false);
    expect(ask("geolocation", web)).toBe(false);
  });

  it("lets our web keep the mouse, which its game asks for, and no page framed in it", () => {
    expect(ask("pointerLock", `${web}/doom/index.html`)).toBe(true);
    expect(ask("pointerLock", "https://app-1-3000.prg1.zerops.app")).toBe(false);
  });

  it("gives a page framed in it only copying and the full screen", () => {
    const framed = "https://app-1-3000.prg1.zerops.app";
    expect(ask("media", framed, ["audio"])).toBe(false);
    expect(ask("notifications", framed)).toBe(false);
    expect(ask("clipboard-read", framed)).toBe(false);
    expect(ask("clipboard-sanitized-write", framed)).toBe(true);
    expect(ask("fullscreen", framed)).toBe(true);
  });
});
