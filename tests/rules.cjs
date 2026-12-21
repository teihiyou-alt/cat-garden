'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const createRules = require('../dist/rules.js');

for (const [rows, cols] of [[6,8], [8,10]]) {
  test(`${rows}x${cols} deals, route limits, manual and automatic shuffles`, t => {
    let seed = 197238;
    t.mock.method(Math, 'random', () => {
      seed = (Math.imul(seed,1664525) + 1013904223) >>> 0;
      return seed / 2**32;
    });
    const rules = createRules(rows,cols);
    function shuffle(board) {
      const prev = board.slice();
      rules.redeal(board);
      assert.deepEqual(board.map(x=>x===null),prev.map(x=>x===null));
      assert.deepEqual(board.slice().sort(),prev.sort());
      assert.ok(rules.move(board));
    }
    for (let i=0; i<100; i++) {
      const board = rules.fresh();
      assert.equal(board.length,rows*cols);
      assert.ok(rules.move(board));
      const counts = Array(10).fill(0);
      for (const id of board) counts[id]++;
      assert.ok(counts.every(n=>n>0 && n%2===0));
      for (let n=0; n<board.length/2; n++) {
        if (n===8 || !rules.move(board)) shuffle(board);
        const [a,b] = rules.move(board);
        assert.equal(board[a],board[b]);
        const route = rules.route(board,a,b);
        assert.ok(route.length>=2 && route.length<=4);
        board[a]=board[b]=null;
      }
      assert.ok(board.every(x=>x===null));
    }
    // No equal breed can escape through a shared outer edge.
    const locked = Array(rows*cols).fill(null);
    locked[0]=locked[cols+1]=0;
    locked[1]=locked[cols]=1;
    assert.equal(rules.move(locked),null);
    shuffle(locked);
  });
}
