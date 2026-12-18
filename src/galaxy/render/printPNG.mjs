// A single zlib stream across IDAT chunks. Only one band of uncompressed rows
// is held at a time, so the final image never needs a full-size canvas.
export async function encodePrintPNG(width, height, writeBands, pixelsPerMeter) {
  if (typeof CompressionStream === 'undefined') {
    throw new Error('Ce navigateur ne permet pas l’encodage des grands PNG.');
  }
  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  header[8] = 8; // bits per channel
  header[9] = 2; // opaque RGB
  const parts = [Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10)];
  appendChunk(parts, 'IHDR', header);
  appendChunk(parts, 'sRGB', Uint8Array.of(0)); // perceptual sRGB
  if (pixelsPerMeter) {
    const density = new Uint8Array(9);
    const physical = new DataView(density.buffer);
    physical.setUint32(0, pixelsPerMeter);
    physical.setUint32(4, pixelsPerMeter);
    density[8] = 1; // metres
    appendChunk(parts, 'pHYs', density);
  }

  const stream = new CompressionStream('deflate');
  const writer = stream.writable.getWriter();
  const reader = stream.readable.getReader();
  const drain = (async () => {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      appendChunk(parts, 'IDAT', value);
    }
  })();
  // Observe errors while the producer is still writing.
  drain.catch(() => {});
  try {
    await writeBands(bytes => writer.write(bytes));
    await writer.close();
    await drain;
  } catch (error) {
    await writer.abort(error).catch(() => {});
    await drain.catch(() => {});
    throw error;
  } finally {
    reader.releaseLock();
    writer.releaseLock();
  }
  appendChunk(parts, 'IEND', new Uint8Array(0));
  return new Blob(parts, { type: 'image/png' });
}

const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  for (let bit = 0; bit < 8; ++bit) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  return value;
});

function appendChunk(parts, type, data) {
  const prefix = new Uint8Array(8);
  new DataView(prefix.buffer).setUint32(0, data.length);
  for (let i = 0; i < 4; ++i) prefix[i + 4] = type.charCodeAt(i);
  let crc = 0xffffffff;
  for (let i = 4; i < 8; ++i) crc = crcTable[(crc ^ prefix[i]) & 255] ^ (crc >>> 8);
  for (const byte of data) crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8);
  const suffix = new Uint8Array(4);
  new DataView(suffix.buffer).setUint32(0, crc ^ 0xffffffff);
  parts.push(prefix, data, suffix);
}
