// Mathematical signs in the text: which spaces get the width TeX gives them in a formula (src/editor/symbolSpacing.js).
import test from 'node:test';
import assert from 'node:assert/strict';
const { mathSpaces, mathOpMargins, punctGlueOffsets } = await import('../src/editor/symbolSpacing.js');
const kinds = t => mathSpaces(t).map(s => t.slice(0, s.at).replace(/\s/g, '_') + ':' + s.kind);
const margins = t => mathOpMargins(t).map(m => `${t[m.at]}@${m.at}:${m.kind}:${m.left ? 'L' : ''}${m.right ? 'R' : ''}`);

test('spaces beside relations, operations and after function names get TeX widths', () => {
  assert.deepEqual(kinds('x = 2'), ['x:rel', 'x_=:rel']);
  assert.deepEqual(kinds('a + b'), ['a:bin', 'a_+:bin']);
  assert.deepEqual(kinds('a - b'), ['a:bin', 'a_-:bin']);
  assert.deepEqual(kinds('a < b + c'), ['a:rel', 'a_<:rel', 'a_<_b:bin', 'a_<_b_+:bin']);
  assert.deepEqual(kinds('log x'), ['log:op']);
  assert.deepEqual(kinds('y = −3'), ['y:rel', 'y_=:rel']);     // a relation wins over the minus sign after it
  assert.deepEqual(kinds('y = -3'), ['y:rel', 'y_=:rel']);
});
test('ordinary prose keeps its spaces', () => {
  assert.deepEqual(kinds('Ez egy mondat – gondolatjellel, x-szel.'), []);
  assert.deepEqual(kinds('a katalógus x'), []);                   // "log" inside a word is not a function name
  assert.deepEqual(kinds(' '), []);                              // single space must not match REL.includes('')
  assert.deepEqual(kinds('aa a   '), []);                        // trailing spaces must never get .msp-rel
  assert.deepEqual(kinds('  hello  '), []);                      // leading and trailing spaces stay normal
});
test('unspaced math operators in normal text get TeX margins without doubling spaces or affecting unary signs', () => {
  // unspaced relations and binary operators
  assert.deepEqual(margins('x=2'), ['=@1:rel:LR']);
  assert.deepEqual(margins('a+b'), ['+@1:bin:LR']);
  assert.deepEqual(margins('a−b'), ['−@1:bin:LR']);
  assert.deepEqual(margins('a·b≠0'), ['·@1:bin:LR', '≠@3:rel:LR']);
  assert.deepEqual(margins('\ufffc+2=\ufffc'), ['+@1:bin:LR', '=@3:rel:LR']);
  // already-spaced operators do not double up
  assert.deepEqual(margins('x = 2'), []);
  assert.deepEqual(margins('a + b'), []);
  assert.deepEqual(margins('a - b'), []);
  // one-sided spacing only adds margin on the unspaced side
  assert.deepEqual(margins('x =2'), ['=@2:rel:R']);
  assert.deepEqual(margins('x= 2'), ['=@1:rel:L']);
  assert.deepEqual(margins('a +b'), ['+@2:bin:R']);
  assert.deepEqual(margins('a+ b'), ['+@1:bin:L']);
  // unary signs stay tight, relations next to unary signs still space properly
  assert.deepEqual(margins('y = −3'), []);
  assert.deepEqual(margins('y=−3'), ['=@1:rel:LR']);
  assert.deepEqual(margins('(−3)'), []);
  assert.deepEqual(margins('+5'), []);
  // compound ASCII relations & prose stay intact
  assert.deepEqual(margins('x<=2'), ['<@1:rel:L', '=@2:rel:R']);
  assert.deepEqual(margins('C++'), []);
  assert.deepEqual(margins('Ez egy mondat – gondolatjellel, x-szel.'), []);
});

test('punctGlueOffsets glues .,:\'"!? after words and formulas without gluing opening quotes or after spaces', () => {
  const glue = (t, math) => punctGlueOffsets(t, math).map(i => `${t[i]}@${i}`);
  assert.deepEqual(glue('szó. másik, harmadik: "idézet"! \'teszt\'?'), ['.@3', ',@10', ':@20', '"@29', '!@30', "'@38", '?@39']);
  // after a formula (\ufffc at index 0), punctuation is glued; after a non-math inline node (not in mathOffsets), it is not
  assert.deepEqual(glue('\ufffc, \ufffc.', new Set([0, 3])), [',@1', '.@4']);
  assert.deepEqual(glue('\ufffc,', new Set()), []);
  // leading punctuation or punctuation after space / opening bracket is not glued
  assert.deepEqual(glue('. "hello" ("a")'), ['"@8', '"@13']);
});
