"use strict";
const $=id=>document.getElementById(id);
const breeds=["british","american","siamese","ragdoll","maine","persian","fold","bengal","sphynx","bobtail"];
const names=["英国短毛猫","美国短毛猫","暹罗猫","布偶猫","缅因猫","波斯猫","苏格兰折耳猫","孟加拉猫","斯芬克斯猫","日本短尾猫"];
const bgm=new Audio();bgm.volume=.36;bgm.loop=true;
const catSounds=["cat0","cat1","cat2","cat3","cat5"];
const sounds=Object.fromEntries(["bubble","win","lose",...catSounds].map(k=>[k,new Audio("assets/"+k+".wav")]));
let musicOn=false,soundOn=true,lastCat=-1,board=[],selected=null,pairs=0,bank=0,endAt=0,tick,phase="intro",version=0;
const levels = {
  casual: {rows:6, cols:8, hints:Infinity, shuffles:Infinity},
  advanced: {rows:8, cols:10, hints:2, shuffles:1}
};
let difficulty = "casual", hints, shuffles, rules;
const roundSeconds = 120;
const nodes=[];
const portraits = breeds.map(() => new Image());
const view = createBoardView($("surface"), $("tiles"), portraits, names);

function layoutGame(mount=false) {
  if ($("play").hidden) return;
  const main = $("stage");
  const style = getComputedStyle(main);
  const width = main.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
  const height = main.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
  const portrait = height >= width;
  const compact = !portrait && width < 1.42 * height && height < 590;
  const side = !portrait && !compact && (height < 590 || (height < 780 && width > height * 1.72));
  $("play").classList.toggle("compact", compact);
  $("play").classList.toggle("portrait", portrait);
  $("play").classList.toggle("side", side);
  if (mount) view.mount(board,levels[difficulty],nodes);
  else view.resize();
}
let layoutFrame;
function scheduleLayout() {
  if ($("play").hidden || layoutFrame) return;
  layoutFrame = requestAnimationFrame(() => { layoutFrame=0; layoutGame(); });
}
window.addEventListener("resize",scheduleLayout);
window.visualViewport?.addEventListener("resize",scheduleLayout);
if (typeof ResizeObserver !== "undefined") {
  const observer = new ResizeObserver(scheduleLayout);
  observer.observe($("board"));
  observer.observe(document.querySelector("main"));
}
function chooseDifficulty(key) {
  difficulty = key;
  for (const id of Object.keys(levels)) $(id).setAttribute("aria-pressed", String(key === id));
}
function openMenu() {
  phase = "menu";
  $("intro").hidden = true;
  $("difficulty").hidden = false;
  $(difficulty).focus();
}
function updateTools() {
  for (const [id, label, count] of [["hint","提示",hints],["shuffle","洗牌",shuffles]]) {
    $(id).disabled = count === 0;
    $(id).textContent = Number.isFinite(count) ? label + " · " + count : label;
  }
}
function deal() {
  const level = levels[difficulty];
  rules = createRules(level.rows, level.cols);
  board = rules.fresh();
  hints = level.hints;
  shuffles = level.shuffles;
  updateTools();
  const tiles = $("tiles");
  tiles.replaceChildren();
  nodes.length = 0;
  board.forEach((_, i) => {
    const btn = document.createElement("button");
    btn.className = "tile";
    btn.onclick = () => select(i);
    tiles.append(btn);
    nodes.push(btn);
  });
}
// Keep a single native click path for mouse, touch, keyboard and screen readers.
// A finger that started on one tile must not activate another after a drag.
let touch = null;
$("tiles").addEventListener("pointerdown", event => {
  if (event.pointerType === "mouse") { touch=null; return; }
  if (!event.isPrimary) {
    if (touch) touch.cancelled=true;
    return;
  }
  touch = {id:event.pointerId, tile:event.target, cancelled:false};
});
$("tiles").addEventListener("pointerup", event => {
  if (!touch || touch.id !== event.pointerId) return;
  const target = document.elementFromPoint(event.clientX,event.clientY);
  if (target !== touch.tile) touch.cancelled=true;
});
$("tiles").addEventListener("pointercancel", () => { touch=null; });
$("tiles").addEventListener("click", event => {
  if (event.detail && touch && (touch.cancelled || touch.tile !== event.target)) {
    event.stopPropagation();
  }
  touch=null;
},true);

function play(audio){const p=audio.play();if(p)p.catch(()=>{});}
function fx(key){if(!soundOn)return;const a=sounds[key];a.currentTime=0;play(a);}
function stopFX(){Object.values(sounds).forEach(a=>{a.pause();a.currentTime=0;});}
let musicRequest=0;
function displayMusic(on){
  musicOn=on;
  for(const id of ["introMusic","music"]){
    $(id).textContent=on?"♫ ON":"♫ OFF";
    $(id).setAttribute("aria-pressed",String(on));
  }
}
async function requestMusic(on){
  const request=++musicRequest;
  if(!on){bgm.pause();displayMusic(false);return;}
  try{
    await bgm.play();
    if(request===musicRequest)displayMusic(!bgm.paused);
  }catch{
    if(request===musicRequest)displayMusic(false);
  }
}
function changeTrack(src,on){
  bgm.src=src;
  bgm.volume=.36;
  displayMusic(false);
  requestMusic(on);
}
function enterTitleMusic(on){
  changeTrack("assets/title-music.mp3",on);
}
bgm.onpause=()=>{
  if(bgm.paused && ["intro","menu","dealing","play"].includes(phase))displayMusic(false);
};
bgm.onerror=()=>displayMusic(false);
const remainingCats=[];
function chooseCat(){
  if(!remainingCats.length)remainingCats.push(...catSounds.keys());
  const choices=remainingCats.filter(cat=>cat!==lastCat);
  const chosen=choices[Math.floor(Math.random()*choices.length)];
  remainingCats.splice(remainingCats.indexOf(chosen),1);
  return chosen;
}
function startRoundMusic(){
  const track=Math.floor(Math.random()*3);
  changeTrack("assets/music"+track+".mp3",musicOn);
}
function displayTime(s){
  $("time").textContent=String(Math.floor(s/60)).padStart(2,"0")+":"+String(s%60).padStart(2,"0");
  $("time").classList.toggle("low",s<=30);
}
function timeLeft(){
  const seconds = Math.max(0, Math.ceil((endAt-performance.now())/1000));
  displayTime(seconds);
  return seconds;
}
function score(){ $("score").textContent=bank+pairs*10;$("pairs").textContent=pairs+" / "+board.length/2; }
// Only an actual deadlock needs to wait for the disappearing pair.
let awaitingShuffle = false;
let feedbackTimer;
function mark(i, suggested=[], blocked=[]) {
  clearTimeout(feedbackTimer);
  selected=i;
  view.highlight(i, suggested, blocked);
}

function beginClock(ms) {
  endAt = performance.now() + ms;
  tick = setInterval(() => {
    if (phase === "play" && !timeLeft()) finish(false);
  }, 100);
}
function ready() {
  if (phase !== "play") return false;
  if (endAt && timeLeft() === 0) {
    finish(false);
    return false;
  }
  return !awaitingShuffle;
}
function select(i) {
  if (!ready() || board[i] == null) return;
  if (!endAt) beginClock(roundSeconds * 1000);
  fx("bubble");
  if (i === selected) {
    mark(null);
    $("message").textContent="点选两只同品种的猫";
    return;
  }
  if (selected === null || board[selected] !== board[i]) {
    mark(i);
    $("message").textContent=names[board[i]];
    return;
  }
  const a=selected, path=rules.route(board,a,i);
  if (!path) {
    mark(a, [], [a,i]);
    $("message").textContent="路线被挡住了，试试另一只";
    return;
  }

  // Commit the match before drawing. Fading tiles cannot intercept the next tap.
  const id=board[i];
  board[a]=board[i]=null;
  selected=null;
  pairs++;
  score();
  lastCat=chooseCat();
  fx(catSounds[lastCat]);
  const won = pairs === board.length/2;
  if (won) {
    clearInterval(tick);
    phase="won";
  }
  awaitingShuffle = !won && !rules.move(board);
  $("message").textContent="配对成功";
  clearTimeout(feedbackTimer);
  const token=version;
  feedbackTimer=setTimeout(() => {
    if (token!==version) return;
    if (won) {
      finish(true);
    } else if (awaitingShuffle) {
      rules.redeal(board);
      awaitingShuffle=false;
      view.sync();
      $("message").textContent="棋盘已自动洗牌";
    } else {
      $("message").textContent="点选两只同品种的猫";
    }
  },350);
  view.match(a,i,id,path);
}

function isFullscreen(){
  return !!(document.fullscreenElement || document.webkitFullscreenElement);
}
function screenChanged() {
  const active = isFullscreen(), btn=$("fullscreen");
  btn.setAttribute("aria-pressed",String(active));
  btn.title = active ? "退出全屏" : "全屏";
  btn.setAttribute("aria-label",btn.title);
  btn.querySelector("path").setAttribute("d",active ?
    "M9 3v6H3m12-6v6h6M3 15h6v6m6 0v-6h6" :
    "M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6");
  scheduleLayout();
}
function screenUnavailable() {
  $("message").textContent="无法全屏，可转动手机横屏玩";
}
$("fullscreen").onclick=async () => {
  const root = document.documentElement;
  try {
    if (isFullscreen()) {
      await (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    } else {
      const request = root.requestFullscreen || root.webkitRequestFullscreen;
      if (!request) return screenUnavailable();
      await request.call(root);
    }
    screenChanged();
  } catch { screenUnavailable(); }
};
for (const name of ["fullscreenchange","webkitfullscreenchange"]) document.addEventListener(name,screenChanged);
for (const name of ["fullscreenerror","webkitfullscreenerror"]) document.addEventListener(name,screenUnavailable);

function finish(win){
  clearTimeout(feedbackTimer);
  awaitingShuffle=false;
  phase=win?"success":"failure";clearInterval(tick);version++;const token=version;
  view.reset();
  view.sync();
  const total=bank+pairs*10;
  $("resultTitle").textContent=win?"猫咪到齐啦！":"时间到啦，本局未通关";
  $("resultArt").src="assets/"+(win?"postcard":"sleepy")+".jpg";$("resultArt").alt=win?"十只猫的庭院合照":"布偶猫趴在窗台上";
  $("resultDetail").textContent="已配对 "+pairs+" / "+board.length/2+(win?"":"，还差 "+(board.length/2-pairs)+" 对");
  $("roundScore").textContent=pairs*10;$("totalScore").textContent=total;$("save").hidden=!win;
  $("play").inert=true;$("result").hidden=false;$("again").focus();
  const initialVolume=bgm.volume;let step=0;
  const fade=setInterval(()=>{if(version!==token){clearInterval(fade);return;}bgm.volume=initialVolume*Math.max(0,1-(++step)/8);if(step===8){clearInterval(fade);bgm.pause();}},35);
  const remaining=win&&soundOn?Math.max(0,(sounds[catSounds[lastCat]].duration||.85)-sounds[catSounds[lastCat]].currentTime):0;
  setTimeout(()=>{if(version===token)fx(win?"win":"lose");},remaining*1000);
}
async function start(){
  if(!["menu","success","failure"].includes(phase))return;
  const fromHome=phase==="menu";
  remainingCats.length=0;
  if(phase==="success")bank+=pairs*10;else bank=0;
  version++;phase="dealing";clearInterval(tick);stopFX();deal();endAt=0;pairs=0;selected=null;score();
  $("difficulty").hidden=true;$("intro").hidden=true;$("result").hidden=true;$("play").hidden=false;$("play").inert=false;
  $("message").textContent="点选两只同品种的猫";displayTime(roundSeconds);
  document.body.classList.add("playing");
  layoutGame(true);
  startRoundMusic();
  if(fromHome){
    const tip=$("rulesTip");
    $("tiles").inert=true;$("tools").inert=true;
    tip.hidden=false;tip.focus();
    await new Promise(resolve=>setTimeout(resolve,3000));
    // Background tabs can suspend the animation timeline indefinitely.
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
      tip.classList.add("closing");
      await new Promise(resolve=>setTimeout(resolve,320));
    }
    tip.hidden=true;
    tip.classList.remove("closing");
    $("tiles").inert=false;$("tools").inert=false;
  }
  phase="play";
  nodes[0].focus({preventScroll:true});
}
$("hint").onclick=()=>{
  if (!ready() || hints === 0) return;
  const pair = rules.move(board);
  if (!pair) return;
  mark(null,pair);
  hints--;
  updateTools();
  $("message").textContent="试试这两只"+names[board[pair[0]]];
};
$("shuffle").onclick=()=>{
  if (!ready() || shuffles === 0) return;
  rules.redeal(board);
  view.reset();
  mark(null);
  shuffles--;
  updateTools();
  $("message").textContent="已重新排列猫牌";
};
$("introMusic").onclick=$("music").onclick=()=>requestMusic(!musicOn);
$("sound").onclick=()=>{soundOn=!soundOn;$("sound").setAttribute("aria-pressed",String(soundOn));if(!soundOn)stopFX();else fx("bubble");};
function returnHome(){
  if(phase!=="success" && phase!=="failure")return;
  version++;phase="intro";clearInterval(tick);
  stopFX();bgm.pause();
  $("result").hidden=true;$("play").hidden=true;$("intro").hidden=false;
  document.body.classList.remove("playing");
  enterTitleMusic(musicOn);$("start").focus();
}
$("home").onclick=returnHome;
$("again").onclick=start;
$("start").onclick=openMenu;
$("enter").onclick=start;
for (const id of Object.keys(levels)) $(id).onclick=()=>chooseDifficulty(id);
$("backTitle").onclick=()=>{
  phase="intro";
  $("difficulty").hidden=true;
  $("intro").hidden=false;
  $("start").focus();
};
Promise.all(portraits.map((img,i) => new Promise(resolve => {
  img.onload=resolve;
  img.onerror=resolve;
  img.src="assets/"+breeds[i]+".png";
}))).then(()=>{
  $("start").disabled=false;
  $("start").firstChild.textContent="开始游戏";
});

enterTitleMusic(true);
