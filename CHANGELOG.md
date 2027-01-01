# Changelog

## 2027.1.1 - 2027-01-01

### Fixed

- Prevent blind Slack webhook resends ([pm-slack-no-blind-resend](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/issues/pm-slack-no-blind-resend.toon))
- Make the pm-slack README runnable from a fresh project ([pm-slack-readme-walk](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/issues/pm-slack-readme-walk.toon))
- Slack messages call a critical item unknown and a high item critical ([pm-slack-priority-names](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/issues/pm-slack-priority-names.toon))

### Dependencies

- Bump jscpd ([#311](https://github.com/unbraind/pm-slack/pull/311))

## 2026.12.31 - 2026-12-31

### Fixed

- An invalid webhook address is printed in full ([pm-slack-webhook-in-error](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/issues/pm-slack-webhook-in-error.toon))

### Other

- Test the spots that merged coverage reported as covered ([pm-slack-hidden-coverage-gaps](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/tasks/pm-slack-hidden-coverage-gaps.toon))

### Dependencies

- Bump the pm-toolchain group with 3 updates ([#307](https://github.com/unbraind/pm-slack/pull/307))
- Bump minimatch from 11.0.12 to 11.0.31 ([#305](https://github.com/unbraind/pm-slack/pull/305))

## 2026.12.30 - 2026-12-30

### Fixed

- Run the Bun gate of CI Deep at quick depth ([pm-slack-quick-bun-gate](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/issues/pm-slack-quick-bun-gate.toon))
- Install the pinned release npm into a job-local prefix ([pm-slack-i7ug](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/issues/pm-slack-i7ug.toon)) (recorded late, declared release v2026.11.18)

### Other

- Adopt pm-cli 2026.11.24 host-aligned SDK behaviour ([pm-slack-sdk-1122](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/chores/pm-slack-sdk-1122.toon)) (recorded late, declared release v2026.11.24)
- Adopt the released reusable Daily Release caller ([pm-slack-release-caller-rollout](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/tasks/pm-slack-release-caller-rollout.toon)) (recorded late, declared release v2026.11.17)
- Delegate pending changelog drift checks to pm-changelog ([pm-slack-0sir](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/chores/pm-slack-0sir.toon)) (recorded late, declared release v2026.11.28)
- Keep published dependency updates in the generated changelog ([pm-slack-wddv](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/chores/pm-slack-wddv.toon)) (recorded late, declared release v2026.11.24)
- Use the unbrained commit identity ([pm-slack-identity-unbrained](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/chores/pm-slack-identity-unbrained.toon)) (recorded late, declared release v2026.11.20)

### Dependencies

- Bump the pm-toolchain group with 3 updates ([#303](https://github.com/unbraind/pm-slack/pull/303))

## 2026.12.29 - 2026-12-29

### Fixed

- The digest leaves out items of package types ([pm-slack-package-types](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/issues/pm-slack-package-types.toon))

### Dependencies

- Bump the pm-toolchain group with 3 updates ([#298](https://github.com/unbraind/pm-slack/pull/298))

## 2026.12.28 - 2026-12-28

### Security

- A title with Slack markup can notify a whole channel ([pm-slack-tracker-text](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/issues/pm-slack-tracker-text.toon))

## 2026.12.27 - 2026-12-27

### Dependencies

- Bump the pm-github-workflows group with 2 updates ([#293](https://github.com/unbraind/pm-slack/pull/293))

## 2026.12.26 - 2026-12-26

### Dependencies

- Bump pm-changelog ([#291](https://github.com/unbraind/pm-slack/pull/291))

## 2026.12.25 - 2026-12-25

### Dependencies

- Bump pm-changelog ([#289](https://github.com/unbraind/pm-slack/pull/289))

## 2026.12.24 - 2026-12-24

### Fixed

- Opening the outbox fails while another process commits ([pm-slack-outbox-vanishing-journal](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/issues/pm-slack-outbox-vanishing-journal.toon))
- Authenticate CI release lookups and continue merged releases from their tag ([pm-slack-ci-token-continuation](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/issues/pm-slack-ci-token-continuation.toon))

### Closed

- Closed: Release changelog contract test fails when the release job pins the heading date ([pm-slack-github-3269b11ea936-278](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/issues/pm-slack-github-3269b11ea936-278.toon))

### Dependencies

- Bump the pm-toolchain group with 2 updates ([#286](https://github.com/unbraind/pm-slack/pull/286))
- Bump the dependencies group across 1 directory with 2 updates ([#277](https://github.com/unbraind/pm-slack/pull/277))

## 2026.12.23 - 2026-12-23

### Fixed

- Accept the pinned release day in the changelog script tests ([pm-slack-release-date-pin-test](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/issues/pm-slack-release-date-pin-test.toon))

### Dependencies

- Bump the pm-toolchain group with 2 updates ([#282](https://github.com/unbraind/pm-slack/pull/282))

## 2026.12.22 - 2026-12-22

### Dependencies

- Bump the pm-toolchain group with 3 updates ([#276](https://github.com/unbraind/pm-slack/pull/276))

## 2026.12.20 - 2026-12-20

### Dependencies

- Bump unbraind/pm-ops/.github/workflows/daily-release.yml ([#274](https://github.com/unbraind/pm-slack/pull/274))
- Bump the codeql-action group with 2 updates ([#272](https://github.com/unbraind/pm-slack/pull/272))
- Bump the pm-github-workflows group with 2 updates ([#273](https://github.com/unbraind/pm-slack/pull/273))

## 2026.12.19 - 2026-12-19

### Dependencies

- Bump @babel/eslint-parser ([#270](https://github.com/unbraind/pm-slack/pull/270))
- Bump pm-ops ([#269](https://github.com/unbraind/pm-slack/pull/269))

## 2026.12.18 - 2026-12-18

### Dependencies

- Bump the pm-toolchain group with 2 updates ([#267](https://github.com/unbraind/pm-slack/pull/267))

## 2026.12.17 - 2026-12-17

### Dependencies

- Bump pm-ops ([#265](https://github.com/unbraind/pm-slack/pull/265))

## 2026.12.16 - 2026-12-16

### Other

- Restore pm-slack published release changelog sections ([pm-slack-63cb](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/chores/pm-slack-63cb.toon))

### Dependencies

- Bump the pm-toolchain group with 2 updates ([#263](https://github.com/unbraind/pm-slack/pull/263))

## 2026.12.15 - 2026-12-15

### Dependencies

- Bump the dependencies group with 3 updates ([#259](https://github.com/unbraind/pm-slack/pull/259))

## 2026.12.13 - 2026-12-13

### Dependencies

- Bump unbraind/pm-ops/.github/workflows/daily-release.yml ([#257](https://github.com/unbraind/pm-slack/pull/257))
- Bump the pm-github-workflows group with 2 updates ([#256](https://github.com/unbraind/pm-slack/pull/256))
- Bump the codeql-action group with 2 updates ([#255](https://github.com/unbraind/pm-slack/pull/255))

## 2026.12.12 - 2026-12-12

### Closed

- Closed: Daily gated issue sync is failing ([pm-slack-github-3269b11ea936-246](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/issues/pm-slack-github-3269b11ea936-246.toon))

## 2026.12.11 - 2026-12-11

### Dependencies

- Bump the pm-toolchain group across 1 directory with 2 updates ([#249](https://github.com/unbraind/pm-slack/pull/249))

## 2026.12.10 - 2026-12-10

### Fixed

- Adopt the canonical fleet ESLint and duplication gates ([pm-slack-bswi](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/issues/pm-slack-bswi.toon))

### Other

- Use pm-ops' shared changelog date verifier export ([pm-slack-shared-changelog-date](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/chores/pm-slack-shared-changelog-date.toon))

## 2026.12.9 - 2026-12-09

No changes.

## 2026.12.6 - 2026-12-06

### Dependencies

- Bump unbraind/pm-ops/.github/workflows/daily-release.yml ([#240](https://github.com/unbraind/pm-slack/pull/240))
- Bump the pm-github-workflows group with 2 updates ([#239](https://github.com/unbraind/pm-slack/pull/239))

## 2026.12.5 - 2026-12-05

### Dependencies

- Bump the pm-toolchain group across 1 directory with 2 updates ([#237](https://github.com/unbraind/pm-slack/pull/237))

## 2026.12.1 - 2026-12-01

### Dependencies

- Bump @types/node ([#234](https://github.com/unbraind/pm-slack/pull/234))
- Bump the pm-toolchain group with 2 updates ([#233](https://github.com/unbraind/pm-slack/pull/233))

## 2026.11.29 - 2026-11-29

### Dependencies

- Bump the codeql-action group across 1 directory with 2 updates ([#224](https://github.com/unbraind/pm-slack/pull/224))
- Bump unbraind/pm-ops/.github/workflows/daily-release.yml ([#231](https://github.com/unbraind/pm-slack/pull/231))

## 2026.11.28 - 2026-11-28

### Dependencies

- Bump @types/node ([#228](https://github.com/unbraind/pm-slack/pull/228))

## 2026.11.26 - 2026-11-26

No changes.

## 2026.11.24 - 2026-11-24

No changes.

## 2026.11.22 - 2026-11-22

### Dependencies

- Bump unbraind/pm-github/.github/workflows/pm-github-sync.yml ([#217](https://github.com/unbraind/pm-slack/pull/217))
- Bump unbraind/pm-ops/.github/workflows/daily-release.yml ([#216](https://github.com/unbraind/pm-slack/pull/216))
- Bump unbraind/pm-github/.github/workflows/pm-github-closeout.yml ([#215](https://github.com/unbraind/pm-slack/pull/215))

## 2026.11.20 - 2026-11-20

No changes.

## 2026.11.18 - 2026-11-18

### Fixed

- Global npm update guard mistakes option values and redirect targets for packages ([pm-slack-global-update-operands](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/issues/pm-slack-global-update-operands.toon))

### Dependencies

- Bump the pm-toolchain group with 2 updates ([#209](https://github.com/unbraind/pm-slack/pull/209))

## 2026.11.17 - 2026-11-17

### Other

- Gate CI on strict tracked pm project health ([pm-slack-k8yl](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/chores/pm-slack-k8yl.toon))
- Migrate PR180 to the November 4 pm toolchain ([pm-slack-toolchain-1104](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/chores/pm-slack-toolchain-1104.toon))

## 2026.11.16 - 2026-11-16

### Dependencies

- Bump unbraind/pm-github/.github/workflows/pm-github-sync.yml ([#201](https://github.com/unbraind/pm-slack/pull/201))
- Bump unbraind/pm-github/.github/workflows/pm-github-closeout.yml ([#200](https://github.com/unbraind/pm-slack/pull/200))

## 2026.11.14 - 2026-11-14

### Other

- Adopt current pm-cli and pm-changelog contracts ([pm-slack-toolchain-1114b](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/chores/pm-slack-toolchain-1114b.toon))

## 2026.11.13 - 2026-11-13

### Fixed

- Daily release fails its own release:check: the release regenerates CHANGELOG.md without --include-empty ([pm-slack-7fwr](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/issues/pm-slack-7fwr.toon))

### Dependencies

- Bump @unbrained/pm-cli ([#193](https://github.com/unbraind/pm-slack/pull/193))
- Bump @unbrained/pm-cli ([#190](https://github.com/unbraind/pm-slack/pull/190))
- Bump the pm-toolchain group with 2 updates ([#189](https://github.com/unbraind/pm-slack/pull/189))
- Bump the pm-toolchain group with 3 updates ([#187](https://github.com/unbraind/pm-slack/pull/187))
- Bump the codeql-action group across 1 directory with 2 updates ([#183](https://github.com/unbraind/pm-slack/pull/183))
- Bump unbraind/pm-github/.github/workflows/pm-github-sync.yml ([#185](https://github.com/unbraind/pm-slack/pull/185))
- Bump unbraind/pm-github/.github/workflows/pm-github-closeout.yml ([#184](https://github.com/unbraind/pm-slack/pull/184))
- Bump the pm-toolchain group across 1 directory with 3 updates ([#180](https://github.com/unbraind/pm-slack/pull/180))

## 2026.11.3 - 2026-11-03

### Dependencies

- Bump @types/node ([#181](https://github.com/unbraind/pm-slack/pull/181))

## 2026.11.1 - 2026-11-01

### Dependencies

- Bump unbraind/pm-github/.github/workflows/pm-github-closeout.yml ([#177](https://github.com/unbraind/pm-slack/pull/177))
- Bump unbraind/pm-github/.github/workflows/pm-github-sync.yml ([#178](https://github.com/unbraind/pm-slack/pull/178))

## 2026.10.31 - 2026-10-31

### Dependencies

- Bump the pm-toolchain group with 3 updates ([#175](https://github.com/unbraind/pm-slack/pull/175))

## 2026.10.30 - 2026-10-30

### Added

- Compile bounded Slack payloads with exact loss receipts ([pm-slack-loss-aware-payloads](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/features/pm-slack-loss-aware-payloads.toon))
- Preview and review destination changes for pending Slack events ([pm-slack-destination-migration-plans](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/features/pm-slack-destination-migration-plans.toon))

### Dependencies

- Bump the pm-toolchain group with 3 updates ([#172](https://github.com/unbraind/pm-slack/pull/172))
- Bump the pm-toolchain group with 3 updates ([#170](https://github.com/unbraind/pm-slack/pull/170))

## 2026.10.28 - 2026-10-28

### Added

- Explain notification routing decisions offline ([pm-slack-slyv](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/features/pm-slack-slyv.toon))

### Dependencies

- Bump the pm-toolchain group with 3 updates ([#167](https://github.com/unbraind/pm-slack/pull/167))
- Bump the pm-toolchain group with 3 updates ([#164](https://github.com/unbraind/pm-slack/pull/164))

## 2026.10.27 - 2026-10-27

### Other

- Use the pm SDK mutation feed for Slack outbox recovery ([pm-slack-3so4](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/chores/pm-slack-3so4.toon))

## 2026.10.26 - 2026-10-26

### Fixed

- Point the npm homepage at the package's website and link the author ([pm-slack-77v5](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/issues/pm-slack-77v5.toon))

## 2026.10.25 - 2026-10-25

### Added

- Bound lifecycle notification bursts with complete coalescing receipts ([pm-slack-npwn](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/features/pm-slack-npwn.toon))
- Keep enabled Slack lifecycle notifications durable across restarts ([pm-slack-3e7d](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/features/pm-slack-3e7d.toon))

### Fixed

- Keep outbox opt-in and recovery policy atomic across crashes ([pm-slack-s53m](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/issues/pm-slack-s53m.toon))

### Dependencies

- Bump the codeql-action group across 1 directory with 2 updates ([#154](https://github.com/unbraind/pm-slack/pull/154))
- Bump unbraind/pm-github/.github/workflows/pm-github-sync.yml ([#156](https://github.com/unbraind/pm-slack/pull/156))
- Bump unbraind/pm-github/.github/workflows/pm-github-closeout.yml ([#155](https://github.com/unbraind/pm-slack/pull/155))

## 2026.10.24 - 2026-10-24

### Dependencies

- Bump the pm-toolchain group across 1 directory with 3 updates ([#145](https://github.com/unbraind/pm-slack/pull/145))

## 2026.10.23 - 2026-10-23

### Changed

- Enable the gated GitHub issue sync ([pm-slack-b9o5](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/chores/pm-slack-b9o5.toon))
- Adopt pm-github 2026.10.16: default-branch-safe gated sync and daily gated closeout PRs ([pm-slack-43xr](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/chores/pm-slack-43xr.toon))

### Fixed

- The release job authenticated with a stored npm token that expired, so publishing stopped while every other gate stayed green ([pm-slack-280u](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/issues/pm-slack-280u.toon))
- A release run bumped and committed a new version every night while publishing was impossible, because the only externally-failable step runs last ([pm-slack-0jzg](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/issues/pm-slack-0jzg.toon))

### Other

- Certify pm-slack on PM CLI/SDK 2026.10.4 and consolidate pending dependency updates ([pm-slack-c104](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/chores/pm-slack-c104.toon))

### Closed

- Closed: Propagate the docstring gate entry guard fix ([pm-slack-5icn](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/issues/pm-slack-5icn.toon))
- Closed: Fix release publish ordering before protected main push ([pm-slack-1aeu](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/issues/pm-slack-1aeu.toon))
- Closed: Shell scalar assignments are read from raw text, so a comment can flag an unattested publish ([pm-slack-cxyv](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/issues/pm-slack-cxyv.toon))

### Dependencies

- Bump @toon-format/toon ([#148](https://github.com/unbraind/pm-slack/pull/148))

## 2026.10.20 - 2026-10-20

### Dependencies

- Bump the pm-toolchain group with 3 updates ([#142](https://github.com/unbraind/pm-slack/pull/142))

## 2026.10.18 - 2026-10-18

### Dependencies

- Bump the codeql-action group with 2 updates ([#140](https://github.com/unbraind/pm-slack/pull/140))

## 2026.10.17 - 2026-10-17

### Dependencies

- Bump the pm-toolchain group with 2 updates ([#138](https://github.com/unbraind/pm-slack/pull/138))
- Bump the pm-toolchain group across 1 directory with 3 updates ([#135](https://github.com/unbraind/pm-slack/pull/135))

## 2026.10.16 - 2026-10-16

No changes.

## 2026.10.14 - 2026-10-14

### Dependencies

- Bump @types/node ([#132](https://github.com/unbraind/pm-slack/pull/132))
- Bump @unbrained/pm-cli ([#131](https://github.com/unbraind/pm-slack/pull/131))

## 2026.10.10 - 2026-10-10

### Dependencies

- Bump the pm-toolchain group with 3 updates ([#129](https://github.com/unbraind/pm-slack/pull/129))

## 2026.10.9 - 2026-10-09

### Dependencies

- Bump the pm-toolchain group with 2 updates ([#127](https://github.com/unbraind/pm-slack/pull/127))

## 2026.10.5 - 2026-10-05

### Other

- Auto-merge green Dependabot updates and group the pm toolchain into one daily PR ([pm-slack-nra8](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/tasks/pm-slack-nra8.toon))

## 2026.10.3 - 2026-10-03

No changes.

## 2026.9.26 - 2026-09-26

### Other

- Certify pm CLI 2026.9.23 and adopt the guarded pm-ops merge-driver launcher ([pm-slack-w4dg](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/chores/pm-slack-w4dg.toon))

## 2026.9.22 - 2026-09-22

### Fixed

- A publish that npm accepts late is reported as failed and the GitHub Release is skipped on bun mirror lag ([pm-slack-x0wg](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/issues/pm-slack-x0wg.toon))

### Other

- Certify pm CLI 2026.9.21 and install merge drivers through the canonical pm-ops launcher ([pm-slack-h3ba](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/tasks/pm-slack-h3ba.toon))

### Dependencies

- Bump @types/node from 26.5.1 to 26.6.2 ([#114](https://github.com/unbraind/pm-slack/pull/114))

## 2026.9.18 - 2026-09-18

### Other

- Cover every pm-slack code path with behavioural tests and raise the coverage gate to 100 ([pm-slack-hn3n](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/tasks/pm-slack-hn3n.toon))
- Certify pm CLI 2026.9.17 ([pm-slack-eoqy](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/chores/pm-slack-eoqy.toon))

### Dependencies

- Bump @types/node from 26.4.1 to 26.5.1 ([#107](https://github.com/unbraind/pm-slack/pull/107))
- Bump pm-changelog from 2026.9.6 to 2026.9.13 ([#108](https://github.com/unbraind/pm-slack/pull/108))
- Bump the codeql-action group across 1 directory with 2 updates ([#109](https://github.com/unbraind/pm-slack/pull/109))

## 2026.9.13 - 2026-09-13

### Other

- Certify pm CLI 2026.9.12 and the pm-ops 2026.9.11 auditor ([pm-slack-mjoq](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/chores/pm-slack-mjoq.toon))

## 2026.9.11 - 2026-09-11

### Other

- Certify pm CLI 2026.9.10 and pick up the canonical auditor fixes the lockfile was holding back ([pm-slack-v3u2](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/chores/pm-slack-v3u2.toon))

## 2026.9.9 - 2026-09-09

No changes.

## 2026.9.8 - 2026-09-08

### Security

- Consume the canonical attestation gate instead of carrying a copy of it ([pm-slack-gmno](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/chores/pm-slack-gmno.toon))

### Other

- Harden the attestation consumer suite to match the rest of the converged fleet ([pm-slack-z1pl](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/chores/pm-slack-z1pl.toon))

### Dependencies

- Bump pm-ops from 2026.8.17 to 2026.9.2 ([#95](https://github.com/unbraind/pm-slack/pull/95))
- Bump pm-changelog from 2026.8.22 to 2026.9.2 ([#97](https://github.com/unbraind/pm-slack/pull/97))

## 2026.9.6 - 2026-09-06

### Dependencies

- Bump @types/node from 26.4.0 to 26.4.1 ([#94](https://github.com/unbraind/pm-slack/pull/94))

## 2026.9.4 - 2026-09-04

### Fixed

- Bound sleep helper so setTimeout never receives an unbounded server-controlled delay (CodeQL js/resource-exhaustion, index.ts:1176) ([pm-slack-7hrn](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/issues/pm-slack-7hrn.toon))

## 2026.9.1 - 2026-09-01

### Fixed

- A Slack Retry-After header can park the process for weeks, because the delay we control is clamped and the delay a server controls is not ([pm-slack-m43u](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/issues/pm-slack-m43u.toon))
- This repository has never produced a static analysis, because it runs no CodeQL workflow ([pm-slack-ziy6](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/issues/pm-slack-ziy6.toon))
- Group codeql-action bumps into one pull request to end the split-PR deadlock ([pm-slack-0o62](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/issues/pm-slack-0o62.toon))

### Dependencies

- Bump pm-changelog from 2026.8.17 to 2026.8.22 ([#89](https://github.com/unbraind/pm-slack/pull/89))

## 2026.8.31 - 2026-08-31

### Closed

- Closed: The release changelog remained Unreleased after the release tag was created ([pm-slack-53pp](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/issues/pm-slack-53pp.toon))

### Dependencies

- Bump @unbrained/pm-cli from 2026.8.22 to 2026.8.27 ([#85](https://github.com/unbraind/pm-slack/pull/85))
- Bump @types/node from 26.2.0 to 26.4.0 ([#84](https://github.com/unbraind/pm-slack/pull/84))

## 2026.8.29 - 2026-08-29

### Fixed

- Rebase suffix-stable changelog release verification ([pm-slack-n47a](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/issues/pm-slack-n47a.toon))
- Harden publish scanner and preserve audit history ([pm-slack-lzun](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/issues/pm-slack-lzun.toon))
- Preserve append-only provenance history during review repair ([pm-slack-muxy](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/issues/pm-slack-muxy.toon))
- A failed provenance publish silently falls back to an unattested one ([pm-slack-i9sz](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/issues/pm-slack-i9sz.toon))
- Stabilise the changelog gate release date by deriving it from the calendar version instead of the clock ([pm-slack-tfrk](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/issues/pm-slack-tfrk.toon))

## 2026.8.28 - 2026-08-28

### Fixed

- changelog scripts read the pm workspace with default budgets instead of canonical complete reads ([pm-slack-wwrw](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/issues/pm-slack-wwrw.toon))

### Other

- Drop inert pm manifest key and guard the closed manifest vocabulary ([pm-slack-kaku](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/chores/pm-slack-kaku.toon))

### Closed

- Closed: The identity gate deadlocks the one remediation its own failure message prescribes ([pm-slack-fopw](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/issues/pm-slack-fopw.toon))

### Dependencies

- Bump pm-changelog from 2026.8.12 to 2026.8.17 ([#72](https://github.com/unbraind/pm-slack/pull/72))
- Bump pm-ops from 2026.8.10 to 2026.8.17 ([#71](https://github.com/unbraind/pm-slack/pull/71))
- Bump @types/node from 26.1.2 to 26.2.0 ([#63](https://github.com/unbraind/pm-slack/pull/63))
- Bump pm-changelog from 2026.8.6 to 2026.8.12 ([#62](https://github.com/unbraind/pm-slack/pull/62))
- Bump pm-ops from 2026.8.8 to 2026.8.10 ([#61](https://github.com/unbraind/pm-slack/pull/61))

## 2026.8.17 - 2026-08-17

### Fixed

- The pm CLI compatibility floor was declared only in peerDependencies, which only npm enforces, and not in manifest.json pm_min_version, which is the field the CLI enforces ([pm-slack-4big](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/issues/pm-slack-4big.toon))

## 2026.8.16 - 2026-08-16

### Fixed

- A slack posting command can silently lose its preflight webhook gate when the override scope drifts from the declared commands ([pm-slack-wymh](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/issues/pm-slack-wymh.toon))

## 2026.8.15 - 2026-08-15

### Fixed

- Scope preflight override to pm-slack's owned commands ([pm-slack-wvog](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/issues/pm-slack-wvog.toon))

## 2026.8.10 - 2026-08-10

### Fixed

- The mandatory docstring gate could skip its own scan and still exit zero ([pm-slack-3eco](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/issues/pm-slack-3eco.toon))

### Other

- Adopt the canonical pm-ops docstring gate ([pm-slack-hdqx](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/tasks/pm-slack-hdqx.toon))

## 2026.8.7 - 2026-08-07

### Other

- Gate CI on strict tracked pm project health ([pm-slack-k8yl](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/chores/pm-slack-k8yl.toon))

## 2026.8.4 - 2026-08-04

### Other

- Resolve pm-changelog to the release that derives release dates in UTC ([pm-slack-vrdp](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/chores/pm-slack-vrdp.toon))

## 2026.8.3 - 2026-08-03

### Dependencies

- Bump pm-changelog from 2026.7.25 to 2026.7.29 ([#50](https://github.com/unbraind/pm-slack/pull/50))
- Bump @types/node from 26.1.1 to 26.1.2 ([#51](https://github.com/unbraind/pm-slack/pull/51))

## 2026.8.1 - 2026-08-01

### Fixed

- Release commits discard the rebuilt dist, so the git-install path serves the previous version ([pm-slack-il1n](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/issues/pm-slack-il1n.toon))

## 2026.7.31 - 2026-07-31

No changes.

## 2026.7.29 - 2026-07-29

### Added

- Enforce a real coverage gate by running tests against TypeScript sources ([pm-slack-e5gh](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/features/pm-slack-e5gh.toon))

### Other

- Adopt pm-cli 2026.7.29 ([pm-slack-j7ia](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/chores/pm-slack-j7ia.toon))

## 2026.7.28 - 2026-07-28

### Other

- Adopt pm-cli 2026.7.28 ([pm-slack-rhci](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/chores/pm-slack-rhci.toon))
- Eliminate the last source any with real SDK handler context types ([pm-slack-1nns](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/chores/pm-slack-1nns.toon))

## 2026.7.27 - 2026-07-27

### Removed

- Adopt pm-cli 2026.7.26 typed authoring contracts and remove the any-cast defineExtension shim ([pm-slack-5il8](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/tasks/pm-slack-5il8.toon))

### Closed

- Closed: slack notify, slack test, and slack digest fail to register on pm-cli 2026.7.27 because they redeclare the host-owned --json global ([pm-slack-e78x](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/issues/pm-slack-e78x.toon))

## 2026.7.26 - 2026-07-26

### Other

- Enable governance duplicate-detection advisory mode and adopt pm-cli 2026.7.25 ([pm-slack-lnly](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/chores/pm-slack-lnly.toon))

### Dependencies

- Bump pm-changelog from 2026.7.24 to 2026.7.25 ([#36](https://github.com/unbraind/pm-slack/pull/36))

## 2026.7.25 - 2026-07-25

### Fixed

- Block Kit section fields are never truncated and use the wrong limit constant (2000 not 3000) ([pm-slack-mkeb](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/issues/pm-slack-mkeb.toon))

### Other

- Adopt --respect-item-release in changelog scripts and close the shipped-but-stale Block Kit truncation tracker ([pm-slack-v524](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/chores/pm-slack-v524.toon))

## 2026.7.23 - 2026-07-23

### Other

- Adopt pm field-aware merge driver for multi-agent branch-merge safety ([pm-slack-zi5t](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/chores/pm-slack-zi5t.toon))

### Closed

- Closed: Recommend pm merge reconcile (2026.7.22) over raw history-repair in Multi-agent merge safety docs ([pm-slack-nyfb](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/issues/pm-slack-nyfb.toon))

## 2026.7.22 - 2026-07-22

No changes.

## 2026.7.20 - 2026-07-20

### Dependencies

- Bump actions/setup-node from 6 to 7 ([#28](https://github.com/unbraind/pm-slack/pull/28))
- Bump pm-changelog from 2026.7.11 to 2026.7.18 ([#29](https://github.com/unbraind/pm-slack/pull/29))
- Bump @unbrained/pm-cli from 2026.7.11 to 2026.7.18 ([#30](https://github.com/unbraind/pm-slack/pull/30))

## 2026.7.19 - 2026-07-19

### Added

- Hands-on functional test pass 2026-05-29 (real data) ([pm-slack-96i1](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/features/pm-slack-96i1.toon))
- Add --mention-map flag/PM_SLACK_MENTION_MAP env + dedup webhook-unset stderr notice ([pm-slack-dmgv](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/features/pm-slack-dmgv.toon))

### Other

- Harden release bun-verify so registry-mirror lag cannot block the GitHub release ([pm-slack-bfsb](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/chores/pm-slack-bfsb.toon))

## 2026.7.13 - 2026-07-13

### Dependencies

- Bump pm-changelog from 2026.7.10 to 2026.7.11 ([#26](https://github.com/unbraind/pm-slack/pull/26))
- Bump @unbrained/pm-cli from 2026.7.10 to 2026.7.11 ([#27](https://github.com/unbraind/pm-slack/pull/27))

## 2026.7.11 - 2026-07-11

### Dependencies

- Bump typescript from 6.0.3 to 7.0.2
- Bump @types/node from 25.9.2 to 26.1.1
- Bump pm-changelog from 2026.6.30 to 2026.7.10
- Bump @unbrained/pm-cli from 2026.7.5 to 2026.7.10
- Bump actions/checkout from 6 to 7

## 2026.7.10 - 2026-07-10

### Other

- Full-cycle hardening wave: pm-slack ([pm-slack-r3pz](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/tasks/pm-slack-r3pz.toon))

## 2026.7.7 - 2026-07-07

### Other

- Production-readiness audit 2026-05-28 ([pm-slack-v7nq](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/tasks/pm-slack-v7nq.toon))

## 2026.7.6 - 2026-07-06

### Fixed

- Fix release CI ordering (publish-before-tag) ([pm-slack-4w14](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/tasks/pm-slack-4w14.toon))

### Other

- Align Node engine with pm CLI runtime ([pm-slack-wyhk](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/tasks/pm-slack-wyhk.toon))
- Regenerate CHANGELOG after pm close item ([pm-slack-xhc9](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/tasks/pm-slack-xhc9.toon))

## 2026.6.14 - 2026-06-14

No changes.

## 2026.6.13 - 2026-06-13

### Other

- Daily Release publish step runs prepublishOnly post-tag: align npm publish with --ignore-scripts ([pm-slack-bff1](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/tasks/pm-slack-bff1.toon))

## 2026.6.10 - 2026-06-10

No changes.

## 2026.6.9 - 2026-06-09

No changes.

## 2026.6.8 - 2026-06-08

No changes.

## 2026.6.7 - 2026-06-07

### Added

- Retry transient Slack webhook delivery failures ([pm-slack-bfa8](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/features/pm-slack-bfa8.toon))

### Fixed

- Block Kit messages aren't truncated to Slack limits → oversized content is silently rejected (HTTP 400) ([pm-slack-gx2h](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/issues/pm-slack-gx2h.toon))

### Other

- Harden release readiness checks ([pm-slack-8rob](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/chores/pm-slack-8rob.toon))
- Align package dependencies to pm CLI/SDK 2026.6.6 ([pm-slack-yj5o](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/chores/pm-slack-yj5o.toon))

## 2026.6.5 - 2026-06-05

No changes.

## 2026.6.4-1 - 2026-06-04

### Added

- preflight: fail-fast Slack webhook validation gate ([pm-slack-676l](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/features/pm-slack-676l.toon))

## 2026.6.4 - 2026-06-04

### Added

- Lifecycle event taxonomy + assignee mentions + action buttons ([pm-slack-c3q7](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/features/pm-slack-c3q7.toon))

## 2026.6.3 - 2026-06-02

### Added

- Digest reads pm store toon/json files directly (no new SDK service) ([pm-slack-06ti](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/decisions/pm-slack-06ti.toon))
- Deep feature enhancement 2026-06-03 ([pm-slack-l3ux](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/features/pm-slack-l3ux.toon))

### Other

- Best-effort hook policy unchanged; strict creds only in test/digest real-post ([pm-slack-b08f](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/decisions/pm-slack-b08f.toon))
- Routing model: PM_SLACK_ROUTES JSON map + per-event channel override ([pm-slack-i3ir](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/decisions/pm-slack-i3ir.toon))
- Unit tests + README + functional test + release 2026.6.3 ([pm-slack-ffs4](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/tasks/pm-slack-ffs4.toon))
- Strict missing-creds CommandError for real posts; keep best-effort hook ([pm-slack-7fk4](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/tasks/pm-slack-7fk4.toon))
- slack digest command: activity summary over --since/--days ([pm-slack-nga4](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/tasks/pm-slack-nga4.toon))
- slack test command: offline preview, no network, --json ([pm-slack-36xw](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/tasks/pm-slack-36xw.toon))
- Event/type routing to multiple webhooks/channels (PM_SLACK_ROUTES) ([pm-slack-747x](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/tasks/pm-slack-747x.toon))
- Format toggle: --format text\|blockkit for hook + commands ([pm-slack-1fbz](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/tasks/pm-slack-1fbz.toon))

## 2026.6.2 - 2026-06-02

### Added

- Add afterCommand notification hook + slack notify command with Block Kit ([pm-slack-b3y5](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/features/pm-slack-b3y5.toon))

## 2026.5.31 - 2026-05-31

No changes.

## 2026.5.30 - 2026-05-30

No changes.

## 2026.5.29 - 2026-05-29

### Fixed

- Close/block Slack reasons always show 'no reason given' (data-shape mismatch) ([pm-slack-ssby](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/issues/pm-slack-ssby.toon))

## 2026.5.28 - 2026-05-28

### Added

- Add publish retry + provenance fallback to release workflow ([pm-slack-50tg](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/tasks/pm-slack-50tg.toon))

## 2026.5.27 - 2026-05-27

### Added

- Add bun-install verification to release workflow ([pm-slack-s716](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/tasks/pm-slack-s716.toon))

## 2026.5.26 - 2026-05-26

### Fixed

- ci: fix release workflow step ordering ([pm-slack-tw6n](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/tasks/pm-slack-tw6n.toon))

### Other

- Release readiness hardening for pm-slack ([pm-slack-uont](https://github.com/unbraind/pm-slack/blob/main/.agents/pm/tasks/pm-slack-uont.toon))
