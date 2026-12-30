# Release status

## Version: 3.2.0

- Requires `@openbox-ai/openbox-sdk-ts` `^2.3.0`, the first release with OpenRouter
  provenance.
- OpenRouter routing provenance comes from the base SDK and is **off by
  default**. Set `OPENBOX_OPENROUTER_PROVENANCE=true` to turn it on: a governed
  model call to `openrouter.ai` then reports the serving provider, model, cost,
  token usage and requested-vs-honored routing to the agent's Provenance tab,
  and the client waits for the session's lookups before `WorkflowCompleted`.
  Each OpenRouter call then costs one extra metered evaluate. It needs the base
  instrumentation, which the middleware installs by default.
- A verdict returned on a model or tool `ActivityCompleted`, after the call has
  run, is no longer ignored. A HALT is logged at ERROR, closes the workflow and
  throws `GovernanceHaltError`, so the output feeds no further call. A BLOCK is
  logged at ERROR and the run continues. A REQUIRE_APPROVAL is logged as a
  warning and the run continues without waiting. Match the rule on
  `ActivityStarted` to stop the call itself.
- `Logger` has an optional `error` method for those ERROR lines; a logger
  without one gets them through `warn`.
- A governance stop raised inside a model call or tool body (a hook-level
  BLOCK/HALT on the provider's `fetch`) is surfaced as the governance error and
  closes the workflow. The OpenAI client wrapped it as "Connection error.", so
  callers saw a network failure and the session was left pending. A stopped
  tool's failed `ActivityCompleted` is sent before `WorkflowFailed`.
- Requires base 2.3.0 to be published on npm; until then `npm ci` cannot
  resolve `^2.3.0`. `package-lock.json` is regenerated after publishing.

## Previous: 3.0.1

**Versioned 3.0.1.** Base SDK 2.1.0 is published on npm, and this package and its
example now require `^2.1.0`. Local checks against that published base pass;
publishing this adapter still requires explicit approval.

## Resolved: base SDK now a published npm semver

`@openbox-ai/openbox-sdk-ts@2.1.0` is published on npm with the
adapter-facing API this package targets (`./config`, `./runtime`,
`./adapters`, `./context`, `./instrumentation`, `./conformance`, `./client`).

- Root `package.json` depends on `"@openbox-ai/openbox-sdk-ts": "^2.1.0"`;
  `package-lock.json` resolves it from `registry.npmjs.org` (integrity-pinned
  tarball, no symlink).
- `examples/content-builder-agent` declares the same `^2.1.0` directly (its
  smoke script imports base SDK subpaths), plus the in-repo
  `file:../..` link to this adapter — expected for an in-repo example, not
  shipped in the tarball.
- No `file:` / `link:` / `../` references to the base SDK remain in any
  manifest or lockfile.

## Verified locally against published base 2.1.0

- Fresh `npm ci` installs in the root and example both resolve base 2.1.0 from
  the registry tarball, with no sibling-checkout symlink.
- Full gate green: `lint`, `typecheck`, `test` (140 tests across 20 files, with
  coverage), `build`, `import:check` (root stays import-light).
- Example typechecks and the offline smoke agent
  (`npm run smoke` in the example directory) completes end-to-end with zero
  network calls.
- Tarball (`npm pack --dry-run`) ships `dist/`, `README.md`, `LICENSE`, and
  `package.json` (87 files, ~59.6 kB packed).
- `X-OpenBox-SDK-Version` brands as `openbox-langchain-typescript-v<pkg>`
  (identity test).
- ESM-only, Node `>=24.10.0`, exports for `.` and `./middleware`.

## Version: 3.0.1

`@openbox-ai/openbox-langchain-governance@3.0.0` is published on npm. This patch
raises the base SDK dependency to `^2.1.0` so installations include the fix
that keeps Node alive while waiting for approval. The package version and
outbound SDK identity are both **3.0.1**.

Publishing is gated on explicit approval; do not publish as part of
implementation.

## Breaking in 3.0.0: `validate` option removed

`createOpenBoxLangChainMiddleware` no longer accepts `validate`. It always checks
the API key (and, for v3, the workload identity) against Core before returning,
and config is always validated. Tests and offline runs use a fake Core that
answers `/auth/validate` (the base `FakeCore` does) or inject a `runtime` whose
client does. One consequence: the middleware cannot be created while Core is
unreachable, whatever `onApiError` says.

## Resolved: IAM v3 and approval-wait dependency floor

The `^2.1.0` dependency floor supplies the published IAM v3 APIs:
`OpenBoxClient.fromConfig`, `workloadPrivateKey`, `OpenBoxWorkloadAuthError`, and
the `AgentIdentityMethod` root type. Both lockfiles resolve base 2.1.0 from npm.
Base 2.1.0 also keeps the approval polling timer referenced so pending approvals
do not cause Node to exit with an unsettled top-level await.
The local checks above verify SDK compatibility and offline behavior; they do
not establish deployed Core/Keycloak integration status.
