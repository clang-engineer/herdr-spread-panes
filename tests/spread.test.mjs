import test from 'node:test';
import assert from 'node:assert/strict';
import { run, spread } from '../spread.mjs';

const pane = pane_id => ({ type: 'pane', pane_id });
const split = (direction, ratio, first, second) => ({ type: 'split', direction, ratio, first, second });

test('three columns get equal shares, not a 50/25/25 binary split', () => {
  const root = split('right', 0.5, pane('a'), split('right', 0.8, pane('b'), pane('c')));
  assert.deepEqual(spread(root, 'b'), [
    { path: [], ratio: 1 / 3 },
    { path: [true], ratio: 0.5 },
  ]);
});

test('same-axis siblings in both subtrees form one group', () => {
  const root = split('down', 0.6,
    split('down', 0.7, pane('a'), pane('b')),
    split('down', 0.5, pane('c'), pane('d')));
  assert.deepEqual(spread(root, 'c'), [
    { path: [], ratio: 0.5 },
    { path: [false], ratio: 0.5 },
  ]);
});

test('stops at the closest changed split, preserving perpendicular layouts', () => {
  const root = split('right', 0.8, split('down', 0.7, pane('a'), pane('b')), pane('c'));
  assert.deepEqual(spread(root, 'a'), [{ path: [false], ratio: 0.5 }]);
  assert.deepEqual(spread(root, 'c'), [{ path: [], ratio: 0.5 }]);
});

test('climbs to a perpendicular parent only when the closer group is balanced', () => {
  const root = split('right', 0.8, split('down', 0.5, pane('a'), pane('b')), pane('c'));
  assert.deepEqual(spread(root, 'a'), [{ path: [], ratio: 0.5 }]);
});

test('single pane, balanced layout, and nonexistent focused pane', () => {
  assert.deepEqual(spread(pane('a'), 'a'), []);
  const root = split('right', 0.5, pane('a'), pane('b'));
  assert.deepEqual(spread(root, 'b'), []);
  assert.throws(() => spread(root, 'missing'), /absent/);
});

test('reports partial changes if Herdr rejects a later ratio', async () => {
  const root = split('right', 0.5, pane('a'), split('right', 0.8, pane('b'), pane('c')));
  let applied = 0;
  await assert.rejects(run('socket', 'b', async (_, method) => {
    if (method === 'layout.export') return { layout: { root } };
    if (applied++ === 1) throw new Error('pane layout changed');
  }), /applied 1\/2 split ratios before failure: pane layout changed/);
});
