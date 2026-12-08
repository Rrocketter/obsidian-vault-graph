# Submission notes for the Obsidian community directory

Nothing here has been submitted. The owner submits after the release steps in `PUBLISH-SPEC.md`, section E.6, of the vault-graph-mcp repository.

## Before submitting

1. Publish `vault-graph-mcp@0.2.0` to npm, then pin it here: `npm install --save-dev --save-exact vault-graph-mcp@0.2.0`.
2. `npm run check`, `npm run smoke` and `npm run release:check` must all pass.
3. Take the screenshot `images/settings.png` that the README links to.
4. Test in a throwaway vault (checklist in `PUBLISH-SPEC.md`, F.2).
5. Sign in at https://community.obsidian.md, link GitHub, and confirm that the id `vault-graph-mcp` and the name "Vault Graph MCP" are free. If not, switch to the fallback pair `link-graph-mcp` / "Link Graph MCP" before the first tag. The id cannot change after publishing.
6. Push `main`, then tag: `git tag -a 0.1.0 -m "0.1.0" && git push origin 0.1.0`. The tag has no `v` prefix. The release workflow creates a draft release with `main.js`, `manifest.json` and `styles.css`. Publish the draft.

## Primary route: the portal

Go to https://community.obsidian.md, choose "Add plugin" and enter `Rrocketter/obsidian-vault-graph`. The directory reads `manifest.json` from the default branch and runs an automated review. Fix each error with a new release under a higher version.

## Fallback route: pull request to obsidianmd/obsidian-releases

Use it only if the portal says that this repository still takes submissions. `community-plugins.json` appears to be mirrored from the directory by a bot, so such a pull request may be closed without review.

Entry, added at the end of the array:

```json
{
  "id": "vault-graph-mcp",
  "name": "Vault Graph MCP",
  "author": "Rahul Gupta",
  "description": "Serve your vault's link graph to AI assistants through a local, read-only MCP endpoint: backlinks, link paths, hubs, orphans and keyword search.",
  "repo": "Rrocketter/obsidian-vault-graph"
}
```

Pull request title: `Add plugin: Vault Graph MCP`

Pull request body:

```markdown
# I am submitting a new Community Plugin

## Repo URL

Link to my plugin: https://github.com/Rrocketter/obsidian-vault-graph

## Release checklist

- [x] I have tested the plugin on
  - [x] macOS
  - [ ] Windows
  - [ ] Linux
  - [ ] Android (not applicable: desktop only)
  - [ ] iOS (not applicable: desktop only)
- [x] My GitHub release contains all required files (as individual files, not zipped): `main.js`, `manifest.json`, `styles.css`
- [x] The GitHub release name matches the exact version number in my `manifest.json` (no `v` prefix)
- [x] The `id` in my `manifest.json` matches the `id` in the `community-plugins.json` file
- [x] My README.md describes the plugin's purpose and gives clear usage instructions
- [x] I have read the developer policies at https://docs.obsidian.md/Developer+policies and checked my plugin against them
- [x] I have read the tips in https://docs.obsidian.md/Plugins/Releasing/Plugin+guidelines and have self-reviewed my plugin
- [x] I have added a license in the LICENSE file
- [x] My project respects the license of any code it uses. It bundles `vault-graph-mcp` (MIT, same author), `@modelcontextprotocol/sdk` (MIT) and `zod` (MIT)

Notes for reviewers: the plugin is desktop only. It opens a loopback port protected by a bearer token, makes no outgoing network request, never writes to the vault and downloads nothing. The README has a Disclosures section.
```

Tick the Windows and Linux boxes only after someone has tested there.

## Things a reviewer may raise

- **Node.js `fs` instead of the Vault API.** The plugin runs the same engine as the npm server, which reads files with `node:fs`. The plugin never writes. The vault adapter is used once, to get the base path. The README explains this.
- **`new Function(` and regex lookbehind in `main.js`.** They come from bundled dependencies (`ajv` through the MCP SDK, and the engine's tag pattern plus `zod-to-json-schema`). The repository's own source has none, and `scripts/check-bundle.mjs` keeps the counts from rising. If the review blocks on `new Function(`, alias `ajv` to a stub in `esbuild.config.mjs` and give the SDK a validator that does not compile code.
- **Local port.** Disclosed in the README. The plugin listens on `127.0.0.1` only and needs a bearer token.
- **Settings tab.** It uses `display()`, so the warning `prefer-setting-definitions` shows. The declarative settings API needs Obsidian 1.13, and the plugin supports 1.11.4 and newer.
