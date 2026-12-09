// MathType / Equation Editor 3.0 binary MTEF parser (src/mtef.js): operator spacing,
// bounds & recursion guards, Equation Editor 3.0 Symbol charset, and text-mode escaping.
import test from 'node:test';
import assert from 'node:assert/strict';
const { mtefToTeX } = await import('../src/mtef.js');

/** Build an MTEF v5 byte stream with one LINE holding the given char records: [tf, code]. */
function mtef5Line(chars) {
  const bytes = [5, 1, 0, 5, 0, 0x78, 0, 0, 1, 0];
  for (const [tf, code] of chars) bytes.push(2, 0, tf + 128, code & 0xff, (code >> 8) & 0xff);
  bytes.push(0, 0);
  return new Uint8Array(bytes);
}

/** Build an MTEF v3 (Equation Editor 3.0) byte stream with one LINE holding [tf, code] chars. */
function mtef3Line(chars) {
  const bytes = [3, 1, 0, 3, 0, 1];
  for (const [tf, code] of chars) bytes.push(2, tf + 128, code & 0xff, (code >> 8) & 0xff);
  bytes.push(0, 0);
  return new Uint8Array(bytes);
}

test('MTEF v5 inserts spaces after TeX operator commands so variables never merge into invalid macros', () => {
  assert.equal(mtefToTeX(mtef5Line([[3, 0x61], [6, 0x22c5], [3, 0x62]])), 'a\\cdot b');
  assert.equal(mtefToTeX(mtef5Line([[3, 0x78], [6, 0x2264], [3, 0x61]])), 'x\\le a');
  assert.equal(mtefToTeX(mtef5Line([[3, 0x78], [6, 0x2208], [3, 0x41]])), 'x\\in A');
  assert.equal(mtefToTeX(mtef5Line([[3, 0x61], [6, 0x00b1], [3, 0x62]])), 'a\\pm b');
  assert.equal(mtefToTeX(mtef5Line([[6, 59696], [3, 0x78]])), '\\leqslant x');   // PUA \leqslant + x
});

test('MTEF v5 escapes TeX specials inside TF.TEXT runs', () => {
  const chars = [...'50% a&b #1_x'].map(ch => [1, ch.codePointAt(0)]);
  assert.equal(mtefToTeX(mtef5Line(chars)), '\\text{50\\% a\\&b \\#1\\_x}');
});

test('MTEF v3 (Equation Editor 3.0) maps Symbol/Greek font byte codes to real math symbols', () => {
  // Symbol font: 0x61='α', 0xA3='≤', 0x62='β', 0xB1='±', 0x70='π'
  const bytes = mtef3Line([[4, 0x61], [6, 0xa3], [4, 0x62], [6, 0xb1], [4, 0x70]]);
  assert.equal(mtefToTeX(bytes), '\\alpha \\le \\beta \\pm \\pi');
});

test('MTEF rejects truncated u16 reads and deeply nested malicious streams without stack overflow', () => {
  // truncated right in the middle of a u16 character code
  const truncated = new Uint8Array([5, 1, 0, 5, 0, 0, 0, 1, 0, 2, 0, 131, 0x61]);
  assert.throws(() => mtefToTeX(truncated), /unexpected end/);

  // 200 nested LINE records
  const deep = new Uint8Array(7 + 400);
  deep.set([5, 1, 0, 5, 0, 0, 0], 0);
  for (let i = 7; i < deep.length; i += 2) { deep[i] = 1; deep[i + 1] = 0; }
  assert.throws(() => mtefToTeX(deep), /nesting too deep/);
});
