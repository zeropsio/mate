import type {
  AuthClientMetadataDeviceType,
  AuthClientPresentationMetadata,
  ClientOs,
} from "@t3tools/contracts";

interface BrowserIdentity {
  readonly userAgent: string;
  readonly platform: string;
  readonly maxTouchPoints: number;
}

function isIpadosDesktopUserAgent(identity: BrowserIdentity): boolean {
  return (
    /macintosh/i.test(identity.userAgent) &&
    /mac/i.test(identity.platform) &&
    identity.maxTouchPoints > 1
  );
}

function browserClientOs(identity: BrowserIdentity): ClientOs {
  const userAgent = identity.userAgent;
  if (userAgent.trim() === "") return "unknown";
  if (/iphone|ipad|ipod/i.test(userAgent) || isIpadosDesktopUserAgent(identity)) return "iOS";
  if (/android/i.test(userAgent)) return "Android";
  if (/cros/i.test(userAgent)) return "ChromeOS";
  if (/windows/i.test(userAgent)) return "Windows";
  if (/macintosh|mac os x/i.test(userAgent)) return "macOS";
  if (/linux|x11/i.test(userAgent)) return "Linux";
  return "other";
}

function browserFamily(userAgent: string): string {
  if (userAgent.trim() === "") return "unknown";
  if (/edg(?:e|a|ios)?\//i.test(userAgent)) return "Edge";
  if (/opr\/|opios\//i.test(userAgent)) return "Opera";
  if (/samsungbrowser\//i.test(userAgent)) return "Samsung Internet";
  if (/firefox\/|fxios\//i.test(userAgent)) return "Firefox";
  if (/chrome\/|crios\//i.test(userAgent)) return "Chrome";
  if (/safari\//i.test(userAgent)) return "Safari";
  return "other";
}

function browserDeviceType(identity: BrowserIdentity): AuthClientMetadataDeviceType {
  const userAgent = identity.userAgent;
  if (userAgent.trim() === "") return "unknown";
  if (
    /ipad|tablet|kindle|silk/i.test(userAgent) ||
    (/android/i.test(userAgent) && !/mobile/i.test(userAgent)) ||
    isIpadosDesktopUserAgent(identity)
  ) {
    return "tablet";
  }
  if (/iphone|ipod|android.+mobile|mobile/i.test(userAgent)) return "mobile";
  return "desktop";
}

export function handheldName(identity: BrowserIdentity): "iPhone" | "iPad" | null {
  if (browserClientOs(identity) !== "iOS") return null;
  return browserDeviceType(identity) === "tablet" ? "iPad" : "iPhone";
}

export function browserName(identity: BrowserIdentity, surface: "web" | "desktop" | "phone") {
  if (surface === "desktop") return "Mate app on macOS";
  const device = handheldName(identity);
  if (surface === "phone") return `Mate on ${device ?? "iPhone"}`;
  return `${browserFamily(identity.userAgent)} on ${device ?? browserClientOs(identity)}`;
}

export function clientPresentationMetadata(input: {
  readonly appVersion: string;
  readonly hosted: boolean;
  readonly identity: BrowserIdentity;
}): AuthClientPresentationMetadata {
  // The app runs the hosted web and names itself in the browser's own line.
  if (/ electron\//i.test(input.identity.userAgent)) {
    return {
      label: `Zerops Mate app on ${browserClientOs(input.identity)}`,
      deviceType: "desktop",
      os: browserClientOs(input.identity),
      surface: "desktop",
      ...(input.appVersion === "0.0.0" ? {} : { appVersion: input.appVersion }),
    };
  }

  return {
    // The hosted bundle is Zerops Mate, and the label is what a user reads in
    // the environment's session list — where a laptop and a phone would
    // otherwise be two identical rows.
    label: input.hosted
      ? `Zerops Mate · ${browserFamily(input.identity.userAgent)} on ${browserClientOs(input.identity)}`
      : "Zerops Mate Web",
    deviceType: browserDeviceType(input.identity),
    os: browserClientOs(input.identity),
    surface: "web",
    webDeployment: input.hosted ? "hosted" : "server",
    browser: browserFamily(input.identity.userAgent),
    ...(input.appVersion === "0.0.0" ? {} : { appVersion: input.appVersion }),
  };
}
