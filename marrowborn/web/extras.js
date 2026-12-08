// Settings, tutorial hints, records, story interludes and save export/import.
// Talks to the game only through window.MB and the DOM. Every feature checks for the MB members it needs
// and stays off without them; nothing here may throw at load.
(function(){
'use strict';
var MB=window.MB,doc=document;
if(!MB||!doc.querySelector)return;
var $=function(id){return doc.getElementById(id)};
var root=doc.documentElement;
var isTouch=function(){try{return matchMedia('(pointer:coarse)').matches}catch(e){return false}};
var store={
  get:function(k,d){try{var v=JSON.parse(localStorage.getItem('marrowborn.'+k));return v==null?d:v}catch(e){return d}},
  set:function(k,v){try{localStorage.setItem('marrowborn.'+k,JSON.stringify(v))}catch(e){}}
};
var listen=function(name,fn){if(typeof MB.on!=='function')return false;try{MB.on(name,function(d){try{fn(d||{})}catch(e){console.warn('extras: '+name,e)}});return true}catch(e){return false}};
var api=function(){return MB.api||{}};
// multiplayer (MB.mp, game.js): records, the story and the pause hint are for the single-player run only
var inMp=function(){return !!(MB.mp&&(MB.mp.on||MB.mp.susp))};
var guard=function(label,fn){try{fn()}catch(e){try{console.warn('extras: '+label+' is off',e)}catch(_){}}};
var num=function(v,d){v=+v;return isFinite(v)?v:(d||0)};
var clamp=function(v,a,b){return Math.max(a,Math.min(b,v))};
function h(tag,attrs){
  var e=doc.createElement(tag),i,k;
  if(attrs)for(k in attrs){if(k==='text')e.textContent=attrs[k];else if(k==='class')e.className=attrs[k];else if(k.slice(0,2)==='on')e.addEventListener(k.slice(2),attrs[k]);else if(attrs[k]!==false&&attrs[k]!=null)e.setAttribute(k,attrs[k]===true?'':attrs[k])}
  for(i=2;i<arguments.length;i++){var c=arguments[i];if(c==null||c===false)continue;e.appendChild(typeof c==='string'?doc.createTextNode(c):c)}
  return e;
}
function clock(s){s=Math.max(0,Math.round(num(s)));var hh=Math.floor(s/3600),m=Math.floor(s%3600/60),ss=s%60;return hh?hh+'h '+(m<10?'0':'')+m+'m':m+':'+(ss<10?'0':'')+ss}
function blip(){try{if(api().haptic)api().haptic(10)}catch(e){}}
function className(id){var c=MB.CLASSES&&MB.CLASSES[id];return c&&c.name||id||''}
function bossName(level){try{var L=MB.levelDef(level);return L.name||L.spec.name}catch(e){return ''}}

/* ---------- the layer: one dialog over the arena, used by settings, records and story ---------- */
var layer=null,panel=null,view=null; // view: {esc:fn, enter:fn|null}
function ensureLayer(){
  if(layer)return true;
  var stage=doc.querySelector('.stage');if(!stage)return false;
  panel=h('div',{class:'mbx-panel',role:'dialog','aria-modal':'true',tabindex:'-1'});
  layer=h('div',{id:'mbx',hidden:true},panel);
  stage.appendChild(layer);
  // while the layer is open the game must not see keys: Enter would press the overlay underneath, Esc would unpause
  addEventListener('keydown',function(e){
    if(!layer||layer.hidden||!view)return;
    e.stopImmediatePropagation();
    var t=e.target,tag=t&&t.tagName;
    if(e.key==='Escape'){e.preventDefault();if(view.esc)view.esc();return}
    if(e.key==='Enter'){
      if(view.enter){e.preventDefault();view.enter();return}
      if(tag==='INPUT'&&(t.type==='checkbox'||t.type==='radio')){e.preventDefault();t.click()}
      return;
    }
    if(e.key==='Tab'){
      var f=[].filter.call(panel.querySelectorAll('button,input,textarea,[tabindex="0"]'),function(x){return !x.disabled&&x.offsetParent!==null&&!(x.type==='radio'&&!x.checked)});
      if(!f.length){e.preventDefault();return}
      var i=f.indexOf(doc.activeElement);
      if(e.shiftKey&&i<=0){e.preventDefault();f[f.length-1].focus()}
      else if(!e.shiftKey&&(i<0||i===f.length-1)){e.preventDefault();f[0].focus()}
    }
  },true);
  return true;
}
function openView(cls,label,build,v){
  if(!ensureLayer())return false;
  panel.textContent='';panel.className='mbx-panel'+(cls?' '+cls:'');panel.setAttribute('aria-label',label);panel.onclick=null;
  view=v||{};layer.className=cls==='mbx-story'?'mbx-veil':'';
  var focus=build(panel);
  layer.hidden=false;layer.scrollTop=0;
  var ov=$('ov');if(ov)try{ov.inert=true}catch(e){}
  try{(focus||panel).focus({preventScroll:true})}catch(e){}
  return true;
}
function closeLayer(){
  if(!layer)return;
  layer.hidden=true;view=null;panel.textContent='';
  var ov=$('ov');if(ov){try{ov.inert=false}catch(e){}
    if(!ov.hidden&&!isTouch()){var nb=$('ovBtns'),b=nb&&nb.dataset.nodef==='1'?null:ov.querySelector('#ovBtns button,#ovCards button');if(b)try{b.focus({preventScroll:true})}catch(e){}}} // (a screen with no default action, the versus waiting screen, gets no focused button: Enter must not choose there)
}
function heading(kick,title){return [kick?h('p',{class:'kick',text:kick}):null,title?h('h2',{text:title}):null]}
function button(label,fn,primary){return h('button',{type:'button',class:primary?'primary':'',text:label,onclick:function(e){e.stopPropagation();blip();fn()}})}

/* ---------- touch layout: button size and left-handed mirror (CSS lives in index.html) ---------- */
function applyLayout(){
  var s=MB.settings||{},k=clamp(num(s.btn,1)||1,.8,1.4),phoneLand=false;
  try{phoneLand=matchMedia('(orientation:landscape) and (pointer:coarse) and (max-height:600px)').matches}catch(e){}
  // upright, the stick and the buttons share one row: do not let a large size push them off a narrow screen
  // (the button grid is 216 px wide at size 1, 192 px on screens up to 420 px wide: see .touch .acts in index.html)
  // (round 17) the ring of the stick follows the size setting first (--mb-pad): above 100% it takes its size and the buttons take what the row has left, never under nine tenths of their plain size;
  // only when even that does not fit does the ring give way. (Before, both were held to one factor, and on a 360 px screen a larger setting changed nothing at all.)
  // (round 19) where a ring above 100% would leave the buttons under their plain size (a 360 px phone at 140%: the ring stopped at 143 px), the six skills, Dash and Strike stand in two columns of four
  // instead of three of three (html.mb-tall; 132 px wide at size 1 instead of 192): the ring gets what was asked, and the buttons stay at their plain size or above it.
  var kr=Math.max(1,k),tall=false;
  if(!phoneLand){var vw=root.clientWidth||innerWidth||1000,room=vw-32,narrow=vw<=420,base=narrow?192:216,gap=narrow?12:16,k0=k;
    if(base*k+120*kr+gap>room){
      if(k>1)k=Math.floor(clamp((room-gap-120*kr)/base,.9,k)*100)/100;
      if(narrow&&kr>1&&(k<1||base*k+120*kr+gap>room)){var kt=Math.floor(clamp((room-gap-120*kr)/132,.9,k0)*100)/100;if(kt>k||132*kt+120*kr+gap<=room){tall=true;base=132;k=kt}}
      if(k0>1&&base*k+120*kr+gap>room)kr=Math.floor(Math.max(1,(room-gap-base*k)/120)*100)/100;
      while(k>.8&&base*k+120*kr+gap>room)k-=.05}}
  root.classList.toggle('mb-tall',tall);
  root.style.setProperty('--mb-pad',(Math.round(kr*100)/100).toFixed(2));
  root.style.setProperty('--mb-btn',(Math.round(Math.max(.8,k)*100)/100).toFixed(2));
  root.classList.toggle('mb-left',!!s.left);
  // the interface scale (0.8 to 1.5): the page reads --mb-ui
  root.style.setProperty('--mb-ui',(Math.round(clamp(num(s.ui,1)||1,.8,1.5)*100)/100).toFixed(2));
}
guard('layout',function(){
  applyLayout();
  listen('settings',applyLayout);
  addEventListener('resize',applyLayout);
});

/* ---------- save codes ---------- */
// "MB1." + base64url(JSON) + "." + 8 hex digits of an FNV-1a hash of the JSON
function fnv(str){var x=0x811c9dc5,i;for(i=0;i<str.length;i++){x^=str.charCodeAt(i);x=Math.imul(x,0x01000193)}return ('0000000'+(x>>>0).toString(16)).slice(-8)}
function encodeSave(obj){
  var json=JSON.stringify(obj),b=btoa(unescape(encodeURIComponent(json))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
  return 'MB1.'+b+'.'+fnv(json);
}
// returns {ok:true,data} or {ok:false,why}
function decodeSave(code){
  code=String(code||'').replace(/\s+/g,'');
  if(!code)return{ok:false,why:'Paste a save code first.'};
  var m=/^MB(\d+)\.([A-Za-z0-9_-]+)\.([0-9a-f]{8})$/.exec(code);
  if(!m)return{ok:false,why:/^MB\d+\./.test(code)?'This code is incomplete. Copy all of it, from MB1 to the last character.':'That is not an Ashes to Apex save code. A code starts with MB1.'};
  if(m[1]!=='1')return{ok:false,why:'This code comes from a newer version of the game.'};
  var json;
  try{var b=m[2].replace(/-/g,'+').replace(/_/g,'/');while(b.length%4)b+='=';json=decodeURIComponent(escape(atob(b)))}catch(e){return{ok:false,why:'This code is damaged. Part of it is missing or was changed.'}}
  if(fnv(json)!==m[3])return{ok:false,why:'This code is damaged. Part of it is missing or was changed.'};
  var data;try{data=JSON.parse(json)}catch(e){data=null}
  if(!data||typeof data!=='object'||!data.s||typeof data.s!=='object')return{ok:false,why:'This code does not hold a save.'};
  return{ok:true,data:data};
}
function saveLine(s){
  if(!s||typeof s!=='object')return '';
  var lv=Math.floor(num(s.level))+1,c=className(s.cls);
  return 'floor '+lv+(c?', '+c:', still in the root');
}

/* ---------- records ---------- */
var REC_FIELDS=['best','runs','deaths','time','kills','bosses'],MARKS='SABCD';
function blankRec(){return{best:0,runs:0,deaths:0,time:0,kills:0,bosses:0}}
function cleanRec(r){
  var o=blankRec(),k,i;o.v=2;o.cls={};o.fast={};o.marks={S:0,A:0,B:0,C:0,D:0};o.chain=0;o.gr={};
  if(!r||typeof r!=='object')return o;
  // round 12: how often each mark was earned, the best chain, the best mark per floor
  if(r.marks&&typeof r.marks==='object')for(k in o.marks)o.marks[k]=clamp(Math.floor(num(r.marks[k])),0,1e9);
  o.chain=clamp(Math.floor(num(r.chain)),0,1e9);
  if(r.gr&&typeof r.gr==='object')for(k in r.gr){var gl=Math.floor(+k);if(gl>=0&&gl<10000&&typeof r.gr[k]==='string'&&MARKS.indexOf(r.gr[k])>=0)o.gr[gl]=r.gr[k]}
  for(i=0;i<REC_FIELDS.length;i++){k=REC_FIELDS[i];o[k]=clamp(Math.floor(num(r[k])),0,1e9)}
  if(r.cls&&typeof r.cls==='object')for(k in r.cls)if(MB.CLASSES&&Object.prototype.hasOwnProperty.call(MB.CLASSES,k)&&r.cls[k]&&typeof r.cls[k]==='object'){
    o.cls[k]=blankRec();for(i=0;i<REC_FIELDS.length;i++)o.cls[k][REC_FIELDS[i]]=clamp(Math.floor(num(r.cls[k][REC_FIELDS[i]])),0,1e9)}
  if(r.fast&&typeof r.fast==='object')for(k in r.fast){var f=r.fast[k],lv=Math.floor(+k);
    if(f&&typeof f==='object'&&lv>=0&&lv<10000&&num(f.t)>0)o.fast[lv]={t:Math.round(num(f.t)*10)/10,cls:typeof f.cls==='string'&&MB.CLASSES&&Object.prototype.hasOwnProperty.call(MB.CLASSES,f.cls)?f.cls:null}}
  // records from before level 10 became the Flayed King's: the time kept for that level was set against a lesser monster, and could never be beaten now
  if(num(r.v)<2)delete o.fast[9];
  return o;
}
var rec=cleanRec(store.get('records',null));
function saveRec(){
  // keep the list of fastest kills bounded: drop the slowest ordinary levels first
  var keys=Object.keys(rec.fast);
  if(keys.length>80){keys.sort(function(a,b){return rec.fast[b].t-rec.fast[a].t});for(var i=0;i<keys.length&&Object.keys(rec.fast).length>80;i++)if((+keys[i]+1)%10&&+keys[i]!==7)delete rec.fast[keys[i]]}
  var gk=Object.keys(rec.gr);if(gk.length>400){gk.sort(function(a,b){return a-b});for(var j=0;j<gk.length-400;j++)delete rec.gr[gk[j]]} // the lowest floors go first
  store.set('records',rec);
}
function mergeRec(other){
  var o=cleanRec(other),k,i,f;
  for(i=0;i<REC_FIELDS.length;i++){f=REC_FIELDS[i];rec[f]=Math.max(rec[f],o[f])}
  for(k in o.cls){if(!rec.cls[k])rec.cls[k]=blankRec();for(i=0;i<REC_FIELDS.length;i++){f=REC_FIELDS[i];rec.cls[k][f]=Math.max(rec.cls[k][f],o.cls[k][f])}}
  for(k in o.fast)if(!rec.fast[k]||o.fast[k].t<rec.fast[k].t)rec.fast[k]=o.fast[k];
  for(k in o.marks)rec.marks[k]=Math.max(rec.marks[k],o.marks[k]);rec.chain=Math.max(rec.chain,o.chain);
  for(k in o.gr)if(!rec.gr[k]||MARKS.indexOf(o.gr[k])<MARKS.indexOf(rec.gr[k]))rec.gr[k]=o.gr[k];
  saveRec();
}
function classRec(id){if(!id||!MB.CLASSES||!MB.CLASSES[id])return null;return rec.cls[id]||(rec.cls[id]=blankRec())}
var run={kills0:0,t0:0,crypt:false,died:-1,newBest:false,newFast:false};
function stat(k){return MB.stats?num(MB.stats[k]):0}
function bankLevel(seconds){
  // time and kills since the level began go into the totals
  var c=classRec(MB.S&&MB.S.cls),dk=Math.max(0,Math.floor(stat('kills')-run.kills0)),dt=Math.max(0,Math.round(seconds));
  run.kills0=stat('kills');
  if(dt>36000)dt=0;
  rec.time+=dt;rec.kills+=dk;if(c){c.time+=dt;c.kills+=dk}
}
function levelSeconds(given){
  if(num(given)>0)return num(given);
  if(MB.stats&&num(MB.stats.levelTime)>0)return num(MB.stats.levelTime);
  return run.t0?(Date.now()-run.t0)/1000:0;
}
guard('records',function(){
  if(typeof MB.on!=='function')return;
  listen('levelstart',function(d){
    if(inMp()||d.aside)return;
    var lv=Math.floor(num(d.level,MB.S?MB.S.level:0)),retry=run.died===lv,c=classRec(MB.S&&MB.S.cls);
    run.died=-1;run.t0=Date.now();run.kills0=stat('kills');run.newBest=false;
    if(lv===0&&!retry){rec.runs++;run.crypt=true} // a new skeleton
    if(lv+1>rec.best){rec.best=lv+1;run.newBest=rec.best>1}
    if(c&&lv+1>c.best)c.best=lv+1;
    saveRec();
  });
  // (round 17) an aside (a proof, a fissure, a bell) is no floor of the climb, but the time spent and the kills made in it are the player's: they go into the totals when its room is emptied or it is lost
  var asd={on:false,k0:0,t0:0};
  listen('aside',function(d){
    if(inMp()||!d)return;
    if(d.state==='start'){asd.on=true;asd.k0=stat('kills');asd.t0=Date.now();return}
    if((d.state==='clear'||d.state==='fail')&&asd.on){asd.on=false;
      var c=d.kind==='bell'?null:classRec(MB.S&&MB.S.cls) /* a bell is rung with a borrowed hero: it counts toward the totals, not toward a class */,k=stat('kills'),dk=Math.max(0,Math.floor(k>=asd.k0?k-asd.k0:k)),dt=Math.max(0,Math.round(d.state==='clear'&&num(d.time)>0?num(d.time):MB.stats&&num(MB.stats.levelTime)>0?num(MB.stats.levelTime):(Date.now()-asd.t0)/1000));
      if(dt>36000)dt=0;rec.time+=dt;rec.kills+=dk;if(c){c.time+=dt;c.kills+=dk}saveRec()}
  });
  listen('classpicked',function(d){
    if(inMp())return;
    var c=classRec(d.cls||(MB.S&&MB.S.cls));
    if(!run.crypt)rec.runs++; // straight to the class choice: that is a run too
    run.crypt=false;
    if(c)c.runs++;
    saveRec();
  });
  listen('bossdead',function(d){
    if(inMp())return;
    var lv=Math.floor(num(d.level,MB.S?MB.S.level:0)),t=levelSeconds(d.time),cid=d.cls||(MB.S&&MB.S.cls)||null,c=classRec(cid),old=rec.fast[lv];
    bankLevel(t);rec.bosses++;if(c)c.bosses++;
    if(lv===7)run.crypt=true; // the class choice that follows belongs to this run
    run.newFast=false;
    if(t>0&&(!old||t<old.t)){rec.fast[lv]={t:Math.round(t*10)/10,cls:cid&&MB.CLASSES&&MB.CLASSES[cid]?cid:null};run.newFast=!!old}
    saveRec();
  });
  listen('death',function(d){
    if(inMp())return;
    var lv=Math.floor(num(d.level,MB.S?MB.S.level:0)),t=levelSeconds(0),c=classRec(MB.S&&MB.S.cls);
    bankLevel(t);rec.deaths++;if(c)c.deaths++;run.died=lv;
    saveRec();
    var parts=['Floor '+(lv+1)+', '+clock(t)+' into the fight.'];
    if(MB.stats){var k=Math.floor(stat('kills')),rt=stat('time');parts.push('This run: '+k+(k===1?' kill':' kills')+(rt>0?', '+clock(rt)+' played':'')+'.')}
    var best=h('b',{text:run.newBest&&rec.best===lv+1?'A new best: floor '+rec.best+'.':'Best: floor '+rec.best+'.'});
    panelNote(function(){return MB.S&&MB.S.mode==='dead'},h('p',{class:'keys mbx-note'},parts.join(' ')+' ',best));
  });
  listen('grade',function(d){
    if(inMp()||MARKS.indexOf(d.mark)<0)return;
    var lv=Math.floor(num(d.level,-1)),old=rec.gr[lv];
    rec.marks[d.mark]++;rec.chain=Math.max(rec.chain,Math.floor(num(d.combo)));
    if(lv>=0&&(!old||MARKS.indexOf(d.mark)<MARKS.indexOf(old)))rec.gr[lv]=d.mark;
    saveRec();
  });
  MB.records=function(){return JSON.parse(JSON.stringify(rec))};
  MB.openRecords=openRecords;
});

// a line added to the game's own overlay panel (run summary, equipment hint); it goes away when the overlay changes
var noteEl=null,noteObs=null;
function dropNote(){if(noteObs){noteObs.disconnect();noteObs=null}if(noteEl&&noteEl.parentNode)noteEl.parentNode.removeChild(noteEl);noteEl=null}
function panelNote(still,el){
  setTimeout(function(){
    try{
      var ov=$('ov'),btns=$('ovBtns'),ttl=$('ovTitle'),p=$('ovPanel');
      if(!ov||ov.hidden||!btns||!ttl||!p||!still())return;
      dropNote();noteEl=el;p.insertBefore(el,$('ovCards')||btns);
      if(window.MutationObserver){noteObs=new MutationObserver(dropNote);noteObs.observe(ttl,{childList:true,characterData:true,subtree:true});noteObs.observe(ov,{attributes:true,attributeFilter:['hidden']})}
    }catch(e){}
  },0);
}

function openRecords(){
  var close=function(){closeLayer()};
  return openView('mbx-wide','Records',function(p){
    var hd=heading('Records',rec.best?'What the dark remembers':'Nothing to remember yet'),i;
    for(i=0;i<hd.length;i++)if(hd[i])p.appendChild(hd[i]);
    if(!rec.best&&!rec.runs){p.appendChild(h('p',{class:'dim mbx-center',text:'Start a climb. Your best floor, your fastest kills and your deaths are kept here.'}))}
    else{
      var tile=function(v,l){return h('div',null,h('b',{text:String(v)}),h('small',{text:l}))};
      p.appendChild(h('div',{class:'mbx-tiles'},tile(rec.best||'—','Best floor'),tile(rec.runs,'Climbs'),tile(rec.bosses,'Bosses killed'),tile(rec.deaths,'Deaths'),tile(clock(rec.time),'Time played')));
      var mk=rec.marks,mn=mk.S+mk.A+mk.B+mk.C+mk.D;
      if(mn||rec.chain)p.appendChild(h('div',{class:'mbx-tiles'},tile(mk.S,'S marks'),tile(mk.A,'A marks'),tile(mk.B,'B marks'),tile(mk.C+mk.D,'C and D'),tile(rec.chain||'—','Best chain')));
      var cols=h('div',{class:'mbx-rec'});
      // fastest kills: once a class is chosen only those fights count, the crypt ones are too short to compare
      var ks=Object.keys(rec.fast).map(Number),late=ks.filter(function(k){return k>=8}),pick=(late.length?late:ks).sort(function(a,b){return rec.fast[a].t-rec.fast[b].t}).slice(0,6);
      if(pick.length){
        var ol=h('ol');
        pick.forEach(function(k){var f=rec.fast[k],nm=bossName(k);ol.appendChild(h('li',null,h('span',{text:'Floor '+(k+1)+(nm?' · '+nm:'')+(f.cls?' · '+className(f.cls):'')}),h('span',{text:clock(f.t)})))});
        cols.appendChild(h('section',null,h('h3',{text:'Fastest kills'}),ol));
      }
      var ids=Object.keys(MB.CLASSES||{}).filter(function(id){return rec.cls[id]});
      if(ids.length){
        var tb=h('tbody');
        ids.sort(function(a,b){return rec.cls[b].best-rec.cls[a].best}).forEach(function(id){var c=rec.cls[id];
          tb.appendChild(h('tr',null,h('td',{text:className(id)}),h('td',{text:String(c.best||'—')}),h('td',{text:String(c.runs)}),h('td',{text:String(c.deaths)}),h('td',{text:clock(c.time)})))});
        cols.appendChild(h('section',null,h('h3',{text:'By class'}),h('table',null,h('thead',null,h('tr',null,h('th',{scope:'col',text:'Class'}),h('th',{scope:'col',text:'Best'}),h('th',{scope:'col',text:'Climbs'}),h('th',{scope:'col',text:'Deaths'}),h('th',{scope:'col',text:'Time'}))),tb)));
      }
      if(cols.firstChild)p.appendChild(cols);
    }
    // (round 16) the bells, and what else is kept beside the climb
    var bl=null,ad=null;try{bl=MB.bells;ad=MB.asides}catch(e){}
    if(bl&&bl.day){
      var bs=h('section',{class:'mbx-bells'},h('h3',{text:'The bells'}));
      [bl.day,bl.week].forEach(function(b){bs.appendChild(h('p',{class:'mbx-bell'+(b.best?' rung':''),'data-bell':b.kind},h('b',{text:b.name+' · '+b.key}),h('span',{text:b.best?b.line+(b.best.n>1?' · rung '+b.best.n+' times':''):'Not rung yet. '+b.floors.map(function(f){return f.name}).join(', then ')+'. '+b.twist.name+'.'})))});
      bs.appendChild(h('div',{class:'mbx-tiles'},tile(bl.days,'Days rung'),tile(bl.streak||'—','Days in a row'),tile(bl.weeks,'Weeks rung'),tile(bl.top?bl.top.mark+' '+bl.top.score:'—','Best day'),tile(ad?ad.fissures:0,'Fissures closed')));
      p.appendChild(bs);
    }
    var heard=[];try{heard=MB.thread?MB.thread.heard():[]}catch(e){}
    if(heard.length){
      var ts=h('section',{class:'mbx-thread'},h('h3',{text:'The thread so far'}));
      heard.forEach(function(t){ts.appendChild(h('p',null,h('b',{text:'Floor '+t.floor+' · '+t.title+'. '}),t.lines.join(' ')))});
      p.appendChild(ts);
    }
    var done=button('Back',close,true);
    p.appendChild(h('div',{class:'btns'},done));
    return done;
  },{esc:close});
}

/* ---------- settings ---------- */
function openSettings(){
  var S=MB.settings,close=function(){closeLayer()},syncers=[];
  var set=function(k,v){try{MB.setSetting(k,v)}catch(e){}sync()};
  var sync=function(){for(var i=0;i<syncers.length;i++)try{syncers[i]()}catch(e){}};
  var uid=0,id=function(){return 'mbx'+(++uid)};
  function slider(label,key,lo,hi,step,fmt,after){
    var i=id(),val=h('span',{class:'val','aria-hidden':'true'}),
      inp=h('input',{type:'range',id:i,min:lo,max:hi,step:step,oninput:function(){set(key,+inp.value/100)},onchange:function(){if(after)after()}});
    syncers.push(function(){var v=Math.round(clamp(num(S[key]),lo/100,hi/100)*100);if(+inp.value!==v)inp.value=v;inp.style.setProperty('--fill',(v-lo)/(hi-lo)*100+'%');val.textContent=fmt(v);inp.setAttribute('aria-valuetext',fmt(v))});
    return h('div',{class:'mbx-row'},h('label',{class:'lab',for:i,text:label}),h('div',{class:'mbx-ctl'},inp,val));
  }
  function choice(label,key,opts,after){
    var name=id(),seg=h('div',{class:'mbx-seg'}),inputs=[];
    opts.forEach(function(o){var inp=h('input',{type:'radio',name:name,onchange:function(){if(inp.checked){set(key,o[0]);if(after)after()}}});inputs.push(inp);seg.appendChild(h('label',null,inp,h('span',{text:o[1]})))});
    syncers.push(function(){var cur=S[key],best=0,i;
      if(typeof cur==='number'){for(i=1;i<opts.length;i++)if(Math.abs(opts[i][0]-cur)<Math.abs(opts[best][0]-cur))best=i}
      else for(i=0;i<opts.length;i++)if(opts[i][0]===cur)best=i;
      inputs[best].checked=true});
    return h('fieldset',{class:'mbx-row'},h('legend',{class:'lab',text:label}),h('div',{class:'mbx-ctl'},seg));
  }
  function toggle(label,key,onText,offText){
    var i=id(),note=h('em'),inp=h('input',{type:'checkbox',role:'switch',id:i,onchange:function(){set(key,inp.checked)}});
    syncers.push(function(){inp.checked=!!S[key];note.textContent=S[key]?onText:offText});
    return h('div',{class:'mbx-row'},h('label',{class:'lab',for:i,text:label}),h('div',{class:'mbx-ctl'},h('label',{class:'mbx-sw'},inp,h('span'),note)));
  }
  // not a stored setting: the page itself goes full screen (desktop browsers; the Android app is full screen already)
  var fsEl=function(){return doc.fullscreenElement||doc.webkitFullscreenElement||null};
  var fsCan=function(){var e=root;return !window.Android&&!!(e.requestFullscreen||e.webkitRequestFullscreen)&&(doc.fullscreenEnabled!==false)&&(doc.fullscreenEnabled||doc.webkitFullscreenEnabled||false)};
  function fullscreenRow(){
    var i=id(),note=h('em'),inp=h('input',{type:'checkbox',role:'switch',id:i,onchange:function(){
      try{if(inp.checked){var e=root,pr=(e.requestFullscreen||e.webkitRequestFullscreen).call(e);if(pr&&pr.catch)pr.catch(function(){sync()})}
        else{var x=doc.exitFullscreen||doc.webkitExitFullscreen;if(x&&fsEl())x.call(doc)}}catch(err){}
      setTimeout(sync,150)}});
    syncers.push(function(){inp.checked=!!fsEl();note.textContent=fsEl()?'On':'Off'});
    return h('div',{class:'mbx-row mbx-fs'},h('label',{class:'lab',for:i,text:'Fullscreen'}),h('div',{class:'mbx-ctl'},h('label',{class:'mbx-sw'},inp,h('span'),note)));
  }
  var wide=function(row){row.className+=' mbx-row-wide';row.style.gridColumn='1 / -1';return row};
  var restart=h('p',{class:'mbx-msg mbx-restart',role:'status'});
  syncers.push(function(){var R=MB.renderer;restart.textContent=R&&R.needsRestart?'Applies the next time you start the game.':''});
  var has=function(k){return Object.prototype.hasOwnProperty.call(S,k)};
  var pct=function(v){return v+'%'},ping=function(){try{if(api().sfx)api().sfx('pickup')}catch(e){}},buzz=function(){try{if(api().haptic)api().haptic(40)}catch(e){}};
  var canSave=typeof api().getSave==='function',canLoad=typeof api().loadSave==='function';
  return openView('','Settings',function(p){
    var hd=heading('',  'Settings');p.appendChild(hd[1]);
    var camRows=[]; // (round 19) the two rows that belong to the camera from behind: shown only while it is chosen
    var rows=h('div',{class:'mbx-rows'},
      slider('Music','music',0,100,5,function(v){return v?v+'%':'Off'}),
      slider('Effects','sfx',0,100,5,function(v){return v?v+'%':'Off'},ping),
      choice('Haptics','haptic',[[0,'Off'],[.5,'Low'],[1,'Full']],buzz),
      choice('Graphics','gfx',[['low','Low'],['high','High'],['ultra','Ultra']]),
      has('res')?slider('Resolution','res',50,100,5,pct):null,
      has('ui')?slider('Interface','ui',80,150,5,pct):null,
      has('cam')&&MB.renderer&&MB.renderer.ok?choice('Camera','cam',[['above','Above'],['behind','Behind']]):null,
      has('camDist')?choice('Camera distance','camDist',[['near','Near'],['standard','Standard'],['far','Far']]):null,
      has('camTurn')&&has('cam')&&MB.renderer&&MB.renderer.ok?(camRows[0]=choice('Turn speed','camTurn',[['slow','Slow'],['standard','Standard'],['fast','Fast']])):null,
      has('camInvert')&&has('cam')&&MB.renderer&&MB.renderer.ok?(camRows[1]=choice('Invert','camInvert',[['none','Nothing'],['x','Left and right'],['y','Forward and back'],['both','Both']])):null,
      has('shake')?toggle('Screen shake','shake','On','Off'):null,
      has('lock')?toggle('Target lock','lock','Blows keep to one target','Always the nearest'):null,
      slider('Button size','btn',80,140,5,pct),
      toggle('Left-handed','left','Stick on the right','Stick on the left'),
      toggle('Hints','hints','Shown once each','Off'),
      fsCan()?fullscreenRow():null,
      has('testUnlock')?wide(toggle('Checkpoints','testUnlock','Testing: all unlocked, up to floor 201','Unlock all checkpoints (testing): off')):null);
    p.appendChild(rows);p.appendChild(restart);
    if(has('cam')&&MB.renderer&&MB.renderer.ok){var camNote=h('p',{class:'mbx-msg',role:'status'});p.appendChild(camNote);syncers.push(function(){camNote.textContent=S.cam==='behind'?'Camera behind: the view follows your hero, and the stick moves by it. Versus is always fought from above.':'';for(var i=0;i<camRows.length;i++)if(camRows[i])camRows[i].hidden=S.cam!=='behind'})} // (round 18)
    var done=button('Done',close,true),btns=h('div',{class:'btns'},done);
    if(canSave)btns.appendChild(button('Export save',function(){exportView(openSettings)}));
    if(canLoad)btns.appendChild(button('Import save',function(){importView(openSettings)}));
    if(hintsApi)btns.appendChild(button('Replay hints',function(){hintsApi.reset();var b=btns.lastChild;b.textContent='Hints reset';b.disabled=true}));
    p.appendChild(btns);
    sync();
    settingsSync=sync;
    return done;
  },{esc:close});
}
var settingsSync=null,hintsApi=null;
guard('settings',function(){
  if(!MB.settings||typeof MB.settings!=='object'||typeof MB.setSetting!=='function')return;
  MB.openSettings=openSettings;
  listen('settings',function(){if(layer&&!layer.hidden&&settingsSync)try{settingsSync()}catch(e){}});
  doc.addEventListener('fullscreenchange',function(){if(layer&&!layer.hidden&&settingsSync)try{settingsSync()}catch(e){}});
});

function exportView(back){
  var goBack=function(){back()};
  openView('','Export save',function(p){
    var save=null,code='';
    try{save=api().getSave();if(save&&typeof save==='object')code=encodeSave({s:save,r:rec})}catch(e){code=''}
    var hd=heading('Save code','Export save');p.appendChild(hd[0]);p.appendChild(hd[1]);
    var msg=h('p',{class:'mbx-msg',role:'status'});
    if(!code){
      p.appendChild(h('p',{class:'dim mbx-center',text:'There is no run to export yet.'}));
      var b0=button('Back',goBack,true);p.appendChild(h('div',{class:'btns'},b0));return b0;
    }
    p.appendChild(h('p',{class:'dim mbx-center',text:'This code holds your run ('+saveLine(save)+') and your records. Keep it somewhere safe, or paste it into Import save on another device.'}));
    var ta=h('textarea',{readonly:true,rows:'4',spellcheck:'false','aria-label':'Save code',onclick:function(){ta.select()}});ta.value=code;
    p.appendChild(ta);p.appendChild(msg);
    var selectAll=function(){try{ta.focus();ta.select();ta.setSelectionRange(0,code.length)}catch(e){}};
    var fallback=function(){
      var ok=false;selectAll();try{ok=doc.execCommand('copy')}catch(e){ok=false}
      msg.className='mbx-msg good';msg.textContent=ok?'Copied.':'The code is selected. Copy it with a long press, or Ctrl+C.';
    };
    var copy=button('Copy',function(){
      var c=navigator.clipboard;
      if(c&&c.writeText){var pr;try{pr=c.writeText(code)}catch(e){pr=null}
        if(pr&&pr.then){pr.then(function(){msg.className='mbx-msg good';msg.textContent='Copied.'},fallback);return}}
      fallback();
    },true);
    p.appendChild(h('div',{class:'btns'},copy,button('Back',goBack)));
    return copy;
  },{esc:goBack});
}
function importView(back){
  var goBack=function(){back()};
  openView('','Import save',function(p){
    var hd=heading('Save code','Import save');p.appendChild(hd[0]);p.appendChild(hd[1]);
    var info=h('p',{class:'dim mbx-center',text:'Paste a code made with Export save. It replaces the run on this device.'});
    var ta=h('textarea',{rows:'4',spellcheck:'false',autocomplete:'off',autocapitalize:'off','aria-label':'Save code',placeholder:'MB1.…'});
    var msg=h('p',{class:'mbx-msg',role:'alert'}),pending=null;
    var bad=function(t){msg.className='mbx-msg bad';msg.textContent=t};
    var go=button('Import',function(){
      if(pending){
        var ok=false;try{ok=api().loadSave(pending.s)===true}catch(e){ok=false}
        if(!ok){pending=null;go.textContent='Import';ta.readOnly=false;bad('The game could not read this save. It may come from a different version.');return}
        if(pending.r)try{mergeRec(pending.r)}catch(e){}
        closeLayer();
        try{if(MB.S&&MB.S.mode==='title'&&api().refreshTitle)api().refreshTitle()}catch(e){}
        return;
      }
      var r=decodeSave(ta.value);
      if(!r.ok){bad(r.why);try{ta.focus()}catch(e){}return}
      pending=r.data;ta.readOnly=true;go.textContent='Replace my run';
      msg.className='mbx-msg good';msg.textContent='Code is good: '+saveLine(pending.s)+'. Your current run will be replaced.';
    },true);
    ta.addEventListener('input',function(){if(msg.textContent){msg.className='mbx-msg';msg.textContent=''}});
    p.appendChild(info);p.appendChild(ta);p.appendChild(msg);
    p.appendChild(h('div',{class:'btns'},go,button('Back',goBack)));
    return ta;
  },{esc:goBack});
}

/* ---------- story interludes ---------- */
// keyed by 0-based level; shown just before that level starts
var SPIRE=(MB.tower&&MB.tower.name)||'The Marrowspire';
var TALES={
  0:['The root of '+SPIRE,'You were burned and buried without a name at the foot of a tower that should not stand, and the dark kept the rest: heart, skin, eyes, tongue. The things that crawl in its root are wearing what was yours. Get up. Ash and bone can still hold a blade.'],
  8:['Out of the root','The crypt door stands open behind you and nothing follows you through it. You have a heartbeat again, and a face you do not recognise. Above you the Spire goes up out of sight, floor on floor, and something holds every one of them. A body has to eat, so you take up a trade, and the only work in this tower is clearing it.'],
  12:[null,'The King is dead on his floor, and the stair he kept is yours to climb. The Spire swallows whole countries as it grows, and keeps them. The first is a road through land that burned a long time ago and never quite went out. Some floors will ask more of you than a kill. The Spire calls those trials, and it pays for them.'],
  20:[null,'The road ends where the water begins, twenty floors up. The fen swallowed a town once, and then the Spire swallowed the fen. Its roofs still show at low water, and the bell rings when something large moves underneath. Watch where you put your feet.'],
  30:[null,'Above the fen the floors rise into ribs. These peaks are a carcass, something vast that lay down before there was a tower to hold it. What nests in it has never had a reason to be afraid.'],
  40:[null,'Past the peaks stands a court with no kingdom left to rule. Its nobles keep their seats, their banners and their grudges. They have heard you climbing. That is new: until now, nothing above had looked down.'],
  50:[null,'Above the court there are no countries left, only the dark the Spire grew out of, fifty floors of it. Far below, people set candles in their windows and say your name over them. No one has seen a last floor. There is only how high you go.'],
  100:[null,'A hundred floors. From here the root is a rumour, and so is the pile of ash that got up out of it. The dark thins into a sound: floor on floor of throats that never stop, singing the names of everyone who climbed this far. Yours is already in it.']
};
// one for each band past the hundredth floor, told when its first floor is reached
var BANDTALES={
  'The Endless Dark':'The dark again, and more of it. The Spire is not repeating itself. It is showing you how much there is.',
  'The Hollow Choir':'The singing has not stopped since you first heard it. It is louder on every floor, and now and then it gets a word right.',
  'The Tallow Halls':'Halls of wax, lit from the inside. Everything here was poured, not born, and none of it has set.',
  'The Glass Orchard':'Trees of glass, and fruit you can see through. Something is curled up in every one.',
  'The Rust Sea':'A sea that stopped moving and went red. The ships are still on it. So are their crews.',
  'The Pale Archive':'Shelf on shelf of bone, filed and labelled. Somewhere on these floors is a drawer with your name on it, and it is empty. They would like it filled.',
  'The Lantern Deep':'The higher you climb, the deeper it gets. The lights under the floor are not lamps.',
  'The Thorn Cloister':'A cloister grown shut. The ones who prayed here are still inside the hedge, and still at it.'
};
// one line before each boss of a tenth floor: the Flayed King on floor 10 (index 9), then the tyrants
var TYRANTS={
  9:'They flayed him for the crown and he kept it anyway. Every floor above this hall still pays him its tithe. He is the first of the tyrants, and he has been expecting someone.',
  19:'It lit the fire that made this road, and it has stood guard over the cinders ever since.',
  29:'It drowned the town to have subjects who could never leave. It counts them every night.',
  39:'It has gnawed at the great carcass for an age, and it is not yet full.',
  49:'The last of the court to wear a crown. It will not bow, and it has forgotten how to die.',
  99:'The hundredth floor. Whatever holds it has watched every climber before you turn back or turn to ash. It does not expect to learn anything new.'
};
var DARK=['The Spire gave this one a floor, so it built a throne on it out of everything that came before you.','Another one. The Spire grows them the way a wound grows scar.','It knows your name. It has been saying it for some time.'];
function taleFor(lv){
  if(TALES[lv]){var t=TALES[lv],kick=t[0];if(!kick)try{kick=MB.levelDef(lv).title}catch(e){kick=''}return{kick:kick,text:t[1]}}
  if(lv>100&&lv%50===0){var bn='';try{bn=MB.levelDef(lv).title}catch(e){}var bt=BANDTALES[bn.replace(/ [IVX]+$/,'')];if(bt)return{kick:bn+' · floor '+(lv+1),text:bt}}
  var line=TYRANTS[lv]||(lv>=59&&(lv+1)%10===0?DARK[Math.floor((lv-59)/10)%DARK.length]:null);
  if(line)return{kick:(bossName(lv)||'A tyrant')+' · floor '+(lv+1),text:line};
  return null;
}
guard('story',function(){
  var seen=store.get('tales',[]);
  if(!Array.isArray(seen))seen=[];
  seen=seen.filter(function(x){return typeof x==='number'}).slice(-80);
  // a new class is a new story from the crypt door on
  listen('classpicked',function(){if(inMp())return;seen=seen.filter(function(x){return x<8});store.set('tales',seen)});
  MB.interlude=function(level,done){
    try{
      var lv=Math.floor(num(level,-1));
      if(typeof done!=='function')return false;
      if(lv===0)seen=[]; // a new skeleton hears it all again
      else if(seen.indexOf(lv)>=0)return false;
      var tale=taleFor(lv);if(!tale)return false;
      var fired=false,finish=function(){if(fired)return;fired=true;closeLayer();try{done()}catch(e){console.warn('extras: interlude',e)}};
      var shown=openView('mbx-story',tale.kick||'Story',function(p){
        if(tale.kick)p.appendChild(h('p',{class:'kick',text:tale.kick}));
        p.appendChild(h('p',{class:'tale',text:tale.text}));
        var b=button('Go on',finish,true);
        p.appendChild(h('div',{class:'btns'},b));
        p.appendChild(h('p',{class:'dim',text:isTouch()?'Tap anywhere to go on.':'Enter, or click anywhere, to go on.'}));
        return b;
      },{esc:finish,enter:finish});
      if(!shown)return false;
      // one tap anywhere skips; ignore the tap that opened it
      var armed=false;setTimeout(function(){armed=true},250);
      layer.onclick=function(){if(armed&&view&&view.enter===finish){layer.onclick=null;finish()}};
      seen.push(lv);store.set('tales',seen);
      return true;
    }catch(e){try{closeLayer()}catch(_){}return false}
  };
});

/*R16-THREAD*/
/* ---------- (round 16) the thread: a few lines at every checkpoint, about the body that is still coming back. Never a screen: a band at the foot of the arena while the fight goes on ---------- */
// keyed by the 1-based checkpoint floor (11, 21, ... 101); past that the four of LATER in turn. [title, line, line, line]
var THREAD={
  11:['What the hands remember','Your hands closed on the weapon before you thought to reach for it.','Somebody taught them that, long before the fire. You do not remember who.','The hands do. They are not saying.'],
  21:['Sleep','On the stair above the road you slept, for the first time since you were burned.','No dream came. A body has to earn those back too.','You woke hungry, and that at least was yours.'],
  31:['A scar','There is a scar on your new skin that you did not take in the Spire.','The skin grew back around it, the way a wall keeps the shape of a door that was bricked up.','Something happened to you once, before the dark. The body kept the mark and lost the story.'],
  41:['A voice','You swore at something on the last floor, and the voice that came out had a place in it.','A way of leaning on the words. Somewhere there is a street where everyone speaks like that.','You could not name it. Your tongue could, almost.'],
  51:['A face','Rain had pooled on the landing, and you looked.','It is not the face the dark took. It is the one you have made since, floor by floor.','It will do. It is the first thing here that is only yours.'],
  61:['A shadow','By the last brazier you saw your shadow fall a half-step behind you.','It has been late ever since the root. It is catching up.','By the next landing it may be walking with you.'],
  71:['An ache','The wound from two floors down still aches.','In the root nothing ached. There was nothing there to do the aching.','You find you would rather keep it.'],
  81:['A laugh','Something on the stair struck you as funny, and you laughed out loud.','The sound went a long way up the Spire before it stopped.','Nothing answered. You think it was listening.'],
  91:['A name, nearly','A name came to you on the landing: short, with the weight on its first half.','It may be yours. It may belong to someone you were meant to come back to.','You said it aloud once, and kept climbing.'],
  101:['Whole','Count it over: heart, skin, eyes, tongue; hands, sleep, a scar, a voice, a face, a shadow, an ache, a laugh, a name.','The dark took a body. You have taken back a person.','Whatever you become above this floor was never in the grave to begin with.']
};
var LATER=[
  ['The count','Another landing. You count yourself over, the way you once counted bones.','Everything is there. The Spire has stopped taking.','Now it only watches what you add.'],
  ['Worn in','The body no longer feels returned to you.','It feels worn in, like a handle with your grip in it.','You would know it in the dark. You have.'],
  ['Ash','You think of the ash only when you wash, and less each time.','It comes off. It always did.','You had to have skin to learn that.'],
  ['The fire','Whatever you were burned for, you have outclimbed it.','Below you, somewhere, there is still a grave with no one in it.','Let them keep it.']
];
function threadFor(floor){floor=Math.floor(num(floor));if(floor<11||floor%10!==1)return null;var t=THREAD[floor]||LATER[Math.floor((floor-111)/10)%LATER.length];return t?{floor:floor,title:t[0],lines:t.slice(1)}:null}
guard('thread',function(){
  var stage=doc.querySelector('.stage');if(!stage||typeof MB.on!=='function')return;
  var seen=store.get('thread',[]);if(!Array.isArray(seen))seen=[];seen=seen.filter(function(x){return typeof x==='number'&&x%10===1}).slice(-60);
  var skip=h('button',{type:'button',class:'tr-skip','aria-label':'Skip these lines',text:'Skip'}),top=h('b',{class:'tr-top'}),line=h('p',{class:'tr-line'}),pips=h('span',{class:'tr-pips','aria-hidden':'true'});
  var box=h('div',{id:'mbThread',hidden:true,role:'status','aria-live':'polite'},h('div',{class:'tr-head'},top,pips,skip),line);
  stage.appendChild(box);
  var cur=null,idx=0,left=0,lastT=0,HOLD=5.2,wait=0; // wait: the glimpse of the floors ahead has the foot of the arena for the first seconds of a floor
  function put(){line.textContent=cur.lines[idx];line.classList.remove('in');void line.offsetWidth;line.classList.add('in');pips.textContent='';for(var i=0;i<cur.lines.length;i++)pips.appendChild(h('i',{class:i<idx?'on':i===idx?'cur':''}))}
  function end(){cur=null;box.classList.remove('on');box.hidden=true;upNow=null}
  // (round 17) where it lies. Two places: the foot of the arena, and under the top of the HUD (class tr-up). It never lies over the hero: when the hero stands under it, it goes to the other place; and where one of the two
  // places is outside the picture of the arena altogether (the 2D view on a phone held upright leaves a band free above it), it stays there. Its top place is measured: below whatever of the HUD stands in its column.
  var upNow=null,TOPHUD=['.vitals','#hp','#mana','.togs','#bossBar','#bossName','#bossBrk','#bossHz','#mbArea','.trialHud','#mbCmd','#mbChain','#vsHud','#mpParty','#pauseB'];
  function rc(e){var r=e.getBoundingClientRect();return[r.left,r.top,r.right,r.bottom]}
  function lap(a,b,m){m=m||0;return a[0]<b[2]+m&&b[0]<a[2]+m&&a[1]<b[3]+m&&b[1]<a[3]+m}
  function setUp(v){box.classList.toggle('tr-up',v);if(!v)return;box.style.setProperty('--thr-top','0px');var a=rc(box),sr=stage.getBoundingClientRect(),u=parseFloat(getComputedStyle(box).getPropertyValue('--u'))||1,y=sr.top+8*u;
    for(var i=0;i<TOPHUD.length;i++){var e=doc.querySelector(TOPHUD[i]);if(!e||e.hidden)continue;var cs=getComputedStyle(e);if(cs.display==='none'||cs.visibility==='hidden')continue;var r=rc(e);if(r[2]-r[0]<1||r[3]-r[1]<1||r[1]>sr.top+sr.height*.45)continue;if(r[0]<a[2]&&a[0]<r[2])y=Math.max(y,r[3]+6*u)}
    box.style.setProperty('--thr-top',Math.round(y-sr.top)+'px')}
  function place(hb){try{if(!cur||box.hidden||typeof MB.screenOf!=='function')return;var P=MB.P;if(!P)return;
    var s=MB.screenOf(P.x,P.y,58);if(!s)return;var hw=Math.max(14,(s.y-s.top)*.42),hero=hb&&hb.length===4?hb:[s.x-hw,s.top-4,s.x+hw,s.y+hw*.5];
    var was=box.classList.contains('tr-up');setUp(false);var foot=rc(box);setUp(true);var up=rc(box);
    var a=MB.screenOf(0,0,0),b=MB.screenOf(MB.W,MB.H,0),flat=!(MB.renderer&&MB.renderer.ok),pic=flat&&a&&b?[a.x,a.y,b.x,b.y]:null,want=upNow===null?false:was;
    if(pic&&!lap(up,pic))want=true;else if(pic&&!lap(foot,pic))want=false;
    else{var now=want?up:foot,other=want?foot:up;if(lap(now,hero,upNow===null?26:10)&&!lap(other,hero,upNow===null?0:22))want=!want}
    setUp(want);upNow=want;nowRc=want?up:foot}catch(e){}}
  // between two looks (the timer below) the hero may walk under it: every frame only the hero's place is compared with where the lines lie now, and a real look follows when they meet
  // (the hero's box is stretched three frames ahead along its walk, so that on a slow frame rate the lines have gone before the hero arrives)
  var nowRc=null,lastS=null;
  function watch(){try{if(cur&&!box.hidden&&nowRc&&MB.P&&typeof MB.screenOf==='function'){var s=MB.screenOf(MB.P.x,MB.P.y,58);if(s){var hw=Math.max(14,(s.y-s.top)*.42),dx=lastS?s.x-lastS[0]:0,dy=lastS?s.y-lastS[1]:0;lastS=[s.x,s.y];if(Math.abs(dx)>hw*6||Math.abs(dy)>hw*6)dx=dy=0;
      var hb=[s.x-hw+Math.min(0,dx*3),s.top-4+Math.min(0,dy*3),s.x+hw+Math.max(0,dx*3),s.y+hw*.5+Math.max(0,dy*3)];if(lap(nowRc,hb,12))place(hb)}}else lastS=null}catch(e){}
    if(cur)requestAnimationFrame(watch);else watching=false}
  var watching=false;
  // (round 17) in co-op every hero of the party is told the piece on its own page, once per session (seenMp: kept apart from what the single climb has heard, and not stored); not in versus
  var seenMp=[];function inVs(){try{return !!(MB.mp&&MB.mp.on&&MB.mp.vs)}catch(e){return false}}
  function show(t,force){if(!t)return false;var L=inMp()?seenMp:seen;if(!force&&L.indexOf(t.floor)>=0)return false;if(L.indexOf(t.floor)<0){L.push(t.floor);if(L===seen)store.set('thread',seen)}
    cur=t;idx=0;left=HOLD+1.2;wait=force?0:4;top.textContent='Floor '+t.floor+' · '+t.title;put();if(!wait)up();return true}
  function up(){lastT=Date.now();box.hidden=false;upNow=null;place();void box.offsetWidth;box.classList.add('on');if(!watching){watching=true;requestAnimationFrame(watch)}}
  skip.addEventListener('pointerdown',function(e){e.stopPropagation();e.preventDefault();blip();end()});
  skip.addEventListener('click',function(e){e.stopPropagation();end()});
  // the lines move on only while the fight is in view; a screen over the arena holds them
  setInterval(function(){try{
    if(!cur)return;var s=MB.S,now=Date.now(),dt=clamp((now-lastT)/1000,0,.5);lastT=now;
    if(s.mode==='title'||s.mode==='dead'||inVs()||MB.aside||MB.tutorial){end();return}
    var playing=s.mode==='play'&&!s.paused&&(!layer||layer.hidden);if(!playing)return;
    if(wait>0){wait-=dt;if(wait<=0)up();return}
    place();
    left-=dt;if(left>0)return;
    if(idx<cur.lines.length-1){idx++;left=HOLD;put()}else end();
  }catch(e){}},200);
  listen('floor',function(d){if(inVs())return;lastT=Date.now();show(threadFor(d.floor))});
  listen('mp',function(d){seenMp=[];end()});
  // a new skeleton, or a new class, hears it from the start
  listen('classpicked',function(d){if(inMp())return;seen=[];store.set('thread',seen)});
  listen('title',end);listen('death',end);
  MB.thread={get on(){return !!cur},get shown(){return !!cur&&!box.hidden},get index(){return cur?idx:-1},get up(){return !!upNow},place:function(){place()},get seen(){return seen.slice()},at:threadFor,show:function(floor){return show(threadFor(floor),true)},skip:function(){var was=!!cur;end();return was},
    heard:function(){return seen.slice().sort(function(a,b){return a-b}).map(threadFor).filter(Boolean)}};
});

/*R16-THREAD-END*/
/* ---------- contextual hints ---------- */
guard('hints',function(){
  var stage=doc.querySelector('.stage');
  if(!stage||!MB.S||typeof MB.has!=='function')return;
  var seen=store.get('hints',[]);if(!Array.isArray(seen))seen=[];
  var box=h('div',{id:'mbHint',role:'status','aria-live':'polite'}),label=h('b'),text=h('span');
  box.appendChild(label);box.appendChild(text);stage.appendChild(box);
  var cur=null,shownAt=0,moved=0,struck=0,playT=0,lvSeen=-1,lastT=0;
  var S=function(){return MB.S},P=function(){return MB.P||{}};
  var enabled=function(){return !MB.settings||MB.settings.hints!==false};
  var has=function(part){try{return !!MB.has(part)}catch(e){return false}};
  // when: may it appear now; until: it has done its job; t: play seconds on this level before it may appear
  var HINTS=[
    {id:'move',t:.2,when:function(){return S().level===0},until:function(){return moved>1.2},
      touch:'Drag the stick to walk.',keys:'Walk with WASD or the arrow keys.'},
    {id:'strike',t:1.5,when:function(){return S().level===0&&(moved>.6||playT>7)},until:function(){return struck>=3},
      touch:'Tap Strike. It swings at whatever is nearest.',keys:'Space strikes whatever is nearest. A click strikes where you point.'},
    {id:'rings',t:5,when:function(){return S().level<5&&!has('sight')&&(seen.indexOf('strike')>=0||S().level>0)},
      touch:'You have no eyes yet. The pale rings are footsteps. When they come fast, something is about to hit you.',keys:'You have no eyes yet. The pale rings are footsteps. When they come fast, something is about to hit you.'},
    {id:'dash',t:.5,when:function(){return has('organs')&&!MB.S.cls},until:function(){return P().dashT>0},
      touch:'You have lungs now. Tap Dash to dart the way you are moving. Nothing can hurt you mid-dash.',keys:'You have lungs now. Shift dashes the way you are moving. Nothing can hurt you mid-dash.'},
    {id:'pause',t:8,when:function(){return S().level>=2&&!inMp()},
      touch:'Need a breath? Pause is at the top of the screen. Settings are in there too.',keys:'Need a breath? Esc or P pauses. Settings are in there too.'},
    {id:'skills',t:.5,when:function(){return !!S().cls&&S().level>=8},until:function(){var sk=MB.skills;return !!(sk&&sk[0]&&sk[0].cd>0)},
      touch:'Your skills sit beside Strike. A number on a button counts the seconds until it is ready again.',keys:'Keys 1 to 6 use your skills as you unlock them. The bar under the arena counts the seconds until each is ready again.'},
    {id:'pet',t:1,when:function(){var p=MB.pets;return !!(p&&p.active&&p.active.length&&p.roster&&p.roster.length&&(S().cls==='necro'||S().adv==='beastmaster'))},
      touch:'A pet fights on its own, with every attack it had as a monster, and cannot hurt you. Each one that is out holds part of your mana, the stronger the more. If it falls, it rises again after a moment, paid for with mana. Pause to choose how many go with you.',keys:'A pet fights on its own, with every attack it had as a monster, and cannot hurt you. Each one that is out holds part of your mana, the stronger the more. If it falls, it rises again after a moment, paid for with mana. Pause (Esc) to choose how many go with you.'},
    {id:'dare',t:1.2,when:function(){var o=MB.objective;return !!(o&&o.state==='run')},
      touch:'This is a dare floor: a short floor with a task of its own, named in the band at the top. Meet it and the floor is marked higher and its drop is luckier. Miss it and nothing is lost: you finish the floor all the same.',keys:'This is a dare floor: a short floor with a task of its own, named in the band at the top. Meet it and the floor is marked higher and its drop is luckier. Miss it and nothing is lost: you finish the floor all the same.'},
    {id:'trial',t:1.2,when:function(){var t=MB.trial;return !!(t&&!t.failed&&!t.cleared)},
      touch:'A trial floor. Its rule is in the band at the top, and the rule is the whole floor: break it and the floor begins again. A trial passed is worth a better drop and more mana for good.',keys:'A trial floor. Its rule is in the band at the top, and the rule is the whole floor: break it and the floor begins again. A trial passed is worth a better drop and more mana for good.'},
    {id:'orders',t:3,when:function(){var c=MB.petCmd;return !!(c&&c.can&&c.count>0&&c.cmd==='free'&&!MB.tutorial)},until:function(){var c=MB.petCmd;return !!(c&&c.cmd!=='free')},
      touch:'Those who fight for you take orders: the four buttons below your health. Attack my target, hold here, fall back to me, or free.',keys:'Those who fight for you take orders. G: attack my target. H: hold here. B: fall back to me. N: free again.'},
    {id:'faces',t:2,when:function(){var b=MB.bossPhase;return !!(b&&b.phase===1&&!MB.tutorial)},
      touch:'A tyrant has three faces. The marks on its bar are where it shifts: each shift brings a new attack and a hazard of the floor, after a beat in which nothing can hurt it.',keys:'A tyrant has three faces. The marks on its bar are where it shifts: each shift brings a new attack and a hazard of the floor, after a beat in which nothing can hurt it.'},
    {id:'elite',t:1.5,when:function(){var e=MB.elites;return !!(e&&e.length&&!MB.tutorial)},
      touch:"An elite walks with this floor: a lesser monster with a modifier of its own, named over its head. Its fall shakes the floor's monster, fills your mana and leaves a morsel.",keys:"An elite walks with this floor: a lesser monster with a modifier of its own, named over its head. Its fall shakes the floor's monster, fills your mana and leaves a morsel."},
    {id:'arena',t:2.5,when:function(){var a=MB.arena;return !!(a&&a.usable&&(a.theme||a.objects.pillar||a.objects.brazier)&&S().level>=9&&!MB.tutorial)},
      touch:'The room can be used. A heavy blow (a closer, a riposte, a skill) cracks a pillar until it falls on whatever stands by it, and any blow tips a brazier and spills its fire. Some floors also carry the hazard of their land, named as the floor begins.',keys:'The room can be used. A heavy blow (a closer, a riposte, a skill) cracks a pillar until it falls on whatever stands by it, and any blow tips a brazier and spills its fire. Some floors also carry the hazard of their land, named as the floor begins.'},
    {id:'lock',t:3,when:function(){var l=MB.lock;return !!(l&&l.count>1&&S().level>=9&&!MB.tutorial&&!(MB.mp&&MB.mp.vs))},until:function(){var l=MB.lock;return !!(l&&l.hard)},
      touch:'Your blows keep to the monster they last landed on. Tap a monster, or the Target button, to choose another; past the last one the aim is free again. The lock can be switched off in the settings.',keys:'Tab (or Y) chooses a target: your blows and skills keep to it until it falls. Press it past the last monster and the aim is free again.'},
    {id:'revive',t:.5,when:function(){var r=MB.revive;return !!(r&&!r.me.down&&r.allies.some(function(a){return a.can}))},until:function(){var r=MB.revive;return !r||!r.allies.length},
      touch:'An ally is down. Stand beside them for a few seconds without being wounded and they rise again. A hero can be raised twice on a floor.',keys:'An ally is down. Stand beside them for a few seconds without being wounded and they rise again. A hero can be raised twice on a floor.'},
    {id:'mana',t:2,when:function(){var m=MB.mana;return !!S().cls&&S().level>=8&&!!m&&m.max>0&&m.cur<(m.max-m.reserved)*.7},
      touch:'Skills spend mana, the blue bar under your health. It seeps back on its own, and twice as fast while you stand still and draw it in from the room.',keys:'Skills spend mana, the blue bar under your health. It seeps back on its own, and twice as fast while you stand still and draw it in from the room.'}
  ];
  function mark(id){if(seen.indexOf(id)<0){seen.push(id);store.set('hints',seen)}}
  function hide(){box.classList.remove('on');cur=null}
  function show(hn){cur=hn;shownAt=playT;label.textContent='Hint';text.textContent=isTouch()?hn.touch:hn.keys;box.classList.add('on');mark(hn.id)}
  function poll(){
    var s=S(),now=num(s.t),dt=clamp(now-lastT,0,.5);lastT=now;
    if(s.level!==lvSeen||s.mode==='title'){lvSeen=s.level;playT=0;poll.gap=-9;if(cur)hide()}
    var playing=s.mode==='play'&&!s.paused&&!(s.banner>0)&&(!layer||layer.hidden);
    if(!playing){if(cur&&s.mode!=='play')hide();return}
    playT+=dt;
    var p=P();if(p.moving)moved+=dt;if(p.atk>0&&!poll.atk)struck++;poll.atk=p.atk>0;
    if(!enabled()){if(cur)hide();return}
    if(cur){var age=playT-shownAt;if(age>9||age>2.5&&cur.until&&cur.until())hide();return}
    if(playT-poll.gap<1.5)return;
    for(var i=0;i<HINTS.length;i++){var hn=HINTS[i];if(seen.indexOf(hn.id)<0&&playT>=hn.t&&hn.when()){
      if(hn.until&&hn.until()&&hn.id!=='move'&&hn.id!=='strike'){mark(hn.id);continue} // already doing it: no need to say so
      show(hn);poll.gap=1e9;return}}
  }
  poll.gap=-9;poll.atk=false;
  setInterval(function(){try{var before=cur;poll();if(before&&!cur)poll.gap=playT;if(!before&&!cur&&poll.gap>1e8)poll.gap=playT}catch(e){}},200);
  // equipment: explained on the first drop screen, as a line in that panel
  listen('reward',function(d){
    if(!enabled()||seen.indexOf('gear')>=0||num(d.level)<8)return;
    var isDrop=function(){var c=$('ovCards');return !!(c&&!c.hidden&&c.children.length===3&&/^Upgrade/.test(c.children[0].textContent))};
    setTimeout(function(){if(!isDrop())return;mark('gear');
      panelNote(isDrop,h('p',{class:'keys mbx-note'},h('b',{text:'Hint: '}),'Every boss drops one item. Upgrade is the steady choice. Replace is worth it when the drop is rarer than what you wear. Destroy only when neither helps.'))},0);
  });
  // marks: explained the first time one is shown, as a line in that panel
  listen('grade',function(g){
    if(!enabled()||seen.indexOf('mark')>=0||!g||!g.mark)return;
    var isMark=function(){var k=$('ovKeys'),o=$('ov');return !!(o&&!o.hidden&&k&&/^Mark /.test(k.textContent))};
    var tries=0,iv=setInterval(function(){if(++tries>40){clearInterval(iv);return}if(!isMark())return;clearInterval(iv);mark('mark');
      panelNote(isMark,h('p',{class:'keys mbx-note'},h('b',{text:'Hint: '}),'Every floor from the ninth is marked, S to D: how fast it fell, how little it cost you, and your longest chain of blows. A dare met counts on top. An A makes the drop luckier, an S luckier still.'))},150);
  });
  hintsApi={reset:function(){seen=[];store.set('hints',seen);moved=0;struck=0;try{localStorage.removeItem('marrowborn.tut')}catch(e){}}};
});

/* ---------- reward accent (style only) ---------- */
// the first screen after a kill gets a class for an accent sweep, a rank-up a gold one (CSS in index.html); the game resets the panel's classes with each screen
guard('accent',function(){
  listen('reward',function(){setTimeout(function(){
    var ov=$('ov'),p=$('ovPanel'),k=$('ovKeys');if(!ov||ov.hidden||!p)return;
    p.classList.add(k&&/^Rank up/.test(k.textContent)?'mbx-rankup':'mbx-clear');
  },0)});
});

// the title screen was drawn before this file loaded: let it pick up the Settings and Records buttons
guard('title',function(){if((MB.openSettings||MB.openRecords)&&api().refreshTitle)api().refreshTitle()});
})();
