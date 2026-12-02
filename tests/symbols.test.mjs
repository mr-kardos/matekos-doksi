// Mathematical signs in the text: which spaces get the width TeX gives them in a formula (src/editor/symbolSpacing.js).
import test from 'node:test';
import assert from 'node:assert/strict';
const { mathSpaces } = await import('../src/editor/symbolSpacing.js');
const kinds = t => mathSpaces(t).map(s => t.slice(0, s.at).replace(/\s/g, '_') + ':' + s.kind);

test('spaces beside relations, operations and after function names get TeX widths', () => {
  assert.deepEqual(kinds('x = 2'), ['x:rel', 'x_=:rel']);
  assert.deepEqual(kinds('a + b'), ['a:bin', 'a_+:bin']);
  assert.deepEqual(kinds('a < b + c'), ['a:rel', 'a_<:rel', 'a_<_b:bin', 'a_<_b_+:bin']);
  assert.deepEqual(kinds('log x'), ['log:op']);
  assert.deepEqual(kinds('y = −3'), ['y:rel', 'y_=:rel']);     // a relation wins over the minus sign after it
});
test('ordinary prose keeps its spaces', () => {
  assert.deepEqual(kinds('Ez egy mondat – gondolatjellel, x-szel.'), []);
  assert.deepEqual(kinds('a katalógus x'), []);                   // "log" inside a word is not a function name
});
