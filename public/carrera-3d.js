import * as THREE from './vendor/three/three.module.min.js';

// Logical metres remain the server's source of truth. Only their presentation changes.
export const runnerWorld = { metres: .36, lane: 2.2, width: 7.2 };

export function createRunner3DScene(canvas, track, skin = 'nova') {
  const renderer = new THREE.WebGLRenderer({canvas, antialias:true, alpha:false, powerPreference:'high-performance'});
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.setSize(420, 540, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.25;
  const scene = new THREE.Scene();
  const christmas = true;
  scene.background = new THREE.Color(christmas ? '#173b56' : '#a9bbec');
  scene.fog = new THREE.Fog(christmas ? '#173b56' : '#a9bbec', 25, 65);
  const camera = new THREE.PerspectiveCamera(55, 420/540, .1, 100);
  camera.position.set(0, 4.2, 7.5);
  camera.lookAt(0, 1.1, -11);
  scene.add(new THREE.HemisphereLight('#f0f7ff', '#62559c', 2.5));
  const sunlight = new THREE.DirectionalLight('#fff2df', 3.1);
  sunlight.position.set(-8, 13, 7);scene.add(sunlight);
  const rim = new THREE.DirectionalLight('#ac8bff', 1.5);
  rim.position.set(7, 4, -12);scene.add(rim);

  const geometries = new Map(), materials = new Map(), textures = [];
  const geometry = (kind) => {
    if (!geometries.has(kind)) geometries.set(kind, kind === 'ball' ? new THREE.SphereGeometry(1,16,12)
      : kind === 'cylinder' ? new THREE.CylinderGeometry(1,1,1,20)
      : kind === 'ring' ? new THREE.TorusGeometry(1,.13,8,40)
      : kind === 'cone' ? new THREE.ConeGeometry(1,1,5)
      : kind === 'plane' ? new THREE.PlaneGeometry(1,1) : new THREE.BoxGeometry(1,1,1));
    return geometries.get(kind);
  };
  const material = (color, glow = false) => {
    const key=color+glow;
    if(!materials.has(key))materials.set(key,new THREE.MeshStandardMaterial({color,roughness:.48,metalness:.08,emissive:glow?color:'#000000',emissiveIntensity:glow?.32:0}));
    return materials.get(key);
  };
  function mesh(parent, kind, color, x,y,z, sx,sy,sz, glow=false) {
    const item=new THREE.Mesh(geometry(kind),material(color,glow));
    item.position.set(x,y,z);item.scale.set(sx,sy,sz);parent.add(item);return item;
  }
  function signTexture(text, color='#d8ff78', background='#282149') {
    const c=document.createElement('canvas');c.width=512;c.height=128;
    const ctx=c.getContext('2d');ctx.fillStyle=background;ctx.fillRect(0,0,512,128);
    ctx.strokeStyle=color;ctx.lineWidth=8;ctx.strokeRect(4,4,504,120);
    ctx.fillStyle=color;ctx.font='900 60px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(text,256,67);
    const texture=new THREE.CanvasTexture(c);texture.colorSpace=THREE.SRGBColorSpace;textures.push(texture);return texture;
  }
  function sign(parent,text,color,x,y,z,width=3,height=.8) {
    const mat=new THREE.MeshBasicMaterial({map:signTexture(text,color),side:THREE.DoubleSide});
    const item=new THREE.Mesh(geometry('plane'),mat);item.position.set(x,y,z);item.scale.set(width,height,1);parent.add(item);return item;
  }
  const shadowCanvas=document.createElement('canvas');shadowCanvas.width=64;shadowCanvas.height=64;
  const shadowCtx=shadowCanvas.getContext('2d'),gradient=shadowCtx.createRadialGradient(32,32,3,32,32,32);
  gradient.addColorStop(0,'#17123ca6');gradient.addColorStop(1,'#17123c00');shadowCtx.fillStyle=gradient;shadowCtx.fillRect(0,0,64,64);
  const shadowTexture=new THREE.CanvasTexture(shadowCanvas);textures.push(shadowTexture);
  const shadowMat=new THREE.MeshBasicMaterial({map:shadowTexture,transparent:true,depthWrite:false});
  function shadow(parent,x,z,w=1.8,d=1.1){const m=new THREE.Mesh(geometry('plane'),shadowMat);m.rotation.x=-Math.PI/2;m.position.set(x,.012,z);m.scale.set(w,d,1);parent.add(m);return m;}

  // A broad stadium runway, with repeated scenery moving continuously past the runner.
  mesh(scene,'box','#554e9f',0,-.19,-22,7.6,.35,70);
  mesh(scene,'box','#384779',0,-.42,-22,8.2,.28,70);
  for(const x of [-1.1,1.1])mesh(scene,'box','#fff1a0',x,.005,-22,.055,.012,70,true);
  const scenery=[];
  for(let i=0;i<12;i++) {
    const section=new THREE.Group();scene.add(section);scenery.push(section);
    for(const side of [-1,1]) {
      const x=side*3.95;
      mesh(section,'box',i%2?'#ee82d7':'#6bdeed',x,.29,0,.58,.65,3.8);
      mesh(section,'cylinder','#ffb1e6',x,.67,0,.31,.12,.31);
      mesh(section,'box','#8f69d1',side*4.75,.58,0,1,.2,3.6);
      if(i%2===0) {
        mesh(section,'cylinder','#e8d8ff',side*4.65,1.15,0,.08,2.2,.08);
        const flag=mesh(section,'box',i%4?'#d7ff77':'#ad90ff',side*4.38,1.9,0,.6,.45,.035);flag.rotation.z=side*.08;
        mesh(section,'box','#463c83',side*5.5,1.3,0,.15,2.6,.15);
        const lamp=mesh(section,'box','#fff1b1',side*5.5,2.7,0,.85,.6,.16,true);lamp.rotation.x=-.2;
      }
    }
    mesh(section,'box','#a7a2d9',0,.007,0,.05,.012,.7);
  }
  for(const side of [-1,1]) {
    mesh(scene,'box','#776bc0',side*9,1.1,-25,7,2.3,57);
    mesh(scene,'box','#9f8cdd',side*10,2.5,-25,7,.6,57);
    for(let i=0;i<15;i++)mesh(scene,'ball',i%3?'#8ccdde':'#f3a5d4',side*(6+(i%3)*.55),2+(i%2)*.3,-i*3,.23,.3,.23);
    for(let i=0;i<4;i++)mesh(scene,'ball','#c5d6f5',side*(10+i*2),6+i%2,-25-i*7,3.5,1.1,1.8);
  }
  const arch=new THREE.Group();scene.add(arch);arch.position.z=-42;
  for(const side of [-1,1])mesh(arch,'cylinder','#a68cec',side*3.6,2.3,0,.27,4.6,.27);
  mesh(arch,'box','#54458a',0,4.5,0,7.5,.85,.6);sign(arch,'TRIVIA RIFT','#dcff8a',0,4.5,.32,6.4,.7);
  const portal=mesh(scene,'ring','#d4b2ff',0,7,-53,4,4,1,true);portal.rotation.z=.3;

  // Obstacles are actual meshes. Their feet cross z=0 at the exact logical collision.
  const obstacleRows=track.rows.map(row=>{
    const group=new THREE.Group();scene.add(group);
    for(const obstacle of row.obstacles) {
      const local=new THREE.Group();local.position.x=(obstacle.lane-1)*runnerWorld.lane;group.add(local);shadow(local,0,0);
"      if(christmas){
        if(obstacle.type==='jump'){
          mesh(local,'cylinder','#258a5a',0,.72,0,.72,.18,.72);mesh(local,'cone','#36b96f',0,1.45,0,.62,.9,.62);mesh(local,'cone','#23834f',0,2.08,0,.43,.82,.43);mesh(local,'ball','#ffcf58',0,2.65,0,.16,.16,.16);
          for(const x of [-.34,.34])mesh(local,'ball','#f15a6f',x,1.25,0,.1,.1,.1);
        }else if(obstacle.type==='duck'){
          mesh(local,'ball','#ad7651',0,1.25,0,.58,.48,.5);mesh(local,'cone','#b87951',0,1.85,0,.28,.65,.28);mesh(local,'cylinder','#7b442f',-.25,2.1,0,.06,.45,.06);mesh(local,'cylinder','#7b442f',.25,2.1,0,.06,.45,.06);
        }else{
          mesh(local,'box','#d74c63',0,.72,0,.78,1.05,.78);mesh(local,'box','#ffe27a',0,.72,.4,.16,1.08,.05);mesh(local,'box','#ffe27a',0,.72,-.4,.16,1.08,.05);mesh(local,'box','#ff9f58',0,1.35,0,.9,.12,.9);
        }
      }else if(obstacle.type==='block') {"
        for(const side of [-1,1]) {
          const x=side*.39;
          mesh(local,'cylinder','#e75690',x,.79,0,.39,1.58,.39);
          for(const y of [.16,1.38])mesh(local,'cylinder','#ffe0f3',x,y,0,.405,.09,.405);
          const stripe=mesh(local,'box','#ffe883',x,.82,.391,.24,.54,.025);stripe.rotation.z=-.5;
        }
      } else if(obstacle.type==='jump') {
        for(const side of [-1,1]){mesh(local,'cylinder','#7760ab',side*.79,.42,0,.065,.84,.065);mesh(local,'box','#b9a1e2',side*.79,.06,0,.42,.10,.7);}
        mesh(local,'box','#ffcf68',0,.79,0,1.8,.22,.22);
        for(let i=0;i<6;i++){const stripe=mesh(local,'box',i%2?'#7955ab':'#fff1ba',-.75+i*.30,.79,.117,.16,.22,.016);stripe.rotation.z=-.25;}
      } else {
        for(const side of [-1,1]){mesh(local,'cylinder','#63cbe3',side*.87,.93,0,.09,1.86,.09);mesh(local,'box','#3595bd',side*.87,.06,0,.4,.10,.65);}
        mesh(local,'box','#66d6f4',0,1.65,0,1.92,.47,.35);
        for(let i=0;i<4;i++)mesh(local,'box','#e5fbff',-.65+i*.43,1.65,.185,.20,.24,.02,true);
      }
    }
    return {row,group};
  });

  const colors={nova:'#ffae7d',volt:'#d4f469',luna:'#cca4f4',pixel:'#77d8f1',cometa:'#f68fb5',prisma:'#88e4c0',orbit:'#ffd979',glitch:'#b7a4f0'};
  const glyphs={nova:'✷',volt:'ϟ',luna:'☾',pixel:'▦',cometa:'↟',prisma:'◇',orbit:'⊚',glitch:'≋'};
  const color=colors[skin]||colors.nova;
  const runner=new THREE.Group();scene.add(runner);
  const body=new THREE.Group();runner.add(body);
  mesh(body,'ball',color,0,1.25,0,.40,.43,.29);
  mesh(body,'box','#4c3b79',0,.91,0,.56,.26,.36);
  const head=mesh(body,'ball',color,0,1.87,0,.43,.43,.36);
  // The emblem on the back identifies the chosen game piece from the chase camera.
  sign(body,glyphs[skin]||'✷','#f8f1ff',0,1.91,.365,.49,.42);
  const brim=mesh(body,'ball','#eee9ff',0,2.05,-.18,.46,.08,.49);
  mesh(body,'ball',color,0,2.16,0,.44,.19,.37);
  // Little eyes on the forward side keep the character alive during turns.
  for(const side of [-1,1]){mesh(body,'ball','#fff8e8',side*.14,1.88,-.31,.105,.13,.055);mesh(body,'ball','#342044',side*.14,1.88,-.36,.045,.075,.025);}
  const arms=[],legs=[];
  for(const side of [-1,1]) {
    const arm=new THREE.Group();arm.position.set(side*.39,1.38,0);body.add(arm);arms.push(arm);
    const upper=mesh(arm,'cylinder','#302348',side*.08,-.22,0,.075,.45,.075);upper.rotation.z=side*.25;
    mesh(arm,'ball','#fef6e9',side*.16,-.47,.025,.145,.16,.14);
    const leg=new THREE.Group();leg.position.set(side*.18,.87,0);body.add(leg);legs.push(leg);
    mesh(leg,'cylinder','#302348',0,-.29,0,.09,.58,.09);
    mesh(leg,'ball','#fff7ef',0,-.71,-.10,.18,.13,.29);
    mesh(leg,'box','#8863b7',0,-.80,-.10,.32,.06,.49);
  }
  const runnerShadow=shadow(scene,0,0,1.7,1.1);
  const rift=new THREE.Group();scene.add(rift);
  for(let i=0;i<8;i++){const orb=mesh(rift,'ball',i%2?'#bc69f6':'#7850cc',-4+i*1.15,.16,0,.85,.38,.7,true);orb.userData.phase=i;}
  rift.visible=track.mode==='rift';
  const finish=new THREE.Group();scene.add(finish);
  for(let i=0;i<12;i++)for(let j=0;j<2;j++)mesh(finish,'box',(i+j)%2?'#eeeaff':'#493a75',-3.3+i*.6,.02,j*.40,.6,.025,.4);
  for(const side of [-1,1])mesh(finish,'cylinder','#d3ff77',side*3.7,2,0,.10,4,.10);
  sign(finish,'META','#dcff88',0,3.8,0,6.2,.8);
  finish.visible=track.mode!=='rift';

  let lastTime=0, lane=1, renderedProgress=null, disposed=false, lost=false;
  let sampleStart=performance.now(),sampleFrames=0,qualityReduced=false;
  const onLost=event=>{event.preventDefault();lost=true;};canvas.addEventListener('webglcontextlost',onLost);
  return {
    render(player, now, reduced=false) {
      if(disposed||lost)return false;
      now=Math.min(now,player.eliminatedAt??Infinity,player.finishAt??Infinity);
      const delta=Math.min(80,Math.max(0,now-(lastTime||now)));lastTime=now;
      const smooth=1-Math.exp(-delta/65);
      lane+=(player.lane-lane)*smooth;
      // Small network corrections blend into the next frames; large resets snap once.
      if(renderedProgress===null||Math.abs(player.progress-renderedProgress)>12)renderedProgress=player.progress;
      else renderedProgress+=(player.progress-renderedProgress)*(1-Math.exp(-delta/35));
      const running=now>=player.start&&player.finishAt==null&&player.eliminatedAt==null&&now>=player.blockedUntil;
      const action=player.actionUntil>now?player.action:'run';
      const jump=action==='jump'?Math.sin(Math.min(1,Math.max(0,(now-player.actionAt)/900))*Math.PI)*1.65:0;
      const duck=action==='duck';
      const stride=running&&!reduced?now*.016:0;
      runner.position.set((lane-1)*runnerWorld.lane,jump,0);
      body.position.y=running&&!reduced?Math.abs(Math.sin(stride))*.045:0;
      body.scale.y=duck?.51:1;
      body.rotation.z=-(player.lane-lane)*.12;
      body.rotation.x=duck?.20:running?.06:0;
      legs.forEach((leg,i)=>leg.rotation.x=running?Math.sin(stride+i*Math.PI)*.7:0);
      arms.forEach((arm,i)=>arm.rotation.x=running?-Math.sin(stride+i*Math.PI)*.65:0);
      head.rotation.z=running&&!reduced?Math.sin(stride*.5)*.035:0;
      if(now<player.blockedUntil)runner.rotation.z=reduced?0:Math.sin(now*.04)*.075;else runner.rotation.z=0;
      runnerShadow.position.x=runner.position.x;runnerShadow.material.opacity=1-jump*.25;
      const elapsed=Math.max(0,now-player.start)/1000;
      const cameraMetres=track.mode==='rift'?elapsed*(track.cameraSpeed??23)+Math.max(0,elapsed-8)*(track.speed-(track.cameraSpeed??23)):renderedProgress;
      const displacement=(renderedProgress-cameraMetres)*runnerWorld.metres;
      // In survival mode the runner slides back toward the approaching rift.
      runner.position.z=track.mode==='rift'?Math.max(-1,Math.min(2.4,-displacement*.16)):0;
      runnerShadow.position.z=runner.position.z;
      const worldOrigin=renderedProgress;
      scenery.forEach((section,i)=>section.position.z=5-((i*4+worldOrigin*runnerWorld.metres)%48));
      obstacleRows.forEach(({row,group})=>{const ahead=row.at-worldOrigin;group.position.z=runner.position.z-ahead*runnerWorld.metres;group.visible=ahead>=-8&&ahead<=105;});
      finish.position.z=runner.position.z-(track.finish-worldOrigin)*runnerWorld.metres;
      if(track.mode==='rift'){
        const gap=Math.max(0,track.lead+player.progress-cameraMetres),danger=1-Math.min(1,gap/track.lead);
        rift.position.z=6-danger*4;
        rift.children.forEach((orb,i)=>orb.position.y=.1+Math.sin(now*.004+i)*.15);
        scene.fog.color.set(player.eliminatedAt!=null?'#9c77d6':'#a9bbec');
      }
      camera.position.x+=(runner.position.x*.13-camera.position.x)*smooth;
      camera.lookAt(runner.position.x*.14,1.1,-11);
      renderer.render(scene,camera);
      sampleFrames++;const sampleElapsed=performance.now()-sampleStart;
      if(sampleElapsed>1500){
        if(!qualityReduced && sampleFrames*1000/sampleElapsed<40){renderer.setPixelRatio(1);renderer.setSize(420,540,false);qualityReduced=true;}
        sampleStart=performance.now();sampleFrames=0;
      }
      return true;
    },
    destroy() {
      if(disposed)return;disposed=true;canvas.removeEventListener('webglcontextlost',onLost);
      const used=new Set();scene.traverse(object=>{if(object.material){const list=Array.isArray(object.material)?object.material:[object.material];list.forEach(m=>used.add(m));}});
      used.forEach(m=>m.dispose());geometries.forEach(g=>g.dispose());textures.forEach(t=>t.dispose());
      renderer.dispose();renderer.forceContextLoss();
    }
  };
}

window.createRunner3DScene=createRunner3DScene;
