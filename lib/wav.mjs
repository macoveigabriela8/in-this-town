// lib/wav.mjs
// A tiny WAV reader and writer, so the sound code needs no extra packages.
//
//   writeWav(path, [L, R], 44100)                 -> 16-bit PCM (with a little deterministic dither)
//   writeWav(path, [L, R], 48000, { float: true }) -> 32-bit float (no clipping, for in-between files)
//   readWav(path) -> { sampleRate, channels: [Float32Array, ...] }   (PCM 8/16/24/32-bit or float 32/64-bit)
import fs from "node:fs";

/**
 * Write planar float channels (values around -1..1) to a WAV file.
 * 16-bit output is rounded with triangular dither from a fixed-seed generator, so the same input
 * always gives the same bytes.
 */
export function writeWav(filePath, channels, sampleRate, { float = false } = {}) {
  const nch = channels.length;
  const n = channels[0].length;
  const bytesPerSample = float ? 4 : 2;
  const dataBytes = n * nch * bytesPerSample;
  const buf = Buffer.alloc(44 + dataBytes);
  buf.write("RIFF", 0, "ascii");
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write("WAVE", 8, "ascii");
  buf.write("fmt ", 12, "ascii");
  buf.writeUInt32LE(16, 16); // size of the fmt chunk
  buf.writeUInt16LE(float ? 3 : 1, 20); // 1 = integer PCM, 3 = IEEE float
  buf.writeUInt16LE(nch, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * nch * bytesPerSample, 28);
  buf.writeUInt16LE(nch * bytesPerSample, 32);
  buf.writeUInt16LE(bytesPerSample * 8, 34);
  buf.write("data", 36, "ascii");
  buf.writeUInt32LE(dataBytes, 40);

  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let off = 44;
  if (float) {
    for (let i = 0; i < n; i++) {
      for (let c = 0; c < nch; c++) {
        view.setFloat32(off, channels[c][i], true);
        off += 4;
      }
    }
  } else {
    let seed = 0x2545f491; // fixed seed: dither is deterministic
    const rand = () => {
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      return (seed >>> 0) / 4294967296;
    };
    for (let i = 0; i < n; i++) {
      for (let c = 0; c < nch; c++) {
        const v = channels[c][i] * 32767 + (rand() - rand()); // triangular dither of +-1 LSB
        let s = Math.round(v);
        if (s > 32767) s = 32767;
        else if (s < -32768) s = -32768;
        view.setInt16(off, s, true);
        off += 2;
      }
    }
  }
  fs.writeFileSync(filePath, buf);
}

/** Read a WAV file into planar Float32Array channels. */
export function readWav(filePath) {
  const buf = fs.readFileSync(filePath);
  if (buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WAVE") {
    throw new Error(`readWav: ${filePath} is not a RIFF/WAVE file`);
  }
  let pos = 12;
  let fmt = null;
  let dataStart = -1;
  let dataLen = 0;
  while (pos + 8 <= buf.length) {
    const id = buf.toString("ascii", pos, pos + 4);
    let size = buf.readUInt32LE(pos + 4);
    const body = pos + 8;
    if (id === "fmt ") {
      let format = buf.readUInt16LE(body);
      const nch = buf.readUInt16LE(body + 2);
      const sampleRate = buf.readUInt32LE(body + 4);
      const bits = buf.readUInt16LE(body + 14);
      if (format === 0xfffe && size >= 40) format = buf.readUInt16LE(body + 24); // WAVE_FORMAT_EXTENSIBLE
      fmt = { format, nch, sampleRate, bits };
    } else if (id === "data") {
      dataStart = body;
      // Streams written to a pipe may carry a size of 0 or 0xFFFFFFFF: then the data runs to the end.
      if (size === 0 || size === 0xffffffff || body + size > buf.length) size = buf.length - body;
      dataLen = size;
      break;
    }
    pos = body + size + (size & 1); // chunks are padded to an even size
  }
  if (!fmt || dataStart < 0) throw new Error(`readWav: ${filePath} has no fmt or data chunk`);

  const { format, nch, sampleRate, bits } = fmt;
  const bytes = bits / 8;
  const n = Math.floor(dataLen / (bytes * nch));
  const channels = Array.from({ length: nch }, () => new Float32Array(n));
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let off = dataStart;
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < nch; c++) {
      let v;
      if (format === 3 && bits === 32) v = view.getFloat32(off, true);
      else if (format === 3 && bits === 64) v = view.getFloat64(off, true);
      else if (bits === 16) v = view.getInt16(off, true) / 32768;
      else if (bits === 24) {
        let x = buf[off] | (buf[off + 1] << 8) | (buf[off + 2] << 16);
        if (x & 0x800000) x -= 0x1000000;
        v = x / 8388608;
      } else if (bits === 32) v = view.getInt32(off, true) / 2147483648;
      else if (bits === 8) v = (buf[off] - 128) / 128;
      else throw new Error(`readWav: unsupported sample format (format ${format}, ${bits} bits)`);
      channels[c][i] = v;
      off += bytes;
    }
  }
  return { sampleRate, channels };
}
