import {brazil,tradeCountries} from './catalog.mjs';

const TAU = Math.PI * 2;
const colors = {operational:'#71e0a6',stale:'#f0c446',failed:'#ff7490',running:'#72bcff',maintenance:'#c7a1ff',unknown:'#a3a0a9'};
const rad = degrees => degrees * Math.PI / 180;
const surface = (lat,lon,radius = 1) => [Math.cos(lat)*Math.sin(lon)*radius,-Math.sin(lat)*radius,Math.cos(lat)*Math.cos(lon)*radius];

export function mountScene(canvas, catalog, places, choose, status) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return {mode(){},select(){},flat(){},turn(){},scale(){},reset(){},refresh(){},trade(){}};
  // Ilustração holográfica translúcida, desenhada abaixo da rede interativa.
  const brainArt = new Image();
  let brainArtReady = false;
  brainArt.onload = () => { brainArtReady = true; refresh(); };
  brainArt.onerror = () => { brainArtReady = false; refresh(); };
  brainArt.src = new URL('./brain-holographic.webp?v=20261218-hologram',import.meta.url).href;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const lowPower = (navigator.hardwareConcurrency || 4) <= 4;
  const positions = new Map();
  const nodeById = new Map(catalog.nodes.map(node => [node.id,node]));
  const components = catalog.nodes.filter(node => node.level <= 5);
  const nodesByLevel = new Map();
  for (const node of components) {
    if (!nodesByLevel.has(node.level)) nodesByLevel.set(node.level,[]);
    nodesByLevel.get(node.level).push(node);
  }
  const region = ['mercado','comercio','corporativo','plataforma'];
  for (const [level, group] of nodesByLevel) {
    group.forEach((node,index) => {
      const theta = index * (TAU / group.length) - Math.PI / 2;
      const phi = index * 2.399963;
      const distance = [.04,.47,.76,.94,.69][level-1];
      const angle = level === 2 ? region.indexOf(node.id)*TAU/4 - .55 : theta;
      positions.set(node.id,[Math.cos(angle)*distance*1.28,Math.sin(angle)*distance*.74,level === 1 ? 0 : Math.sin(phi)*distance*.65]);
    });
  }
  const dust = Array.from({length:lowPower?78:155},(_,i) => [
    .5+.5*Math.sin(i*43.731+i*i), .5+.5*Math.sin(i*17.523+i*i*.3), 0.4 + ((i*11)%13)*.09
  ]);
  const folds = Array.from({length:lowPower?10:16},(_,i) => {
    const base = -.85+i*(1.7/(lowPower?9:15));
    return [-1,1].map(side => Array.from({length:85},(_,j) => {
      const angle = j/84*TAU;
      const z = base + .044*Math.sin(angle*8+i*.66) + .039*Math.sin(angle*13+i*.4);
      const cross = Math.sqrt(Math.max(0,1-z*z));
      const bulge = 1+.07*Math.sin(angle*5+i*.51)+.035*Math.cos(angle*11);
      return [side*(.09+cross*(.18+.69*Math.abs(Math.cos(angle)))*bulge),cross*Math.sin(angle)*.65*bulge,z*.62];
    }));
  }).flat();
  const rings = [1.02,1.17].map(size => Array.from({length:85},(_,i) => [
    Math.cos(i/84*TAU)*size*1.28,Math.sin(i/84*TAU)*size*.57,0
  ]));
  const cranium = new Path2D('M0-76 C-37-76-57-55-59-24 C-61-6-56 6-46 15 L-38 20 L-35 32 Q-28 37-24 38 L-22 49 Q-21 61-13 66 Q0 72 13 66 Q21 61 22 49 L24 38 Q28 37 35 32 L38 20 L46 15 C56 6 61-6 59-24 C57-55 37-76 0-76 Z');
  const orbits = new Path2D('M-11-13 C-21-23-43-24-46-12 C-49 0-40 13-28 11 C-18 10-12 1-11-13 Z M11-13 C21-23 43-24 46-12 C49 0 40 13 28 11 C18 10 12 1 11-13 Z M0 5 Q-7 11-10 23 Q-8 29-3 25 L0 22 L3 25 Q8 29 10 23 Q7 11 0 5 Z');
  const structure = new Path2D('M-53-24 Q-41-36-23-31 Q-13-29-5-23 M53-24 Q41-36 23-31 Q13-29 5-23 M-52 6 Q-36 13-29 23 L-22 31 M52 6 Q36 13 29 23 L22 31 M-24 37 Q0 43 24 37 M-22 49 Q0 55 22 49 M-17 40 L-16 51 M-10 41 L-9 53 M-3 42 L-3 53 M3 42 L3 53 M10 41 L9 53 M17 40 L16 51 M-39-53 Q0-69 39-53 M-44-43 Q-23-52-4-48 M44-43 Q23-52 4-48');
  const grid = [];
  for (let lat=-60;lat<=60;lat+=30) grid.push(Array.from({length:73},(_,i)=>surface(rad(lat),rad(i*5-180))));
  for (let lon=-180;lon<180;lon+=30) grid.push(Array.from({length:37},(_,i)=>surface(rad(i*5-90),rad(lon))));
  const placePoints = places.map(place => ({...place,point:surface(rad(place.lat),rad(place.lon),1.005)}));
  let coast = [];
  let routes = [];
  let mode = 'brain';
  let selected = 'brain';
  let flat = motion.matches;
  let zoom = 1;
  let yaw = -.15;
  let pitch = -.16;
  let visible = true;
  let frame = 0;
  let hit = [];
  let pointer;
  let lastDraw = -Infinity;
  const reduced = () => flat || motion.matches;

  function project(point, center, scale) {
    const [x,y,z] = point;
    const a = flat && mode === 'brain' ? 0 : yaw;
    const b = flat && mode === 'brain' ? 0 : pitch;
    const px = x*Math.cos(a)+z*Math.sin(a);
    const pz = -x*Math.sin(a)+z*Math.cos(a);
    const py = y*Math.cos(b)-pz*Math.sin(b);
    const depth = y*Math.sin(b)+pz*Math.cos(b);
    const perspective = flat || mode === 'world' ? 1 : 3.7/(3.7-depth);
    return [center[0]+px*scale*perspective,center[1]+py*scale*perspective,depth];
  }

  function line(points, color, width = 1, front = false) {
    ctx.beginPath();
    let pen = false;
    for (const [x,y,z] of points) {
      if (front && z < 0) {pen=false;continue;}
      pen ? ctx.lineTo(x,y) : ctx.moveTo(x,y);
      pen = true;
    }
    ctx.strokeStyle=color;
    ctx.lineWidth=width;
    ctx.stroke();
  }

  function dot(x,y,radius,color) {
    ctx.beginPath();
    ctx.arc(x,y,radius,0,TAU);
    ctx.fillStyle=color;
    ctx.fill();
  }

  function label(text,x,y,color = '#f6dfac') {
    ctx.font='600 12px system-ui';
    ctx.lineWidth=4;
    ctx.strokeStyle='#100914';
    ctx.strokeText(text,x+9,y-8);
    ctx.fillStyle=color;
    ctx.fillText(text,x+9,y-8);
  }

  function drawSkull(center,scale) {
    const [x,y]=project([0,0,.1],center,scale);
    const size=scale*.0123;
    ctx.save();
    ctx.translate(x,y+scale*.015);
    ctx.scale(size,size);
    const glass=ctx.createRadialGradient(0,-14,9,0,-5,73);
    glass.addColorStop(0,'#bca7bb09');
    glass.addColorStop(.64,'#b5a6c320');
    glass.addColorStop(1,'#f6d6a138');
    ctx.fillStyle=glass;
    ctx.fill(cranium);
    ctx.strokeStyle='#f7dcb078';
    ctx.lineWidth=1.25;
    ctx.stroke(cranium);
    ctx.fillStyle='#110c1963';
    ctx.fill(orbits);
    ctx.strokeStyle='#d0b9ba7a';
    ctx.stroke(orbits);
    ctx.lineWidth=.8;
    ctx.strokeStyle='#d8c5b16f';
    ctx.stroke(structure);
    ctx.restore();
  }

  function drawBrain(time,center,scale) {
    const pulse = reduced() ? 1 : 1+.1*Math.sin(time/650);
    if (brainArtReady) {
      const ratio = brainArt.naturalWidth / brainArt.naturalHeight;
      const width = Math.min(scale * 4.2, canvas.clientWidth * .94 * zoom, canvas.clientHeight * .88 * ratio * zoom);
      const height = width / ratio;
      ctx.save();
      ctx.globalAlpha = reduced() ? .66 : .66 + .045 * Math.sin(time / 1100);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(brainArt,center[0]-width/2,center[1]-height/2,width,height);
      ctx.restore();
    }
    for (const [index,ring] of rings.entries()) {
      line(ring.map(point=>project(point,center,scale)),index?'#d4af3766':'#f0bc7599',index?.9:1.3);
    }
    // O desenho anterior serve somente como fallback se o recurso não carregar.
    if (!brainArtReady) {
    for (const [index,fold] of folds.entries()) {
      const shade = index < folds.length/2 ? '#de619fc5' : '#f3bf71d0';
      const projectedFold=fold.map(point=>project(point,center,scale));
      if (!lowPower) line(projectedFold,index < folds.length/2 ? '#8b346c38':'#dc973542',3.9);
      line(projectedFold,shade,1.32);
    }
    drawSkull(center,scale);
    }
    const projected = new Map([...positions].map(([id,point])=>[id,project(point,center,scale)]));
    const related = new Set();
    for (const edge of catalog.edges) {
      const a = projected.get(edge.from);
      const b = projected.get(edge.to);
      if (!a || !b) continue;
      const highlight = edge.from===selected || edge.to===selected;
      if (highlight) {related.add(edge.from);related.add(edge.to);}
      line([a,b],highlight?'#f6ce84aa':edge.type==='agrupamento'?'#be729850':'#a77bab30',highlight?1.35:.74);
      const info = nodeById.get(edge.from);
      if (edge.type==='agrupamento' || (!highlight && (reduced() || status(info?.probe)!=='running'))) continue;
      const angle = Math.atan2(b[1]-a[1],b[0]-a[0]);
      const fraction = reduced()? .65 : ((time/2100+Math.abs(a[0])*.007)%1);
      const x = a[0]+(b[0]-a[0])*fraction;
      const y = a[1]+(b[1]-a[1])*fraction;
      line([[x-6*Math.cos(angle-.46),y-6*Math.sin(angle-.46)],[x,y],[x-6*Math.cos(angle+.46),y-6*Math.sin(angle+.46)]],'#ffdf99',1.4);
    }
    const points = components.map(node=>({ ...node,point:projected.get(node.id) })).sort((a,b)=>a.point[2]-b.point[2]);
    for (const node of points) {
      const [x,y] = node.point;
      const isSelected = node.id===selected;
      const color = node.probe?colors[status(node.probe)]:'#f7c782';
      const radius = node.level === 1 ? 5.5*pulse : node.level === 2 ? 5.6 : 3.5;
      if (isSelected || node.level<=2 || status(node.probe)==='running') {
        const glow=ctx.createRadialGradient(x,y,0,x,y,radius*4.6);
        glow.addColorStop(0,color+(node.level===1?'72':'b0'));
        glow.addColorStop(1,color+'00');
        dot(x,y,radius*4.6,glow);
      }
      dot(x,y,radius+(isSelected?2:0),color);
      if (isSelected || (node.level===2 && selected==='brain')) label(node.name,x,y);
    }
    hit=points.map(node=>({id:node.id,point:node.point}));
  }

  function drawWorld(time,center,scale) {
    const equirectangular = ([lat,lon])=>[center[0]+lon/Math.PI*scale*1.65,center[1]+lat/Math.PI*scale*1.24,1];
    if (flat) {
      for (const shape of coast) line(shape.map(equirectangular),'#9b735d',.9);
      hit=placePoints.map(place=>({id:place.id,point:equirectangular([-rad(place.lat),rad(place.lon)])}));
    } else {
      const ocean=ctx.createRadialGradient(center[0]-scale*.3,center[1]-scale*.3,0,...center,scale);
      ocean.addColorStop(0,'#25263c');ocean.addColorStop(.78,'#15182c');ocean.addColorStop(1,'#292039');
      dot(...center,scale+2,'#9b735d');
      dot(...center,scale,ocean);
      for (const shape of grid) line(shape.map(point=>project(point,center,scale)),'#a2a5c42b',.75,true);
      for (const shape of coast) line(shape.map(([lat,lon])=>project(surface(-lat,lon),center,scale)),'#c39a758e',.92,true);
      hit=placePoints.map(place=>({id:place.id,point:project(place.point,center,scale)})).filter(({point})=>point[2]>=0);
    }
    for (const route of routes) {
      const points=route.points.map(point=>{
        if (!flat) return project(point,center,scale);
        return equirectangular([Math.atan2(point[1],Math.hypot(point[0],point[2])),Math.atan2(point[0],point[2])]);
      });
      if (flat) {
        // A descontinuidade de longitude é uma quebra no mapa plano.
        let piece=[];
        for (const point of points) {
          if (piece.length && Math.abs(point[0]-piece.at(-1)[0])>scale) {line(piece,'#e4a75f8c',1.3);piece=[];}
          piece.push(point);
        }
        line(piece,'#e4a75f8c',1.3);
      } else line(points,'#e4a75fa6',1.35,true);
      const step = reduced() ? 34 : (Math.floor(time/54)+route.offset)%points.length;
      const [x,y,z]=points[step];
      if (z>=0) dot(x,y,2.5,'#ffe4a2');
    }
    for (const item of hit) {
      const [x,y]=item.point;
      dot(x,y,item.id===selected?8:5,'#f1bf68');
      if (item.id===selected) label(places.find(place=>place.id===item.id).name,x,y);
    }
  }

  function draw(time) {
    frame=0;
    if (!visible || canvas.offsetParent === null) return;
    if (!reduced()) frame=requestAnimationFrame(draw);
    if (!reduced() && time-lastDraw<32) return;
    lastDraw=time;
    const width=canvas.clientWidth;
    const height=canvas.clientHeight;
    if (!width || !height) return;
    const dpr=Math.min(devicePixelRatio || 1,lowPower?1.25:1.8);
    const pixelWidth=Math.round(width*dpr);
    const pixelHeight=Math.round(height*dpr);
    if (canvas.width!==pixelWidth || canvas.height!==pixelHeight) {canvas.width=pixelWidth;canvas.height=pixelHeight;}
    ctx.setTransform(dpr,0,0,dpr,0,0);
    ctx.clearRect(0,0,width,height);
    for (const [x,y,r] of dust) dot(x*width,y*height,r,'#d4ad9b52');
    const center=[width*.5,height*.50];
    const scale=Math.min(width*(mode==='world' && flat ? .27 : .326),height*.34)*zoom;
    mode==='world' ? drawWorld(time,center,scale) : drawBrain(time,center,scale);
  }

  function refresh() {
    if (!frame) frame=requestAnimationFrame(draw);
  }

  canvas.addEventListener('pointerdown', event => {
    pointer={id:event.pointerId,x:event.offsetX,y:event.offsetY,moved:0};
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', event => {
    if (pointer?.id!==event.pointerId) return;
    const dx=event.offsetX-pointer.x;
    const dy=event.offsetY-pointer.y;
    pointer={id:event.pointerId,x:event.offsetX,y:event.offsetY,moved:pointer.moved+Math.hypot(dx,dy)};
    yaw+=dx*.008;pitch+=dy*.008;refresh();
  });
  canvas.addEventListener('pointercancel',()=>{pointer=null;});
  canvas.addEventListener('pointerup', event => {
    if (pointer?.id!==event.pointerId) return;
    if (pointer.moved<7) {
      const match=hit.map(item=>({...item,distance:Math.hypot(item.point[0]-event.offsetX,item.point[1]-event.offsetY)}))
        .filter(item=>item.distance<=19).sort((a,b)=>a.distance-b.distance)[0];
      if (match) choose(match.id);
    }
    pointer=null;
  });
  new ResizeObserver(refresh).observe(canvas);
  new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;if(visible)refresh();}).observe(canvas);
  motion.addEventListener('change',refresh);
  fetch(new URL('./ne_110m_land.geojson',import.meta.url)).then(response=>response.json()).then(data=>{
    coast=data.features.flatMap(({geometry})=>geometry.type==='Polygon'?geometry.coordinates:geometry.coordinates.flat())
      .map(shape=>shape.filter((_,i)=>i%2===0 || i===shape.length-1).map(([lon,lat])=>[-rad(lat),rad(lon)]));
    refresh();
  }).catch(()=>{});
  refresh();
  return {
    mode(next){mode=next;yaw=next==='world'?.75:-.15;pitch=-.16;zoom=1;refresh();},
    select(id){
      selected=id;
      if (mode==='world') {
        const place=places.find(item=>item.id===id);
        if (place) {yaw=-rad(place.lon);pitch=-rad(place.lat);}
      }
      refresh();
    },
    flat(value){flat=value;refresh();},
    turn(amount){yaw+=amount;refresh();},
    scale(amount){zoom=Math.max(.65,Math.min(1.7,zoom+amount));refresh();},
    reset(){yaw=mode==='world'?.75:-.15;pitch=-.16;zoom=1;refresh();},
    refresh,
    trade(rows){
      const end=surface(rad(brazil[0]),rad(brazil[1]));
      routes=rows.slice(0,6).map(({country},index)=>{
        const [lat,lon]=tradeCountries[country];
        const start=surface(rad(lat),rad(lon));
        const angle=Math.acos(Math.max(-1,Math.min(1,start.reduce((sum,value,i)=>sum+value*end[i],0))));
        const denominator=Math.sin(angle);
        const points=Array.from({length:50},(_,i)=>{
          const fraction=i/49;
          const altitude=1+Math.sin(Math.PI*fraction)*.21;
          return start.map((value,axis)=>altitude*(Math.sin((1-fraction)*angle)*value+Math.sin(fraction*angle)*end[axis])/denominator);
        });
        return {offset:index*8,points};
      });
      refresh();
    }
  };
}
