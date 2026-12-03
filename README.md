# Ghumioo

Ghumioo is a Nepal-first travel marketplace. The repository contains the engineering foundation and product research.

## Local development

Use Node 24 and the pnpm version pinned in `package.json`.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open [localhost:3000](http://localhost:3000) to check the Next.js starter. The foundation runs without environment variables. See [environment conventions](docs/ARCHITECTURE.md#tooling-and-environment) when adding an integration.

## Verification

```sh
pnpm typecheck
pnpm lint
pnpm test
pnpm exec playwright install chromium
pnpm test:e2e
pnpm build
```

The browser test builds the app and starts a local production server on port 3100. Install Playwright's Chromium binary once per environment or when Playwright changes versions.

See the [repository instructions](AGENTS.md), [architecture](docs/ARCHITECTURE.md) and [progress](docs/PROGRESS.md).
