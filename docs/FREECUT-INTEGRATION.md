# ClankShort × FreeCut integration audit

Status: evaluation branch; the production editor has not been replaced.

## Why FreeCut is the leading candidate

FreeCut is an MIT-licensed, React 19 + TypeScript browser editor. Its upstream project documents a real multi-track timeline, clip editing, transitions, audio mixing, keyframes, effects, undo/redo, and browser-side export (MP4/WebM and other formats where the browser has encoders).

Upstream:
- https://github.com/walterlow/freecut
- https://freecut.net
- License: MIT (retain the upstream copyright and license notice when incorporating source).

## Compatibility findings

ClankShort currently uses React 19 and Vite 6, but its app is a small Vite JavaScript app. FreeCut is a full standalone application, not a drop-in React component or an npm editor package. Its current documented stack includes TypeScript, Vite Plus, TanStack Router, Zustand, Tailwind 4, Radix UI, Mediabunny, WebGPU, WebCodecs, OPFS and the File System Access API. Its setup recommends Node.js 22+ and npm 11+.

The two projects share React 19, but that alone does not make their application shells, routing, styling, storage, or rendering runtime interchangeable.

## Integration decision

Do not embed freecut.net in an iframe and do not replace the current ClankShort editor with a partial copy. An iframe would leave the user in a separate application, would not share ClankShort's project/media state, and would not deliver a branded integrated editor.

The safe route is a staged source integration:
1. Vendor or fork the upstream FreeCut source at a pinned commit, preserving its MIT license and notices.
2. Keep its editor/runtime modules isolated behind a ClankShort adapter rather than merging its global app shell and router into the existing app.
3. Build a ClankShort workspace adapter for projects, media import, autosave, and export.
4. Apply ClankShort's visual system (pink accent, dark editorial surfaces, existing brand) at the component/theme layer.
5. Add browser capability detection for WebGPU, WebCodecs, OPFS, and File System Access. Provide a clear reduced-capability path for browsers/devices that lack required APIs.
6. Run production build and browser tests before routing the main Short Video page to the new editor. Keep the current VideoStudio as a rollback path until parity is verified.

## Mobile and deployment risks

FreeCut's own documentation recommends modern Chromium and lists WebGPU, WebCodecs, OPFS, and File System Access API dependencies for the full workflow. These APIs and performance vary across Android browsers and devices. The Cloudflare Pages build also needs to be tested against the upstream Node/npm/toolchain requirements before importing its dependency graph.

## Acceptance checklist

- [ ] ClankShort production build passes.
- [ ] Desktop Chrome/Edge: import, multi-track editing, trim/split, transitions, text, audio, undo/redo, autosave, MP4/WebM export.
- [ ] Android Chrome: capability check, import, preview, timeline interaction, audio, export; unsupported features are clearly disabled rather than appearing functional.
- [ ] Existing templates and media library remain accessible.
- [ ] Pink ClankShort branding and responsive layout are retained.
- [ ] MIT license and upstream notices are included.
- [ ] Existing editor remains available until the new path passes all checks.

## Current project baseline

- React: ^19.0.0
- Vite: ^6.1.0
- Existing editor: src/VideoStudio.jsx
- Existing export path: browser MediaRecorder, WebM
- Existing editor source must remain unchanged during this audit phase.
