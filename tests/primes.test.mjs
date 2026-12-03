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
test('primes in a superscript and prime characters become plain TeX primes', () => {
  assert.equal(primesTeX(String.raw`1^{\circ}2'3^{''}`), String.raw`1^{\circ}2'3''`);
  assert.equal(primesTeX(String.raw`f^{\doubleprime}`), "f''");
  assert.equal(primesTeX('2′3″'), "2'3''");
});
const { autoFences } = await import('../src/math.js');
const L = String.raw`\mathopen{}\left`, R = String.raw`\mathclose{}`;
test('typed brackets grow with their content (\\left … \\right), unpaired ones stay', () => {
  assert.equal(autoFences('f(x)=(a+b)'), `f${L}(x\\right)${R}=${L}(a+b\\right)${R}`);
  assert.equal(autoFences(String.raw`\{x\}`), `${L}\\{x\\right\\}${R}`);
  assert.equal(autoFences('[0;1)'), `${L}[0;1\\right)${R}`);                           // half-open interval
  for (const t of [']a;b[', String.raw`\left[\frac15;\infty\right[`, String.raw`\sqrt[3]{x}`, String.raw`\text{(azaz x)}`, String.raw`\big(x\big)`, '{(a}b)'])
    assert.equal(autoFences(t), t);                                                    // unpaired, sized, arguments, text, across groups
  assert.equal(autoFences(String.raw`\begin{cases}(a & b)\\ c\end{cases}`), String.raw`\begin{cases}(a & b)\\ c\end{cases}`);   // across cells
  assert.equal(autoFences(String.raw`\sqrt[3]{(x)}`), String.raw`\sqrt[3]{${L}(x\right)${R}}`);
});

test('primes that are already right, other commands and primes inside a superscript stay', () => {
  for (const t of ["f'(x)", String.raw`x^{\prime 2}`, String.raw`\primes`, String.raw`60^\circ`, String.raw`\degrees`]) assert.equal(primesTeX(t), t);
});
