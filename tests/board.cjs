const assert = require('node:assert/strict');
const layout = require('../dist/board.js');
const rules = require('../dist/rules.js');

// Check the same tile IDs, including the routing lane, in either orientation.
for (const [rows, cols] of [[6, 8], [8, 10], [6, 9]]) {
  const game = rules(rows, cols);
  for (const [w, h, vertical] of [[376, 510, true], [526, 375, false],
    [306, 335, true], [452, 278, false], [949, 656, false]]) {
    const grid = layout(w, h, rows, cols, vertical);
    assert.equal(grid.across, vertical ? rows : cols);
    assert.equal(grid.down, vertical ? cols : rows);
    const locations = new Set();
    for (let i = 0; i < rows * cols; i++) {
      const p = [1 + i % cols, 1 + Math.floor(i / cols)];
      const [x, y] = grid.center(i);
      assert.deepEqual(grid.point(p), [x, y]);
      assert.deepEqual(grid.slot(i), (vertical ? p.reverse() : p).map(n => n - 1));
      assert.ok(x > grid.cell / 2 && x < w - grid.cell / 2);
      assert.ok(y > grid.cell / 2 && y < h - grid.cell / 2);
      locations.add([x, y].join(','));
    }
    assert.equal(locations.size, rows * cols);

    // A full board blocks all interior routes except the direct neighbors.
    const cards = Array(rows * cols).fill(0);
    const last = cards.length - 1;
    for (const [a, b] of [[0,cols - 1],[0,last - cols + 1],[last,cols - 1],[last,last - cols + 1]]) {
      const route = game.route(cards, a, b);
      assert.equal(route.length, 4);
      const points = route.map(grid.point);
      assert.deepEqual(points[0], grid.center(a));
      assert.deepEqual(points[3], grid.center(b));
      points.forEach(([x, y], i) => {
        assert.ok(x > 0 && x < w && y > 0 && y < h);
        if (i) assert.ok(points[i-1][0] === x || points[i-1][1] === y);
        if (i === 1 || i === 2) {
          assert.ok(x < grid.left || x > w - grid.left || y < grid.top || y > h - grid.top);
        }
      });
    }
    assert.equal(game.route(cards, 0, 1).length, 2);
    assert.equal(game.route(cards, 0, cols + 1), null);
    cards[1] = null;
    assert.equal(game.route(cards, 0, cols + 1).length, 3);
    cards[cols + 1] = 1;
    assert.equal(game.route(cards, 0, cols + 1), null);
  }
}
console.log('Board and path mapping passed (6x8, 8x10, 6x9).');
