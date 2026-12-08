import net from 'node:net';
import { pathToFileURL } from 'node:url';

// Herdr's binary same-axis chains represent a tmux multi-child split cell.
// A perpendicular subtree occupies one slot and keeps its internal layout.
function slots(node, direction) {
  return node.type === 'split' && node.direction === direction
    ? slots(node.first, direction) + slots(node.second, direction)
    : 1;
}

function findPane(node, paneId, path = []) {
  if (node.type === 'pane') return node.pane_id === paneId ? path : null;
  return findPane(node.first, paneId, [...path, false])
    ?? findPane(node.second, paneId, [...path, true]);
}

function at(root, path) {
  return path.reduce((node, second) => second ? node.second : node.first, root);
}

function collect(node, path, direction, updates) {
  if (node.type !== 'split' || node.direction !== direction) return;
  const first = slots(node.first, direction);
  const second = slots(node.second, direction);
  const ratio = first / (first + second);
  if (Math.abs(node.ratio - ratio) > 0.000001) updates.push({ path, ratio });
  collect(node.first, [...path, false], direction, updates);
  collect(node.second, [...path, true], direction, updates);
}

// Like tmux select-layout -E: stop at the first uneven group on the path from
// the focused pane to the root. Same-axis binary chains form one logical group.
export function spread(root, paneId) {
  const panePath = findPane(root, paneId);
  if (panePath === null) throw new Error(`pane ${paneId} is absent from the layout`);

  for (let depth = panePath.length - 1; depth >= 0;) {
    let groupPath = panePath.slice(0, depth);
    const direction = at(root, groupPath).direction;
    while (groupPath.length && at(root, groupPath.slice(0, -1)).direction === direction) {
      groupPath = groupPath.slice(0, -1);
    }
    const updates = [];
    collect(at(root, groupPath), groupPath, direction, updates);
    if (updates.length) return updates;
    depth = groupPath.length - 1;
  }
  return [];
}

function request(socket, method, params) {
  return new Promise((resolve, reject) => {
    const connection = net.createConnection(socket);
    let data = '';
    let settled = false;
    const timeout = setTimeout(() => connection.destroy(new Error(`${method} timed out`)), 5000);
    function finish(error, result) {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      connection.end();
      if (error) reject(error);
      else resolve(result);
    }
    connection.on('connect', () => connection.write(JSON.stringify({ id: 'spread', method, params }) + '\n'));
    connection.on('data', chunk => {
      data += chunk;
      const end = data.indexOf('\n');
      if (end < 0) return;
      try {
        const response = JSON.parse(data.slice(0, end));
        finish(response.error ? new Error(response.error.message ?? JSON.stringify(response.error)) : null, response.result);
      } catch (error) {
        finish(error);
      }
    });
    connection.on('end', () => finish(new Error(`${method} returned no response`)));
    connection.on('error', error => finish(error));
  });
}

export async function run(socket, paneId, call = request) {
  if (!socket || !paneId) throw new Error('run from a focused Herdr pane');
  const scope = { pane_id: paneId };
  const exported = await call(socket, 'layout.export', scope);
  const root = exported?.layout?.root;
  if (!root) throw new Error('layout.export returned no root');
  const updates = spread(root, paneId);
  let applied = 0;
  for (const { path, ratio } of updates) {
    try {
      await call(socket, 'layout.set_split_ratio', { ...scope, path, ratio });
      applied++;
    } catch (error) {
      throw new Error(`applied ${applied}/${updates.length} split ratios before failure: ${error.message}`);
    }
  }
  return applied;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run(process.env.HERDR_SOCKET_PATH, process.env.HERDR_PANE_ID)
    .then(count => console.log(`spread: adjusted ${count} split(s)`))
    .catch(error => { console.error(`spread: ${error.message}`); process.exitCode = 1; });
}
