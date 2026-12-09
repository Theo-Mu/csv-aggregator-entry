// Fastest CSV Key-Value Aggregator in Node — v3 (final submission candidate).
// Loaded by the tiny main.ts trampoline so Node 22 never pays .ts
// type-stripping on the real program. Plain readable CommonJS source.
// Reads /input/<id>.in, writes "<key> <sum>" per distinct key, byte-sorted,
// to /output/<id>.out.
'use strict';
const { mkdirSync, readFileSync, readdirSync, writeFileSync } = require('node:fs');

const inputDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
const name = readdirSync(inputDir)[0];
const buf = readFileSync(inputDir + '/' + name);
const n = buf.length;

// Open-addressing hash table over the raw key bytes. Keys live in the input
// buffer itself (the arena); the table stores one packed Uint32 per key —
// (start << 6) | keyLen, valid because start < 2^26 (largest input 6.3 MB)
// and keyLen <= 32 — plus the hash and the running sum. No per-key objects,
// no Buffer slices, no separate offset/length arrays, no strings until
// output time. meta[s] === 0 means empty (keyLen is never 0).
// Initial cap is sized from the input: assuming ~8 bytes a row, a table that
// already holds the estimated distinct count at 0.7 load, clamped to
// [4096, 65536], so distinct-20k never grows at all and tiny inputs stay small.
let cap = 4096;
while (cap < 65536 && cap * 7 < (n >> 3) * 10) cap <<= 1;
let mask = cap - 1;
let limit = ((cap * 7) / 10) | 0; // grow once count reaches this
let meta = new Uint32Array(cap);
let hash = new Uint32Array(cap);
let sum = new Float64Array(cap);
let count = 0;

function grow() {
  const ncap = cap << 1;
  const nmask = ncap - 1;
  const nmeta = new Uint32Array(ncap);
  const nhash = new Uint32Array(ncap);
  const nsum = new Float64Array(ncap);
  for (let s = 0; s < cap; s++) {
    if (meta[s] === 0) continue;
    let t = hash[s] & nmask;
    while (nmeta[t] !== 0) t = (t + 1) & nmask;
    nmeta[t] = meta[s];
    nhash[t] = hash[s];
    nsum[t] = sum[s];
  }
  cap = ncap; mask = nmask;
  limit = ((cap * 7) / 10) | 0;
  meta = nmeta; hash = nhash; sum = nsum;
}

// Single-pass scan over a Uint8Array view of the input: one while loop finds
// the comma while computing FNV-1a, then parses the integer until a byte < 48
// (which stops at \r / \n / EOF). No indexOf calls, no second scan, no C++
// boundary crossings per line. Empty lines (\n, \r\n, lone \r) are skipped.
const u = new Uint8Array(buf.buffer, buf.byteOffset, n);
let i = 0;
let b = 0;
while (i < n) {
  b = u[i];
  if (b === 10) { i++; continue; }
  if (b === 13) { i++; if (i < n && u[i] === 10) i++; continue; }
  // Key scan + FNV-1a until the comma (44).
  let h = 2166136261;
  let k = i;
  while (k < n && (b = u[k]) !== 44) { h ^= b; h = Math.imul(h, 16777619); k++; }
  if (k >= n) break; // no comma before EOF: malformed input, never in spec
  const keyLen = k - i;
  h >>>= 0;
  // Parse the signed 32-bit decimal value straight from the bytes.
  let j = k + 1;
  let v = 0;
  let neg = false;
  if (j < n && u[j] === 45) { neg = true; j++; }
  while (j < n && (b = u[j]) >= 48) { v = v * 10 + (b - 48); j++; }
  if (neg) v = -v;
  // Insert / accumulate. The grow check lives only in the new-key branch
  // (a hit never grows), against the precomputed integer limit.
  let s = h & mask;
  while (true) {
    if (meta[s] === 0) {
      if (count >= limit) { grow(); s = h & mask; continue; }
      meta[s] = (i << 6) | keyLen; hash[s] = h; sum[s] = v; count++;
      break;
    }
    if (hash[s] === h) {
      const m = meta[s];
      if ((m & 63) === keyLen) {
        const o = m >>> 6;
        let same = true;
        for (let k2 = 0; k2 < keyLen; k2++) {
          if (u[o + k2] !== u[i + k2]) { same = false; break; }
        }
        if (same) { sum[s] += v; break; }
      }
    }
    s = (s + 1) & mask;
  }
  // Advance past the line terminator (\r\n, \n or lone \r, or EOF).
  i = j;
  if (i < n) {
    if (u[i] === 13) { i++; if (i < n && u[i] === 10) i++; }
    else if (u[i] === 10) i++;
  }
}

mkdirSync(outputDir, { recursive: true });
// Sort key strings with the default (native, comparator-free) sort. Each
// string carries its table slot after a NUL byte (keys are printable ASCII,
// so NUL never occurs in a key and never decides the order between distinct
// keys); the slot gives the sum directly — no re-probe, no per-character
// string-to-bytes conversion (which cost ~35 ms over 20,000 keys).
// One latin1 string for the whole input: key strings are O(1) slices of it
// (V8 SlicedString, no copy) instead of one buf.toString C++ call per key.
const text = buf.toString('latin1');
const keys = new Array(count);
let p = 0;
for (let s = 0; s < cap; s++) {
  const m = meta[s];
  if (m !== 0) keys[p++] = text.slice(m >>> 6, (m >>> 6) + (m & 63)) + '\0' + s;
}
keys.sort();
const parts = new Array(count);
for (let k = 0; k < count; k++) {
  const ks = keys[k];
  const z = ks.indexOf('\0');
  parts[k] = ks.slice(0, z) + ' ' + sum[+ks.slice(z + 1)];
}
writeFileSync(outputDir + '/' + name.slice(0, -3) + '.out', count ? parts.join('\n') + '\n' : '');
