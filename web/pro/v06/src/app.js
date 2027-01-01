/* AUDIT SOUND | Command Center PRO v0.6
   SPA dependency-free. Every UI command is an actual event and carries a typed contract.
   Distinguish browser-local functions from MOCK and backend pending. No credentials leave browser. */
(()=>{'use strict';
const V='0.6.0';const LS='audit-sound-demo-v06';const root=document.getElementById('root');
const audioEls={A:document.getElementById('engine-a'),B:document.getElementById('engine-b')};
const NAV=[
 ['OPERACIÓN',[['inicio','⌂','Inicio'],['consola','▣','Consola profesional'],['sencilla','◉','Consola sencilla'],['video','▷','Producción video'],['en-vivo','◉','Escuchar en vivo']]],
 ['MÚSICA',[['biblioteca','♫','Biblioteca multimedia'],['playlists','☷','Playlists y favoritos'],['automatizacion','⚡','Automatización'],['agente','✧','Agente DJ inteligente'],['microfonos','🎙','Micrófonos y salidas'],['efectos','◈','Efectos FX']]],
 ['PRODUCCIÓN',[['eventos','▤','Presentaciones y eventos'],['analitica','▥','Analítica'],['diagnostico','⦿','Diagnóstico técnico']]],
 ['ADMINISTRACIÓN',[['configuracion','⚙','Configuración'],['usuarios','♙','Usuarios y cuentas'],['roles','▧','Roles y permisos'],['licencias','◇','Licencias'],['planes','⊞','Planes comerciales'],['facturacion','▤','Facturación']]]
];
const pages=NAV.flatMap(g=>g[1]);
const DEMO_TRACKS=[{id:'demo-1',name:'Aurora Nocturna',artist:'Audit Sound Demo',kind:'audio',genre:'House',bpm:124,duration:240,src:null,demo:true},{id:'demo-2',name:'Pulse District',artist:'Audit Sound Demo',kind:'audio',genre:'Electronic',bpm:126,duration:205,src:null,demo:true},{id:'demo-3',name:'Luz del Estero',artist:'Audit Sound Demo',kind:'audio',genre:'Lounge',bpm:112,duration:228,src:null,demo:true}];
const defaultRoles={Administrador:['control','content','agent','settings','billing','users'],DJ:['control','content','agent'],Operador:['control','content'],Oyente:['content']};
const defaultPlan=[{id:'starter',name:'Starter',price:0,seats:1,limits:'1 sesión / biblioteca local',features:['Consola sencilla','Biblioteca'],active:true},{id:'pro',name:'Profesional',price:19,seats:3,limits:'10 sesiones / FX avanzado',features:['DJ profesional','Video A/B','Efectos FX'],active:true},{id:'business',name:'Business',price:69,seats:15,limits:'Licencias multiusuario / IA',features:['Agente DJ','Organizaciones','Analítica'],active:true}];
const base={logged:false,page:'consola',mode:'hibrido',view:'profesional',content:'musica',tracks:DEMO_TRACKS.map(t=>({...t})),queue:[],favorites:[],playlists:[{id:'pl1',name:'Sesión principal',tracks:[]}],playlistSelected:'pl1',videoMix:50,videoTrans:'fade',videoLive:false,programSource:'A',audioCross:50,master:80,deck:{A:{track:null,bpm:124,rate:100,playing:false,cues:{},loop:0,keylock:false,sync:false,eq:{hi:0,mid:0,low:0,gain:100,fader:85},cue:false},B:{track:null,bpm:126,rate:100,playing:false,cues:{},loop:0,keylock:false,sync:false,eq:{hi:0,mid:0,low:0,gain:100,fader:85},cue:false}},video:{A:{track:null,playing:false,loop:false,seek:0},B:{track:null,playing:false,loop:false,seek:0}},mics:[0,1,2,3].map(i=>({id:i+1,name:'MIC '+(i+1),enabled:false,mute:true,gain:65,hi:0,low:0})),talkover:false,fx:[{id:1,on:false,type:'Echo',channel:'A',wet:25,bpmSync:true,parameter:40},{id:2,on:false,type:'Filter',channel:'B',wet:35,bpmSync:false,parameter:60}],fxPresets:[],fxCustom:[],chat:[{who:'system',text:'Modo demostración. Qwen y DeepSeek no están conectados; ninguna orden se ejecuta en el servidor.'}],agentModel:'auto',agentApproval:true,agentAutonomy:50,agentHistory:[],agentRules:{fallback:true,silence:true,noRepeat:true,approval:true},segments:[{id:'sg1',start:'19:00',end:'20:00',genre:'Lounge',energy:30}],events:[],cuesheets:[],streamUrl:'',streamConnected:false,users:[{id:'u1',name:'Administrador demo',email:'demo@audit-sound.local',role:'Administrador',enabled:true}],roles:JSON.parse(JSON.stringify(defaultRoles)),organization:'Audit Consulting Group',licenses:[{id:'lic1',name:'Licencia demostrativa',key:'DEMO-XXXX-XXXX',active:true,plan:'Pro',demo:true}],plans:defaultPlan,invoiceDrafts:[],settings:{apiUrl:'',audioDevice:'default',language:'es',theme:'dark',telemetry:false},logs:[],apiStatus:'Sin comprobar',probeTime:'',libraryQuery:'',libraryKind:'all',usersQuery:'',mobileNav:false,notice:'',noticeError:false};
let saved={};try{saved=JSON.parse(localStorage.getItem(LS)||'{}')}catch(e){};
const state={...base,...saved,logged:false,page:'consola',tracks:DEMO_TRACKS.map(t=>({...t})),queue:[],mobileNav:false,videoLive:false,streamConnected:false,apiStatus:'Sin comprobar',logs:[],notice:'',deck:JSON.parse(JSON.stringify(base.deck)),video:JSON.parse(JSON.stringify(base.video))};
// Browser media cannot be restored from persistent localStorage after a refresh.
const mediaUrls=new Map();const liveVideoElements={};let lastToastTimer=null;let audioGraph=null;let microphoneStream=null;let speechRecognition=null;let streamPlayer=null;
// --- MOTOR REAL (WASM) · integración P0 (navegador) ---
// mediaFiles guarda el File original (el motor necesita los bytes, no el objectURL).
// LIVE.on alterna entre DEMO (audio por <audio>+WebAudio) y motor profesional (AudioBridge/WASM).
const mediaFiles=new Map();const DECK_IDX={A:0,B:1};
const LIVE={on:false,bridge:null,pos:{A:0,B:0},dur:{A:0,B:0}};
// --- P0.2: biblioteca + análisis reales y copiloto local (módulos ya probados) ---
const CO=()=>(window.__ASLive&&window.__ASLive.copilot)||null;
const LIBX=()=>(window.__ASLive&&window.__ASLive.lib)||null;
const camelot=(k)=>window.__ASLive?window.__ASLive.camelot(k):'—';
let libHydrated=false;
// Analiza una pista por el MOTOR (BPM/tonalidad/energía), la persiste en IndexedDB y la
// registra en el copiloto. Se dispara al importar (gesto del usuario). Si no hay motor
// (sin aislamiento de origen) conserva el valor por defecto sin romper la demo.
async function analyzeAndStore(item,src){
  try{
    const isFile=(typeof File!=='undefined'&&src instanceof File);
    if(self.crossOriginIsolated&&window.__ASLive){
      try{await liveStart();const a=await LIVE.bridge.analyzeAwait(src,item.name);if(a){item.bpm=Math.round(a.bpm||item.bpm)||item.bpm;item.key=(a.key??-1)|0;item.energy=+a.energy||0;item.keyName=camelot(item.key);}}catch(e){}
    }
    const lib=LIBX();
    if(lib){try{const bytes=isFile?await src.arrayBuffer():src;await lib.putTrack({id:item.id,name:item.name,bpm:item.bpm,key:item.key??-1,energy:item.energy||0,size:(bytes&&bytes.byteLength)||0,type:item.type||(isFile?src.type:''),bytes});item.persisted=true;}catch(e){}}
    const co=CO();if(co)co.addTrack({id:item.id,name:item.name,bpm:item.bpm,key:item.key??-1,energy:item.energy||0});
    render();
  }catch(e){}
}
// --- P0.3: búsqueda de música de uso libre (openmusic / Internet Archive) ---
let webResults=[],webMsg='',webBusy=false,webAbort=null;
async function webSearch(q){
  q=(q||'').trim();if(q.length<2){toast('Escribe al menos 2 caracteres para buscar.',true);return;}
  if(!window.__ASLive||!window.__ASLive.searchAll){toast('Búsqueda no disponible: el motor aún no cargó.',true);return;}
  if(webAbort){try{webAbort.abort();}catch(e){}}
  const ac=(typeof AbortController!=='undefined')?new AbortController():null;webAbort=ac;
  webBusy=true;webMsg='Buscando «'+q+'»…';render();
  try{
    const out=await window.__ASLive.searchAll(q,{providers:window.__ASLive.searchProviders(),perSource:25,timeoutMs:9000,signal:ac&&ac.signal});
    webResults=out.results||[];
    const ok=Object.entries(out.bySource||{}).filter(([k,v])=>v>=0).map(([k])=>k);
    const fail=(out.errors||[]).map(e=>e.label||e.source);
    if(!ok.length)webMsg='No hay fuentes de búsqueda habilitadas (se activan con las claves/flags del servidor).'+(fail.length?(' Sin: '+fail.join(', ')+'.'):'');
    else webMsg=webResults.length+' resultado(s) · fuentes: '+ok.join(', ')+(fail.length?(' · sin: '+fail.join(', ')):'');
  }catch(e){if(e&&e.name==='AbortError')return;webMsg='Error de búsqueda: '+((e&&e.message)||e);}
  webBusy=false;render();
}
async function loadWebResult(src,rid,deck){
  const r=webResults.find(x=>String(x.source)===String(src)&&String(x.id)===String(rid));
  if(!r){toast('Resultado no encontrado.',true);return;}
  if(!window.__ASLive||!window.__ASLive.searchBytesOf){toast('Motor no disponible.',true);return;}
  toast('Trayendo «'+(r.title||r.filename)+'»…');
  let bytes;try{bytes=await window.__ASLive.searchBytesOf(r);}catch(e){toast('No se pudo traer el audio: '+((e&&e.message)||e),true);return;}
  if(!bytes){toast('Esta fuente es de solo consulta: no permite traer el audio para mezclar.',true);return;}
  const id='web-'+r.source+'-'+r.id;
  if(!state.tracks.some(t=>t.id===id))state.tracks.push({id,name:r.filename||((r.artist?r.artist+' - ':'')+(r.title||'pista')),artist:r.artist||r.sourceLabel,kind:'audio',genre:r.sourceLabel,bpm:120,key:-1,energy:0,duration:r.duration||0,src:null,demo:false});
  const item=trackFor(id);
  await analyzeAndStore(item,bytes);
  if(deck)await loadToDeck(id,deck);
  render();toast('«'+item.name+'» en la biblioteca'+(deck?(' y en Deck '+deck):'')+'.');
}
function websearchPanel(){return `<section class="panel"><div class="panel-head"><h2>Buscar música (uso libre)</h2>${tag(webBusy?'BUSCANDO…':'LISTO',webBusy?'demo':'ok')}</div><form data-form="websearch"><div class="formrow">${field('q','Artista o título','','text','required placeholder="Ej.: jazz piano, Kevin MacLeod"')}<button class="primary" type="submit">Buscar</button></div></form><div class="small spaced">${esc(webMsg||'Música de uso libre (Jamendo / Internet Archive). Requiere conexión y fuentes habilitadas en el servidor.')}</div><div class="cardlist">${webResults.map(r=>`<article class="asset"><div class="art">♫</div><h3>${esc(r.title||r.filename||'')}</h3><small>${esc(r.artist||'')} · ${esc(r.sourceLabel||'')}${r.duration?' · '+fmt(r.duration):''}</small>${tag(r.availability||'',r.availability==='mezclar'?'ok':'pending')}<div class="pillbar spaced">${button('A','web-load',{src:r.source,rid:r.id,deck:'A'})}${button('B','web-load',{src:r.source,rid:r.id,deck:'B'})}${button('+ Biblioteca','web-load',{src:r.source,rid:r.id})}</div></article>`).join('')}</div></section>`}
// Carga la biblioteca persistente (IndexedDB) a la vista y al copiloto, una vez por sesión.
async function hydrateLibrary(){
  if(libHydrated)return;libHydrated=true;
  const lib=LIBX();if(!lib)return;
  try{
    const rows=await lib.listTracks();const co=CO();
    for(const r of rows){
      if(!state.tracks.some(t=>t.id===r.id))state.tracks.push({id:r.id,name:r.name,artist:'Biblioteca',kind:'audio',genre:'Local',bpm:r.bpm||120,key:r.key,keyName:camelot(r.key),energy:r.energy||0,duration:0,src:null,demo:false,persisted:true});
      if(co)co.addTrack({id:r.id,name:r.name,bpm:r.bpm,key:r.key,energy:r.energy});
    }
    if(rows.length)render();
  }catch(e){}
}
// Respuesta REAL del copiloto: recomienda la siguiente pista (Camelot + BPM + energía).
function copilotReply(text){
  const co=CO();
  if(!co||co.size()===0)return 'Copiloto local listo. Importa pistas a la biblioteca y te recomiendo la siguiente por tonalidad (Camelot), BPM y energía. Qwen/DeepSeek siguen sin conectar.';
  const curId=(state.deck.A.playing&&state.deck.A.track)||(state.deck.B.playing&&state.deck.B.track)||state.deck.A.track||state.deck.B.track||null;
  const cur=curId?trackFor(curId):null;
  const current=cur?{name:cur.name,bpm:cur.bpm,key:cur.key,energy:cur.energy}:null;
  const recs=co.recommend(current,3);
  if(!recs.length)return 'Necesito al menos una pista más en la biblioteca para recomendar. Importa otra.';
  const top=recs[0],tip=current?co.suggestTransition(current,top):'';
  const base=cur?('Desde «'+cur.name+'» ('+camelot(cur.key)+' · '+Math.round(cur.bpm||0)+' BPM) '):'';
  const list=recs.map((r,i)=>(i+1)+'. '+r.track.name+' — '+camelot(r.track.key)+' · '+Math.round(r.track.bpm||0)+' BPM · '+Math.round(r.score*100)+'% ('+r.reason+')').join('   |   ');
  return base+'→ siguiente sugerida: «'+top.track.name+'» ('+Math.round(top.score*100)+'%). '+(tip?('Transición: '+tip+'. '):'')+'Top 3: '+list;
}
function onLiveStatus(m){if(!m||!m.decks)return;for(const dk of m.decks){const s=dk.deck===1?'B':'A';LIVE.pos[s]=dk.pos||0;LIVE.dur[s]=dk.dur||0;if(typeof dk.playing==='boolean')state.deck[s].playing=dk.playing;}}
function onLiveLoaded(m){if(!m)return;const s=m.deck===1?'B':'A';if(m.bpm)state.deck[s].bpm=Math.round(m.bpm);}
async function liveStart(){if(LIVE.bridge)return LIVE.bridge;if(!window.__ASLive)throw Error('Motor en vivo no disponible: la página debe servirse con COOP/COEP.');if(!self.crossOriginIsolated)throw Error('Sin aislamiento de origen (SharedArrayBuffer no disponible).');LIVE.bridge=await window.__ASLive.create({onStatus:onLiveStatus,onLoaded:onLiveLoaded});return LIVE.bridge;}
async function toggleLive(){if(!LIVE.on){try{await liveStart();}catch(e){toast(e.message||'No se pudo iniciar el motor profesional',true);return;}for(const s of ['A','B'])audioEls[s].pause();LIVE.on=true;for(const s of ['A','B']){const id=state.deck[s].track;if(id&&mediaFiles.has(id)){try{LIVE.bridge.load(DECK_IDX[s],mediaFiles.get(id),trackFor(id)?.name||'pista');}catch(e){}}}applyAudio();toast('Motor profesional (WASM) ACTIVADO: el audio sale por el motor, no por el navegador.');}else{LIVE.on=false;try{for(const s of ['A','B']){if(LIVE.bridge)LIVE.bridge.play(DECK_IDX[s],false);state.deck[s].playing=false;}}catch(e){}toast('Modo DEMO (audio por el navegador).');}render();}
const API={
 'transport.play':'POST /api/v1/decks/{deck}/play','transport.pause':'POST /api/v1/decks/{deck}/pause','transport.cue':'POST /api/v1/decks/{deck}/cue','transport.sync':'POST /api/v1/decks/{deck}/sync','transport.hotcue':'PUT /api/v1/decks/{deck}/hotcues/{slot}','transport.loop':'PUT /api/v1/decks/{deck}/loop','transport.beatjump':'POST /api/v1/decks/{deck}/beatjump','transport.pitch':'PUT /api/v1/decks/{deck}/pitch','transport.keylock':'PUT /api/v1/decks/{deck}/keylock','mixer.control':'PUT /api/v1/mixer/channels/{channel}','mixer.crossfade':'PUT /api/v1/mixer/crossfader','mixer.master':'PUT /api/v1/mixer/master',
 'video.transport':'POST /api/v1/video/decks/{deck}/transport','video.crossfade':'PUT /api/v1/video/crossfader','video.program':'POST /api/v1/video/program/take','video.transition':'PUT /api/v1/video/transition','video.output':'PUT /api/v1/video/outputs',
 'mic.channel':'PUT /api/v1/audio/mics/{id}','mic.talkover':'PUT /api/v1/audio/talkover','fx.control':'PUT /api/v1/fx/banks/{id}','fx.preset':'POST /api/v1/fx/presets','agent.plan':'POST /api/v1/dj-agent/plan','agent.command':'POST /api/v1/dj-agent/commands','agent.mode':'PUT /api/v1/dj-agent/mode','agent.policy':'PUT /api/v1/dj-agent/policy','agent.approval':'POST /api/v1/dj-agent/actions/{id}/approve','catalog.import':'POST /api/v1/catalog/import','catalog.queue':'PUT /api/v1/catalog/queue',
 'stream.configure':'PUT /api/v1/stream/config','stream.status':'GET /api/v1/stream/status','event.cue':'POST /api/v1/events/cues','auth.login':'POST /api/v1/auth/login','iam.users':'/api/v1/iam/users','iam.roles':'/api/v1/iam/roles','saas.licenses':'/api/v1/billing/licenses','saas.plans':'/api/v1/billing/plans','saas.invoices':'/api/v1/billing/invoices', 'system.health':'GET /api/v1/health'};
function uid(prefix='id'){return prefix+'-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,6)}
function esc(v){return String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function fmt(sec){if(!Number.isFinite(sec))return'00:00';const n=Math.max(0,Math.floor(sec));return String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0')}
function save(){try{const safe={mode:state.mode,view:state.view,content:state.content,playlists:state.playlists,favorites:state.favorites,playlistSelected:state.playlistSelected,mics:state.mics,fx:state.fx,fxPresets:state.fxPresets,fxCustom:state.fxCustom,chat:state.chat.slice(-30),agentModel:state.agentModel,agentApproval:state.agentApproval,agentAutonomy:state.agentAutonomy,agentRules:state.agentRules,segments:state.segments,events:state.events,cuesheets:state.cuesheets,streamUrl:state.streamUrl,cueAuto:!!state.cueAuto,users:state.users,roles:state.roles,organization:state.organization,licenses:state.licenses,plans:state.plans,invoiceDrafts:state.invoiceDrafts,settings:state.settings,videoFx:state.videoFx,videoFxAmount:state.videoFxAmount,videoCaption:state.videoCaption,videoLogo:state.videoLogo,videoTrans:state.videoTrans,videoMix:state.videoMix};localStorage.setItem(LS,JSON.stringify(safe))}catch(e){console.warn('Persistencia no disponible:',e)}}
function toast(msg,error=false){state.notice=msg;state.noticeError=error;document.querySelector('#toast')?.remove();const e=document.createElement('div');e.id='toast';e.className='toast'+(error?' error':'');e.setAttribute('role','status');e.textContent=msg;document.body.appendChild(e);clearTimeout(lastToastTimer);lastToastTimer=setTimeout(()=>e.remove(),4200)}
function command(name,payload={},status='MOCK'){const item={id:uid('cmd'),at:new Date().toISOString(),name,payload,status,endpoint:API[name]||'SIN CONTRATO'};state.logs.unshift(item);if(state.logs.length>180)state.logs.pop();window.dispatchEvent(new CustomEvent('auditsound:command',{detail:{name,payload,correlationId:item.id,mode:'mock',contract:item.endpoint}}));return item}
function safeUrl(v){try{let u=new URL(v,window.location.href);return ['https:','http:'].includes(u.protocol)?u.href:null}catch(e){return null}}
function fileAsset(src){return (window.AUDIT_SOUND_ASSETS&&window.AUDIT_SOUND_ASSETS[src])||'assets/'+src}
function tag(text,type='demo'){return `<span class="tag ${type}">${esc(text)}</span>`}
function button(label,action,payload={},cls=''){return `<button class="${cls}" type="button" data-action="${esc(action)}" ${Object.entries(payload).map(([k,v])=>`data-${k}="${esc(v)}"`).join(' ')}>${label}</button>`}
function field(name,label,value='',type='text',extra=''){return `<label class="field">${esc(label)}<input name="${esc(name)}" type="${esc(type)}" value="${esc(value)}" ${extra}></label>`}
function sel(name,options,value,extra=''){return `<select name="${esc(name)}" ${extra}>${options.map(a=>{const [v,l]=Array.isArray(a)?a:[a,a];return `<option value="${esc(v)}" ${String(v)===String(value)?'selected':''}>${esc(l)}</option>`}).join('')}</select>`}
function slider(name,label,value,min=0,max=100,attrs=''){return `<label class="deckfield" title="${esc(label)}"><span>${esc(label)}</span><input type="range" name="${esc(name)}" min="${min}" max="${max}" value="${value}" ${attrs}><output class="rangeout">${esc(value)}</output></label>`}
function pageTitle(title,desc,extra='',live=false){return `<div class="pagehead"><div><h1>${title}</h1><p>${desc}</p></div><div class="flex wrap">${extra}${live?tag('SERVIDOR REAL','ok'):agentLive()?tag('SOLO EN ESTE NAVEGADOR','pending'):tag('DEMO / BACKEND PENDIENTE')}</div></div>`}
function wave(color=''){const heights=Array.from({length:76},(_,i)=>Math.round(11+27*Math.abs(Math.sin(i*1.85)*Math.cos(i*.58))));return `<div class="wave ${color}" aria-hidden="true">${heights.map(h=>`<i style="height:${h}px"></i>`).join('')}</div>`}
function card(title,body,cls=''){return `<section class="panel ${cls}"><div class="panel-head"><h2>${title}</h2></div>${body}</section>`}
function statusBar(){return `<div class="status-strip"><span>● <b>DEMO LOCAL</b> · ${esc(state.mode.toUpperCase())}</span><span>Audio: <b>${state.deck.A.playing?'A ▶':'A ■'} / ${state.deck.B.playing?'B ▶':'B ■'}</b></span><span>Motor WASM: ${LIVE.on?tag('EN VIVO','ok'):tag('DEMO','pending')} ${button(LIVE.on?'● Motor PRO ON':'○ Activar motor PRO','engine-live',{},LIVE.on?'active':'')}</span><span>Qwen: ${tag('OFFLINE','pending')}</span><span>DeepSeek: ${tag('OFFLINE','pending')}</span></div>`}
function navHtml(){return NAV.map(([label,items])=>`<div class="navgroup"><div class="navlabel">${label}</div>${items.map(([id,ic,name])=>`<button class="navbtn ${state.page===id?'active':''}" data-action="navigate" data-page="${id}"><span class="sym">${ic}</span>${esc(name)}</button>`).join('')}</div>`).join('')}
function loginView(){return `<section class="login"><div class="login-visual" role="img" aria-label="Imagen corporativa Audit Sound"></div><form class="login-form" id="login-form"><div class="brand">AUDIT <em>SOUND</em><small>DJ INTELIGENTE CON IA · COMMAND CENTER</small></div><h1>Acceso a la plataforma</h1><p class="muted">La consola, el agente DJ y los módulos comerciales comparten la misma sesión de usuario.</p><div class="demo-note">⚠ Entorno demostrativo: no hay autenticación real. No introduzcas contraseñas personales.</div>${field('username','Usuario de demostración','demo@audit-sound.local','email','required autocomplete="off"')}${field('password','Contraseña de prueba','','password','required minlength="4" autocomplete="off"')}<label class="toggle"><input type="checkbox" name="remember"> Recordar configuración de la demo (sin guardar contraseña)</label><button class="primary" type="submit">Ingresar a AUDIT SOUND</button><button type="button" data-action="guest">Abrir demostración sin credenciales</button><p class="micro muted" style="margin-top:15px">AUDIT CONSULTING GROUP · Grupo empresarial con innovación y compromiso</p></form></section>`}
function appView(){let title=pages.find(p=>p[0]===state.page)?.[2]||'Consola';return `<div class="shell"><aside class="sidebar"><div class="logo"><div class="brand">AUDIT <em>SOUND</em><small>DJ · VIDEO · EVENTOS · IA</small></div></div>${navHtml()}<div class="sidebar-footer">Command Center PRO v${V}<p>${agentLive()?'Interfaz real · conectada al agente':'Interfaz real · modo demostración'}</p></div></aside><div class="content"><header class="topbar"><div class="left">${button('☰','mobile-nav',{},'hamburger')}<div><b>${esc(title)}</b><div class="now">${agentLive()?'Agente DJ <b>CONECTADO</b> · resto de módulos en demostración':(state.ccUser?'Sesión de <b>'+esc(state.ccUser)+'</b> · agente sin conectar':'Sesión <b>DEMO</b> · Sin conexión al servidor')}</div></div></div><div class="flex wrap">${tag('CONTROL LOCAL','ok')}${agentLive()?tag('AGENTE DJ CONECTADO','ok'):tag('BACKEND DESCONECTADO','pending')}${button('◉ MODO '+state.mode.toUpperCase(),'go-agent')}${button('Salir','logout',{},'ghost')}</div></header><nav class="mobile-nav ${state.mobileNav?'show':''}">${navHtml()}</nav><main class="main">${renderPage()}</main><footer class="foot"><span>AUDIT SOUND v${V} · ${agentLive()?'CONECTADO AL SERVIDOR':'FRONTEND INTERACTIVO · NO PRODUCCIÓN'}</span><span>${esc(state.organization)} · ${agentLive()?'API del agente conectada':'API no conectada'}</span></footer></div></div>`}
function screenHero(){return `<div class="hero"><div class="dj-photo" role="img" aria-label="DJ IA Copiloto"></div><div><div class="micro">AUDIT SOUND · DJ & PRODUCCIÓN AUDIOVISUAL CON IA</div><h1>IA <em>Copiloto</em></h1><p>Tu asistente de mezcla inteligente para música, video y eventos</p></div><div class="hero-controls"><div><div class="micro muted">Tipo de contenido</div><div class="pillbar">${['musica','video','presentaciones'].map(x=>button(({musica:'♫ Música',video:'▷ Video',presentaciones:'▣ Presentaciones'})[x],'content',{kind:x},state.content===x?'active':'')).join('')}</div></div><div><div class="micro muted">Vista de consola</div><div class="pillbar">${button('Sencilla','navigate',{page:'sencilla'})}${button('Profesional','navigate',{page:'consola'},'active')}</div></div></div></div>`}
function modes(){return `<div class="modebar panel"><div><h3>Modo de operación <span class="muted micro">(cambio en vivo)</span></h3><small>${agentLive()?'El modo se aplica en el agente del servidor sin reiniciar el audio.':'La interfaz conserva la sesión al cambiar de modo. Ejecución autónoma pendiente de backend.'}</small></div><div class="pillbar">${button('🎚 DJ Manual','set-mode',{mode:'manual'},state.mode==='manual'?'active':'')}${button('✧ DJ Híbrido IA','set-mode',{mode:'hibrido'},state.mode==='hibrido'?'active':'')}${button('▷ DJ Automático 24/7','set-mode',{mode:'automatico'},state.mode==='automatico'?'active':'')}</div>${agentLive()?tag(state.mode.toUpperCase()+' · SERVIDOR','ok'):tag(state.mode.toUpperCase()+' · DEMO','demo')}</div>`}
function deckCard(side){let d=state.deck[side],track=state.tracks.find(t=>t.id===d.track),ae=audioEls[side];return `<article class="panel deck"><div class="trackhead"><div class="decks-title"><span class="deckletter ${side==='B'?'b':''}">${side}</span>DECK ${side}<small> · ${esc(track?.genre||'Archivo local')}</small></div><div class="right"><div class="micro">${esc(track?.name||'Sin pista cargada')}</div><small>${fmt(LIVE.on?LIVE.pos[side]:ae.currentTime)} / ${fmt(LIVE.on?LIVE.dur[side]:ae.duration)} · ${d.bpm} BPM</small></div></div>${wave(side==='B'?'b':'')}<div class="deckbody"><div class="jog ${side==='B'?'b':''}">◉</div><div><div class="deckbtns">${button(d.playing?'❚❚ PAUSA':'▶ PLAY','deck-play',{deck:side},'primary')}${button('CUE','deck-cue',{deck:side})}${button(d.sync?'SYNC ✓':'SYNC','deck-sync',{deck:side},d.sync?'active':'')}${button(d.keylock?'🔒 KEY':'🔓 KEY','deck-keylock',{deck:side})}</div>${slider('rate','Pitch',d.rate,80,120,`data-change="deck-rate" data-deck="${side}"`)}<div class="deckbtns">${button('◀ 4','deck-beatjump',{deck:side,beats:-4})}${button('4 ▶','deck-beatjump',{deck:side,beats:4})}${sel('loop',[['0','Loop OFF'],['4','4 beats'],['8','8 beats'],['16','16 beats']],d.loop,`data-change="deck-loop" data-deck="${side}"`)}</div></div></div><div class="deckbtns">${[1,2,3,4].map(i=>button('HOT '+i,'deck-hotcue',{deck:side,slot:i},d.cues[i]!==undefined?'active':'')).join('')}</div><div class="flex between wrap"><label class="btn compact">+ Cargar audio ${side}<input type="file" accept="audio/*" data-file="audio-${side}" hidden></label>${tag(track?.demo?'PISTA DEMO SIN AUDIO':track?'ARCHIVO LOCAL':'SIN PISTA',track?.demo?'demo':'pending')}</div></article>`}
function mixerCard(){return `<article class="panel mixer"><h2>MEZCLADORA</h2><div class="mixercols">${['A','B'].map(side=>{let eq=state.deck[side].eq;return `<div class="mixercol"><strong style="font-size:11px;color:${side==='A'?'#8cf873':'#69c9ff'}">CH ${side}</strong>${[['gain','GAIN',0,200],['hi','HI',-12,12],['mid','MID',-12,12],['low','LOW',-12,12],['fader','VOL',0,100]].map(([k,l,min,max])=>`<label>${l}<input type="range" name="${k}" min="${min}" max="${max}" value="${eq[k]}" data-change="eq" data-deck="${side}"></label>`).join('')}${button(state.deck[side].cue?'🎧 ON':'🎧 CUE','deck-monitor',{deck:side},state.deck[side].cue?'active':'')}</div>`}).join('')}</div><div class="vu" aria-label="Medidor decorativo, pendiente de señal real">${Array.from({length:12},(_,i)=>`<i style="height:${16+(i*17%52)}%"></i>`).join('')}</div>${slider('cross','A / B',state.audioCross,0,100,'data-change="audio-cross"')}${slider('master','MASTER',state.master,0,100,'data-change="master"')}<small>EQ/Fader local mediante Web Audio. Medidor VU real y salida CUE separada requieren integración.</small></article>`}
function programPreview(){return `<div class="video-trio"><article class="panel"><div class="panel-head"><h2>◉ Previsualización · Preparar</h2>${tag('MEZCLA A/B','blue')}</div><div class="monitor-picture"><div class="vj-slot" data-vslot="preview"></div></div><div class="flex between spaced"><small>Video A/B · ${state.videoMix}% hacia B</small>${button('Abrir mezcladora de video','navigate',{page:'video'})}</div></article><article class="panel"><div class="panel-head"><h2>⦿ Salida en vivo · Programa</h2>${tag(state.programPanic?'PÁNICO · LOGO':state.videoLive?'AL AIRE':'DETENIDO',state.programPanic?'bad':state.videoLive?'ok':'pending')}</div><div class="monitor-picture" id="console-program"><div class="vj-slot" data-vslot="program"></div></div><div class="flex between spaced"><small>${p2Open()?'Visible en la pantalla 2 (proyector).':'No se transmite por internet.'}</small>${button('Enviar a programa','video-take',{},'primary')}${button(p2Open()?'🖵 Pantalla 2 abierta':'🖵 Pantalla 2','p2-open',{},p2Open()?'active':'')}${button(state.programPanic?'⚠ Pánico activo':'⚠ Pánico','video-panic',{},'danger')}</div></article></div>`}
function agentCompact(){return `<aside class="panel console-agent"><div class="assist-top"><div class="avatar" role="img" aria-label="DJ IA Copiloto"></div><div><h2>IA Copiloto</h2><small>Sugerencias y decisiones</small>${tag('QWEN / DEEPSEEK OFFLINE','pending')}</div></div><div class="statuslist"><div>Qwen (operativo) ${tag('NO CONECTADO','pending')}</div><div>DeepSeek API ${tag('NO CONECTADO','pending')}</div><div>Motor C++ ${tag('NO CONECTADO','pending')}</div></div><div class="assist-chat" id="compact-chat">${state.chat.slice(-6).map(m=>`<div class="bubble ${m.who==='user'?'user':'system'}">${esc(m.text)}</div>`).join('')}</div><form data-form="agent" class="stack-sm"><textarea class="assist-text" name="message" placeholder="Escribe una instrucción al DJ…" required></textarea><div class="flex wrap">${button('🎙 Dictar','agent-voice') }<button type="submit" class="primary grow">Enviar orden</button></div></form><div class="pillbar spaced">${button('Sesión 4 horas','agent-suggestion',{prompt:'Planifica una sesión de cuatro horas'})}${button('Subir energía','agent-suggestion',{prompt:'Aumenta progresivamente la energía'})}${button('Evitar repetidas','agent-suggestion',{prompt:'Evita repetir pistas recientes'})}</div><div class="divider"></div><h3>Resiliencia</h3>${Object.entries(state.agentRules).slice(0,3).map(([key,val])=>`<label class="toggle" style="display:flex;margin:6px 0"><input type="checkbox" data-change="rule" data-rule="${key}" ${val?'checked':''}>${({fallback:'AutoMix de respaldo',silence:'Detector de silencio',noRepeat:'Evitar repetidas'})[key]}</label>`).join('')}${button('Administrar agente','navigate',{page:'agente'})}</aside>`}
function consolePage(){return `${screenHero()}${modes()}<div class="console-grid"><div class="console-main">${programPreview()}<div class="audiorow">${deckCard('A')}${mixerCard()}${deckCard('B')}</div>${typeof onedrivePanel==='function'&&odEnabled()?onedrivePanel():''}${card('Micrófonos, auxiliares y efectos',`<div class="grid2"><div><h3>Canales de micrófono</h3>${state.mics.map(m=>`<div class="flex between wrap compact" style="margin-bottom:8px"><span>${esc(m.name)}</span>${button(m.mute?'MUTE':'ACTIVO','mic-mute',{id:m.id},m.mute?'':'active')}${slider('gain','Ganancia',m.gain,0,100,`data-change="mic-gain" data-id="${m.id}"`)}</div>`).join('')}${button('Talkover: '+({auto:'AUTO',on:'SIEMPRE',off:'APAGADO'}[state.talkover]||'AUTO'),'talkover',{},state.talkover!=='off'?'active':'')}${button('Abrir micrófonos','navigate',{page:'microfonos'})}</div><div><h3>Bancos FX</h3>${state.fx.map(f=>`<div class="flex between wrap" style="margin:9px 0"><strong>FX${f.id} ${esc(f.type)}</strong>${button(f.on?'ENCENDIDO':'APAGADO','fx-toggle',{id:f.id},f.on?'active':'')}${slider('wet','Dry/Wet',f.wet,0,100,`data-change="fx-wet" data-id="${f.id}"`)}</div>`).join('')}${button('Editor de efectos','navigate',{page:'efectos'})}</div></div>`)}${card('Biblioteca y lista de reproducción',`<div class="flex between wrap"><span>${state.tracks.length} archivos / referencias · ${state.queue.length} en cola</span><label class="btn">+ Importar audio, video e imágenes<input type="file" accept="audio/*,video/*,image/*" data-file="library" multiple hidden></label>${button('Abrir biblioteca','navigate',{page:'biblioteca'})}</div><div class="stack-sm spaced">${state.queue.slice(0,4).map((id,i)=>{let t=state.tracks.find(t=>t.id===id);return `<div class="listrow"><strong>${i+1}. ${esc(t?.name||'Archivo eliminado')}</strong>${button('Quitar','queue-remove',{index:i})}</div>`}).join('')||'<p class="muted">Cola vacía</p>'}</div>`)}${statusBar()}</div>${agentCompact()}</div>`}

function homePage(){return `${pageTitle('Audit Sound Command Center','Elige tu experiencia de trabajo. Componentes reales, integración backend pendiente.')}<div class="grid2"><section class="panel" style="min-height:215px;background:linear-gradient(135deg,#0e3727,#0a1925)"><div class="micro green">MEZCLADORA PROFESIONAL</div><h1 style="margin:17px 0">🎛 Mezclar</h1><p>Decks musicales, FX, micrófonos, video A/B, agente DJ y programa audiovisual.</p>${button('Entrar a la consola profesional','navigate',{page:'consola'},'primary')}</section><section class="panel" style="min-height:215px;background:linear-gradient(135deg,#102943,#122225)"><div class="micro blue">AUDIT SOUND 24/7</div><h1 style="margin:17px 0">◉ Escuchar en vivo</h1><p>Reproductor de emisoras HTTP(S). No habilita una transmisión desde la demo.</p>${button('Abrir reproductor','navigate',{page:'en-vivo'},'primary')}</section></div><div class="grid3 spaced">${[['Agente DJ','agente','✧'],['Biblioteca','biblioteca','♫'],['Eventos','eventos','▤']].map(([t,p,i])=>`<div class="panel"><h2>${i} ${t}</h2><p class="muted">Abrir módulo y configurar comandos.</p>${button('Abrir','navigate',{page:p})}</div>`).join('')}</div>`}
function simplePage(){return `${pageTitle('Consola sencilla','Control esencial con los mismos decks y estado que la consola profesional.',button('Vista profesional','navigate',{page:'consola'},'primary'))}${modes()}<div class="grid2">${['A','B'].map(x=>{let d=state.deck[x],track=state.tracks.find(t=>t.id===d.track);return card('DECK '+x,`<div class="center"><div class="jog" style="margin:0 auto 15px">${x}</div><h2>${esc(track?.name||'Sin pista')}</h2><p class="muted">${esc(track?.artist||'Cargar un archivo de audio')}</p>${button(d.playing?'❚❚ PAUSA':'▶ PLAY','deck-play',{deck:x},'primary')}${button('CUE','deck-cue',{deck:x})}<div class="spaced">${slider('volume','Volumen',d.eq.fader,0,100,`data-change="eq" data-deck="${x}" data-field="fader"`)}</div><label class="btn">+ Cargar pista<input type="file" accept="audio/*" data-file="audio-${x}" hidden></label></div>`) }).join('')}</div><div class="panel spaced">${slider('cross','Crossfader',state.audioCross,0,100,'data-change="audio-cross"')}${slider('master','Master',state.master,0,100,'data-change="master"')}</div>`}
function libraryPage(){let matches=state.tracks.filter(t=>(state.libraryKind==='all'||t.kind===state.libraryKind)&&([t.name,t.artist,t.genre].join(' ').toLowerCase().includes(state.libraryQuery.toLowerCase())));return `${pageTitle('Biblioteca multimedia','Archivos locales reproducibles y referencias de demostración claramente identificadas.',`<label class="btn primary">+ Importar archivos<input type="file" accept="audio/*,video/*,image/*,application/pdf,.pdf" data-file="library" multiple hidden></label>`)}${websearchPanel()}${typeof onedrivePanel==='function'&&odEnabled()?onedrivePanel():''}<div class="panel"><div class="formrow">${field('library-query','Buscar en biblioteca',state.libraryQuery,'text','data-filter="library-query"') }<label class="field">Tipo de contenido${sel('library-kind',['all','audio','video','image','presentation'],state.libraryKind,'data-change="library-kind"')}</label></div><div class="cardlist">${matches.map(t=>`<article class="asset"><div class="art">${t.kind==='audio'?'♫':t.kind==='video'?'▷':t.kind==='presentation'?'▤':'▧'}</div><h3>${esc(t.name)}</h3><small>${esc(t.artist||'Importado localmente')} · ${t.kind}${t.bpm?' · '+t.bpm+' BPM':''}${t.keyName?' · '+t.keyName:''}</small>${tag(t.demo?'METADATO DEMO':t.kind==='presentation'?'PRESENTACIÓN · '+(t.pages||[]).length:mediaUrls.has(t.id)?'ARCHIVO LOCAL':'SIN FUENTE',t.demo?'demo':t.kind==='presentation'?'ok':'pending')}<div class="pillbar spaced">${button('A','load-deck',{id:t.id,deck:'A'})}${button('B','load-deck',{id:t.id,deck:'B'})}${button('Cola +','queue-add',{id:t.id})}${button(state.favorites.includes(t.id)?'♥':'♡','favorite',{id:t.id})}${button('Quitar','track-delete',{id:t.id},'danger')}</div></article>`).join('')||'<div class="empty">Sin resultados. Importa archivos desde tu equipo.</div>'}</div></div>`}
function playlistsPage(){let pl=state.playlists.find(p=>p.id===state.playlistSelected)||state.playlists[0];return `${pageTitle('Playlists y favoritos','Colecciones editables, cola dinámica y gestión de sesiones.') }<div class="grid2"><section class="panel"><div class="panel-head"><h2>Mis playlists (${state.playlists.length})</h2>${button('+ Crear','playlist-new',{},'primary')}</div>${state.playlists.map(p=>`<div class="listrow"><div><strong>${esc(p.name)}</strong><small>${p.tracks.length} pista(s)</small></div><div class="actions">${button('Abrir','playlist-select',{id:p.id},pl?.id===p.id?'active':'')}${button('Renombrar','playlist-rename',{id:p.id})}${button('×','playlist-delete',{id:p.id},'danger')}</div></div>`).join('')}<div class="divider"></div><h3>Favoritos</h3>${state.favorites.map(id=>{let t=state.tracks.find(t=>t.id===id);return t?`<div class="listrow"><span>${esc(t.name)}</span>${button('+ a lista','playlist-add',{id})}</div>`:''}).join('')||'<p class="muted">Sin favoritos. Márcalos en Biblioteca.</p>'}</section><section class="panel"><div class="panel-head"><h2>${esc(pl?.name||'Playlist')}</h2>${tag('LISTA LOCAL','ok')}</div>${pl?.tracks.map((id,i)=>{let t=state.tracks.find(t=>t.id===id);return `<div class="listrow"><span>${i+1}. ${esc(t?.name||'Archivo no disponible')}</span><div class="actions">${button('↑','playlist-move',{index:i,dir:-1})}${button('↓','playlist-move',{index:i,dir:1})}${button('×','playlist-remove',{index:i},'danger')}</div></div>`}).join('')||'<div class="empty">Añade archivos desde Biblioteca.</div>'}<div class="divider"></div><label class="field">Añadir pista${sel('playlist-track',state.tracks.map(t=>[t.id,t.name]),state.tracks[0]?.id)}</label>${button('Agregar seleccionada','playlist-add-selected',{},'primary')}${button('Cargar playlist a cola','playlist-to-queue')}</section></div><section class="panel spaced"><div class="panel-head"><h2>Cola de reproducción</h2>${button('Vaciar cola','queue-clear',{},'danger')}</div>${state.queue.map((id,i)=>{let t=state.tracks.find(t=>t.id===id);return `<div class="listrow"><strong>${i+1}. ${esc(t?.name||'No encontrado')}</strong><div class="actions">${button('Cargar A','load-deck',{id,deck:'A'})}${button('↑','queue-move',{index:i,dir:-1})}${button('↓','queue-move',{index:i,dir:1})}${button('×','queue-remove',{index:i},'danger')}</div></div>`}).join('')||'<div class="empty">Sin pistas en cola.</div>'}</section>`}
function automationPage(){return `${pageTitle('Automatización musical','Diseña bloques de programación y políticas de contingencia; la ejecución en servidor requiere AutoMix.')}${modes()}<div class="grid2"><section class="panel"><h2>Horario de sesión</h2><form data-form="segment"><div class="formrow">${field('start','Inicio','19:00','time','required')}${field('end','Fin','20:00','time','required')}${field('genre','Género','House','text','required')}${field('energy','Energía (0–100)','60','number','min="0" max="100" required')}</div><button class="primary" type="submit">+ Añadir bloque</button></form><div class="divider"></div>${state.segments.map(s=>`<div class="listrow"><div><strong>${esc(s.start)} – ${esc(s.end)} · ${esc(s.genre)}</strong><small>Energía ${s.energy}%</small></div>${button('Eliminar','segment-delete',{id:s.id},'danger')}</div>`).join('')}</section><section class="panel"><h2>Políticas autónomas</h2>${Object.entries(state.agentRules).map(([key,on])=>`<label class="toggle" style="display:flex;padding:10px;border-bottom:1px solid #2c4852"><input type="checkbox" data-change="rule" data-rule="${key}" ${on?'checked':''}>${({fallback:'AutoMix de respaldo',silence:'Detector de silencio',noRepeat:'Evitar canciones repetidas',approval:'Confirmación de acciones críticas'})[key]}</label>`).join('')}<div class="divider"></div>${slider('autonomy','Nivel de autonomía',state.agentAutonomy,0,100,'data-change="autonomy"')}<div class="callout spaced">Las reglas se guardan y se emite un evento de control. No existe un planificador ni ejecución 24/7 real en esta demostración.</div>${button('Exportar plan JSON','export-plan',{},'primary')}</section></div>`}
function histStatusLabel(s){return ({approved:'APROBADA',executed:'EJECUTADA',pending:'PENDIENTE',rejected:'RECHAZADA',failed:'FALLÓ',expired:'CADUCADA',sent:'ENVIADA'})[s]||String(s||'').toUpperCase()}
function histStatusTone(s){return s==='approved'||s==='executed'?'ok':s==='rejected'||s==='failed'?'bad':'pending'}
function agentPage(){return `${agentLive()?pageTitle('Agente DJ Inteligente','Conectado al agente del servidor. Qwen y DeepSeek se usan según la configuración del servidor; el audio nunca depende de ellos.','',true):pageTitle('Agente DJ Inteligente','Orquestación Qwen local / DeepSeek API. Interfaz lista; modelos no conectados.')}${modes()}<div class="grid2"><section class="panel"><div class="assist-top"><div class="avatar"></div><div><h2>Conversación con IA Copiloto</h2>${agentLive()?tag('AGENTE REAL CONECTADO','ok'):tag('RESPUESTAS MOCK IDENTIFICADAS','demo')}</div></div><div class="assist-chat" style="height:315px" id="agent-chat">${state.chat.map(m=>`<div class="bubble ${m.who==='user'?'user':'system'}"><small>${m.who==='user'?'Operador':esc(m.label||(agentLive()?'Sistema':'Sistema · DEMO'))}</small><div>${esc(m.text)}</div></div>`).join('')}</div><form data-form="agent"><label class="field">Instrucción musical<textarea name="message" required placeholder="Planifica una sesión de salsa y luego reguetón…"></textarea></label><div class="pillbar spaced"><button type="submit" class="primary">Enviar instrucción</button>${button('🎙 Dictar por voz','agent-voice')}${button('Borrar conversación','agent-clear')}</div></form></section><section class="panel"><h2>Orquestación y supervisión</h2><div class="formrow"><label class="field">Ruta de razonamiento${sel('agent-model',[['auto','Automática'],['qwen','Qwen local'],['deepseek','DeepSeek externo']],state.agentModel,'data-change="agent-model"')}</label><label class="field">Aprobación de acciones${sel('agent-approval',[['true','Requerida'],['false','Bajo política']],String(state.agentApproval),'data-change="agent-approval"')}</label></div>${slider('autonomy','Nivel autonomía',state.agentAutonomy,0,100,'data-change="autonomy"')}${agentStatusHtml()}<div class="divider"></div><h3>Solicitudes de aprobación</h3>${state.agentHistory.filter(h=>h.status==='pending').map(h=>`<div class="listrow"><span>${esc(h.text)}</span>${button('Aprobar','agent-approve',{id:h.id},'primary')}${button('Rechazar','agent-reject',{id:h.id},'danger')}</div>`).join('')||'<p class="muted">No hay decisiones pendientes.</p>'}${button('Crear acción de aprobación de prueba','agent-test-approval')}<div class="divider"></div><h3>Historial de decisiones</h3><div class="assist-list">${state.agentHistory.slice().reverse().map(h=>`<div class="listrow"><span>${h.at?`<small class="muted">${esc(new Date(h.at*1000).toLocaleTimeString('es-EC',{hour:'2-digit',minute:'2-digit'}))}</small> `:''}${esc(h.text)}</span>${tag(histStatusLabel(h.status),histStatusTone(h.status))}</div>`).join('')||'<p class="muted">Sin decisiones registradas.</p>'}</div></section></div>`}
function videoControls(deck){const v=state.video[deck],track=state.tracks.find(t=>t.id===v.track),vids=state.tracks.filter(t=>t.kind==='video'&&mediaUrls.has(t.id));return `<section class="panel video-controls"><div class="panel-head"><h2>VIDEO DECK ${deck}</h2>${tag(track?'ARCHIVO CARGADO':'SIN FUENTE',track?'ok':'pending')}</div><div class="vj-deck-slot" data-vslot="deck-${deck}"></div><div class="pillbar spaced">${button(v.playing?'❚❚ Pausar':'▶ Reproducir','video-play',{deck},'primary')}${button('CUE','video-cue',{deck})}${button(v.loop?'LOOP ✓':'LOOP','video-loop',{deck},v.loop?'active':'')}<label class="btn">+ Cargar video ${deck}<input type="file" data-file="video-${deck}" accept="video/*" hidden></label></div>${vids.length?`<label class="field">Desde la biblioteca${sel('video-pick-'+deck,[['','— elegir video —'],...vids.map(t=>[t.id,t.name])],v.track&&vids.some(t=>t.id===v.track)?v.track:'',`data-change="video-pick" data-deck="${deck}"`)}</label>`:''}${slider('seek','Posición',v.seek,0,100,`data-change="video-seek" data-deck="${deck}"`)}<small>${esc(track?.name||'Carga un video del equipo o elígelo de la biblioteca')}</small></section>`}
function videoComposition(preview=false){return `<div class="video-output vj-out" data-output="${preview?'preview':'program'}"><div class="vj-slot" data-vslot="${preview?'preview':'program'}"></div><div class="overlay">${preview?'MEZCLA A/B · '+(state.videoMix)+'% hacia B':state.videoLive?'PROGRAMA LOCAL · NO SE TRANSMITE':'PROGRAMA DETENIDO'}</div></div>`}
function videoPage(){const imgs=state.tracks.filter(t=>t.kind==='image'&&mediaUrls.has(t.id));return `${pageTitle('Mezcladora de video / VJ','Dos decks de video, mezcla por GPU, transiciones, efectos, texto y logo.',tag('MEZCLA LOCAL · NO SE TRANSMITE','demo'))}${typeof onedrivePanel==='function'&&odEnabled()?onedrivePanel():''}<div class="grid2">${videoControls('A')}${videoControls('B')}</div><section class="panel spaced"><div class="panel-head"><h2>Mezcladora audiovisual</h2>${tag(state.videoTrans.toUpperCase(),'blue')}</div><div class="grid2"><div><h3>MEZCLA · PREPARAR</h3>${videoComposition(true)}</div><div><h3>SALIDA DE PROGRAMA</h3>${videoComposition(false)}</div></div><div class="formrow spaced"><div>${slider('video-cross','A ↔ B',state.videoMix,0,100,'data-change="video-cross"')}</div><label class="field">Transición${sel('video-transition',[['fade','Desvanecer'],['cut','Corte'],['wipe','Barrido']],state.videoTrans,'data-change="video-transition"')}</label><label class="field">Salida${sel('video-output',[['local','Monitor local'],['screen-2','Pantalla 2 (proyector)'],['stream','Internet (fase V5)']],'local','data-change="video-output"')}</label></div><div class="pillbar">${button('▶ Enviar a programa','video-take',{},'primary')}${button('■ Detener programa local','video-stop')}${button('⛶ Pantalla completa','video-fullscreen')}${button('Sincronizar reproductores','video-sync')}</div>${p2Controls()}<div class="callout spaced">Compositor: <b id="vj-mode">—</b> · <span id="vj-fps">midiendo…</span>. La mezcla se hace en este navegador. La pantalla 2 la muestra en el proyector del mismo equipo; la transmisión por internet llega en la V5. El audio de la música no depende del video.</div></section><section class="panel spaced"><h2>Efectos y composición visual</h2><div class="formrow vj-fxrow"><label class="field">Efecto visual${sel('visual-fx',[['none','Ninguno'],['brightness','Brillo'],['blur','Desenfoque'],['glitch','Glitch']],state.videoFx,'data-change="visual-fx"')}</label><div>${slider('video-fx-amount','Intensidad',state.videoFxAmount,0,100,'data-change="video-fx-amount"')}</div></div><div class="formrow">${field('presentation-caption','Texto de superposición',state.videoCaption,'text','data-change="caption" maxlength="80" placeholder="Título para evento"')}<label class="field">Logo${sel('video-logo',[['','Sin logo'],...imgs.map(t=>[t.id,t.name])],state.videoLogo,'data-change="video-logo"')}</label></div><small>${imgs.length?'El logo se toma de las imágenes de la biblioteca.':'Para usar un logo, importa una imagen (PNG con fondo transparente) en la Biblioteca.'}</small><div class="spaced">${button('Abrir eventos / presentaciones','navigate',{page:'eventos'})}</div></section>`}
function eventPage(){return `${pageTitle('Eventos y presentaciones','Organiza un evento, administra cues y envía órdenes al servicio audiovisual.') }<div class="grid2"><section class="panel"><h2>Calendario de eventos</h2><form data-form="event"><div class="formrow">${field('name','Nombre de evento','','text','required')}${field('date','Fecha','','date','required')}${field('venue','Lugar','', 'text','required')}${field('start','Hora de inicio','18:00','time','required')}</div><button class="primary" type="submit">+ Crear evento</button></form><div class="divider"></div>${state.events.map(e=>`<div class="listrow"><div><strong>${esc(e.name)}</strong><small>${esc(e.date)} · ${esc(e.start)} · ${esc(e.venue)}</small></div>${button('Eliminar','event-delete',{id:e.id},'danger')}</div>`).join('')||'<div class="empty">Sin eventos programados.</div>'}</section><section class="panel"><h2>Cue sheet y presentaciones</h2><form data-form="cue"><div class="formrow">${field('time','Hora','19:15','time','required')}${field('name','Escena / presentación','','text','required')}<label class="field">Tipo${sel('kind',['Video','Imagen','Presentación','Audio','Micrófono'],'Video')}</label></div><button type="submit" class="primary">+ Agregar cue</button></form><div class="divider"></div>${state.cuesheets.map(c=>`<div class="listrow"><div><strong>${esc(c.time)} · ${esc(c.name)}</strong><small>${esc(c.kind)}</small></div><div class="actions">${button('Preparar','cue-prepare',{id:c.id})}${button('Ejecutar','cue-execute',{id:c.id},'primary')}${button('×','cue-delete',{id:c.id},'danger')}</div></div>`).join('')||'<p class="muted">Sin cues. Agrega escenas para preparar su ejecución.</p>'}<div class="callout spaced">La orden de ejecutar un cue se emite en modo MOCK: no envía diapositivas ni archivos a una salida real.</div></section></div><section class="panel spaced"><h2>Recursos audiovisuales</h2><div class="pillbar">${button('Mezcladora de video','navigate',{page:'video'})}${button('Biblioteca multimedia','navigate',{page:'biblioteca'})}${button('Configurar pantallas','navigate',{page:'configuracion'})}</div></section>`}
function microphonesPage(){return `${pageTitle('Micrófonos y dispositivos','Canales de entrada independientes, ganancia, EQ y políticas de talkover.') }<div class="grid2">${state.mics.map(m=>`<section class="panel"><div class="panel-head"><h2>🎙 ${esc(m.name)}</h2>${tag(m.enabled?'HABILITADO':'DESHABILITADO',m.enabled?'ok':'pending')}</div><div class="stack-sm">${slider('gain','Ganancia',m.gain,0,100,`data-change="mic-gain" data-id="${m.id}"`)}${slider('hi','EQ HI',m.hi,-12,12,`data-change="mic-hi" data-id="${m.id}"`)}${slider('low','EQ LOW',m.low,-12,12,`data-change="mic-low" data-id="${m.id}"`)}<div class="pillbar">${button(m.enabled?'Deshabilitar':'Habilitar','mic-enable',{id:m.id},m.enabled?'active':'')}${button(m.mute?'MUTE ACTIVO':'MUTE OFF','mic-mute',{id:m.id},m.mute?'':'active')}</div></div></section>`).join('')}</div><section class="panel spaced"><h2>Entradas y salidas de audio</h2><div class="pillbar">${button('Solicitar permiso de micrófono','mic-permission',{},'primary')}${button('Enumerar dispositivos','devices-list')}${button(state.talkover?'Talkover ON':'Talkover OFF','talkover',{},state.talkover?'active':'')}</div><div class="callout spaced">Los canales muestran controles operativos y comandos API. El permiso permite detectar micrófonos; esta versión NO envía audio de micrófono al master ni a Icecast. La preescucha independiente y múltiples entradas requieren enrutamiento del motor C++.</div><div id="device-list" class="muted spaced">Dispositivos pendientes de autorización o enumeración.</div></section>`}
function effectTemplate(f){let type=String(f.type||'CustomFX').replace(/[^a-zA-Z0-9_]/g,'');return `/** AUDIT SOUND — plantilla para un efecto DSP (${type}) */\nexport const ${type}Effect = {\n  id: '${type.toLowerCase()}',\n  name: '${type}',\n  version: '0.1.0',\n  parameters: [{ id:'wet', min:0, max:1, initial:0.25 }],\n  process(context, input, parameters) {\n    // TODO: implementar algoritmo DSP y pruebas en el motor de audio.\n    throw new Error('DSP no implementado');\n  }\n};`}
function effectsPage(){return `${pageTitle('Efectos profesionales FX','Dos bancos configurables y un generador de plantillas para ampliar el motor DSP.') }<div class="grid2">${state.fx.map(f=>`<section class="panel"><div class="panel-head"><h2>◈ BANCO FX${f.id}</h2>${button(f.on?'ACTIVO':'DESACTIVADO','fx-toggle',{id:f.id},f.on?'active':'')}</div><div class="stack-sm"><label class="field">Efecto${sel('type',['Echo','Filter','Flanger','Reverb','Delay','Bitcrusher','Phaser','Custom'],f.type,`data-change="fx-type" data-id="${f.id}"`)}</label><label class="field">Canal de destino${sel('channel',['A','B','Master','MIC1','MIC2','MIC3','MIC4','Video'],f.channel,`data-change="fx-channel" data-id="${f.id}"`)}</label>${slider('wet','DRY / WET',f.wet,0,100,`data-change="fx-wet" data-id="${f.id}"`)}${slider('parameter','Parámetro 1',f.parameter,0,100,`data-change="fx-param" data-id="${f.id}"`)}<label class="toggle"><input type="checkbox" data-change="fx-sync" data-id="${f.id}" ${f.bpmSync?'checked':''}>Sincronizar a BPM</label>${button('Guardar preset','fx-save-preset',{id:f.id})}</div><div class="callout spaced">FX${f.id} emite comandos de control. No procesa efectos profesionales por sí solo; conectar DSP al motor.</div></section>`).join('')}</div><div class="grid2 spaced"><section class="panel"><h2>Biblioteca de presets</h2>${state.fxPresets.map(p=>`<div class="listrow"><div><strong>${esc(p.name)}</strong><small>FX${p.bank} · ${esc(p.type)} · ${p.wet}%</small></div><div class="actions">${button('Aplicar','fx-apply-preset',{id:p.id})}${button('×','fx-remove-preset',{id:p.id},'danger')}</div></div>`).join('')||'<div class="empty">Todavía no hay presets.</div>'}</section><section class="panel"><h2>Generador de nuevas extensiones FX</h2><p class="muted">Genera una plantilla JavaScript descargable para desarrollar un efecto en el backend, sin ejecutar código arbitrario.</p><form data-form="fx-generator"><div class="formrow">${field('name','Nombre técnico del efecto','SpatialEcho','text','required pattern="[A-Za-z][A-Za-z0-9_]{2,35}"')}<label class="field">Tipo base${sel('type',['Filter','Echo','Reverb','Delay','Custom'],'Custom')}</label></div><button type="submit" class="primary">Generar plantilla de código</button></form>${state.fxCustom.map(f=>`<div class="listrow"><strong>${esc(f.name)}</strong>${button('Descargar .js','fx-download-code',{id:f.id})}</div>`).join('')}<small>Una plantilla no implica un algoritmo DSP funcional. Su implementación debe revisarse y probarse.</small></section></div>`}
function livePage(){return `${pageTitle('Escuchar en vivo','Conecta un reproductor HTML5 a una URL autorizada; no inicia transmisión en el servidor.') }<div class="grid2"><section class="panel"><div class="center" style="padding:25px 15px;background:radial-gradient(circle,#1c473a,#0d1929);border-radius:13px"><div class="brand" style="font-size:30px">AUDIT <em>SOUND</em></div><div style="font-size:70px;color:#9af971;margin:18px 0">◉</div><h2>Reproductor en vivo</h2>${tag(state.streamConnected?'REPRODUCCIÓN LOCAL':'SIN SEÑAL',state.streamConnected?'ok':'pending')}<p class="muted spaced">La reproducción depende de una fuente HTTPS compatible con el navegador y de las políticas CORS.</p></div><p id="live-now" class="spaced">${state.streamConnected?'● Sonando: <b>'+esc(safeUrl(state.streamUrl)||'')+'</b>':'Pulsa <b>Reproducir</b> para escuchar la transmisión.'}</p><div class="pillbar">${button('▶ Reproducir','stream-play',{},'primary')}${button('■ Detener','stream-stop')}${button('Copiar enlace','stream-copy')}</div></section><section class="panel"><h2>Configuración de escucha</h2><form data-form="stream"><label class="field">URL de transmisión HTTP(S)${field('streamUrl','',state.streamUrl,'url','placeholder="https://ejemplo/stream.mp3" required')}</label><button type="submit" class="primary">Guardar fuente de audio</button></form><div class="statuslist spaced"><div>Transmisión ${state.streamConnected?tag('SONANDO','ok'):tag('DETENIDA','pending')}</div><div>Sesión remota ${tag('NO ESTABLECIDA','pending')}</div><div>Reproducción al bloquear móvil ${tag('VALIDAR EN DISPOSITIVO','demo')}</div><div>Streaming 24/7 ${tag('REQUIERE MOTOR SERVIDOR','pending')}</div></div><div class="callout spaced">La interfaz no transmite audio del DJ. La emisión real debe salir del motor C++ hacia Icecast, con las licencias musicales correspondientes.</div></section></div>`}
function analyticsPage(){let cmds=state.logs.length,users=state.users.length,playing=['A','B'].filter(d=>state.deck[d].playing).length;return `${pageTitle('Analítica y observabilidad','Indicadores exclusivos de esta sesión local; no equivalen a métricas operativas.') }<div class="grid4">${[[cmds,'Eventos de interfaz'],[state.tracks.length,'Recursos en biblioteca'],[state.queue.length,'Pistas en cola'],[playing,'Decks reproduciendo'],[users,'Usuarios de demostración'],[state.events.length,'Eventos registrados'],[state.agentHistory.length,'Decisiones IA simuladas'],['0','Tokens API consumidos']].map(([v,t])=>`<div class="kpi"><strong>${v}</strong><span>${t}</span></div>`).join('')}</div><section class="panel spaced"><div class="panel-head"><h2>Historial reciente de comandos</h2>${button('Exportar CSV','export-events',{},'primary')}</div><div class="tablewrap"><table><thead><tr><th>Hora</th><th>Comando</th><th>Contrato</th><th>Estado</th></tr></thead><tbody>${state.logs.slice(0,20).map(e=>`<tr><td>${esc(e.at.slice(11,19))}</td><td>${esc(e.name)}</td><td class="mono">${esc(e.endpoint)}</td><td>${tag(e.status)}</td></tr>`).join('')||'<tr><td colspan="4">Sin comandos en esta sesión.</td></tr>'}</tbody></table></div></section>`}
function configurationPage(){return `${pageTitle('Configuración general','Separa endpoints de infraestructura, preferencias del navegador y permisos.') }<div class="grid2"><section class="panel"><h2>Conectividad del backend</h2><form data-form="config"><label class="field">Endpoint REST de Audit Sound${field('apiUrl','',state.settings.apiUrl,'url','placeholder="https://auditsound.ejemplo/api/v1"')}</label><div class="formrow"><label class="field">Idioma${sel('language',[['es','Español'],['en','English (futuro)']],state.settings.language)}</label><label class="field">Salida de audio${sel('audioDevice',[['default','Predeterminada']],state.settings.audioDevice)}</label></div><label class="toggle"><input type="checkbox" name="telemetry" ${state.settings.telemetry?'checked':''}>Autorizar telemetría (sin enviar datos actualmente)</label><div class="pillbar spaced"><button class="primary" type="submit">Guardar configuración</button>${button('Probar /health','probe-health')}${button('Exportar JSON','export-config')}</div></form><div class="divider"></div><p>Estado: <strong>${esc(state.apiStatus)}</strong></p><small>La prueba de salud solo consulta /health por solicitud explícita. No se guardan tokens, claves ni contraseñas.</small></section><section class="panel"><h2>Arquitectura y límites</h2><div class="statuslist"><div>Audio Engine C++17 ${tag('NO CONECTADO','pending')}</div><div>AutoMix ${tag('NO CONECTADO','pending')}</div><div>WebAssembly / AudioWorklet ${tag('PENDIENTE','pending')}</div><div>Icecast ${tag('NO CONECTADO','pending')}</div><div>Qwen local ${tag('NO CONECTADO','pending')}</div><div>DeepSeek API ${tag('NO CONECTADO','pending')}</div><div>Control remoto móvil ${tag('PENDIENTE DE PRUEBAS','demo')}</div></div><div class="divider"></div>${button('Ver contratos API','navigate',{page:'diagnostico'})}</section></div>`}
function usersPage(){const shown=state.users.filter(u=>(u.name+' '+u.email).toLowerCase().includes(state.usersQuery.toLowerCase()));return `${pageTitle('Usuarios y organizaciones','Administración local de demostración. El acceso seguro lo define el backend.') }<div class="grid2"><section class="panel"><h2>Organización</h2><form data-form="organization">${field('organization','Razón social / organización',state.organization,'text','required')}<button class="primary" type="submit">Guardar organización</button></form><div class="divider"></div><h2>Nuevo usuario</h2><form data-form="user"><div class="formrow">${field('name','Nombre','','text','required')}${field('email','Correo electrónico','','email','required')}<label class="field">Rol${sel('role',Object.keys(state.roles),'DJ')}</label></div><button type="submit" class="primary">+ Crear usuario demo</button></form></section><section class="panel"><h2>Directorio de usuarios</h2>${field('user-search','Buscar usuario',state.usersQuery,'text','data-filter="users-query"')}<div class="divider"></div>${shown.map(u=>`<div class="listrow"><div><strong>${esc(u.name)}</strong><small>${esc(u.email)} · ${esc(u.role)}</small></div><div class="actions">${button(u.enabled?'Desactivar':'Activar','user-toggle',{id:u.id})}${button('×','user-delete',{id:u.id},'danger')}</div></div>`).join('')||'<p class="muted">Sin resultados.</p>'}<div class="callout spaced">Los usuarios creados aquí no tienen credenciales reales ni conceden acceso a la aplicación en producción.</div></section></div>`}
function rolesPage(){const perms=[['control','Control de mezcladora'],['content','Biblioteca y playlists'],['agent','Agente DJ'],['settings','Configuración'],['billing','Facturación'],['users','Gestión de usuarios']];return `${pageTitle('Roles y permisos','Matriz RBAC editable, lista para conectar a validación de autorización en backend.') }<div class="panel"><div class="tablewrap"><table><thead><tr><th>Permiso</th>${Object.keys(state.roles).map(r=>`<th>${esc(r)}</th>`).join('')}</tr></thead><tbody>${perms.map(([code,label])=>`<tr><td><strong>${label}</strong></td>${Object.entries(state.roles).map(([role,arr])=>`<td><input type="checkbox" aria-label="${esc(label)} · ${esc(role)}" data-change="permission" data-role="${esc(role)}" data-permission="${code}" ${arr.includes(code)?'checked':''}></td>`).join('')}</tr>`).join('')}</tbody></table></div><div class="callout spaced">La matriz es persistente en el navegador pero no reemplaza la autorización del servidor. Los endpoints deben verificar permisos por cada operación.</div>${button('Restaurar valores predeterminados','roles-reset')}</div>`}
function licensesPage(){return `${pageTitle('Licencias y suscripciones','Gestiona estados de licencia de prueba sin ejecutar pagos ni activar servicios externos.') }<div class="grid2"><section class="panel"><h2>Licencias registradas</h2>${state.licenses.map(l=>`<div class="license" style="margin-bottom:10px"><div class="flex between"><h3>${esc(l.name)}</h3>${tag(l.active?'ACTIVA DEMO':'SUSPENDIDA',l.active?'ok':'bad')}</div><p class="mono muted">${esc(l.key)}</p><small>Plan: ${esc(l.plan)}</small><div class="pillbar spaced">${button(l.active?'Suspender':'Reactivar','license-toggle',{id:l.id})}${button('Eliminar','license-delete',{id:l.id},'danger')}</div></div>`).join('')}${button('+ Licencia de demostración','license-new',{},'primary')}</section><section class="panel"><h2>Límites de uso</h2><div class="statuslist"><div>Usuarios activos ${state.users.filter(u=>u.enabled).length}</div><div>Sesiones en reproducción ${['A','B'].filter(d=>state.deck[d].playing).length}</div><div>Invocaciones DeepSeek <b>0</b></div><div>Costos de modelo local <span>Sin medición</span></div></div><div class="callout spaced">Los límites son visuales hasta integrarlos con el sistema de licenciamiento del backend.</div>${button('Gestionar planes','navigate',{page:'planes'})}</section></div>`}
function plansPage(){return `${pageTitle('Planes comerciales y precios','Catálogo editable de planes SaaS, sin cobros reales ni pasarelas de pago.') }<div class="grid3">${state.plans.map(p=>`<section class="panel ${p.id==='pro'?'cardselected':''}"><div class="flex between"><h2>${esc(p.name)}</h2>${tag(p.active?'VISIBLE':'OCULTO',p.active?'ok':'pending')}</div><h1 style="margin:15px 0">$${Number(p.price).toFixed(2)}<small>/mes · referencial</small></h1><p>${esc(p.limits)}</p><p class="muted">${p.seats} usuario(s)</p><div class="stack-sm">${p.features.map(f=>`<div>✓ ${esc(f)}</div>`).join('')}</div><div class="pillbar spaced">${button('Editar','plan-edit',{id:p.id})}${button(p.active?'Ocultar':'Mostrar','plan-toggle',{id:p.id})}</div></section>`).join('')}</div><section class="panel spaced"><h2>Crear nuevo plan</h2><form data-form="plan"><div class="formrow">${field('name','Nombre del plan','','text','required')}${field('price','Precio mensual referencial','29','number','min="0" step="0.01" required')}${field('seats','Usuarios','3','number','min="1" max="999" required')}${field('limits','Descripción de límites','','text','required')}</div><button class="primary" type="submit">+ Crear plan</button></form><div class="callout spaced">Los precios aquí son datos de ejemplo para configurar el producto, no ofertas comerciales publicadas.</div></section>`}
function billingPage(){return `${pageTitle('Facturación y administración SaaS','Borradores de factura sin emisión fiscal ni transacciones financieras.') }<div class="grid2"><section class="panel"><h2>Crear borrador</h2><form data-form="invoice"><div class="formrow">${field('customer','Cliente / razón social','','text','required')}<label class="field">Plan${sel('plan',state.plans.map(p=>[p.id,p.name]),state.plans[0]?.id)}</label>${field('amount','Importe referencial','19','number','min="0" step="0.01" required')}</div><button class="primary" type="submit">Crear borrador de factura</button></form><div class="callout spaced">No se emite comprobante tributario ni se registra pago real. Para producción se necesita módulo de facturación compatible con normativa y proveedor aprobado.</div></section><section class="panel"><h2>Historial de borradores</h2>${state.invoiceDrafts.map(d=>`<div class="listrow"><div><strong>${esc(d.customer)}</strong><small>${esc(d.plan)} · ${esc(d.created)} · BORRADOR</small></div><div class="actions"><strong>$${Number(d.amount).toFixed(2)}</strong>${button('CSV','invoice-export',{id:d.id})}${button('×','invoice-delete',{id:d.id},'danger')}</div></div>`).join('')||'<div class="empty">No hay borradores.</div>'}</section></div>`}
function diagnosePage(){return `${pageTitle('Diagnóstico técnico y contratos','Pruebas locales verificables, eventos normalizados y dependencias externas declaradas.') }<div class="grid4">${[['20','Pantallas navegables'],[Object.keys(API).length,'Contratos de operación'],[String(state.logs.length),'Eventos registrados'],['0','Servicios reales conectados']].map(([v,t])=>`<div class="kpi"><strong>${v}</strong><span>${t}</span></div>`).join('')}</div><section class="panel spaced"><div class="panel-head"><h2>Registro de comandos de integración</h2><div class="pillbar">${button('Exportar eventos JSON','export-events-json')}${button('Limpiar','log-clear',{},'danger')}</div></div><div class="tablewrap"><table><thead><tr><th>ID correlación</th><th>Acción</th><th>Contrato</th><th>Estado</th></tr></thead><tbody>${state.logs.slice(0,40).map(e=>`<tr><td class="mono">${esc(e.id)}</td><td>${esc(e.name)}</td><td class="mono">${esc(e.endpoint)}</td><td>${tag(e.status)}</td></tr>`).join('')||'<tr><td colspan="4">Sin eventos.</td></tr>'}</tbody></table></div></section><div class="grid2 spaced"><section class="panel"><h2>Conectividad actual</h2><div class="statuslist">${['Motor C++','Qwen local','DeepSeek API','Control WS','Icecast','Facturación','Media en nube'].map(t=>`<div>${t}${tag('NO CONECTADO','pending')}</div>`).join('')}</div>${button('Configurar endpoint','navigate',{page:'configuracion'})}</section><section class="panel"><h2>Pruebas disponibles</h2><p class="muted">El paquete contiene tests de navegador con Playwright Python, scripts de validación y matriz de trazabilidad.</p>${button('Ejecutar diagnóstico de UI','selftest',{},'primary')}<div class="divider"></div><div id="selftest-output" class="mono muted">Pendiente de ejecutar.</div></section></div>`}
function renderPage(){switch(state.page){case'inicio':return homePage();case'consola':return consolePage();case'sencilla':return simplePage();case'biblioteca':return libraryPage();case'playlists':return playlistsPage();case'automatizacion':return automationPage();case'agente':return agentPage();case'video':return videoPage();case'eventos':return eventPage();case'microfonos':return microphonesPage();case'efectos':return effectsPage();case'en-vivo':return livePage();case'analitica':return analyticsPage();case'configuracion':return configurationPage();case'usuarios':return usersPage();case'roles':return rolesPage();case'licencias':return licensesPage();case'planes':return plansPage();case'facturacion':return billingPage();case'diagnostico':return diagnosePage();default:return homePage()}}
function render(){root.innerHTML=state.logged?appView():loginView();root.querySelectorAll('button,input,select,textarea').forEach((el,i)=>{if(!el.id)el.id='as-control-'+i}); if(state.logged&&state.page==='video')syncVideoScreens();if(state.logged&&state.page==='agente'){let x=document.getElementById('agent-chat');if(x)x.scrollTop=x.scrollHeight}if(state.logged&&state.page==='consola'){let x=document.getElementById('compact-chat');if(x)x.scrollTop=x.scrollHeight}}

function initAudio(){if(audioGraph)return audioGraph;const AC=window.AudioContext||window.webkitAudioContext;if(!AC)throw Error('Web Audio API no disponible');const ctx=new AC();const g={ctx,channels:{},master:ctx.createGain()};g.master.connect(ctx.destination);for(const side of ['A','B']){const s=ctx.createMediaElementSource(audioEls[side]);const low=ctx.createBiquadFilter(),mid=ctx.createBiquadFilter(),hi=ctx.createBiquadFilter(),gain=ctx.createGain(),cross=ctx.createGain();low.type='lowshelf';low.frequency.value=260;mid.type='peaking';mid.frequency.value=1000;mid.Q.value=0.8;hi.type='highshelf';hi.frequency.value=4200;s.connect(low);low.connect(mid);mid.connect(hi);hi.connect(gain);gain.connect(cross);cross.connect(g.master);g.channels[side]={s,low,mid,hi,gain,cross}}audioGraph=g;applyAudio();return g}
function applyAudio(){if(LIVE.on&&LIVE.bridge){const b=LIVE.bridge,cx=state.audioCross/100;b.master(state.master/100);b.xfader(cx);for(const s of ['A','B']){const d=state.deck[s],i=DECK_IDX[s];b.eq(i,d.eq.low,d.eq.mid,d.eq.hi);b.gain(i,(d.eq.gain||0)/100);b.fader(i,(d.eq.fader||0)/100);b.rate(i,d.rate/100);b.keylock(i,!!d.keylock);}return;}if(!audioGraph)return;let {ctx,channels,master}=audioGraph;master.gain.setTargetAtTime(state.master/100,ctx.currentTime,.012);const cross=state.audioCross/100;for(const s of ['A','B']){let d=state.deck[s],c=channels[s];c.low.gain.value=d.eq.low;c.mid.gain.value=d.eq.mid;c.hi.gain.value=d.eq.hi;c.gain.gain.value=(d.eq.gain/100)*(d.eq.fader/100);c.cross.gain.value=s==='A'?Math.cos(cross*Math.PI/2):Math.sin(cross*Math.PI/2);audioEls[s].playbackRate=d.rate/100}}
function trackFor(id){return state.tracks.find(t=>t.id===id)}
function addTrackFromFile(file){if(!file||!(file.type.startsWith('audio/')||file.type.startsWith('video/')||file.type.startsWith('image/')))throw Error('Solo se permiten archivos de audio, video o imagen');let type=file.type.split('/')[0],id=uid('media'),item={id,name:file.name.replace(/\.[^.]+$/,''),artist:'Importado desde el equipo',kind:type,genre:'Local',bpm:120,duration:0,src:null,demo:false};mediaUrls.set(id,URL.createObjectURL(file));mediaFiles.set(id,file);state.tracks.push(item);command('catalog.import',{id,name:item.name,type,status:'archivo local'},'LOCAL');if(type==='audio')analyzeAndStore(item,file);else videoLibPut(item,file);return item}
async function loadToDeck(id,deck){let track=trackFor(id);if(!track)throw Error('Pista no encontrada');if(track.kind==='audio'){const el=audioEls[deck];el.pause();if(LIVE.on&&LIVE.bridge){let payload=mediaFiles.get(track.id);if(!payload){const lib=LIBX();if(lib){try{const b=await lib.getBytes(track.id);if(b)payload=b;}catch(e){}}}if(!payload&&track.od){try{const r=await fetch(mediaUrls.get(track.id));if(r.ok)payload=await r.arrayBuffer();}catch(e){}}if(!payload){toast('La referencia demo no tiene audio real. Importa un archivo primero.',true);return}LIVE.bridge.load(DECK_IDX[deck],payload,track.name);}else{let src=mediaUrls.get(track.id);if(!src){const lib=LIBX();if(lib){try{const b=await lib.getBytes(track.id);if(b){src=URL.createObjectURL(new Blob([b],{type:track.type||'audio/mpeg'}));mediaUrls.set(track.id,src);}}catch(e){}}}if(!src){toast('La referencia demo no tiene audio real. Importa un archivo primero.',true);return}el.src=src;el.load();}state.deck[deck].track=id;state.deck[deck].playing=false;state.deck[deck].cues={};state.deck[deck].bpm=track.bpm||120;command('catalog.queue',{op:'assign',id,deck})}else if(track.kind==='video'){state.video[deck].track=id;state.video[deck].playing=false;state.video[deck].seek=0;vjLoad(deck,id);command('video.transport',{op:'load',id,deck})}else{toast('Esta imagen puede usarse en eventos; no es un archivo de audio o video reproducible.',true);return}toast(`${track.name} asignado al deck ${deck}`);render()}
function updateRole(role,permission,on){const p=state.roles[role];if(!p)return;const i=p.indexOf(permission);if(on&&i<0)p.push(permission);if(!on&&i>=0)p.splice(i,1);command('iam.roles',{role,permission,enabled:on})}
function syncVideoScreens(){/* V1: los reproductores viven en el compositor (07-video-compositor.js) */}
function exportText(filename,text,mime='application/json'){let blob=new Blob([text],{type:mime}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1500)}
function addChat(text){if(typeof agentLive==='function'&&agentLive()){state.chat.push({who:'user',text});state.chat.push({who:'system',label:'Agente DJ',text:'Consultando al agente…'});const idx=state.chat.length-1;command('agent.command',{text,route:state.agentModel,policy:'agente real'},'LIVE');render();agentIntent(text,idx);return}state.chat.push({who:'user',text});state.chat.push({who:'system',text:copilotReply(text)});state.chat=state.chat.slice(-40);command('agent.command',{text,route:state.agentModel,policy:'recomendación local'},'LOCAL');save();render();toast('Copiloto local (Camelot · BPM · energía).')}
function updateArraysMove(arr,index,dir){let j=index+dir;if(j<0||j>=arr.length)return;[arr[index],arr[j]]=[arr[j],arr[index]]}
async function act(a){const n=a.action;const deck=a.deck;const id=a.id;try{
 switch(n){
 case 'guest':state.logged=true;state.page='inicio';render();hydrateLibrary();toast('Acceso de demostración; no hay autenticación.');break;
 case 'logout':if(ccEnabled()){ccLogout();break}state.logged=false;for(const s of ['A','B']){audioEls[s].pause();if(LIVE.on&&LIVE.bridge)LIVE.bridge.play(DECK_IDX[s],false);state.deck[s].playing=false}render();break;
 case 'engine-live':await toggleLive();break;
 case 'navigate':if(!pages.some(x=>x[0]===a.page))throw Error('Pantalla no encontrada');state.page=a.page;state.mobileNav=false;render();window.scrollTo(0,0);break;
 case 'mobile-nav':state.mobileNav=!state.mobileNav;render();break;
 case 'go-agent':state.page='agente';render();break;
 case 'set-mode':state.mode=a.mode;command('agent.mode',{mode:state.mode});render();toast('Modo '+state.mode+' actualizado en interfaz, sin reinicio de audio.');break;
 case 'content':state.content=a.kind;if(a.kind==='video')state.page='video';if(a.kind==='presentaciones')state.page='eventos';render();break;
 case 'deck-play':{
  const d=state.deck[deck];if(LIVE.on){if(!d.track){toast('Carga un archivo de audio real en Deck '+deck,true);return}try{await liveStart()}catch(e){toast(e.message,true);return}d.playing=!d.playing;LIVE.bridge.play(DECK_IDX[deck],d.playing);command(d.playing?'transport.play':'transport.pause',{deck});render();break}const el=audioEls[deck];if(!el.src){toast('Carga un archivo de audio real en Deck '+deck,true);return}await initAudio().ctx.resume();if(el.paused){await el.play();d.playing=true;command('transport.play',{deck})}else{el.pause();d.playing=false;command('transport.pause',{deck})}render();break}
 case 'deck-cue':{if(LIVE.on&&LIVE.bridge){LIVE.bridge.cue(DECK_IDX[deck]);state.deck[deck].playing=false;command('transport.cue',{deck,position:0},'LOCAL');render();break}const el=audioEls[deck];el.pause();el.currentTime=0;state.deck[deck].playing=false;command('transport.cue',{deck,position:0},'LOCAL');render();break}
 case 'deck-sync':state.deck[deck].sync=!state.deck[deck].sync;const other=deck==='A'?'B':'A';if(state.deck[deck].sync){let ratio=state.deck[other].bpm/Math.max(1,state.deck[deck].bpm);state.deck[deck].rate=Math.round(Math.min(120,Math.max(80,ratio*100)));applyAudio()}command('transport.sync',{deck,sync:state.deck[deck].sync});render();break;
 case 'deck-keylock':state.deck[deck].keylock=!state.deck[deck].keylock;if(LIVE.on&&LIVE.bridge)LIVE.bridge.keylock(DECK_IDX[deck],state.deck[deck].keylock);command('transport.keylock',{deck,enabled:state.deck[deck].keylock});toast(LIVE.on?('Keylock '+(state.deck[deck].keylock?'ON':'OFF')+' (motor WASM)'):'Keylock: solo control UI; DSP C++ requerido.');render();break;
 case 'deck-beatjump':{let nbeats=Number(a.beats)||4;if(LIVE.on&&LIVE.bridge){LIVE.bridge.beatjump(DECK_IDX[deck],nbeats);command('transport.beatjump',{deck,beats:nbeats});render();break}let el=audioEls[deck];el.currentTime=Math.max(0,Math.min(el.duration||0,el.currentTime+(nbeats*60/state.deck[deck].bpm)));command('transport.beatjump',{deck,beats:nbeats});render();break}
 case 'deck-hotcue':{let d=state.deck[deck],slot=Number(a.slot),i=DECK_IDX[deck];if(LIVE.on&&LIVE.bridge){if(d.cues[slot]===undefined){const p=LIVE.pos[deck]||0.0001;d.cues[slot]=p;LIVE.bridge.hotcueSet(i,slot-1,p);}else LIVE.bridge.hotcueJump(i,slot-1);command('transport.hotcue',{deck,slot,position:d.cues[slot]});render();break}let el=audioEls[deck];if(d.cues[slot]===undefined)d.cues[slot]=el.currentTime;else el.currentTime=d.cues[slot];command('transport.hotcue',{deck,slot,position:d.cues[slot]});render();break}
 case 'deck-monitor':state.deck[deck].cue=!state.deck[deck].cue;command('mixer.control',{channel:deck,monitor:state.deck[deck].cue});toast('CUE marcado. Una salida de audífonos separada requiere motor backend.');render();break;
 case 'queue-add':{let t=trackFor(id);if(!t)throw Error('Archivo no disponible');state.queue.push(id);command('catalog.queue',{op:'add',id});toast('Añadido a la cola');render();break}
 case 'queue-remove':state.queue.splice(Number(a.index),1);command('catalog.queue',{op:'remove',index:Number(a.index)});render();break;
 case 'queue-move':updateArraysMove(state.queue,Number(a.index),Number(a.dir));command('catalog.queue',{op:'reorder',queue:state.queue});render();break;
 case 'queue-clear':state.queue=[];command('catalog.queue',{op:'clear'});render();break;
 case 'load-deck':await loadToDeck(id,deck);break;
 case 'web-load':await loadWebResult(a.src,a.rid,a.deck);break;
 case 'favorite':state.favorites=state.favorites.includes(id)?state.favorites.filter(x=>x!==id):[...state.favorites,id];save();render();break;
 case 'track-delete':{let t=trackFor(id);if(!t)return;videoLibDelete(id);for(const dk of ['A','B'])if(state.video[dk].pres===id){state.video[dk].pres=null;state.video[dk].kind='video'}for(const dk of ['A','B'])if(state.video[dk].track===id){state.video[dk].track=null;state.video[dk].playing=false;vjLoad(dk,null)}if(state.videoLogo===id)state.videoLogo='';if(mediaUrls.has(id))URL.revokeObjectURL(mediaUrls.get(id));mediaUrls.delete(id);state.tracks=state.tracks.filter(t=>t.id!==id);state.queue=state.queue.filter(x=>x!==id);state.favorites=state.favorites.filter(x=>x!==id);for(const p of state.playlists)p.tracks=p.tracks.filter(x=>x!==id);if(t.kind==='presentation')vxPresSave();render();break}
 case 'playlist-new':{let name=window.prompt('Nombre de la playlist');if(!name?.trim())return;let p={id:uid('pl'),name:name.trim().slice(0,80),tracks:[]};state.playlists.push(p);state.playlistSelected=p.id;save();render();break}
 case 'playlist-select':state.playlistSelected=id;save();render();break;
 case 'playlist-rename':{let p=state.playlists.find(x=>x.id===id);if(!p)return;let name=window.prompt('Nuevo nombre',p.name);if(name?.trim())p.name=name.trim().slice(0,80);save();render();break}
 case 'playlist-delete':if(state.playlists.length<2){toast('Debe conservarse al menos una playlist.',true);return}state.playlists=state.playlists.filter(p=>p.id!==id);if(state.playlistSelected===id)state.playlistSelected=state.playlists[0].id;save();render();break;
 case 'playlist-add':{let pl=state.playlists.find(p=>p.id===state.playlistSelected);if(pl){pl.tracks.push(id);save();render()}break}
 case 'playlist-add-selected':{let selected=document.querySelector('select[name=playlist-track]')?.value;if(selected)await act({action:'playlist-add',id:selected});break}
 case 'playlist-remove':{let p=state.playlists.find(p=>p.id===state.playlistSelected);p?.tracks.splice(Number(a.index),1);save();render();break}
 case 'playlist-move':{let p=state.playlists.find(p=>p.id===state.playlistSelected);if(p)updateArraysMove(p.tracks,Number(a.index),Number(a.dir));save();render();break}
 case 'playlist-to-queue':{let p=state.playlists.find(p=>p.id===state.playlistSelected);if(p){state.queue.push(...p.tracks);command('catalog.queue',{op:'append-playlist',playlist:p.id,count:p.tracks.length});render();toast('Playlist añadida a la cola')}break}
 case 'segment-delete':state.segments=state.segments.filter(s=>s.id!==id);save();render();break;
 case 'agent-suggestion':addChat(a.prompt);break;
 case 'agent-clear':state.chat=[{who:'system',text:agentLive()?'Conversación reiniciada. El agente sigue conectado.':'Conversación reiniciada. Modelo sin conexión.'}];save();render();break;
 case 'agent-voice':voiceToggle();break;
 case 'agent-disconnect':agentDisconnect();break;
 case 'agent-connect-cc':agentConnect();break;
 case 'agent-refresh':agentRefreshStatus().then(()=>agentSyncProposals()).then(render);break;
 case 'agent-test-approval':if(agentLive()){agentTestProposal();break}state.agentHistory.push({id:uid('approval'),text:'Transición de prueba a género House',status:'pending'});save();render();break;
 case 'agent-approve':case 'agent-reject':{let h=state.agentHistory.find(h=>h.id===id);if(h&&h.srv){command('agent.approval',{id,status:n==='agent-approve'?'approved':'rejected'},'LIVE');break}if(h){h.status=n==='agent-approve'?'approved':'rejected';command('agent.approval',{id,status:h.status},'MOCK');save();render();toast('Decisión registrada; no se ejecutó ninguna transición.')}break}
 case 'video-play':{let el=vjVideo(deck),d=state.video[deck];if(!vjHasSource(deck)){toast('Carga un video real en el deck '+deck,true);return}if(el.paused){await el.play();d.playing=true}else{el.pause();d.playing=false}command('video.transport',{deck,op:d.playing?'play':'pause'},'LOCAL');render();break}
 case 'video-cue':{let el=vjVideo(deck);if(el){el.pause();el.currentTime=0}state.video[deck].playing=false;state.video[deck].seek=0;command('video.transport',{deck,op:'cue'},'LOCAL');render();break}
 case 'video-loop':state.video[deck].loop=!state.video[deck].loop;vjVideo(deck).loop=state.video[deck].loop;command('video.transport',{deck,op:'loop',enabled:state.video[deck].loop});render();break;
 case 'video-take':state.videoLive=true;state.programSource=state.videoMix<50?'A':'B';command('video.program',{source:state.programSource,crossfade:state.videoMix,transition:state.videoTrans},'LOCAL');render();toast(p2Open()?'Enviado a programa: se ve en la pantalla 2.':'Programa activado. Abre la pantalla 2 para verlo en el proyector.');break;
 case 'p2-open':case 'p2-close':case 'video-panic':await p2Action(n);break;
 case 'video-stop':state.videoLive=false;command('video.program',{op:'stop'},'LOCAL');render();break;
 case 'video-sync':{let a=vjVideo('A'),b=vjVideo('B');if(a&&b&&a.duration&&b.duration)b.currentTime=Math.min(a.currentTime,b.duration);command('video.transport',{op:'sync-local'},'LOCAL');toast('Sincronización aproximada de reproductores HTML5; sin precisión de cuadros.');break}
 case 'video-fullscreen':{let el=VJ.program&&VJ.program.isConnected?VJ.program:document.querySelector('[data-output=program]');if(el?.requestFullscreen)await el.requestFullscreen();else toast('La pantalla completa no está disponible.',true);break}
 case 'mic-enable':case 'mic-mute':case 'talkover':case 'mic-permission':case 'devices-list':case 'mic-monitor':case 'mic-stream':case 'mic-processing':await micAction(n,id);break;
 case 'fx-toggle':{let f=state.fx.find(f=>f.id===Number(id));if(f)f.on=!f.on;command('fx.control',{bank:id,enabled:f?.on},'LOCAL');save();render();if(f)fxChanged(f,true);break}
 case 'fx-save-preset':{let f=state.fx.find(f=>f.id===Number(id));if(!f)return;let name=window.prompt('Nombre del preset',f.type+' FX'+id);if(!name?.trim())return;state.fxPresets.push({id:uid('preset'),name:name.trim(),bank:f.id,type:f.type,channel:f.channel,wet:f.wet,parameter:f.parameter,bpmSync:f.bpmSync});command('fx.preset',{bank:f.id,name});save();render();break}
 case 'fx-apply-preset':{let p=state.fxPresets.find(p=>p.id===id);if(!p)return;let f=state.fx.find(f=>f.id===p.bank);if(f)Object.assign(f,{type:p.type,channel:p.channel,wet:p.wet,parameter:p.parameter,bpmSync:p.bpmSync});command('fx.control',{preset:id},'LOCAL');save();render();if(f)fxChanged(f,true);break}
 case 'fx-remove-preset':state.fxPresets=state.fxPresets.filter(p=>p.id!==id);save();render();break;
 case 'fx-download-code':{let f=state.fxCustom.find(f=>f.id===id);if(f)exportText(f.name+'.js',effectTemplate(f),'text/javascript');break}
 case 'stream-play':{let src=safeUrl(state.streamUrl);if(!src){toast('Introduce una URL de audio HTTP(S) válida.',true);return}const p=liveAudio();p.src=src;try{await p.play()}catch(e){state.streamConnected=false;render();toast('No se pudo reproducir la transmisión: '+(e.message||e),true);return}state.streamConnected=true;command('stream.status',{op:'listen',url:src},'LOCAL');render();break}
 case 'stream-stop':{const p=liveAudio();p.pause();p.removeAttribute('src');p.load();state.streamConnected=false;render();break}
 case 'stream-copy':if(state.streamUrl&&navigator.clipboard)await navigator.clipboard.writeText(state.streamUrl);else toast('Sin URL configurada.',true);break;
 case 'event-delete':state.events=state.events.filter(e=>e.id!==id);save();render();break;
 case 'cue-prepare':{let c=state.cuesheets.find(c=>c.id===id);command('event.cue',{id,action:'prepare'},'MOCK');toast('Cue "'+c?.name+'" preparado en interfaz (mock).');break}
 case 'cue-execute':case 'vx-clip':case 'vx-xlink':case 'vx-prev':case 'vx-next':case 'vx-cue-auto':case 'vx-cue-missed-ok':await vxAction(n,a);break;
 case 'cue-delete':state.cuesheets=state.cuesheets.filter(c=>c.id!==id);save();render();break;
 case 'user-toggle':{let u=state.users.find(x=>x.id===id);if(u)u.enabled=!u.enabled;command('iam.users',{op:'toggle',id});save();render();break}
 case 'user-delete':{if(id==='u1'){toast('La cuenta administrativa demo es obligatoria.',true);return}state.users=state.users.filter(u=>u.id!==id);command('iam.users',{op:'delete',id});save();render();break}
 case 'roles-reset':state.roles=JSON.parse(JSON.stringify(defaultRoles));command('iam.roles',{op:'reset'});save();render();break;
 case 'license-new':state.licenses.push({id:uid('license'),name:'Licencia de prueba',key:'DEMO-XXXX-'+String(state.licenses.length+1).padStart(4,'0'),active:true,plan:'Starter',demo:true});command('saas.licenses',{op:'create-demo'});save();render();break;
 case 'license-toggle':{let l=state.licenses.find(x=>x.id===id);if(l)l.active=!l.active;command('saas.licenses',{op:'toggle',id});save();render();break}
 case 'license-delete':state.licenses=state.licenses.filter(l=>l.id!==id);command('saas.licenses',{op:'delete',id});save();render();break;
 case 'plan-toggle':{let p=state.plans.find(x=>x.id===id);if(p)p.active=!p.active;command('saas.plans',{op:'toggle',id});save();render();break}
 case 'plan-edit':{let p=state.plans.find(x=>x.id===id);if(!p)return;let val=window.prompt('Precio mensual referencial (USD)',String(p.price));if(val===null)return;let num=Number(val);if(!Number.isFinite(num)||num<0||num>999999)throw Error('Precio inválido');p.price=num;command('saas.plans',{op:'edit',id,price:num});save();render();break}
 case 'invoice-export':{let d=state.invoiceDrafts.find(d=>d.id===id);if(d)exportText('borrador-'+id+'.csv','cliente,plan,importe,estado\n'+[JSON.stringify(d.customer),JSON.stringify(d.plan),d.amount,'BORRADOR'].join(','),'text/csv');break}
 case 'invoice-delete':state.invoiceDrafts=state.invoiceDrafts.filter(d=>d.id!==id);command('saas.invoices',{op:'delete-draft',id});save();render();break;
 case 'export-plan':exportText('audit-sound-plan.json',JSON.stringify({mode:state.mode,segments:state.segments,policies:state.agentRules},null,2));break;
 case 'export-config':exportText('audit-sound-config.json',JSON.stringify(state.settings,null,2));break;
 case 'export-events':exportText('audit-sound-comandos.csv','fecha,accion,contrato,estado\n'+state.logs.map(x=>[x.at,x.name,JSON.stringify(x.endpoint),x.status].join(',')).join('\n'),'text/csv');break;
 case 'export-events-json':exportText('audit-sound-eventos.json',JSON.stringify(state.logs,null,2));break;
 case 'log-clear':state.logs=[];render();break;
 case 'probe-health':{let url=safeUrl(state.settings.apiUrl);if(!url){toast('Configura primero un endpoint API HTTP(S).',true);return}state.apiStatus='Probando...';render();let base=url.replace(/\/$/,'');let dest=base.endsWith('/api/v1')?base+'/health':base+'/health';try{let res=await fetch(dest,{method:'GET',signal:AbortSignal.timeout(4500),credentials:'omit'});state.apiStatus=res.ok?'HTTP '+res.status+' (solo salud)':'Error HTTP '+res.status}catch(e){state.apiStatus='Sin conexión / CORS / timeout'}state.probeTime=new Date().toISOString();command('system.health',{url:dest,status:state.apiStatus},'CHECK');render();toast(state.apiStatus);break}
 case 'selftest':{let unique=new Set(pages.map(p=>p[0]));let hasControls=document.querySelectorAll('[data-action]').length;let checks=[['20 rutas',unique.size===20],['Contrato de eventos',Object.keys(API).length>30],['Controles interactivos',hasControls>0],['Imagen DJ',!!document.querySelector('.brand')]];let el=document.querySelector('#selftest-output');if(el)el.textContent=checks.map(([n,p])=>(p?'✓':'✗')+' '+n).join('\n');toast('Autodiagnóstico UI terminado. Revisar informe QA de navegador.');break}
 case 'od-home':await odHome();break;
 case 'od-open':await odOpen(a.id,a.name);break;
 case 'od-crumb':await odCrumb(Number(a.i));break;
 case 'od-refresh':await odLoadList();break;
 case 'od-load':await odLoad(a.id,a.name,a.kind,a.deck);break;
 default:toast('Acción sin controlador: '+n,true);console.warn('UNHANDLED_ACTION',n)
 }if(n!=='logout')save() }catch(e){console.error('Control error',n,e);toast(e?.message||'Error en operación',true)}}

function changeControl(el){const d=el.dataset,k=d.change;if(!k)return;let n=Number(el.value);try{switch(k){
 case 'deck-rate':state.deck[d.deck].rate=n;applyAudio();command('transport.pitch',{deck:d.deck,rate:n});break;
 case 'deck-loop':state.deck[d.deck].loop=n;if(LIVE.on&&LIVE.bridge)LIVE.bridge.loop(DECK_IDX[d.deck],n>0,n||4);command('transport.loop',{deck:d.deck,beats:n});break;
 case 'eq':{let key=d.field||el.name;state.deck[d.deck].eq[key]=n;applyAudio();command('mixer.control',{channel:d.deck,key,value:n});break}
 case 'audio-cross':state.audioCross=n;applyAudio();command('mixer.crossfade',{position:n},'LOCAL');break;
 case 'master':state.master=n;applyAudio();command('mixer.master',{volume:n},'LOCAL');break;
 case 'video-cross':state.videoMix=n;command('video.crossfade',{position:n},'LOCAL');break;
 case 'video-transition':state.videoTrans=el.value;command('video.transition',{type:el.value});break;
 case 'video-seek':{let v=vjVideo(d.deck);if(v?.duration)v.currentTime=(n/100)*v.duration;state.video[d.deck].seek=n;command('video.transport',{deck:d.deck,op:'seek',percentage:n},'LOCAL');break}
 case 'video-output':command('video.output',{output:el.value});if(el.value==='screen-2')p2Show();else if(el.value==='stream')toast('La transmisión del video por internet llega en la fase V5.');break;
 case 'visual-fx':state.videoFx=el.value;command('video.transition',{fx:el.value,amount:state.videoFxAmount});break;
 case 'video-fx-amount':state.videoFxAmount=n;command('video.transition',{fx:state.videoFx,amount:n});break;
 case 'video-logo':state.videoLogo=el.value;command('video.transition',{logo:el.value||null});break;
 case 'video-pick':if(el.value)loadToDeck(el.value,d.deck);return;
 case 'vx-auto':vxAuto(d.deck,Number(el.value)||0);return;
 case 'caption':state.videoCaption=el.value.slice(0,80);command('video.transition',{caption:state.videoCaption});break;
 case 'library-kind':state.libraryKind=el.value;break;
 case 'rule':state.agentRules[d.rule]=el.checked;command('agent.policy',{rule:d.rule,enabled:el.checked});break;
 case 'autonomy':state.agentAutonomy=n;command('agent.policy',{autonomy:n});break;
 case 'agent-model':state.agentModel=el.value;command('agent.policy',{model:el.value});break;
 case 'agent-approval':state.agentApproval=el.value==='true';command('agent.policy',{approval:state.agentApproval});break;
 case 'mic-gain':case 'mic-hi':case 'mic-low':micAction('mic-param',d.id,{field:k.split('-')[1],n});command('mic.channel',{id:d.id,field:k.split('-')[1],value:n},'LOCAL');break;
 case 'mic-device':micAction('mic-device',d.id,el.value);break;
 case 'talkover-mode':micAction('talkover',null,el.value);break;
 case 'fx-type':case 'fx-channel':case 'fx-wet':case 'fx-param':case 'fx-sync':{let f=state.fx.find(f=>f.id===Number(d.id));if(!f)return;let key=({ 'fx-type':'type','fx-channel':'channel','fx-wet':'wet','fx-param':'parameter','fx-sync':'bpmSync'})[k];f[key]=key==='bpmSync'?el.checked:['wet','parameter'].includes(key)?n:el.value;command('fx.control',{bank:d.id,field:key,value:f[key]},'LOCAL');save();fxChanged(f,['type','channel','bpmSync'].includes(key));if(key==='type')render();break}
 case 'permission':updateRole(d.role,d.permission,el.checked);break;
 default:console.warn('UNHANDLED_CHANGE',k)
 }save();render()}catch(e){toast(e.message,true)}}
function onSubmit(form){const type=form.dataset.form;const o=Object.fromEntries(new FormData(form));try{switch(type){
 case 'websearch':webSearch(String(o.q||''));return;
 case 'agent-link':{const tok=String(o.token||'').trim();if(tok.length<8||tok.length>4096)throw Error('Token de agente no válido');form.reset();agentConnect(tok);return}
 case 'agent':{const text=String(o.message||'').trim();if(text.length<2||text.length>1500)throw Error('La instrucción debe tener entre 2 y 1500 caracteres');addChat(text);return}
 case 'segment':{if(String(o.end)<=String(o.start))throw Error('La hora final debe ser posterior a la inicial');let energy=Number(o.energy);if(!Number.isFinite(energy)||energy<0||energy>100)throw Error('Energía fuera de rango');state.segments.push({id:uid('segment'),start:o.start,end:o.end,genre:String(o.genre).slice(0,60),energy});command('agent.plan',{op:'append-segment',start:o.start,end:o.end});break}
 case 'event':state.events.push({id:uid('event'),name:String(o.name).slice(0,100),date:o.date,venue:String(o.venue).slice(0,100),start:o.start});command('event.cue',{op:'create-event',name:o.name});break;
 case 'cue':{const it=trackFor(o.item);state.cuesheets.push({id:uid('cue'),time:o.time,name:String(o.name).slice(0,100),item:it?it.id:'',kind:it?({video:'Video',image:'Imagen',presentation:'Presentación'}[it.kind]):'Video'});command('event.cue',{op:'create-cue'},'LOCAL');break}
 case 'fx-generator':{let name=String(o.name||'').trim();if(!/^[A-Za-z][A-Za-z0-9_]{2,35}$/.test(name))throw Error('Nombre: 3–36 caracteres alfanuméricos');state.fxCustom.push({id:uid('fxcode'),name,type:o.type});toast('Plantilla creada. Descárgala para desarrollar el algoritmo DSP.');break}
 case 'stream':{let url=safeUrl(o.streamUrl);if(!url)throw Error('La URL debe comenzar por https:// o http://');state.streamUrl=url;state.streamConnected=false;command('stream.configure',{url,mode:'local-player'});break}
 case 'config':{let url=String(o.apiUrl||'').trim();if(url&&!safeUrl(url))throw Error('Endpoint HTTP(S) no válido');state.settings.apiUrl=url;state.settings.language=o.language||'es';state.settings.audioDevice=o.audioDevice||'default';state.settings.telemetry=!!o.telemetry;state.apiStatus='Sin comprobar';command('system.health',{op:'update-endpoint',configured:!!url},'LOCAL');break}
 case 'organization':state.organization=String(o.organization||'').trim().slice(0,120);if(!state.organization)throw Error('Introduce una organización');command('iam.users',{op:'organization-update'});break;
 case 'user':{let email=String(o.email||'').trim().toLowerCase();if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))throw Error('Correo no válido');if(state.users.some(u=>u.email===email))throw Error('Ya existe ese correo');state.users.push({id:uid('user'),name:String(o.name).trim().slice(0,80),email,role:o.role,enabled:true});command('iam.users',{op:'create-demo-user',email});break}
 case 'plan':{let amount=Number(o.price),seats=Number(o.seats);if(!Number.isFinite(amount)||amount<0||!Number.isInteger(seats)||seats<1)throw Error('Importe o usuarios no válidos');state.plans.push({id:uid('plan'),name:String(o.name).slice(0,60),price:amount,seats,limits:String(o.limits).slice(0,150),features:[],active:true});command('saas.plans',{op:'create-plan-demo'});break}
 case 'invoice':{let amount=Number(o.amount);if(!Number.isFinite(amount)||amount<0)throw Error('Monto inválido');state.invoiceDrafts.push({id:uid('invoice'),customer:String(o.customer).slice(0,120),plan:o.plan,amount,created:new Date().toISOString().slice(0,10),status:'BORRADOR'});command('saas.invoices',{op:'create-draft',amount});break}
 default:console.warn('UNHANDLED_FORM',type);return
 }save();render();toast('Registro guardado localmente (DEMO).')}catch(e){toast(e.message,true)}}
function handleMediaUpload(input){const key=input.dataset.file,files=[...input.files];if(!files.length)return;try{let loaded=files.map(addTrackFromFile);if(key==='audio-A'||key==='audio-B')loadToDeck(loaded[0].id,key.slice(-1));else if(key==='video-A'||key==='video-B')loadToDeck(loaded[0].id,key.slice(-1));else{render();toast(loaded.length+' archivo(s) añadidos a la biblioteca local.')}}catch(e){toast(e.message,true)}}
root.addEventListener('click',e=>{const b=e.target.closest('button[data-action]');if(b){e.preventDefault();act(b.dataset)}});
root.addEventListener('submit',e=>{e.preventDefault();let f=e.target;if(f.id==='login-form'){if(!f.reportValidity())return;state.logged=true;state.page='inicio';command('auth.login',{mode:'demo-guest'},'MOCK');render();hydrateLibrary();toast('Sesión de demostración iniciada.');return}if(f.dataset.form)onSubmit(f)});
root.addEventListener('change',e=>{let el=e.target;if(el.matches('input[type=file][data-file]')){handleMediaUpload(el);return}if(el.dataset.change){changeControl(el);return}if(el.dataset.filter==='library-query'){state.libraryQuery=el.value;render()}if(el.dataset.filter==='users-query'){state.usersQuery=el.value;render()}});
root.addEventListener('input',e=>{const el=e.target;if(el.type==='range'){let output=el.closest('label')?.querySelector('output');if(output)output.textContent=el.value}});
for(const side of ['A','B']){const el=audioEls[side];el.addEventListener('ended',()=>{state.deck[side].playing=false;if(state.agentRules.fallback&&state.queue.length){const next=state.queue.shift();let t=trackFor(next);if(t&&mediaUrls.has(next)){loadToDeck(next,side);setTimeout(()=>act({action:'deck-play',deck:side}),0)}else{toast('AutoMix local: siguiente pista no disponible. Se necesita motor servidor.',true);render()}}else render()});el.addEventListener('error',()=>{state.deck[side].playing=false;toast('Error en pista '+side+'. Revisa el archivo.',true);render()})}

// Public diagnostic surface for QA: no writes and no secrets.
window.AuditSoundQA=Object.freeze({version:V,pages:pages.map(p=>p[0]),contracts:Object.keys(API),getState:()=>({page:state.page,mode:state.mode,commandCount:state.logs.length,libraryCount:state.tracks.length,queueCount:state.queue.length,backendConnected:LIVE.on,engine:LIVE.on?'wasm':'demo'}),live:()=>({on:LIVE.on,ready:!!LIVE.bridge,pos:{A:LIVE.pos.A,B:LIVE.pos.B},dur:{A:LIVE.dur.A,B:LIVE.dur.B}}),getEvents:()=>state.logs.map(({name,payload,status,endpoint})=>({name,payload,status,endpoint}))});
// (el cierre del módulo y el primer render están al final de 05-agent-live.js)

// ===== 05 · Agente DJ en vivo (Fase 5) =====
// Conecta los controles del panel del agente con el servicio dj-agent REAL a través del proxy del
// mismo origen (/api/v1/dj-agent, ver deploy/pro/server.js). Si el servidor no anuncia el agente
// (window.AUDIT_SOUND_AGENT !== true) o no hay token, la interfaz sigue en MODO DEMOSTRACIÓN, igual
// que antes. Reglas:
//  - el servidor es la fuente de verdad: si rechaza un cambio, la interfaz vuelve al estado del servidor;
//  - el token del agente vive solo en sessionStorage de esta pestaña (nunca en localStorage ni en el código);
//  - el audio nunca depende del agente: si se cae, se avisa y AutoMix sigue en el motor.
const AGENT_BASE='/api/v1/dj-agent';
const AGENT_TOKEN_KEY='as.agent.token';
const AGENT_MODE={manual:'MANUAL',hibrido:'HIBRIDO',automatico:'AUTOMATICO'};
const AGENT_MODE_UI={MANUAL:'manual',HIBRIDO:'hibrido',AUTOMATICO:'automatico'};
const AGENT={available:window.AUDIT_SOUND_AGENT===true,connected:false,connecting:false,sid:null,mode:null,
  models:[],engine:null,usage:null,ws:null,wsOk:false,lastSeq:0,retry:0,timer:null,error:''};

// Redibujo por eventos del agente SIN perder lo que el operador está escribiendo: render() reemplaza el
// HTML entero, así que se guardan y restauran los campos de texto (valor, foco y cursor).
function agentRender(){
  const keep=[...document.querySelectorAll('form[data-form] textarea, form[data-form] input[type=text], form[data-form] input[type=password]')]
    .map(el=>({form:el.form&&el.form.dataset.form,name:el.name,value:el.value,focus:document.activeElement===el,
      s:el.selectionStart,e:el.selectionEnd})).filter(k=>k.value||k.focus);
  render();
  for(const k of keep){
    const el=document.querySelector(`form[data-form="${k.form}"] [name="${k.name}"]`);
    if(!el)continue;
    el.value=k.value;
    if(k.focus){el.focus();try{el.setSelectionRange(k.s,k.e)}catch(e){}}
  }
}
function agentLive(){return AGENT.available&&AGENT.connected&&!!AGENT.sid}
// Login unificado (Fase 7): si la persona inició sesión en la consola con su cuenta AUDIT-IA, se usa ese
// mismo token (auditsound.cc.token, lo guarda commandcenter.js); la llave pegada a mano es el respaldo.
const AGENT_CC_TOKEN_KEY='auditsound.cc.token';
const AGENT_OFF_KEY='as.agent.off';
function agentCcToken(){try{return localStorage.getItem(AGENT_CC_TOKEN_KEY)||''}catch(e){return ''}}
function agentGetToken(){try{return sessionStorage.getItem(AGENT_TOKEN_KEY)||agentCcToken()}catch(e){return ''}}
function agentManualOff(v){try{v?sessionStorage.setItem(AGENT_OFF_KEY,'1'):sessionStorage.removeItem(AGENT_OFF_KEY)}catch(e){}}
function agentIsOff(){try{return sessionStorage.getItem(AGENT_OFF_KEY)==='1'}catch(e){return false}}
function agentSetToken(t){try{t?sessionStorage.setItem(AGENT_TOKEN_KEY,t):sessionStorage.removeItem(AGENT_TOKEN_KEY)}catch(e){}}

async function agentFetch(path,{method='GET',body,idem=false}={}){
  const h={'Accept':'application/json','Authorization':'Bearer '+agentGetToken()};
  if(body!==undefined)h['Content-Type']='application/json';
  if(idem)h['Idempotency-Key']=uid('idem');
  let r;
  try{r=await fetch(AGENT_BASE+path,{method,headers:h,body:body===undefined?undefined:JSON.stringify(body)})}
  catch(e){throw Object.assign(Error('Sin conexión con el agente'),{code:'network'})}
  let j={};try{j=await r.json()}catch(e){}
  if(!r.ok){const er=(j&&j.error)||{};throw Object.assign(Error(er.message||('El agente respondió HTTP '+r.status)),{status:r.status,code:er.code||'',details:er.details||{}})}
  return j;
}

const AGENT_REASON={hybrid_requires_approval:'en HÍBRIDO requiere aprobación',dangerous_action_requires_human:'acción crítica: decide una persona',
  outside_autonomy_level:'fuera del nivel de autonomía',skip_rate_limit:'límite de saltos por hora',mode_manual_observe_only:'modo MANUAL: el agente solo observa',
  automatic_within_autonomy:'automática dentro de la autonomía',hybrid_auto_allowed_by_policy:'automática por política'};
function agentProposalsToHistory(list){
  const st={PENDING:'pending',APPROVED:'approved',EXECUTED:'approved',REJECTED:'rejected',EXPIRED:'expired',FAILED:'rejected'};
  return list.map(p=>({id:'srv-'+p.id,srv:p.id,text:p.summary+(p.reason?' · '+(AGENT_REASON[p.reason]||p.reason):''),status:st[p.status]||String(p.status).toLowerCase()}));
}

// Historial de decisiones = propuestas (pendientes o decididas) + lo que el agente EJECUTÓ por su cuenta.
// Antes solo había propuestas: una orden que el agente ejecutaba directo («Hecho…») no aparecía nunca.
const AGENT_ACTION={skip:'Saltar a la siguiente pista',set_transition:'Duración de las transiciones',deck_play:'Reproducir plato',
  deck_pause:'Pausar plato',deck_load:'Cargar pista',deck_cue:'Volver al CUE',queue_set:'Cola de reproducción',queue_clear:'Vaciar la cola',
  set_mixmode:'Modo de mezcla',xfader:'Crossfader',rate:'Tempo',eq:'Ecualizador',filter:'Filtro',gain:'Ganancia',fx:'Efecto'};
const AGENT_CMD_STATUS={ACKNOWLEDGED:'executed',FAILED:'failed',REJECTED:'rejected',ACCEPTED:'sent',SENT:'sent',PROPOSED:'pending'};
function agentCommandText(c){const p=c.params||{};let t=AGENT_ACTION[c.action]||c.action;
  if(p.deck!=null&&/^deck_/.test(c.action))t+=' '+'AB'[p.deck];
  if(c.action==='set_transition'&&p.value!=null)t+=`: ${Math.round(p.value)} s`;
  if(c.action==='queue_set'&&Array.isArray(p.tracks))t+=`: ${p.tracks.length} pista(s)`;
  if(c.error_code)t+=` · ${c.error_code}`;
  return t}
function agentCommandsToHistory(list){
  return list.filter(c=>c.origin==='agent'&&!c.proposal_id)
    .map(c=>({id:'cmd-'+c.id,text:'Agente: '+agentCommandText(c),status:AGENT_CMD_STATUS[c.status]||String(c.status).toLowerCase(),at:c.created_at||0}))}
async function agentSyncProposals(){
  if(!agentLive())return;
  let props=[],cmds=[];
  try{props=await agentFetch(`/sessions/${AGENT.sid}/proposals`)}catch(e){}
  try{cmds=await agentFetch(`/sessions/${AGENT.sid}/commands`)}catch(e){}
  const h=agentProposalsToHistory(props||[]).map((x,i)=>({...x,at:(props[i]&&props[i].created_at)||0})).concat(agentCommandsToHistory(cmds||[]));
  h.sort((a,b)=>a.at-b.at);
  state.agentHistory=h.slice(-40);
}

async function agentSyncPrefs(){
  const p=await agentFetch(`/sessions/${AGENT.sid}/preferences`);
  state.agentAutonomy=p.autonomy;state.agentApproval=!!p.approval_required;
  state.agentModel=p.model_route==='rules'?'auto':p.model_route;
  state.agentRules={...state.agentRules,...(p.rules||{})};
}

function agentApplySession(s){
  AGENT.mode=s.mode;AGENT.engine=s.engine||AGENT.engine;
  if(AGENT_MODE_UI[s.mode])state.mode=AGENT_MODE_UI[s.mode];
  if(typeof s.last_sequence==='number')AGENT.lastSeq=Math.max(AGENT.lastSeq,s.last_sequence);
}

async function agentConnect(token){
  if(!AGENT.available){toast('Este servidor no tiene el agente DJ configurado: la consola sigue en modo demostración.',true);return}
  if(token)agentSetToken(token);
  agentManualOff(false);
  if(!agentGetToken()){toast('Ingresa el token de acceso del agente.',true);return}
  AGENT.connecting=true;AGENT.error='';agentRender();
  try{
    await agentFetch('/health');
    const sessions=await agentFetch('/sessions');
    let s=sessions.find(x=>!['STOPPED','FAILED'].includes(x.state));
    if(!s){
      try{s=await agentFetch('/sessions',{method:'POST',body:{name:'Consola v0.6',mode:AGENT_MODE[state.mode]||'HIBRIDO'}})}
      catch(e){if(e.code==='engine_busy'&&e.details&&e.details.session_id)s=await agentFetch('/sessions/'+e.details.session_id);else throw e}
    }
    AGENT.sid=s.id;AGENT.connected=true;agentApplySession(s);
    try{await agentSyncPrefs()}catch(e){/* rol sin permiso de preferencias: se muestran las locales */}
    await agentSyncProposals();await agentRefreshStatus();
    // El aviso inicial «Modo demostración…» contradice la conexión: se retira al conectar.
    state.chat=state.chat.filter(m=>!(m.who==='system'&&!m.label&&/^Modo demostración/.test(m.text||'')));
    state.chat.push({who:'system',label:'Agente DJ',text:`Conectado al agente real (sesión ${s.name||s.id.slice(0,8)}). Modo ${s.mode}. Las órdenes ya se ejecutan en el servidor.`});
    agentOpenWs();
    toast('Agente DJ conectado.');
  }catch(e){
    AGENT.connected=false;AGENT.sid=null;AGENT.error=e.message;
    if(e.status===401||e.status===403){let manual=false;try{manual=!!sessionStorage.getItem(AGENT_TOKEN_KEY)}catch(x){}agentSetToken('');if(!manual&&agentCcToken())ccAgentRejected()}
    toast('No se pudo conectar al agente: '+e.message,true);
  }finally{AGENT.connecting=false;agentRender()}
}

function agentDisconnect(){
  AGENT.connected=false;AGENT.sid=null;AGENT.wsOk=false;clearTimeout(AGENT.timer);
  if(AGENT.ws){try{AGENT.ws.onclose=null;AGENT.ws.close()}catch(e){}AGENT.ws=null}
  agentSetToken('');agentManualOff(true);state.agentHistory=[];
  state.chat.push({who:'system',text:'Agente desconectado. La consola vuelve al modo demostración; el audio del servidor sigue con AutoMix.'});
  agentRender();toast('Agente desconectado.');
}

async function agentRefreshStatus(){
  if(!agentLive())return;
  try{AGENT.models=await agentFetch('/models/status')}catch(e){}
  try{AGENT.usage=await agentFetch('/usage')}catch(e){AGENT.usage=null}   // solo supervisor/admin
}

function agentOpenWs(){
  if(!agentLive())return;
  const url=(location.protocol==='https:'?'wss://':'ws://')+location.host+`${AGENT_BASE}/sessions/${AGENT.sid}/events`;
  let ws;try{ws=new WebSocket(url)}catch(e){return agentScheduleWs()}
  AGENT.ws=ws;
  ws.onopen=()=>{AGENT.lastMsg=Date.now();ws.send(JSON.stringify({type:'auth',token:agentGetToken(),after:AGENT.lastSeq}))};
  ws.onmessage=(m)=>{AGENT.lastMsg=Date.now();let ev;try{ev=JSON.parse(m.data)}catch(e){return}agentOnEvent(ev)};
  ws.onclose=(e)=>{AGENT.wsOk=false;if(e.code===4401||e.code===4403){toast('El agente rechazó el token de eventos.',true);return}agentScheduleWs();agentRender()};
}

function agentScheduleWs(){
  if(!agentLive())return;
  clearTimeout(AGENT.timer);
  const wait=Math.min(30000,1000*Math.pow(2,AGENT.retry++));
  AGENT.timer=setTimeout(agentOpenWs,wait);
}

function agentOnEvent(ev){
  if(typeof ev.sequence==='number')AGENT.lastSeq=Math.max(AGENT.lastSeq,ev.sequence);
  const p=ev.payload||{};
  switch(ev.type){
    case 'session.snapshot':AGENT.wsOk=true;AGENT.retry=0;agentApplySession(p);break;
    case 'mode.changed':if(p.to&&AGENT_MODE_UI[p.to]){AGENT.mode=p.to;state.mode=AGENT_MODE_UI[p.to]}break;
    case 'agent.proposal.created':case 'agent.proposal.decided':case 'agent.proposal.expired':
    case 'agent.command.ack':case 'command.failed':case 'command.rejected':
      agentSyncProposals().then(agentRender);return;
    case 'preferences.updated':agentSyncPrefs().then(agentRender).catch(()=>{});return;
    case 'plan.created':state.chat.push({who:'system',label:'Agente DJ',text:`Plan v${p.version} creado con ${p.items} pistas del catálogo.`});break;
    case 'agent.degraded':state.chat.push({who:'system',label:'Agente DJ',text:'El agente opera degradado: '+(p.reason||'motor no disponible')+'. El audio no depende del agente.'});break;
    case 'resync_required':case 'replay_truncated':agentFetch('/sessions/'+AGENT.sid).then(s=>{agentApplySession(s);agentRender()}).catch(()=>{});return;
    default:return;
  }
  agentRender();
}

// --- Acciones del panel cuando hay agente ---
async function agentSetMode(uiMode){
  try{const s=await agentFetch(`/sessions/${AGENT.sid}/mode`,{method:'POST',idem:true,body:{mode:AGENT_MODE[uiMode],reason:'consola v0.6'}});
    agentApplySession(s);toast('Modo '+s.mode+' aplicado en el servidor, sin reiniciar el audio.')}
  catch(e){state.mode=AGENT_MODE_UI[AGENT.mode]||state.mode;toast('El servidor no cambió el modo: '+e.message,true)}  // manda el servidor
  agentRender();
}

async function agentIntent(text,idx){
  try{const r=await agentFetch(`/sessions/${AGENT.sid}/intent`,{method:'POST',body:{text,channel:voiceChannelFor(text)}});
    const src={rules:'reglas',qwen:'Qwen',deepseek:'DeepSeek'}[r.source]||r.source;
    let msg=r.message||'';
    if(r.plan&&r.plan.items&&r.plan.items.length){const it=r.plan.items,gs=[...new Set(it.map(i=>i.genre).filter(Boolean))],ts=it.map(i=>i.title).filter(Boolean);const det=gs.length?gs.join(' → '):ts.slice(0,3).map(t=>'«'+t+'»').join(', ')+(ts.length>3?'…':'');msg+=` Plan: ${it.length} ${it.length===1?"pista":"pistas"}`+(det?` (${det})`:'')+'.'}
    state.chat[idx]={who:'system',label:'Agente DJ · '+src,text:msg.trim()||'Orden recibida.'};
    if(r.mode&&AGENT_MODE_UI[r.mode]){AGENT.mode=r.mode;state.mode=AGENT_MODE_UI[r.mode]}
    if(r.proposal||(r.commands&&r.commands.length))await agentSyncProposals();
  }catch(e){state.chat[idx]={who:'system',label:'Agente DJ · error',text:'El agente no procesó la orden: '+e.message}}
  save();agentRender();
}

async function agentSetPolicy(payload){
  const b={};
  if('rule' in payload)b.rules={[payload.rule]:!!payload.enabled};
  if('autonomy' in payload)b.autonomy=Number(payload.autonomy);
  if('model' in payload)b.model_route=payload.model;
  if('approval' in payload)b.approval_required=!!payload.approval;
  try{await agentFetch(`/sessions/${AGENT.sid}/preferences`,{method:'PUT',body:b});toast('Política guardada en el servidor.')}
  catch(e){toast('El servidor rechazó el cambio: '+e.message,true);try{await agentSyncPrefs()}catch(x){}agentRender()}
}

async function agentDecide(id,status){
  const h=state.agentHistory.find(x=>x.id===id);
  if(!h||!h.srv)return;
  try{const r=await agentFetch(`/sessions/${AGENT.sid}/proposals/${h.srv}/decision`,{method:'POST',idem:true,body:{decision:status==='approved'?'approve':'reject'}});
    toast(status==='approved'?'Propuesta aprobada · estado '+((r.proposal&&r.proposal.status)||'')+'.':'Propuesta rechazada.')}
  catch(e){toast('No se registró la decisión: '+e.message,true)}
  await agentSyncProposals();agentRender();
}

async function agentTestProposal(){
  try{const r=await agentFetch(`/sessions/${AGENT.sid}/plans`,{method:'POST',idem:true,body:{count:4,energy_trend:'steady'}});
    toast(r.outcome==='proposal'?'Propuesta creada en el servidor: espera tu aprobación.':(r.message||'Plan procesado por el agente.'))}
  catch(e){toast('El agente no creó la propuesta: '+e.message,true)}
  await agentSyncProposals();agentRender();
}

// Escucha los comandos que ya emite la consola (contrato v0.6) y los lleva al agente real.
window.addEventListener('auditsound:command',(e)=>{
  const {name,payload}=e.detail||{};
  if(!agentLive())return;
  if(name==='agent.mode')agentSetMode(payload.mode);
  else if(name==='agent.policy')agentSetPolicy(payload);
  else if(name==='agent.approval')agentDecide(payload.id,payload.status);
});

// Estado visible en la pantalla del agente (sustituye las etiquetas fijas «DESCONECTADO»).
function agentStatusHtml(){
  const fixed=`<div>Modelo operativo <b>Qwen</b> ${tag('DESCONECTADO','pending')}</div><div>Razonamiento <b>DeepSeek</b> ${tag('DESCONECTADO','pending')}</div><div>Gateway y presupuesto ${tag('PENDIENTE','pending')}</div><div>Motor de mezcla <b>C++</b> ${tag('DESCONECTADO','pending')}</div><div>Tokens facturables <b>0</b> ${tag('SIN LLAMADAS','ok')}</div>`;
  if(!AGENT.available)return `<div class="statuslist">${fixed}<div>Agente DJ ${tag('NO CONFIGURADO EN ESTE SERVIDOR','demo')}</div></div>`;
  if(!agentLive())return `<div class="statuslist">${fixed}</div>${agentCcToken()?`<div class="pillbar spaced">${button(AGENT.connecting?'Conectando…':'Conectar con mi sesión AUDIT-IA','agent-connect-cc',{},'primary')}</div><p class="muted">O usa una llave de acceso del administrador:</p>`:''}<form data-form="agent-link" class="spaced"><label class="field">Token de acceso al agente<input name="token" type="password" autocomplete="off" required placeholder="Lo entrega el administrador"></label><div class="pillbar"><button type="submit" class="primary" ${AGENT.connecting?'disabled':''}>${AGENT.connecting?'Conectando…':'Conectar agente'}</button></div>${AGENT.error?`<p class="muted">${esc(AGENT.error)}</p>`:''}</form>`;
  const m=n=>AGENT.models.find(x=>x.name===n);
  const mt=n=>{const x=m(n);return !x||!x.configured?tag('SIN CONFIGURAR','pending'):x.breaker==='open'?tag('EN PAUSA (FALLOS)','pending'):tag('CONECTADO'+(x.model?' · '+x.model:''),'ok')};
  const eng=AGENT.engine&&AGENT.engine.reachable;
  const u=AGENT.usage;
  return `<div class="statuslist"><div>Agente DJ ${tag('CONECTADO · '+(AGENT.mode||''),'ok')} ${AGENT.wsOk?tag('EVENTOS EN VIVO','ok'):tag('RECONECTANDO EVENTOS','pending')}</div><div>Modelo operativo <b>Qwen</b> ${mt('qwen')}</div><div>Razonamiento <b>DeepSeek</b> ${mt('deepseek')}</div><div>Motor de mezcla <b>C++</b> ${eng?tag('ALCANZABLE','ok'):tag('NO ALCANZABLE','pending')}</div><div>Consumo IA 24 h <b>${u?('US$ '+Number(u.cost_estimated_usd_24h).toFixed(4)):'—'}</b> ${u?tag('ESTIMACIÓN','demo'):tag('SOLO SUPERVISOR','demo')}</div></div><div class="pillbar spaced">${button('Actualizar estado','agent-refresh')}${button('Desconectar agente','agent-disconnect',{},'danger')}</div>`;
}

// Arranque: si el servidor anuncia el agente y la pestaña ya tiene token, se reconecta sola.
if(AGENT.available&&agentGetToken()&&!agentIsOff())setTimeout(()=>agentConnect(),0);
// (el cierre del módulo y el primer render están al final de 06-voice-mobile.js)

// ===== 06 · Voz y móvil (Fase 6) =====
// Dictado: lo hace el NAVEGADOR (Web Speech API). El texto se escribe en el cuadro de la orden y NUNCA
// se envía solo: la persona lo revisa y pulsa «Enviar». Las acciones críticas siguen exigiendo
// aprobación en el servidor, vengan de voz o de texto. Si el agente está conectado, la orden viaja
// con channel:"voice" para que la auditoría distinga lo dictado.
// Móvil: al volver la pestaña a primer plano o recuperar la red, se reconectan los eventos y se
// resincroniza la sesión (los navegadores móviles cortan los WebSocket en segundo plano).
const VOICE={rec:null,listening:false,base:'',finalText:'',dictated:'',noticed:false};
const VOICE_ERR={
  'not-allowed':'Permiso de micrófono denegado. Actívalo en los ajustes del navegador (en iPhone: Ajustes › Safari › Micrófono).',
  'service-not-allowed':'El navegador no permite el dictado en esta página.',
  'no-speech':'No se oyó nada. Acércate al micrófono y vuelve a intentarlo.',
  'audio-capture':'No se encontró un micrófono en este dispositivo.',
  'network':'El dictado del navegador necesita conexión a internet.',
  'language-not-supported':'El idioma del dictado no está disponible en este navegador.'};

function voiceRecognizer(){return window.SpeechRecognition||window.webkitSpeechRecognition||null}
function voiceTextarea(){return document.querySelector('main form[data-form=agent] textarea[name=message]')||document.querySelector('form[data-form=agent] textarea[name=message]')}
function voiceSecure(){return window.isSecureContext||/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)}

function voiceButtons(){
  document.querySelectorAll('button[data-action=agent-voice]').forEach(b=>{
    if(!b.dataset.label)b.dataset.label=b.textContent;
    b.textContent=VOICE.listening?'⏹ Detener dictado':b.dataset.label;
    b.classList.toggle('active',VOICE.listening);
    b.setAttribute('aria-pressed',String(VOICE.listening));
  });
}

function voiceWrite(extra){
  const ta=voiceTextarea();if(!ta)return;
  ta.value=[VOICE.base,(VOICE.finalText+' '+(extra||'')).trim()].filter(Boolean).join(' ').slice(0,1500);
}

function voiceToggle(){
  if(VOICE.listening){try{VOICE.rec&&VOICE.rec.stop()}catch(e){}return}
  const ta=voiceTextarea();
  if(!voiceSecure()){toast('El dictado necesita una conexión segura (HTTPS). Escribe la orden en el cuadro.',true);ta&&ta.focus();return}
  const SR=voiceRecognizer();
  if(!SR){toast('Este navegador no admite dictado. Escribe la orden en el cuadro (en iPhone usa el micrófono del teclado).',true);ta&&ta.focus();return}
  if(!VOICE.noticed){
    VOICE.noticed=true;
    state.chat.push({who:'system',label:'Dictado',text:'El dictado lo hace tu navegador: Chrome y Edge envían el audio a Google o Microsoft, y Safari a Apple. AUDIT SOUND no graba ni guarda el audio. El texto queda en el cuadro para que lo revises antes de enviarlo.'});
    agentRender();
  }
  const rec=new SR();
  rec.lang=(state.settings&&state.settings.voiceLang)||'es-EC';
  rec.interimResults=true;rec.continuous=false;rec.maxAlternatives=1;
  VOICE.rec=rec;VOICE.base=(voiceTextarea()&&voiceTextarea().value.trim())||'';VOICE.finalText='';
  rec.onresult=(e)=>{
    let interim='';
    for(let i=e.resultIndex;i<e.results.length;i++){
      const r=e.results[i];
      if(r.isFinal)VOICE.finalText=(VOICE.finalText+' '+r[0].transcript).trim();else interim+=r[0].transcript;
    }
    voiceWrite(interim);
  };
  rec.onerror=(e)=>{if(e.error!=='aborted')toast(VOICE_ERR[e.error]||('Error de dictado: '+e.error),true)};
  rec.onend=()=>{
    VOICE.listening=false;VOICE.rec=null;voiceButtons();
    if(VOICE.finalText){
      voiceWrite('');VOICE.dictated=VOICE.finalText;
      const t=voiceTextarea();if(t){t.focus();try{t.setSelectionRange(t.value.length,t.value.length)}catch(x){}}
      toast('Dictado listo: revísalo y pulsa «Enviar».');
    }
  };
  try{rec.start()}catch(e){toast('No se pudo iniciar el dictado: '+(e.message||e),true);return}
  VOICE.listening=true;voiceButtons();
  command('agent.voice',{lang:rec.lang},'LOCAL');
  toast('Escuchando… habla y luego revisa el texto.');
}

// Canal de la orden que se va a enviar: «voice» si hubo dictado desde el último envío.
function voiceChannelFor(text){const c=VOICE.dictated&&text.includes(VOICE.dictated)?'voice':'text';VOICE.dictated='';return c}

// --- Móvil: reanudar al volver a primer plano o al recuperar la red ---
// En móvil un WebSocket puede quedar «medio abierto» (figura OPEN pero ya no recibe nada): al volver
// a primer plano o recuperar la red se abre uno NUEVO (el agente reenvía lo perdido con «after»).
function agentReopenWs(){
  if(AGENT.ws){try{AGENT.ws.onclose=null;AGENT.ws.close()}catch(e){}AGENT.ws=null}
  AGENT.wsOk=false;AGENT.retry=0;clearTimeout(AGENT.timer);agentOpenWs();
}
function agentResume(){
  if(!agentLive())return;
  agentReopenWs();
  agentFetch('/sessions/'+AGENT.sid).then(s=>{agentApplySession(s);return agentSyncProposals()}).then(agentRender).catch(()=>{});
}
// Pulso: cada 25 s un «ping»; si en 70 s no llegó ningún mensaje, la conexión está muerta → reabrir.
setInterval(()=>{
  if(!agentLive()||document.visibilityState!=='visible'||!AGENT.ws)return;
  if(AGENT.ws.readyState===1){try{AGENT.ws.send(JSON.stringify({type:'ping'}))}catch(e){}}
  if(AGENT.lastMsg&&Date.now()-AGENT.lastMsg>70000){agentReopenWs();agentRender()}
},25000);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')agentResume()});
window.addEventListener('online',agentResume);
window.addEventListener('offline',()=>{if(agentLive()){AGENT.wsOk=false;toast('Sin conexión: el audio del servidor sigue con AutoMix; la consola se reconectará sola.',true);agentRender()}});

// --- Bloque 2 · V1: compositor de video por GPU (WebGL) y biblioteca de videos persistente ---
// Los reproductores <video> y los lienzos viven FUERA del redibujo de la página (render() reemplaza el
// HTML completo): se "estacionan" en un contenedor oculto antes de cada render y se vuelven a montar en
// los huecos data-vslot después. Así la reproducción no se reinicia al tocar cualquier control.
// La mezcla (fundido, corte, barrido), los efectos (brillo, desenfoque, glitch), el texto y el logo se
// componen en un shader. Sin WebGL hay un respaldo en Canvas 2D. El audio NUNCA depende de esto.
const VJ_W=1280,VJ_H=720;
const VJ={el:{A:null,B:null},host:null,glCanvas:null,gl:null,prog:null,u:{},tex:{},program:null,programCtx:null,
  overlay:null,overlayCtx:null,overlayKey:'',overlayDirty:true,poster:{},logo:{id:'',img:null},mode:'',
  fps:0,frames:0,fpsT:0,raf:0,drawn:0,t0:performance.now()};
for(const [k,v] of Object.entries({videoFx:'none',videoFxAmount:50,videoCaption:'',videoLogo:''}))if(state[k]==null)state[k]=v;
const VJ_FX={none:0,brightness:1,blur:2,glitch:3},VJ_TRANS={fade:0,cut:1,wipe:2};

function vjHostEl(){if(VJ.host)return VJ.host;const h=document.createElement('div');h.id='vj-host';h.setAttribute('aria-hidden','true');
  h.style.cssText='position:fixed;left:-10000px;top:0;width:4px;height:4px;overflow:hidden;opacity:0;pointer-events:none';
  document.body.appendChild(h);VJ.host=h;return h}
function vjVideo(deck){if(VJ.el[deck])return VJ.el[deck];const v=document.createElement('video');v.id='video-src-'+deck;
  v.muted=true;v.playsInline=true;v.setAttribute('playsinline','');v.preload='auto';v.className='vj-deck-video';
  v.poster=fileAsset('video-poster-'+deck.toLowerCase()+'.jpg');
  v.addEventListener('timeupdate',()=>{if(v.duration){state.video[deck].seek=Math.round(100*v.currentTime/v.duration);
    const s=document.querySelector(`input[data-change="video-seek"][data-deck="${deck}"]`);if(s&&document.activeElement!==s)s.value=state.video[deck].seek}});
  v.addEventListener('ended',()=>{if(!v.loop){state.video[deck].playing=false;render()}});
  vjHostEl().appendChild(v);VJ.el[deck]=v;return v}
function vjHasSource(deck){const v=VJ.el[deck];return !!(v&&v.getAttribute('src'))}
// Asigna (o quita) el archivo de un deck de video. Solo toca el src si cambió: no reinicia lo que suena.
function vjLoad(deck,id){const v=vjVideo(deck),url=id?mediaUrls.get(id):null;
  if(url){if(v.getAttribute('src')!==url){v.pause();v.setAttribute('src',url);v.load()}}
  else if(v.getAttribute('src')){v.pause();v.removeAttribute('src');v.load()}
  v.loop=!!state.video[deck].loop}

// ---------- WebGL ----------
const VJ_VS='attribute vec2 p;varying vec2 uv;void main(){uv=p*0.5+0.5;gl_Position=vec4(p,0.,1.);}';
const VJ_FS=`precision mediump float;varying vec2 uv;
uniform sampler2D tA,tB,tO;uniform vec4 cA,cB;uniform float mixv,amt,time,hasO;uniform int trans,fx;uniform vec2 px;
vec2 cov(vec4 c,vec2 p){return p*c.xy+c.zw;}
vec4 blur(sampler2D t,vec2 p,float r){vec4 s=vec4(0.);for(int i=-2;i<=2;i++)for(int j=-2;j<=2;j++)s+=texture2D(t,p+vec2(float(i),float(j))*px*r);return s/25.;}
vec4 pick(sampler2D t,vec4 c,vec2 q){vec2 p=cov(c,q);
  if(fx==2)return blur(t,p,1.+amt*5.);
  if(fx==3){float d=.008*amt;return vec4(texture2D(t,p+vec2(d,0.)).r,texture2D(t,p).g,texture2D(t,p-vec2(d,0.)).b,1.);}
  return texture2D(t,p);}
void main(){vec2 q=uv;
  if(fx==3){float band=floor(q.y*24.+time*6.);q.x+=(fract(sin(band*91.7+floor(time*9.))*43758.5)-.5)*.06*amt;q.x=clamp(q.x,0.,1.);}
  vec4 a=pick(tA,cA,q),b=pick(tB,cB,q);float w=mixv;
  if(trans==1)w=step(.5,mixv);
  else if(trans==2){w=mixv<=0.?0.:(mixv>=1.?1.:1.-smoothstep(mixv-.008,mixv+.008,uv.x));}
  vec4 c=mix(a,b,w);
  if(fx==1)c.rgb*=.3+amt*1.4;
  vec4 o=texture2D(tO,uv);c.rgb=mix(c.rgb,o.rgb,o.a*hasO);
  gl_FragColor=vec4(clamp(c.rgb,0.,1.),1.);}`;
function vjInitGL(){const c=document.createElement('canvas');c.width=VJ_W;c.height=VJ_H;c.className='vj-canvas';c.dataset.vjCanvas='mix';
  VJ.glCanvas=c;let gl=null;
  try{gl=c.getContext('webgl',{preserveDrawingBuffer:true,antialias:false,premultipliedAlpha:false})}catch(e){gl=null}
  if(gl){try{
    const sh=(t,s)=>{const o=gl.createShader(t);gl.shaderSource(o,s);gl.compileShader(o);if(!gl.getShaderParameter(o,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(o));return o};
    const pr=gl.createProgram();gl.attachShader(pr,sh(gl.VERTEX_SHADER,VJ_VS));gl.attachShader(pr,sh(gl.FRAGMENT_SHADER,VJ_FS));gl.linkProgram(pr);
    if(!gl.getProgramParameter(pr,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(pr));gl.useProgram(pr);
    const buf=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buf);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);
    const loc=gl.getAttribLocation(pr,'p');gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,2,gl.FLOAT,false,0,0);
    for(const n of ['tA','tB','tO','cA','cB','mixv','amt','time','hasO','trans','fx','px'])VJ.u[n]=gl.getUniformLocation(pr,n);
    ['A','B','O'].forEach((k,i)=>{const t=gl.createTexture();gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,t);
      for(const [p,v] of [[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]])gl.texParameteri(gl.TEXTURE_2D,p,v);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([6,13,19,255]));VJ.tex[k]=t;gl.uniform1i(VJ.u['t'+k],i)});
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);gl.viewport(0,0,VJ_W,VJ_H);gl.uniform2f(VJ.u.px,1/VJ_W,1/VJ_H);
    VJ.gl=gl;VJ.prog=pr;VJ.mode='GPU (WebGL)';
  }catch(e){console.warn('compositor WebGL no disponible:',e);VJ.gl=null}}
  if(!VJ.gl){VJ.mode='Canvas 2D (sin GPU)';VJ.ctx2d=c.getContext('2d')}
  const p=document.createElement('canvas');p.width=VJ_W;p.height=VJ_H;p.className='vj-canvas';p.dataset.vjCanvas='program';VJ.program=p;VJ.programCtx=p.getContext('2d');
  const o=document.createElement('canvas');o.width=VJ_W;o.height=VJ_H;VJ.overlay=o;VJ.overlayCtx=o.getContext('2d');
  for(const d of ['A','B']){const im=new Image();im.onload=()=>{VJ.poster[d].ok=true};im.src=fileAsset('video-poster-'+d.toLowerCase()+'.jpg');VJ.poster[d]={img:im,ok:false}}}

// Fuente de cada deck: el video si ya tiene cuadros; si no, el cartel de referencia.
function vjSource(deck){const v=VJ.el[deck];if(v&&vjHasSource(deck)&&v.readyState>=2&&v.videoWidth)return {src:v,w:v.videoWidth,h:v.videoHeight,video:true};
  const p=VJ.poster[deck];if(p&&p.ok)return {src:p.img,w:p.img.naturalWidth,h:p.img.naturalHeight,video:false};return null}
// Recorte tipo "cover": escala y desplazamiento de coordenadas para no deformar la imagen.
function vjCover(w,h){const ca=VJ_W/VJ_H,va=w/h;return va>ca?[ca/va,1,(1-ca/va)/2,0]:[1,va/ca,0,(1-va/ca)/2]}
function vjOverlay(){const logoId=state.videoLogo||'',key=state.videoCaption+'|'+logoId+'|'+(VJ.logo.img&&VJ.logo.img.complete?1:0);
  if(logoId!==VJ.logo.id){VJ.logo.id=logoId;VJ.logo.img=null;const url=logoId?mediaUrls.get(logoId):null;if(url){const im=new Image();im.onload=()=>{VJ.overlayDirty=true};im.src=url;VJ.logo.img=im}}
  if(key===VJ.overlayKey&&!VJ.overlayDirty)return false;VJ.overlayKey=key;VJ.overlayDirty=false;
  const g=VJ.overlayCtx;g.clearRect(0,0,VJ_W,VJ_H);const cap=(state.videoCaption||'').trim();
  if(cap){g.fillStyle='rgba(4,10,16,.72)';g.fillRect(0,VJ_H-118,VJ_W,86);g.fillStyle='#83f14d';g.fillRect(0,VJ_H-118,10,86);
    g.font='600 44px Inter, "Segoe UI", sans-serif';g.fillStyle='#ffffff';g.textBaseline='middle';
    let t=cap;while(g.measureText(t).width>VJ_W-90&&t.length>1)t=t.slice(0,-2)+'…';g.fillText(t,44,VJ_H-75)}
  const im=VJ.logo.img;if(im&&im.complete&&im.naturalWidth){const h=Math.round(VJ_H*.14),w=Math.round(h*im.naturalWidth/im.naturalHeight);g.globalAlpha=.92;g.drawImage(im,VJ_W-w-36,32,w,h);g.globalAlpha=1}
  return true}
function vjHasOverlay(){return !!((state.videoCaption||'').trim()||(VJ.logo.img&&VJ.logo.img.complete&&VJ.logo.img.naturalWidth))}
function vjDrawGL(t){const gl=VJ.gl,u=VJ.u;
  for(const [i,d] of [[0,'A'],[1,'B']]){const s=vjSource(d);gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,VJ.tex[d]);
    if(s){try{gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,s.src)}catch(e){}gl.uniform4fv(u['c'+d],vjCover(s.w,s.h))}else gl.uniform4fv(u['c'+d],[1,1,0,0])}
  if(vjOverlay()){gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,VJ.tex.O);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,VJ.overlay)}
  gl.uniform1f(u.mixv,state.videoMix/100);gl.uniform1f(u.amt,state.videoFxAmount/100);gl.uniform1f(u.time,t/1000);gl.uniform1f(u.hasO,vjHasOverlay()?1:0);
  gl.uniform1i(u.trans,VJ_TRANS[state.videoTrans]??0);gl.uniform1i(u.fx,VJ_FX[state.videoFx]??0);gl.drawArrays(gl.TRIANGLE_STRIP,0,4)}
function vjDraw2D(){const g=VJ.ctx2d,m=state.videoMix/100,tr=state.videoTrans;g.fillStyle='#060d13';g.fillRect(0,0,VJ_W,VJ_H);
  const f=state.videoFx,a=state.videoFxAmount/100;g.filter=f==='brightness'?`brightness(${.3+a*1.4})`:f==='blur'?`blur(${1+a*5}px)`:'none';
  const draw=(d,alpha,clip)=>{const s=vjSource(d);if(!s||alpha<=0)return;const [sx,sy,ox,oy]=vjCover(s.w,s.h);g.save();g.globalAlpha=alpha;
    if(clip!=null){g.beginPath();g.rect(0,0,VJ_W*clip,VJ_H);g.clip()}g.drawImage(s.src,ox*s.w,oy*s.h,sx*s.w,sy*s.h,0,0,VJ_W,VJ_H);g.restore()};
  if(tr==='cut')draw(m<.5?'A':'B',1);else if(tr==='wipe'){draw('A',1);draw('B',1,m)}else{draw('A',1);draw('B',m)}
  g.filter='none';vjOverlay();if(vjHasOverlay())g.drawImage(VJ.overlay,0,0)}
// Programa (lo que ve el público). V2: pasa de lo que estaba al aire a lo nuevo con la transición
// elegida (Desvanecer, Barrido o Corte) al «Enviar a programa» y al «Detener»; «Pánico» muestra el logo
// fijo al instante, sin importar la mezcla.
const PGM={live:false,from:null,t0:0,ms:900,panic:false,idleKey:''};
function vjProgramIdle(g){g.fillStyle='#03070b';g.fillRect(0,0,VJ_W,VJ_H)}
function vjProgramPanic(g){g.fillStyle='#000';g.fillRect(0,0,VJ_W,VJ_H);const im=VJ.logo.img;
  if(im&&im.complete&&im.naturalWidth){const h=Math.round(VJ_H*.42),w=Math.round(h*im.naturalWidth/im.naturalHeight);g.drawImage(im,(VJ_W-w)/2,(VJ_H-h)/2,w,h)}
  else{g.fillStyle='#83f14d';g.font='800 72px Inter, sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillText('AUDIT SOUND',VJ_W/2,VJ_H/2);g.textAlign='start'}}
function vjDrawProgram(){const g=VJ.programCtx;
  if(state.programPanic){vjProgramPanic(g);PGM.from=null;VJ.programIdle=false;return}
  if(state.videoLive!==PGM.live){   // cambio de estado: congelar lo que había para la transición
    PGM.live=state.videoLive;
    if(state.videoTrans!=='cut'){const c=document.createElement('canvas');c.width=VJ_W;c.height=VJ_H;c.getContext('2d').drawImage(VJ.program,0,0);PGM.from=c;PGM.t0=performance.now()}
    else PGM.from=null;
    VJ.programIdle=false}
  const target=()=>{if(state.videoLive)g.drawImage(VJ.glCanvas,0,0);else vjProgramIdle(g)};
  if(PGM.from){const p=Math.min(1,(performance.now()-PGM.t0)/PGM.ms);
    if(state.videoTrans==='wipe'){g.drawImage(PGM.from,0,0);g.save();g.beginPath();g.rect(0,0,VJ_W*p,VJ_H);g.clip();target();g.restore()}
    else{target();g.globalAlpha=1-p;g.drawImage(PGM.from,0,0);g.globalAlpha=1}
    if(p>=1)PGM.from=null;return}
  if(state.videoLive){g.drawImage(VJ.glCanvas,0,0);return}
  // Con la pantalla 2 abierta se redibuja siempre: el video de esa ventana solo recibe cuadros cuando el
  // lienzo cambia, y una imagen quieta (negro, pánico) no llegaría.
  if(VJ.programIdle&&!(window.__ASP2&&window.__ASP2.open()))return;VJ.programIdle=true;vjProgramIdle(g)}
function vjFrame(t){VJ.raf=requestAnimationFrame(vjFrame);
  const visible=VJ.glCanvas.isConnected&&VJ.glCanvas.parentElement!==VJ.host;
  if(!visible&&!state.videoLive&&!(window.__ASP2&&window.__ASP2.open())&&!PGM.from)return;
  if(VJ.gl)vjDrawGL(t);else vjDraw2D();
  if(state.videoLive||PGM.from)VJ.programIdle=false;vjDrawProgram();
  VJ.frames++;VJ.drawn++;if(t-VJ.fpsT>=1000){VJ.fps=Math.round(VJ.frames*1000/(t-VJ.fpsT||1000));VJ.frames=0;VJ.fpsT=t;
    const e=document.getElementById('vj-fps');if(e)e.textContent=VJ.fps+' cuadros/s'}}
function vjStart(){if(VJ.glCanvas)return;vjInitGL();vjVideo('A');vjVideo('B');VJ.fpsT=performance.now();VJ.raf=requestAnimationFrame(vjFrame)}

// Antes de redibujar: devolver reproductores y lienzos al contenedor (siguen sonando y dibujando).
function vjPark(){if(!VJ.host)return;for(const n of [VJ.el.A,VJ.el.B,VJ.glCanvas,VJ.program])if(n&&n.parentElement!==VJ.host)VJ.host.appendChild(n)}
// Después de redibujar: montar cada pieza en su hueco de la página.
function vjMount(){if(!state.logged)return;vjStart();
  const map={'deck-A':VJ.el.A,'deck-B':VJ.el.B,preview:VJ.glCanvas,program:VJ.program};
  for(const slot of root.querySelectorAll('[data-vslot]')){const n=map[slot.dataset.vslot];if(n)slot.appendChild(n)}
  const m=document.getElementById('vj-mode');if(m)m.textContent=VJ.mode;const f=document.getElementById('vj-fps');if(f&&VJ.fps)f.textContent=VJ.fps+' cuadros/s'}
const vjRenderBase=render;
render=function(){vjPark();vjRenderBase();vjMount()};

// Crossfader y cantidad de efecto en vivo mientras se arrastra (sin redibujar la página).
root.addEventListener('input',e=>{const el=e.target;if(el.dataset.change==='video-cross')state.videoMix=Number(el.value);else if(el.dataset.change==='video-fx-amount')state.videoFxAmount=Number(el.value)});

// ---------- Biblioteca de videos e imágenes persistente (IndexedDB propia) ----------
const VDB={p:null,hydrated:false};
function vdbOpen(){if(VDB.p)return VDB.p;VDB.p=new Promise((res,rej)=>{if(typeof indexedDB==='undefined'){rej(Error('IndexedDB no disponible'));return}
  const r=indexedDB.open('auditsound-video',1);r.onupgradeneeded=()=>{if(!r.result.objectStoreNames.contains('media'))r.result.createObjectStore('media',{keyPath:'id'})};
  r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)});VDB.p.catch(()=>{VDB.p=null});return VDB.p}
function vdbTx(mode,fn){return vdbOpen().then(db=>new Promise((res,rej)=>{const tx=db.transaction('media',mode),req=fn(tx.objectStore('media'));
  tx.oncomplete=()=>res(req?req.result:undefined);tx.onerror=()=>rej(tx.error);tx.onabort=()=>rej(tx.error)}))}
async function videoLibPut(item,file){try{await vdbTx('readwrite',st=>st.put({id:item.id,name:item.name,kind:item.kind,type:file.type,size:file.size,blob:file,created:Date.now()}));
  item.persisted=true;if(navigator.storage&&navigator.storage.persist)navigator.storage.persist().catch(()=>{})}
  catch(e){toast('No se pudo guardar «'+item.name+'» en la biblioteca del navegador (espacio insuficiente o modo privado). Se usará solo en esta sesión.',true)}}
async function videoLibDelete(id){try{await vdbTx('readwrite',st=>st.delete(id))}catch(e){}}
async function videoLibHydrate(){if(VDB.hydrated)return;VDB.hydrated=true;
  try{const rows=await vdbTx('readonly',st=>st.getAll());let n=0;
    for(const r of rows||[]){if(state.tracks.some(t=>t.id===r.id))continue;mediaUrls.set(r.id,URL.createObjectURL(r.blob));
      state.tracks.push({id:r.id,name:r.name,artist:'Biblioteca de video',kind:r.kind||'video',genre:'Local',bpm:0,duration:0,src:null,demo:false,persisted:true});n++}
    if(n)render()}catch(e){}}
const vjHydrateBase=hydrateLibrary;
hydrateLibrary=function(){videoLibHydrate();return vjHydrateBase()};

// Ayudas para pruebas automáticas (sin efectos en la operación).
window.__ASVJ={get mode(){return VJ.mode},get fps(){return VJ.fps},get drawn(){return VJ.drawn},
  sample(which,x,y){const c=which==='program'?VJ.program:VJ.glCanvas;if(!c)return null;const t=document.createElement('canvas');t.width=c.width;t.height=c.height;
    const g=t.getContext('2d');g.drawImage(c,0,0);return Array.from(g.getImageData(Math.round(x*c.width),Math.round(y*c.height),1,1).data)},
  video(deck){const v=VJ.el[deck];return v?{src:!!v.getAttribute('src'),paused:v.paused,time:v.currentTime,ready:v.readyState,connected:v.isConnected}:null}};


// ===== 07b · Micrófonos reales y talkover =====
// Hasta ahora los canales de micrófono eran solo controles. Aquí se conectan de verdad:
//  - cada canal habilitado abre su micrófono (getUserMedia) con su ganancia, EQ (graves/agudos) y MUTE;
//  - medidor de nivel en vivo; «Escuchar en la sala» envía la voz a la salida de este equipo (apagado
//    por defecto para evitar acople/feedback);
//  - talkover: Automático (la música baja al hablar), Siempre o Apagado. En este equipo atenúa la música
//    del navegador; en el stream lo aplica el motor del servidor;
//  - «Enviar al stream»: la voz viaja por el agente (/sessions/{id}/voice, solo operador/admin) al motor,
//    que la mezcla con la música antes de Icecast. La música nunca depende de la voz: si se corta, sigue.
const MIC={ctx:null,bus:null,analyser:null,monitor:null,duck:null,ch:{},ws:null,wsOpen:false,node:null,
  pend:[],pendLen:0,level:-120,hold:0,stats:null,error:'',raf:0,sending:false,ducked:false};
const MIC_TALK={auto:2,on:1,off:0};
const MIC_TALK_LABEL={auto:'Automático (baja al hablar)',on:'Siempre (música atenuada)',off:'Apagado'};
// Migración del estado anterior (talkover booleano).
if(typeof state.talkover==='boolean')state.talkover=state.talkover?'on':'auto';
if(!state.talkover)state.talkover='auto';
if(state.micMonitor===undefined)state.micMonitor=false;
if(state.micToStream===undefined)state.micToStream=false;
if(state.micProcessing===undefined)state.micProcessing=true;   // cancelación de eco y supresión de ruido
for(const m of state.mics){if(m.device===undefined)m.device='';m.enabled=false}  // el permiso no persiste entre recargas

function micCtx(){
  if(MIC.ctx)return MIC.ctx;
  const g=initAudio();             // mismo AudioContext que la música del navegador (para el talkover local)
  const ctx=g.ctx;
  MIC.ctx=ctx;
  MIC.bus=ctx.createGain();
  MIC.analyser=ctx.createAnalyser();MIC.analyser.fftSize=1024;
  MIC.monitor=ctx.createGain();MIC.monitor.gain.value=state.micMonitor?1:0;
  MIC.bus.connect(MIC.analyser);MIC.bus.connect(MIC.monitor);MIC.monitor.connect(ctx.destination);
  // Talkover local: la música del navegador pasa por un nodo de atenuación antes de la salida.
  MIC.duck=ctx.createGain();
  try{g.master.disconnect()}catch(e){}
  g.master.connect(MIC.duck);MIC.duck.connect(ctx.destination);
  micLoop();
  return ctx;
}

function micApply(m){
  const c=MIC.ch[m.id];if(!c)return;
  const t=MIC.ctx.currentTime;
  c.gain.gain.setTargetAtTime((m.gain/100)*1.5,t,0.02);   // 0..150 %
  c.low.gain.setTargetAtTime(m.low,t,0.02);
  c.hi.gain.setTargetAtTime(m.hi,t,0.02);
  c.mute.gain.setTargetAtTime(m.mute?0:1,t,0.01);
}

async function micOpen(m){
  if(!navigator.mediaDevices?.getUserMedia)throw Error('El micrófono necesita HTTPS (o localhost) y permiso del navegador.');
  const ctx=micCtx();
  if(ctx.state==='suspended')try{await ctx.resume()}catch(e){}
  const stream=await navigator.mediaDevices.getUserMedia({audio:{deviceId:m.device?{exact:m.device}:undefined,
    echoCancellation:state.micProcessing,noiseSuppression:state.micProcessing,autoGainControl:false}});
  const src=ctx.createMediaStreamSource(stream);
  const low=ctx.createBiquadFilter();low.type='lowshelf';low.frequency.value=180;
  const hi=ctx.createBiquadFilter();hi.type='highshelf';hi.frequency.value=5000;
  const gain=ctx.createGain(),mute=ctx.createGain();
  src.connect(low);low.connect(hi);hi.connect(gain);gain.connect(mute);mute.connect(MIC.bus);
  MIC.ch[m.id]={stream,src,low,hi,gain,mute,label:stream.getAudioTracks()[0]?.label||''};
  micApply(m);
}

function micClose(id){
  const c=MIC.ch[id];if(!c)return;
  try{c.mute.disconnect()}catch(e){}
  c.stream.getTracks().forEach(t=>t.stop());
  delete MIC.ch[id];
}

function micAnyOpen(){return Object.keys(MIC.ch).length>0}

// Nivel, talkover local y medidores, sin redibujar la página.
function micLoop(){
  const buf=new Float32Array(1024);
  const tick=()=>{
    MIC.raf=requestAnimationFrame(tick);
    if(!MIC.analyser)return;
    MIC.analyser.getFloatTimeDomainData(buf);
    let s=0;for(let i=0;i<buf.length;i++)s+=buf[i]*buf[i];
    const rms=Math.sqrt(s/buf.length),db=rms>1e-6?20*Math.log10(rms):-120;
    MIC.level=db;
    const now=performance.now();
    if(db>-42)MIC.hold=now+600;
    const duck=micAnyOpen()&&(state.talkover==='on'||(state.talkover==='auto'&&now<MIC.hold));
    if(duck!==MIC.ducked&&MIC.duck){
      MIC.ducked=duck;
      MIC.duck.gain.setTargetAtTime(duck?0.2:1,MIC.ctx.currentTime,duck?0.03:0.12);   // −14 dB
    }
    const pct=Math.max(0,Math.min(100,(db+60)/60*100));
    document.querySelectorAll('[data-mic-vu]').forEach(el=>{el.style.width=pct.toFixed(0)+'%';el.dataset.db=db.toFixed(1)});
    document.querySelectorAll('[data-mic-duck]').forEach(el=>{el.textContent=MIC.ducked?'MÚSICA ATENUADA':'música a volumen normal'});
  };
  tick();
}

// ---------- envío al stream (por el agente) ----------
const MIC_WORKLET=`class AsMicTap extends AudioWorkletProcessor{process(i){const c=i[0]&&i[0][0];if(c)this.port.postMessage(c.slice(0));return true}}registerProcessor('as-mic-tap',AsMicTap)`;

async function micTap(){
  if(MIC.node)return;
  const ctx=micCtx();
  const onBlock=(f32)=>{
    if(!MIC.wsOpen)return;
    MIC.pend.push(f32);MIC.pendLen+=f32.length;
    if(MIC.pendLen<ctx.sampleRate/10)return;   // bloques de ~100 ms
    const out=new Int16Array(MIC.pendLen);let o=0;
    for(const b of MIC.pend)for(let i=0;i<b.length;i++){const v=Math.max(-1,Math.min(1,b[i]));out[o++]=v<0?v*32768:v*32767}
    MIC.pend=[];MIC.pendLen=0;
    if(MIC.ws&&MIC.ws.readyState===1&&MIC.ws.bufferedAmount<512*1024)MIC.ws.send(out.buffer);
  };
  if(ctx.audioWorklet){
    const url=URL.createObjectURL(new Blob([MIC_WORKLET],{type:'application/javascript'}));
    try{await ctx.audioWorklet.addModule(url)}finally{URL.revokeObjectURL(url)}
    const n=new AudioWorkletNode(ctx,'as-mic-tap',{numberOfInputs:1,numberOfOutputs:0,channelCount:1,channelCountMode:'explicit'});
    n.port.onmessage=(e)=>onBlock(e.data);
    MIC.bus.connect(n);MIC.node=n;
  }else{
    const n=ctx.createScriptProcessor(2048,1,1);
    n.onaudioprocess=(e)=>onBlock(e.inputBuffer.getChannelData(0).slice(0));
    const sink=ctx.createGain();sink.gain.value=0;n.connect(sink);sink.connect(ctx.destination);
    MIC.bus.connect(n);MIC.node=n;
  }
}

function micSendTalkover(){
  if(MIC.ws&&MIC.ws.readyState===1)MIC.ws.send(JSON.stringify({type:'talkover',mode:MIC_TALK[state.talkover]??2}));
}

async function micStreamStart(){
  if(!agentLive())throw Error('Conecta primero el Agente DJ: la voz viaja al stream a través del agente.');
  if(!micAnyOpen())throw Error('Habilita al menos un micrófono antes de enviarlo al stream.');
  await micTap();
  micStreamStop(true);
  const url=(location.protocol==='https:'?'wss://':'ws://')+location.host+`${AGENT_BASE}/sessions/${AGENT.sid}/voice`;
  const ws=new WebSocket(url);ws.binaryType='arraybuffer';
  MIC.ws=ws;MIC.sending=true;MIC.error='';MIC.stats=null;
  ws.onopen=()=>ws.send(JSON.stringify({type:'auth',token:agentGetToken(),sample_rate:Math.round(MIC.ctx.sampleRate)}));
  ws.onmessage=(m)=>{let ev;try{ev=JSON.parse(m.data)}catch(e){return}
    if(ev.type==='voice.ready'){MIC.wsOpen=true;micSendTalkover();toast('Micrófono al aire: tu voz se mezcla en el stream.');micPaint()}
    else if(ev.type==='voice.stats'){MIC.stats=ev;MIC.error=ev.error||'';micPaint()}
    else if(ev.type==='voice.error'){MIC.error=ev.code;micPaint()}};
  ws.onclose=(e)=>{MIC.wsOpen=false;const was=MIC.sending;MIC.sending=false;MIC.ws=null;
    const why={4401:'el agente no reconoció tu sesión',4403:'tu rol no permite hablar al stream (pide rol operador)',
      4404:'la sesión del agente cambió; vuelve a conectar',4409:'este motor no admite micrófonos en vivo'}[e.code];
    if(was&&why){MIC.error=why;toast('Micrófono fuera del stream: '+why+'.',true)}
    state.micToStream=false;save();micPaint()};
}

function micStreamStop(silent){
  const ws=MIC.ws;MIC.ws=null;MIC.wsOpen=false;MIC.sending=false;MIC.pend=[];MIC.pendLen=0;
  if(ws)try{ws.close(1000)}catch(e){}
  if(!silent)toast('Micrófono fuera del stream.');
}

// Repinta solo la tarjeta de estado del micrófono (no toda la página) para no perder el foco.
function micPaint(){
  const el=document.getElementById('mic-status');
  if(el)el.innerHTML=micStatusHtml();
  else if(state.page==='microfonos')render();
}

function micStatusHtml(){
  const sending=MIC.sending&&MIC.wsOpen;
  const st=MIC.stats;
  const parts=[];
  parts.push(sending?tag('AL AIRE EN EL STREAM','ok'):tag(agentLive()?'SOLO EN ESTE EQUIPO':'AGENTE NO CONECTADO',agentLive()?'pending':'demo'));
  if(sending&&st)parts.push(`<small>${st.sent_s.toFixed(1)} s enviados · búfer del motor ${st.engine_buffer_ms} ms${st.dropped_s?` · ${st.dropped_s} s descartados por retraso`:''}</small>`);
  if(MIC.error)parts.push(`<small class="red">Aviso: ${esc(MIC.error)}</small>`);
  return parts.join(' ');
}

// ---------- acciones (las llama el despachador de 03/04) ----------
async function micAction(action,id,value){
  const m=id!=null?state.mics.find(x=>x.id===Number(id)):null;
  switch(action){
    case 'mic-enable':{
      if(!m)return;
      if(m.enabled){micClose(m.id);m.enabled=false;if(!micAnyOpen()&&MIC.sending)micStreamStop()}
      else{try{await micOpen(m);m.enabled=true;m.mute=false;micApply(m)}catch(e){toast(micErr(e),true)}}
      command('mic.channel',{id:m.id,enabled:m.enabled},'LOCAL');save();render();break}
    case 'mic-mute':{if(!m)return;m.mute=!m.mute;micApply(m);command('mic.channel',{id:m.id,mute:m.mute},'LOCAL');save();render();break}
    case 'mic-param':{if(!m)return;m[value.field]=value.n;micApply(m);save();break}
    case 'mic-device':{if(!m)return;m.device=value||'';if(m.enabled){micClose(m.id);try{await micOpen(m)}catch(e){m.enabled=false;toast(micErr(e),true)}}save();render();break}
    case 'talkover':{const order=['auto','on','off'];state.talkover=value&&MIC_TALK[value]!==undefined?value:order[(order.indexOf(state.talkover)+1)%3];
      micSendTalkover();command('mic.talkover',{mode:state.talkover},'LOCAL');save();render();break}
    case 'mic-monitor':{state.micMonitor=!state.micMonitor;if(MIC.monitor)MIC.monitor.gain.setTargetAtTime(state.micMonitor?1:0,MIC.ctx.currentTime,0.02);
      if(state.micMonitor)toast('Escucha en la sala activada: si hay parlantes cerca del micrófono puede acoplarse (pitido).');save();render();break}
    case 'mic-stream':{
      if(MIC.sending){micStreamStop();state.micToStream=false}
      else{try{await micStreamStart();state.micToStream=true}catch(e){toast(e.message,true)}}
      save();render();break}
    case 'mic-processing':{state.micProcessing=!state.micProcessing;
      for(const x of state.mics)if(x.enabled){micClose(x.id);try{await micOpen(x)}catch(e){x.enabled=false;toast(micErr(e),true)}}
      save();render();break}
    case 'mic-permission':case 'devices-list':{await micListDevices(action==='mic-permission');break}
  }
}

function micErr(e){
  const n=e&&e.name;
  if(n==='NotAllowedError')return 'El navegador bloqueó el micrófono: permite el acceso en el candado de la barra de direcciones.';
  if(n==='NotFoundError'||n==='OverconstrainedError')return 'No se encontró ese micrófono. Conéctalo o elige otro.';
  if(n==='NotReadableError')return 'Otro programa está usando el micrófono.';
  return e&&e.message||'No se pudo abrir el micrófono.';
}

let MIC_DEVICES=[];
async function micListDevices(ask){
  if(!navigator.mediaDevices?.enumerateDevices){toast('Este navegador no permite listar micrófonos (necesita HTTPS).',true);return}
  if(ask){try{const s=await navigator.mediaDevices.getUserMedia({audio:true});s.getTracks().forEach(t=>t.stop())}catch(e){toast(micErr(e),true);return}}
  MIC_DEVICES=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='audioinput');
  toast(MIC_DEVICES.length?`${MIC_DEVICES.length} micrófono(s) detectado(s).`:'No hay micrófonos conectados.');
  render();
}

// ---------- pantalla ----------
microphonesPage=function(){
  const devs=[['','Micrófono predeterminado'],...MIC_DEVICES.map((d,i)=>[d.deviceId,d.label||('Micrófono '+(i+1))])];
  const live=agentLive();
  return `${pageTitle('Micrófonos y talkover','Tu voz entra a la mezcla: en este equipo y, si quieres, en el stream en vivo.','',agentLive())}
  <section class="panel"><div class="panel-head"><h2>Nivel de voz</h2><span data-mic-duck class="micro muted">música a volumen normal</span></div>
    <div class="micvu"><div class="micvu-bar" data-mic-vu style="width:0%"></div></div>
    <div class="pillbar spaced">
      ${button(MIC.sending?'⏹ Quitar del stream':'📡 Enviar al stream','mic-stream',{},MIC.sending?'active':'primary')}
      ${button(state.micMonitor?'🔊 Escuchar en la sala: SÍ':'🔈 Escuchar en la sala: NO','mic-monitor',{},state.micMonitor?'active':'')}
      ${button(state.micProcessing?'Procesamiento de voz: SÍ':'Procesamiento de voz: NO','mic-processing',{},state.micProcessing?'active':'')}
      <label class="field compact">Talkover${sel('talkover',Object.entries(MIC_TALK_LABEL),state.talkover,'data-change="talkover-mode"')}</label>
    </div>
    <div id="mic-status" class="spaced">${micStatusHtml()}</div>
    ${live?'':'<div class="callout spaced">Para que tu voz salga en el stream conecta primero el <strong>Agente DJ</strong> (con tu sesión AUDIT-IA). Sin agente, el micrófono funciona solo en este equipo.</div>'}
  </section>
  <div class="grid2 spaced">${state.mics.map(m=>`<section class="panel"><div class="panel-head"><h2>🎙 ${esc(m.name)}</h2>${tag(m.enabled?(m.mute?'ABIERTO · MUTE':'ABIERTO'):'CERRADO',m.enabled&&!m.mute?'ok':'pending')}</div>
    <div class="stack-sm">
      <label class="field">Entrada${sel('device',devs,m.device,`data-change="mic-device" data-id="${m.id}"`)}</label>
      ${slider('gain','Ganancia',m.gain,0,100,`data-change="mic-gain" data-id="${m.id}"`)}
      ${slider('hi','Agudos (dB)',m.hi,-12,12,`data-change="mic-hi" data-id="${m.id}"`)}
      ${slider('low','Graves (dB)',m.low,-12,12,`data-change="mic-low" data-id="${m.id}"`)}
      <div class="pillbar">${button(m.enabled?'Cerrar micrófono':'Abrir micrófono','mic-enable',{id:m.id},m.enabled?'active':'primary')}${button(m.mute?'MUTE ACTIVO':'MUTE OFF','mic-mute',{id:m.id},m.mute?'':'active')}</div>
      ${MIC.ch[m.id]?.label?`<small class="muted">${esc(MIC.ch[m.id].label)}</small>`:''}
    </div></section>`).join('')}</div>
  <section class="panel spaced"><h2>Dispositivos</h2><div class="pillbar">${button('Detectar micrófonos','mic-permission',{},'primary')}</div>
    <p class="muted spaced">El navegador pide permiso la primera vez. «Procesamiento de voz» aplica cancelación de eco y supresión de ruido; apágalo si tu micrófono ya pasa por una mezcladora. «Escuchar en la sala» queda apagado por defecto para evitar acoples con los parlantes.</p></section>`;
};

window.__ASMIC={state:()=>({open:Object.keys(MIC.ch).map(Number),level:MIC.level,ducked:MIC.ducked,sending:MIC.sending,wsOpen:MIC.wsOpen,stats:MIC.stats,error:MIC.error,talkover:state.talkover})};

// ===== 07c · V2 · Pantalla 2 (proyector / TV) =====
// Abre una ventana «Programa» que muestra en vivo la salida Programa del compositor (lo que ve el público).
// Se lleva al segundo monitor o proyector y se pone a pantalla completa; se controla desde la consola:
// «Enviar a programa» (con la transición elegida), «Detener» y «Pánico» (logo fijo al instante).
// Si el navegador permite conocer las pantallas (Window Management API), la ventana se abre directamente
// en la pantalla secundaria. El video viaja dentro del mismo equipo (MediaStream del lienzo): no se transmite.
const P2={win:null,video:null,timer:0,screen:''};
state.programPanic=false;

function p2Open(){return !!(P2.win&&!P2.win.closed)}

async function p2Target(){
  // Pantalla secundaria, si el navegador lo permite (pide permiso la primera vez).
  if(!('getScreenDetails' in window))return null;
  try{const d=await window.getScreenDetails();const s=d.screens.find(x=>!x.isPrimary)||null;
    if(s)return {left:s.availLeft,top:s.availTop,width:s.availWidth,height:s.availHeight,label:s.label||'pantalla secundaria'}}
  catch(e){}
  return null;
}

const P2_HTML=`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>AUDIT SOUND · Programa</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>html,body{margin:0;height:100%;background:#000;overflow:hidden;cursor:none}video{position:fixed;inset:0;width:100%;height:100%;object-fit:contain;background:#000}
#hint{position:fixed;left:50%;bottom:6%;transform:translateX(-50%);font:600 18px system-ui,sans-serif;color:#cfe;background:#000b;border:1px solid #4a6;
border-radius:12px;padding:12px 18px;transition:opacity .6s;cursor:default}body.quiet #hint{opacity:0}</style></head>
<body><video id="pgm" autoplay muted playsinline></video><div id="hint">Pantalla de programa · doble clic o tecla F: pantalla completa</div>
<script>const fs=()=>{if(!document.fullscreenElement)document.documentElement.requestFullscreen().catch(()=>{});else document.exitFullscreen()};
addEventListener('dblclick',fs);addEventListener('keydown',e=>{if(e.key==='f'||e.key==='F')fs()});
setTimeout(()=>document.body.classList.add('quiet'),5000);<\/script></body></html>`;

async function p2Show(){
  if(p2Open()){P2.win.focus();return}
  vjStart();
  const t=await p2Target();
  const feat=t?`popup,left=${t.left},top=${t.top},width=${t.width},height=${t.height}`:'popup,width=1280,height=720';
  const w=window.open('','as-programa',feat);
  if(!w){toast('El navegador bloqueó la ventana. Permite ventanas emergentes para este sitio y vuelve a intentarlo.',true);return}
  w.document.open();w.document.write(P2_HTML);w.document.close();
  const v=w.document.getElementById('pgm');
  try{v.srcObject=VJ.program.captureStream(30)}catch(e){toast('Este navegador no puede enviar el video a otra ventana.',true);w.close();return}
  v.play().catch(()=>{});
  P2.win=w;P2.video=v;P2.screen=t?t.label:'';
  clearInterval(P2.timer);
  P2.timer=setInterval(()=>{if(!p2Open()){clearInterval(P2.timer);P2.win=null;P2.video=null;command('video.output',{output:'screen-2',open:false},'LOCAL');render()}},1000);
  command('video.output',{output:'screen-2',open:true,screen:P2.screen||'ventana'},'LOCAL');
  toast(t?`Pantalla 2 abierta en ${t.label}. Haz doble clic en ella para pantalla completa.`
         :'Pantalla 2 abierta: arrástrala al proyector y haz doble clic en ella para pantalla completa.');
  render();
}

function p2Close(){if(p2Open())P2.win.close();P2.win=null;P2.video=null;clearInterval(P2.timer);render()}

// Barra de control de la salida (se muestra en «Producción video» y en la consola).
function p2Controls(){
  return `<div class="pillbar spaced">${button(p2Open()?'🖵 Pantalla 2: ABIERTA':'🖵 Abrir pantalla 2 (proyector)','p2-open',{},p2Open()?'active':'primary')}
    ${p2Open()?button('Cerrar pantalla 2','p2-close'):''}
    ${button(state.programPanic?'⚠ PÁNICO ACTIVO · volver':'⚠ Pánico: logo fijo','video-panic',{},state.programPanic?'danger active':'danger')}</div>
    <small class="muted">${p2Open()?`Programa en la pantalla 2${P2.screen?' ('+esc(P2.screen)+')':''}. Lo que envíes a programa se ve allí con la transición elegida.`:'La pantalla 2 muestra solo la salida Programa, sin controles, para el proyector o la TV.'}</small>`;
}

async function p2Action(n){
  switch(n){
    case 'p2-open':await p2Show();break;
    case 'p2-close':p2Close();break;
    case 'video-panic':state.programPanic=!state.programPanic;command('video.program',{op:state.programPanic?'panic':'panic-off'},'LOCAL');
      toast(state.programPanic?'Pánico: el público ve el logo fijo.':'Programa restablecido.');render();break;
  }
}

window.__ASP2={open:p2Open,
  // Pixel del video que muestra la pantalla 2 (para pruebas): lo que realmente ve el público.
  sample(x,y){const v=P2.video;if(!v||!v.videoWidth)return null;const c=P2.win.document.createElement('canvas');c.width=v.videoWidth;c.height=v.videoHeight;
    const g=c.getContext('2d');g.drawImage(v,0,0);return Array.from(g.getImageData(Math.round(x*c.width),Math.round(y*c.height),1,1).data)},
  size(){const v=P2.video;return v?[v.videoWidth,v.videoHeight]:null}};

// ===== 07d · Efectos de audio reales (motor del stream) =====
// Los dos bancos FX controlan los efectos del MOTOR (engine/fx/fx_rack.hpp) a través del agente
// (comando «fx», solo operador/admin con control de la sesión). Lo que se oye en el stream cambia de
// verdad. Sin agente conectado, los bancos solo guardan la configuración (se avisa en pantalla).
const FX_TYPES=[['Echo','echo','Eco'],['Delay','delay','Delay ping-pong'],['Reverb','reverb','Reverb'],['Filter','filter','Filtro DJ'],
  ['Flanger','flanger','Flanger'],['Phaser','phaser','Phaser'],['Bitcrusher','crush','Bitcrusher']];
const FX_ENGINE=Object.fromEntries(FX_TYPES.map(([ui,en])=>[ui,en]));
const FX_TARGETS=[['A','A','Deck A'],['B','B','Deck B'],['Master','master','Salida general']];
const FX_TARGET=Object.fromEntries(FX_TARGETS.map(([ui,en])=>[ui,en]));
const FX_PARAM_LABEL={Echo:'Tiempo',Delay:'Tiempo',Reverb:'Tamaño de sala',Filter:'Frecuencia (← graves · agudos →)',
  Flanger:'Velocidad',Phaser:'Velocidad',Bitcrusher:'Intensidad'};
const FX_SYNC_BEATS=['1/4','1/2','3/4','1','1 ½','2'];
const FXS={sent:{},error:{},timer:{}};
// Normaliza configuraciones guardadas con opciones que el motor no tiene (Custom, MIC, Video).
for(const f of state.fx){if(!FX_ENGINE[f.type])f.type='Echo';if(!FX_TARGET[f.channel])f.channel='Master'}

function fxParamText(f){
  const p=f.parameter/100;
  if((f.type==='Echo'||f.type==='Delay')&&f.bpmSync)return FX_SYNC_BEATS[Math.min(5,Math.floor(p*6))]+' pulso';
  if(f.type==='Echo'||f.type==='Delay')return Math.round(60+940*p)+' ms';
  if(f.type==='Filter')return p<0.48?'pasa-bajos':p>0.52?'pasa-altos':'neutro';
  return f.parameter+' %';
}

async function fxSend(f){
  if(!agentLive()){FXS.sent[f.id]=false;fxPaint(f);return}
  try{
    await agentFetch(`/sessions/${AGENT.sid}/commands`,{method:'POST',idem:true,body:{action:'fx',params:{bank:f.id,
      type:FX_ENGINE[f.type],target:FX_TARGET[f.channel],on:!!f.on,wet:Math.max(0,Math.min(1,f.wet/100)),
      param:Math.max(0,Math.min(1,f.parameter/100)),sync:!!f.bpmSync}}});
    FXS.sent[f.id]=true;FXS.error[f.id]='';
  }catch(e){
    FXS.sent[f.id]=false;
    FXS.error[f.id]=e.code==='capability_unavailable'?'el motor de este servidor aún no tiene efectos (falta desplegar)':
      e.status===403?'tu rol no permite cambiar efectos':e.message||'no se pudo aplicar';
  }
  fxPaint(f);
}
// Los deslizadores envían como máximo cada 150 ms (el último valor siempre llega).
function fxChanged(f,now){clearTimeout(FXS.timer[f.id]);if(now)return fxSend(f);FXS.timer[f.id]=setTimeout(()=>fxSend(f),150)}

function fxStatusHtml(f){
  if(!agentLive())return tag('SIN AGENTE · NO SUENA','demo');
  if(FXS.error[f.id])return `${tag('NO APLICADO','bad')} <small class="red">${esc(FXS.error[f.id])}</small>`;
  if(FXS.sent[f.id])return tag(f.on?'SONANDO EN EL STREAM':'APAGADO EN EL STREAM',f.on?'ok':'pending');
  return tag('SIN ENVIAR','pending');
}
function fxPaint(f){
  const el=document.getElementById('fx-status-'+f.id);if(el)el.innerHTML=fxStatusHtml(f);
  const pv=document.getElementById('fx-param-'+f.id);if(pv)pv.textContent=fxParamText(f);
}

effectsPage=function(){
  return `${pageTitle('Efectos FX','Dos bancos de efectos que suenan en el stream: eco, delay, reverb, filtro, flanger, phaser y bitcrusher.','',agentLive())}
  ${agentLive()?'':'<div class="callout">Conecta el <strong>Agente DJ</strong> para que los efectos suenen en el stream. Sin agente, los bancos solo guardan la configuración.</div>'}
  <div class="grid2 spaced">${state.fx.map(f=>`<section class="panel"><div class="panel-head"><h2>◈ BANCO FX${f.id}</h2>${button(f.on?'ENCENDIDO':'APAGADO','fx-toggle',{id:f.id},f.on?'active':'')}</div>
    <div id="fx-status-${f.id}" class="spaced">${fxStatusHtml(f)}</div>
    <div class="stack-sm spaced">
      <label class="field">Efecto${sel('type',FX_TYPES.map(([ui,,label])=>[ui,label]),f.type,`data-change="fx-type" data-id="${f.id}"`)}</label>
      <label class="field">Aplicar a${sel('channel',FX_TARGETS.map(([ui,,label])=>[ui,label]),f.channel,`data-change="fx-channel" data-id="${f.id}"`)}</label>
      ${slider('wet','Mezcla (seco / efecto)',f.wet,0,100,`data-change="fx-wet" data-id="${f.id}"`)}
      ${slider('parameter',FX_PARAM_LABEL[f.type]||'Parámetro',f.parameter,0,100,`data-change="fx-param" data-id="${f.id}"`)}
      <small class="muted">Valor: <b id="fx-param-${f.id}">${fxParamText(f)}</b></small>
      ${['Echo','Delay','Flanger','Phaser'].includes(f.type)?`<label class="toggle"><input type="checkbox" data-change="fx-sync" data-id="${f.id}" ${f.bpmSync?'checked':''}>Sincronizar al BPM del deck</label>`:''}
      ${button('Guardar preset','fx-save-preset',{id:f.id})}
    </div></section>`).join('')}</div>
  <section class="panel spaced"><h2>Presets</h2>${state.fxPresets.map(p=>`<div class="listrow"><div><strong>${esc(p.name)}</strong><small>FX${p.bank} · ${esc((FX_TYPES.find(t=>t[0]===p.type)||[,,p.type])[2])} · ${p.wet}%</small></div><div class="actions">${button('Aplicar','fx-apply-preset',{id:p.id})}${button('×','fx-remove-preset',{id:p.id},'danger')}</div></div>`).join('')||'<div class="empty">Todavía no hay presets.</div>'}</section>`;
};

// Al conectar el agente, se envía la configuración actual de los bancos encendidos.
let FX_LIVE_PREV=false;
setInterval(()=>{const live=agentLive();if(live&&!FX_LIVE_PREV)for(const f of state.fx)if(f.on)fxSend(f);FX_LIVE_PREV=live},1000);

window.__ASFX={state:()=>state.fx.map(f=>({id:f.id,type:f.type,channel:f.channel,on:f.on,wet:f.wet,parameter:f.parameter,sync:f.bpmSync,
  sent:!!FXS.sent[f.id],error:FXS.error[f.id]||''}))};

// ===== 07e · V1b videoclips con sonido · V3 fotos, presentaciones y cues de eventos =====
// - Fotos: un deck de video puede mostrar una imagen (se mezcla igual que un video).
// - Presentaciones: un PDF (convertido en el navegador con pdf.js, sin internet) o varias fotos forman
//   una presentación; el deck muestra una diapositiva, con ◀ ▶ y avance automático.
// - Videoclips (DJ de video): el mismo archivo va al deck de audio (sonido) y al deck de video
//   (imagen) del mismo lado. La imagen sigue al audio: play/pausa, posición, saltos y velocidad (pitch);
//   con «crossfader compartido» el crossfader de audio mueve también la mezcla de video.
// - Cues de eventos: cada cue elige un video, foto o presentación; «Ejecutar» lo carga en el deck que
//   no está al aire y lo pasa a programa con la transición elegida. Con «automático», se ejecuta a su hora.
const VX={img:{A:null,B:null},imgId:{A:'',B:''},timer:{A:0,B:0},anim:0};
const VX_PRES_KEY='as.presentations';
for(const d of ['A','B']){const v=state.video[d];if(!v.kind)v.kind='video';if(v.page==null)v.page=0;if(v.auto==null)v.auto=0;v.clip=false}
if(state.clipXfader==null)state.clipXfader=true;
if(state.cueAuto==null)state.cueAuto=false;

// ---------- presentaciones (lista guardada en el navegador; las diapositivas son imágenes de la biblioteca) ----------
function vxPresSave(){try{localStorage.setItem(VX_PRES_KEY,JSON.stringify(state.tracks.filter(t=>t.kind==='presentation').map(t=>({id:t.id,name:t.name,pages:t.pages}))))}catch(e){}}
function vxPresLoad(){let list=[];try{list=JSON.parse(localStorage.getItem(VX_PRES_KEY)||'[]')}catch(e){}
  for(const p of list)if(!state.tracks.some(t=>t.id===p.id))state.tracks.push(vxPresTrack(p.id,p.name,p.pages))}
function vxPresTrack(id,name,pages){return {id,name,artist:`Presentación · ${pages.length} diapositiva(s)`,kind:'presentation',genre:'Presentación',bpm:0,duration:0,src:null,demo:false,pages}}
vxPresLoad();

function vxImageId(deck){const v=state.video[deck];
  if(v.kind==='image')return v.track||'';
  if(v.kind==='slides'){const p=trackFor(v.pres);return p&&p.pages?p.pages[Math.max(0,Math.min(p.pages.length-1,v.page))]||'':''}
  return ''}
function vxImg(deck){const id=vxImageId(deck);if(!id)return null;
  // Tras recargar, la biblioteca (IndexedDB) entrega las imágenes un poco después: sin URL todavía no
  // se fija la imagen, para volver a intentarlo en el próximo cuadro (antes quedaba vacía para siempre).
  if(VX.imgId[deck]!==id){const url=mediaUrls.get(id);if(!url)return null;VX.imgId[deck]=id;const im=new Image();im.src=url;VX.img[deck]=im}
  return VX.img[deck]}

// Fuente del deck: foto o diapositiva si corresponde; si no, el video de siempre.
const vxSourceVideo=vjSource;
vjSource=function(deck){const k=state.video[deck].kind;
  if(k==='image'||k==='slides'){const im=vxImg(deck);if(im&&im.complete&&im.naturalWidth)return {src:im,w:im.naturalWidth,h:im.naturalHeight,video:false};return null}
  return vxSourceVideo(deck)};

function vxSetVisual(deck,patch){
  const v=state.video[deck];
  if(v.clip)vxClipOff(deck,true);
  if(patch.kind!=='video'){vjLoad(deck,null);v.playing=false}
  clearInterval(VX.timer[deck]);VX.timer[deck]=0;
  Object.assign(v,{track:null,pres:null,page:0,auto:0},patch);
  vjStart();
}

const vxLoadBase=loadToDeck;
loadToDeck=async function(id,deck){const t=trackFor(id);
  if(t&&t.kind==='image'){vxSetVisual(deck,{kind:'image',track:id});command('video.transport',{op:'load-image',id,deck},'LOCAL');toast(`Foto «${t.name}» en el deck de video ${deck}`);render();return}
  if(t&&t.kind==='presentation'){vxSetVisual(deck,{kind:'slides',pres:id,page:0});command('video.transport',{op:'load-slides',id,deck},'LOCAL');toast(`Presentación «${t.name}» en el deck ${deck} (${t.pages.length} diapositivas)`);render();return}
  if(t&&t.kind==='video'&&state.video[deck].kind!=='video')vxSetVisual(deck,{kind:'video'});
  return vxLoadBase(id,deck)};

function vxSlide(deck,delta){const v=state.video[deck],p=trackFor(v.pres);if(!p)return;
  const n=p.pages.length;v.page=((v.page+delta)%n+n)%n;command('video.transport',{op:'slide',deck,page:v.page+1},'LOCAL');vxPaint(deck)}
function vxAuto(deck,secs){const v=state.video[deck];v.auto=secs;clearInterval(VX.timer[deck]);VX.timer[deck]=0;
  if(secs>0)VX.timer[deck]=setInterval(()=>vxSlide(deck,1),secs*1000)}
function vxPaint(deck){const el=document.getElementById('vx-page-'+deck),v=state.video[deck],p=trackFor(v.pres);
  if(el&&p)el.textContent=`Diapositiva ${v.page+1} de ${p.pages.length}`}

// ---------- PDF → diapositivas (pdf.js incluido en /vendor, funciona sin internet) ----------
let VX_PDF=null;
async function vxPdfLib(){if(VX_PDF)return VX_PDF;
  const lib=await import('/vendor/pdfjs/pdf.min.mjs');lib.GlobalWorkerOptions.workerSrc='/vendor/pdfjs/pdf.worker.min.mjs';VX_PDF=lib;return lib}
async function vxImportPdf(file){
  const lib=await vxPdfLib();
  const doc=await lib.getDocument({data:new Uint8Array(await file.arrayBuffer())}).promise;
  const base=file.name.replace(/\.pdf$/i,''),pages=[];
  toast(`Convirtiendo «${base}» (${doc.numPages} páginas)…`);
  for(let i=1;i<=doc.numPages;i++){
    const page=await doc.getPage(i),vp0=page.getViewport({scale:1}),scale=Math.min(4,1920/vp0.width),vp=page.getViewport({scale});
    const c=document.createElement('canvas');c.width=Math.round(vp.width);c.height=Math.round(vp.height);
    const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);
    await page.render({canvasContext:g,viewport:vp,canvas:c}).promise;
    const blob=await new Promise(r=>c.toBlob(r,'image/png'));
    pages.push(addTrackFromFile(new File([blob],`${base} · ${i} de ${doc.numPages}.png`,{type:'image/png'})).id);
  }
  return vxNewPresentation(base,pages);
}
function vxNewPresentation(name,pages){const t=vxPresTrack(uid('pres'),name,pages);state.tracks.push(t);vxPresSave();
  command('catalog.import',{id:t.id,name,type:'presentation',pages:pages.length},'LOCAL');return t}

const vxUploadBase=handleMediaUpload;
handleMediaUpload=async function(input){const files=[...input.files],key=input.dataset.file||'';
  const pdfs=files.filter(f=>f.type==='application/pdf'||/\.pdf$/i.test(f.name));
  const imgs=files.filter(f=>f.type.startsWith('image/'));
  const deck=/^(video|visual)-[AB]$/.test(key)?key.slice(-1):null;
  if(!pdfs.length&&!(deck&&imgs.length>1))return vxUploadBase(input);
  try{
    let last=null;
    for(const f of pdfs)last=await vxImportPdf(f);
    if(deck&&imgs.length>1&&!pdfs.length)last=vxNewPresentation(imgs.length+' fotos',imgs.map(f=>addTrackFromFile(f).id));
    if(deck&&last)await loadToDeck(last.id,deck);else{render();toast('Presentación añadida a la biblioteca.')}
  }catch(e){toast('No se pudo leer el PDF: '+(e.message||e),true)}
  input.value=''};

// ---------- V1b: videoclips (imagen + sonido sincronizados) ----------
async function vxClipOn(deck){
  const v=state.video[deck],t=trackFor(v.track);
  if(v.kind!=='video'||!t||!mediaUrls.has(t.id)){toast('Carga primero un video en el deck '+deck,true);return}
  if(LIVE.on){toast('Los videoclips con sonido usan el audio del navegador: desactiva el «motor profesional» para usarlos.',true);return}
  const a=audioEls[deck];a.pause();a.src=mediaUrls.get(t.id);a.load();
  Object.assign(state.deck[deck],{track:t.id,playing:false,cues:{},bpm:t.bpm||120});
  try{initAudio()}catch(e){}
  v.clip=true;const el=vjVideo(deck);el.pause();el.currentTime=0;
  command('video.transport',{op:'clip-on',deck,id:t.id},'LOCAL');
  toast(`Videoclip en ${deck}: el sonido va al deck de audio ${deck} y la imagen lo sigue.`);render()}
function vxClipOff(deck,silent){const v=state.video[deck];if(!v.clip)return;v.clip=false;
  const a=audioEls[deck];a.pause();state.deck[deck].playing=false;
  if(!silent){command('video.transport',{op:'clip-off',deck},'LOCAL');toast('Videoclip desvinculado: audio e imagen vuelven a ser independientes.');render()}}
// La imagen sigue al audio en cada cuadro: reproducción, posición (saltos, CUE) y velocidad (pitch).
function vxSync(){requestAnimationFrame(vxSync);
  let any=false;
  for(const d of ['A','B']){const v=state.video[d];if(!v.clip)continue;any=true;
    const a=audioEls[d],el=VJ.el[d];if(!el||!vjHasSource(d)||!(el.readyState>=1))continue;
    const rate=a.playbackRate||1;if(Math.abs(el.playbackRate-rate)>1e-3)el.playbackRate=rate;
    if(a.paused){if(!el.paused)el.pause()}else if(el.paused)el.play().catch(()=>{});
    if(Math.abs(el.currentTime-a.currentTime)>0.08&&el.duration&&a.currentTime<=el.duration)el.currentTime=a.currentTime;
    v.playing=!a.paused}
  if(any&&state.clipXfader&&state.videoMix!==state.audioCross){state.videoMix=state.audioCross;
    const s=document.querySelector('input[data-change="video-cross"]');if(s&&document.activeElement!==s)s.value=state.videoMix}}
requestAnimationFrame(vxSync);

// ---------- pantalla: controles de cada deck de video ----------
videoControls=function(deck){
  const v=state.video[deck],vis=state.tracks.filter(t=>(t.kind==='video'||t.kind==='image'||t.kind==='presentation')&&(t.kind==='presentation'||mediaUrls.has(t.id)));
  const cur=v.kind==='slides'?v.pres:v.track,curT=trackFor(cur);
  const kindTag={video:'VIDEO',image:'FOTO',slides:'PRESENTACIÓN'}[v.kind]||'VIDEO';
  const label=t=>({video:'▷ ',image:'▣ ',presentation:'▤ '}[t.kind]||'')+t.name;
  const p=v.kind==='slides'?trackFor(v.pres):null;
  return `<section class="panel video-controls"><div class="panel-head"><h2>VIDEO DECK ${deck}</h2>${tag(curT?kindTag+(v.clip?' · CON SONIDO':''):'SIN FUENTE',curT?'ok':'pending')}</div>
  <div class="vj-deck-slot" data-vslot="deck-${deck}"></div>
  ${v.kind==='video'?`<div class="pillbar spaced">${v.clip?`<small class="muted">El videoclip sigue al <b>deck de audio ${deck}</b>: usa PLAY, CUE y pitch del deck de audio.</small>`:`${button(v.playing?'❚❚ Pausar':'▶ Reproducir','video-play',{deck},'primary')}${button('CUE','video-cue',{deck})}${button(v.loop?'LOOP ✓':'LOOP','video-loop',{deck},v.loop?'active':'')}`}
    ${curT?button(v.clip?'🔊 Videoclip con sonido: SÍ':'🔇 Videoclip con sonido: NO','vx-clip',{deck},v.clip?'active':''):''}
    ${v.clip?button(state.clipXfader?'⇄ Crossfader compartido: SÍ':'⇄ Crossfader compartido: NO','vx-xlink',{deck},state.clipXfader?'active':''):''}</div>`:''}
  ${p?`<div class="pillbar spaced">${button('◀','vx-prev',{deck})}<span id="vx-page-${deck}" class="micro">Diapositiva ${v.page+1} de ${p.pages.length}</span>${button('▶','vx-next',{deck})}
    <label class="field compact">Avance${sel('vx-auto-'+deck,[['0','Manual'],['5','Cada 5 s'],['10','Cada 10 s'],['20','Cada 20 s'],['30','Cada 30 s']],String(v.auto||0),`data-change="vx-auto" data-deck="${deck}"`)}</label></div>`:''}
  <div class="pillbar spaced"><label class="btn">+ Video, foto o PDF ${deck}<input type="file" data-file="video-${deck}" accept="video/*,image/*,application/pdf,.pdf" multiple hidden></label></div>
  ${vis.length?`<label class="field">Desde la biblioteca${sel('video-pick-'+deck,[['','— elegir —'],...vis.map(t=>[t.id,label(t)])],cur&&vis.some(t=>t.id===cur)?cur:'',`data-change="video-pick" data-deck="${deck}"`)}</label>`:''}
  ${v.kind==='video'&&!v.clip?slider('seek','Posición',v.seek,0,100,`data-change="video-seek" data-deck="${deck}"`):''}
  <small>${esc(curT?curT.name:'Carga un video, una foto o un PDF (presentación). Varias fotos a la vez forman una presentación.')}</small></section>`};

// ---------- V3: cues de eventos reales ----------
function vxCrossTo(target){cancelAnimationFrame(VX.anim);
  if(state.videoTrans==='cut'||!state.videoLive){state.videoMix=target;return}
  const from=state.videoMix,t0=performance.now(),ms=900;
  const step=()=>{const k=Math.min(1,(performance.now()-t0)/ms);state.videoMix=Math.round(from+(target-from)*k);
    const s=document.querySelector('input[data-change="video-cross"]');if(s)s.value=state.videoMix;if(k<1)VX.anim=requestAnimationFrame(step)};
  VX.anim=requestAnimationFrame(step)}
async function vxRunCue(c,auto){
  const t=trackFor(c.item);
  if(!t){toast(`Cue «${c.name}»: elige qué mostrar (video, foto o presentación).`,true);return false}
  c.lastRun=vxToday();                               // antes de esperar nada: el chequeo siguiente no lo repite
  // El cue manda sobre la mezcla de video: si había un videoclip con crossfader compartido, se desvincula
  // (si no, el crossfader de audio devolvería la mezcla a su posición en el siguiente cuadro).
  if(state.clipXfader&&(state.video.A.clip||state.video.B.clip)){state.clipXfader=false;toast('Crossfader de video desvinculado del de audio para el cue.')}
  const deck=state.videoMix<50?'B':'A';             // el deck que NO está al aire
  await loadToDeck(t.id,deck);
  if(t.kind==='video'){const el=vjVideo(deck);el.currentTime=0;try{await el.play();state.video[deck].playing=true}catch(e){}}
  vxCrossTo(deck==='A'?0:100);
  if(!state.videoLive){state.videoLive=true;state.programSource=deck}
  command('event.cue',{id:c.id,action:'execute',item:t.id,deck,auto:!!auto},'LOCAL');
  toast(`${auto?'Cue automático':'Cue'} «${c.name}»: ${t.name} al aire (deck ${deck}).`);save();render();return true}
// Ejecución automática a la hora del cue (una vez por día).
// Fecha LOCAL (antes en UTC: en Ecuador el «día» cambiaba a las 19:00 y un cue podía repetirse o no correr).
function vxToday(d=new Date()){return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`}
// Un cue vence si su hora llegó hace como máximo VX_CUE_GRACIA_MIN minutos y hoy no se ejecutó. Antes solo
// valía el minuto exacto: si «Automático» se activaba (o el chequeo de 10 s caía) justo al cambiar de minuto,
// el cue se perdía.
const VX_CUE_GRACIA_MIN=2;
function vxDueCues(){if(!state.cueAuto)return;const now=new Date(),day=vxToday(now),nowMin=now.getHours()*60+now.getMinutes();
  for(const c of state.cuesheets){const m=/^(\d{1,2}):(\d{2})$/.exec(c.time||'');if(!m||!c.item||c.lastRun===day)continue;
    const d=nowMin-(+m[1]*60+ +m[2]);if(d>=0&&d<=VX_CUE_GRACIA_MIN)vxRunCue(c,true)}
  vxMarcarRevision(now)}
setInterval(vxDueCues,10000);

// «Automático» se guarda con el resto del estado (antes volvía a «NO» al recargar y los cues dejaban de
// dispararse sin aviso). Si la consola estuvo cerrada o recargándose cuando vencía un cue, ese cue NO se
// ejecuta solo al volver (podría salir fuera de tiempo): se avisa y se lista para ejecutarlo a mano.
// La hora de la última revisión va en una clave aparte y pequeña, para no reescribir todo el estado cada 10 s.
const VX_CUE_REVISION='auditsound.v06.cueRevision';
function vxMarcarRevision(now){try{localStorage.setItem(VX_CUE_REVISION,String(now.getTime()))}catch(e){}}
function vxCuesPerdidos(now=new Date()){
  let desde=0;try{desde=+localStorage.getItem(VX_CUE_REVISION)||0}catch(e){}
  if(!state.cueAuto||!desde||desde>=now.getTime())return [];
  const day=vxToday(now),nowMin=now.getHours()*60+now.getMinutes(),ini=new Date(desde),
    desdeMin=vxToday(ini)===day?ini.getHours()*60+ini.getMinutes():-1;
  return state.cuesheets.filter(c=>{const m=/^(\d{1,2}):(\d{2})$/.exec(c.time||'');if(!m||!c.item||c.lastRun===day)return false;
    const t=+m[1]*60+ +m[2];return t>desdeMin&&nowMin-t>VX_CUE_GRACIA_MIN});
}
state.cueMissed=vxCuesPerdidos().map(c=>c.id);
if(state.cueAuto){vxMarcarRevision(new Date());
  setTimeout(()=>toast(state.cueMissed.length?`Cues automáticos activos. ${state.cueMissed.length} cue(s) vencieron con la consola cerrada y no se ejecutaron: revísalos en «Eventos».`:'Cues automáticos activos (se mantuvo «Automático: SÍ»).',state.cueMissed.length>0),1200)}

eventPage=function(){
  const items=state.tracks.filter(t=>(t.kind==='video'&&mediaUrls.has(t.id))||(t.kind==='image'&&mediaUrls.has(t.id))||t.kind==='presentation');
  const opt=[['','— qué mostrar —'],...items.map(t=>[t.id,({video:'▷ ',image:'▣ ',presentation:'▤ '}[t.kind])+t.name])];
  return `${pageTitle('Eventos y presentaciones','Organiza el evento: cada cue muestra un video, una foto o una presentación a su hora.')}<div class="grid2"><section class="panel"><h2>Calendario de eventos</h2><form data-form="event"><div class="formrow">${field('name','Nombre de evento','','text','required')}${field('date','Fecha','','date','required')}${field('venue','Lugar','', 'text','required')}${field('start','Hora de inicio','18:00','time','required')}</div><button class="primary" type="submit">+ Crear evento</button></form><div class="divider"></div>${state.events.map(e=>`<div class="listrow"><div><strong>${esc(e.name)}</strong><small>${esc(e.date)} · ${esc(e.start)} · ${esc(e.venue)}</small></div>${button('Eliminar','event-delete',{id:e.id},'danger')}</div>`).join('')||'<div class="empty">Sin eventos programados.</div>'}</section>
  <section class="panel"><div class="panel-head"><h2>Cues del evento</h2>${button(state.cueAuto?'⏰ Automático: SÍ':'⏰ Automático: NO','vx-cue-auto',{},state.cueAuto?'active':'')}</div>
  ${(state.cueMissed||[]).length?`<div class="callout spaced" data-cues-perdidos><strong>No se ejecutaron mientras la consola estuvo cerrada:</strong> ${state.cuesheets.filter(c=>state.cueMissed.includes(c.id)).map(c=>esc(c.time+' · '+c.name)).join(' — ')}. Ejecútalos a mano con «Ejecutar» si aún corresponde. ${button('Entendido','vx-cue-missed-ok')}</div>`:''}
  <form data-form="cue"><div class="formrow">${field('time','Hora','19:15','time','required')}${field('name','Escena','','text','required')}<label class="field">Mostrar${sel('item',opt,'')}</label></div><button type="submit" class="primary">+ Agregar cue</button></form><div class="divider"></div>
  ${state.cuesheets.map(c=>{const t=trackFor(c.item);return `<div class="listrow"><div><strong>${esc(c.time)} · ${esc(c.name)}</strong><small>${t?esc(({video:'Video',image:'Foto',presentation:'Presentación'}[t.kind]||'')+' · '+t.name):'Sin contenido elegido'}${c.lastRun?' · ejecutado '+esc(c.lastRun):''}</small></div><div class="actions">${button('Ejecutar','cue-execute',{id:c.id},'primary')}${button('×','cue-delete',{id:c.id},'danger')}</div></div>`}).join('')||'<p class="muted">Sin cues. Agrega escenas para el evento.</p>'}
  <div class="callout spaced">«Ejecutar» carga el contenido en el deck que no está al aire y lo pasa a programa con la transición elegida en «Producción video». Con «Automático: SÍ» cada cue se ejecuta solo a su hora (con esta pestaña abierta).</div></section></div>
  <section class="panel spaced"><h2>Recursos audiovisuales</h2><div class="pillbar">${button('Mezcladora de video','navigate',{page:'video'})}${button('Biblioteca multimedia','navigate',{page:'biblioteca'})}</div></section>`};

async function vxAction(n,a){switch(n){
  case 'vx-clip':{const d=a.deck;state.video[d].clip?vxClipOff(d):await vxClipOn(d);break}
  case 'vx-xlink':state.clipXfader=!state.clipXfader;toast(state.clipXfader?'El crossfader de audio mueve también la mezcla de video.':'Crossfader de video independiente.');render();break;
  case 'vx-prev':vxSlide(a.deck,-1);break;
  case 'vx-next':vxSlide(a.deck,1);break;
  case 'vx-cue-auto':state.cueAuto=!state.cueAuto;toast(state.cueAuto?'Los cues se ejecutarán solos a su hora (deja esta pestaña abierta).':'Cues en modo manual.');save();render();vxDueCues();break;
  case 'cue-execute':{const c=state.cuesheets.find(c=>c.id===a.id);if(c){state.cueMissed=(state.cueMissed||[]).filter(x=>x!==c.id);await vxRunCue(c,false)}break}
  case 'vx-cue-missed-ok':state.cueMissed=[];render();break;
}}

window.__ASVX={state:()=>({A:{...state.video.A},B:{...state.video.B},mix:state.videoMix,live:state.videoLive,xlink:state.clipXfader,
  pres:state.tracks.filter(t=>t.kind==='presentation').map(t=>({id:t.id,name:t.name,pages:t.pages.length})),cues:state.cuesheets.map(c=>({...c}))}),
  runCue:(id)=>{const c=state.cuesheets.find(c=>c.id===id);return c?vxRunCue(c,true):false},
  seekAudio:(d,t)=>{audioEls[d].currentTime=t},
  tracks:()=>state.tracks.map(t=>({id:t.id,name:t.name,kind:t.kind})),
  clipSync:(d)=>{const a=audioEls[d],el=VJ.el[d];return el?{audio:a.currentTime,video:el.currentTime,aPaused:a.paused,vPaused:el.paused,rate:el.playbackRate}:null}};

// ===== 07f · Forma de onda REAL en los decks de audio =====
// Antes, cada deck mostraba un dibujo decorativo fijo (wave(): barras con senos) que no cambiaba con la
// canción ni mostraba por dónde iba. Ahora es la forma de onda de la pista cargada: se decodifica una vez
// (Web Audio), se dibuja rellena y normalizada al pico, con lo ya reproducido atenuado, el cabezal dorado
// y los hot cues. Un clic sobre la onda mueve la reproducción a ese punto.
// Funciona igual con el reproductor del navegador y con el motor profesional (WASM): la posición sale de
// LIVE.pos / LIVE.dur o del <audio> del deck.
const WV={peaks:new Map(),busy:new Set(),err:new Map(),ctx:null,BINS:1200};
const WV_COLORS={A:['#6cfe65','#bbd45d'],B:['#4bd5f8','#7f88ff']};

function wvTrackId(side){return state.deck[side]&&state.deck[side].track||''}
function wvPos(side){if(LIVE.on)return {pos:LIVE.pos[side]||0,dur:LIVE.dur[side]||0};
  const el=audioEls[side];return {pos:el&&el.currentTime||0,dur:el&&isFinite(el.duration)?el.duration:0}}

async function wvBytes(id){
  const f=mediaFiles.get(id);if(f)return await f.arrayBuffer();
  const lib=LIBX();if(lib){try{const b=await lib.getBytes(id);if(b)return b.buffer?b.buffer.slice(b.byteOffset||0,(b.byteOffset||0)+b.byteLength):b}catch(e){}}
  const u=mediaUrls.get(id);if(u){const r=await fetch(u);if(r.ok)return await r.arrayBuffer()}
  return null}

// Mínimo y máximo de cada tramo (mono): WV.BINS valores por pista, se calcula una sola vez.
async function wvAnalyze(id){
  if(!id||WV.peaks.has(id)||WV.busy.has(id)||WV.err.has(id))return;
  const t=trackFor(id);if(!t||t.demo||t.kind!=='audio')return;
  WV.busy.add(id);
  try{
    const bytes=await wvBytes(id);if(!bytes)throw Error('sin audio');
    const AC=window.OfflineAudioContext||window.webkitOfflineAudioContext;
    WV.ctx=WV.ctx||new AC(1,1,44100);
    const buf=await WV.ctx.decodeAudioData(bytes.slice?bytes.slice(0):bytes);
    const chs=[];for(let c=0;c<buf.numberOfChannels;c++)chs.push(buf.getChannelData(c));
    const n=buf.length,bins=WV.BINS,min=new Float32Array(bins),max=new Float32Array(bins);
    const step=Math.max(1,Math.floor(n/bins/64));            // submuestreo: rápido aun con canciones largas
    for(let b=0;b<bins;b++){let lo=0,hi=0;const s0=Math.floor(b*n/bins),s1=Math.floor((b+1)*n/bins);
      for(let i=s0;i<s1;i+=step){let v=0;for(const ch of chs)v+=ch[i];v/=chs.length;if(v<lo)lo=v;if(v>hi)hi=v}
      min[b]=lo;max[b]=hi}
    let peak=1e-4;for(let b=0;b<bins;b++)peak=Math.max(peak,max[b],-min[b]);
    WV.peaks.set(id,{min,max,peak,dur:buf.duration});
  }catch(e){WV.err.set(id,String(e&&e.message||e))}
  finally{WV.busy.delete(id)}
}

function wvDraw(cv){
  const side=cv.dataset.waveDeck,id=wvTrackId(side),dpr=window.devicePixelRatio||1;
  const w=Math.max(1,Math.round(cv.clientWidth*dpr)),h=Math.max(1,Math.round(cv.clientHeight*dpr));
  if(cv.width!==w||cv.height!==h){cv.width=w;cv.height=h}
  const g=cv.getContext('2d');g.clearRect(0,0,w,h);
  const mid=h/2,[c1,c2]=WV_COLORS[side]||WV_COLORS.A;
  g.fillStyle='#93acb8';g.font=`${10*dpr}px system-ui,sans-serif`;g.textBaseline='middle';
  const t=id&&trackFor(id);
  if(!t){g.fillText('Sin pista cargada',8*dpr,mid);return}
  if(t.demo){g.fillText('Pista demo sin audio: no hay forma de onda',8*dpr,mid);return}
  const pk=WV.peaks.get(id);
  if(!pk){wvAnalyze(id);g.fillText(WV.err.has(id)?'No se pudo leer el audio de esta pista':'Analizando la forma de onda…',8*dpr,mid);return}
  const {pos,dur:d0}=wvPos(side),dur=d0||pk.dur,sc=(mid*0.92)/pk.peak,bins=pk.min.length;
  // Envolvente rellena (un punto por píxel) con degradado del color del deck.
  const grad=g.createLinearGradient(0,0,0,h);grad.addColorStop(0,c2);grad.addColorStop(0.5,c1);grad.addColorStop(1,c2);
  g.beginPath();
  for(let x=0;x<w;x++){const b=Math.min(bins-1,Math.floor(x/w*bins));g.lineTo(x,mid-pk.max[b]*sc)}
  for(let x=w-1;x>=0;x--){const b=Math.min(bins-1,Math.floor(x/w*bins));g.lineTo(x,mid-pk.min[b]*sc)}
  g.closePath();g.fillStyle=grad;g.globalAlpha=.85;g.fill();g.globalAlpha=1;
  g.strokeStyle='rgba(255,255,255,.10)';g.lineWidth=1;g.beginPath();g.moveTo(0,mid);g.lineTo(w,mid);g.stroke();
  if(dur>0){
    const px=Math.max(0,Math.min(w,pos/dur*w));
    g.fillStyle='rgba(4,10,16,.55)';g.fillRect(0,0,px,h);                         // lo ya reproducido
    const cues=state.deck[side].cues||{};g.fillStyle='#ff9f43';
    for(const k of Object.keys(cues)){const v=cues[k];if(typeof v==='number'&&v>=0){const cx=v/dur*w;g.fillRect(cx-dpr,0,2*dpr,h*.28)}}
    g.strokeStyle='#f8c45e';g.lineWidth=2*dpr;g.beginPath();g.moveTo(px,0);g.lineTo(px,h);g.stroke();
    cv.dataset.playhead=String(Math.round(px/dpr));
  }
}

// Contador «transcurrido / duración · BPM» del deck, al día en cada cuadro (antes solo cambiaba cuando la
// pantalla se redibujaba, así que mientras sonaba la canción se quedaba en 00:00).
function wvTime(el){const side=el.dataset.deckTime,{pos,dur}=wvPos(side),pk=WV.peaks.get(wvTrackId(side));
  const t=`${fmt(pos)} / ${fmt(dur||(pk&&pk.dur)||NaN)} · ${state.deck[side].bpm} BPM`;if(el.textContent!==t)el.textContent=t}
function wvFrame(){for(const cv of document.querySelectorAll('canvas[data-wave-deck]'))if(cv.isConnected&&cv.clientWidth)wvDraw(cv);
  for(const el of document.querySelectorAll('[data-deck-time]'))wvTime(el);requestAnimationFrame(wvFrame)}
requestAnimationFrame(wvFrame);

// Clic sobre la onda: lleva la reproducción a ese punto.
document.addEventListener('click',e=>{const cv=e.target.closest&&e.target.closest('canvas[data-wave-deck]');if(!cv)return;
  const side=cv.dataset.waveDeck,id=wvTrackId(side),pk=WV.peaks.get(id);if(!pk)return;
  const r=cv.getBoundingClientRect(),f=Math.max(0,Math.min(1,(e.clientX-r.left)/r.width));
  const {dur:d0}=wvPos(side),s=f*(d0||pk.dur);
  if(LIVE.on&&LIVE.bridge&&LIVE.bridge.seek)LIVE.bridge.seek(DECK_IDX[side],s);else if(audioEls[side])audioEls[side].currentTime=s;
  command('transport.seek',{deck:side,position:Math.round(s*10)/10},'LOCAL')});

// El deck dibuja un lienzo en lugar del dibujo decorativo.
const wvDeckCardBase=deckCard;
deckCard=function(side){const html=wvDeckCardBase(side),deco=wave(side==='B'?'b':'');
  return html.replace('<div class="right"><div class="micro">','<div class="right"><div class="micro" data-deck-name="'+side+'">')
    .replace(/(<div class="micro" data-deck-name="[AB]">[\s\S]*?<\/div>)<small>/,`$1<small data-deck-time="${side}">`)
    .replace(deco,`<canvas class="wave-real" data-wave-deck="${side}" title="Forma de onda: haz clic para ir a ese punto" aria-label="Forma de onda del deck ${side}"></canvas>`)};

window.__ASWAVE={live:()=>LIVE.on,peaks:(side)=>{const p=WV.peaks.get(wvTrackId(side));return p?p.min.length:0},
  busy:(side)=>WV.busy.has(wvTrackId(side)),playhead:(side)=>{const cv=document.querySelector(`canvas[data-wave-deck="${side}"]`);return cv?Number(cv.dataset.playhead||-1):-1},
  error:(side)=>WV.err.get(wvTrackId(side))||'',time:(side)=>{const el=document.querySelector(`[data-deck-time="${side}"]`);return el?el.textContent:''}};

// --- Sesión real del Command Center (AUDIT-IA) para la consola v0.6 ---
// Con AUDIT_SOUND_CC_API configurado (producción), la v0.6 NO ofrece la entrada de demostración:
// usa la sesión iniciada en ../login.html, la comprueba con GET /apps/auth/me y, si falta o caducó,
// vuelve a ../login.html explicando el motivo. Sin Command Center (desarrollo y pruebas) o con
// AUDIT_SOUND_ALLOW_DEMO habilitado a propósito, la consola sigue con su demostración de siempre.
const CC_CFG={api:String(window.AUDIT_SOUND_CC_API||'').replace(/\/+$/,''),me:window.AUDIT_SOUND_CC_ME_PATH||'/apps/auth/me',app:window.AUDIT_SOUND_CC_APP||'audit_sound'};
function ccEnabled(){const d=window.AUDIT_SOUND_ALLOW_DEMO;return !!CC_CFG.api&&!(d===true||d===1||d==='1'||d==='true')}
function ccClear(){try{for(const k of ['auditsound.cc.token','auditsound.cc.user','auditsound.cc.apps']){localStorage.removeItem(k);sessionStorage.removeItem(k)}}catch(e){}}
function ccToLogin(reason){ccClear();location.replace('../login.html'+(reason?'?motivo='+encodeURIComponent(reason):''))}
async function ccCheck(){const tok=agentCcToken();if(!tok)return {ok:false,reason:'sin_sesion'};
  let r;const ac=typeof AbortController!=='undefined'?new AbortController():null,tm=ac?setTimeout(()=>ac.abort(),6000):null;
  try{r=await fetch(CC_CFG.api+CC_CFG.me,{headers:{Authorization:'Bearer '+tok},cache:'no-store',signal:ac?ac.signal:undefined})}catch(e){return {ok:false,network:true}}finally{if(tm)clearTimeout(tm)}
  if(r.status===401||r.status===403)return {ok:false,reason:'caducada'};
  if(!r.ok)return {ok:false,network:true,status:r.status};
  let me={};try{me=await r.json()}catch(e){}
  if(Array.isArray(me.apps)&&!me.apps.includes(CC_CFG.app))return {ok:false,reason:'sin_acceso'};
  if(me.password_reset_required)return {ok:false,reason:'cambiar_clave'};
  return {ok:true,me}}
async function ccEnter(){const c=await ccCheck();
  if(!c.ok&&!c.network){ccToLogin(c.reason);return}
  state.logged=true;state.ccUser=(c.me&&(c.me.display_name||c.me.email))||'';state.page='inicio';
  render();hydrateLibrary();
  if(c.network)toast('No se pudo comprobar tu sesión con el Command Center (sin conexión). Se volverá a comprobar al conectar el agente.',true)}
// El agente rechazó la sesión: ¿caducó o falta configurar el agente?
async function ccAgentRejected(){if(!CC_CFG.api)return;const c=await ccCheck();
  if(!c.ok&&!c.network){toast('Tu sesión AUDIT-IA caducó. Vuelve a iniciar sesión.',true);setTimeout(()=>ccToLogin(c.reason),1800);return}
  if(c.ok)toast('Tu sesión AUDIT-IA es válida, pero el agente no la aceptó: revisa DJ_AGENT_CC_API en el servidor del agente.',true)}
function ccLogout(){for(const s of ['A','B']){try{audioEls[s].pause();if(LIVE.on&&LIVE.bridge)LIVE.bridge.play(DECK_IDX[s],false)}catch(e){}}ccToLogin('')}

// «Escuchar en vivo»: el reproductor vive FUERA de la página (render() reconstruye el HTML y antes
// destruía el <audio> que acababa de arrancar: nunca sonaba). Uno solo para toda la sesión.
let LIVE_AUDIO=null;
function liveAudio(){if(!LIVE_AUDIO){LIVE_AUDIO=new Audio();LIVE_AUDIO.preload='none';
  LIVE_AUDIO.addEventListener('error',()=>{if(!LIVE_AUDIO.getAttribute('src'))return;state.streamConnected=false;if(state.page==='en-vivo')render();toast('La transmisión no responde. Revisa la URL o inténtalo de nuevo.',true)})}
  return LIVE_AUDIO}
window.__ASLIVE={time:()=>LIVE_AUDIO?LIVE_AUDIO.currentTime:0,paused:()=>!LIVE_AUDIO||LIVE_AUDIO.paused,src:()=>LIVE_AUDIO?LIVE_AUDIO.src:''};
// «Escuchar en vivo»: sin URL guardada, se usa la del stream real del servidor (config.js).
if(!state.streamUrl&&typeof window.AUDIT_SOUND_STREAM==='string'&&safeUrl(window.AUDIT_SOUND_STREAM))state.streamUrl=window.AUDIT_SOUND_STREAM;
if(ccEnabled()){root.innerHTML='<main class="cc-gate" role="status">Comprobando tu sesión AUDIT-IA…</main>';ccEnter()}
else render();

// --- Biblioteca OneDrive en la consola (navegación del árbol real) ---
// Se activa cuando el servidor publica window.AUDIT_SOUND_ONEDRIVE=true (hay credenciales
// Graph). Muestra en la Biblioteca un navegador de carpetas: Bloque → género → pistas,
// con audio y video, y botones A/B/Cola. El archivo se reproduce por streaming desde el
// servidor (/api/onedrive/stream), que soporta Range (salto y videos grandes). Solo tras
// iniciar sesión, como el resto de la consola.
const OD_CFG = { enabled: window.AUDIT_SOUND_ONEDRIVE === true, root: String(window.AUDIT_SOUND_ONEDRIVE_ROOT || '') };
function odEnabled() { return OD_CFG.enabled && !!OD_CFG.root; }

// path: migas de pan [{id,name}] desde la raíz. items: {folders,files} de la carpeta actual.
const odState = { path: [], items: null, loading: false, error: '', loaded: false };
function odCurrent() { return odState.path.length ? odState.path[odState.path.length - 1] : { id: OD_CFG.root, name: 'AUDIT SOUND MUSICA' }; }

async function odLoadList() {
  if (!odEnabled()) return;
  odState.loading = true; odState.error = ''; render();
  try {
    const r = await fetch('/api/onedrive/list?id=' + encodeURIComponent(odCurrent().id), { credentials: 'omit' });
    const j = await r.json();
    if (!r.ok) throw new Error(j && j.error || ('HTTP ' + r.status));
    odState.items = j; odState.loaded = true;
  } catch (e) {
    odState.items = null; odState.error = (e && e.message) || String(e);
  } finally {
    odState.loading = false; render();
  }
}
async function odHome() { odState.path = []; await odLoadList(); }
async function odOpen(id, name) { odState.path.push({ id, name }); await odLoadList(); }
async function odCrumb(i) { odState.path = odState.path.slice(0, i); await odLoadList(); }

// Añade un archivo de OneDrive a la biblioteca (si no estaba) y, si se indica deck, lo carga.
// El id de pista lleva prefijo 'od:' para distinguirlo; mediaUrls apunta al stream del
// servidor, así loadToDeck/vjLoad lo reproducen igual que un archivo local.
async function odLoad(itemId, name, kind, deck) {
  if (!onedriveIdOk(itemId)) { toast('Archivo de OneDrive no válido.', true); return; }
  const trackId = 'od:' + itemId;
  if (!state.tracks.some((t) => t.id === trackId)) {
    const streamUrl = '/api/onedrive/stream?id=' + encodeURIComponent(itemId);
    const cleanName = String(name || 'OneDrive').replace(/\.[^.]+$/, '');
    state.tracks.push({ id: trackId, name: cleanName, artist: 'OneDrive · ' + odCurrent().name, kind, genre: odCurrent().name, bpm: 120, duration: 0, src: null, demo: false, od: true, odId: itemId });
    mediaUrls.set(trackId, streamUrl);
  }
  if (deck) { await loadToDeck(trackId, deck); }
  else { command('catalog.import', { id: trackId, name, type: kind, status: 'OneDrive' }, 'LIVE'); render(); toast('«' + name + '» añadido a la biblioteca.'); }
}
function onedriveIdOk(id) { return typeof id === 'string' && /^[A-Za-z0-9!._~-]{1,512}$/.test(id); }

// Panel que se inyecta en la página Biblioteca (ver 02-screens.js).
function onedrivePanel() {
  if (!odEnabled()) return '';
  if (!state.logged) return '<section class="panel"><h2>♫ Biblioteca OneDrive</h2><p class="muted">Inicia sesión para ver tu música y videos de OneDrive.</p></section>';
  if (!odState.loaded && !odState.loading && !odState.error) { setTimeout(odLoadList, 0); }
  const cur = odCurrent();
  const crumbs = [`${button('⌂ AUDIT SOUND MUSICA', 'od-home')}`]
    .concat(odState.path.map((p, i) => `<span class="od-sep">›</span>${button(esc(p.name), 'od-crumb', { i: i + 1 })}`)).join(' ');
  let bodyHtml;
  if (odState.loading) bodyHtml = '<div class="empty">Cargando de OneDrive…</div>';
  else if (odState.error) bodyHtml = `<div class="empty">No se pudo leer OneDrive: ${esc(odState.error)}</div>`;
  else if (odState.items) {
    const fol = odState.items.folders || [], fil = odState.items.files || [];
    const folHtml = fol.map((f) => `<button class="od-folder" type="button" data-action="od-open" data-id="${esc(f.id)}" data-name="${esc(f.name)}"><span class="od-ic">📁</span><span class="od-nm">${esc(f.name)}</span>${f.count ? `<span class="od-ct">${f.count}</span>` : ''}</button>`).join('');
    const filHtml = fil.map((t) => `<article class="asset"><div class="art">${t.kind === 'video' ? '▷' : t.kind === 'image' ? '▧' : '♫'}</div><h3>${esc(t.name)}</h3><small>${t.kind}${t.size ? ' · ' + odSize(t.size) : ''}</small><div class="pillbar spaced">${button('A', 'od-load', { id: t.id, name: t.name, kind: t.kind, deck: 'A' })}${button('B', 'od-load', { id: t.id, name: t.name, kind: t.kind, deck: 'B' })}${button('+ Biblioteca', 'od-load', { id: t.id, name: t.name, kind: t.kind })}</div></article>`).join('');
    bodyHtml = (folHtml ? `<div class="od-folders">${folHtml}</div>` : '') +
      (fil.length ? `<div class="cardlist">${filHtml}</div>` : (folHtml ? '' : '<div class="empty">Esta carpeta no tiene audio ni video.</div>'));
  } else bodyHtml = '<div class="empty">—</div>';
  return `<section class="panel"><div class="panel-head"><h2>♫ Biblioteca OneDrive</h2>${button('↻ Actualizar', 'od-refresh')}</div><div class="od-crumbs">${crumbs}</div><div class="small spaced">Carpeta: <b>${esc(cur.name)}</b>. Elige un video o pista y cárgalo al Deck A o B para mezclar.</div>${bodyHtml}</section>`;
}
function odSize(n) { if (n >= 1e9) return (n / 1e9).toFixed(1) + ' GB'; if (n >= 1e6) return Math.round(n / 1e6) + ' MB'; return Math.round(n / 1e3) + ' KB'; }

// Cierra la IIFE abierta en 01-core-console.js. El bloque OneDrive debe quedar DENTRO del
// mismo ámbito para ver state/button/esc/render/etc. (antes cerraba en 08 y OneDrive quedaba fuera).
})();
