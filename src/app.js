'use strict';
const $ = id => document.getElementById(id);
const original = JSON.parse($('assets').textContent);
const still = original.images;
const film = $('clip-data').textContent.trim();
const stage = $('stage'), world = $('world'), wires = $('wires');
const svgns='http://www.w3.org/2000/svg';
const colors=['#8fcdbd','#e3bd83','#a0bdf0','#cbaae7','#afcb92'];
const branches=['Référence','Décor','Image','Mouvement','Sortie'];
const starts=[['Sources',70,0],['Études',470,0],['Composition',899,1],['Mise en scène',1334,3],['Animation',1765,2],['Sortie du plan',2140,4]];
const storageKey='la-berge.graphe.v1:'+location.pathname;
const originalGraph={nodes:original.nodes,edges:original.edges};
const copy = obj => JSON.parse(JSON.stringify(obj));
let graph=copy(originalGraph), view={x:0,y:0,s:1}, selected=null, wireStart=null, gesture=null, flight=0, tourVideoStarted=false, movie=null, openTime=0;
let history=[],future=[], cardMap=new Map(), editor=null, notices=0, zoomFitted=true;
const pointers=new Map();
const player=$('player'), bigMovie=player.querySelector('video');
let mediaUrl=null;
function videoSource(){
  if(mediaUrl)return mediaUrl;
  const raw=atob(film.slice(film.indexOf(',')+1)), bytes=new Uint8Array(raw.length);
  for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
  mediaUrl=URL.createObjectURL(new Blob([bytes],{type:'video/mp4'}));
  return mediaUrl;
}
function valid(g){
  if(!g||!Array.isArray(g.nodes)||!Array.isArray(g.edges))return false;
  const ids=new Set();
  for(const n of g.nodes){
    if(!n||typeof n.id!=='string'||ids.has(n.id)||!Number.isInteger(n.group)||n.group<0||n.group>4||!['x','y','w','h'].every(k=>Number.isFinite(n[k]))||!['title','kind','note','asset'].every(k=>typeof n[k]==='string'))return false;
    ids.add(n.id);
  }
  return g.edges.every(e=>e&&ids.has(e.a)&&ids.has(e.b)&&e.a!==e.b);
}
try{const saved=JSON.parse(localStorage.getItem(storageKey));if(valid(saved))graph=saved;}catch(e){}
function msg(message,time=2400){clearTimeout(notices);$('notice').textContent=message;if(time)notices=setTimeout(()=>{$('notice').textContent='';},time);}
function persist(){try{localStorage.setItem(storageKey,JSON.stringify(graph));}catch(e){msg('Sauvegarde locale indisponible.');}}
function record(before){history.push(before);if(history.length>60)history.shift();future=[];persist();status();}
function undoRedo(back){
  const from=back?history:future,to=back?future:history;if(!from.length)return;
  stopTour();cancelWire();to.push(copy(graph));graph=from.pop();selected=null;renderAll();persist();
}
function icon(id){const s=document.createElementNS(svgns,'svg');s.setAttribute('class','icon');s.setAttribute('aria-hidden','true');const u=document.createElementNS(svgns,'use');u.setAttribute('href','#i-'+id);s.append(u);return s;}
document.querySelectorAll('[data-icon]').forEach(e=>e.prepend(icon(e.dataset.icon)));
function el(tag,cls,txt){const e=document.createElement(tag);if(cls)e.className=cls;if(txt!==undefined)e.textContent=txt;return e;}
function button(cls,name,iconName){const b=el('button',cls);b.type='button';b.title=name;b.setAttribute('aria-label',name);if(iconName)b.append(icon(iconName));return b;}
function thumb(key){const i=el('img');i.draggable=false;i.alt='';i.src=still[key];return i;}
for(let i=0;i<branches.length;i++){const span=el('span');span.style.setProperty('--c',colors[i]);span.append(el('i'),document.createTextNode(branches[i]));$('legend').append(span);$('groupfield').append(new Option(branches[i],String(i)));}
for(const [title,x,g] of starts){const h=el('div','group',title);h.style.left=x+'px';h.style.top='95px';h.style.setProperty('--c',colors[g]);world.appendChild(h);}
const getNode=id=>graph.nodes.find(n=>n.id===id);
function groupStyle(n,c){c.style.setProperty('--c',colors[n.group]);c.style.setProperty('--tint',colors[n.group]+'13');}
function coords(n,c){c.style.left=n.x+'px';c.style.top=n.y+'px';c.style.width=n.w+'px';c.style.height=n.h+'px';}
function makePreview(n,c){
  const key=n.asset;if(!key){c.append(el('div','empty'));return;}
  const p=el('div','preview '+key);
  if(key==='swatches'){p.classList.add('palette');['#71545f','#414f66','#efd698','#d8d5c9','#ad7850'].forEach(col=>{const b=el('b');b.style.background=col;p.append(b);});}
  else if(key==='strip'){['film01','film03','film05'].forEach(k=>p.append(thumb(k)));}
  else if(key==='track'){for(let i=0;i<4;i++)p.append(el('i'));}
  else if(key==='monitor'){
    const mini=el('video');movie=mini;mini.preload='metadata';mini.playsInline=true;mini.muted=true;mini.loop=true;mini.poster=still.river;mini.src=videoSource();p.append(mini);c.append(p);
    const bar=el('div','playbar');const b=button('','Lecture / pause','play'), scrub=el('input');b.className='mini-play';scrub.type='range';scrub.min=0;scrub.max=10;scrub.step='.01';scrub.value=0;scrub.setAttribute('aria-label','Position de lecture');const t=el('span','','0:00');const expand=button('','Agrandir le plan','expand');
    const toggle=()=>{if(mini.paused)mini.play().catch(()=>msg('Lecture indisponible.'));else mini.pause();};
    b.onclick=toggle;p.onclick=toggle;expand.onclick=()=>openPlayer();
    ['play','pause'].forEach(ev=>mini.addEventListener(ev,()=>b.replaceChildren(icon(mini.paused?'play':'pause'))));
    mini.onloadedmetadata=()=>{if(Number.isFinite(mini.duration))scrub.max=mini.duration;};
    mini.ontimeupdate=()=>{scrub.value=mini.currentTime;t.textContent='0:'+String(Math.floor(mini.currentTime)).padStart(2,'0');};
    scrub.oninput=()=>{if(mini.readyState)mini.currentTime=Number(scrub.value);};bar.append(b,scrub,t,expand);c.append(bar);return;
  }else if(still[key])p.append(thumb(key));
  c.append(p);
}
function makeCard(n){
  const c=el('article','node'+(n.id==='out'?' output':''));c.dataset.id=n.id;c.tabIndex=0;c.setAttribute('aria-label',n.title);groupStyle(n,c);coords(n,c);
  const head=el('div','nodehead'), im=['IMAGE','CADRE','CADRAGE'].includes(n.kind)?'image':['CLIP','SORTIE','MONTAGE'].includes(n.kind)?'film':'settings';
  const more=button('editnode','Propriétés du nœud');more.textContent='···';more.onclick=()=>openEditor(n.id);
  head.append(icon(im),el('span','',n.kind),more);c.append(head,el('h2','',n.title));makePreview(n,c);c.append(el('div','note',n.note));
  for(const side of ['in','out']){
    if(side==='out'&&n.id==='out')continue;
    const port=button('port '+side,(side==='out'?'Sortie de ':'Entrée de ')+n.title);port.dataset.side=side;port.onclick=e=>{if(e.detail===0)portClick(n.id,side);};c.append(port);
  }
  c.addEventListener('keydown',e=>{if(e.target!==c)return;if(e.key==='Enter'){e.preventDefault();n.id==='out'?openPlayer():openEditor(n.id);}else if(e.key===' '){e.preventDefault();choose({node:n.id});}});
  cardMap.set(n.id,c);world.append(c);
}
function drawPath(d,cls,colour){const p=document.createElementNS(svgns,'path');p.setAttribute('d',d);p.setAttribute('class',cls);if(colour)p.setAttribute('stroke',colour);return p;}
function endpoint(n,side){return{x:n.x+(side==='out'?n.w:0),y:n.y+53};}
function curve(a,b){const h=Math.max(50,Math.min(290,Math.abs(b.x-a.x)*.54));return 'M '+a.x+' '+a.y+' C '+(a.x+h)+' '+a.y+', '+(b.x-h)+' '+b.y+', '+b.x+' '+b.y;}
function drawEdges(){
  const frag=document.createDocumentFragment(), byId=new Map(graph.nodes.map(n=>[n.id,n]));
  for(const e of graph.edges){const a=byId.get(e.a),b=byId.get(e.b);if(!a||!b)continue;const d=curve(endpoint(a,'out'),endpoint(b,'in'));const chosen=selected&&selected.a===e.a&&selected.b===e.b;frag.append(drawPath(d,'edge'+(chosen?' chosen':''),colors[a.group]));
    const hit=drawPath(d,'hit');hit.dataset.a=e.a;hit.dataset.b=e.b;frag.append(hit);}
  if(wireStart){const start=endpoint(byId.get(wireStart.id),wireStart.side),end=wireStart.end||start;frag.append(drawPath(wireStart.side==='out'?curve(start,end):curve(end,start),'rubber'));}
  wires.replaceChildren(frag);
}
function renderAll(){
  let time=movie?.currentTime||0, playing=movie&&!movie.paused;movie?.pause();movie=null;cardMap.forEach(c=>c.remove());cardMap.clear();
  graph.nodes.forEach(makeCard);if(movie&&time){const m=movie;m.addEventListener('loadedmetadata',()=>{m.currentTime=Math.min(time,m.duration);if(playing)m.play().catch(()=>{});},{once:true});}
  drawEdges();status();
}
function status(){
  $('stats').textContent=graph.nodes.length+' nœuds · '+graph.edges.length+' liaisons';
  $('undo').disabled=!history.length;$('redo').disabled=!future.length;$('remove').disabled=!selected;
  cardMap.forEach((c,id)=>c.classList.toggle('selected',selected?.node===id));
}
function choose(s){selected=s;status();drawEdges();}
function applyView(v){view=v;world.style.transform='translate('+v.x+'px,'+v.y+'px) scale('+v.s+')';const step=Math.max(10,32*v.s);stage.style.backgroundSize=step+'px '+step+'px';stage.style.backgroundPosition=v.x+'px '+v.y+'px';$('pct').textContent=Math.round(v.s*100)+' %';}
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
function bounds(nodes){if(!nodes.length)return{x:0,y:0,w:1100,h:650};let x=Math.min(...nodes.map(n=>n.x)),y=Math.min(...nodes.map(n=>n.y)),r=Math.max(...nodes.map(n=>n.x+n.w)),b=Math.max(...nodes.map(n=>n.y+n.h));return {x,y,w:r-x,h:b-y};}
function camAt(b,pad=30,max=2.2){const w=stage.clientWidth,h=stage.clientHeight,s=clamp(Math.min((w-2*pad)/b.w,(h-2*pad)/b.h),.08,max);return {x:(w-b.w*s)/2-b.x*s,y:(h-b.h*s)/2-b.y*s,s};}
function fullView(){const b=bounds(graph.nodes);const y=Math.min(92,b.y),x=Math.min(65,b.x),r=Math.max(2465,b.x+b.w);return camAt({x,y,w:r-x,h:b.y+b.h-y},stage.clientWidth<700?12:24,1.3);}
function fit(){stopTour();applyView(fullView());zoomFitted=true;}
function local(clientX,clientY){const r=stage.getBoundingClientRect();return{x:clientX-r.left,y:clientY-r.top};}
function scene(p){return{x:(p.x-view.x)/view.s,y:(p.y-view.y)/view.s};}
function zoomTo(s,p={x:stage.clientWidth/2,y:stage.clientHeight/2}){stopTour();const a=scene(p);s=clamp(s,.08,3.8);applyView({x:p.x-a.x*s,y:p.y-a.y*s,s});zoomFitted=false;}
function openEditor(id=null,pos=null){
  cancelWire();stopTour();const n=id?getNode(id):null;editor={id,pos:pos||scene({x:stage.clientWidth/2,y:stage.clientHeight/2})};
  $('editor-title').textContent=n?'Propriétés du nœud':'Ajouter un nœud';$('namefield').value=n?n.title:'';$('groupfield').value=n?n.group:0;$('notefield').value=n?n.note:'';
  const src=n&&(still[n.asset]||(['monitor','strip'].includes(n.asset)?still.film03:null)),image=$('detail-image');image.hidden=!src;if(src)image.src=src;else image.removeAttribute('src');
  $('props').showModal();$('namefield').focus();
}
$('nodeform').onsubmit=e=>{e.preventDefault();const title=$('namefield').value.trim();if(!title){$('namefield').focus();return;}
  const before=copy(graph),group=Number($('groupfield').value),note=$('notefield').value.trim();let n=editor.id?getNode(editor.id):null;
  if(n){Object.assign(n,{title,note,group});}else{n={id:'n-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,7),group,x:Math.round(editor.pos.x-135),y:Math.round(editor.pos.y-60),w:270,h:131,kind:'NOTE',asset:'',title,note};graph.nodes.push(n);}
  selected={node:n.id};$('props').close();renderAll();record(before);
};
function removeSel(){if(!selected)return;const before=copy(graph);
  if(selected.node){graph.nodes=graph.nodes.filter(n=>n.id!==selected.node);graph.edges=graph.edges.filter(e=>e.a!==selected.node&&e.b!==selected.node);}
  else graph.edges=graph.edges.filter(e=>!(e.a===selected.a&&e.b===selected.b));
  selected=null;cancelWire();renderAll();record(before);
}
function cancelWire(){if(!wireStart)return;wireStart=null;world.querySelectorAll('.armed,.target').forEach(p=>p.classList.remove('armed','target'));drawEdges();msg('');}
function startWire(id,side){cancelWire();wireStart={id,side};cardMap.get(id)?.querySelector('.port.'+side)?.classList.add('armed');drawEdges();msg(side==='out'?'Choisir un port gauche.':'Choisir un port droit.',0);}
function finishWire(id,side){
  if(!wireStart)return;if(wireStart.id===id||side===wireStart.side){cancelWire();return;}
  const a=side==='in'?wireStart.id:id,b=side==='in'?id:wireStart.id;cancelWire();
  if(graph.edges.some(e=>e.a===a&&e.b===b)){msg('Cette liaison existe déjà.');return;}
  const before=copy(graph);graph.edges.push({a,b});choose({a,b});record(before);msg('Liaison ajoutée.');
}
function portClick(id,side){if(wireStart)finishWire(id,side);else startWire(id,side);}
function markTarget(x,y){const elem=document.elementFromPoint(x,y)?.closest('.port');world.querySelector('.port.target')?.classList.remove('target');
  if(elem&&wireStart&&elem.dataset.side!==wireStart.side&&elem.closest('.node').dataset.id!==wireStart.id){elem.classList.add('target');return elem;}return null;}
function openPlayer(){
  cancelWire();stopTour();openTime=movie?.currentTime||0;const backToPlaying=!!movie&&!movie.paused;
  bigMovie.dataset.resume=backToPlaying?'1':'0';movie?.pause();
  if(!bigMovie.getAttribute('src'))bigMovie.src=videoSource();
  bigMovie.muted=true;player.showModal();if(bigMovie.readyState)bigMovie.currentTime=openTime;else bigMovie.addEventListener('loadedmetadata',()=>{bigMovie.currentTime=openTime;},{once:true});
  bigMovie.play().catch(()=>{});
}
player.addEventListener('close',()=>{let t=bigMovie.currentTime;bigMovie.pause();if(movie?.readyState){movie.currentTime=Math.min(t,movie.duration);if(bigMovie.dataset.resume==='1')movie.play().catch(()=>{});}});
document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>b.closest('dialog').close());
document.querySelectorAll('dialog').forEach(d=>d.addEventListener('click',e=>{if(e.target===d){const r=d.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)d.close();}}));
function stopTour(){
  if(flight){cancelAnimationFrame(flight);flight=0;$('tour').classList.remove('on');$('tour').setAttribute('aria-pressed','false');if(tourVideoStarted)movie?.pause();tourVideoStarted=false;}
}
function beginTour(){
  if(flight){stopTour();return;}cancelWire();if(!graph.nodes.length)return;
  const fitView=fullView(),left=getNode('girl')||graph.nodes[0],mid=getNode('frame')||left,out=getNode('out')||graph.nodes[graph.nodes.length-1];
  const frame=(n,w)=>camAt({x:n.x+n.w/2-w/2,y:n.y+n.h/2-w*.263,w,h:w*.526},12,2.4);
  const poses=[fitView,fitView,frame(left,1500),frame(mid,1500),frame(out,780),frame(out,780)],times=[0,550,1800,3900,6200,7600];
  $('tour').classList.add('on');$('tour').setAttribute('aria-pressed','true');zoomFitted=false;
  if(movie){tourVideoStarted=movie.paused;movie.play().catch(()=>{});}
  const t0=performance.now();function tick(t){const ms=t-t0;let i=0;while(i<times.length-2&&ms>=times[i+1])i++;
    const a=poses[i],b=poses[i+1],u=clamp((ms-times[i])/(times[i+1]-times[i]),0,1),v=u*u*(3-2*u);
    applyView({x:a.x+(b.x-a.x)*v,y:a.y+(b.y-a.y)*v,s:a.s+(b.s-a.s)*v});
    if(ms<times[times.length-1])flight=requestAnimationFrame(tick);else stopTour();}
  flight=requestAnimationFrame(tick);
}
function clearDrag(revert=false){
  if(revert&&gesture?.kind==='drag'&&gesture.moved){const n=getNode(gesture.id);n.x=gesture.origin.x;n.y=gesture.origin.y;coords(n,cardMap.get(n.id));drawEdges();}
  gesture=null;stage.classList.remove('busy');
}
stage.addEventListener('pointerdown',e=>{
  if(e.button!==0&&e.button!==1)return;
  const c=e.target.closest('.node'),port=e.target.closest('.port');
  if(!port&&e.target.closest('button,input,video,.monitor'))return;
  stopTour();const pos=local(e.clientX,e.clientY);pointers.set(e.pointerId,pos);
  if(pointers.size===2){
    clearDrag(true);cancelWire();const [a,b]=[...pointers.values()];const center={x:(a.x+b.x)/2,y:(a.y+b.y)/2};
    gesture={kind:'pinch',anchor:scene(center),z:view.s,dist:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))};return;
  }
  if(pointers.size>2)return;
  if(port){e.preventDefault();const side=port.dataset.side,id=c.dataset.id;
    if(wireStart){portClick(id,side);gesture={kind:'done'};return;}
    startWire(id,side);gesture={kind:'wire',pos,id:e.pointerId,moved:false};port.setPointerCapture(e.pointerId);return;}
  if(wireStart)cancelWire();
  const hit=e.target.closest('.hit');
  if(e.button===0&&hit){choose({a:hit.dataset.a,b:hit.dataset.b});gesture={kind:'done'};return;}
  if(c&&e.button===0){
    choose({node:c.dataset.id});c.focus({preventScroll:true});const n=getNode(c.dataset.id);
    gesture={kind:'drag',id:n.id,pos,origin:{x:n.x,y:n.y},before:null,moved:false};e.target.setPointerCapture(e.pointerId);
  }else{
    choose(null);stage.focus({preventScroll:true});gesture={kind:'pan',pos,origin:{...view},moved:false};stage.classList.add('busy');stage.setPointerCapture(e.pointerId);
  }
});
stage.addEventListener('pointermove',e=>{
  const p=local(e.clientX,e.clientY);if(pointers.has(e.pointerId))pointers.set(e.pointerId,p);
  if(wireStart){wireStart.end=scene(p);markTarget(e.clientX,e.clientY);drawEdges();}
  if(!gesture||!pointers.has(e.pointerId))return;
  if(gesture.kind==='pinch'){
    const [a,b]=[...pointers.values()];if(!a||!b)return;const s=clamp(gesture.z*Math.hypot(a.x-b.x,a.y-b.y)/gesture.dist,.08,3.8);
    applyView({s,x:(a.x+b.x)/2-gesture.anchor.x*s,y:(a.y+b.y)/2-gesture.anchor.y*s});zoomFitted=false;return;
  }
  if(!gesture.pos)return;const dx=p.x-gesture.pos.x,dy=p.y-gesture.pos.y;
  if(!gesture.moved&&Math.hypot(dx,dy)<3)return;gesture.moved=true;
  if(gesture.kind==='drag'){const n=getNode(gesture.id);if(!gesture.before)gesture.before=copy(graph);
    n.x=Math.round(gesture.origin.x+dx/view.s);n.y=Math.round(gesture.origin.y+dy/view.s);coords(n,cardMap.get(n.id));drawEdges();
  }else if(gesture.kind==='pan'){applyView({x:gesture.origin.x+dx,y:gesture.origin.y+dy,s:view.s});zoomFitted=false;}
});
function release(e){
  if(!pointers.has(e.pointerId))return;pointers.delete(e.pointerId);if(!gesture)return;
  if(e.type==='pointercancel'){clearDrag(true);cancelWire();return;}
  if(gesture.kind==='drag'&&gesture.before)record(gesture.before);
  if(gesture.kind==='wire'&&gesture.moved){const target=markTarget(e.clientX,e.clientY);if(target)finishWire(target.closest('.node').dataset.id,target.dataset.side);else cancelWire();}
  clearDrag();
}
window.addEventListener('pointerup',release);window.addEventListener('pointercancel',release);
window.addEventListener('blur',()=>{clearDrag(true);pointers.clear();cancelWire();});
stage.addEventListener('dblclick',e=>{
  if(e.target.closest('button,input,.hit,.monitor,video'))return;
  const c=e.target.closest('.node');if(c){c.dataset.id==='out'?openPlayer():openEditor(c.dataset.id);}else openEditor(null,scene(local(e.clientX,e.clientY)));
});
stage.addEventListener('wheel',e=>{e.preventDefault();zoomTo(view.s*Math.exp(-clamp(e.deltaY*(e.deltaMode===1?16:1),-200,200)*.0019),local(e.clientX,e.clientY));},{passive:false});
async function fullscreen(){try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();}catch(e){msg('Pour le plein écran, utiliser F11.');}}
$('full').onclick=fullscreen;$('fit').onclick=fit;$('tour').onclick=beginTour;$('watch').onclick=openPlayer;
$('minus').onclick=()=>zoomTo(view.s/1.25);$('plus').onclick=()=>zoomTo(view.s*1.25);$('pct').onclick=()=>zoomTo(1);
$('undo').onclick=()=>undoRedo(true);$('redo').onclick=()=>undoRedo(false);$('remove').onclick=removeSel;$('add').onclick=()=>openEditor();
$('help').onclick=()=>{cancelWire();stopTour();$('tips').showModal();};$('reset').onclick=()=>{stopTour();cancelWire();$('confirm').showModal();};
$('doreset').onclick=()=>{const before=copy(graph);graph=copy(originalGraph);selected=null;$('confirm').close();renderAll();fit();record(before);};
document.addEventListener('keydown',e=>{
  if(e.defaultPrevented||document.querySelector('dialog[open]')||e.target.matches('input,textarea,select')||e.altKey)return;
  const k=e.key.toLowerCase(),mod=e.ctrlKey||e.metaKey;
  if(mod&&(k==='z'||k==='y')){e.preventDefault();if(!gesture)undoRedo(k==='z'&&!e.shiftKey);return;}
  if(mod)return;
  if(k==='escape'){cancelWire();stopTour();clearDrag(true);choose(null);}
  else if(gesture)return;
  else if(k==='0'){e.preventDefault();fit();}else if(k==='f'){e.preventDefault();fullscreen();}
  else if(k==='v'){e.preventDefault();openPlayer();}else if(k==='t'){e.preventDefault();beginTour();}
  else if(k==='e'){e.preventDefault();$('export-open').click();}
  else if(k==='n'){e.preventDefault();openEditor();}else if(k==='delete'||k==='backspace'){e.preventDefault();removeSel();}
  else if(k==='?')$('help').click();
});
let previousSize={w:stage.clientWidth,h:stage.clientHeight};
new ResizeObserver(()=>{const w=stage.clientWidth,h=stage.clientHeight;if(!w||!h)return;if(zoomFitted)fit();else if(!flight)applyView({...view,x:view.x+(w-previousSize.w)/2,y:view.y+(h-previousSize.h)/2});previousSize={w,h};}).observe(stage);
renderAll();fit();
