# Contributing

The Social Hub is plain HTML, CSS and JavaScript (`docs/`) with Node scripts (`scripts/`) run by GitHub Actions. There is no framework or bundler; keep it that way so the next officer team can maintain it.

## Before you open a pull request

```sh
npm ci --ignore-scripts
npm run check          # config, campaign data, syntax, one import specifier per module
npm test               # unit tests
npm run build          # regenerates docs/ (event pages, service worker, public data)
npx playwright install chromium   # once per machine
npm run check:browser  # ~20 real-browser scenarios; fails on any CSP violation
npm run check:pwa
```

`npm run dry-run` shows what the dispatcher would do now without network calls or writes.

## Rules

- **Never run the live dispatcher or trigger publishing workflows to test a change.** Instagram, GroupMe and LinkedIn posts are public and can't be retracted.
- Keep the publishing safeguards: checkpoint before publishing, the 24-hour missed-window rule, and stopping for officer reconciliation when an outcome is unclear.
- Secrets belong only in Actions secrets, and only on the workflow steps that read them (`tests/workflow-security.test.mjs` enforces this). Pin third-party Actions to commit SHAs.
- `docs/data/posting-health.json` is read by the Officer Hub (ASME-OSU/ASME-HUB). Add fields freely; don't rename or remove them.
- Escape all data rendered as HTML and pass URLs through the existing safe-URL helpers. The Content-Security-Policy in `docs/csp.mjs` is a second layer, not a substitute. If you edit the inline script in `docs/index.html`, update `INDEX_INLINE_SCRIPT_HASH` (the CSP test prints the new hash).
- Browser checks that depend on dates must pin the clock (`page.clock.install`).

Past audits and incident write-ups are in [reports/](reports/).
