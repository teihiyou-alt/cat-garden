"use strict";
const $=id=>document.getElementById(id);
const breeds=["british","american","siamese","ragdoll","maine","persian","fold","bengal","sphynx","bobtail"];
const names=["英国短毛猫","美国短毛猫","暹罗猫","布偶猫","缅因猫","波斯猫","苏格兰折耳猫","孟加拉猫","斯芬克斯猫","日本短尾猫"];
const bgm=new Audio();bgm.volume=.36;bgm.loop=true;
const catSounds=["cat0","cat1","cat2","cat3","cat5"];
const sounds=Object.fromEntries(["bubble","win","lose",...catSounds].map(k=>[k,new Audio("assets/"+k+".wav")]));
let musicOn=false,soundOn=true,lastCat=-1,board=[],selected=null,pairs=0,bank=0,endAt=0,tick,phase="intro",busy=false,version=0;
const levels = {
  casual: {rows:6, cols:8, hints:Infinity, shuffles:Infinity},
  advanced: {rows:8, cols:10, hints:2, shuffles:1}
};
let difficulty = "casual", hints, shuffles, rules;
const roundSeconds = 120;
const nodes=[];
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
  tiles.style.gridTemplateColumns = "repeat("+level.cols+",minmax(0,1fr))";
  tiles.style.gridTemplateRows = "repeat("+level.rows+",minmax(0,1fr))";
  tiles.style.inset = (100/(level.rows+2))+"% "+(100/(level.cols+2))+"%";
  $("lines").setAttribute("viewBox", "0 0 "+(level.cols+2)+" "+(level.rows+2));
  board.forEach((_, i) => {
    const btn = document.createElement("button");
    const img = new Image();
    img.alt = "";
    img.draggable = false;
    btn.append(img);
    btn.onclick = () => select(i);
    tiles.append(btn);
    nodes.push(btn);
  });
}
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
function paint(){
  board.forEach((id,i)=>{
    const btn=nodes[i];btn.className=id==null?"tile gone":"tile";btn.disabled=id==null;btn.setAttribute("aria-pressed","false");
    if(id!=null){btn.firstChild.src="assets/"+breeds[id]+".png";btn.setAttribute("aria-label",names[id]+"，第"+(Math.floor(i/levels[difficulty].cols)+1)+"行第"+(i%levels[difficulty].cols+1)+"列");}
  });
}
function mark(i){if(selected!==null){nodes[selected].classList.remove("chosen");nodes[selected].setAttribute("aria-pressed","false");}
 selected=i;if(i!==null){nodes[i].classList.add("chosen");nodes[i].setAttribute("aria-pressed","true");}}
function resetHints(){nodes.forEach(n=>n.classList.remove("hinted","blocked"));}
function select(i){
  if(!ready() || board[i]==null)return;
  if (!endAt) {
    endAt = performance.now() + roundSeconds * 1000;
    tick = setInterval(() => { if (phase === "play" && !timeLeft()) finish(false); }, 100);
  }
  resetHints();fx("bubble");
  if(i===selected){mark(null);$("message").textContent="点选两只同品种的猫";return;}
  if(selected===null || board[selected]!==board[i]){mark(i);$("message").textContent=names[board[i]];return;}
  const a=selected, path=rules.route(board,a,i);
  if(!path){[a,i].forEach(k=>{void nodes[k].offsetWidth;nodes[k].classList.add("blocked");});$("message").textContent="路线被挡住了，试试另一只";return;}
  mark(null);busy=true;const token=version;
  const line=document.createElementNS("http://www.w3.org/2000/svg","polyline");
  line.setAttribute("points",path.map(([x,y])=>(x+.5)+","+(y+.5)).join(" "));$("lines").replaceChildren(line);
  nodes[a].classList.add("match");nodes[i].classList.add("match");
  const [x,y]=path[path.length-1];$("points").style.left=((x+.5)*100/(levels[difficulty].cols+2))+"%";$("points").style.top=((y+.5)*100/(levels[difficulty].rows+2))+"%";$("points").hidden=false;
  board[a]=board[i]=null;pairs++;score();$("message").textContent="配对成功";
  lastCat=chooseCat();
  fx(catSounds[lastCat]);
  if(pairs===board.length/2){clearInterval(tick);phase="won";}
  setTimeout(()=>{if(token!==version)return;busy=false;paint();$("lines").replaceChildren();$("points").hidden=true;
    if(phase==="won"){finish(true);return;}
    if(!rules.move(board)){rules.redeal(board);paint();$("message").textContent="棋盘已自动洗牌";}else $("message").textContent="点选两只同品种的猫";
  },350);
}
function ready(){if(phase!=="play")return false;if(endAt && timeLeft()===0){finish(false);return false;}return !busy;}
function finish(win){
  phase=win?"success":"failure";clearInterval(tick);version++;const token=version;busy=false;
  $("lines").replaceChildren();$("points").hidden=true;paint();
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
  version++;phase="dealing";clearInterval(tick);stopFX();deal();endAt=0;pairs=0;selected=null;busy=false;score();paint();
  $("difficulty").hidden=true;$("intro").hidden=true;$("result").hidden=true;$("play").hidden=false;$("play").inert=false;
  $("message").textContent="点选两只同品种的猫";displayTime(roundSeconds);
  startRoundMusic();
  if(fromHome){
    const tip=$("rulesTip");
    $("tiles").inert=true;$("tools").inert=true;
    tip.hidden=false;tip.focus();
    await new Promise(resolve=>setTimeout(resolve,3000));
    if(typeof tip.animate==="function")await tip.animate([{opacity:1},{opacity:0}],{
      duration:matchMedia("(prefers-reduced-motion: reduce)").matches?0:320,
      easing:"ease-out"
    }).finished;
    tip.hidden=true;
    $("tiles").inert=false;$("tools").inert=false;
  }
  requestAnimationFrame(()=>requestAnimationFrame(()=>{phase="play";nodes[0].focus({preventScroll:true});}));
}
$("hint").onclick=()=>{
  if (!ready() || hints === 0) return;
  const pair = rules.move(board);
  if (!pair) return;
  mark(null); resetHints(); hints--; updateTools();
  void nodes[pair[0]].offsetWidth;
  pair.forEach(i=>nodes[i].classList.add("hinted"));
  $("message").textContent="试试这两只"+names[board[pair[0]]];
};
$("shuffle").onclick=()=>{
  if (!ready() || shuffles === 0) return;
  mark(null); rules.redeal(board); paint(); shuffles--; updateTools();
  $("message").textContent="已重新排列猫牌";
};
$("introMusic").onclick=$("music").onclick=()=>requestMusic(!musicOn);
$("sound").onclick=()=>{soundOn=!soundOn;$("sound").setAttribute("aria-pressed",String(soundOn));if(!soundOn)stopFX();else fx("bubble");};
function returnHome(){
  if(phase!=="success" && phase!=="failure")return;
  version++;phase="intro";clearInterval(tick);
  stopFX();bgm.pause();
  $("result").hidden=true;$("play").hidden=true;$("intro").hidden=false;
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
Promise.all(breeds.map(id=>new Promise(resolve=>{const img=new Image();img.onload=resolve;img.onerror=resolve;img.src="assets/"+id+".png";}))).then(()=>{$("start").disabled=false;$("start").firstChild.textContent="开始游戏";});

enterTitleMusic(true);
