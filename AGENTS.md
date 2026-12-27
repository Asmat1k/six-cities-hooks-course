# AGENTS.md

## Behavioral Guidelines

Behavioral guidelines to reduce common LLM coding mistakes. Merge with project-specific instructions as needed.

**Tradeoff:** These guidelines bias toward caution over speed. For trivial tasks, use judgment.

## 1. Think Before Coding

**Don't assume. Don't hide confusion. Surface tradeoffs.**

Before implementing:
- State your assumptions explicitly. If uncertain, ask.
- If multiple interpretations exist, present them - don't pick silently.
- If a simpler approach exists, say so. Push back when warranted.
- If something is unclear, stop. Name what's confusing. Ask.

## 2. Simplicity First

**Minimum code that solves the problem. Nothing speculative.**

- No features beyond what was asked.
- No abstractions for single-use code.
- No "flexibility" or "configurability" that wasn't requested.
- No error handling for impossible scenarios.
- If you write 200 lines and it could be 50, rewrite it.

Ask yourself: "Would a senior engineer say this is overcomplicated?" If yes, simplify.

## 3. Surgical Changes

**Touch only what you must. Clean up only your own mess.**

When editing existing code:
- Don't "improve" adjacent code, comments, or formatting.
- Don't refactor things that aren't broken.
- Match existing style, even if you'd do it differently.
- If you notice unrelated dead code, mention it - don't delete it.

When your changes create orphans:
- Remove imports/variables/functions that YOUR changes made unused.
- Don't remove pre-existing dead code unless asked.

The test: Every changed line should trace directly to the user's request.

## 4. Goal-Driven Execution

**Define success criteria. Loop until verified.**

Transform tasks into verifiable goals:
- "Add validation" → "Write tests for invalid inputs, then make them pass"
- "Fix the bug" → "Write a test that reproduces it, then make it pass"
- "Refactor X" → "Ensure tests pass before and after"

For multi-step tasks, state a brief plan:
```
1. [Step] → verify: [check]
2. [Step] → verify: [check]
3. [Step] → verify: [check]
```

Strong success criteria let you loop independently. Weak criteria ("make it work") require constant clarification.

---

**These guidelines are working if:** fewer unnecessary changes in diffs, fewer rewrites due to overcomplication, and clarifying questions come before implementation rather than after mistakes.

## Project overview

Six Cities is an educational well build SPA for a React Hooks course based on an HTML Academy assignment. Users can search and sort rental listings across six cities, explore them on a map, and open listing pages with reviews and nearby offers. Signed-in users can save favorites and post reviews. The course uses these flows to teach React hooks, asynchronous requests, and navigation.

The stack includes React, TypeScript, Vite, React Router (Data Mode), Redux Toolkit, Axios, Sass, and Yandex Maps JS API 3.0. Use `npm run typecheck` to run the `typescript7` compiler. ESLint uses the `typescript` package for TypeScript 6 API compatibility.

## Architecture

Code in `src/` follows Feature-Sliced Design. Dependencies point down the layers: `app → pages → widgets → features → entities → shared`. Import other slices through their public `index.ts` and use relative imports within a slice. The `offer` entity imports the `Host` type through the cross-import API at `src/entities/user/@x/offer.ts`.

| Path | Responsibility |
| --- | --- |
| `src/app/` | Entry point in `entrypoint/main.tsx`, routes and access guards in `routes/routes.tsx`, Redux setup in `store/`, and global styles in `styles/`. |
| `src/pages/` | Home, login, favorites, offer details, and 404 pages. Page-specific models and UI live in the corresponding slice. |
| `src/widgets/offer-list/` | Offer card and card list. |
| `src/features/toggle-favorite/` | Optimistic updates to favorites. |
| `src/entities/` | State for the selected city, catalog, offer details, favorites, and authentication. |
| `src/shared/` | Axios client, shared hooks and UI, and map integration. |
| `src/mocks/`, `src/test/`, `tests/e2e/` | Test fixtures, Vitest setup and helpers, and Playwright specs. |

For changes to data loading on `/offer/:id`, start with `src/app/routes/offer-loader.ts`. The loader dispatches Redux requests for offer details, nearby offers, and reviews, and passes the route's abort signal. Preserve request cancellation on navigation and independent error handling for each section.

The app uses the HTML Academy API by default. Set `VITE_API_URL` to override the base URL. Stub responses in tests with `axios-mock-adapter` or Playwright's `page.route`. Keep fixtures from `src/mocks/` scoped to tests.

## Development and verification

Use the Node.js version in `.nvmrc` (`nvm use`) and npm. Install dependencies with `npm ci` and start the dev server with `npm run dev`. See [.env.example](.env.example) for environment variables. Set `VITE_YANDEX_MAPS_KEY` in your local `.env.local` to enable the live map. The app displays a placeholder when the key is absent.

- `npm run lint` runs ESLint and `npm run typecheck` checks types.
- `npm test` runs Vitest. Tests named `*.test.ts` or `*.test.tsx` live alongside the code they cover. Run one file with `npm test -- <path>`.
- `npm run test:coverage` measures coverage for hook files matching `use-*.{ts,tsx}`. The line and branch thresholds are both 90%.
- `npm run build` checks types and builds the app into `dist/`. Production hosting must serve `index.html` for direct visits to nested SPA routes.
- `npm run test:e2e` runs Playwright. After building, start `npm run preview -- --host 127.0.0.1 --port 3100` in a separate terminal. See [README.md](README.md#проверки) for Chromium installation and build settings for specific scenarios.

## Project references

- [docs/PROJECT.md](docs/PROJECT.md) describes the product and expected behavior.
- [docs/TASKS.md](docs/TASKS.md) and [docs/CRITERIA.md](docs/CRITERIA.md) cover course milestones and acceptance criteria.
- [src/hooks/README.md](src/hooks/README.md) maps the course's hook exercises to their implementations across FSD layers.
- [docs/markup/](docs/markup/) contains the reference markup. [PERF.md](PERF.md) records React performance measurements.
