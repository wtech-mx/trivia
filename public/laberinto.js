'use strict';

let mazeAudio;
function mazeCountdownSound(number) {
  if(typeof playGameSound==='function'){playGameSound(number===0?'start':'countdown');return;}
  try {
    mazeAudio ??= new (window.AudioContext || window.webkitAudioContext)();
    void mazeAudio.resume();
    const oscillator=mazeAudio.createOscillator(),gain=mazeAudio.createGain(),now=mazeAudio.currentTime;
    oscillator.frequency.value=number===0?950:650;gain.gain.setValueAtTime(.09,now);gain.gain.exponentialRampToValueAtTime(.001,now+.16);
    oscillator.connect(gain);gain.connect(mazeAudio.destination);oscillator.start(now);oscillator.stop(now+.18);
  }catch{}
}

function createMazeCountdown(startLabel='¡A JUGAR!') {
  const node=document.createElement('div');node.className='maze-countdown';node.hidden=true;node.setAttribute('role','status');
  const caption=document.createElement('span');caption.textContent='PREPÁRATE';
  const digit=document.createElement('strong');node.append(caption,digit);
  let deadline=0,offset=0,last=null;
  function draw(){
    if(window.triviaPauseActive)return;
    const remaining=deadline-(Date.now()-offset);
    node.hidden=!deadline || remaining < -350;
    if(node.hidden)return;
    const number=Math.max(0,Math.min(3,Math.ceil(remaining/1000)));
    if(number===last)return;last=number;digit.textContent=number?String(number):'¡YA!';caption.textContent=number?'PREPÁRATE':startLabel;
    mazeCountdownSound(number);
    if(!window.matchMedia('(prefers-reduced-motion: reduce)').matches)digit.animate([{transform:'scale(.65)',opacity:.3},{transform:'scale(1)',opacity:1}],{duration:250});
  }
  const timer=setInterval(draw,60);
  return {node,update(until,clockOffset){if(until && until!==deadline)last=null;deadline=until;offset=clockOffset;draw();},destroy(){clearInterval(timer);node.remove();}};
}

class MazeTransport {
  constructor(puzzle,ack){this.puzzle=puzzle;this.ack=ack;this.seq=ack;this.pending=[];this.sending=false;}
  confirm(ack){this.ack=Math.max(this.ack,ack);this.seq=Math.max(this.seq,this.ack);this.pending=this.pending.filter(move=>move.seq>this.ack);}
  enqueue(direction,from){
    this.pending.push({direction,from,seq:++this.seq});
    void this.pump();
  }
  async pump(){
    if(this.sending || busy || !this.pending.length || room?.game?.duel?.puzzle!==this.puzzle || !room.game.duel.canTap)return;
    this.sending=true;busy=true;pollVersion++;
    let retry=25;
    try{
      const next=await request('/duelo','POST',{version:room.game.version,moves:this.pending.slice(0,16)});
      if(mazeTransport!==this)return;
      this.confirm(next.game.duel?.mazeAck ?? this.ack);
      render(next);
    }catch(error){
      if(error.status===409 || error.status===403){this.pending=[];this.seq=this.ack;}
      else {retry=350;el('duel-feedback').textContent='Reconectando los movimientos…';}
    }finally{
      this.sending=false;busy=false;
      if(mazeTransport===this && this.pending.length)setTimeout(()=>void this.pump(),retry);
    }
  }
}

function mazeNext(maze, cell, direction) {
  const [dx, dy, wall] = { up: [0,-1,1], right: [1,0,2], down: [0,1,4], left: [-1,0,8] }[direction];
  const x = cell % maze.size + dx, y = Math.floor(cell / maze.size) + dy;
  return x < 0 || y < 0 || x >= maze.size || y >= maze.size || (maze.walls[cell] & wall) ? cell : y * maze.size + x;
}

function mazeDistances(maze) {
  const distances = Array(maze.size ** 2).fill(-1), queue = [maze.goal];
  distances[maze.goal] = 0;
  for (let i = 0; i < queue.length; i++) {
    for (const direction of ['up','right','down','left']) {
      const next = mazeNext(maze, queue[i], direction);
      if (distances[next] !== -1) continue;
      distances[next] = distances[queue[i]] + 1;
      queue.push(next);
    }
  }
  return distances;
}

function createMazeBoard(baseMaze, names, symbols, own, onMove, mazeMaps = null, previousMaps = null) {
  const node = document.createElement('div'); node.className = 'maze-game';
  node.tabIndex = 0; node.setAttribute('aria-label', 'Laberinto. Usa las flechas para moverte hacia el portal.');
  const maps = document.createElement('div'); maps.className = 'maze-maps';
  let enabled = false, positions = names.map(() => baseMaze.start), held, frame;
  let displayExtra = {}, lastMoveAt = 0, localUsed = new Set(), firstPaint = true;

  const indices = own === null ? names.map((_, i) => i) : [own];
  const boards = indices.map(index => {
    const maze = mazeMaps?.[index] ?? baseMaze;
    const distances = mazeDistances(maze);
    const card = document.createElement('section'); card.className = 'maze-card';
    const label = document.createElement('strong'); label.textContent = names[index] + (maze.difficulty ? ' · ' + maze.difficulty : '');
    const surface = document.createElement('div'); surface.className = 'maze-surface';
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 540;
    canvas.setAttribute('aria-hidden','true');
    const portal = document.createElement('i'); portal.className = 'maze-portal';
    const center = cell => [(cell % maze.size + .5) / maze.size * 100, (Math.floor(cell / maze.size) + .5) / maze.size * 100];
    const [gx, gy] = center(maze.goal); portal.style.left = gx + '%'; portal.style.top = gy + '%';
    const token = document.createElement('span'); token.className = 'maze-token'; token.textContent = symbols[index] || '✦';
    token.style.width = token.style.height = (60 / maze.size) + '%';
    portal.style.width = portal.style.height = (60 / maze.size) + '%';
    token.setAttribute('aria-hidden','true');
    const status = document.createElement('span'); status.className = 'maze-status';
    const traps = (maze.sabotageCells ?? []).map(cell => {
      const trap = document.createElement('span'); trap.className = 'maze-trap'; trap.textContent = 'ϟ';
      trap.style.width = trap.style.height = (65 / maze.size) + '%';
      const [x,y] = center(cell); trap.style.left=x+'%';trap.style.top=y+'%';
      surface.append(trap); return {cell,trap};
    });
    surface.append(canvas, portal, token); card.append(label, surface, status); maps.append(card);
    const stopWalls=animateMazeWalls(canvas,maze,previousMaps?.[index]);
    return { index, token, status, center, distances, maze, traps, surface, stopWalls };
  });
  const notice=document.createElement('p'); notice.className='maze-notice'; notice.setAttribute('role','status');notice.hidden=true;
  node.append(notice,maps);
  const countdown = createMazeCountdown(); node.append(countdown.node);
  function move(direction) {
    if (!enabled || own === null) return;
    const now=performance.now();
    if(now-lastMoveAt<85)return;
    const from=positions[own];
    const next=mazeNext(mazeMaps?.[own] ?? baseMaze,from,direction);
    if(next===from)return;
    lastMoveAt=now; positions[own]=next;
    const ownMaze=mazeMaps?.[own] ?? baseMaze;
    if((ownMaze.sabotageCells ?? []).includes(next) && !localUsed.has(next) && !(displayExtra.used?.[own] ?? []).includes(next)) {
      localUsed.add(next);
      notice.textContent='⚡ Sabotaje enviado al rival…';notice.hidden=false;
    }
    paint();
    onMove(direction,from);
  }
  function stopHold() { clearInterval(held); held = undefined; }
  const controls = document.createElement('div'); controls.className = 'maze-controls';
  function release() { stopHold(); }
  if (onMove) {
    for (const [direction, symbol, label] of [['up','↑','Arriba'],['left','←','Izquierda'],['down','↓','Abajo'],['right','→','Derecha']]) {
      const button = document.createElement('button'); button.type = 'button'; button.textContent = symbol;
      button.dataset.direction = direction; button.setAttribute('aria-label',label);
      button.addEventListener('pointerdown',event=>{
        if(!enabled)return;event.preventDefault();release();button.setPointerCapture(event.pointerId);
        node.focus({preventScroll:true});move(direction);held=setInterval(()=>move(direction),110);
      });
      for(const name of ['pointerup','pointercancel','lostpointercapture'])button.addEventListener(name,release);
      button.addEventListener('click',event=>{if(!event.detail)move(direction);});
      controls.append(button);
    }
    node.append(controls);
  }
  node.addEventListener('keydown', event => {
    const direction = {ArrowUp:'up', ArrowRight:'right', ArrowDown:'down', ArrowLeft:'left'}[event.key];
    if (direction) { event.preventDefault(); move(direction); }
  });
  node.addEventListener('focusout', release);
  const onVisibility=()=>{if(document.hidden)release();};
  document.addEventListener('visibilitychange',onVisibility);
  function paint() {
    boards.forEach(({index,token,status,center,distances,maze,traps,surface})=>{
      surface.classList.toggle('maze-sabotaged',displayExtra.flashTarget===index);
      for(const {cell,trap} of traps)trap.hidden=(displayExtra.used?.[index] ?? []).includes(cell) || (index===own && localUsed.has(cell));
      if(firstPaint)token.style.transition='none';
      const [x,y]=center(positions[index]);token.style.left=x+'%';token.style.top=y+'%';
      status.textContent=positions[index]===maze.goal?'¡Portal alcanzado!':(displayExtra.progress?displayExtra.progress[index]+'% · ':'')+distances[positions[index]]+' pasos hasta el portal';
      token.classList.toggle('maze-escaped',positions[index]===maze.goal);
    });
    if(firstPaint){firstPaint=false;frame=requestAnimationFrame(()=>{for(const {token} of boards)token.style.transition='';});}
  }
  return {
    node,
    update(next, active, extra = {}) {
      positions=next.slice();enabled=active;displayExtra=extra;localUsed=new Set(extra.pendingUsed ?? []);
      if(!active)release();
      const note=extra.note ?? '';notice.hidden=!note;if(notice.textContent!==note)notice.textContent=note;
      controls.querySelectorAll('button').forEach(button=>{button.disabled=!active;});
      countdown.update(extra.readyUntil ?? 0,extra.offset ?? 0);
      paint();
    },
    destroy(){enabled=false;release();for(const {stopWalls} of boards)stopWalls();countdown.destroy();document.removeEventListener('visibilitychange',onVisibility);cancelAnimationFrame(frame);},
  };
}

let duelMazeBoard, duelMazeId, mazeEventSeen;
let previousDuelMaps, previousDuelPuzzle;
let mazeTransport;
function renderMazeDuel(state, container) {
  if (!container) return;
  const { game } = state, duel = game.duel;
  container.hidden = duel?.type !== 'maze' || game.phase === 'finished';
  if (container.hidden) { duelMazeBoard?.destroy(); duelMazeBoard = null; duelMazeId = null; return; }
  if (mazeTransport?.puzzle !== duel.puzzle) mazeTransport = new MazeTransport(duel.puzzle,duel.mazeAck ?? 0);
  if (!duel.canTap && game.phase !== 'duel_ready') mazeTransport.pending=[];
  const own = duel.canTap ? duel.own : state.role === 'captain' ? duel.own : null;
  // A rival's map change must never recreate the player's controls or token.
  const visibleMaps=own===null ? (duel.mazeMaps ?? [duel.maze]) : [duel.mazeMaps?.[own] ?? duel.maze];
  const mapKey=duel.puzzle+':'+own+':'+visibleMaps.map(map=>map.id).join(':');
  if (!duelMazeBoard || duelMazeId !== mapKey) {
    const savedScroll={left:window.scrollX,top:window.scrollY,behavior:'instant'};
    const hadFocus=container.contains(document.activeElement);
    duelMazeBoard?.destroy(); duelMazeId = mapKey;
    duelMazeBoard = createMazeBoard(duel.maze, duel.teams.map(i => state.teams[i].name),
      duel.teams.map(i => pieces.find(([key]) => key === state.teams[i].piece)?.[2] ?? '✦'), own,
      own === null ? null : (direction, from) => mazeTransport.enqueue(direction,from),duel.mazeMaps,previousDuelPuzzle===duel.puzzle?previousDuelMaps:null);
    container.replaceChildren(duelMazeBoard.node);
    if(hadFocus)duelMazeBoard.node.focus({preventScroll:true});
    window.scrollTo(savedScroll);
  }
  const event=duel.mazeEvents?.at(-1);
  const recent=event && game.serverTime-event.at<4000;
  const note=recent ? state.teams[duel.teams[event.actor]].name + (event.changed ? ' activó un sabotaje: ¡cambiaron los muros de ' + state.teams[duel.teams[event.target]].name + '!' : ' activó una casilla, pero el rival resistió el sabotaje.') : '';
  const eventKey=event ? duel.puzzle+':'+event.id : null;
  if(recent && eventKey!==mazeEventSeen){mazeEventSeen=eventKey;if(typeof playGameSound==='function')playGameSound(event.changed?'maze_rebuild':'steal');}
  previousDuelPuzzle=duel.puzzle;previousDuelMaps=duel.mazeMaps ?? [duel.maze];
  mazeTransport.confirm(duel.mazeAck ?? 0);
  const predicted=duel.mazePositions.slice();
  const pendingUsed=[];
  if(duel.own!==null && duel.canTap) {
    const maze=duel.mazeMaps?.[duel.own] ?? duel.maze;
    for(const move of mazeTransport.pending) {
      if(move.from!==predicted[duel.own])continue;
      const next=mazeNext(maze,predicted[duel.own],move.direction);
      if(next!==predicted[duel.own] && (maze.sabotageCells ?? []).includes(next) && !(duel.mazeUsed?.[duel.own] ?? []).includes(next))pendingUsed.push(next);
      predicted[duel.own]=next;
    }
  }
  duelMazeBoard.update(predicted,duel.canTap,{used:duel.mazeUsed,progress:duel.progress,pendingUsed,note:note || (pendingUsed.length?'⚡ Sabotaje enviado al rival…':''),flashTarget:recent && event.changed ? event.target : null,readyUntil:0,offset:Date.now()-game.serverTime});
}

function mazeWallSegments(maze) {
  const segments=new Map(),size=maze.size,step=540/size;
  maze.walls.forEach((walls,cell)=>{
    const col=cell%size,row=Math.floor(cell/size),x=col*step,y=row*step;
    if(walls&1)segments.set('h:'+col+':'+row,[x,y,x+step,y]);
    if(walls&8)segments.set('v:'+col+':'+row,[x,y,x,y+step]);
    if(col===size-1 && (walls&2))segments.set('v:'+size+':'+row,[x+step,y,x+step,y+step]);
    if(row===size-1 && (walls&4))segments.set('h:'+col+':'+size,[x,y+step,x+step,y+step]);
  });
  return segments;
}

function animateMazeWalls(canvas,maze,previous) {
  const ctx=canvas.getContext('2d'),next=mazeWallSegments(maze);
  const animate=previous && previous.size===maze.size && previous.id!==maze.id && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const before=animate?mazeWallSegments(previous):next;
  const common=[...next].filter(([key])=>before.has(key)).map(([,line])=>line);
  const added=[...next].filter(([key])=>!before.has(key)).map(([,line])=>line);
  const removed=[...before].filter(([key])=>!next.has(key)).map(([,line])=>line);
  let frame,stopped=false;const start=typeof triviaAnimationTime==='function'?triviaAnimationTime():performance.now();
  function stroke([x,y,endX,endY],fraction,color,alpha=1) {
    ctx.globalAlpha=alpha;ctx.strokeStyle=color;ctx.shadowColor=color;ctx.shadowBlur=8;ctx.lineWidth=4;ctx.lineCap='round';
    ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+(endX-x)*fraction,y+(endY-y)*fraction);ctx.stroke();
  }
  function draw(now) {
    if(stopped)return;
    if(window.triviaPauseActive){frame=requestAnimationFrame(draw);return;}
    now=typeof triviaAnimationTime==='function'?triviaAnimationTime():now;
    const progress=animate?Math.min(1,Math.max(0,(now-start)/850)):1;
    ctx.globalAlpha=1;ctx.shadowBlur=0;ctx.fillStyle='#171126';ctx.fillRect(0,0,540,540);
    for(const line of common)stroke(line,1,'#ac83f7');
    for(const line of removed)if(progress<1)stroke(line,1-progress,'#ffb74f',1-progress);
    for(const line of added){
      stroke(line,progress,progress<1?'#ffe078':'#ac83f7');
      if(progress<1){const [x,y,ex,ey]=line;ctx.fillStyle='#fff2ba';ctx.shadowColor='#ffe078';ctx.shadowBlur=18;ctx.beginPath();ctx.arc(x+(ex-x)*progress,y+(ey-y)*progress,4,0,Math.PI*2);ctx.fill();}
    }
    ctx.globalAlpha=1;
    if(progress<1)frame=requestAnimationFrame(draw);
  }
  draw(start);
  return ()=>{stopped=true;cancelAnimationFrame(frame);};
}
