# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

**Victory Zone AI 4.0 Pro** — a fully functional AI chat application built in React + Vite. It provides a Claude-like dark-themed chat interface with authentication, conversation management, rich markdown rendering, live code execution, voice input, image uploads, deep thinking, and web search.

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Framework | React 18.3.1 (JSX, no TypeScript) |
| Build Tool | Vite 6.0.1 |
| Linting | ESLint 9.13.0 + react-hooks + react-refresh plugins |
| Styling | CSS-in-JS inline styles only (no CSS framework, no CSS modules) |
| AI Backend | Anthropic API (direct) or custom Gemini backend via `BACKEND_URL` |
| Persistence | `localStorage` (no database, no external state library) |
| Browser APIs | Web Speech Recognition, File API, Clipboard API |

## Repository Structure

```
victoryzone-website/
├── index.html          # HTML shell — sets title "Victory Zone AI 4.0 Pro"
├── vite.config.js      # Vite config — @vitejs/plugin-react only
├── package.json        # Dependencies (React 18, Vite 6, ESLint 9)
├── package-lock.json
├── .gitignore          # Excludes node_modules/, dist/, .env, *.log
└── src/
    ├── main.jsx        # Entry point — mounts <App /> in StrictMode
    ├── index.css       # Global reset (box-sizing, height:100%, system font)
    └── App.jsx         # ENTIRE application (~829 lines, single file)
```

There is no `src/components/` directory. All components live in `src/App.jsx`.

## Development Commands

```bash
npm install            # Install dependencies (required before first run)
npm run dev            # Start Vite dev server with hot reload
npm run build          # Production build → dist/
npm run preview        # Serve the production build locally
npm run lint           # Run ESLint
```

## Architecture: Single-File Design

The entire application is in `src/App.jsx`. Do not create separate component files unless explicitly asked — the project intentionally uses a single-file architecture.

### Component Hierarchy

```
App                        # Root — handles session persistence, shows Auth or ChatApp
├── Auth                   # Login / Signup / Forgot-password screen
└── ChatApp                # Main chat UI
    ├── Logo               # SVG badge (geometric red/white design)
    ├── Spin               # CSS loading spinner
    ├── Dots               # Animated typing indicator
    ├── GIcon              # Google "G" icon for OAuth button
    ├── Sidebar            # Conversation list grouped by Today/Yesterday/Previous
    ├── Header             # Model selector + Upgrade button
    ├── Messages area
    │   ├── Empty state    # Six STARTS quick-prompt chips
    │   └── Per message
    │       ├── ThinkingPanel  # Collapsible <details> for <thinking> blocks
    │       ├── Md             # Markdown renderer (memoized)
    │       │   └── CodeBlock  # Syntax-highlighted code with Run button (memoized)
    │       └── Image          # Attached image thumbnail
    ├── Input area         # Textarea + mic + image + toggle buttons
    └── PayModal           # Upgrade overlay (3 plans, card form)
```

### Key Constants and Objects (top of App.jsx)

| Name | Purpose |
|------|---------|
| `BACKEND_URL` | Empty string by default; set to a backend URL to use custom Gemini proxy instead of direct Anthropic API |
| `T` | Theme object — all colors (`T.bg`, `T.bgSide`, `T.surface`, `T.border`, `T.text`, `T.accent`, `T.good`) |
| `MODELS` | Array of 3 model objects: Pro, Ultra, Flash |
| `STARTS` | Array of 6 starter prompt strings for the empty-state chips |

### Utility Functions

| Function | Purpose |
|----------|---------|
| `store.get(k)` / `store.set(k,v)` / `store.del(k)` | `localStorage` wrapper with JSON serialization |
| `uid()` | Generates random alphanumeric IDs |
| `hp(pass)` | Base64-encodes passwords with `"vz:"` prefix for local storage |
| `ft(ts)` | Formats a timestamp to `HH:MM` |
| `mkC()` | Creates a new conversation object `{ id, title, msgs: [], ts }` |
| `compressImg(dataUrl)` | Resizes images wider than 800px to reduce localStorage usage |
| `stripImgsForStorage(convos)` | Removes base64 image data before saving to localStorage (images are memory-only) |

## Styling Conventions

- **All styling is CSS-in-JS inline styles.** Never add a `.css` file for component styles.
- Global resets are in `src/index.css` (imported by `main.jsx`).
- The `T` theme object is the single source of truth for colors. Always reference `T.*` for colors rather than hardcoding hex values.
- Animations (`vzspin`, `vzdot`, `vzfade`, `vzpulse`) are injected via a `<style>` tag inside the Auth component and apply globally.
- Dark theme only — no light mode.

## State Management

All state lives in React `useState`/`useRef` hooks inside `ChatApp`. Key state:

| State | Type | Purpose |
|-------|------|---------|
| `user` | object/null | Logged-in user `{ email, name, plan }` |
| `convos` | array | All conversation objects |
| `aid` | string | Active conversation ID |
| `input` | string | Current textarea value |
| `busy` | boolean | AI request in flight |
| `model` | object | Selected model from `MODELS` |
| `sidebar` | boolean | Sidebar visibility |
| `deepThink` | boolean | Toggles `<thinking>` tag prompt injection |
| `webSearch` | boolean | Toggles Anthropic `web_search` tool |
| `listening` | boolean | Mic active |
| `pendingImg` | object/null | Staged image `{ data, mime }` |

Conversations are persisted to `localStorage` key `"convos"`. The active session is stored under `"sess"` (email string).

## Authentication

- Email + password auth — fully client-side, stored in localStorage under user email as key.
- Passwords are obfuscated with `hp()` (base64 + prefix), not securely hashed.
- Google OAuth is simulated (creates a local account, no real OAuth flow).
- Three Auth modes: `"login"`, `"signup"`, `"forgot"`.

## AI Integration

### Dual Backend Paths

**Path A — Custom backend** (when `BACKEND_URL` is set):
```
POST {BACKEND_URL}/api/chat
Body: { messages, system, webSearch }
Response: { reply: string }
```
Messages use `{ role, text, image: { mime_type, data } }` shape.

**Path B — Direct Anthropic API** (default, `BACKEND_URL` empty):
- Model: `claude-sonnet-4-20250514`
- Max tokens: 16,000
- Converts conversation history to Anthropic message format
- Supports `web_search` tool when `webSearch` toggle is on
- 4-attempt retry with exponential backoff
- Auto-continuation if response is truncated (stop_reason `"max_tokens"`)
- API key read from `import.meta.env.VITE_ANTHROPIC_API_KEY`

### Deep Thinking

When `deepThink` is on, the system prompt instructs the model to wrap reasoning in `<thinking>…</thinking>` tags. The UI splits these out and renders them in a collapsible `ThinkingPanel`.

## Code Execution (CodeBlock)

Supported languages: JS, TS, HTML, CSS, Python, Bash, JSON, Java, C++, Rust, Go.

- JS/TS: Executed in an inline `<iframe>` sandbox; `console.log/warn/error` output is captured and displayed.
- HTML/CSS: Rendered in a live `<iframe>` preview with fullscreen support.
- Python/Bash/etc.: Display only (copy button, no execution).
- Blocks >24 lines are collapsed by default with an "Expand" button.

## Markdown Rendering (Md component)

`Md` parses a subset of Markdown:
- Headers `#`, `##`, `###`
- `**bold**`, `*italic*`, `` `inline code` ``
- Unordered and ordered lists
- Fenced code blocks (``` ``` ```) → `CodeBlock`
- Line breaks → `<br>`

`Md` is memoized; `CodeBlock` is also memoized. Avoid passing new object references unnecessarily.

## Payment / Plans

Three plans defined in `PayModal`:
- **Free** — $0/mo
- **4.0 Pro** — $2/mo
- **4.0 Ultra** — $3/mo

Plan selection is stored on the user object in localStorage. The payment form validates card number, expiry, CVV, and name but does not call any real payment processor.

## Environment Variables

| Variable | Purpose |
|----------|---------|
| `VITE_ANTHROPIC_API_KEY` | Required for direct Anthropic API calls (Path B) |

Set in a `.env` or `.env.local` file (both are gitignored).

## ESLint Configuration

ESLint 9 with flat config (`eslint.config.js` if present). Plugins:
- `eslint-plugin-react-hooks` — enforces hook rules
- `eslint-plugin-react-refresh` — warns on non-component exports

Run `npm run lint` to check. Fix all lint errors before committing.

## Key Conventions for AI Assistants

1. **Single file** — keep all components in `src/App.jsx` unless restructuring is explicitly requested.
2. **Inline styles only** — never add `.css` files or import CSS-in-JS libraries.
3. **Use `T.*` for colors** — never hardcode hex/rgb values.
4. **No TypeScript** — the project is plain JavaScript + JSX.
5. **No external state libraries** — use React `useState`/`useRef`/`useMemo`.
6. **localStorage for persistence** — no backend DB calls outside of AI inference.
7. **Memoize expensive renders** — `React.memo` on `CodeBlock` and `Md`; `useMemo` for parsed markdown.
8. **`BACKEND_URL` controls AI path** — changing the AI model or API requires checking which path is active.
9. **Images are memory-only** — `stripImgsForStorage` removes base64 data before localStorage writes; never persist raw image data.
10. **No comments in code** — only add a comment if the WHY is genuinely non-obvious (hidden constraint, subtle invariant, workaround).
