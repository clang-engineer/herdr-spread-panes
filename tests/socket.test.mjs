import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { run } from '../spread.mjs';

test('socket action spreads three columns without moving or replacing panes', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'herdr-spread-'));
  const socket = join(directory, 'herdr.sock');
  const root = {
    type: 'split', direction: 'right', ratio: 0.5,
    first: { type: 'pane', pane_id: 'a' },
    second: {
      type: 'split', direction: 'right', ratio: 0.8,
      first: { type: 'pane', pane_id: 'b' },
      second: { type: 'pane', pane_id: 'c' },
    },
  };
  const server = net.createServer(connection => {
    let input = '';
    connection.on('data', chunk => {
      input += chunk;
      const end = input.indexOf('\n');
      if (end < 0) return;
      const request = JSON.parse(input.slice(0, end));
      assert.equal(request.params.pane_id, 'b');
      if (request.method === 'layout.export') {
        connection.end(JSON.stringify({ id: request.id, result: { layout: { root } } }) + '\n');
        return;
      }
      assert.equal(request.method, 'layout.set_split_ratio');
      const target = request.params.path.reduce((node, second) => second ? node.second : node.first, root);
      target.ratio = request.params.ratio;
      connection.end(JSON.stringify({ id: request.id, result: {} }) + '\n');
    });
  });
  try {
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(socket, resolve);
    });
    assert.equal(await run(socket, 'b'), 2);
    assert.equal(root.ratio, 1 / 3);
    assert.equal(root.second.ratio, 0.5);
    assert.deepEqual([root.first.pane_id, root.second.first.pane_id, root.second.second.pane_id], ['a', 'b', 'c']);
  } finally {
    await new Promise(resolve => server.close(resolve));
    await rm(directory, { recursive: true, force: true });
  }
});
