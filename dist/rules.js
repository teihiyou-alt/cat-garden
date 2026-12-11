"use strict";
function createRules(rows=6, cols=8) {
  const position=i=>[i%cols+1, Math.floor(i/cols)+1];
  function route(board, a, b, ignoreBreed=false) {
    if(a===b || board[a]==null || board[b]==null || (!ignoreBreed && board[a]!==board[b])) return null;
    const p=position(a), q=position(b);
    function clear(u,v) {
      const dx=Math.sign(v[0]-u[0]),dy=Math.sign(v[1]-u[1]);
      for(let x=u[0],y=u[1];;x+=dx,y+=dy){
        if(x>=1 && x<=cols && y>=1 && y<=rows){
          const i=(y-1)*cols+x-1;
          if(i!==a && i!==b && board[i]!=null) return false;
        }
        if(x===v[0] && y===v[1]) return true;
      }
    }
    let best=null, cost=Infinity;
    function check(points){
      const clean=points.filter((v,i)=>!i || v[0]!==points[i-1][0] || v[1]!==points[i-1][1]);
      let length=0;
      for(let i=1;i<clean.length;i++){
        const u=clean[i-1],v=clean[i];
        if(i>1 && (clean[i-2][0]===u[0] && u[0]===v[0] || clean[i-2][1]===u[1] && u[1]===v[1]))return;
        if(!clear(u,v)) return;
        length+=Math.abs(u[0]-v[0])+Math.abs(u[1]-v[1]);
      }
      const score=clean.length*100+length;
      if(score<cost){cost=score;best=clean;}
    }
    for(let x=0;x<=cols+1;x++)check([p,[x,p[1]],[x,q[1]],q]);
    for(let y=0;y<=rows+1;y++)check([p,[p[0],y],[q[0],y],q]);
    return best;
  }
  function move(board,any=false){
    for(let a=0;a<board.length;a++)for(let b=a+1;b<board.length;b++)if(route(board,a,b,any))return [a,b];
    return null;
  }
  function shuffle(list){for(let i=list.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[list[i],list[j]]=[list[j],list[i]];}return list;}
  function redeal(board){
    const spots=board.map((v,i)=>v==null?-1:i).filter(i=>i>=0);
    if(!spots.length)return;
    const vals=shuffle(spots.map(i=>board[i]));
    spots.forEach((i,k)=>board[i]=vals[k]);
    if(move(board))return;
    const [a,b]=move(board,true),c=spots.find(i=>i!==a && board[i]===board[a]);
    [board[b],board[c]]=[board[c],board[b]];
  }
  function fresh(){
    const ids=shuffle(Array.from({length:10},(_,i)=>i));
    const pairs = rows * cols / 2;
    const board = ids.flatMap((id, i) =>
      Array(2 * (Math.floor(pairs / ids.length) + Number(i < pairs % ids.length))).fill(id)
    );
    redeal(board);
    return board;
  }
  return {fresh,route,move,redeal};
}
if(typeof module!=="undefined")module.exports=createRules;
