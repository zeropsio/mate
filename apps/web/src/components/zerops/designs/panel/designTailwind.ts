/**
 * Tailwind's browser build, from the web client's own bundle: a screen's picture draws its look
 * with no Mate to ask, and the same file whatever Mate it comes from.
 */
import tailwindBrowser from "@tailwindcss/browser?url";

/** Absolute, for a sandboxed frame whose own address is opaque. */
export const designTailwindUrl = (): string => new URL(tailwindBrowser, window.location.href).href;
