<p align="center">
  <img src="docs/assets/copilot-icon.png" width="88" height="88" alt="Copilot Changelog CLI">
</p>

<h1 align="center">Copilot Changelog CLI</h1>
<p align="center">
  <strong>The changelog. Ready to present.</strong><br>
  Turn GitHub Copilot updates into AI-edited PowerPoint briefings<br>
  with speaker notes and an optional searchable offline website.
</p>

<p align="center">
  <a href="https://congiuluc.github.io/github-updates-cli/"><strong>Documentation</strong></a> ·
  <a href="https://congiuluc.github.io/github-updates-cli/#usage">Quick start</a> ·
  <a href="https://github.com/congiuluc/github-updates-cli/releases">Releases</a> ·
  <a href="https://github.com/congiuluc/github-updates-cli/issues">Report an issue</a>
</p>

<p align="center">
  <a href="https://github.com/congiuluc/github-updates-cli/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/congiuluc/github-updates-cli/actions/workflows/ci.yml/badge.svg?branch=main"></a>
  <a href="https://congiuluc.github.io/github-updates-cli/"><img alt="Documentation deployment" src="https://github.com/congiuluc/github-updates-cli/actions/workflows/pages.yml/badge.svg"></a>
  <a href="https://congiuluc.github.io/github-updates-cli/#install"><img alt="Node.js 24 LTS, minimum 24.21.0" src="https://img.shields.io/badge/Node.js-24.21.0%2B%20LTS-6930c3?logo=node.js"></a>
  <img alt="Windows, Linux, macOS" src="https://img.shields.io/badge/platforms-Windows%20%7C%20Linux%20%7C%20macOS-625c71">
</p>

---

## From updates to a briefing

| Collect | Present | Recover |
| --- | --- | --- |
| Collect the Copilot changelog, optional RSS/Atom feeds and AI & ML articles; preview and filter before spending. | Both decks group updates by topic, newest first. **Cloud · GitHub repos** is reserved for cloud-only features requiring a GitHub-hosted repository. | Reuse accepted content, cap credits, and resume or schedule incremental briefings. |

Copilot's first prompt separates the topic from the detail layout and includes the validator's exact word/character limits, plus a final compliance checklist. Model sections begin with source-backed model and retirement summaries, paginated when needed; older saved content may need regeneration for per-model mappings. Copilot App has its own topic; GitHub-hosted coding-agent and review workflows requiring a GitHub repository belong in the cloud topic. Retries remain a safety net, not a guarantee: rejected content receives error feedback rather than mechanical trimming. If final review fails, the CLI warns, skips the article and continues. Timeouts are not retried on a potentially busy session.

## Get started

**Requirements:** Node.js **24 LTS, version 24.21.0 or newer within 24.x**, and an authenticated GitHub Copilot account for AI enrichment. Self-contained release packages include Node.js. CI and bundled runtimes use the version pinned in [.node-version](.node-version).

From a local checkout:

```shell
npm ci
npm run build
npm install --global .
copilot-changelog --from 2026-08-01 --to 2026-08-31
```

Prefer a packaged install? See [platform downloads and authentication](https://congiuluc.github.io/github-updates-cli/#install). This README describes the current source; published releases may lag behind. Check `copilot-changelog --help` for installed options, or build from source to use newer features. Publishing the docs does not update installed CLI packages.

### Make it yours

```shell
# Canadian French slides, multilingual notes, and an offline website
copilot-changelog --from 2026-08-01 --to 2026-08-31 --slides-language fr-CA --speaker-notes-languages fr-CA,ja,ar --website

# Retry missing slides without regenerating accepted content
copilot-changelog --from 2026-08-01 --to 2026-08-31 --resume

# Add one or more RSS feeds alongside the changelog (URLs or local XML files)
copilot-changelog --rss https://example.com/news.xml https://example.org/releases.xml

# Opt into GitHub Blog AI & ML articles (disabled by default)
copilot-changelog --include-ai-ml
```

Examples use long options for clarity; **case-sensitive short aliases** remain available in the [complete option reference](https://congiuluc.github.io/github-updates-cli/#cli-reference).

**Italian skill deck (opt-in):** Install Python 3.9+ and run `python -m pip install python-pptx` (which also installs Pillow), then `copilot-changelog skill --from 2026-08-01 --to 2026-08-31`. For optional PNG previews, install `render-pptx==0.2.0` and add `--preview`; these approximate images can differ from or omit content in PowerPoint. QA checks are static only. The bundled skill retains its **Personal use** license notice; Python is not bundled. See the [skill guide](https://congiuluc.github.io/github-updates-cli/#skill-mode) for prerequisites, topic-based output, resume and QA details.

`--rss` accepts RSS and Atom, including repeated occurrences. `--include` / `--exclude` filter titles before the global `--limit`; otherwise all in-range articles are eligible. `--full-articles` fetches linked pages instead of embedded feed text. `--feed` replaces the base changelog; `--rss` and `--include-ai-ml` can still add to it. By default, changelog discovery reads each year archive covered by the date range and filters Copilot entries locally. The optional blog source is the [GitHub Blog AI & ML index](https://blog.github.com/ai-and-ml/).

Languages accept canonical BCP 47 locale tags, such as `de`, `pt-BR`, `zh-Hant` and `ar`, not a fixed language list. AI also localizes slide headings and introductory notes; translation quality depends on the model. When resuming, keep the original locale, model and source options. `--no-ai` does not translate source text and uses English template fallbacks where built-in translations are unavailable.

AI enrichment defaults to **3 concurrent workers**; use `--concurrency 1` for sequential processing (allowed range: 1-8). Interactive terminals show a **WinGet-style block bar**, percentage, article counter, elapsed time and worker rows. Cyan means information, green success, yellow warnings/retries and red failures. `NO_COLOR` disables colors; redirected output and `TERM=dumb` stay plain. `--verbose` keeps scrolling logs and raw JSON traces. The final summary offers an **Open deck** link and a `--resume` reminder for pending articles.

AI runs report cumulative credits across resume. `--max-credits` stops new requests at a soft limit; active calls may overshoot. Missing billing data pauses budgeted runs rather than assuming calls are free. Budget pauses retain the checkpoint and exit with code 2. Accepted content is cached by source and generation settings; `--no-cache` disables reuse and `--restart` requests new content.

### Repeatable briefings

```shell
copilot-changelog --config examples/profiles.json --profile team --dry-run
copilot-changelog --config examples/profiles.json --profile executive --max-credits 5 --review-only --export-json review.json
copilot-changelog --import-json review.json --website
copilot-changelog --import-json review.json --regenerate https://example.com/article --regenerate-field summary --export-json revised.json
copilot-changelog --config examples/profiles.json --profile team --since-last-run --resume
```

Start with the [sample profiles](examples/profiles.json). Profiles, preview, budgets, editable content, evidence and targeted regeneration are explained in the [workflow guide](https://congiuluc.github.io/github-updates-cli/#review-content). [Scheduling templates](https://congiuluc.github.io/github-updates-cli/#automation) are opt-in: nothing registers a task or starts a schedule automatically. Replace the regeneration URL with one listed in your exported JSON.

Files are written to `output/`: a `.pptx` deck, a `.trace.jsonl` log, and optional `.html` digest. **Review trace logs before sharing:** they contain prompts and generated text.

Use `copilot-changelog update --check` to check releases and `copilot-changelog update --status` to identify the exact installed copy and its last update result. Deferred installer/portable updates verify the installed version; source checkouts and Scoop/Homebrew-managed files are not overwritten. `copilot-changelog unlock "<reported-lock-path>"` safely removes a stale local run lock without deleting its checkpoint. Stable releases prepare [opt-in WinGet, npm, Scoop and Homebrew distribution](https://congiuluc.github.io/github-updates-cli/#distribution).

## Explore the documentation

The online guide shows one section at a time, selected from the sidebar or search results. Section links and browser Back/Forward work as usual. Printing or disabling JavaScript shows the complete guide.

| Start here | Go deeper |
| --- | --- |
| [Installation](https://congiuluc.github.io/github-updates-cli/#install) | [Every CLI option](https://congiuluc.github.io/github-updates-cli/#cli-reference) |
| [Quick start](https://congiuluc.github.io/github-updates-cli/#usage) | [AI review and corrections](https://congiuluc.github.io/github-updates-cli/#review) |
| [Presentation design](https://congiuluc.github.io/github-updates-cli/#presentation) | [Resume and troubleshooting](https://congiuluc.github.io/github-updates-cli/#resume) |
| [Development](https://congiuluc.github.io/github-updates-cli/#development) | [Packaging and releases](https://congiuluc.github.io/github-updates-cli/#packaging) |

## Contribute

```shell
npm run typecheck
npm test
npm run build
```

See the [maintainer guide](CONTRIBUTING.md) for architecture, state contracts and testing. The CLI lives in [src/](src/), workflow templates in [examples/](examples/), platform scripts in [packaging/](packaging/), and the complete static documentation in [docs/](docs/).

**Update the published docs:** push changes under `docs/` to `main`, or run [Deploy documentation](.github/workflows/pages.yml) manually. Preview [docs/index.html](docs/index.html) locally first. For a fork or a new site, follow the [publishing checklist](https://congiuluc.github.io/github-updates-cli/#github-pages).

---

<sub>Built with the GitHub Copilot SDK. Independent project; not an official GitHub product. GitHub and Copilot are trademarks of GitHub, Inc.</sub>
