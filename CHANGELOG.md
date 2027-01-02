# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.12.0] - 2027-01-02

### Changed

- **Much lower MongoDB load from the advanced scrape** ([#255](https://github.com/rubentalstra/librechat-prom-exporter/pull/255)). It ran ~30 aggregations against `messages` per tick, a dozen over the whole collection. Now:
  - every 5min/1d/7d/30d metric comes from three aggregations over the last 30 days of `messages` (on the `createdAt` index) and one over 30 days of `transactions`;
  - every all-time metric comes from one `$facet` pass over `messages` and one over `transactions`, run every `ALLTIME_REFRESH_INTERVAL`;
  - the "users by domain" `$facet`, which read every message on every tick with no usable index, is gone;
  - per-user breakdowns (agent usage, cost and tokens by email domain) are joined to `users` server-side and returned per domain, so they stay inside those two passes;
  - cost by agent is joined server-side (`$lookup` on `conversations.conversationId`) instead of loading every agent conversation into memory and sending its ids back as a `$in` list, which also cuts exporter memory.
- Recommended indexes: dropped `conversations.agent_id`, `messages.model`, `messages.{isCreatedByUser,createdAt}` and `transactions.conversationId` (no longer used); added `conversations.conversationId`.
- The `section` label values of `librechat_exporter_section_duration_seconds` changed with the new query layout. Update any dashboard or alert that filters on them.
- `librechat_unique_users_count` and its 1d, 7d and 30d variants now count all messages without a `user` as one user; they were skipped before.
- Updated the Chainguard Node runtime image ([#256](https://github.com/rubentalstra/librechat-prom-exporter/pull/256)) and development dependencies ([#257](https://github.com/rubentalstra/librechat-prom-exporter/pull/257)).

### Added

- **`ALLTIME_REFRESH_INTERVAL`**: how often the all-time (whole-collection) queries run. Defaults to `ADVANCED_REFRESH_INTERVAL`, so behaviour is unchanged until it is raised.

### Fixed

- With many users, the per-user branch of the all-time transactions `$facet` could exceed MongoDB's 100 MB `$facet` output limit and fail the advanced scrape. Per-user rows are now reduced to per-domain totals inside MongoDB.

## [0.11.0] - 2026-12-23

### Added

- `ESTIMATE_BASIC_COUNTS` (default `false`) reads basic collection totals from MongoDB metadata instead of counting documents. Ignored when `TENANT_ID` is set ([#249](https://github.com/rubentalstra/librechat-prom-exporter/issues/249), [#250](https://github.com/rubentalstra/librechat-prom-exporter/pull/250)).

### Changed

- Exact basic counts now use the `_id_` index when `TENANT_ID` is unset, avoiding full document scans ([#250](https://github.com/rubentalstra/librechat-prom-exporter/pull/250)).
- **Running from source now requires Node.js 26 LTS or later** (previously 24). Development, CI and Docker all use Node 26 with pnpm 12.30.1 and Corepack 0.37.0 ([#251](https://github.com/rubentalstra/librechat-prom-exporter/pull/251)).
- Replaced the deprecated `prom-client` with its official successor, `@prometheus-io/client` ([#251](https://github.com/rubentalstra/librechat-prom-exporter/pull/251)).
- Updated exporter and docs dependencies, the Dockerfile base images and the Compose Prometheus image (3.17.0) ([#251](https://github.com/rubentalstra/librechat-prom-exporter/pull/251)).
- Mongoose stays on 8.x because `@librechat/data-schemas` requires `mongoose ^8.24.9`; TypeScript stays on 6.0 because `typescript-eslint` requires a version below 6.1.

### Fixed

- **`TENANT_ID` now scopes the advanced and per-user metrics.** The tenant filter was registered after Mongoose had compiled the models and was never applied, so those metrics covered every tenant in the database.
- **The exporter no longer writes to the LibreChat database.** Connecting used to create every collection and index known to the LibreChat schemas. Anything created by earlier versions is left in place.
- `librechat_prompt_count` and `librechat_prompt_count_by_type` now count prompts. They previously counted roles, so expect their values to change.
- Failed basic and advanced scrapes now increment `librechat_exporter_scrape_errors_total` and no longer update `librechat_exporter_last_successful_scrape_timestamp`. Alerts on these metrics may start firing for failures that were hidden before.
- A conversation without a `messages` array no longer aborts the advanced scrape, and a failed cost query can no longer crash the process.
- Removed a query for the nonexistent `librechat_project_count` from the main Grafana dashboard.

### Security

- `mongodb+srv://` connection strings are affected by [GHSA-qmhq-mh7j-xr7c](https://github.com/advisories/GHSA-qmhq-mh7j-xr7c), which has no fix in the 6.x MongoDB driver used by Mongoose 8. Exploiting it requires control of the exporter's DNS responses. `mongodb://` with explicit hosts is not affected.

## [0.10.3] - 2026-10-23

### Added

- **Web search metrics** `librechat_web_search_call_count`, `librechat_web_search_unique_users` and their `_30d` variants, plus a `librechat-web-search-dashboard.json` Grafana dashboard ([#243](https://github.com/rubentalstra/librechat-prom-exporter/pull/243)).

## [0.10.2] - 2026-07-29

### Added

- **Per-user balance metric** `librechat_balance_credits_by_user{id}` (gated by `EMIT_PER_USER_METRICS`, cardinality tier) — each user's current balance in raw `tokenCredits`. Users without a balance record emit no series; a user with a zero-credit record emits `0`.
- **Per-domain balance metric** `librechat_balance_credits_by_email_domain{email_domain}` (always-on, advanced tier) — total outstanding `tokenCredits` summed per user email domain.
- **`librechat-balance-dashboard.json`** — a dedicated Grafana dashboard for balances (records, total / average outstanding credits, credits by domain, top users), documented on the [Grafana dashboard](https://rubentalstra.github.io/librechat-prom-exporter/docs/dashboard) page.
- **Per-user token metric** `librechat_transaction_token_sum_by_user{id}` (gated by `EMIT_PER_USER_METRICS`, cardinality tier) — total tokens per user across all models and token types ([#238](https://github.com/rubentalstra/librechat-prom-exporter/pull/238)).

### Fixed

- **CVEs in transitive dependencies**, pinned via new `overrides` in `pnpm-workspace.yaml` (pnpm v11 no longer reads `pnpm.overrides` from `package.json`):
  - `form-data` `4.0.5` → `4.0.6` — [GHSA-hmw2-7cc7-3qxx](https://github.com/advisories/GHSA-hmw2-7cc7-3qxx) (CRLF injection), pulled in transitively via `axios` (used by `librechat-data-provider`/`@librechat/data-schemas`); shipped in the production image.
  - Docs-site (Docusaurus) build toolchain only, not shipped in the exporter's runtime image, but tripped `pnpm audit --prod --audit-level=high` in CI: `shell-quote` `1.8.3` → `1.9.0` ([GHSA-w7jw-789q-3m8p](https://github.com/advisories/GHSA-w7jw-789q-3m8p), critical), `serialize-javascript` `6.0.2` → `7.0.7` ([GHSA-5c6j-r48x-rmvq](https://github.com/advisories/GHSA-5c6j-r48x-rmvq)), `undici` `7.25.0` → `7.28.0` ([GHSA-vmh5-mc38-953g](https://github.com/advisories/GHSA-vmh5-mc38-953g), [GHSA-vxpw-j846-p89q](https://github.com/advisories/GHSA-vxpw-j846-p89q), [GHSA-hm92-r4w5-c3mj](https://github.com/advisories/GHSA-hm92-r4w5-c3mj)), `ws` `7.5.10`/`8.20.1` → `7.5.11`/`8.21.0` ([GHSA-96hv-2xvq-fx4p](https://github.com/advisories/GHSA-96hv-2xvq-fx4p), DoS via tiny fragments).

## [0.10.1] - 2026-06-21

### Added

- `METRICS_USER_ID_SALT` replaces the per-user `id` label with a pseudonymous HMAC-SHA256 value ([#234](https://github.com/rubentalstra/librechat-prom-exporter/pull/234)).

## [0.10.0] - 2026-05-22

### Added

- `CHANGELOG.md` (this file). Future releases append here instead of living only in GitHub Releases.
- CI lockfile-drift guardrail in `.github/workflows/ci.yml`: runs `pnpm install --lockfile-only` after the frozen install and fails on any diff. Catches the `@emnapi/*` class of optional-dep bugs, and any future `package.json` ↔ lockfile mismatch, before merge.
- Root `.npmrc` with `engine-strict=true` and `verify-deps-before-run=true` — the local-dev half of the lockfile-drift guardrail (pnpm refuses to run `pnpm <script>` against an out-of-sync `node_modules`).

### Changed

- **Package manager: npm → pnpm 11.2.2.** Contributors must now have Corepack enabled (`corepack enable`); `pnpm install` from the repo root resolves both the exporter and the docs site via a single `pnpm-workspace.yaml`. One `pnpm-lock.yaml` replaces the two `package-lock.json` files. Version pinned exactly in `packageManager` (with the Corepack-written sha512 hash) so the toolchain is fully deterministic across local + CI + Docker.
- Dockerfile: builder + deps stages use Corepack + `pnpm install --frozen-lockfile --filter "librechat-prom-exporter..."` with a BuildKit pnpm-store cache mount. The `--filter pkg...` keeps the docs-site deps out of the runtime image. The Chainguard runtime stage is unchanged.
- All 7 GitHub Actions workflows now use `pnpm/action-setup@v6.0.5` + `actions/setup-node@v6` with `cache: 'pnpm'`. `docs-*.yml` no longer needs `working-directory: website` or `cache-dependency-path` — they install once at root and run tasks via `pnpm --filter ./website ...`. `release-prepare.yml` uses `pnpm version` and the workspace filter for the docs version snapshot.
- Cardinality scrape (`src/metrics/cardinalityMetrics.ts`) no longer issues a redundant `User.find` when `ANONYMIZE_EMAIL_LABEL=true` (which is the default). One less Mongo round-trip per cardinality tick; the three emit loops collapsed to a single `labelFor()` closure.
- ESLint upgraded to **v10** (was v9.39). Config rewritten flat-native using the `typescript-eslint` aggregator and `eslint-plugin-import-x` (a maintained drop-in for the unmaintained `eslint-plugin-import`, which has no published v10-compatible release on npm yet). `FlatCompat`, `@eslint/compat`, `@eslint/eslintrc`, and the unused `eslint-plugin-jest` (project uses vitest) all removed. Lint command no longer needs the legacy `--ext .ts` flag; `eslint .` does the right thing under flat config.
- TypeScript upgraded to **6.0.3**.
- Docker base image: `node:25-alpine` → `node:26-alpine`. Corepack is installed via `npm install -g corepack@latest` since Alpine's Node image doesn't ship it bundled (and pnpm docs recommend the latest Corepack anyway to avoid stale-signature warnings).
- Website docs: `environment-variables.mdx` and `metrics.mdx` now correctly document the `id` label (the three high-cardinality metrics were already emitted with `id`, but the docs had stale `email`) and the new `ANONYMIZE_EMAIL_LABEL` + `CARDINALITY_REFRESH_INTERVAL` env vars.

### Fixed

- Recurring `npm error Missing: @emnapi/core@1.10.0 from lock file` CI failures. Root cause was npm stripping platform-conditional optional dependencies (`@emnapi/*`, `@img/sharp-*`, `lightningcss-*` and friends) from `package-lock.json` based on the host that produced the install, then failing on CI runners that *did* need them. pnpm's lockfile model captures the full graph and applies `os` / `cpu` / `libc` filters at install time rather than at lock time, so the symptom is structurally gone. The new lockfile-drift guardrail in `ci.yml` makes any future regression of the same class impossible to merge silently.

### Internal

- Closed 12 stale Dependabot PRs (#194, #196, #197, #198, #199, #200, #201, #202, #210, #211, #213, #214) — either superseded by the bumps in this release, or already at target version on `dev`.
- Husky pre-commit hook: `npx lint-staged` → `pnpm exec lint-staged`.
- Cardinality module: dropped the unused identity-map `userIdToLabel` and the duplicated `userIdToLabel.get(...) || (anonymize ? userId : "unknown")` fallback expressions.

## [0.9.0] - 2026-05-20

See the [v0.9.0 GitHub Release](https://github.com/rubentalstra/librechat-prom-exporter/releases/tag/v0.9.0) for notes — releases up to and including v0.9.0 lived only in GitHub Releases.

[Unreleased]: https://github.com/rubentalstra/librechat-prom-exporter/compare/v0.12.0...HEAD
[0.12.0]: https://github.com/rubentalstra/librechat-prom-exporter/compare/v0.11.0...v0.12.0
[0.11.0]: https://github.com/rubentalstra/librechat-prom-exporter/compare/v0.10.3...v0.11.0
[0.10.3]: https://github.com/rubentalstra/librechat-prom-exporter/compare/v0.10.2...v0.10.3
[0.10.2]: https://github.com/rubentalstra/librechat-prom-exporter/compare/v0.10.1...v0.10.2
[0.10.1]: https://github.com/rubentalstra/librechat-prom-exporter/compare/v0.10.0...v0.10.1
[0.10.0]: https://github.com/rubentalstra/librechat-prom-exporter/compare/v0.9.0...v0.10.0
[0.9.0]: https://github.com/rubentalstra/librechat-prom-exporter/releases/tag/v0.9.0
