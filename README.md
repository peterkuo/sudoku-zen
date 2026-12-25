# Sudoku Zen

Pure, ad-free, offline-first Sudoku for phones, tablets, and desktops—featuring large high-contrast digits, dual fill/pencil-mark note modes, unlimited undo, optional error checking, and a **step-by-step Human Logic Coach**.

**Live site:** <https://peterkuo.github.io/sudoku-zen/>
**Directory:** <https://peterkuo.github.io/webApps/>

> **Status:** `v001 · Beta` — playable first public release (English + Traditional Chinese UI; all 18 public directory names included).

## Key Features

- **Zero ads, zero energy limits, zero accounts.** Opens straight into a verified starter puzzle in under a second.
- **Guaranteed unique solutions** across 4 difficulties (`Easy`, `Medium`, `Hard`, `Expert`), generated 100% client-side using a fast MRV bitmask solver with 180° rotational symmetry.
- **Human Logic Coach (core highlight).** Instead of spoiling the answer, hints unfold in 2 steps: first highlighting the target box/row/column and blocking cells, then explaining *why* (Hidden Single in Box/Row/Column, Naked Single, Pointing Pair/Triple, or Naked Pair), with optional one-tap apply.
- **Dual Fill / Notes mode**, matching-digit highlighting, automatic peer-note clearing (toggleable), unlimited undo stack, optional live error checking, and pause overlay.
- **Share a puzzle link** (`#p=<81 digits>&d=<difficulty>`) right from the main screen—never overwriting an in-progress board without asking.
- **Accessible & eye-friendly:** warm paper light theme and night-ink dark theme, optional extra-large digits, WCAG AA contrast, `prefers-reduced-motion` support, and full desktop keyboard navigation.

## Page Views

On the official site, [GoatCounter](https://www.goatcounter.com/help/privacy) counts online page visits under the fixed path `/sudoku-zen/`. The request uses a fixed title and a random cache buster. It excludes URL parameters, fragments, board state, and user actions. Local previews, offline launches, and downloaded HTML files skip counting.

## Updates and Offline Use

Browser tabs check for a new release when opened or reloaded. Installed home-screen apps keep a separate copy and update only when you press **? → Check for updates and install** (in-progress puzzles are protected from accidental reload).

Press **Ctrl+S**, **⌘S**, or **? → Download offline HTML** to save a standalone single-file copy that never auto-updates.

- **iPhone / iPad:** In Safari, tap **Share → Add to Home Screen → Add**.
- **Android:** In Chrome, open the **⋮** menu and choose **Install** or **Add to Home screen**.

## Languages

Beta UI supports **English** and **Traditional Chinese (Taiwan)**. Unsupported primary browser languages fall back strictly to English. Preferences and board state stay strictly in local browser storage.

## Development

Requires Node.js 22.15+ or 24+ and Git. Run from the project root:

```sh
node tools/icons.mjs
node tools/prepare-preview.mjs
node --test tools/verify.mjs
node tools/preview.mjs
```

## Author and License

I write under the pen name TaiOne, which sounds like Taiwan. If these little tools make your day a bit easier, I hope they’ll bring Taiwan a little closer to your heart.

[MIT License](LICENSE) · [Handoff](docs/HANDOFF.md)
