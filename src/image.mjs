const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
export const MAX_IMAGE_BASE64 = Math.ceil(MAX_IMAGE_BYTES / 3) * 4;
const PNG_SIGNATURE = Buffer.from('89504e470d0a1a0a', 'hex');
const PNG_DEPTHS = {
  0: [1, 2, 4, 8, 16],
  2: [8, 16],
  3: [1, 2, 4, 8],
  4: [8, 16],
  6: [8, 16],
};

function validDimensions(width, height) {
  return width > 0 && width <= 8192 && height > 0 && height <= 8192 && width * height <= 24_000_000;
}

function imageKind(data) {
  if (data.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)) return 'png';
  if (data[0] === 0xff && data[1] === 0xd8) return 'jpeg';
  return undefined;
}

export function encodeImage(bytes) {
  if (!(bytes instanceof Uint8Array || bytes instanceof ArrayBuffer)) {
    throw new TypeError('addImage: expected Uint8Array or ArrayBuffer, not a path or URL');
  }
  if (!bytes.byteLength || bytes.byteLength > MAX_IMAGE_BYTES) {
    throw new TypeError('addImage: expected 1 byte to 2 MiB of image data');
  }
  const data = Buffer.from(bytes instanceof ArrayBuffer ? new Uint8Array(bytes) : bytes);
  const kind = imageKind(data);
  if (!kind) throw new TypeError('addImage: expected PNG or JPEG bytes');
  return { kind, bytes: data.toString('base64') };
}

const crcTable = Uint32Array.from({ length: 256 }, (unused, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit++) {
    value = value & 1 ? (value >>> 1) ^ 0xedb88320 : value >>> 1;
  }
  return value;
});

function pngChecksum(data, start, end) {
  let crc = 0xffffffff;
  for (let position = start; position < end; position++) {
    crc = (crc >>> 8) ^ crcTable[(crc ^ data[position]) & 255];
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function validPNG(data) {
  let offset = PNG_SIGNATURE.length;
  let colorType;
  let bitDepth;
  let palette = false;
  let hasData = false;
  let dataEnded = false;
  let compressedLength = 0;
  let compressionHeader = 0;
  while (offset + 12 <= data.length) {
    const length = data.readUInt32BE(offset);
    const start = offset + 8;
    const end = start + length;
    if (end + 4 > data.length) return false;
    const type = data.toString('latin1', offset + 4, start);
    if (!/^[a-zA-Z]{2}[A-Z][a-zA-Z]$/.test(type)) return false;
    if (pngChecksum(data, offset + 4, end) !== data.readUInt32BE(end)) return false;
    if (offset === PNG_SIGNATURE.length && type !== 'IHDR') return false;
    if (hasData && type !== 'IDAT') dataEnded = true;
    if (type === 'IHDR') {
      if (offset !== PNG_SIGNATURE.length || length !== 13) return false;
      if (!validDimensions(data.readUInt32BE(start), data.readUInt32BE(start + 4))) return false;
      bitDepth = data[start + 8];
      colorType = data[start + 9];
      if (!PNG_DEPTHS[colorType]?.includes(bitDepth)) return false;
      if (data[start + 10] !== 0 || data[start + 11] !== 0 || data[start + 12] > 1) return false;
    } else if (type === 'PLTE') {
      if (palette || hasData || colorType === 0 || colorType === 4) return false;
      if (length === 0 || length % 3 !== 0 || length > 768) return false;
      if (colorType === 3 && length / 3 > 2 ** bitDepth) return false;
      palette = true;
    } else if (type === 'IDAT') {
      if (dataEnded || (colorType === 3 && !palette)) return false;
      hasData = true;
      for (let index = 0; index < length && compressedLength + index < 2; index++) {
        compressionHeader = (compressionHeader << 8) | data[start + index];
      }
      compressedLength += length;
    } else if (type === 'IEND') {
      return end + 4 === data.length && length === 0 && compressedLength > 8 &&
        (compressionHeader & 0x8f20) === 0x0800 && compressionHeader % 31 === 0;
    } else if (type === 'acTL' || type === 'fcTL' || type === 'fdAT' || /^[A-Z]/.test(type)) {
      return false;
    }
    offset = end + 4;
  }
  return false;
}

function scanEnd(data, start) {
  let cursor = start;
  let hasPayload = false;
  while (cursor < data.length) {
    if (data[cursor] !== 0xff) {
      hasPayload = true;
      cursor++;
      continue;
    }
    const prefix = cursor;
    while (data[cursor] === 0xff) cursor++;
    const marker = data[cursor++];
    if (marker === 0) hasPayload = true;
    else if (marker < 0xd0 || marker > 0xd7) return hasPayload ? prefix : -1;
  }
  return -1;
}

function validJPEG(data) {
  let offset = 2;
  let hasQuantization = false;
  let hasHuffman = false;
  let hasScan = false;
  const components = new Set();
  while (offset < data.length) {
    if (data[offset] !== 0xff) return false;
    while (data[offset] === 0xff) offset++;
    const marker = data[offset++];
    if (marker === 0xd9) return hasScan && offset === data.length;
    if (offset + 2 > data.length) return false;
    const length = data.readUInt16BE(offset);
    const start = offset + 2;
    const end = offset + length;
    if (length < 2 || end > data.length) return false;
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
      if (components.size || length < 11 || data[start] !== 8) return false;
      if (!validDimensions(data.readUInt16BE(start + 3), data.readUInt16BE(start + 1))) return false;
      const count = data[start + 5];
      if (count < 1 || count > 4 || length !== 8 + 3 * count) return false;
      for (let position = start + 6; position < end; position += 3) {
        const sampling = data[position + 1];
        if ((sampling >> 4) < 1 || (sampling >> 4) > 4 || (sampling & 15) < 1 || (sampling & 15) > 4) return false;
        if (components.has(data[position]) || data[position + 2] > 3) return false;
        components.add(data[position]);
      }
    } else if (marker === 0xdb) {
      if (length < 67) return false;
      let position = start;
      while (position < end) {
        const precision = data[position] >> 4;
        if (precision > 1 || (data[position] & 15) > 3) return false;
        position += 1 + 64 * (precision + 1);
      }
      if (position !== end) return false;
      hasQuantization = true;
    } else if (marker === 0xc4) {
      if (length < 20) return false;
      let position = start;
      while (position < end) {
        if (position + 17 > end || (data[position] & 0xec) !== 0) return false;
        position++;
        let symbols = 0;
        for (let index = 0; index < 16; index++) symbols += data[position++];
        if (!symbols || symbols > 256 || position + symbols > end) return false;
        position += symbols;
      }
      hasHuffman = true;
    } else if (marker === 0xda) {
      if (!hasQuantization || !hasHuffman || length < 8) return false;
      const count = data[start];
      if (count < 1 || count > components.size || length !== 6 + 2 * count) return false;
      const selected = new Set();
      for (let position = start + 1; position < end - 3; position += 2) {
        const component = data[position];
        if (!components.has(component) || selected.has(component) || (data[position + 1] & 0xcc) !== 0) return false;
        selected.add(component);
      }
      if (data[end - 3] > data[end - 2] || data[end - 2] > 63) return false;
      hasScan = true;
      offset = scanEnd(data, end);
      if (offset === -1) return false;
      continue;
    } else if (marker === 0xdd) {
      if (length !== 4) return false;
    } else if (marker >= 0xe0 && marker <= 0xef) {
      if (marker === 0xe2 && length >= 6 && data.toString('latin1', start, start + 4) === 'MPF\0') return false;
    } else if (marker !== 0xfe) {
      return false;
    }
    offset = end;
  }
  return false;
}

export function imageError(kind, bytes) {
  if (!bytes.length || bytes.length > MAX_IMAGE_BASE64 || bytes.length % 4 !== 0) {
    return 'Expected canonical base64 for a PNG or JPEG up to 2 MiB';
  }
  const data = Buffer.from(bytes, 'base64');
  if (data.length > MAX_IMAGE_BYTES || data.toString('base64') !== bytes) {
    return 'Expected canonical base64 for a PNG or JPEG up to 2 MiB';
  }
  if (imageKind(data) !== kind) return 'Image kind does not match the bytes';
  if (!(kind === 'png' ? validPNG(data) : validJPEG(data))) {
    return 'Expected a single-frame PNG or JPEG, dimensions up to 8192 and 24,000,000 pixels';
  }
}
