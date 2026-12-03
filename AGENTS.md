# Repository instructions

Brusklubben is a Christmas soda tasting calendar: React + Vite client in `src/`, Node.js server in `server/`, logic shared by both in `shared/`, one SQLite database, also shipped as a Home Assistant app. The UI and user docs are in Norwegian bokmål; code, comments and commit messages are in English.

## Branch workflow

- Make all changes directly on `main` unless the user explicitly asks to create or work on another branch.
- Write commits as Conventional Commits (`feat(day): …`, `fix(sync): …`, `style: …`). The release workflow turns every commit subject since the last release into the user-facing `CHANGELOG.md` entry, so write subjects a user can read.
- Do not edit `CHANGELOG.md`, `VERSION` or the version in `config.yaml` by hand; `./deploy.sh` and `.github/workflows/publish-image.yml` own them.
- Do not push or run `./deploy.sh` unless the user asks: it pushes every local commit on `main` and publishes a Home Assistant release.

## Commands

Use Node.js 24.12 or newer and run from the repository root.

| Command | What it does |
| --- | --- |
| `npm ci` | Install dependencies |
| `npm run dev` | API server and Vite dev server; prints a setup key for the first administrator |
| `npm test` | Node test runner over `tests/*.test.ts`, with temporary storage and local ports |
| `npm run build` | Type-check (`tsc --noEmit`) and build the client to `dist/` |
| `python3 tests/check-archive.py` | Compare the 2025 extract with the spreadsheet values |
| `npm run test:release` | Check `VERSION`, `config.yaml` and `CHANGELOG.md` against the release rules |
| `npm run test:deploy` | Exercise `deploy.sh` against a fake Git remote and GitHub CLI |
| `npm run test:ha-app` | Build the Docker image and test it as a Home Assistant app (needs Docker) |

Run `npm test` and `npm run build` before finishing a code change. `./deploy.sh` runs all of the checks above before it releases. For browser previews, `.claude/launch.json` defines `brusklubben-dev` and `brusklubben-build`, both on a separate `data/dev-preview.sqlite` database.

## Task-specific documentation

Before editing, read the documents relevant to the task and follow their links as needed. Skip unrelated guides. Update the relevant documentation when changing the behavior it describes.

| Task | Read |
| --- | --- |
| Product scope, user needs or feature behavior | [README.md](README.md) and [PRODUCT.md](PRODUCT.md) |
| UI, layout, styling, accessibility or motion | [DESIGN.md](DESIGN.md) and any matching surface notes in [.impeccable/surfaces/](.impeccable/surfaces/) |
| Calendars, sodas, participants, hidden doors, accounts, export or import | [docs/bruk.md](docs/bruk.md) |
| Read API, API keys or Home Assistant sensors and calendar | [docs/home-assistant.md](docs/home-assistant.md) |
| Home Assistant installation, network or backups | [DOCS.md](DOCS.md) |
| Local development, storage, tests, builds or deployment | [docs/utvikling.md](docs/utvikling.md) |
| Versioning, releases or release notes | [docs/utvikling.md](docs/utvikling.md), [deploy.sh](deploy.sh) and [scripts/release.mjs](scripts/release.mjs) |

Standing rules:

- The read API and the data model must stay compatible with existing Home Assistant setups.
- A closed door never reveals its soda, in the UI or the read API, unless the test leader allows peeking or the reader has full access (test leader, administrator or a full-access API key).
- Dark theme tokens are written twice in `src/style.css` (`:root[data-theme='dark']` and the system-dark block). Change both; `tests/theme.test.ts` enforces that they match.

Treat [PLAN.md](PLAN.md) and past verification notes as historical evidence, not proof of current behavior. Check the current code; use `PRODUCT.md` and `DESIGN.md` for the current product and design direction.

## Personal information and secrets

- Never add real personal or household-specific information to this repository, including source code, documentation, examples, test fixtures, screenshots, or commit messages. This includes names, contact details, addresses, locations and private device or network identifiers. Never commit credentials, setup keys, API keys or databases (`data/` is ignored).
- `server/fixtures/2025.json` and `server/fixtures/2025-products.json` hold a real 2025 tasting. Never show that data publicly, for example in the README, docs or screenshots; screenshots use fictional participants.
- Home Assistant examples reference values with `!secret` and keep the real values in the user's own `secrets.yaml`, outside this repository, as in [docs/home-assistant.md](docs/home-assistant.md). Committed examples contain only generic placeholders.
