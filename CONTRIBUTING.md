# Contributing

Issues and pull requests are welcome, especially from anyone who can check the physics.

## Setup

```bash
npm install
npm run dev        # hot reload at http://localhost:5173
npm run app        # production build, much faster workers
```

## Before opening a pull request

- `npm run typecheck` and `npm test` must pass. CI runs both on every pull request.
- If you touch anything in `src/physics/`, run `npm run validate` and compare its output with the claims in
  the README. If a number moves, update the README in the same pull request and say why it moved.
- New physics needs a source: an analytic result, a paper or a data table. Put the reference in a comment
  next to the code.
- Data files in `src/data/` must be public domain or openly licensed, with the source in the file header.
- UI changes: attach a screenshot in both light and dark themes.

## Style

- TypeScript, strict mode, no runtime frameworks. Heavy compute stays in the Web Workers.
- Units in the physics core are fm, MeV and c.
- Colours come from the CSS tokens in `src/app/style.css` via `src/app/theme.ts`; never hardcode them.
