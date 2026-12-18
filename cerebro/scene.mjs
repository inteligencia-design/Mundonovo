import {brazil,tradeCountries} from './catalog.mjs';

const TAU = Math.PI * 2;
const colors = {operational:'#71e0a6',stale:'#f0c446',failed:'#ff7490',running:'#72bcff',maintenance:'#c7a1ff',unknown:'#a3a0a9'};
const rad = degrees => degrees * Math.PI / 180;
const surface = (lat,lon,radius = 1) => [Math.cos(lat)*Math.sin(lon)*radius,-Math.sin(lat)*radius,Math.cos(lat)*Math.cos(lon)*radius];

export function mountScene(canvas, catalog, places, choose, status) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return {mode(){},select(){},flat(){},turn(){},scale(){},reset(){},refresh(){},trade(){}};
  // Céu profundo original: camada de fundo a 50%, sem interferir nos pontos clicáveis.
  const universeArt = new Image();
  let universeArtReady = false;
  universeArt.onload = () => { universeArtReady = true; refresh(); };
  universeArt.onerror = () => { universeArtReady = false; refresh(); };
  universeArt.src = new URL('./universe-deep-space.webp?v=20261218-universe',import.meta.url).href;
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
  let hoverPoint = null;
  let hovered = null;
  const hoverScales = new Map();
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

  function drawUniverseBackground(width,height) {
    if (!universeArtReady) return;
    const cover = Math.max(width / universeArt.naturalWidth, height / universeArt.naturalHeight);
    const w = universeArt.naturalWidth * cover;
    const h = universeArt.naturalHeight * cover;
    ctx.save();
    ctx.globalAlpha = .5;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(universeArt,(width-w)/2,(height-h)/2,w,h);
    ctx.restore();
  }

  function nearestPoint(x,y,points=hit) {
    let nearest=null,best=19;
    for (const item of points) {
      const distance=Math.hypot(item.point[0]-x,item.point[1]-y);
      if (distance<=best) { nearest=item;best=distance; }
    }
    return nearest;
  }

  function setHovered(id) {
    if (hovered===id) return;
    hovered=id;
    canvas.classList.toggle('star-hover',Boolean(id));
  }

  function drawStar(x,y,radius,color,emphasis) {
    if(emphasis) {
      const glowRadius=radius*4.8;
      const glow=ctx.createRadialGradient(x,y,0,x,y,glowRadius);
      glow.addColorStop(0,color+'d9');
      glow.addColorStop(.24,color+'85');
      glow.addColorStop(1,color+'00');
      dot(x,y,glowRadius,glow);
    } else dot(x,y,radius*2,color+'35');
    ctx.save();
    ctx.translate(x,y);
    ctx.beginPath();
    for(let i=0;i<8;i++){
      const a=i*Math.PI/4-Math.PI/2;
      const r=i%2===0 ? radius*(i%4===0?1.8:1.3) : radius*.34;
      const px=Math.cos(a)*r,py=Math.sin(a)*r;
      i===0?ctx.moveTo(px,py):ctx.lineTo(px,py);
    }
    ctx.closePath();
    ctx.fillStyle=color;
    ctx.fill();
    dot(0,0,radius*.46,'#fff9e6');
    ctx.restore();
  }

  function drawBrain(time,center,scale) {
    const pulse = reduced() ? 1 : 1+.08*Math.sin(time/650);
    const projected = new Map([...positions].map(([id,point])=>[id,project(point,center,scale)]));
    const points = components.map(node=>({ ...node,point:projected.get(node.id) })).sort((a,b)=>a.point[2]-b.point[2]);
    if (hoverPoint && !pointer) setHovered(nearestPoint(hoverPoint.x,hoverPoint.y,points)?.id??null);
    else setHovered(null);
    const related = new Set();
    for (const edge of catalog.edges) {
      const a = projected.get(edge.from);
      const b = projected.get(edge.to);
      if (!a || !b) continue;
      const highlight = edge.from===selected || edge.to===selected || edge.from===hovered || edge.to===hovered;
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
    const starred = points.filter(node=>node.id!==hovered);
    if (hovered) starred.push(points.find(node=>node.id===hovered));
    for (const node of starred) {
      if (!node) continue;
      const [x,y] = node.point;
      const isSelected = node.id===selected;
      const isHovered = node.id===hovered;
      const state = node.probe ? status(node.probe) : null;
      // O brilho dourado/branco é decorativo; o halo mantém a cor de status real.
      const color = node.probe ? (colors[state]??colors.unknown) : '#f6cc83';
      const target = isHovered ? 1.65 : 1;
      const previous=hoverScales.get(node.id)??1;
      const grow = reduced() ? target : previous+(target-previous)*.24;
      hoverScales.set(node.id,Math.abs(grow-target)<.015?target:grow);
      const radius = (node.level===1?6*pulse:node.level===2?5.4:3.1)*grow+(isSelected?1.6:0);
      drawStar(x,y,radius,color,isSelected||isHovered||node.level<=2||state==='running');
    }
    for(const node of points) {
      if(node.id===hovered) continue;
      if(node.id===selected || (node.level===2 && selected==='brain')) label(node.name,node.point[0],node.point[1]);
    }
    const active = points.find(node=>node.id===hovered);
    if(active) label(active.name,active.point[0],active.point[1],'#fff3d1');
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
    if (mode==='brain') drawUniverseBackground(width,height);
    for (const [x,y,r] of dust) dot(x*width,y*height,r,'#d4ad9b52');
    const center=[width*.5,height*.50];
    const scale=Math.min(width*(mode==='world' && flat ? .27 : .326),height*.34)*zoom;
    mode==='world' ? drawWorld(time,center,scale) : drawBrain(time,center,scale);
  }

  function refresh() {
    if (!frame) frame=requestAnimationFrame(draw);
  }

  canvas.addEventListener('pointerdown', event => {
    hoverPoint=null;setHovered(null);
    pointer={id:event.pointerId,x:event.offsetX,y:event.offsetY,moved:0};
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', event => {
    if (!pointer) {
      if (mode==='brain' && event.pointerType!=='touch') {
        hoverPoint={x:event.offsetX,y:event.offsetY};
        setHovered(nearestPoint(hoverPoint.x,hoverPoint.y)?.id??null);
        refresh();
      }
      return;
    }
    if (pointer.id!==event.pointerId) return;
    const dx=event.offsetX-pointer.x;
    const dy=event.offsetY-pointer.y;
    pointer={id:event.pointerId,x:event.offsetX,y:event.offsetY,moved:pointer.moved+Math.hypot(dx,dy)};
    yaw+=dx*.008;pitch+=dy*.008;refresh();
  });
  canvas.addEventListener('pointerleave',()=>{hoverPoint=null;setHovered(null);refresh();});
  canvas.addEventListener('pointercancel',()=>{pointer=null;hoverPoint=null;setHovered(null);refresh();});
  canvas.addEventListener('pointerup', event => {
    if (pointer?.id!==event.pointerId) return;
    if (pointer.moved<7) {
      const match=nearestPoint(event.offsetX,event.offsetY);
      if (match) choose(match.id);
    }
    pointer=null;
    if(mode==='brain' && event.pointerType!=='touch') hoverPoint={x:event.offsetX,y:event.offsetY};
    refresh();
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
    mode(next){mode=next;hoverPoint=null;setHovered(null);hoverScales.clear();yaw=next==='world'?.75:-.15;pitch=-.16;zoom=1;refresh();},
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
