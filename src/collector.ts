import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { XMLValidator } from "fast-xml-parser";
import {
  NEWS_ARTICLE_CACHE_MAX_AGE_MS,
  NEWS_INDEX_CACHE_MAX_AGE_MS,
  defaultNewsCacheDirectory,
  readThroughNewsCache,
} from "./news-cache.js";
import { parseHtml, parseXml } from "./html-dom.js";
import type { ChangelogPost, ChangelogType, DateRange, SourceLink } from "./types.js";

export const CHANGELOG_FEED_URL = "https://github.blog/changelog/feed/?label=copilot";
export const CHANGELOG_URL = "https://github.blog/changelog/?label=copilot";
export const AI_BLOG_URL = "https://blog.github.com/ai-and-ml/";

function normalizeUrl(url: string, baseUrl?: string): string | undefined {
  try {
    const parsed = new URL(url, baseUrl);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return undefined;
    return parsed.href;
  } catch {
    return undefined;
  }
}

function assertReadableSource(post: Pick<ChangelogPost, "title" | "url" | "plainText">): void {
  if (!post.plainText.trim()) {
    throw new Error(
      `The article "${post.title}" (${post.url}) has no readable content. Verify the source page or feed content before retrying.`,
    );
  }
}

function changelogType(value: string): ChangelogType | undefined {
  const normalized = value.trim().toLowerCase();
  if (normalized === "release") return "Release";
  if (normalized === "improvement") return "Improvement";
  if (normalized === "retired") return "Retired";
  return undefined;
}

function articleData(
  title: string,
  url: string,
  publishedAt: string,
  html: string,
  author?: string,
  baseUrl = url,
  type?: ChangelogType,
): ChangelogPost {
  const document = parseHtml(html);
  document.querySelectorAll("script, style, noscript").forEach((element) => element.remove());

  const links = new Map<string, SourceLink>();
  document.querySelectorAll("a[href]").forEach((element) => {
    const href = normalizeUrl(element.getAttribute("href") ?? "", xmlBase(element, baseUrl));
    if (!href || href === url) return;
    const label = (element.textContent ?? "").replace(/\s+/g, " ").trim() || new URL(href).hostname;
    links.set(href, { label, url: href });
  });

  const imageUrls = new Set<string>();
  document.querySelectorAll("img[src], video[poster]").forEach((element) => {
    const source = element.getAttribute("src") ?? element.getAttribute("poster") ?? "";
    const url = normalizeUrl(source, xmlBase(element, baseUrl));
    if (url) imageUrls.add(url);
  });

  return {
    title,
    url,
    publishedAt,
    ...(type ? { changelogType: type } : {}),
    author,
    plainText: (document.body?.textContent ?? "").replace(/\s+/g, " ").trim(),
    html,
    imageUrls: [...imageUrls],
    links: [...links.values()],
  };
}

function extractArticleData(
  title: string,
  url: string,
  publishedAt: string,
  articleHtml: string,
  fallbackType?: ChangelogType,
): ChangelogPost {
  const document = parseHtml(articleHtml);
  document.querySelectorAll("script, style, noscript, nav, footer").forEach((element) => element.remove());
  const article = document.querySelector("article");
  const hostname = new URL(url).hostname;
  const blogContent = hostname === "github.blog" || hostname === "blog.github.com"
    ? document.querySelector("main .markdown-body") : null;
  const contentRoot = blogContent ?? article ?? document.querySelector("main") ?? document.createElement("div");
  const plainText = (contentRoot.textContent ?? "").replace(/\s+/g, " ").trim();
  assertReadableSource({ title, url, plainText });
  const links = new Map<string, SourceLink>();
  contentRoot.querySelectorAll("a[href]").forEach((element) => {
    const href = normalizeUrl(element.getAttribute("href") ?? "", url);
    if (!href || href === url) return;
    const label = (element.textContent ?? "").replace(/\s+/g, " ").trim() || new URL(href).hostname;
    links.set(href, { label, url: href });
  });
  const imageUrls = new Set<string>();
  contentRoot.querySelectorAll("img[src], video[poster]").forEach((element) => {
    const source = element.getAttribute("src") ?? element.getAttribute("poster") ?? "";
    const imageUrl = normalizeUrl(source, url);
    if (imageUrl) imageUrls.add(imageUrl);
  });
  const socialImage = document.querySelector('meta[property="og:image"]')?.getAttribute("content");
  const normalizedSocialImage = socialImage ? normalizeUrl(socialImage, url) : undefined;
  if (normalizedSocialImage) imageUrls.add(normalizedSocialImage);
  const author =
    document.querySelector('meta[name="author"]')?.getAttribute("content") ??
    contentRoot.querySelector('[rel="author"], .byline, [class*="author"]')?.textContent?.replace(/\s+/g, " ").trim();
  const type = changelogType(document.querySelector(".ChangelogHeader-single-tag .Tag--type")?.textContent ?? "") ?? fallbackType;

  return {
    title,
    url,
    publishedAt,
    ...(type ? { changelogType: type } : {}),
    author: author || undefined,
    plainText,
    html: contentRoot.innerHTML,
    imageUrls: [...imageUrls],
    links: [...links.values()],
  };
}

export function monthSlugsForRange(range: DateRange): string[] {
  const months: string[] = [];
  const cursor = new Date(Date.UTC(range.from.getUTCFullYear(), range.from.getUTCMonth(), 1));
  const last = new Date(Date.UTC(range.to.getUTCFullYear(), range.to.getUTCMonth(), 1));
  while (cursor <= last) {
    months.push(
      `${String(cursor.getUTCMonth() + 1).padStart(2, "0")}-${cursor.getUTCFullYear()}`,
    );
    cursor.setUTCMonth(cursor.getUTCMonth() + 1);
  }
  return months;
}

export function buildArchiveUrl(range: DateRange, year = range.to.getUTCFullYear()): string {
  const url = new URL(CHANGELOG_URL);
  url.pathname = `/changelog/${year}/`;
  url.searchParams.set("opened-months", monthSlugsForRange(range).join(","));
  return url.href;
}

interface ArchivePost {
  title: string;
  url: string;
  publishedAt: string;
  changelogType?: ChangelogType;
}

export interface SelectedArticle extends ArchivePost {
  source: string;
  content?: ChangelogPost;
}

export interface ArticleSelectionEntry extends ArchivePost {
  source: string;
  status: "selected" | "duplicate" | "include-filter" | "exclude-filter" | "limit" | "already-delivered";
  reason: string;
}

export interface ArticleSelection {
  /** Only these entries may trigger article downloads; order already includes filtering and --limit. */
  selected: SelectedArticle[];
  /** In-range discovery decisions, including duplicates and exclusions, used by dry-run and tracing. */
  entries: ArticleSelectionEntry[];
}

export interface ChangelogCollectionProgress {
  completed: number;
  total: number;
  title: string;
  succeeded: boolean;
}

export interface ChangelogCollectionOptions {
  cacheDirectory?: string;
  fetchImpl?: typeof fetch;
  limit?: number;
  additionalFeeds?: string[];
  includeAiMl?: boolean;
  /** Literal, case-insensitive title terms; any include matches, and excludes win. */
  include?: string[];
  exclude?: string[];
  /** Canonicalized and removed before the global limit is applied. */
  skipUrls?: ReadonlySet<string>;
  /** Download article pages even when a feed provides inline content. */
  fullArticles?: boolean;
  onFeedLoaded?: (feed: { source: string; articles: number; local: boolean }) => void | Promise<void>;
  onArticlesDiscovered?: (total: number) => void | Promise<void>;
  onArticleProgress?: (progress: ChangelogCollectionProgress) => void | Promise<void>;
}

class NewsDownloadError extends Error {}

export function parseArchivePage(html: string, range: DateRange): ArchivePost[] {
  return uniqueArchivePosts(parseArchiveEntries(html, range));
}

function uniqueArchivePosts(posts: ArchivePost[]): ArchivePost[] {
  const found = new Map(posts.map((post) => [post.url, post]));
  return [...found.values()].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
}

function parseArchiveEntries(html: string, range: DateRange): ArchivePost[] {
  const document = parseHtml(html);
  const posts: ArchivePost[] = [];
  document.querySelectorAll("[data-entry][data-labels]").forEach((entry) => {
    if (!(entry.getAttribute("data-labels") ?? "").split(/[\s,]+/).includes("copilot")) return;
    const link = [...entry.querySelectorAll('a[href*="/changelog/"]')].find((anchor) => {
      const url = normalizeUrl(anchor.getAttribute("href") ?? "", CHANGELOG_URL);
      return !!url && /^\/changelog\/\d{4}-\d{2}-\d{2}-/.test(new URL(url).pathname);
    });
    const url = normalizeUrl(link?.getAttribute("href") ?? "", CHANGELOG_URL);
    const title = (link?.textContent ?? "").replace(/\s+/g, " ").trim();
    const dateValue = entry.querySelector("time[datetime]")?.getAttribute("datetime");
    if (!url || !title || !dateValue) return;
    const publishedAt = new Date(dateValue.length === 10 ? `${dateValue}T12:00:00.000Z` : dateValue);
    if (Number.isNaN(publishedAt.getTime()) || publishedAt < range.from || publishedAt > range.to) return;
    const types = (entry.getAttribute("data-types") ?? "").split(/[\s,]+/);
    const type = types.includes("new-releases") ? "Release"
      : types.includes("improvements") ? "Improvement"
      : types.includes("deprecations") ? "Retired" : undefined;
    posts.push({ title, url, publishedAt: publishedAt.toISOString(), ...(type ? { changelogType: type } : {}) });
  });
  document.querySelectorAll("changelog-month[data-loaded='true'] .ChangelogItem-title[href]").forEach((element) => {
    const url = normalizeUrl(element.getAttribute("href") ?? "", CHANGELOG_URL);
    const title = (element.textContent ?? "").replace(/\s+/g, " ").trim();
    const dateValue = element.closest("article")?.querySelector("time[datetime]")?.getAttribute("datetime");
    if (!url || !title || !dateValue) return;
    const publishedAt = new Date(`${dateValue}T12:00:00.000Z`);
    if (
      Number.isNaN(publishedAt.getTime()) ||
      publishedAt < range.from ||
      publishedAt > range.to
    ) {
      return;
    }

    const type = changelogType(element.closest("article")?.querySelector(".Tag--type, .Tag--type-alt")?.textContent ?? "");
    posts.push({ title, url, publishedAt: publishedAt.toISOString(), ...(type ? { changelogType: type } : {}) });
  });
  return posts;
}

function parseAiBlogIndexPage(html: string, pageUrl: string): { posts: ArchivePost[]; nextUrl?: string } {
  const document = parseHtml(html);
  const cards = [...document.querySelectorAll("main article")];
  if (!cards.length) {
    throw new Error(
      `Could not recognize the GitHub AI & ML blog index at ${pageUrl}. The page format may have changed; update the CLI.`,
    );
  }
  const posts: ArchivePost[] = [];
  cards.forEach((card) => {
    const link = card.querySelector("h1 a[href], h2 a[href], h3 a[href], h4 a[href], h5 a[href], h6 a[href]");
    const href = link?.getAttribute("href")?.trim();
    const url = href ? normalizeUrl(href, pageUrl) : undefined;
    const title = (link?.textContent ?? "").replace(/\s+/g, " ").trim();
    const dateValue = card.querySelector("time[datetime]")?.getAttribute("datetime");
    const publishedAt = new Date(dateValue ?? "");
    if (!url || !title || Number.isNaN(publishedAt.getTime())) {
      throw new Error(
        `Could not parse an article on the GitHub AI & ML blog index at ${pageUrl}. The page format may have changed; update the CLI.`,
      );
    }
    posts.push({ title, url, publishedAt: publishedAt.toISOString() });
  });
  const nextLink = document.querySelector('main nav a[rel~="next"]');
  let nextUrl: string | undefined;
  if (nextLink) {
    const href = nextLink.getAttribute("href")?.trim();
    nextUrl = href ? normalizeUrl(href, pageUrl) : undefined;
    const parsed = nextUrl ? new URL(nextUrl) : undefined;
    if (!parsed || parsed.origin !== new URL(AI_BLOG_URL).origin ||
        !/^\/ai-and-ml\/page\/[1-9]\d*\/?$/.test(parsed.pathname)) {
      throw new Error(`Invalid pagination link on the GitHub AI & ML blog index at ${pageUrl}.`);
    }
  }
  return { posts, nextUrl };
}

export function canonicalArticleUrl(url: string): string {
  const parsed = new URL(url);
  if (parsed.hostname === "github.blog") parsed.hostname = "blog.github.com";
  parsed.hash = "";
  for (const key of [...parsed.searchParams.keys()]) {
    if (/^utm_/i.test(key) || /^(fbclid|gclid)$/i.test(key)) parsed.searchParams.delete(key);
  }
  parsed.searchParams.sort();
  parsed.pathname = parsed.pathname.replace(/\/+$/, "") || "/";
  return parsed.href;
}

function xmlChildren(node: Element, name: string): Element[] {
  return [...node.children].filter((element) => element.localName === name);
}

function xmlBase(node: Element, sourceUrl?: string, fallbackUrl = sourceUrl): string | undefined {
  const bases: string[] = [];
  for (let current: Element | null = node; current; current = current.parentElement) {
    const base = current.getAttribute("xml:base");
    if (base) bases.unshift(base);
  }
  return bases.length
    ? bases.reduce<string | undefined>((base, value) => normalizeUrl(value, base) ?? base, sourceUrl)
    : fallbackUrl;
}

function atomHtml(node: Element | undefined): string {
  const type = node?.getAttribute("type") ?? "text";
  if (type === "xhtml") return node?.innerHTML ?? "";
  const text = node?.textContent ?? "";
  if (type === "html" || type === "text/html") return text;
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function parseFeedEntries(xml: string, range: DateRange, sourceUrl?: string): ChangelogPost[] {
  const validation = XMLValidator.validate(xml);
  if (validation !== true) throw new Error(`Invalid RSS/XML: ${validation.err.msg}`);
  const root = parseXml(xml).documentElement;
  const atom = root.localName === "feed";
  const channel = xmlChildren(root, "channel")[0];
  if (!atom && (root.localName !== "rss" || !channel)) {
    throw new Error("Expected an RSS document with an rss/channel element or an Atom feed element.");
  }
  const posts: ChangelogPost[] = [];
  for (const item of xmlChildren(atom ? root : channel!, atom ? "entry" : "item")) {
    const child = (name: string) => xmlChildren(item, name)[0];
    const titleNode = child("title");
    const title = (atom ? parseHtml(atomHtml(titleNode)).body?.textContent ?? "" : titleNode?.textContent ?? "")
      .replace(/\s+/g, " ").trim();
    const dates = atom
      ? [child("published")?.textContent ?? "", child("updated")?.textContent ?? ""]
      : [child("pubDate")?.textContent ?? ""];
    const publishedAt = dates.map((date) => new Date(date.trim())).find((date) => !Number.isNaN(date.getTime()));
    if (!title || !publishedAt || publishedAt < range.from || publishedAt > range.to) continue;

    let url: string | undefined;
    if (atom) {
      const links = xmlChildren(item, "link").filter((link) => {
        const rel = link.getAttribute("rel");
        return !rel || rel === "alternate";
      }).sort((a, b) => {
        const isHtml = (node: Element) => /^(text\/html|application\/xhtml\+xml)$/i.test(node.getAttribute("type") ?? "");
        return Number(isHtml(b)) - Number(isHtml(a));
      });
      for (const link of links) {
        const href = link.getAttribute("href")?.trim();
        if (href) url = normalizeUrl(href, xmlBase(link, sourceUrl));
        if (url) break;
      }
    } else {
      const link = child("link");
      const href = link?.textContent?.trim();
      if (href && link) url = normalizeUrl(href, xmlBase(link, sourceUrl));
    }
    if (!url) continue;

    const content = atom ? child("content") : child("encoded");
    const body = content && (!atom || !content.getAttribute("src"))
      ? content : child(atom ? "summary" : "description");
    const html = atom ? atomHtml(body) : body?.textContent ?? "";
    const itemAuthor = child("author");
    const author = atom
      ? xmlChildren(itemAuthor ?? xmlChildren(root, "author")[0] ?? root, "name")[0]?.textContent ?? ""
      : (child("creator")?.textContent ?? "") || (itemAuthor?.textContent ?? "");
    const baseUrl = xmlBase(body ?? item, sourceUrl, atom ? sourceUrl ?? url : url) ?? url;
    const type = xmlChildren(item, "category")
      .map((category) => changelogType(atom ? (category.getAttribute("term") ?? "") : category.textContent ?? ""))
      .find((value) => value !== undefined);
    posts.push(articleData(title, url, publishedAt.toISOString(), html, author.trim() || undefined, baseUrl, type));
  }
  return posts;
}

function selectArticles(articles: SelectedArticle[], options: ChangelogCollectionOptions): ArticleSelection {
  const selected: SelectedArticle[] = [];
  const entries: ArticleSelectionEntry[] = [];
  const seen = new Map<string, SelectedArticle>();
  const delivered = new Set([...(options.skipUrls ?? [])].map(canonicalArticleUrl));
  const includes = (options.include ?? []).map((value) => value.toLowerCase());
  const excludes = (options.exclude ?? []).map((value) => value.toLowerCase());
  for (const article of [...articles].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))) {
    const key = canonicalArticleUrl(article.url);
    const previous = seen.get(key);
    const title = article.title.toLowerCase();
    const excludedBy = excludes.findIndex((value) => title.includes(value));
    let status: ArticleSelectionEntry["status"];
    let reason: string;
    if (previous) {
      status = "duplicate";
      reason = `Duplicate URL of "${previous.title}" from ${previous.source}.`;
    } else if (delivered.has(key)) {
      status = "already-delivered";
      reason = "This URL was already delivered.";
    } else if (excludedBy !== -1) {
      status = "exclude-filter";
      reason = `Title matched exclude filter ${JSON.stringify(options.exclude![excludedBy])}.`;
    } else if (includes.length && !includes.some((value) => title.includes(value))) {
      status = "include-filter";
      reason = `Title did not match any include filter: ${options.include!.map((value) => JSON.stringify(value)).join(", ")}.`;
    } else if (selected.length >= (options.limit ?? Number.POSITIVE_INFINITY)) {
      status = "limit";
      reason = `Beyond the global limit of ${options.limit} articles.`;
    } else {
      status = "selected";
      reason = "Selected for content preparation.";
      selected.push(article);
    }
    if (!previous) seen.set(key, article);
    const { title: originalTitle, url, publishedAt, source } = article;
    entries.push({ title: originalTitle, url, publishedAt, source, status, reason });
  }
  return { selected, entries };
}

export function parseChangelogFeed(
  xml: string,
  range: DateRange,
  limit?: number,
  sourceUrl?: string,
): ChangelogPost[] {
  const { selected } = selectArticles(parseFeedEntries(xml, range, sourceUrl).map((content) => ({
    title: content.title, url: content.url, publishedAt: content.publishedAt, source: sourceUrl ?? "Feed", content,
  })), { limit });
  const selectedPosts = selected.map((post) => post.content!);
  selectedPosts.forEach(assertReadableSource);
  return selectedPosts;
}

function createTextFetcher(options: ChangelogCollectionOptions) {
  const fetchImpl = options.fetchImpl ?? fetch;
  return (
    url: string,
    maximumAgeMs: number,
    resourceDescription: string,
  ) => {
    const cacheDirectory = options.cacheDirectory ?? defaultNewsCacheDirectory();
    return readThroughNewsCache(
      url,
      maximumAgeMs,
      async () => {
        let response: Response;
        try {
          response = await fetchImpl(url, {
            headers: { "User-Agent": "copilot-changelog-cli/1.0" },
            signal: AbortSignal.timeout(30_000),
          });
        } catch (error) {
          const reason =
            error instanceof Error && error.name === "TimeoutError"
              ? "The request timed out after 30 seconds."
              : `Network request failed: ${error instanceof Error ? error.message : String(error)}.`;
          throw new NewsDownloadError(
            `Could not download ${resourceDescription} from ${url}. ${reason} Check the internet connection and retry.`,
            { cause: error },
          );
        }
        if (!response.ok) {
          throw new NewsDownloadError(
            `Could not download ${resourceDescription} from ${url}. The server returned HTTP ${response.status} ${response.statusText || "without a status description"}. Verify that the URL is available and retry.`,
          );
        }
        return response.text();
      },
      { cacheDirectory },
    ).catch((error: unknown) => {
      if (error instanceof NewsDownloadError) throw error;
      throw new Error(
        `Could not prepare ${resourceDescription}. The local cache at ${cacheDirectory} could not be read or updated: ${error instanceof Error ? error.message : String(error)}. Delete that cache folder and retry.`,
        { cause: error },
      );
    });
  };
}

/** Discovers and selects metadata without downloading or validating article bodies. */
export async function discoverChangelog(
  range: DateRange,
  source?: string,
  options: ChangelogCollectionOptions = {},
): Promise<ArticleSelection> {
  const fetchText = createTextFetcher(options);
  const loadFeed = async (feed: string): Promise<SelectedArticle[]> => {
    const local = !/^https?:\/\//i.test(feed);
    const source = local ? resolve(feed) : feed;
    let xml: string;
    if (local) {
      try {
        xml = await readFile(source, "utf8");
      } catch (error) {
        throw new Error(
          `Could not read the local feed file at ${source}: ${error instanceof Error ? error.message : String(error)}. Verify the path and file permissions, then retry.`,
          { cause: error },
        );
      }
    } else {
      xml = await fetchText(source, NEWS_INDEX_CACHE_MAX_AGE_MS, "the RSS/Atom feed");
    }
    let posts: ChangelogPost[];
    try {
      posts = parseFeedEntries(xml, range, local ? undefined : source);
    } catch (error) {
      throw new Error(
        `Could not parse the RSS/Atom feed at ${source}: ${error instanceof Error ? error.message : String(error)}. Verify the --feed or --rss source and provide valid RSS/Atom XML.`,
        { cause: error },
      );
    }
    await options.onFeedLoaded?.({ source, articles: posts.length, local });
    return posts.map((content) => ({
      title: content.title, url: content.url, publishedAt: content.publishedAt, source, content,
    }));
  };
  const loadBlog = async (): Promise<ArchivePost[]> => {
    const blogPosts: ArchivePost[] = [];
    const visited = new Set<string>();
    let pageUrl: string | undefined = AI_BLOG_URL;
    const from = range.from.toISOString();
    const to = range.to.toISOString();
    while (pageUrl) {
      if (visited.has(pageUrl)) {
        throw new Error(`The GitHub AI & ML blog index contains a pagination loop at ${pageUrl}.`);
      }
      visited.add(pageUrl);
      const html = await fetchText(pageUrl, NEWS_INDEX_CACHE_MAX_AGE_MS, "the GitHub AI & ML blog index");
      const page = parseAiBlogIndexPage(html, pageUrl);
      blogPosts.push(...page.posts.filter((post) => post.publishedAt >= from && post.publishedAt <= to));
      // The index is newest-first, so later pages cannot contain newer articles.
      if (page.posts.every((post) => post.publishedAt < from)) break;
      pageUrl = page.nextUrl;
    }
    return blogPosts;
  };
  const additionalFeeds = [...new Set(options.additionalFeeds ?? [])].filter((feed) => feed !== source);
  const loadArchive = async (): Promise<SelectedArticle[]> => {
    const posts: SelectedArticle[] = [];
    for (let year = range.to.getUTCFullYear(); year >= range.from.getUTCFullYear(); year -= 1) {
      const url = buildArchiveUrl(range, year);
      const html = await fetchText(url, NEWS_INDEX_CACHE_MAX_AGE_MS, "the GitHub Copilot changelog index");
      if (!parseHtml(html).querySelector("[data-entry][data-labels], changelog-month")) {
        throw new Error(
          `Could not recognize the GitHub Copilot changelog index at ${url}. The page format may have changed; use --feed with an RSS/Atom source or update the CLI.`,
        );
      }
      posts.push(...parseArchiveEntries(html, range).map((post) => ({ ...post, source: "GitHub Copilot changelog" })));
    }
    return posts;
  };
  const sources = await Promise.allSettled([
    source ? loadFeed(source) : loadArchive(),
    ...(options.includeAiMl ? [loadBlog().then((posts) => posts.map((post) => ({ ...post, source: "GitHub AI & ML blog" })))] : []),
    ...additionalFeeds.map(loadFeed),
  ]);
  const discoveryErrors = sources.filter((result) => result.status === "rejected").map((result) => result.reason);
  if (discoveryErrors.length === 1) throw discoveryErrors[0];
  if (discoveryErrors.length) {
    throw new AggregateError(discoveryErrors, `Source discovery failed: ${discoveryErrors.map(
      (error) => error instanceof Error ? error.message : String(error),
    ).join("\n")}`);
  }
  return selectArticles(sources.flatMap((result) => result.status === "fulfilled" ? result.value : []), options);
}

/** Prepares only the selected entries, preserving their discovery order. */
export async function prepareChangelog(
  selection: ArticleSelection,
  options: ChangelogCollectionOptions = {},
): Promise<ChangelogPost[]> {
  const fetchText = createTextFetcher(options);
  const selectedPosts = selection.selected;
  await options.onArticlesDiscovered?.(selectedPosts.length);
  const posts = new Array<ChangelogPost>(selectedPosts.length);
  const failures: Array<{ post: ArchivePost; error: unknown }> = [];
  let completed = 0;
  const concurrency = 5;
  let nextIndex = 0;
  const workerResults = await Promise.allSettled(
    Array.from({ length: Math.min(concurrency, selectedPosts.length) }, async () => {
      while (nextIndex < selectedPosts.length) {
        const index = nextIndex++;
        const post = selectedPosts[index];
        let succeeded = false;
        try {
          if (post.content && !options.fullArticles) {
            assertReadableSource(post.content);
            posts[index] = post.content;
          } else {
            const articleHtml = await fetchText(
              post.url,
              NEWS_ARTICLE_CACHE_MAX_AGE_MS,
              `the article "${post.title}"`,
            );
            posts[index] = extractArticleData(
              post.title,
              post.url,
              post.publishedAt,
              articleHtml,
              post.changelogType ?? post.content?.changelogType,
            );
          }
          succeeded = true;
        } catch (error) {
          failures.push({ post, error });
        }
        completed += 1;
        await options.onArticleProgress?.({
          completed,
          total: selectedPosts.length,
          title: post.title,
          succeeded,
        });
      }
    }),
  );
  const progressFailures = workerResults.filter((result) => result.status === "rejected");
  if (progressFailures.length) {
    const errors: unknown[] = progressFailures.map((result) => result.reason);
    throw new AggregateError(errors, `Source preparation progress reporting failed: ${errors.map(
      (error) => error instanceof Error ? error.message : String(error),
    ).join("; ")}`);
  }
  if (failures.length) {
    const details = failures
      .slice(0, 5)
      .map(
        ({ post, error }) =>
          `- "${post.title}" (${post.url}): ${error instanceof Error ? error.message : String(error)}`,
      )
      .join("\n");
    const omitted = failures.length > 5 ? `\n- ${failures.length - 5} more download failures.` : "";
    throw new Error(
      [
        `Source preparation failed: ${failures.length} of ${selectedPosts.length} articles could not be prepared.`,
        "Copilot enrichment was not started because every selected article must be available first.",
        details + omitted,
        `Successfully downloaded articles remain cached in ${options.cacheDirectory ?? defaultNewsCacheDirectory()}. Fix the reported connection or URL problem, then rerun the same command.`,
      ].join("\n"),
    );
  }
  return posts;
}

export async function collectChangelog(
  range: DateRange,
  source?: string,
  options: ChangelogCollectionOptions = {},
): Promise<ChangelogPost[]> {
  return prepareChangelog(await discoverChangelog(range, source, options), options);
}
