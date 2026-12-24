import sanitizeHtml from "sanitize-html";

import { resolveMoodleHref } from "@/lib/moodle/links";

const fallbackBaseUrl = "https://moodle.invalid";
const emptyAttributes: Record<string, string> = {};

function cleanUrl(
  value: string | undefined,
  baseUrl: string,
): string | undefined {
  if (!value) {
    return undefined;
  }

  return resolveMoodleHref(value, {
    baseUrl: baseUrl || fallbackBaseUrl,
    allowMailto: true,
  });
}

export function sanitizeMoodleHtml(
  html: string | undefined,
  baseUrl = fallbackBaseUrl,
): string {
  if (!html) {
    return "";
  }

  return sanitizeHtml(html, {
    allowedTags: [
      "h1",
      "h2",
      "h3",
      "h4",
      "h5",
      "h6",
      "p",
      "ul",
      "ol",
      "li",
      "table",
      "thead",
      "tbody",
      "tfoot",
      "tr",
      "th",
      "td",
      "blockquote",
      "pre",
      "code",
      "br",
      "strong",
      "em",
      "b",
      "i",
      "u",
      "del",
      "s",
      "sub",
      "sup",
      "a",
      "img",
      "hr",
      "div",
      "span",
    ],
    allowedAttributes: {
      a: ["href", "title", "target", "rel"],
      img: ["src", "alt", "width", "height", "loading", "referrerpolicy"],
      th: ["colspan", "rowspan"],
      td: ["colspan", "rowspan"],
    },
    allowedSchemes: ["http", "https", "mailto"],
    allowProtocolRelative: false,
    transformTags: {
      a: (_tagName, attributes) => {
        const href = cleanUrl(attributes.href, baseUrl);
        return href
          ? {
              tagName: "a",
              attribs: {
                href,
                target: "_blank",
                rel: "noopener noreferrer",
                ...(attributes.title ? { title: attributes.title } : {}),
              },
            }
          : { tagName: "span", attribs: emptyAttributes };
      },
      img: (_tagName, attributes) => {
        const src = cleanUrl(attributes.src, baseUrl);
        return {
          tagName: "img",
          attribs: {
            ...(src ? { src } : {}),
            ...(attributes.alt ? { alt: attributes.alt } : {}),
            ...(attributes.width ? { width: attributes.width } : {}),
            ...(attributes.height ? { height: attributes.height } : {}),
            loading: "lazy",
            referrerpolicy: "no-referrer",
          },
        };
      },
    },
  });
}
