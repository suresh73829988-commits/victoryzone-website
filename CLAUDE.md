# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Status

This repository is in its initial setup phase. The intended stack is **Vite + React** (evidenced by the `.gitignore` and project notes), but no source files have been committed yet. The next step is scaffolding the project.

## Intended Stack

- **Framework**: React (via Vite)
- **Build tool**: Vite

## Bootstrapping (if not yet done)

```bash
npm create vite@latest . -- --template react
npm install
```

## Development Commands

Once the project is scaffolded, the standard Vite + React commands apply:

```bash
npm run dev        # Start dev server (hot reload)
npm run build      # Production build → dist/
npm run preview    # Preview the production build locally
npm run lint       # Run ESLint (if configured)
```

## .gitignore Patterns

The `.gitignore` already excludes:
- `node_modules/`
- `.env` and `.env.local`
- `*.log`

## Architecture Notes

No source code exists yet. When building out the project:
- Global styles should live in `src/index.css` and be imported in `src/main.jsx`
- Reusable UI components go in `src/components/`
- The entry point is `src/main.jsx` mounting `<App />` into `index.html`
