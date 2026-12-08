<div align="center">

# ASCIFY

**Turn your camera, images and videos into live ASCII art.**

### [▶ Try it in your browser — ascify.pages.dev](https://ascify.pages.dev)

<img src="docs/screenshot.jpg" alt="Ascify turning a photo of its maker into colored ASCII art" width="100%">

</div>

---

## What it does

Ascify redraws every frame with characters, in real time on the GPU. Point your webcam at yourself, drop in a photo or play a video, and watch it turn into text.

| | |
|---|---|
| **Sources** | Webcam, images and videos. Drag and drop works too. |
| **Presets** | One click for a finished look: Arctic, Matrix, Amber terminal, Synthwave, Newspaper, Full colour, Fine detail, Ice blocks. |
| **Characters** | Classic, Detailed, Blocks, your own text or your own characters. Pick the font, or fill the cells so letters touch. |
| **Color** | The real colors of the image, one color, a gradient, or the app theme. Any background. |
| **Tuning** | Columns (40–1500), brightness, contrast, gamma, glow, invert, mirror. Click any value to type it. |
| **Export** | PNG, plain text, a web page, GIF or MP4, up to 4× size. |
| **Record** | Record clips as MP4 or GIF, with your microphone if you like. |
| **Virtual camera** | Desktop app only: show up as ASCII in Teams, Zoom or any app that picks a camera. |

English and Dutch, four app themes.

## Use it

**In the browser:** open [ascify.pages.dev](https://ascify.pages.dev). Nothing to install. Everything runs on your own device; your camera image never leaves it.

**On Windows:** the desktop app adds the virtual camera. Build it yourself (see below).

## Build it yourself

You need [Node.js](https://nodejs.org) 24 and, for the desktop app, [Rust](https://www.rust-lang.org/tools/install) with the [Tauri prerequisites](https://tauri.app/start/prerequisites/).

```bash
npm install
npm run dev          # web version on http://localhost:1420
npm run build        # static web build in build/
npm run tauri dev    # desktop app
npm run tauri build  # Windows installer
```

Every push to `main` deploys the web version to [ascify.pages.dev](https://ascify.pages.dev) through Cloudflare Pages.

## Built with

[Svelte 5](https://svelte.dev) · [SvelteKit](https://kit.svelte.dev) · [Tauri 2](https://tauri.app) · WebGL

<div align="center">
<br>
<sub>Made by <a href="https://github.com/MartijnW29">MartijnW29</a></sub>
</div>
