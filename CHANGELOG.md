# Changelog

## 0.1.0 — 2026-12-14

First public release, published as `@runfa.li/dsh-soul` (the unscoped `dsh-soul`
name on npm belongs to another project). The scope is packaging only: the
composition row id and the settings namespace stay `dsh-soul`, so a profile that
already has cards keeps them.

- Persona cards: Markdown cards stored in the `dsh-soul` settings namespace, resolved per session, then per workspace, then the default card, and injected as the single `dsh-soul:persona` prompt section that is re-resolved on every turn — editing a card applies from the next turn, with no restart and no new session.
- Settings card on the component row: create, rename, edit, delete and set-default, per-workspace choices with a stale marker, and the two toggles (session switcher visibility, skip in child sessions).
- Per-session switcher in the chat header and on the new-session page, writing one key per action (`sessions.<id>` / `workspaces.<path>`) and confirming against a fresh snapshot instead of trusting the write's return value.
- `persona_read`, a read-only tool: the model can read its active card and its source layer, and has no way to write one.
- Localization: the settings card and both switchers follow the host language through `ctx.locale` (Chinese and English dictionaries with identical keys), and the plugin manager metadata ships `locale/zh.json` and `locale/en.json`.
- Compatibility: DSH `^0.3.0-rc.1` (plus the `0.2.x` line listed in `dsh.compatibility`), Node `>=20.18`, React 18 as a peer, desktop profile.

## Releases and tags

Two numbers, deliberately not the same:

- **npm version** — the `##` heading above and `package.json`. It counts this plugin's
  own releases; `0.1.0` is the first public one. Its only job is to be a version npm
  does not have yet: `publish.yml` publishes exactly when the registry answers "not
  found" for it, and a re-push of the same version is skipped rather than failed.
- **git tag** — names the DSH line the build was validated against: `v0.3.0-rc.1` for
  this release, the same line `engines.dsh` and `dsh.compatibility` declare. It says
  nothing about the npm version, so a plugin `0.1.0` can carry a `v0.3.0-rc.1` tag.

`v0.3.0-rc.1` and `0.1.0` therefore describe the same build: the tag answers "which
harness", the version answers "which plugin release".
