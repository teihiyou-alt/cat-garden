'use strict';
(async function regression() {
  const report = parent.document.getElementById('status');
  const check = (value, why) => { if (!value) throw Error(why); };
  const wait = ms => new Promise(resolve => setTimeout(resolve,ms));
  const sizes = [[390,844],[844,390],[639,686],[668,686],[960,700],[1024,768],
    [1180,700],[1408,881],[1440,900],[1920,1080],[768,1024],[320,568]];
  async function resize(w,h) {
    frameElement.width = w;
    frameElement.height = h;
    frameElement.getBoundingClientRect();
    // Allow the resize handler and its scheduled Canvas layout to run.
    if (document.hidden) await wait(50); // Offscreen WebKit suspends animation frames.
    else await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    check(innerWidth===w && innerHeight===h, 'frame size');
  }
  function checkHit(el) {
    const r = el.getBoundingClientRect();
    const hit = document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
    check(r.width>0 && r.height>0 && el.contains(hit), 'blocked: '+(el.id||el.ariaLabel));
  }
  async function checkTitleRotation() {
    // Include short landscape viewports with the browser toolbars expanded.
    for (const [w,h] of [[390,844],[844,390],[844,296],[667,276],[568,260],[390,844]]) {
      await resize(w,h);
      const start=$('start'), music=$('introMusic');
      const button=start.getBoundingClientRect(), audio=music.getBoundingClientRect();
      const text=document.createRange();
      text.selectNodeContents(start);
      const label=text.getBoundingClientRect();
      check(label.width>0 && label.left>=button.left && label.right<=button.right &&
        label.top>=button.top && label.bottom<=button.bottom,'start label overflow '+w+'x'+h);
      check(button.bottom<audio.top && audio.bottom<=h,'title controls overlap '+w+'x'+h);
      checkHit(start);
      checkHit(music);
    }
  }
  function checkBoard(w,h) {
    const tall = h>=w;
    const skin = getComputedStyle($('play')).backgroundImage;
    check(skin.includes(tall?'garden-tall.webp':'garden-wide.webp'),'board '+w+'x'+h);
    const {cols,rows} = levels[difficulty];
    check(nodes.length===cols*rows,'tile count');
    check((nodes[0].offsetLeft===nodes[1].offsetLeft)===tall,'grid rotation');
    nodes.forEach((node,i) => {
      check(node.disabled===(board[i]==null),'empty slot '+i);
      if (board[i]!=null) checkHit(node);
    });
    for (const id of ['hint','shuffle','music','sound','fullscreen']) checkHit($(id));
  }

  // Simulate browser notifications in the iframe. The host controls the real
  // viewport independently, including a resize before WebKit reports entry.
  async function checkFullscreen(prefixed) {
    const root = document.documentElement, button = $('fullscreen');
    const key = prefixed ? 'webkitFullscreenElement' : 'fullscreenElement';
    const event = prefixed ? 'webkitfullscreenchange' : 'fullscreenchange';
    function change(value) {
      Object.defineProperty(document,key,{configurable:true,value});
      document.dispatchEvent(new Event(event));
    }
    try {
      root.requestFullscreen = prefixed ? undefined : async () => change(root);
      root.webkitRequestFullscreen = () => {};
      document.exitFullscreen = async () => change(null);
      button.click();
      await resize(668,686);
      if (prefixed) change(root);
      check(button.getAttribute('aria-pressed')==='true','fullscreen entry');
      checkBoard(668,686);
      await resize(1408,881);
      checkBoard(1408,881);
      button.click();
      await resize(390,844);
      check(button.getAttribute('aria-pressed')==='false','fullscreen exit');
      checkBoard(390,844);
      root.requestFullscreen = async () => { throw Error('denied'); };
      button.click();
      await wait(50);
      check($('message').textContent.includes('无法全屏'),'fullscreen denial');
      checkBoard(390,844);
    } finally {
      delete document[key];
      delete document.exitFullscreen;
      delete root.requestFullscreen;
      delete root.webkitRequestFullscreen;
    }
  }

  // Deterministic animation times and a fixed board isolate paint differences
  // from random deals and wall-clock speed.
  function checkPaint() {
    const surface = $('surface'), ctx = surface.getContext('2d');
    const nativeDraw = ctx.drawImage, nativeNow = performance.now;
    let time = nativeNow.call(performance), count = 0;
    const pixels = () => new Uint32Array(ctx.getImageData(0,0,surface.width,surface.height).data.buffer);
    function compare(label, exact=false) {
      const local = pixels();
      view.sync();
      const full = pixels();
      // Chrome can antialias a stroke differently under a multi-rect clip.
      // Bound both the worst pixel and the total error, including alpha.
      // Once the strokes disappear the entire board must match bit for bit.
      let peak=0, total=0, changed=0;
      for (let i=0; i<local.length; i++) {
        if (local[i]===full[i]) continue;
        changed++;
        const a=local[i]>>>24, b=full[i]>>>24;
        let delta=Math.abs(a-b);
        for (let shift=0; shift<24; shift+=8) {
          const x=((local[i]>>>shift)&255)*a;
          const y=((full[i]>>>shift)&255)*b;
          delta=Math.max(delta,Math.abs(x-y)/255);
        }
        total+=delta;
        peak=Math.max(peak,delta);
      }
      const stats=JSON.stringify({difficulty,label,changed,peak,total});
      check(exact ? changed===0 : peak<=32 && total<=local.length*.025,
        'partial repaint: '+stats);
    }
    try {
      performance.now = () => time;
      ctx.drawImage = function(...args) { count++; return nativeDraw.apply(this,args); };
      for (let i=0; i<board.length; i++) board[i]=Math.floor(i/2)%10;
      // Get past Chrome's first readback before recording the baseline.
      pixels();
      pixels();
      view.sync();
      const last = board.length-1;
      nodes[0].click();
      nodes[last].click();
      compare('viewport corners');
      nodes[last].click();

      // Also exercise a fixed layout with 32px tiles with a 7px routing lane.
      // The test frame is portrait, so logical rows run across.
      const {rows,cols}=levels[difficulty];
      surface.style.width=(rows*32+14)+'px';
      surface.style.height=(cols*32+14)+'px';
      view.resize();
      nodes[0].click();
      count=0;
      nodes[last].click();
      check(count<board.length/2,'distant selection repainted the board');
      compare('opposite corners');
      nodes[last-1].click();
      time+=75;
      nodes[0].click();
      count=0;
      nodes[1].click();
      check(count<board.length/2,'two overlapping matches repainted the board');
      check(pairs===2 && $('score').textContent==='20','score');
      compare('overlapping effects');
      time+=600;
      nodes[3].click();
      compare('effect cleanup');
      nodes[3].click();
      compare('no residual effects', true);
      nodes[3].click();
    } finally {
      performance.now = nativeNow;
      ctx.drawImage = nativeDraw;
      surface.style.removeProperty('width');
      surface.style.removeProperty('height');
      view.resize();
    }
  }

  try {
    let seed=187;
    Math.random = () => ((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/2**32);
    soundOn=false;
    requestMusic(false);
    await checkTitleRotation();
    for (const level of ['advanced','casual']) {
      check(phase==='intro' && !$('start').disabled,'start');
      $('start').click();
      $(level).click();
      for (const [w,h] of sizes) {
        await resize(w,h);
        const art = getComputedStyle(document.querySelector('.menuArt')).backgroundImage;
        check(art.includes(h>=w?'menu-tall.webp':'menu-wide.webp'),'menu '+w+'x'+h);
        for (const id of ['advanced','casual','enter','backTitle']) checkHit($(id));
        check(difficulty===level,'lost difficulty');
      }
      $('enter').click();
      check(phase==='dealing' && !endAt,'opening tip');
      await wait(3500);
      check(phase==='play' && !endAt,'start clock only on first pick');
      const saved = board.slice();
      for (const [w,h] of sizes) {
        await resize(w,h);
        checkBoard(w,h);
        check(board.every((id,i)=>id===saved[i]),'changed deal');
      }
      $('hint').click();
      $('shuffle').click();
      check(!endAt && (level==='advanced' ? hints===1 && shuffles===0 : hints===Infinity && shuffles===Infinity),'tools');
      checkPaint();
      const deadline = endAt;
      await checkFullscreen(level==='advanced');
      await resize(1408,881);
      check(endAt===deadline && deadline>0 && selected===3 && pairs===2,'resize lost state');
      for (let i=2; i<board.length-2; i+=2) {
        if (board[i]!=null) { nodes[i].click(); nodes[i+1].click(); }
      }
      check(phase==='won','last pair');
      await wait(400);
      const total = board.length*5;
      check(phase==='success' && $('totalScore').textContent===String(total),'win');
      $('again').click();
      check(bank===total && !endAt,'score carry');
      nodes[0].click();
      endAt=1;
      ready();
      check(phase==='failure','timeout');
      $('again').click();
      check(bank===0 && !endAt,'score reset');
      nodes[0].click();
      endAt=1;
      ready();
      $('home').click();
      check(phase==='intro','return home');
    }
    report.textContent='PASS';
  } catch (err) {
    report.textContent='FAIL '+err.message+' '+err.stack;
  }
})();
