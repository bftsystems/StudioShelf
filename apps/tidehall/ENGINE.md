# Maintaining Tidehall’s browser engine

Players need only the hosted site. These instructions are for maintainers rebuilding the files served by GitHub Pages. All commands start in `apps/tidehall` on a test branch. Keep the live build in place until the candidate passes.

## Sources

[Build metadata](play/build.js) records the source revisions. The 2026-12-31 build uses the following inputs.

| Component | Revision |
| --- | --- |
| [Manabrew browser bridge](https://github.com/witchesofthehill/manabrew/tree/f76ebadfea513b8c9d603f1d48fa0d1a8fb7f764) | `f76ebadfea513b8c9d603f1d48fa0d1a8fb7f764` |
| [Forge submodule](https://github.com/witchesofthehill/forge/tree/829569983f1f2d79e6771c5c957c3c4b2515a547) | `829569983f1f2d79e6771c5c957c3c4b2515a547` |
| [Newer upstream scripts](https://github.com/Card-Forge/forge/tree/e13175b6b7ea8a11a4c34b7d9e69b922d3181498) | `e13175b6b7ea8a11a4c34b7d9e69b922d3181498` |

Use Linux x86-64, Node 24, Python 3, Maven 3.9.11, Rust with Cargo, gzip, Binaryen 123 and Oracle GraalVM Web Image `jdk-25i3-25.0.4.1-ea.03`. Set `WEBIMAGE_GRAALVM_HOME` to the extracted JDK and put Binaryen’s bin directory on PATH. The native compiler uses up to 5,100 MB of Java heap. Leave additional memory for the host and compiler tools.

## Automatic updates

[Update Tidehall Forge](../../.github/workflows/tidehall-update.yml) runs daily at 09:17 UTC. **Run workflow** on main checks immediately. A push to the workflow file only checks and tests. It cannot publish. The separate daily coverage report still tracks new paper cards and desktop changes.

1. Resolve Manabrew’s main commit and read the Forge submodule at that exact commit. If Forge is unchanged, stop. Otherwise require all changed source revisions to descend from the installed ones. Pin the current Card-Forge source for the supplemental scripts.
2. Build on a disposable, read-only runner. The [toolchain installer](tools/build-candidate.sh) checks both download digests. Upload only the seven engine files.
3. On a fresh read-only runner, [stage the release](tools/stage-engine.mjs), check for lost names, new exclusions and approximations, then run the rules, interface, simulation and resume tests. The tests cover specific scenarios, not every possible card interaction.
4. On a separate runner, reconstruct the exact tested Git tree without executing the new engine. Push a single fast-forward commit and request a Pages build. Verify the public version. A concurrent change to main blocks the push. Rerun against the new main.
5. Saved games use their original build. The last three releases are kept under `engine/archive/`. [Archive metadata](play/archives.js) records each build’s original source revisions and modification date. Only the chosen release downloads in the browser.

Check the Actions log if discovery, compilation or testing fails. The installed build stays in place. Review incompatible source changes manually. If the push succeeded but the Pages check failed, inspect the Pages deployment and request a rebuild of main. To pause promotions, disable **Update Tidehall Forge** in Actions. Disable it before reverting a faulty release until the problem is fixed.

## Manual rebuild

Use fresh source directories outside the website. The build script edits the Manabrew checkout. The only Java adaptation reads the existing per-match file stream from the worker. This avoids initializing every script in every game. See [the patch](tools/runtime-assets.py) and [notices](NOTICE.txt).

```sh
git clone https://github.com/witchesofthehill/manabrew.git /tmp/tidehall-bridge
git -C /tmp/tidehall-bridge checkout f76ebadfea513b8c9d603f1d48fa0d1a8fb7f764
git -C /tmp/tidehall-bridge submodule update --init forge
git -C /tmp/tidehall-bridge/forge rev-parse HEAD
git clone https://github.com/Card-Forge/forge.git /tmp/tidehall-cards
git -C /tmp/tidehall-cards checkout e13175b6b7ea8a11a4c34b7d9e69b922d3181498
bash tools/build-browser.sh /tmp/tidehall-bridge
node tools/pack-engine.mjs /tmp/tidehall-bridge/forge /tmp/tidehall-cards
```

For an existing harness JAR, pass `--built-jar` after the bridge path. This release generated the protocol with the three Rust protocol crates and their locked dependencies, ran `node scripts/gen-harness-prompts.mjs forge-harness/src/main/java` and built the JAR with `mvn -pl forge-harness -am package -DskipTests`. The browser tests below exercise the resulting executable. The normal script runs the upstream harness checks too.

On upgrades, check the protocol changes, refresh the pins, notices and date, and review any changes to the list of excluded scripts. The packer preserves the engine’s own scripts and screens additional upstream scripts for unknown terms. This heuristic cannot prove correctness. Do not clear an exclusion to get a deck past validation. Verify the full behavior in a match first.

## Verify and release

```sh
node play/release-checks.mjs
node play/engine-checks.mjs
node play/checks.mjs 1
node play/checks.mjs 1 --four
node play/checks.mjs 1 --four --practice
node play/checks.mjs 1 --four --tactical
node checks.mjs
node tools/engine-audit.mjs
node tools/set-audit.mjs
```

The [paper fixture](play/empower-list.js) records [Scryfall’s Empower search](https://scryfall.com/search?q=game%3Apaper+keyword%3A%22empower+jace%22). Review additions before changing its expected count. The integration test verifies all fixture names, checks the native operation in each script, and runs two seeded matches. It verifies the same token gains loyalty twice and a sideboard card moves to its owner’s hand. Test both sizes of screen and play a host/guest match before promoting a candidate.

The scheduled [rules workflow](../../.github/workflows/tidehall.yml) checks the upstream Forge commits and recent releases daily. A change in the upstream repository may be unrelated to rules. Review the reports in the **tidehall-coverage** artifact. No job promotes an untested engine.

Commit the launcher, both halves of the compressed module, both data files, both exception lists, version stamp, bridge code and tests together. The stamp includes all seven engine files. The same build must run on each device. Users can check the version under **Rules & engine**.

## Rollback

Keep each release in one commit. To undo a bad release, create a branch from current main and run `git revert <release-commit>` with the actual release SHA. Resolve any conflicts while keeping unrelated changes. Run the checks for the restored revision and publish the revert after verification. The previous Tidehall release is [a0c4e6af](https://github.com/bftsystems/StudioShelf/commit/a0c4e6af6d5b8342d9bd2352518c39564afefe43). Never mix an old module with new card data or force-push over other commits. After rollout verify the published version and a fresh match. Browser saves retain their original engine identifier.
