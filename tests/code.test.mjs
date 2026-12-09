// The editor's code (src/main.js = the joined parts in src/main/, see vite.config.js): no part is forgotten, the
// joined module is valid, and no file uses a name that does not exist, reassigns a constant or declares something twice.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { ESLint } from 'eslint';
import { rules, languageOptions } from '../eslint.config.js';
import { transform } from 'esbuild';
import { joinParts } from '../vite.config.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const main = path.join(root, 'src', 'main.js'), partsDir = path.join(root, 'src', 'main');
const lint = () => new ESLint({ cwd: root, overrideConfigFile: true, overrideConfig: [{ languageOptions, rules, linterOptions: { reportUnusedDisableDirectives: 'off' } }] });   // the rules of npm run lint
const problems = results => results.flatMap(r => r.messages.filter(m => m.severity === 2).map(m => `${path.relative(root, r.filePath)}:${m.line}  ${m.message}`));

test('every file in src/main/ is listed in main.js exactly once', () => {
  const listed = joinParts(main).parts.map(f => path.basename(f)), found = readdirSync(partsDir).filter(f => f.endsWith('.js'));
  assert.deepEqual([...listed].sort(), [...found].sort());
  assert.equal(new Set(listed).size, listed.length);
});

test('the joined editor module is valid JavaScript', async () => {
  await transform(joinParts(main).code, { loader: 'js', format: 'esm' });
});

test('no undefined names, no reassigned constants (joined editor, modules, scripts and tests)', async () => {
  const joinedEslint = lint();
  const joined = await joinedEslint.lintText(joinParts(main).code, { filePath: main });
  const projEslint = new ESLint({ cwd: root });
  const others = (await projEslint.lintFiles(['src/**/*.js', 'scripts/**/*.mjs', 'tests/**/*.mjs', '*.js'])).filter(r => r.filePath !== main && path.dirname(r.filePath) !== partsDir);   // the parts are checked joined
  assert.deepEqual(problems([...joined, ...others]), []);
});
