'use strict';

function runnerPlayer(start) {
  return {progress:0,lane:1,action:'run',actionAt:start,actionUntil:start,blockedUntil:start,last:start,start,eliminatedAt:null,hits:0,seen:{},pending:[],history:[{at:start,lane:1,action:'run',until:start}],ack:0,finishAt:null};
}
function runnerGap(player,track,now) {
  const camera=runnerCameraDistance(player,track,now);
  return Math.max(0,(track.lead ?? 54)+player.progress-camera);
}
function runnerCameraDistance(player,track,now) {
  const elapsed=Math.max(0,now-(player.start ?? player.last))/1000,speed=track.cameraSpeed ?? 23;
  return elapsed*speed+Math.max(0,elapsed-8)*(track.speed-speed);
}
function runnerChaseGround(distance) {
  return 430-distance*1.45-Math.max(0,distance-12)*1.8;
}
function runnerCommand(player,button,at,now) {
  at=Math.max(now-240,Math.min(now,at));at=Math.max(player.history.at(-1).at,at);
  if(at<player.blockedUntil || player.eliminatedAt!=null)return;
  if(button==='left')player.lane=Math.min(2,player.lane+1);
  else if(button==='right')player.lane=Math.max(0,player.lane-1);
  else if(at>=player.actionUntil){player.action=button==='up'?'duck':'jump';player.actionAt=at;player.actionUntil=at+900;}
  player.history.push({at,lane:player.lane,action:player.action,until:player.actionUntil});
}
function runnerAdvance(player,track,now) {
  while(player.last<now && player.finishAt===null && player.eliminatedAt==null) {
    const at=Math.min(now,player.last+20),previous=player.progress;
    const elapsed=Math.max(0,at-Math.max(player.last,player.blockedUntil));
    player.progress=Math.min(track.finish,previous+elapsed*track.speed/1000);
    track.rows.forEach((row,index)=>{
      if(player.seen[index] || player.progress<row.at)return;
      const cross=at-(player.progress-row.at)/track.speed*1000;
      player.seen[index]=true;player.pending.push({index,at:cross});
    });
    player.pending=player.pending.filter(pending=>{
      if(at<pending.at+240)return true;
      let state=player.history[0];
      for(const entry of player.history){if(entry.at>pending.at)break;state=entry;}
      const action=state.until>=pending.at?state.action:'run';
      for(const obstacle of track.rows[pending.index].obstacles)if(obstacle.lane===state.lane && (obstacle.type==='block'||action!==obstacle.type)){
        player.hits++;player.blockedUntil=at+900;player.action='run';player.actionUntil=at;
      }
      return false;
    });
    player.last=at;if(track.mode==='rift'){if(runnerGap(player,track,at)<=0)player.eliminatedAt=at;}else if(player.progress>=track.finish)player.finishAt=at;
  }
}

const runnerSkins={nova:['#ffad78','✷',6],volt:['#e3ff71','ϟ',8],luna:['#d2a6ff','☾',0],pixel:['#7ee6ff','▦',4],cometa:['#ff92bb','↟',5],prisma:['#8fffd5','◇',4],orbit:['#ffd773','⊚',0],glitch:['#b9adff','≋',4]};

function drawRunnerCharacter(ctx,skin,x,ground,state,now,reduced=false) {
  const [color,glyph,sides]=runnerSkins[skin]??runnerSkins.nova;
  const stunned=now<state.blockedUntil;
  const action=state.actionUntil>now?state.action:'run';
  const age=(now-state.actionAt)/900;
  const jump=action==='jump'?Math.sin(Math.max(0,Math.min(1,age))*Math.PI)*85:0;
  const bob=reduced||stunned?0:Math.sin(now*.02)*3;
  ctx.save();ctx.translate(x,ground-jump+bob);ctx.scale(1,action==='duck'?.57:1);
  if(stunned)ctx.translate(Math.sin(now*.05)*3,0);
  const swing=reduced||stunned?0:Math.sin(now*.018)*16;
  ctx.lineWidth=9;ctx.strokeStyle='#100d18';ctx.lineCap='round';
  for(const sign of [-1,1]){
    ctx.beginPath();ctx.moveTo(sign*12,-39);ctx.quadraticCurveTo(sign*26,-22,sign*17+swing*sign,-9);ctx.stroke();
    ctx.fillStyle='#f4edff';ctx.beginPath();ctx.ellipse(sign*17+swing*sign,-5,16,8,0,0,Math.PI*2);ctx.fill();ctx.stroke();
    ctx.beginPath();ctx.moveTo(sign*22,-77);ctx.quadraticCurveTo(sign*42,-61-swing*sign,sign*45,-46-swing*sign);ctx.stroke();
    ctx.fillStyle='#fff6e5';ctx.beginPath();ctx.arc(sign*45,-46-swing*sign,9,0,Math.PI*2);ctx.fill();ctx.lineWidth=3;ctx.stroke();ctx.lineWidth=9;
  }
  ctx.save();ctx.translate(0,-70);ctx.lineWidth=4;ctx.fillStyle=color;ctx.beginPath();
  if(sides){for(let i=0;i<sides;i++){const a=i*2*Math.PI/sides-Math.PI/2;const px=Math.cos(a)*29,py=Math.sin(a)*30;if(!i)ctx.moveTo(px,py);else ctx.lineTo(px,py);}ctx.closePath();}
  else ctx.ellipse(0,0,29,30,0,0,Math.PI*2);
  ctx.fill();ctx.strokeStyle='#181020';ctx.stroke();ctx.fillStyle='#fff5dc';
  for(const sign of [-1,1]){ctx.beginPath();ctx.ellipse(sign*9,-11,7,10,0,0,Math.PI*2);ctx.fill();ctx.fillStyle='#181020';ctx.beginPath();ctx.arc(sign*9+2,-10,3.5,0,Math.PI*2);ctx.fill();ctx.fillStyle='#fff5dc';}
  ctx.fillStyle='#251630';ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='bold 25px system-ui';ctx.fillText(glyph,0,13);ctx.restore();
  if(stunned){ctx.fillStyle='#ffd66f';ctx.font='bold 24px system-ui';ctx.fillText('✦',-12,-116);ctx.fillText('✧',12,-127);}
  ctx.restore();
}

function createRunnerBoard(track,names,skins,own,onInput) {
  const node=document.createElement('div');node.className='runner-game'+(new Date().getMonth()===11?' christmas-runner':'');node.tabIndex=0;
  const guide=document.createElement('p');guide.className='runner-guide';guide.hidden=true;guide.textContent='CONTROLES INVERTIDOS · ↑ Agacharse · ↓ Brincar · ← Ir a la derecha · → Ir a la izquierda';
  const raceClock=document.createElement('strong');raceClock.className='runner-clock';
  const maps=document.createElement('div');maps.className='runner-tracks';
  const countdown=createMazeCountdown();
  let state=null,frame,ended=false,lastPress=0,lastDrawTime=0;
  const lanes=names.map(()=>1),hitSounds=names.map(()=>0);
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const cards=(own===null?names.map((_,i)=>i):[own]).map(index=>{
    const card=document.createElement('section');card.className='runner-card';
    const label=document.createElement('strong');label.textContent=names[index];
    const canvas=document.createElement('canvas');canvas.width=420;canvas.height=540;canvas.setAttribute('aria-label','Pista de tres carriles: vallas para saltar, barras para agacharse y bloques para esquivar.');
    const progress=document.createElement('span');progress.className='runner-progress';
    const viewport=document.createElement('div');viewport.className='runner-viewport';
    const canvas3d=document.createElement('canvas');canvas3d.width=420;canvas3d.height=540;canvas3d.hidden=true;canvas3d.setAttribute('aria-label','Carrera 3D con cámara detrás de tu ficha y tres carriles');
    const hint=document.createElement('div');hint.className='runner-3d-hint';hint.hidden=true;
    const hintTitle=document.createElement('strong'),hintSub=document.createElement('span');hint.append(hintTitle,hintSub);
    viewport.append(canvas,canvas3d,hint);card.append(label,viewport,progress);maps.append(card);
    return {index,card,canvas,canvas3d,hint,hintTitle,hintSub,ctx:canvas.getContext('2d'),progress,scene3d:null,tried3d:false};
  });
  node.append(guide,raceClock,maps,countdown.node);
  const controls=document.createElement('div');controls.className='runner-controls';
  function press(button){
    if(!state?.enabled || own===null || ended)return;
    const at=Date.now()+state.offset;if(state.players[own].eliminatedAt!=null)return;if(at<state.start || at>=state.deadline || performance.now()-lastPress<115)return;
    lastPress=performance.now();
    runnerCommand(state.players[own],button,at,at);
    onInput(button,at);
    if(button==='down' && typeof playGameSound==='function')playGameSound('jump');
  }
  if(onInput){
    for(const [button,arrow,label] of [['up','↑','Agacharse'],['left','←','Ir a la derecha'],['down','↓','Brincar'],['right','→','Ir a la izquierda']]){
      const control=document.createElement('button');control.type='button';control.dataset.button=button;control.setAttribute('aria-label',arrow+' '+label);
      const icon=document.createElement('b');icon.textContent=arrow;const text=document.createElement('span');text.textContent=label;control.append(icon,text);
      control.addEventListener('pointerdown',event=>{event.preventDefault();node.focus({preventScroll:true});press(button);});
      control.addEventListener('click',event=>{if(!event.detail)press(button);});controls.append(control);
    }
    node.append(controls);
  }
  node.addEventListener('keydown',event=>{const button={ArrowUp:'up',ArrowDown:'down',ArrowLeft:'left',ArrowRight:'right'}[event.key];if(button){event.preventDefault();if(!event.repeat)press(button);}});
  function draw(){
    if(window.triviaPauseActive){frame=requestAnimationFrame(draw);return;}
    if(!state || ended)return;
    const now=Date.now()+state.offset,started=state.start!==null && now>=state.start;
    const frameDelta=Math.min(80,Math.max(0,now-(lastDrawTime||now)));lastDrawTime=now;
    const until=state.readyUntil ?? 0;
    countdown.update(until && until-now<=3000?until:0,-state.offset);
    raceClock.textContent=!started?'MEMORIZA LOS CONTROLES':state.message || Math.max(0,Math.ceil((state.deadline-now)/1000))+(track.mode==='rift'?' s · RESISTE AL RIFT':' s · Meta: '+track.finish+' m');
    controls.querySelectorAll('button').forEach(button=>{button.disabled=!state.enabled || !started || (own!==null && state.players[own].eliminatedAt!=null);});
    cards.forEach(view=>{
      const {index,ctx,canvas,canvas3d,progress,card,hint,hintTitle,hintSub}=view;
      const player=state.players[index];
      if(started && !state.finished)runnerAdvance(player,track,Math.min(now,state.deadline));
      const percent=Math.min(100,Math.floor(player.progress/track.finish*100));
      const gap=runnerGap(player,track,Math.min(now,state.deadline));
      progress.textContent=player.eliminatedAt!=null?'ELIMINADO · El Rift te alcanzó':track.mode==='rift'?Math.ceil(gap)+' m de margen · '+player.hits+' choques':percent+'% · '+player.hits+' choques';card.classList.toggle('runner-hit',now<player.blockedUntil);
      if(player.hits>hitSounds[index]){hitSounds[index]=player.hits;if((own===null||own===index) && typeof playGameSound==='function')playGameSound('wrong');}
      if(!view.tried3d && typeof window.createRunner3DScene==='function'){
        view.tried3d=true;
        try{view.scene3d=window.createRunner3DScene(canvas3d,track,skins[index]);}catch(error){console.warn('Vista 3D no disponible; se conserva la pista compatible.',error);}
      }
      if(view.scene3d){
        const rendered=view.scene3d.render(player,Math.min(now,state.deadline),reduced);
        canvas.hidden=Boolean(rendered);canvas3d.hidden=hint.hidden=!rendered;
        if(rendered){
          const next=track.rows.find(row=>row.at>=player.progress)?.obstacles.find(obstacle=>obstacle.lane===player.lane);
          const prompts={jump:['↓ BRINCA','Valla amarilla · Flecha abajo'],duck:['↑ AGÁCHATE','Arco azul · Flecha arriba'],block:['ESQUIVA','Cambia de carril · Controles invertidos']};
          const prompt=player.eliminatedAt!=null?['ELIMINADO','El Rift te alcanzó']:started&&now<player.blockedUntil?['¡CHOQUE!','Recupera el ritmo']:next?prompts[next.type]:['CARRIL LIBRE','Continúa corriendo'];
          if(hintTitle.textContent!==prompt[0])hintTitle.textContent=prompt[0];
          if(hintSub.textContent!==prompt[1])hintSub.textContent=prompt[1];
          hint.dataset.kind=next?.type??'free';
          return;
        }
        view.scene3d.destroy();view.scene3d=null;
      }
      drawRunnerScene(ctx,track,player,now);
      lanes[index]+=(player.lane-lanes[index])*(1-Math.exp(-frameDelta/65));
      const relative=player.progress-runnerCameraDistance(player,track,now);
      const ground=track.mode==='rift'?Math.max(300,Math.min(516,runnerChaseGround(relative))):477;
      ctx.fillStyle='#05020b66';ctx.beginPath();ctx.ellipse(210+(lanes[index]-1)*133,ground,32,10,0,0,Math.PI*2);ctx.fill();
      drawRunnerCharacter(ctx,skins[index],210+(lanes[index]-1)*133,ground,player,now,reduced);
      if(track.mode==='rift')drawRunnerRift(ctx,track,player,Math.min(now,state.deadline));
      if(now<player.blockedUntil){ctx.fillStyle='#ff416b25';ctx.fillRect(0,0,canvas.width,canvas.height);}
    });
    frame=requestAnimationFrame(draw);
  }
  return {node,update(next){state=JSON.parse(JSON.stringify(next));if(!frame)frame=requestAnimationFrame(draw);},destroy(){ended=true;cancelAnimationFrame(frame);countdown.destroy();for(const view of cards)view.scene3d?.destroy();}};
}

let runnerBoard,runnerBoardId,runnerTransport;
class RunnerTransport {
  constructor(id,ack){this.id=id;this.seq=ack;this.pending=[];this.sending=false;}
  confirm(ack){this.seq=Math.max(this.seq,ack);this.pending=this.pending.filter(input=>input.seq>ack);}
  enqueue(runnerButton,inputAt){this.pending.push({runnerButton,inputAt,seq:++this.seq});void this.pump();}
  async pump(){
    if(this.sending||busy||!this.pending.length||room?.game?.duel?.puzzle!==this.id||!room.game.duel.canTap)return;
    this.sending=true;busy=true;pollVersion++;let retry=15;
    try{const next=await request('/duelo','POST',{version:room.game.version,...this.pending[0]});if(runnerTransport!==this)return;this.confirm(next.game.duel?.runner?.players?.[next.game.duel.runner.own]?.ack??this.seq);render(next);}
    catch(error){if(error.status===409||error.status===403){this.pending=[];}else{retry=350;el('duel-feedback').textContent='Reconectando la carrera…';}}
    finally{this.sending=false;busy=false;if(runnerTransport===this&&this.pending.length)setTimeout(()=>void this.pump(),retry);}
  }
}
function renderRunnerDuel(state,container){
  if(!container)return;
  const {game}=state,duel=game.duel;container.hidden=duel?.type!=='runner'||game.phase==='finished';
  if(container.hidden){runnerBoard?.destroy();runnerBoard=null;runnerBoardId=null;return;}
  const data=duel.runner,own=data.own;
  if(runnerTransport?.id!==duel.puzzle)runnerTransport=new RunnerTransport(duel.puzzle,own===null?0:data.players[own].ack);
  if(!runnerBoard || runnerBoardId!==duel.puzzle){runnerBoard?.destroy();runnerBoardId=duel.puzzle;
    runnerBoard=createRunnerBoard(data.track,duel.teams.map(i=>state.teams[i].name),duel.teams.map(i=>state.teams[i].piece),own,own===null?null:(button,at)=>runnerTransport.enqueue(button,at));container.replaceChildren(runnerBoard.node);
  }
  const players=JSON.parse(JSON.stringify(data.players));
  if(own!==null){runnerTransport.confirm(players[own].ack);for(const input of runnerTransport.pending)runnerCommand(players[own],input.runnerButton,input.inputAt,game.serverTime);}
  const ready=game.phase==='duel_ready';
  runnerBoard.update({players,start:data.start,offset:game.serverTime-Date.now(),readyUntil:0,deadline:game.deadline,enabled:duel.canTap,finished:!ready&&game.phase!=='duel',message:game.phase==='result'||game.phase==='result_move'?game.message:''});
}

function runnerVisibleRows(track,progress) {
  return track.rows.map(row=>({...row,ahead:row.at-progress})).filter(row=>row.ahead>=-10&&row.ahead<=100).sort((a,b)=>a.ahead-b.ahead).slice(0,2).reverse();
}

function drawRunnerScene(ctx,track,player,now) {
  const W=420,H=540,VIEW=100;
  const project=(ahead,lane=1)=>{
    const depth=1-Math.max(0,Math.min(1,ahead/VIEW));
    if(track.mode==='rift'){const y=runnerChaseGround(ahead),scale=Math.max(.18,Math.min(1.17,.18+.82*(y-112)/318));return {x:210+(lane-1)*128*scale,y,scale};}
    const scale=.18+.82*depth;
    return {x:210+(lane-1)*128*scale,y:112+378*Math.pow(depth,1.12),scale};
  };
  function polygon(points,fill,stroke){ctx.beginPath();points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();ctx.fillStyle=fill;ctx.fill();if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=1;ctx.stroke();}}
  function box(x,y,w,h,depth,front,top,side){
    const dx=depth,dy=-depth*.7;
    const face=ctx.createLinearGradient(x,y-h,x+w,y);face.addColorStop(0,front);face.addColorStop(1,side);
    polygon([[x,y-h],[x+w,y-h],[x+w,y],[x,y]],face,'#ffffff24');
    polygon([[x,y-h],[x+dx,y-h+dy],[x+w+dx,y-h+dy],[x+w,y-h]],top,'#ffffff35');
    polygon([[x+w,y-h],[x+w+dx,y-h+dy],[x+w+dx,y+dy],[x+w,y]],side,'#080b1840');
    ctx.strokeStyle='#ffffff50';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(x+2,y-h+2);ctx.lineTo(x+w-2,y-h+2);ctx.stroke();
  }
  const sky=ctx.createLinearGradient(0,0,0,H);sky.addColorStop(0,'#0b1227');sky.addColorStop(.6,'#211a3d');sky.addColorStop(1,'#100e21');
  ctx.fillStyle=sky;ctx.fillRect(0,0,W,H);
  const halo=ctx.createRadialGradient(210,110,5,210,110,180);halo.addColorStop(0,'#af75ff32');halo.addColorStop(1,'#af75ff00');ctx.fillStyle=halo;ctx.fillRect(0,0,W,280);
  for(let i=0;i<10;i++){ctx.fillStyle='#d5daee70';ctx.beginPath();ctx.arc((i*97+19)%420,20+(i*29)%95,i%3===0?1.3:.8,0,Math.PI*2);ctx.fill();}
  const road=ctx.createLinearGradient(0,112,0,500);road.addColorStop(0,'#34405c');road.addColorStop(1,'#171e31');
  polygon([[171,112],[249,112],[418,501],[2,501]],'#0b0d19');
  polygon([[176,112],[244,112],[410,490],[10,490]],road);
  for(const sign of [-1,1]){
    ctx.strokeStyle='#9a8aff';ctx.lineWidth=4;ctx.shadowColor='#7e69ff';ctx.shadowBlur=10;ctx.beginPath();ctx.moveTo(210+sign*35,112);ctx.lineTo(210+sign*199,490);ctx.stroke();ctx.shadowBlur=0;
    ctx.strokeStyle='#ffffff35';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(210+sign*38,112);ctx.lineTo(210+sign*206,490);ctx.stroke();
  }
  const camera=track.mode==='rift'?runnerCameraDistance(player,track,now):player.progress;
  for(let i=0;i<12;i++){
    const z=i*10-camera%10;if(z<0||z>100)continue;
    const a=project(z),b=project(z+4);
    for(const sign of [-1,1])polygon([[210+sign*64*a.scale-1.5*a.scale,a.y],[210+sign*64*a.scale+1.5*a.scale,a.y],[210+sign*64*b.scale+1.5*b.scale,b.y],[210+sign*64*b.scale-1.5*b.scale,b.y]],'#d8e0f56b');
  }
  const finishAhead=track.finish-player.progress;
  if(track.mode!=='rift' && finishAhead<100){const p=project(finishAhead);for(let x=0;x<12;x++)for(let y=0;y<2;y++){ctx.fillStyle=(x+y)%2?'#eef5ff':'#202a3e';ctx.fillRect(210-192*p.scale+x*32*p.scale,p.y-y*10*p.scale,32*p.scale,10*p.scale);}ctx.fillStyle='#d5ff8c';ctx.font='800 17px system-ui';ctx.textAlign='center';ctx.fillText('META',210,p.y-22*p.scale);}
  const christmas = true;
  const rows=runnerVisibleRows(track,player.progress);
  for(const row of rows){
    const alpha=row.ahead<0?Math.max(0,1+row.ahead/10):Math.min(1,.6+(100-row.ahead)/100);
    for(const obstacle of row.obstacles){
      const p=project(row.at-camera,obstacle.lane);
      ctx.save();ctx.globalAlpha=alpha;ctx.translate(p.x,p.y);ctx.scale(p.scale,p.scale);
      ctx.fillStyle='#03081770';ctx.beginPath();ctx.ellipse(5,4,49,13,0,0,Math.PI*2);ctx.fill();
      if(christmas){
        const gift=obstacle.type==='jump'?'🎄':obstacle.type==='duck'?'🦌':'🎁';
        ctx.font='72px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';ctx.shadowColor='#ffd86b';ctx.shadowBlur=18;ctx.fillText(gift,0,-38);ctx.shadowBlur=0;
        ctx.font='800 14px system-ui';ctx.fillStyle='#fff4b0';ctx.fillText(obstacle.type==='jump'?'BRINCA':obstacle.type==='duck'?'AGÁCHATE':'ESQUIVA',0,27);
      }else if(obstacle.type==='jump'){
        box(-43,0,10,54,7,'#d18a20','#ffe0a2','#654818');box(33,0,10,54,7,'#d18a20','#ffe0a2','#654818');
        box(-46,-18,92,27,9,'#f6b740','#ffdf86','#8c591e');
        for(let i=0;i<4;i++)polygon([[-40+i*23,-42],[-30+i*23,-42],[-37+i*23,-24],[-47+i*23,-24]],'#fff2bf');
        ctx.fillStyle='#fff0bd';ctx.beginPath();ctx.arc(-38,-51,3,0,Math.PI*2);ctx.arc(38,-51,3,0,Math.PI*2);ctx.fill();
      }else if(obstacle.type==='duck'){
        box(-48,0,12,112,8,'#45b6db','#a7edff','#22546b');box(36,0,12,112,8,'#45b6db','#a7edff','#22546b');
        box(-49,-89,98,25,10,'#6bd5f5','#c1f4ff','#277d9d');
        ctx.fillStyle='#daf9ff';ctx.fillRect(-39,-107,76,4);
        for(const x of [-41,41]){ctx.fillStyle='#c5f8ff';ctx.fillRect(x-2,-78,4,17);}
      }else{
        box(-42,0,84,82,15,'#d65b85','#ffb2cc','#672c59');
        box(-45,0,90,10,15,'#9e3a65','#e880a5','#4a254b');
        ctx.fillStyle='#ffecf2';ctx.font='900 40px system-ui';ctx.textAlign='center';ctx.fillText('↔',0,-29);
        ctx.fillStyle='#f5a2be';ctx.fillRect(-30,-69,57,4);
      }
      ctx.restore();
    }
  }
  const upcoming=track.rows.find(row=>row.at>=player.progress);
  const obstacle=upcoming?.obstacles.find(obstacle=>obstacle.lane===player.lane);
  const hints={jump:['↓  BRINCA','#ffd879'],duck:['↑  AGÁCHATE','#94e7ff'],block:['←  /  →  ESQUIVA','#ffb4cf']};
  const [text,color]=obstacle?hints[obstacle.type]:['CARRIL LIBRE','#d1ff96'];
  ctx.fillStyle='#10172de8';ctx.beginPath();ctx.roundRect(62,25,296,43,14);ctx.fill();ctx.strokeStyle=color+'80';ctx.lineWidth=1;ctx.stroke();
  ctx.fillStyle=color;ctx.textAlign='center';ctx.font='800 18px system-ui';ctx.fillText(text,210,53);
  ctx.fillStyle='#e4eafa80';ctx.font='11px system-ui';ctx.fillText('SIGUIENTE OBSTÁCULO EN TU CARRIL',210,88);
  const percentage=track.mode==='rift'?Math.min(1,runnerGap(player,track,now)/track.lead):Math.min(1,player.progress/track.finish);ctx.lineCap='round';ctx.lineWidth=5;ctx.strokeStyle='#ffffff16';ctx.beginPath();ctx.moveTo(28,516);ctx.lineTo(392,516);ctx.stroke();ctx.strokeStyle='#d3ff82';ctx.beginPath();ctx.moveTo(28,516);ctx.lineTo(28+364*percentage,516);ctx.stroke();
}

function drawRunnerRift(ctx,track,player,now) {
  const gap=runnerGap(player,track,now),danger=Math.max(0,Math.min(1,1-gap/track.lead));
  const top=523-danger*72;
  const gradient=ctx.createLinearGradient(0,top-12,0,540);gradient.addColorStop(0,'#bf7eff20');gradient.addColorStop(.35,'#8753e8bd');gradient.addColorStop(1,'#331550');
  ctx.save();ctx.beginPath();ctx.moveTo(0,540);ctx.lineTo(0,top);
  for(let x=0;x<=420;x+=8)ctx.lineTo(x,top+Math.sin(x*.043+now*.004)*6+Math.sin(x*.019-now*.002)*4);
  ctx.lineTo(420,540);ctx.closePath();ctx.fillStyle=gradient;ctx.fill();
  ctx.beginPath();for(let x=0;x<=420;x+=8){const y=top+Math.sin(x*.043+now*.004)*6+Math.sin(x*.019-now*.002)*4;if(!x)ctx.moveTo(x,y);else ctx.lineTo(x,y);}
  ctx.strokeStyle=danger>.65?'#ff8ac8':'#c393ff';ctx.lineWidth=3;ctx.shadowColor=ctx.strokeStyle;ctx.shadowBlur=14;ctx.stroke();ctx.shadowBlur=0;
  const label=player.eliminatedAt!=null?'EL RIFT TE ALCANZÓ':danger>.65?'¡PELIGRO! RECUPERA TERRENO':'EL RIFT VIENE DETRÁS';
  ctx.textAlign='center';ctx.fillStyle='#fff0ff';ctx.font='800 12px system-ui';ctx.fillText(label,210,535);
  if(player.eliminatedAt!=null){ctx.fillStyle='#150b2bc9';ctx.fillRect(0,175,420,135);ctx.fillStyle='#ffadd6';ctx.font='900 35px system-ui';ctx.fillText('ELIMINADO',210,232);ctx.fillStyle='#eee3ff';ctx.font='14px system-ui';ctx.fillText('El Rift te alcanzó',210,267);}
  ctx.restore();
}
