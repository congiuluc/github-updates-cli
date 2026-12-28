import { JSDOM } from "jsdom";

export function parseHtml(markup: string): Document {
  return new JSDOM(markup).window.document;
}

export function parseXml(markup: string): Document {
  const usedPrefixes = new Set(
    [...markup.matchAll(/(?:<|\s)([A-Za-z_][\w.-]*):[A-Za-z_][\w.-]*/g)]
      .map((match) => match[1])
      .filter((prefix): prefix is string => !!prefix && prefix !== "xml" && prefix !== "xmlns"),
  );
  const declaredPrefixes = new Set(
    [...markup.matchAll(/\bxmlns:([A-Za-z_][\w.-]*)\s*=/g)].map((match) => match[1]),
  );
  const missingPrefixes = [...usedPrefixes].filter((prefix) => !declaredPrefixes.has(prefix));
  if (!missingPrefixes.length) return new JSDOM(markup, { contentType: "application/xml" }).window.document;

  const rootStart = /<[A-Za-z_][\w.:-]*/.exec(markup);
  if (!rootStart) return new JSDOM(markup, { contentType: "application/xml" }).window.document;
  let quote: string | undefined;
  let end = rootStart.index + rootStart[0].length;
  for (; end < markup.length; end += 1) {
    const character = markup[end];
    if (quote) {
      if (character === quote) quote = undefined;
    } else if (character === '"' || character === "'") {
      quote = character;
    } else if (character === ">") {
      break;
    }
  }
  if (end === markup.length) return new JSDOM(markup, { contentType: "application/xml" }).window.document;
  const insertionPoint = markup[end - 1] === "/" ? end - 1 : end;
  const declarations = missingPrefixes.map((prefix) => ` xmlns:${prefix}="urn:local:${prefix}"`).join("");
  const normalized = `${markup.slice(0, insertionPoint)}${declarations}${markup.slice(insertionPoint)}`;
  return new JSDOM(normalized, { contentType: "application/xml" }).window.document;
}
