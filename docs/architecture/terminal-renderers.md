# Terminal renderers

Terminal sessions remain server-owned PTYs. Clients receive the existing raw byte stream and send
input and resize events over the existing terminal contracts; renderer choices never cross the
wire.

## Ghostty alignment

The web uses the official `libghostty-vt` C ABI for parsing, terminal state, grapheme
boundaries, keyboard encoding, selection, and scrollback:

- It loads a separately cached WebAssembly build and reads render state into a Canvas 2D surface.
- The artifact is built from the revision in `native/libghostty-vt/VERSION`.

The web adapter deliberately owns only platform behavior: browser font shaping, the hidden IME textarea, clipboard and DOM input,
and its Canvas renderer. It also delegates application mouse encoding, word and line
selection, and OSC 8 hyperlink metadata to the official ABI. Browser conventions remain available:
holding Shift bypasses application mouse capture, and the platform link modifier opens hyperlinks.
React does not participate in terminal frames.

A browser tab compiles the module once; each visible terminal instantiates its own copy, because a
WebAssembly memory only grows and a shared one would keep every closed terminal's scrollback until
the tab reloads. Each terminal owns and frees its terminal, render state, row iterator, cell
iterator, key and mouse encoder, and input event handles. Restoring captured scrollback temporarily
detaches the PTY callback so historical device queries cannot emit replies into the current shell.

## Updating Ghostty

Update `native/libghostty-vt/VERSION`, the single source of truth for the upstream pin (the upstream
`LICENSE` lives beside it). Then run:

```sh
pnpm --dir apps/web build:ghostty-wasm
```

Commit the regenerated web `wasm` artifacts. The build embeds the pinned revision into the binary as
semver build metadata (`ghostty_build_info`), so the web vendor directory holds only the artifacts
and there is no second pin to keep in sync.
