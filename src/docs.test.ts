import { access, readFile } from "node:fs/promises";
import { isAbsolute, relative, resolve } from "node:path";
import { expect, test } from "vitest";
import { parseHtml } from "./html-dom.js";

const root = resolve(import.meta.dirname, "..");
const docsRoot = resolve(root, "docs");
const html = await readFile(resolve(docsRoot, "index.html"), "utf8");
const document = parseHtml(html);
const readme = await readFile(resolve(root, "README.md"), "utf8");
const all = (selector: string) => Array.from(document.querySelectorAll(selector));
const text = (selector: string) => document.querySelector(selector)?.textContent ?? "";

test("documentation preserves unique and working navigation anchors", () => {
  const ids = all("[id]").map((element) => element.getAttribute("id"));
  expect(new Set(ids).size).toBe(ids.length);
  const hashes = all('a[href^="#"]').map((element) => element.getAttribute("href")!.slice(1));
  for (const id of hashes) expect(ids, `Missing anchor ${id}`).toContain(id);
  for (const id of ["features", "presentation", "install", "usage", "release"]) expect(ids).toContain(id);
  for (const section of all(".doc-section")) {
    const headingId = section.getAttribute("aria-labelledby");
    expect(headingId, "Each documentation section needs an accessible heading").toBeTruthy();
    expect(ids).toContain(headingId);
  }
});

test("documentation assets resolve under a project Pages subpath", async () => {
  const base = new URL("https://example.github.io/github-updates-cli/");
  const assets = all("img[src], script[src], link[href]").map((element) =>
    element.getAttribute("src") ?? element.getAttribute("href")!);
  for (const asset of assets) {
    const url = new URL(asset, base);
    expect(url.origin).toBe(base.origin);
    expect(url.pathname).toMatch(/^\/github-updates-cli\//);
    const path = resolve(docsRoot, decodeURIComponent(url.pathname.slice(base.pathname.length)));
    const child = relative(docsRoot, path);
    expect(isAbsolute(child) || child.startsWith("..")).toBe(false);
    await expect(access(path)).resolves.toBeUndefined();
  }
});

test("all CLI options are documented in the complete guide", async () => {
  const cli = await readFile(resolve(root, "src", "cli.ts"), "utf8");
  const options = [...cli.matchAll(/(?:\.option\(|new Option\()\s*["']([^"']+)/g)]
    .flatMap((match) => match[1].match(/--[a-z][a-z-]*/g) ?? []);
  expect(options.length).toBeGreaterThanOrEqual(16);
  const reference = text("#cli-reference");
  for (const option of new Set(options)) expect(reference, `Missing ${option}`).toContain(option);
  for (const id of ["sources", "profiles-preview", "review", "review-content", "automation", "outputs", "resume", "timeouts", "updates",
    "troubleshooting", "development", "packaging", "github-pages", "security"]) {
    expect(text(`#${id}`).trim().length).toBeGreaterThan(100);
  }
});

test("source documentation makes the blog opt-in and distinguishes additive RSS from replacement feeds", () => {
  const sourceGuide = text("#sources");
  expect(sourceGuide).toContain("AI & ML articles are disabled by default");
  expect(sourceGuide).toContain("--include-ai-ml");
  expect(sourceGuide).toContain("--rss");
  expect(sourceGuide).toContain("--feed replaces the base changelog");
  expect(text("#cli-reference")).toContain("--rss <url-or-file...>");
  expect(readme).toContain("copilot-changelog --include-ai-ml");
});

test("skill documentation explains dependencies, recovery, license and static QA", () => {
  const guide = text("#skill-mode");
  for (const phrase of ["Python 3.9", "python-pptx", "Pillow", "LibreOffice", "Personal use",
    "--resume", "--restart", "by topic, newest first", "GitHub-hosted repository", "Static checks run on the generated deck",
    "QA errors", "--no-ai"]) {
    expect(guide).toContain(phrase);
  }
  expect(guide).toContain("pip also installs its dependencies, including Pillow");
  expect(guide).toContain("render-pptx==0.2.0");
  expect(guide).toContain("do not verify visual layout");
  expect(text("#cli-reference")).toContain("-P, --python");
  expect(text("#cli-reference")).toContain("-X, --preview");
  expect(text("#cli-reference")).not.toContain("--soffice");
  expect(readme).toContain("copilot-changelog skill");
});

test("extended workflow documentation explains safety and persistence boundaries", () => {
  expect(text("#profiles-preview")).toContain("Arrays supplied on the CLI replace profile arrays");
  expect(text("#profiles-preview")).toContain("downloads no article pages");
  expect(text("#review-content")).toContain("not whether each claim logically follows from the quote");
  expect(text("#outputs")).toContain("exits with code 2");
  expect(text("#automation")).toContain("GitHub may evict it");
  expect(text("#automation")).toContain("No command in this project registers the task automatically");
});
test("every declared option has a unique short alias documented with its long name", async () => {
  const cli = await readFile(resolve(root, "src", "cli.ts"), "utf8");
  const rows = all("#cli-reference tr").map((row) => row.textContent ?? "");
  const skillStart = cli.indexOf('.command("skill")');
  const skillEnd = cli.indexOf("program.action", skillStart);
  expect(skillStart).toBeGreaterThan(-1);
  expect(skillEnd).toBeGreaterThan(skillStart);
  const scopes = [cli.slice(0, skillStart) + cli.slice(skillEnd), cli.slice(skillStart, skillEnd)];
  for (const scope of scopes) {
    const flags = [...scope.matchAll(/(?:\.option\(|new Option\()\s*["']([^"']+)/g)].map((match) => match[1]);
    const shortOptions: string[] = [];
    for (const flag of flags) {
      const match = /^(-[a-zA-Z]), (--[a-z][a-z-]*)/.exec(flag);
      expect(match, `Missing short alias: ${flag}`).not.toBeNull();
      if (!match) continue;
      const [, short, long] = match;
      shortOptions.push(short);
      expect(rows.some((row) => row.includes(`${short}, ${long}`)), `Missing documented pair: ${flag}`).toBe(true);
    }
    expect(new Set(shortOptions).size).toBe(shortOptions.length);
  }
  expect(readme).toContain("case-sensitive");
  expect(readme).toContain("--from 2026-08-01 --to 2026-08-31");
});

test("distribution documentation distinguishes generated files, opted-in publication and manual review", () => {
  const guide = text("#distribution");
  for (const key of ["PUBLISH_WINGET", "PUBLISH_NPM", "PUBLISH_SCOOP", "PUBLISH_HOMEBREW",
    "WINGET_FORK", "WINGET_PACKAGE_ID", "WINGET_TOKEN", "SCOOP_BUCKET", "SCOOP_TOKEN", "HOMEBREW_TAP", "HOMEBREW_TOKEN"]) {
    expect(guide).toContain(key);
  }
  expect(guide).toContain("reviewable PRs, not automatic merges");
  expect(guide).toContain("No npm token is stored");
  expect(guide).toContain("workflow commit must equal the packaged release commit");
  expect(guide).toContain("identical open registry PR is reused");
  expect(guide).toContain("publicly downloadable without authentication");
});
test("documentation command examples use long options and describe unrestricted locale tags", () => {
  const samples = all("code").map((element) => element.textContent ?? "")
    .filter((text) => text.includes("copilot-changelog ") || text.includes("npm run dev --"));
  for (const sample of samples) expect(sample).not.toMatch(/(?:^|\s)-[A-Za-z](?:\s|$)/m);
  for (const line of readme.split("\n").filter((text) => text.startsWith("copilot-changelog "))) {
    expect(line).not.toMatch(/(?:^|\s)-[A-Za-z](?:\s|$)/);
  }
  expect(text("#usage")).toContain("BCP 47");
  expect(text("#usage")).toContain("not an English/Italian allowlist");
  expect(text("#cli-reference")).toContain("fr-CA");
});
test("documentation has accessible fallbacks without JavaScript", () => {
  expect(all("h1")).toHaveLength(1);
  expect(all("main")).toHaveLength(1);
  expect(all('a.skip-link[href="#main"]')).toHaveLength(1);
  expect(all('label[for="docs-search"]')).toHaveLength(1);
  expect(document.querySelector("#contents")?.getAttribute("open")).toBeDefined();
  expect(document.querySelector("#theme-toggle")?.getAttribute("hidden")).toBeDefined();
  expect(document.querySelector("#search-box")?.getAttribute("hidden")).toBeDefined();
  expect(all(".doc-section[hidden]")).toHaveLength(0);
  for (const image of all("img")) {
    expect(image.getAttribute("alt")).toBeDefined();
    expect(image.getAttribute("width")).toBeTruthy();
    expect(image.getAttribute("height")).toBeTruthy();
  }
  for (const table of all("table")) expect(table.querySelector("caption")?.textContent).not.toBe("");
});

test("management documentation explains update status and conservative stale-lock recovery", () => {
  expect(text("#cli-reference")).toContain("-L, --status");
  expect(text("#cli-reference")).toContain("copilot-changelog unlock <path>");
  expect(text("#updates")).toContain("scheduled, not completed");
  expect(text("#updates")).toContain("Get-Command copilot-changelog -All");
  expect(text("#resume")).toContain("There is no force option");
  expect(text("#resume")).toContain("Checkpoints and caches are never deleted");
});
test("installation and presentation guidance matches current authentication and validation behavior", () => {
  expect(text("#install")).toContain("/login");
  expect(text("#install")).toContain("Copilot Requests");
  expect(text("#install")).not.toContain("gh auth refresh --scopes copilot");
  expect(text("#presentation")).toContain("not a currently enforced word-count limit");
  expect(text("#install")).toContain("Published packages may not yet contain every option");
  expect(readme).toContain("published releases may lag behind");
});

test("console documentation describes clickable output and color/plain-text behavior", () => {
  expect(text("#outputs")).toContain("Open deck");
  expect(text("#outputs")).toContain("Ctrl+click");
  expect(text("#outputs")).toContain("same command with --resume");
  expect(text("#outputs")).toContain("Review-only mode links to the editable JSON");
  expect(text("#usage")).toContain("cyan for information");
  expect(text("#timeouts")).toContain("Verbose JSON trace lines are never colored or rewritten");
  expect(text("#timeouts")).toContain("WinGet-style block progress bar");
  expect(text("#timeouts")).toContain("not a guessed percentage of a model response");
  expect(text("#timeouts")).toContain("timer stops on completion");
  expect(readme).toContain("NO_COLOR");
});
test("printing includes sections hidden by topic navigation", async () => {
  const css = await readFile(resolve(docsRoot, "assets", "docs.css"), "utf8");
  expect(css).toMatch(/@media print\s*\{\s*\.doc-section\[hidden\]\s*\{\s*display:\s*block\s*!important;/);
  expect(text("#contents summary")).toContain("Documentation topics");
});

test("first-attempt guidance documents shared limits without promising retry-free generation", () => {
  const review = text("#review");
  expect(review).toContain("only the assigned section");
  expect(review).toContain("exact hard word/character limits");
  expect(review).toContain("do not guarantee a valid first answer");
  expect(review).toContain("Retry and final-review limits are unchanged");
});
test("the concise README links to documentation topics that exist", async () => {
  expect(readme.trim().split("\n").length).toBeLessThanOrEqual(120);
  const topicLinks = [...readme.matchAll(/https:\/\/congiuluc\.github\.io\/github-updates-cli\/#([a-z-]+)/g)];
  expect(topicLinks.length).toBeGreaterThan(5);
  for (const [, id] of topicLinks) expect(parseHtml(html).querySelectorAll(`#${id}`)).toHaveLength(1);
  const readmeDocument = parseHtml(readme);
  for (const image of readmeDocument.querySelectorAll("img[src]")) {
    const path = image.getAttribute("src")!;
    if (!path.startsWith("https://")) await expect(access(resolve(root, path))).resolves.toBeUndefined();
  }
  expect(readme).toContain("docs/index.html");
});

test("GitHub Pages deploys the full static documentation directory", async () => {
  const workflow = await readFile(resolve(root, ".github", "workflows", "pages.yml"), "utf8");
  expect(workflow).toContain('"docs/**"');
  expect(workflow).toContain("workflow_dispatch:");
  expect(workflow).toContain("path: docs");
  expect(workflow).toContain("actions/deploy-pages@");
  const css = await readFile(resolve(docsRoot, "assets", "docs.css"), "utf8");
  expect(css).toContain("prefers-reduced-motion");
  expect(css).toContain(":focus-visible");
});

test("the maintainer guide links existing modules and describes the execution contracts", async () => {
  const guide = await readFile(resolve(root, "CONTRIBUTING.md"), "utf8");
  expect(readme).toContain("(CONTRIBUTING.md)");
  expect(text("#development")).toContain("maintainer guide");
  for (const [, target] of guide.matchAll(/\[[^\]]+\]\(([^)]+)\)/g)) {
    if (/^https?:/.test(target)) continue;
    await expect(access(resolve(root, target))).resolves.toBeUndefined();
  }
  for (const contract of ["whole-invocation snapshots", "TMPDIR", "before the global",
    "not the package/release version", "Preserve all other accepted fields"]) {
    expect(guide).toContain(contract);
  }
});
