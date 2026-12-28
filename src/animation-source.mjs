export const ANIMATION_LIMITS = Object.freeze({
  author: 120, license: 64, description: 1024, markup: 50000, stylesheet: 30000,
});

export const ANIMATION_PATTERNS = Object.freeze({
  web: /https?:\/\//i.source,
  cssToken: /\/\*[\s\S]*?(?:\*\/|$)|"(?:[^"\\\r\n\f]|\\(?:\r\n|[\s\S]))*"?|'(?:[^'\\\r\n\f]|\\(?:\r\n|[\s\S]))*'?|\\(?:[0-9a-fA-F]{1,6}(?:\r\n|[ \t\r\n\f])?|\r\n|[\s\S])/.source,
  resource: /@import\b|(?:^|[^a-z0-9_-])(?:url|src)[ \t\r\n\f]*\((?![ \t\r\n\f]*#)|\b(?:image-set|image)[ \t\r\n\f]*\([^;{}]*"|\b(?:javascript:|(?:file|https?):[\/\\])/i.source,
  inURL: /(?:^|[^a-z0-9_-])(?:url|src)[ \t\r\n\f]*\([^)]*$/i.source,
  raster: /\burl\([ \t\r\n\f]*(["']?)data:image\/(?:png|jpeg|gif|webp|avif);base64,[a-z0-9+/]+={0,2}\1[ \t\r\n\f]*\)/i.source,
  author: /^(?:from[ \t]+[a-z0-9.-]+[ \t]+by[ \t]+|(?:author|作者)[ \t]*[:：][ \t]*)(.+)$/i.source,
  license: /^(?:license|licence|spdx-license-identifier|许可证|许可)[ \t]*[:：][ \t]*(.+)$/i.source,
  mitLicense: /^MIT[ \t]+License(?:,[ \t]*Copyright[ \t]+(?:\(c\)[ \t]*|©[ \t]*)?(?!.*\b(?:or|and|licen[cs]e)\b)[^,;|/]+)?$/i.source,
  source: /^(?:©|\(c\)|copyright\b|版权|(?:credit[s]?|attribution|source|署名|来源)[ \t]*[:：]|https?:\/\/[^ \t]+$)/i.source,
  linkSuffix: /(?:[ \t]+|[-–—|(][ \t]*)https?:\/\/.*$/i.source,
  pinned: /\bmust (?:remain|stay|be (?:kept|retained)) (?:at|in) (?:the |this )?(?:file )?(?:top|header)\b|必须(?:在文件头|原位)保留/i.source,
});

export const ANIMATION_DIAGNOSTICS = Object.freeze({
  markup: 'Expected offline XML elements and local references, no raw comments, directives or scripts. 仅允许离线 XML 片段和本地引用，不能直接写入注释、指令或脚本。',
  stylesheet: 'External references are not allowed. Move attribution to description when creating the asset. 禁止外部引用；创建时请将完整署名放入 description。',
  ambiguous: 'Cannot identify a complete attribution. Keep the source and supply explicit credits. 无法确定完整署名，请保留原文并明确署名字段。',
  pinned: 'The credit must remain in place; keep the original instead of relocating it. 署名须原位保留，不能转移，请保留原件。',
  conflict: 'Credit conflicts with the existing field. Keep both originals for review. 署名与既有字段冲突，请保留两份原文核对。',
  overflow: 'Credit does not fit; do not truncate. 署名超出字段容量，不能截断。',
});

const patterns = Object.fromEntries(Object.entries(ANIMATION_PATTERNS).map(([key, pattern]) =>
  [key, new RegExp(pattern, key === 'cssToken' ? 'g' : key === 'raster' ? 'gi' : 'i')]));

function cssEscape(token) {
  const value = token.slice(1);
  if (!/^[0-9a-f]/i.test(value)) return value.replace(/[\r\n\f]/g, '');
  const code = parseInt(value, 16);
  return code > 0 && code <= 0x7f ? String.fromCharCode(code) : '\uFFFD';
}

function cssView(css) {
  return css.replace(patterns.raster, 'url(#local)').replace(patterns.cssToken, token => {
    if (token.startsWith('/*')) return '';
    if (token.startsWith('\\')) return cssEscape(token);
    return token[1] === '#' ? '#' : '"';
  });
}

export function offlineCSS(css) {
  return !patterns.web.test(css) && !patterns.resource.test(cssView(css));
}

function fail(field, code, detail = '') {
  throw new TypeError(field + ': [' + code + '] ' + ANIMATION_DIAGNOSTICS[code] + detail);
}

function addCredit(asset, field, raw, body, preserveCreditPosition) {
  if (preserveCreditPosition || patterns.pinned.test(body)) fail(field, 'pinned');
  if (/[<\0]|[\uD800-\uDFFF]/u.test(body)) fail(field, 'ambiguous');
  if (asset.description !== undefined && (typeof asset.description !== 'string' || /[\uD800-\uDFFF]/u.test(asset.description))) {
    throw new TypeError('description: expected a UTF-8 string');
  }
  const description = asset.description ? asset.description + '\n' + raw : raw;
  const bytes = Buffer.byteLength(description);
  if (bytes > ANIMATION_LIMITS.description) {
    fail('description', 'overflow', ' (' + field + ', ' + bytes + '/' + ANIMATION_LIMITS.description + ' UTF-8 bytes)');
  }
  let identified = false;
  for (const line of body.split(/\r\n?|\n/)) {
    const text = line.trim().replace(/^[*!][ \t]*/, '');
    if (patterns.source.test(text)) identified = true;
    const label = text.replace(patterns.linkSuffix, '').trim();
    const author = patterns.author.exec(label)?.[1];
    const license = patterns.license.exec(label)?.[1] ?? (patterns.mitLicense.test(label) ? 'MIT' : undefined);
    for (const [key, value] of Object.entries({ author, license })) {
      if (!value || patterns.web.test(value)) continue;
      identified = true;
      if (Buffer.byteLength(value) > ANIMATION_LIMITS[key]) {
        fail(key, 'overflow', ' (' + field + ', ' + ANIMATION_LIMITS[key] + ' UTF-8 bytes)');
      }
      if (asset[key] !== undefined && asset[key] !== value) fail(key, 'conflict', ' (' + field + ')');
      asset[key] = value;
    }
  }
  if (!identified) fail(field, 'ambiguous');
  asset.description = description;
}

export function prepareAnimation(input, preserveCreditPosition) {
  if (typeof preserveCreditPosition !== 'boolean') throw new TypeError('preserveCreditPosition: expected a boolean');
  const asset = { ...input };
  const { markup, stylesheet } = asset;
  if (typeof markup === 'string' && markup.includes('<!--')) {
    let start = 0;
    let result = '';
    while (start < markup.length) {
      const whitespace = /^[ \t\r\n]*/.exec(markup.slice(start))[0];
      start += whitespace.length;
      result += whitespace;
      if (!markup.startsWith('<!--', start)) break;
      const end = markup.indexOf('-->', start + 4);
      if (end < 0) fail('markup', 'ambiguous');
      const body = markup.slice(start + 4, end);
      if (body.includes('--') || body.endsWith('-')) fail('markup', 'ambiguous');
      addCredit(asset, 'markup', markup.slice(start, end + 3), body, preserveCreditPosition);
      start = end + 3;
    }
    asset.markup = result + markup.slice(start);
  }
  if (typeof stylesheet === 'string' && patterns.web.test(stylesheet)) {
    asset.stylesheet = stylesheet.replace(patterns.cssToken, (token, start) => {
      if (!token.startsWith('/*') || !patterns.web.test(token)) return token;
      if (!token.endsWith('*/') || patterns.inURL.test(cssView(stylesheet.slice(0, start)))) {
        fail('stylesheet', 'ambiguous');
      }
      addCredit(asset, 'stylesheet', token, token.slice(2, -2), preserveCreditPosition);
      const end = start + token.length;
      return start && end < stylesheet.length && !/[ \t\r\n\f]/.test(stylesheet[start - 1] + stylesheet[end])
        ? '/**/' : '';
    });
  }
  return asset;
}
