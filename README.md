# herdr-spread-panes — tmux `prefix+E` for Herdr

Bring tmux's **focused-pane spreading** to [Herdr](https://herdr.dev/): press `prefix+E` to balance the nearest uneven row or column, without retiling the whole tab. This is an on-demand action, not automatic resizing on split or close. See [what differs from tmux](#which-panes-change) for the geometry limits.

**Balance locally, not globally.** Unlike whole-tab equalization, this action starts at the focused pane and balances only the nearest uneven row or column. Repeated invocations can move outward through the split tree, leaving unrelated splits untouched. No layout picker or automatic resizing is needed.

**Goal: faithful tmux-style pane spreading for Herdr.** This plugin aims to reproduce tmux's `select-layout -E` behavior as faithfully as Herdr's layout model allows. See [geometry limits](#which-panes-change) for current differences.

## Install

Requires Herdr 0.9.0+ and Node.js on `PATH` in the Herdr server environment (macOS or Linux).

```sh
herdr plugin install clang-engineer/herdr-spread-panes
```

Bind the action in `~/.config/herdr/config.toml`:

```toml
[[keys.command]]
key = "prefix+shift+e"
type = "plugin_action"
command = "clang-engineer.spread-panes.spread"
description = "spread adjacent panes"
```

Then run `herdr server reload-config`. With the default prefix, press **Ctrl+b**, then **Shift+E**. The action also works through `herdr plugin action invoke spread --plugin clang-engineer.spread-panes`.

## Which panes change?

Only the current tab's pane layout is affected. Herdr's native sidebar is outside the split tree and keeps its width. A regular terminal pane used as a custom sidebar is not excluded.

Start at the focused pane's nearest split. Spread its row or column if uneven; otherwise climb toward the tab root until an uneven group is found. Stop after adjusting that group. A perpendicular subtree counts as one row/column slot; its internal splits are untouched. For example:

- `a | (b | c)`: spread the three columns to equal shares, whichever pane is focused.
- `(a / b) | c`, focused `a`: first balance `a / b`; leave the outer columns alone if that changes the layout.
- The same layout with `a / b` already balanced: balance the outer columns instead.

Herdr stores binary splits, while tmux can store several children in one split cell. Contiguous same-axis splits are treated as one group. The action changes only split ratios, never pane IDs, processes, or layout orientation.

This matches tmux's *focused-group selection*, not every detail of its geometry. tmux distributes leftover cells after each child's minimum size; Herdr applies its own minimum sizes and cell rounding. Very small terminals may therefore produce different pixel sizes or prevent an adjustment. If layout changes concurrently between export and updates, the API cannot apply all ratios atomically; a failure reports how many updates succeeded.

### Focused spreading in action

With pane A focused, each invocation balances the nearest uneven group:

```text
Before                 First prefix+E         Second prefix+E
+-----------+-----+    +-----------+-----+    +--------+--------+
| A*        |     |    | A*        |     |    | A*     |        |
|           |     |    |           |     |    |        |        |
|           | C   |    +-----------+ C   |    +--------+ C      |
+-----------+     |    | B         |     |    | B      |        |
| B         |     |    |           |     |    |        |        |
+-----------+-----+    +-----------+-----+    +--------+--------+
```

`*` marks the focused pane. The first invocation balances A and B without resizing C. The second skips the already balanced inner split and balances the outer columns, preserving the inner split.

The same behavior applies with the axes reversed (A and B side by side):

```text
Before                 First prefix+E         Second prefix+E
+----------+------+    +--------+--------+    +--------+--------+
| A*       | B    |    | A*     | B      |    | A*     | B      |
|          |      |    |        |        |    |        |        |
|          |      |    |        |        |    +--------+--------+
+----------+------+    +--------+--------+    | C               |
| C               |    | C               |    |                 |
+-----------------+    +-----------------+    +-----------------+
```

The first invocation balances the columns A and B; the second balances the outer rows without changing the inner column split.

## Development

```sh
node --test tests/*.test.mjs
```

The tests cover focused group selection, multi-column weighting, perpendicular split preservation, and partial API failures. No dependencies beyond Node.js are required.

## License

MIT
