import { SaxesParser } from 'saxes';
import { ANIMATION_LIMITS, offlineCSS } from './animation-source.mjs';

const tags = new Set([
  'div', 'section', 'main', 'article', 'span', 'p', 'h1', 'h2', 'h3', 'strong', 'em', 'b', 'i', 'ul', 'ol', 'li', 'br',
  'svg', 'g', 'defs', 'symbol', 'use', 'path', 'rect', 'circle', 'ellipse', 'polyline', 'polygon', 'line',
  'text', 'tspan', 'linearGradient', 'radialGradient', 'stop', 'clipPath', 'mask', 'pattern', 'filter',
  'feGaussianBlur', 'feOffset', 'feFlood', 'feColorMatrix', 'feMerge', 'feMergeNode', 'feBlend', 'feComposite',
  'feTurbulence', 'feDisplacementMap',
]);
const attributes = new Set([
  'id', 'class', 'style', 'role', 'aria-hidden', 'aria-label', 'xmlns', 'href', 'viewBox', 'preserveAspectRatio',
  'width', 'height', 'x', 'y', 'cx', 'cy', 'r', 'rx', 'ry', 'd', 'points', 'x1', 'x2', 'y1', 'y2', 'fx', 'fy', 'fr',
  'transform', 'fill', 'fill-opacity', 'fill-rule', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin',
  'stroke-dasharray', 'stroke-dashoffset', 'stroke-opacity', 'opacity', 'clip-path', 'clip-rule', 'mask', 'filter',
  'gradientUnits', 'gradientTransform', 'patternUnits', 'patternTransform', 'offset', 'stop-color', 'stop-opacity',
  'filterUnits', 'primitiveUnits', 'in', 'in2', 'result', 'stdDeviation', 'dx', 'dy', 'flood-color', 'flood-opacity',
  'mode', 'type', 'values', 'operator', 'k1', 'k2', 'k3', 'k4', 'baseFrequency', 'numOctaves', 'seed', 'scale',
  'xChannelSelector', 'yChannelSelector', 'font-size', 'font-weight', 'text-anchor', 'dominant-baseline', 'pathLength',
]);
const geometry = new Set(['path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon']);
const references = new Set(['use', 'linearGradient', 'radialGradient', 'pattern']);
const paintAttributes = new Set(['style', 'fill', 'stroke', 'clip-path', 'mask', 'filter']);

function validAttribute(tag, key, value) {
  if (!attributes.has(key) || Buffer.byteLength(value) > 8192) return false;
  if (key === 'xmlns') return tag === 'svg' && value === 'http://www.w3.org/2000/svg';
  if (key === 'href') return references.has(tag) && /^#[a-zA-Z_][a-zA-Z0-9_.-]{0,63}$/.test(value);
  if (key === 'pathLength') {
    const length = Number(value);
    return geometry.has(tag) && /^\+?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(value) &&
      Number.isFinite(length) && length > 0;
  }
  return paintAttributes.has(key) ? offlineCSS(value) : !/https?:\/\//i.test(value);
}

export function validAnimationMarkup(markup) {
  if (markup.includes('<!') || markup.includes('<?') || Buffer.byteLength(markup) > ANIMATION_LIMITS.markup) return false;
  const parser = new SaxesParser({ fragment: true });
  let depth = 1;
  let count = 1;
  let lightCount = 0;
  let pendingLightSpan = false;
  parser.on('opentag', (tag) => {
    depth += 1;
    count += 1;
    const fields = Object.entries(tag.attributes);
    if (depth > 24 || count > 2048 || fields.length > 40 || !tags.has(tag.name) ||
        !fields.every(([key, value]) => validAttribute(tag.name, key, value))) {
      throw new TypeError('Unsupported animation markup');
    }
    pendingLightSpan = tag.name === 'span' && fields.length === 0 && depth <= 4;
  });
  parser.on('closetag', () => {
    if (pendingLightSpan) lightCount += 1;
    pendingLightSpan = false;
    depth -= 1;
  });
  parser.on('text', (text) => {
    if (/https?:\/\//i.test(text)) throw new TypeError('External reference');
  });
  try {
    parser.write(markup).close();
    return count > 1 && count - lightCount + Math.ceil(lightCount / 6) <= 384;
  } catch {
    return false;
  }
}
