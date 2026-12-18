import {brazil,tradeCountries} from './catalog.mjs';

const TAU = Math.PI * 2;
// Dimensões da arte original. A geometria da rede compartilha a mesma transformação.
const HUD_RATIO = 1218 / 860;
// Hierarquia visual baseada na classificação real do catálogo: núcleo, áreas, módulos, serviços e fontes.
const starRadiusByLevel = Object.freeze({1:13,2:8,3:5.5,4:3.8,5:2.6});
const colors = {operational:'#71e0a6',stale:'#f0c446',failed:'#ff7490',running:'#72bcff',maintenance:'#c7a1ff',unknown:'#a3a0a9'};
const rad = degrees => degrees * Math.PI / 180;
const surface = (lat,lon,radius = 1) => [Math.cos(lat)*Math.sin(lon)*radius,-Math.sin(lat)*radius,Math.cos(lat)*Math.cos(lon)*radius];

export function mountScene(canvas, catalog, places, choose, status) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return {mode(){},select(){},flat(){},turn(){},scale(){},reset(){},refresh(){},trade(){}};
  // Arte HUD desenhada no mesmo canvas da rede, não como fundo CSS independente.
  const stage = canvas.closest('.stage');
  stage?.classList.add('network-clear');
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
  const sector = new Map(region.map((id,i)=>[id,[-135,135,45,-45][i]*Math.PI/180]));
  const downstream = new Map();
  for (const {from,to} of catalog.edges) {
    if (!downstream.has(from)) downstream.set(from,[]);
    downstream.get(from).push(to);
  }
  // Segue as dependências verificadas até a área consumidora, inclusive por rotinas de atualização.
  function areaOf(node) {
    if (sector.has(node.area)) return node.area;
    if (sector.has(node.id)) return node.id;
    const visited=new Set([node.id]),queue=[node.id];
    for(const id of queue) {
      const target=nodeById.get(id);
      if (sector.has(target?.area)) return target.area;
      for(const next of downstream.get(id)??[]) {
        if(next==='brain'||visited.has(next)) continue;
        visited.add(next);queue.push(next);
      }
    }
    return 'plataforma'; // Infraestrutura transversal, sem área consumidora identificada.
  }
  for (const [level,group] of nodesByLevel) {
    if(level===1){for(const node of group)positions.set(node.id,[0,0,0]);continue;}
    const radius=({2:.34,3:.52,4:.69,5:.88})[level];
    for(const id of region) {
      const members=group.filter(node=>areaOf(node)===id);
      members.forEach((node,i)=>{
        const theta=sector.get(id)+(members.length===1?0:(i/(members.length-1)-.5)*rad(79));
        // Pequeno escalonamento mantém pontos vizinhos distintos em setores densos.
        const r=radius+(members.length>=6?(i%2===0?-.028:.028):0);
        positions.set(node.id,[Math.cos(theta)*r,Math.sin(theta)*r,level]);
      });
    }
  }
  const hud=new Image();
  let hudReady=false;
  hud.onload=()=>{hudReady=true;refresh();};
  hud.src=new URL('./hud-blue-transparent.webp?v=20261218-hud-alpha',import.meta.url).href;
  const nebula=new Image();
  let nebulaReady=false;
  nebula.onload=()=>{nebulaReady=true;refresh();};
  nebula.src=new URL('./hud-nebula.webp?v=20261218-nebula',import.meta.url).href;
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
  let zoomTarget = 1;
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

  const hudAngle=()=>flat?0:yaw+.15;
  function project(point, center, scale) {
    const [x,y,z] = point;
    if(mode==='brain') {
      const a=hudAngle(),c=Math.cos(a),s=Math.sin(a);
      return [center[0]+(x*c-y*s)*scale,center[1]+(x*s+y*c)*scale,z];
    }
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

  // Rótulos do universo: contraste alto e posicionamento anticolisão.
  function cosmicLabel(text,x,y,priority,placed,avoid) {
    const w=canvas.clientWidth,h=canvas.clientHeight;
    const px=9,py=5,font=priority?15:13;
    ctx.save();
    ctx.font=`700 ${font}px system-ui`;
    let caption=text;
    const maxTextWidth=Math.max(36,Math.min(240,w-2*px-12));
    if(ctx.measureText(caption).width>maxTextWidth){
      while(caption.length>1&&ctx.measureText(caption+'…').width>maxTextWidth) caption=caption.slice(0,-1);
      caption+='…';
    }
    const width=Math.ceil(ctx.measureText(caption).width)+2*px,height=font+2*py+2;
    const offset=priority?17:12;
    const candidates=[
      [x+offset,y-height-5],[x-width-offset,y-height-5],
      [x+offset,y+6],[x-width-offset,y+6],
      [x-width/2,y-height-offset],[x-width/2,y+offset],
      [x+offset,y-height/2],[x-width-offset,y-height/2],
      [x+offset+12,y-height-22],[x-width-offset-12,y+18]
    ].map(([a,b])=>({x:Math.max(4,Math.min(w-width-4,a)),y:Math.max(4,Math.min(h-height-4,b)),width,height}));
    const overlaps=(a,b)=>a.x<b.x+b.width+4&&a.x+a.width+4>b.x&&a.y<b.y+b.height+4&&a.y+a.height+4>b.y;
    const coversPoint=(b,p)=>Math.abs(p[0]-x)+Math.abs(p[1]-y)>2&&p[0]>b.x-6&&p[0]<b.x+b.width+6&&p[1]>b.y-6&&p[1]<b.y+b.height+6;
    const score=b=>placed.filter(a=>overlaps(a,b)).length*100+avoid.filter(p=>coversPoint(b,p)).length*8;
    const box=candidates.reduce((best,b)=>score(b)<score(best)?b:best,candidates[0]);
    placed.push(box);
    ctx.beginPath();
    if(typeof ctx.roundRect==='function')ctx.roundRect(box.x,box.y,width,height,6);
    else ctx.rect(box.x,box.y,width,height);
    ctx.fillStyle=priority?'#07192aef':'#07131ded';
    ctx.fill();
    ctx.lineWidth=priority?1.5:1;
    ctx.strokeStyle=priority?'#60caffcb':'#579bce80';
    ctx.stroke();
    ctx.textBaseline='middle';
    ctx.fillStyle='#f3faff';
    ctx.fillText(caption,box.x+px,box.y+height/2+.5);
    ctx.restore();
  }

  function nearestPoint(x,y,points=hit) {
    let nearest=null,best=Infinity;
    for (const item of points) {
      const distance=Math.hypot(item.point[0]-x,item.point[1]-y);
      const limit=item.level===1?28:19;
      if (distance<=limit && distance<=best) { nearest=item;best=distance; }
    }
    return nearest;
  }

  function setHovered(id) {
    if (hovered===id) return;
    hovered=id;
    canvas.classList.toggle('star-hover',Boolean(id));
  }

  function drawStar(x,y,radius,color,emphasis,statusColor) {
    if(emphasis) {
      const glowRadius=radius*3.7;
      const glow=ctx.createRadialGradient(x,y,0,x,y,glowRadius);
      glow.addColorStop(0,'#b7effff0');
      glow.addColorStop(.24,color+'aa');
      glow.addColorStop(1,color+'00');
      dot(x,y,glowRadius,glow);
    } else dot(x,y,radius*2.45,color+'58');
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
    dot(0,0,radius*.5,'#edfaff');
    if(statusColor) {
      ctx.beginPath();
      ctx.arc(0,0,radius*1.72,0,TAU);
      ctx.lineWidth=.9;
      ctx.strokeStyle=statusColor+'b0';
      ctx.stroke();
    }
    ctx.restore();
  }

  // Raios decorativos restritos à órbita externa. Não integram o catálogo nem a área de clique.
  function drawOuterLightning(time,scale) {
    const at=(angle,radius)=>[Math.cos(angle)*radius*scale,Math.sin(angle)*radius*scale];
    for(let i=0;i<6;i++){
      const theta=rad(13+i*60);
      const sign=i%2===0?1:-1;
      const points=[
        at(theta-.13*sign,.79),
        at(theta-.06*sign,.86),
        at(theta-.105*sign,.91),
        at(theta+.015*sign,.98),
        at(theta-.025*sign,1.02),
        at(theta+.11*sign,1.12)
      ];
      // Variação lenta e contínua, sem flashes.
      const intensity=reduced()?.75:.72+.28*Math.sin(time/(1050+i*137)+i*1.8);
      ctx.globalAlpha=.12*intensity;
      line(points,'#3a84ec',5);
      ctx.globalAlpha=.4*intensity;
      line(points,'#78caff',1.25);
      const branch=[points[2],at(theta-.19*sign,.98),at(theta-.17*sign,1.045)];
      ctx.globalAlpha=.24*intensity;
      line(branch,'#9edbff',.85);
    }
  }

  function drawHud(time,center,scale) {
    if(!hudReady)return;
    ctx.save();
    ctx.translate(...center);ctx.rotate(hudAngle());
    const h=scale*2,w=h*HUD_RATIO;
    if(nebulaReady){
      // Duas camadas cruzadas de névoa alfa envolvem todos os lados, sem preencher o centro.
      ctx.globalAlpha=.27;
      ctx.drawImage(nebula,-w*.55,-h*.55,w*1.10,h*1.10);
      ctx.save();
      ctx.rotate(Math.PI/2);
      ctx.globalAlpha=.24;
      ctx.drawImage(nebula,-w*.47,-h*.47,w*.94,h*.94);
      ctx.restore();
    }
    drawOuterLightning(time,scale);
    // A arte HUD aprovada e o contraste do grafo não foram alterados.
    ctx.globalAlpha=.68;
    ctx.drawImage(hud,-w/2,-h/2,w,h);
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
      line([a,b],highlight?'#81d6ffdf':edge.type==='agrupamento'?'#4ca3e075':'#457da144',highlight?1.6:.74);
      const info = nodeById.get(edge.from);
      if (edge.type==='agrupamento' || (!highlight && (reduced() || status(info?.probe)!=='running'))) continue;
      const angle = Math.atan2(b[1]-a[1],b[0]-a[0]);
      const fraction = reduced()? .65 : ((time/2100+Math.abs(a[0])*.007)%1);
      const x = a[0]+(b[0]-a[0])*fraction;
      const y = a[1]+(b[1]-a[1])*fraction;
      line([[x-6*Math.cos(angle-.46),y-6*Math.sin(angle-.46)],[x,y],[x-6*Math.cos(angle+.46),y-6*Math.sin(angle+.46)]],'#b7eaff',1.4);
    }
    const starred = points.filter(node=>node.id!==hovered);
    if (hovered) starred.push(points.find(node=>node.id===hovered));
    for (const node of starred) {
      if (!node) continue;
      const [x,y] = node.point;
      const isSelected = node.id===selected;
      const isHovered = node.id===hovered;
      const state = node.probe ? status(node.probe) : null;
      // As estrelas são azuis; o anel fino conserva a indicação de status real.
      const color = isHovered?'#8cddff':isSelected?'#70d4ff':'#4caaff';
      const statusColor=node.probe?(colors[state]??colors.unknown):null;
      const target = isHovered ? (node.level===1?1.48:2.15) : 1;
      const previous=hoverScales.get(node.id)??1;
      const grow = reduced() ? target : previous+(target-previous)*.24;
      hoverScales.set(node.id,Math.abs(grow-target)<.015?target:grow);
      const baseRadius=starRadiusByLevel[node.level]??starRadiusByLevel[5];
      const responsiveScale=Math.max(.75,Math.min(1,canvas.clientWidth/620));
      // Mesmo com hover, um ponto periférico não ultrapassa a dimensão do núcleo central.
      const radius=(node.level===1 ? baseRadius*pulse*grow : Math.min(baseRadius*grow,starRadiusByLevel[1]*.84))*responsiveScale;
      drawStar(x,y,radius,color,isSelected||isHovered||node.level<=2||state==='running',statusColor);
    }
    const placed=[];
    const labeled=points.filter(node=>node.id===hovered || node.id===selected || (node.level===2 && selected==='brain'));
    const priority=node=>node.id===hovered?3:node.id===selected?2:1;
    labeled.sort((a,b)=>priority(b)-priority(a));
    const avoid=labeled.map(node=>node.point);
    for(const node of labeled)cosmicLabel(node.name,node.point[0],node.point[1],priority(node)>1,placed,avoid);
    hit=points.map(node=>({id:node.id,point:node.point,level:node.level}));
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
    if (mode==='world') for (const [x,y,r] of dust) dot(x*width,y*height,r,'#d4ad9b52');
    const center=[width*.5,height*.50];
    zoom=reduced()?zoomTarget:zoom+(zoomTarget-zoom)*.2;
    if(Math.abs(zoomTarget-zoom)<.002)zoom=zoomTarget;
    const scale=mode==='brain'?Math.min(width/HUD_RATIO,height)*.5*zoom:Math.min(width*(flat?.27:.326),height*.34)*zoom;
    if(mode==='world')drawWorld(time,center,scale);
    else {drawHud(time,center,scale);drawBrain(time,center,scale);}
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
    if(mode==='brain') {if(!flat)yaw+=dx*.008;}
    else {yaw+=dx*.008;pitch+=dy*.008;}
    refresh();
  });
  canvas.addEventListener('wheel',event=>{
    if(mode!=='brain'||(!event.ctrlKey&&!event.metaKey))return;
    event.preventDefault();
    zoomTarget=Math.max(.65,Math.min(1.7,zoomTarget-event.deltaY*.0015));refresh();
  },{passive:false});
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
    mode(next){mode=next;stage?.classList.toggle('network-clear',next==='brain');hoverPoint=null;setHovered(null);hoverScales.clear();yaw=next==='world'?.75:-.15;pitch=-.16;zoom=zoomTarget=1;refresh();},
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
    scale(amount){zoomTarget=Math.max(.65,Math.min(1.7,zoomTarget+amount));refresh();},
    reset(){yaw=mode==='world'?.75:-.15;pitch=-.16;zoom=zoomTarget=1;refresh();},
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
