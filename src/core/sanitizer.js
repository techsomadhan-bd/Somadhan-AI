import createDOMPurify from 'dompurify';
import { marked } from 'marked';

const ALLOWED_LINK_PROTOCOLS = new Set(['http:', 'https:', 'mailto:']);

function isAbsoluteHttpUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function createSanitizer(windowObj = globalThis.window) {
  if (!windowObj || !windowObj.document) {
    throw new Error('DOM_REQUIRED: A DOM window object is required for DOMPurify.');
  }

  const purifier = createDOMPurify(windowObj);
  if (!purifier || !purifier.isSupported) {
    throw new Error('DOMPURIFY_UNSUPPORTED: Refusing to render without an active DOMPurify sanitizer.');
  }

  purifier.addHook('afterSanitizeAttributes', (node) => {
    if (node.tagName === 'A') {
      const href = node.getAttribute('href') || '';
      let safeHref = false;
      try {
        const parsed = new URL(href, 'https://placeholder.local');
        safeHref = ALLOWED_LINK_PROTOCOLS.has(parsed.protocol);
      } catch {
        safeHref = false;
      }

      if (!safeHref) {
        node.removeAttribute('href');
      } else {
        node.setAttribute('target', '_blank');
        node.setAttribute('rel', 'noopener noreferrer');
      }
    }
  });

  function renderSafeMarkdown(markdownText, { allowRemoteImages = false } = {}) {
    const source = typeof markdownText === 'string' ? markdownText : String(markdownText || '');
    const rawHtml = marked.parse(source, { gfm: true, breaks: true });

    const cleanHtml = purifier.sanitize(rawHtml, {
      USE_PROFILES: { html: true },
      FORBID_TAGS: ['script', 'style', 'iframe', 'object', 'embed', 'form', 'input', 'textarea', 'svg', 'math'],
      FORBID_ATTR: ['onerror', 'onload', 'onclick', 'onmouseover', 'onfocus', 'onblur', 'style'],
      ALLOW_DATA_ATTR: false,
    });

    if (allowRemoteImages) {
      return cleanHtml;
    }

    const template = windowObj.document.createElement('template');
    template.innerHTML = cleanHtml;
    const images = template.content.querySelectorAll('img');
    for (const img of images) {
      const src = img.getAttribute('src') || '';
      const badge = windowObj.document.createElement('span');
      badge.className = 'blocked-image-badge';
      if (isAbsoluteHttpUrl(src)) {
        badge.setAttribute('data-blocked-src', src);
        badge.textContent = `[Remote image blocked: ${src}]`;
      } else {
        badge.textContent = '[Unsafe image removed]';
      }
      img.replaceWith(badge);
    }

    return template.innerHTML;
  }

  return { renderSafeMarkdown };
}
