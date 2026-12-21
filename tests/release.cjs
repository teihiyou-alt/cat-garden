'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {spawnSync} = require('node:child_process');

test('release checks reject missing, stale and untracked resources in an isolated copy', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'garden-check-'));
  t.after(() => fs.rmSync(root, {recursive:true,force:true}));
  fs.cpSync(path.join(__dirname,'../dist'),path.join(root,'dist'),{
    recursive:true, filter:file=>path.basename(file)!=='.DS_Store'
  });
  fs.mkdirSync(path.join(root,'scripts'));
  fs.copyFileSync(path.join(__dirname,'../scripts/release.cjs'),path.join(root,'scripts/release.cjs'));
  const env = Object.fromEntries(Object.entries(process.env).filter(([key])=>!key.startsWith('GIT_')));
  function run(cmd,args,error) {
    const r = spawnSync(cmd,args,{cwd:root,encoding:'utf8',env});
    if (error) {
      assert.notEqual(r.status,0);
      assert.match(r.stderr,error);
    } else assert.equal(r.status,0,r.stderr);
  }
  const check = (args=[],error) => run(process.execPath,['scripts/release.cjs',...args],error);
  check();
  const file = path.join(root,'dist/assets/garden-tall.webp');
  const data = fs.readFileSync(file);
  fs.unlinkSync(file);
  check([],/ENOENT.*garden-tall/);
  // The Git index here belongs only to the disposable fixture.
  run('git',['init','-q']);
  run('git',['add','-f','dist']);
  fs.writeFileSync(file,data);
  check(['--tracked'],/Not in Git index: assets\/garden-tall/);
  run('git',['add','-f','dist']);
  check(['--tracked']);
  fs.appendFileSync(path.join(root,'dist/board.js'),'\n');
  check([],/index.html is stale/);
  check(['--write']);
  check();
});
