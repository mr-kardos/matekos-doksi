// Primes and degrees from the formula editor (MathLive) become what TeX writes (src/math.js primesTeX).
import test from 'node:test';
import assert from 'node:assert/strict';
const { primesTeX } = await import('../src/math.js');

test('\\degree, \\doubleprime, \\prime on the line and x^{\\prime}^{\\prime} become TeX primes and degrees', () => {
  assert.equal(primesTeX(String.raw`1\degree2\prime3\doubleprime`), String.raw`1{}^{\circ}2'3''`);
  assert.equal(primesTeX(String.raw`f^{\prime}^{\prime}(x)`), "f''(x)");
  assert.equal(primesTeX(String.raw`f^{\prime}(x)+g^\prime`), "f'(x)+g'");
  assert.equal(primesTeX(String.raw`a\tripleprime`), "a'''");
  assert.equal(primesTeX(String.raw`x^2\degree`), String.raw`x^2{}^{\circ}`);
});
test('primes that are already right, other commands and primes inside a superscript stay', () => {
  for (const t of ["f'(x)", String.raw`x^{\prime 2}`, String.raw`\primes`, String.raw`60^\circ`, String.raw`\degrees`]) assert.equal(primesTeX(t), t);
});
