// ==UserScript==
// @name         모아봄
// @namespace    local.crack.history
// @version      0.7.2
// @description  크랙 채팅방의 일기를 모아 읽고, 작성자와 날짜별로 확인합니다.
// @author       moamoa281226-star
// @homepageURL  https://github.com/moamoa281226-star/Moabom
// @updateURL    https://raw.githubusercontent.com/moamoa281226-star/Moabom/main/Moabom.user.js
// @downloadURL  https://raw.githubusercontent.com/moamoa281226-star/Moabom/main/Moabom.user.js
// @match        https://crack.wrtn.ai/*
// @run-at       document-idle
// @noframes
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_listValues
// @grant        GM_deleteValue
// ==/UserScript==

// CrackShelf 0.18.4 분리본 CrackShelf-Collector.js의
// page11, scan(history), role9, content9를 바탕으로 작성.
(function moabom(trial,GM_getValue,GM_setValue){
  'use strict';
  const room = () => location.origin === 'https://crack.wrtn.ai'
    && location.pathname.match(/\/episodes\/([a-f\d]{24})(?:\/|$)/i)?.[1] || '';
  const fail = reason => { throw new HistoryError(reason); };
  class HistoryError extends Error {}

  async function request(id, cursor, signal) {
    if (trial?.done||!id || room() !== id) fail('채팅방 변경');
    const url = new URL('https://crack-api.wrtn.ai/crack-gen/v3/chats/' + id + '/messages');
    url.searchParams.set('limit', '60');
    if (cursor) url.searchParams.set('cursor', cursor);
    const session = document.cookie.match(/(?:^|;\s*)access_token=([^;]+)/)?.[1];
    if (!session) fail('로그인 정보 읽기 실패 · 로그인 후 새로고침해 주세요');
    const ac = new AbortController();
    const cancel = () => ac.abort();
    signal.addEventListener('abort', cancel, {once:true});
    const timer = setTimeout(cancel, 18000);
    try {
      const res = await fetch(url.href, {
        method:'GET', redirect:'error', credentials:'omit', cache:'no-store',
        referrerPolicy:'no-referrer', signal:ac.signal,
        headers:{Accept:'application/json', platform:'web', Authorization:'Bearer ' + decodeURIComponent(session)}
      });
      if (!res.ok) {
        const hint = res.status === 429 ? '잠시 후 재시도' :
          [401,403].includes(res.status) ? '로그인 또는 방 접근 권한 확인' : '서버 응답 오류';
        fail('HTTP ' + res.status + ' · ' + hint);
      }
      const json = await res.json();
      return json?.data ?? json;
    } catch (e) {
      if (e instanceof HistoryError) throw e;
      if (ac.signal.aborted) fail('응답 시간 초과');
      fail(e instanceof SyntaxError ? 'JSON 응답 해석 실패' : '네트워크 또는 브라우저 접근 제한');
    } finally {
      clearTimeout(timer);
      signal.removeEventListener('abort', cancel);
    }
  }

  function readText(value, depth = 0) {
    if (typeof value === 'string') return value;
    if (!value || depth > 6) return '';
    if (Array.isArray(value)) return value.map(v => readText(v, depth+1)).join('');
    if (typeof value !== 'object') return '';
    return readText(value.text, depth+1) || readText(value.content, depth+1) || readText(value.message, depth+1);
  }
  function normalize(m) {
    const speaker = String(m.role || m.speaker || m.author?.role || m.sender?.role || '').toLowerCase();
    const role = ['user','human'].includes(speaker) ? 'user' :
      ['assistant','ai','bot','character'].includes(speaker) ? 'ai' : 'other';
    const fields = [m.content,m.message,m.text,m.parts];
    const field = fields.find(v => readText(v));
    const key = m._id || m.id || m.messageId;
    return {
      id: typeof key === 'string' || Number.isSafeInteger(key) ? String(key) : '',
      group: String(m.messageGroupId || m.groupId || ''), turn:m.turnId, branch:m.branchId,
      role, time:Date.parse(m.createdAt), text:readText(field),
      complex:typeof field === 'object', pending:m.isStreaming || ['streaming','loading','pending','error'].includes(m.status),
      raw:m
    };
  }
// v2.0 standalone offline module · DiaryContinuation
const DiaryContinuation = (()=>{
'use strict';
// chain15.mjs
const {chain15,join15}=(()=>{
// Work on confirmed response links only. Adjacency alone cannot prove continuation.
function chain15(list,start){
  const rows=[start],seen=new Set([start.mid].filter(Boolean))
  let uncertain=false,candidate=null
  for(let i=list.indexOf(start)+1;i<list.length;i++){
    const prev=rows.at(-1),x=list[i]
    if(x.role==='user'||x.barrier)break
    if(start.branch&&x.branch&&start.branch!==x.branch)break
    const parent=x.parent&&prev.mid&&x.parent===prev.mid
    const turn=x.parentTurn&&prev.turn&&x.parentTurn===prev.turn
    const follows=x.continues&&prev.mid&&x.continues===prev.mid
    const related=parent||turn||follows
    if(!related){
      if((x.role==='assistant'||x.markdown)&&!x.parent&&!x.parentTurn&&!x.continues&&!x.regenerated){
        uncertain=true
        if(x.role==='assistant'&&!x.pending&&!x.blocked)candidate=x
      }
      break
    }
    if(x.pending||x.blocked||x.regenerated||x.ambiguous||seen.has(x.mid)||
      x.role==='user'||(x.role!=='assistant'&&!x.markdown)||
      (x.parent&&!parent)||(x.parentTurn&&!turn)||(x.continues&&!follows)||
      (prev.branch&&x.branch&&prev.branch!==x.branch)||
      list.some(y=>y!==x&&y!==prev&&y.role!=='user'&&(!x.branch||!y.branch||x.branch===y.branch)&&
        ((prev.mid&&(y.parent===prev.mid||y.continues===prev.mid))||(prev.turn&&y.parentTurn===prev.turn)))){
      uncertain=true;break
    }
    rows.push(x)
    if(x.mid)seen.add(x.mid)
  }
  return {rows,uncertain,candidate}
}
function join15(chain,read){
  const chunks=chain.rows.map(read),parts=[]
  let offset=0
  for(let i=0;i<chunks.length;i++){
    const c=chunks[i]
    parts.push({start:offset,end:offset+c.text.length})
    offset+=c.text.length+1
  }
  const unlinked=chain.candidate?read(chain.candidate).text:''
  return {unlinked,text:chunks.map(c=>c.text).join('\n'),blocks:chunks.flatMap(c=>c.blocks),code:chunks.flatMap(c=>c.code),
    formatted:chunks.some(c=>c.formatted),segments:parts,uncertain:chain.uncertain}
}

return {chain15,join15};
})();
function role9(m){
 const role=m?.role||m?.speaker||m?.author?.role||m?.sender?.role;
 if(typeof role!=='string')return '';
 return ({__proto__:null,assistant:'assistant',bot:'assistant',ai:'assistant',character:'assistant',user:'user',human:'user'})[role.toLowerCase()]||''
}
function content9(value,depth=0){
 if(depth>3)return '';
 if(typeof value==='string')return value;
 if(Array.isArray(value))return value.map(v=>content9(v,depth+1)).filter(Boolean).join('\n');
 if(value&&typeof value==='object'){
  if(value.type&&!['text','input_text','output_text','message','markdown'].includes(String(value.type).toLowerCase()))return '';
  return content9(value.text,depth+1)||content9(value.content,depth+1)||content9(value.message,depth+1)
 }
 return ''
}
function messageRaw9(m){return content9(m.content)||content9(m.message)||content9(m.text)||content9(m.parts)}

// Normalized CrackHistory rows or raw messages. One room, oldest first.
const str=v=>typeof v==='string'||Number.isSafeInteger(v)?String(v):''
function row(m){
 const r=m.raw??m, role=role9(m)||role9(r)
 const mid=str(m.mid??m.id??r._id??r.id??r.messageId)
 const text=typeof m.text==='string'&&m.raw?m.text:messageRaw9(r)
 const refs=[m.parent,r.parentMessageId,r.replyToMessageId].map(str).filter(Boolean)
 const blocked=!!(m.blocked||r.isError||r.status==='error'||new Set(refs).size>1)
 return {mid,role,text,turn:str(m.turn??r.turnId),group:str(m.group??r.messageGroupId??r.groupId),
   branch:str(m.branch??r.branchId),parent:refs[0]||'',parentTurn:str(m.parentTurn??r.parentTurnId),
   continues:str(m.continues??r.continuationOf),regenerated:!!(m.regenerated||r.regenerated),
   pending:!!(m.pending||r.isStreaming||['pending','loading','streaming'].includes(r.status)),
   ambiguous:!!m.ambiguous,blocked,barrier:!!(m.barrier||!role||!mid||r.quoted||blocked)}
}
function prepare(messages,starts){
 const list=messages.map(row),index=new Map(),refs=new Map(),turns=new Map()
 for(const [i,x] of list.entries()){
   x.pos=i
   if(index.has(x.mid)){x.ambiguous=true;index.get(x.mid).ambiguous=true}
   index.set(x.mid,x)
   if(x.turn)turns.set(x.turn,(turns.get(x.turn)||0)+1)
   if(x.role!=='assistant')continue
   for(const k of new Set([x.parent&&'m'+x.parent,x.continues&&'m'+x.continues,x.parentTurn&&'t'+x.parentTurn])){
     if(k){if(!refs.has(k))refs.set(k,[]);refs.get(k).push(x)}
   }
 }
 return {list,index,refs,turns,starts:new Set(starts.map(str).filter(Boolean))}
}
const part=x=>({id:x.mid,number:x.pos+1,text:x.text,turn:x.turn,branch:x.branch,group:x.group,
 parent:x.parent,parentTurn:x.parentTurn,continues:x.continues})
function boundary(a,b){
 const last=a.split(/\r?\n/).at(-1).trim()
 const repeat=last.length>=4&&b.split(/\r?\n/,6).some(t=>t.trimStart().startsWith(last))
 return {repeat,displayLabel:/^(INFO|TEXT)\r?\n/.test(b)}
}
function resolve(d,id){
 const a=d.index.get(str(id))
 if(!a||a.role!=='assistant'||a.barrier||a.pending||a.ambiguous||!a.text.trim())
   return {status:'unavailable',reason:'invalid-start',origin:[],uncertain:true,text:null,segments:[],parts:[],candidates:[],edges:[],candidateId:null,unlinked:''}
 const rows=[a],candidates=[],edges=[]
 let stoppedAt=null
 let prev=a,branch=a.branch,reason='end',review=false,provisional=false
 for(let i=a.pos+1;i<d.list.length;i++){
   const x=d.list[i]
   if(x.role==='user'){reason='user';break}
   if(d.starts.has(x.mid)){reason='other-start';break}
   if(branch&&x.branch&&branch!==x.branch){reason='branch';break}
   if(x.barrier||x.pending||x.regenerated||x.ambiguous||!x.text.trim()){
     review=true;reason=x.pending?'pending':x.regenerated?'regenerated':x.ambiguous?'duplicate':!x.text.trim()?'empty':'barrier';break
   }
   const direct=x.parent===prev.mid||x.continues===prev.mid
   const turn=!!(prev.turn&&x.parentTurn===prev.turn)
   const proof=[x.continues&&'continuationOf',x.parent&&'parent',x.parentTurn&&'parentTurn'].filter(Boolean)
   const conflict=(x.parentTurn&&x.parentTurn===prev.parentTurn)||(x.parent&&x.parent!==prev.mid)||(x.continues&&x.continues!==prev.mid)||
     (x.parentTurn&&prev.turn&&x.parentTurn!==prev.turn)
   if(conflict){stoppedAt={id:x.mid,proof,sameParent:!!((prev.parent&&prev.parent===x.parent)||(prev.parentTurn&&prev.parentTurn===x.parentTurn))};reason='other-reference';review=true;break}
   const peers=[...(d.refs.get('m'+prev.mid)||[]),...(prev.turn && d.turns.get(prev.turn)===1?d.refs.get('t'+prev.turn)||[]:[])]
   if(peers.some(y=>y!==x&&y!==prev&&(!branch||!y.branch||y.branch===branch))){
     reason='competing';review=true;break
   }
   const uniqueTurn=turn&&d.turns.get(prev.turn)===1
   const linked=!!(direct||uniqueTurn)
   if(!linked){provisional=true;review=true}
   const edge={from:prev.mid,to:x.mid,confirmed:!provisional,proof,
     sameGroup:!!(prev.group&&prev.group===x.group),sameTurn:!!(prev.turn&&prev.turn===x.turn),
     ...boundary(prev.text,x.text)}
   edges.push(edge)
   if(provisional)candidates.push(part(x))
   else rows.push(x)
   branch=branch||x.branch
   prev=x
 }
 const joined=join15({rows,uncertain:review},x=>({text:x.text,blocks:[],code:[]}))
 return {...joined,origin:rows.map(x=>x.mid),parts:rows.map(part),edges,candidates,stoppedAt,
   unlinked:candidates[0]?.text||'',candidateId:candidates[0]?.id||null,reason,
   status:review?'review':rows.length>1?'linked':'single'}
}
function batch(messages,startIds){
 const d=prepare(messages,startIds),results=new Map()
 for(const id of d.starts)results.set(id,resolve(d,id))
 return results
}
function connect(messages,startId){return resolve(prepare(messages,[startId]),startId)}
function inspect(messages,startIds){
 return [...batch(messages,startIds)].filter(([,r])=>r.status!=='single').map(([id,r])=>({
   id,status:r.status,origin:r.origin,candidateId:r.candidateId,reason:r.reason,edges:r.edges,stoppedAt:r.stoppedAt
 }))
}
function fromRun(run){
 const ids=run.results.map(u=>u.pair?.a?.id).filter(v=>str(v))
 return batch(run.rows.slice().reverse(),ids)
}
// Prefix growth check adapted from live-host.js. Growth is not proof of continuation.
function compare(previous,next){
 const a=row(previous),b=row(next)
 if(!a.mid||a.mid!==b.mid||a.role!=='assistant'||b.role!=='assistant'||a.branch!==b.branch||
    a.parent!==b.parent||a.parentTurn!==b.parentTurn||a.turn!==b.turn||b.regenerated||
    a.barrier||b.barrier||b.pending||!a.text||!b.text)return 'review'
 if(a.text===b.text)return 'same'
 return b.text.startsWith(a.text)?'expanded':'review'
}

return Object.freeze({connect,inspect,compare,batch,fromRun,chain15,join15});
})();

  function newRun(id) {
    // 화면에 이미 렌더링된 ID만 비교용으로 기록한다. 채팅 스크롤과 입력은 건드리지 않는다.
    const screen = new Set();
    for (const el of document.querySelectorAll('[data-message-id],[data-message-group-id]')) {
      for (const key of [el.dataset.messageId,el.dataset.messageGroupId]) if (key) screen.add(key);
    }
    return {id, screen, ac:new AbortController(), rows:[], seen:new Map(), busy:true,
      d:{version:'0.7.2', status:'수집 중', complete:false, pages:0, received:0, uniqueRows:0,
        user:0, ai:0, other:0, duplicates:0, conflicts:0, noId:0, empty:0, complex:0, pending:0,
        timeUnknown:0, ties:0, reversedTime:0, screenKeys:screen.size, matched:0, older:null,
        lastSize:0, hasNext:'없음', cursorPresent:false}};
  }
  function ingest(run, page) {
    const {d,rows,seen,screen} = run;
    if (!Array.isArray(page?.messages) || page.messages.some(m => !m || typeof m !== 'object' || Array.isArray(m)))
      fail('응답 형식 변경 · messages 배열 확인 필요');
    const batch = page.messages.map(normalize);
    const dated = batch.filter(m => Number.isFinite(m.time));
    // 내부에는 최신순으로 쌓고, 읽을 때만 반대로 접근해 긴 방에서도 앞쪽 삽입을 피한다.
    if (dated.length > 1 && dated[0].time < dated.at(-1).time) batch.reverse();
    d.pages++;
    d.lastSize = batch.length;
    d.received += batch.length;
    const before = rows.length;
    for (const m of batch) {
      const old = seen.get(m.id);
      if (old) {
        d.duplicates++;
        if (old.text !== m.text || old.role !== m.role) d.conflicts++;
        continue;
      }
      if (m.id) seen.set(m.id,m);
      else d.noId++;
      const last = rows.at(-1);
      if (!Number.isFinite(m.time)) d.timeUnknown++;
      if (last?.time === m.time) d.ties++;
      if (last?.time < m.time) d.reversedTime++;
      if (!m.text.trim()) d.empty++;
      if (m.complex) d.complex++;
      if (m.pending) d.pending++;
      d[m.role]++;
      rows.push(m);
      if (screen.has(m.id) || screen.has(m.group) || screen.has(String(m.raw.messageId || ''))) {
        d.matched++;
        run.oldestMatch = rows.length;
      }
    }
    d.uniqueRows = rows.length;
    if (d.matched) d.older = rows.length - run.oldestMatch;
    d.hasNext = typeof page.hasNext === 'boolean' ? page.hasNext : page.hasNext === undefined ? '없음' : '형식 오류';
    const next = page.nextCursor;
    d.cursorPresent = next != null && next !== '';
    if (d.hasNext === '형식 오류') fail('hasNext 형식 오류');
    if (page.hasNext === false) return '';
    if (!d.cursorPresent) fail(page.hasNext ? '다음 위치 누락' : '종료 표시 없음 · 첫 대화 도달 미확인');
    if (typeof next !== 'string' && !Number.isSafeInteger(next)) fail('다음 위치 형식 오류');
    if (before === rows.length) fail('새 메시지 없이 다음 위치가 반복됨');
    return String(next);
  }
  function pause(signal) {
    return new Promise(resolve => {
      const timer = setTimeout(done,650);
      function done() {
        clearTimeout(timer);
        signal.removeEventListener('abort',done);
        resolve();
      }
      signal.addEventListener('abort',done,{once:true});
    });
  }
  async function collect(run, progress) {
    const {id,ac:{signal},d} = run;
    const cursors = new Set();
    let cursor = '';
    try {
      while (!signal.aborted && room() === id) {
        const page = await request(id,cursor,signal);
        if (signal.aborted || room() !== id) break;
        cursor = ingest(run,page);
        if (!cursor) {
          d.complete = true;
          d.status = '전체 조회 완료 · 서버 끝 확인';
          return;
        }
        if (cursors.has(cursor)) fail('다음 위치 반복');
        cursors.add(cursor);
        if(tryWindow(run))return;
        if (d.pages >= 1000) fail('안전 한도 1,000묶음 도달');
        progress();
        await pause(signal);
      }
    } catch (e) {
      d.status = e instanceof HistoryError ? e.message : '메시지 처리 오류';
    } finally {
      if (signal.aborted || room() !== id) {
        d.status = room() === id ? '사용자 중단' : '채팅방 변경';
        d.complete = false;
      }
      run.busy = false;
      progress();
    }
  }

  // 입력 비교에만 정규화를 적용한다. 출력에는 수집 당시의 문자열을 사용한다.
  const clean = s => s.normalize('NFKC').replace(/[\u200b-\u200f\u2060\ufeff\ufe0f]/g,'')
    .replace(/[∕⁄]/g,'/').trim().replace(/[ \t]+/g,' ');
  const commands = s => [...new Set(s.split(/\r?\n/).map(clean).filter(Boolean))];
  // 태그 이름 전체를 비교한다. ID와 본문은 바꾸지 않고, 진단에는 종류만 센다.
  const token = /\(shortcut:([^():\s]+):([^()\r\n]+)\)/gi;
  const slashName = name => '/'+clean(name).replace(/^\/\s*/,'');
  function detect(text, keys, shortcut) {
    if(!keys.length) return;
    const s = clean(text.replace(/<\/?(?:p|div|span|strong|br)\b[^>]*>/gi,' ')
      .replace(/&nbsp;/gi,' ').replace(/&#(?:47|x2f);/gi,'/'))
      .replace(/^\s*>[^\n]*/gm,'').replace(/\x60{3}[\s\S]*?(?:\x60{3}|$)|\x60[^\x60\n]*\x60/g,' ')
      .replace(/“[^”\n]*”|"[^"\n]*"|'[^'\n]*'/g,' ').trim();
    for(const match of s.matchAll(token)) {
      const name=slashName(match[2]);
      const key=keys.find(k=>slashName(k)===name);
      if(key) return {key,kind:'marker',inline:!!s.slice(0,match.index).trim()};
    }
    if(shortcut) {
      const key=keys.find(k=>slashName(k)===slashName(s));
      if(key) return {key,kind:'field',inline:false};
    }
    // 문장 안의 독립 명령만 검사한다. URL, 경로, 닫는 태그와 긴 단어의 접두어는 제외한다.
    const plain=s.replace(token,' ').replace(/(^|\s)\/ +/g,'$1/');
    for(const m of plain.matchAll(/(?:^|[\s([{,!:;?。])[*_]*(?=\/)/g)) {
      const at=m.index+m[0].length, part=plain.slice(at);
      const key=keys.find(k=>{
        const cmd=slashName(k);
        return cmd.length>1 && part.startsWith(cmd) &&
          /^(?:[*_]+)?(?:$|[\s:!?,;)\]}。]|[.](?=\s|$))/.test(part.slice(cmd.length));
      });
      if(key) return {key,kind:'typed',inline:!!plain.slice(0,at).trim()};
    }
  }
  function inputs(raw) {
    const fields = [];
    function add(path,v,shortcut=false) {
      const text = readText(v);
      if (text.trim()) fields.push({path,text,shortcut});
    }
    function walk(x,p='',depth=0) {
      if (!x || typeof x !== 'object' || depth>5) return;
      if (Array.isArray(x)) {
        for (const item of x) walk(item,p+'[].',depth+1);
        return;
      }
      for (const name of ['rawInput','inputText','promptText','originalInput','userInput','originalText','input','content','message','text','parts'])
        if (!p.includes('[]') && x[name]!=null) add(p+name,x[name]);
      for (const name of ['shortcut','command','slashCommand','shortcutName']) {
        const v=x[name];
        if (typeof v==='string') add(p+name,v,true);
        else if (v && typeof v==='object')
          for (const k of ['command','trigger','name','shortcut','keyword','label','key','value','text'])
            if(typeof v[k]==='string') add(p+name+'.'+k,v[k],true);
      }
      if (/^(shortcut|slash_command|command)$/i.test(x.type))
        for (const k of ['trigger','name','keyword','label','key','value','text']) add(p+k,x[k],true);
      for (const k of ['metadata','input','content','message','parts']) walk(x[k],p+k+(Array.isArray(x[k])?'':'.'),depth+1);
    }
    walk(raw);
    return fields;
  }

  // 처음부터 시간순으로 모든 사용자 행을 색인해 일반 대화의 답을 잘못 가져오지 않는다.
// JoahMemory 6.0.388, foru5g-cmyk/joahmemory, joamemory.user.js
// Original liveLine + role helpers, followed by independent CrackHistory adapter.
const DiaryLivePath = (() => {
'use strict'
const msgRole=t=>String(t?.role||t?.speaker||'')
const isChat=t=>['user','assistant'].includes(msgRole(t))
function liveLine(t){const e=t.filter(isChat),n=new Map;for(const t of e)if(t.turnId)n.set(String(t.turnId),(n.get(String(t.turnId))||0)+1);const a=t=>!!t?.turnId&&n.get(String(t.turnId))===1;const s=new Map(e.filter(a).map(t=>[String(t.turnId),t]));let o=e[e.length-1];if(!a(o))return t;const r=new Set;let i=o;while(o&&a(o)&&!r.has(o)){r.add(o);i=o;o=o.parentTurnId?s.get(String(o.parentTurnId)):null}const l=t.indexOf(i);return t.filter((t,e)=>e<l||r.has(t)||!isChat(t))}

// Adapter: narrow the result to proven sibling choices. Never filter the source array.
const key=x=>typeof x==='string'?x.trim():Number.isSafeInteger(x)?String(x):''
function normalize(m,i) {
  const r=m.raw||m
  const role=String(m.role||r.role||r.speaker||'').toLowerCase()
  const bad=m.pending||m.ambiguous||m.blocked||r.quoted||r.isStreaming||r.isError||
    ['error','loading','pending','streaming'].includes(r.status)
  const refs=[m.parent,r.parentMessageId,r.replyToMessageId,r.continuationOf].map(key).filter(Boolean)
  return {i,id:key(m.id??r._id??r.id??r.messageId),role:['ai','bot','character'].includes(role)?'assistant':role==='human'?'user':role,
    turnId:key(m.turn??r.turnId),parentTurnId:key(m.parentTurn??r.parentTurnId),
    branch:key(m.branch??r.branchId),refs,bad:!!bad}
}
function unique(rows,field) {
  const map=new Map()
  for(const row of rows)if(row[field])map.set(row[field],map.has(row[field])?null:row)
  return map
}
// Input: one complete room, oldest first. Reuse the index across requests.
function prepare(rows,{complete=false}={}) {
  const all=rows.map(normalize),chat=all.filter(isChat),byId=unique(chat,'id'),byTurn=unique(chat,'turnId')
  const path=new Set(liveLine(all))
  const tail=chat.at(-1)
  // Verify each parent hop from the newest chat, stopping at missing or conflicting references.
  const verified=new Set()
  let x=tail,stop=null
  while(x&&path.has(x)&&x.id&&x.turnId&&byId.get(x.id)===x&&byTurn.get(x.turnId)===x&&!x.bad){
    verified.add(x)
    const p=byTurn.get(x.parentTurnId)
    if(p&&p.i>=x.i){verified.clear();stop='턴 순서 충돌';break}
    if(!p){stop=!x.parentTurnId?'부모 턴 없음':byTurn.has(x.parentTurnId)?'부모 턴 중복':'부모 턴을 찾지 못함';break}
    if(x.refs.some(id=>id!==p.id)){stop='메시지와 턴 참조 충돌';break}
    x=p
  }
  function resolve(requestId,optionIds){
    const review=reason=>({status:'review',selectedId:null,reason})
    const q=byId.get(key(requestId)),ids=optionIds.map(key)
    if(ids.length<2)return {status:'skip',selectedId:null,reason:'not-multiple'}
    if(!complete)return review('incomplete')
    if(!q||q.role!=='user'||!q.turnId||new Set(ids).size!==ids.length)return review('invalid-request-or-options')
    const opts=ids.map(id=>byId.get(id))
    if(opts.some(o=>!o||o.role!=='assistant'||o.i<=q.i||o.parentTurnId!==q.turnId||
      !o.turnId||byTurn.get(o.turnId)!==o||o.bad||o.refs.some(ref=>ref!==q.id)))return review('not-clear-siblings')
    let j=q.i+1
    while(j<all.length&&all[j].role==='assistant')j++
    const next=all[j]
    if(!next||next.role!=='user'||opts.some(o=>o.i>=j))return review('no-next-user-or-gap')
    if(!verified.has(next)||!verified.has(q)){
      const missing=verified.has(next)?q:next
      const skipped=x && verified.has(x) && x.i<missing.i
      return {...review('broken-path'),next:next.i+1,at:(skipped?missing:x).i+1,
        detail:skipped?'해당 메시지가 최신 경로 밖에 있음':stop||(x.bad?'오류 또는 미완성 메시지':'고유한 턴·메시지 식별 불가')}
    }
    const span=all.slice(q.i,j+1)
    if(span.some(o=>o.bad||!o.id||byId.get(o.id)!==o||!o.turnId||byTurn.get(o.turnId)!==o))return review('ambiguous-span')
    const route=span.filter(o=>verified.has(o))
    if(new Set(route.map(o=>o.branch).filter(Boolean)).size>1)return review('branch-conflict')
    const hits=opts.filter(o=>verified.has(o))
    if(hits.length!==1||route[1]!==hits[0])return review('no-unique-choice')
    return {status:'selected',reason:'live-turn-path',selectedId:hits[0].id,
      nextUserId:next.id,route:route.map(o=>o.id)}
  }
  function forRequest(u,manual){
    if(u.block||manual)return {status:'skip',selectedId:null,reason:manual?'manual':'blocked'}
    return resolve(u.m.id,u.options.map(c=>c.a.id))
  }
  return Object.freeze({resolve,forRequest})
}
function fromRun(run){
  const d=run.d||{}
  return prepare(run.rows.slice().reverse(),{complete:d.complete===true&&!d.conflicts&&!d.noId})
}
return Object.freeze({liveLine,prepare,fromRun})
})()
;
  function pathText(p) {
    const why={
      incomplete:'전체 조회 또는 기록 검증 미완료',blocked:'요청 연결 충돌',
      'invalid-request-or-options':'요청 턴 또는 후보 식별 불가',
      'not-clear-siblings':'같은 요청을 가리키는 고유한 후보인지 확인 불가',
      'no-next-user-or-gap':'다음 사용자 입력이 없거나 후보 구간이 불연속',
      'broken-path':'최신 대화에서 다음 입력과 요청까지 턴 참조가 이어지지 않음',
      'ambiguous-span':'구간 안에 중복·누락·오류가 있음',
      'branch-conflict':'경로의 분기 정보 충돌','no-unique-choice':'경로에서 한 후보를 특정할 수 없음'
    };
    return '후보 #'+p.options.join(', #')+' · '+(p.reason==='manual'?'직접 선택 #'+p.choice:
      p.status==='selected'?'대화 경로로 #'+p.choice+' 선택 · 요청부터 다음 사용자 입력까지 #'+p.route.join(' → #'):
      '자동 선택 보류 · '+(why[p.reason]||p.reason)+(p.at?' · 다음 입력 #'+p.next+' · 경로 확인 불가 #'+p.at+' ('+p.detail+')':''));
  }
  function analyze(run,keys,forced,retained) {
    const rows = run.rows.slice().reverse();
    const stats = run.d.diary = {registered:keys.length,requests:0,linked:0,unlinked:0,
      fields:{},hits:{},methods:{},reasons:{},slashUsers:0,shortcutUsers:0,explicitParents:0,
      markerUsers:0,formats:{},inline:0,turnMatches:0,sameTurn:0,ambiguous:0};
    const count = (obj,key) => obj[key]=(obj[key]||0)+1;
    const users = new Map(), index = new Map(), results = [];
    const tags = (prefix,...ids) => ids.filter(v=>typeof v==='string' && v || Number.isSafeInteger(v)).map(v=>prefix+v);
    rows.forEach((m,i)=>{
      m.number=i+1+(run.offset||0);
      if (m.role!=='user') return;
      const u={m, candidates:[], fields:inputs(m.raw)};
      users.set(m,u);
      for (const k of [...tags('m',m.id,m.raw.id,m.raw.messageId),...tags('t',m.turn),...tags('g',m.group)]) {
        if(!index.has(k)) index.set(k,new Set());
        index.get(k).add(u);
      }
      for(const path of new Set(u.fields.map(f=>f.path))) count(stats.fields,path);
      const marker=u.fields.some(f=>/\(shortcut:[^():\s]+:[^()\r\n]+\)/i.test(f.text));
      if(marker) stats.markerUsers++;
      const shortcut=marker || u.fields.some(f=>f.shortcut);
      const slash=u.fields.some(f=>/[\/／∕⁄]/.test(f.text));
      if(shortcut) stats.shortcutUsers++;
      if(slash) stats.slashUsers++;
      u.possible=shortcut || slash;
      // A received command is usable only for its original request ID.
      const saved=retained?.get(m.id);
      for (const f of u.fields) {
        const hit=detect(f.text,keys,f.shortcut)||(saved&&detect(f.text,[saved],f.shortcut));
        if (!hit) continue;
        u.hit={...f,...hit};
        count(stats.formats,hit.kind);
        if(hit.inline) stats.inline++;
        results.push(u);
        count(stats.hits,f.path);
        break;
      }
    });
    if(forced) for(const u of users.values()) if(forced.has(u.m.id)&&!u.hit) results.push(u);
    const lookup = ids => new Set(ids.flatMap(id=>[...(index.get(id)||[])]));
    let adjacent;
    rows.forEach((a,i)=>{
      if(a.role!=='ai') adjacent=users.get(a);
      if(a.role!=='ai') return;
      const x=a.raw;
      const parents=[...tags('m',x.parentMessageId,x.replyToMessageId),...tags('t',x.parentTurnId)];
      const shared=[...tags('g',a.group),...tags('t',a.turn)];
      if(parents.length) stats.explicitParents++;
      if(lookup(tags('t',x.parentTurnId)).size) stats.turnMatches++;
      if(lookup(tags('t',a.turn)).size) stats.sameTurn++;
      // 명시적인 이어쓰기와 인용·재생성을 새 첫 응답으로 올리지 않는다.
      if(x.continuationOf || x.regenerated || x.quoted || x.isError ||
         (x.parentMessageId && x.replyToMessageId && x.parentMessageId!==x.replyToMessageId)) {
        if(adjacent) adjacent.miss='이어쓰기·재생성·인용 또는 충돌';
        adjacent=undefined;
        return;
      }
      let matches=lookup(parents), method='직접 참조', rank=3;
      if(!parents.length) {
        matches=lookup(shared);
        method='같은 묶음·턴';
        rank=2;
        if(!matches.size) {
          method='인접 순서 추정';
          rank=1;
          if(adjacent) matches.add(adjacent);
        }
      }
      if(rank>1 && !matches.has(adjacent)) adjacent=undefined;
      if(!matches.size && parents.length) {
        const prev=users.get(rows[i-1]);
        if(prev) prev.miss='다른 요청 참조';
      }
      for(const u of matches) {
        if(matches.size>1) { u.block='요청 후보 여러 개'; continue; }
        if(u.m.number>=a.number) { u.miss='응답 순서 불일치'; continue; }
        if(u.m.branch && a.branch && u.m.branch!==a.branch) { u.miss='분기 불일치'; continue; }
        u.candidates.push({a,method,rank});
      }
    });
    const pathStats=run.d.livePath={multiple:0,selected:0,manual:0,unresolved:0,
      userTurns:0,userParents:0,aiTurns:0,aiParents:0,reasons:{},cases:[]};
    for(const m of rows) if(m.role==='user'||m.role==='ai'){
      if(m.turn) pathStats[m.role+'Turns']++;
      if(m.raw.parentTurnId) pathStats[m.role+'Parents']++;
    }
    let pathIndex,byId;
    for(const u of results) {
      const best=u.candidates.reduce((n,c)=>Math.max(n,c.rank),0);
      u.options=u.candidates.filter(c=>c.rank===best);
      const manual=u.options.find(c=>c.a===run.choices?.get(u.m));
      let auto;
      if(u.options.length>1) {
        stats.ambiguous++;
        pathStats.multiple++;
        pathIndex??=DiaryLivePath.prepare(rows,{complete:run.d.complete===true &&
          !run.d.noId && !run.d.conflicts && !run.d.reversedTime && !run.d.cursorPresent});
        byId??=new Map(rows.map(m=>[m.id,m]));
        const decision=pathIndex.forRequest(u,manual);
        if(decision.status==='selected') auto=u.options.find(c=>c.a.id===decision.selectedId);
        const route=manual?pathIndex.forRequest(u,null):decision;
        if(route.selectedId && route.selectedId===(manual||auto)?.a.id)
          u.route=route.route.map(id=>byId.get(id));
        const p=u.path={request:u.m.number,options:u.options.map(c=>c.a.number),
          status:decision.status,reason:decision.reason,choice:(manual||auto)?.a.number??null,
          ...(decision.at?{at:decision.at,next:decision.next,detail:decision.detail}:{}),
          route:u.route?.map(m=>m.number)||[]};
        pathStats[manual?'manual':auto?'selected':'unresolved']++;
        count(pathStats.reasons,p.reason);
        pathStats.cases.push(p);
      }
      const pair=manual ? {...manual,method:'직접 선택'} : auto ? {...auto,method:'대화 경로'} : u.options[0];
      u.reason=u.block || (!manual && !auto && u.options.length>1 ? '응답 후보 여러 개' :
        !pair ? u.miss || '연결 근거 없음' : pair.a.pending ? '생성 중·오류' :
        !pair.a.text.trim() ? '응답 본문 없음' : '');
      if(u.reason) count(stats.reasons,u.reason);
      else { u.pair=pair; stats.linked++; count(stats.methods,pair.method); }
    }
    stats.requests=results.length;
    stats.unlinked=stats.requests-stats.linked;
    run.users=users;
    run.results=results;
    run.unmatched=[...users.values()].filter(u=>u.possible && !u.hit);
    stats.unmatchedHints=run.unmatched.length;
    analyzeContinuations(run,rows);
  }
  // 요청에 대한 직접 응답과 직전 AI를 참조하는 후속 응답은 서로 다른 관계다.
  const stopNames={
    end:'기록 끝',user:'다음 사용자 입력',branch:'분기 변경','other-start':'다른 요청의 시작',
    'invalid-start':'시작 응답을 확인할 수 없음',pending:'생성 중',regenerated:'재생성 표시',
    duplicate:'중복 식별자',empty:'빈 응답',barrier:'인용·오류 또는 참조 충돌',
    competing:'같은 조각을 가리키는 응답이 여럿', 'other-reference':'다른 메시지 참조'
  };
  function stopText(link){
    return link.stoppedAt?.sameParent?'같은 부모를 참조하는 별개 응답':stopNames[link.reason]||link.reason;
  }
  function summarizeLink(link){
    if(!link) return '미판정 · 갱신 필요';
    const labels=[];
    if(link.path?.status==='selected') labels.push('경로 선택 #'+link.path.choice);
    if(link.path?.reason==='manual') labels.push('직접 선택 #'+link.path.choice);
    if(link.provisional) labels.push('첫 응답 확인 필요 · 첫 후보 임시 표시');
    if(link.parts.length>1 && !link.provisional) labels.push('연결됨 '+link.parts.length+'조각');
    if(link.candidates.length) labels.push('확인 필요 '+link.candidates.length+'개');
    else if(!link.provisional && (link.uncertain||link.earlier?.length||link.reason==='branch')) labels.push('확인 필요');
    return labels.join(' · ')||'단일 응답';
  }
  function relationStats(rows) {
    const tally={fields:{},adjacentAI:0,adjacentWithoutRefs:0,previousAI:0,previousUser:0,
      sameParent:0,sharedTurn:0,sharedGroup:0,branchChange:0};
    const fields=['turnId','parentTurnId','parentMessageId','replyToMessageId','continuationOf',
      'branchId','messageGroupId','groupId','regenerated','isContinuallyGeneratable'];
    for(const k of fields) tally.fields[k]=0;
    rows.forEach((m,i)=>{
      if(m.role!=='ai') return;
      const x=m.raw,p=rows[i-1];
      for(const k of fields) if(x[k]!=null && x[k]!=='') tally.fields[k]++;
      if(!p) return;
      const refs=[x.parentMessageId,x.replyToMessageId,x.continuationOf].filter(v=>v!=null && v!=='').map(String);
      const turn=String(x.parentTurnId??'');
      const points=!!((p.id&&refs.includes(p.id))||(turn&&turn===String(p.turn??'')));
      if(p.role==='user' && points) tally.previousUser++;
      if(p.role!=='ai') return;
      tally.adjacentAI++;
      if(points) tally.previousAI++;
      if(!refs.length && !turn) tally.adjacentWithoutRefs++;
      if((turn && turn===String(p.raw.parentTurnId??'')) ||
        refs.some(id=>[p.raw.parentMessageId,p.raw.replyToMessageId].some(k=>String(k??'')===id))) tally.sameParent++;
      if(m.turn && m.turn===p.turn) tally.sharedTurn++;
      if(m.group && m.group===p.group) tally.sharedGroup++;
      if(m.branch && p.branch && m.branch!==p.branch) tally.branchChange++;
    });
    return tally;
  }
// 4-3. Pure display projection for DiaryContinuation v2. UTF-16 offsets.
const DiarySeams = (() => {
  'use strict'
  const label = /^(INFO|TEXT)\r?\n/
  const box = /^\s*[│┃║┌└┐┘╔╚╭╰─━═]/
  const fence = /^ {0,3}(`{3,}|~{3,})(.*)$/
  function scan(open, text) {
    for (const line of text.split(/\r?\n/)) {
      const m = fence.exec(line)
      if (!m) continue
      if (!open) open = m[1]
      else if (m[1].startsWith(open) && !m[2].trim()) open = ''
    }
    return open
  }

  // A UI label can be outside the code payload. A literal line in content is not sufficient.
  function wrapperEvidence(raw,text) {
    const m=label.exec(text),block=raw?.blocks?.[0],code=raw?.code?.[0]
    return !!(m && block?.tag==='DIV' && typeof code==='string' && code.trim() &&
      typeof block.text==='string' && block.text.startsWith(m[0]) &&
      block.text.slice(m[0].length).trimEnd()===code.trimEnd() && text.startsWith(block.text))
  }
  const structural=/^(?: {4}|\t| {0,3}(?:#{1,6}\s|>|[-+*]\s|\d+[.)]\s|[-=*_~.]{3}|[|｜]|<\/?[a-zA-Z]|!\[))/
  function overlap(left,body) {
    const tail=left.trimStart(), first=body.trimStart().split(/\r?\n/,1)[0]
    if(/^(?:[-*_~#=]{3,}|\s*$)/.test(tail) || !tail || /\s$/.test(tail) || !first.startsWith(tail) || !/^[ \t]*\S/.test(body) ||
       structural.test(left)||structural.test(body)||box.test(left)||/[|｜]/.test(tail)||
       /[.!?。！？…:："'”’)\]」』]$/.test(tail) || /^[ \t]*[|｜]/.test(first.slice(tail.length))) return false
    const checklist=/^\[[ xX✔✓]\] [a-zA-Z]{4,}$/.test(tail)
    return (checklist || ((tail.match(/[\p{L}\p{N}]/gu)||[]).length>=5 && /\s/u.test(tail))) &&
      /^[ \t]+\S/.test(first.slice(tail.length))
  }
  // Text-only evidence requires both sides to form a very specific continuation.
  function paired(left,body) {
    return (/[─━═]{3,}[┐┓╗╮]$/.test(left)&&/^[│┃║][^\n]*[│┃║][ \t]*\r?\n[└┗╚╰]/.test(body)) ||
      (/[가-힣]$/.test(left)&&/^(?:었|겠|였)(?:지|다|어|네)[,.!?]/.test(body)) ||
      (/[가-힣]$/.test(left)&&/^[.!?][)」』](?:\r?\n|$)/.test(body))
  }
  function spacing(left,right,context) {
    if(/[가-힣]$/.test(left) && /^(?:었(?:다|지|어|고|던|네|지만|는데|을)|겠(?:다|지|어|네|지만)|였(?:다|지|어|고|던)|습니다|습니까|거든요|잖아|니까|는데요|네요)(?=$|[\s,.!?…’”」)])/u.test(right)) return ''
    if(/(?:있는|없는|했는|하는|되는|같은|어떤|했을|있을|없을)$/.test(left) && /^지(?:도|는|를|가)?(?:\s|$|[,.!?])/.test(right)) return ''
    const a=left.match(/[가-힣A-Za-z]+$/)?.[0],b=right.match(/^[가-힣A-Za-z]+/)?.[0]
    if(a && b && a.length+b.length>=3 && a.length+b.length<=30){
      const words=context.split(/[^\p{L}\p{N}]+/u)
      if(words.includes(a+b)&&!context.includes(a+' '+b)) return ''
    }
    if(/(?:^|\s)(?:한|할|하는|했던|되는|될|싶은|없는|있는)$/.test(left) &&
       /^(?:거|것|수|때|줄|듯|만큼)(?=[\s,.!?]|$)/.test(right)) return ' '
    if(/[a-zA-Z]{3}$/.test(left)&&/^(?:a|an|the|my|your|his|her|their|our|its|of|in|on|to|and|with|for|from|at|by)\s/i.test(right)) return ' '
    return null
  }
  function project(link) {
    if(!link || link.provisional || link.parts.length<2) return null
    const {parts,edges}=link, text=parts.map(p=>p.text).join('\n')
    return format({parts,edges,text},{
      reader:true,
      isWrapper(p,edge){return p.wrapper===true || wrapperEvidence(p.raw,p.text)},
      decide({left,right}){return spacing(left,right,text)}
    })
  }
  function format(result, {reader=false, isWrapper = () => false, decide = () => null} = {}) {
    const {parts,edges} = result
    const fallback = reason => ({text:result.text, applied:false, review:true, reason, seams:[], spans:[]})
    if (!Array.isArray(parts) || !parts.length || !Array.isArray(edges) ||
        parts.some(p=>!p || !p.id || typeof p.text!=='string' || !p.text.trim()) ||
        new Set(parts.map(p=>p.id)).size!==parts.length ||
        parts.map(p=>p.text).join('\n')!==result.text) return fallback('input-mismatch')
    if (parts.some((p,i)=>i && !(edges[i-1]?.confirmed===true &&
        edges[i-1].from===parts[i-1].id && edges[i-1].to===p.id))) return fallback('unconfirmed')
    let text = '', open = ''
    const seams = [], spans = []
    for (let i=0;i<parts.length;i++) {
      const p=parts[i], raw=p.text
      let skip=0, sep=''
      if (i) {
        const prev=parts[i-1], edge=edges[i-1]
        const left=text.split(/\r?\n/).at(-1), tail=left.trim()
        const m=label.exec(raw)
        const body=m ? raw.slice(m[0].length) : raw
        const first=body.split(/\r?\n/,1)[0].trimStart()
        const repeat=tail.length>=4 && first.startsWith(tail) && first.length>tail.length &&
          /[\p{L}\p{N}]/u.test(tail) && !/[.!?。！？…]$/u.test(tail) &&
          !box.test(left) && !/^\s*(?:#|>|[-+*] |\d+[.)] )/.test(left)
        const framed=box.test(left) && box.test(body)
        const exact=reader && edge.repeat===true && overlap(left,body)
        const proven=!!m && isWrapper(p,edge,m[1])===true
        const wrapper=!!m && body.trim()!=='' && (proven || exact || (reader && edge.displayLabel && paired(left,body)))
        let reason='unclear', review=true
        sep='\n'
        const indented=/^(?: {4}|\t)/.test(left)
        const prose=indented && wrapper && /[가-힣]$/.test(left) &&
          (/^[.!?][)」』]/.test(body) || (proven && /^(?:거|것|수|때)[ ,.!?]/.test(body)))
        if (open || (reader && ((indented&&!prose)||/^(?: {4}|\t)/.test(body))) || fence.test(left) || fence.test(body.split(/\r?\n/,1)[0])) reason='code'
        else if (m && !wrapper) reason='possible-label'
        else {
          if (wrapper) skip=m[0].length
          if (reader && (/\n$/.test(text) || /^\r?\n/.test(body))) {
            sep='';reason='existing-break';review=false
          } else if (framed || box.test(left) || box.test(body)) {
            reason='decoration'; review=false
          } else if (exact || (!reader && repeat && wrapper && edge.repeat===true && left.endsWith(tail) &&
                     (tail.match(/[\p{L}\p{N}]/gu)||[]).length>=5 &&
                     /^[ \t]*\S/.test(body) && !/^\s*[|｜]/.test(first.slice(tail.length)))) {
            skip+=body.length-body.trimStart().length+tail.length
            sep='';reason='repeated-prefix';review=false
          } else if (repeat || edge.repeat) reason='possible-repeat'
          else if (/\n$/.test(text) || /^\r?\n/.test(body)) {
            sep='';reason='existing-break';review=false
          } else if (reader && (structural.test(body)||(!prose&&structural.test(left))||/ {2,}$/.test(left)||/[|｜]/.test(left))) {
            reason='structure';review=false
          } else if (reader && proven && /[가-힣]$/.test(left) &&
                     /^ {1,3}(?:뒤에|앞에|옆에|속에|안에|위에|아래에)\s/.test(body)) {
            skip+=body.length-body.trimStart().length
            sep=' ';reason='space';review=false
          } else if (/^[,.;:!?，。！？、)\]」』]/.test(body) && !/\s$/.test(text) && !/^[-.]{3}/.test(body)) {
            sep='';reason='punctuation';review=false
          } else if (/[ \t]$/.test(text)) {
            sep='';reason='existing-space';review=false
          } else if (reader && /(?:^|\s)P\.S\.$/i.test(left) && /^[A-Za-z가-힣]/.test(body)) {
            sep=' ';reason='space';review=false
          } else if (/[.!?。！？]$/.test(tail) && !/^\d/.test(body)) {
            reason='paragraph';review=false
          }
          if (review && !repeat && !edge.repeat) {
            const choice=decide({from:prev.id,to:p.id,left,right:body,edge})
            if (['',' ','\n','\n\n'].includes(choice)) {
              sep=choice;reason=reader?(choice?'space':'word'):'explicit';review=false
            }
          }
        }
        seams.push({from:prev.id,to:p.id,reason,review,skip,sep,label:skip && wrapper?m[1]:'',at:text.length})
      }
      text+=sep
      const start=text.length, kept=raw.slice(skip)
      text+=kept
      spans.push({id:p.id,start,end:text.length,sourceStart:skip,sourceEnd:raw.length})
      open=scan(open,kept)
    }
    return {text,applied:text!==result.text,review:!!result.uncertain || result.status==='review' || seams.some(x=>x.review),seams,spans}
  }
  return Object.freeze({format,project,wrapperEvidence})
})()
;
  function packLink(result,byId,provisional=false,earlier=[]) {
    if(!result) return null;
    const {status,reason,uncertain,edges,stoppedAt,segments}=result;
    const save=p=>({...p,...(DiarySeams.wrapperEvidence(byId.get(p.id).raw,p.text)?{wrapper:true}:{}),number:byId.get(p.id).number,raw:sourceMessage(byId.get(p.id)).raw});
    return {version:2,status,reason,uncertain,edges,stoppedAt,segments,provisional,
      earlier:earlier.map(sourceMessage),parts:result.parts.map(save),candidates:result.candidates.map(save)};
  }
  function countLink(diag,link,request,method){
      const earlier=link.earlier||[],start=link.parts[0],linked=!link.provisional&&method!=null;
      if(earlier.length) diag.earlier++;
      if(linked && link.parts.length>1) {diag.linked++;diag.extraParts+=link.parts.length-1;}
      if(link.uncertain||link.provisional||link.earlier.length||link.reason==='branch') diag.review++;
      diag.candidates+=link.candidates.length;
      const why=link.stoppedAt?.sameParent?'same-parent':link.reason;
      diag.stops[why]=(diag.stops[why]||0)+1;
      if(link.provisional||link.uncertain||link.earlier.length||link.parts.length>1||why==='branch') {
        diag.cases.push({request:request,start:start.number,method:method||'미확정',
          earlier:link.earlier.map(p=>p.number),parts:link.parts.map(p=>p.number),
          candidates:link.candidates.map(p=>p.number),stop:why,edges:link.edges.map(e=>({
            proof:e.proof,linked:!link.provisional&&e.confirmed,sameGroup:e.sameGroup,sameTurn:e.sameTurn
          }))});
      }
      for(const edge of link.edges) if(edge.confirmed && linked)
        for(const k of edge.proof) diag.proof[k]=(diag.proof[k]||0)+1;
  }
  function analyzeContinuations(run,rows) {
    const diag=run.d.continuation={...relationStats(rows),complete:run.d.complete===true,
      seams:[],linked:0,extraParts:0,review:0,candidates:0,uncertainStart:0,missingStart:0,earlier:0,stops:{},proof:{},cases:[]};
    if(!diag.complete) return;
    const byId=new Map(rows.map(m=>[m.id,m]));
    // 겹치는 첫 응답 후보를 확정하지 않는다. 첫 후보부터 확인용 사본만 만든다.
    const starts=run.results.map(u=>{
      const tentative=!u.pair && !u.block && u.options.length>1 && u.options[0].a.id;
      const a=u.pair?.a || (tentative?u.options[0].a:null);
      if(!a || a.pending || !a.id || !a.text.trim()) return {};
      return {pair:{a}};
    });
    const links=DiaryContinuation.fromRun({rows:run.rows,results:starts});
    run.results.forEach((u,i)=>{
      const start=starts[i].pair?.a;
      if(!start){diag.missingStart++;return;}
      // 첫 매칭이 연속 구간의 맨 뒤라면 자동으로 앞글을 합치지 않고 비교 대상으로 둔다.
      const earlier=[];
      for(let j=start.number-2;!u.route && j>=u.m.number;j--){
        const m=rows[j-(run.offset||0)];
        if(m.role!=='ai'||m.pending||m.raw.quoted||m.raw.regenerated||m.raw.isError||
          (m.branch&&start.branch&&m.branch!==start.branch)||links.has(m.id)) break;
        if(!u.candidates.some(c=>c.a===m)) break;
        earlier.push(m);
      }
      const resolved=u.route?DiaryContinuation.batch(u.route,[start.id]).get(start.id):links.get(start.id);
      const link=u.link=packLink(resolved,byId,!u.pair,earlier.reverse());
      if(!link) return;
      if(u.path) {
        link.path=u.path;
        u.firstOptions=u.options.map(c=>sourceMessage(c.a));
      }
      if(!u.pair) {
        diag.uncertainStart++;
      }
      const display=DiarySeams.project(link);
      if(display) for(const [j,cut] of display.seams.entries())
        diag.seams.push({from:link.parts[j].number,to:link.parts[j+1].number,
          reason:cut.reason,review:cut.review,skip:cut.skip,separator:cut.sep,label:cut.label});
      countLink(diag,link,u.m.number,u.pair?.method);
    });
  }


  // 원문과 연결은 방 단위로 교체한다. 분석 결과와 개인 편집은 별도 저장소에 둔다.
  const DB_NAME='CrackHistory.library', DB_VERSION=1;
  function openLibrary() {
    if(trial)throw Error('test storage only');
    return new Promise((resolve,reject)=>{
      const req=indexedDB.open(DB_NAME,DB_VERSION);
      let blocked=false;
      req.onupgradeneeded=()=>{
        const db=req.result;
        for(const name of ['rooms','choices','analysis','edits','authors','reading']) {
          if(!db.objectStoreNames.contains(name)) db.createObjectStore(name);
        }
      };
      req.onblocked=()=>{blocked=true;reject(new Error('blocked'));};
      req.onerror=()=>reject(req.error);
      req.onsuccess=()=>{
        const db=req.result;
        db.onversionchange=()=>db.close();
        if(blocked) db.close(); else resolve(db);
      };
    });
  }
  async function library(id,change){
    if(trial){
      if(trial.done||id!==trial.room)throw Error('inactive');
      const clone=x=>JSON.parse(JSON.stringify(x));
      if(change)trial.store={...trial.store,...clone(change(clone(trial.store)))};
      return clone(trial.store);
    }
    const db=await openLibrary();
    try{
      return await new Promise((resolve,reject)=>{
        const names=['rooms','choices','reading','analysis','edits'];
        const tx=db.transaction(change?[...names,'authors']:names,change?'readwrite':'readonly');
        const reads=names.map(k=>tx.objectStore(k).get(id));
        let result,failure;
        tx.oncomplete=()=>resolve(result);
        tx.onabort=()=>reject(failure||tx.error||new Error('abort'));
        reads.at(-1).onsuccess=()=>{
          try{
            const [book,picks=[],position,catalog,edits={}]=reads.map(r=>r.result);
            if(book&&(book.schema!==1||book.id!==id||!Array.isArray(book.entries)))throw Error('schema');
            if(catalog&&(!catalog.groups||catalog.format>INDEX_FORMAT||!Array.isArray(catalog.issues)))throw Error('schema');
            result={book,picks,position,catalog,edits};
            if(change){
              Vault.current();
              const update=change(result);
              if(update.edits)Vault.note(tx,id,edits,update.edits);
              for(const [i,k] of ['book','picks','position','catalog','edits'].entries()){
                if(update[k]!==undefined){
                  const req=tx.objectStore(names[i]).put(update[k],id);
                  req.onerror=()=>{failure=req.error};
                }
              }
              result={...result,...update};
            }
          }catch(e){failure=e;tx.abort()}
        };
      });
    }finally{db.close()}
  }
  function verifyRevision(s,stored){
    if(s.id!==room()||session!==s||stored.book?.revision!==s.book?.revision||
      stored.catalog?.serial!==s.catalog?.serial||stored.catalog?.format!==s.catalog?.format||
      (stored.edits.version||0)!==(s.edits?.version||0))throw Error('stale');
  }
  function installIndex(s,{catalog,edits,position}){
    s.catalog=catalog;s.edits=edits;
    if(position)s.position=position;
    s.titles=Object.fromEntries(Object.entries(edits).filter(([,v])=>v?.title).map(([id,v])=>[id,v.title]));
  }
  function showIssues(s){
    const issues=s.catalog?.issues||[],box=btn('editIssues');
    box.hidden=!issues.length;
    box.replaceChildren();
    if(!issues.length)return;
    line(box,'summary','이전 편집 정보 확인 · '+issues.length+'건');
    for(const issue of issues){
      line(box,'p',issue.kind==='merge'?'합치기 또는 분리 때 적용을 보류한 항목 · '+issue.fields.map(f=>({title:'제목',author:'작성자',excluded:'목록 제외'}[f])).join(', '):'같은 일기인지 불확실해 이전 값을 보관했습니다.');
      for(const id of issue.ids){
        const x=s.edits[id]||{};
        line(box,'div',[id,x.title,x.author,x.favorite?'즐겨찾기':'',x.excluded?'목록 제외':''].filter(Boolean).join(' · '));
      }
    }
  }
  function saveTitle(value){
    const s=session,item=s.units?.[s.index];
    if(!item?.uid||room()!==s.id||!s.catalog||s.stale)return;
    const uid=item.uid;
    s.titles={...s.titles,[uid]:value};
    s.writing++;
    commitList(s);
    btn('listNotice').textContent='제목 저장 중…';
    savedStatus();
    s.queue=s.queue.then(async()=>{
      const update={...s.edits,[uid]:{...s.edits[uid],title:value},version:(s.edits.version||0)+1};
      try{
        await library(s.id,stored=>{verifyRevision(s,stored);return {edits:update}});
        s.edits=update;
        s.titles[uid]=value;
        if(session===s&&item===s.units[s.index]&&s.writing===1){
          btn('listTitle').value=value;
          btn('listNotice').textContent=value?'제목 저장됨':'기본 제목 적용됨';
        }
      }catch(e){
        s.titles[uid]=s.edits[uid]?.title||'';
        s.stale=e.message==='stale';
        s.error='제목 저장 실패 · '+storageError(e);
        if(session===s){commitList(s);btn('listNotice').textContent=s.error}
      }finally{
        s.writing--;
        if(session===s)savedStatus();
      }
    });
  }
  function anchorAt(item){
    const node=btn('rText'),text=item.piece?.body;
    if(!text||node.textContent!==text||node.firstChild?.nodeType!==3||!page.clientHeight)return;
    const lines=paragraphs(text),range=document.createRange();
    const top=page.getBoundingClientRect().top;
    let lo=0,hi=lines.length;
    while(lo<hi){
      const i=(lo+hi)>>1;
      range.setStart(node.firstChild,lines[i].start);range.collapse(true);
      if(range.getBoundingClientRect().top<=top+4)lo=i+1;else hi=i;
    }
    return lines[Math.max(0,lo-1)]?.key;
  }
  function seekParagraph(item,key){
    const node=btn('rText'),text=item.piece?.body;
    if(!text||node.textContent!==text||node.firstChild?.nodeType!==3||!page.clientHeight)return;
    const match=paragraphs(text).find(p=>p.key===key);
    if(!match)return;
    const range=document.createRange();
    range.setStart(node.firstChild,match.start);range.collapse(true);
    page.scrollTop+=range.getBoundingClientRect().top-page.getBoundingClientRect().top;
    track();
  }


  // 원본 대화 전체, 로그인 정보, 임의의 사용자 프로필은 복제하지 않는다.
// standalone offline module · DiaryBody
const DiaryBody = (()=>{
'use strict';
// detect.mjs
const {valid,split,validateRules,parseShortcut}=(()=>{
const valid = x => typeof x==='string' && !!x.trim()

function split(original) {
  const whole = () => [{id:'1',start:0,end:original.length,writer:null}]
  if (/<(?:pre|code|blockquote|svg|figure|table|details)\b/i.test(original)) return whole()
  const sections=[]
  let fence
  for (const m of original.matchAll(/[^\r\n]*(?:\r\n|\r|\n|$)/g)) {
    const line=m[0].replace(/[\r\n]+$/,'')
    const marker=/^ {0,3}(\x60{3,}|~{3,})(.*)$/.exec(line)
    if (fence) {
      if (marker && marker[1].startsWith(fence) && !marker[2].trim()) fence=null
      continue
    }
    if (marker) { fence=marker[1]; continue }
    const h=/^ {0,3}(#{1,6})[ \t]+(.+)$/.exec(line)
    if (!h) continue
    const title=h[2].trim()
    const diary=/^(?:([\p{L}\p{N}_-]{1,30})의 )?일기$/u.exec(title)
    if (!diary && !['상태창','유저 정보','상황 묘사'].includes(title)) return whole()
    if (sections.length && sections[0].level!==h[1]) return whole()
    sections.push({at:m.index,start:m.index+m[0].length,level:h[1],diary})
  }
  if (fence || !sections.length || original.slice(0,sections[0].at).trim()) return whole()
  const parts=[]
  let after=false
  for (const [i,s] of sections.entries()) {
    const end=sections[i+1]?.at ?? original.length
    if (!original.slice(s.start,end).trim()) return whole()
    if (!s.diary) { if (parts.length) after=true; continue }
    if (after) return whole()
    parts.push({id:String(parts.length+1),start:s.start,end,writer:s.diary[1]??null})
  }
  return parts.length ? parts : whole()
}

function validateRules(rules) {
  for (const k of ['local','common','disabled']) {
    const list=rules[k]
    if (list!==undefined && (!Array.isArray(list) || !list.every(valid))) throw Error('invalid-rules')
  }
}

// Only the first token (or registered phrase) is a command. Never spell-correct
// it or search for it in a quotation. The suffix is optional, untrusted context.
function parseShortcut(text,rules,quoted=false){
  validateRules(rules)
  if(quoted||!valid(text))return null
  const input=text.trim()
  const known=[...new Set([...(rules.common??[]),...(rules.local??[]),...(rules.disabled??[])])]
    .sort((a,b)=>b.length-a.length)
  const command=known.find(k=>input===k||input.startsWith(k)&&/\s/u.test(input[k.length]))
  if(!command||rules.disabled?.includes(command))return null
  const tail=input.slice(command.length).trim()
  if(/^(?:라고|라는|이라고|이라는|란|이란)\s*(?:명령|단축|말|표현|문구|커맨드|적|입력|써|썼|했)/u.test(tail))return null
  const requested=tail.split(/[,，、]/u).map(x=>x.trim()).filter(Boolean)
  return {command,tail,requested}
}


return {valid,split,validateRules,parseShortcut};
})();
// translations10.mjs
const {linkTranslations10}=(()=>{
// A second pass only for balanced regions missed by the row recognizer.
// All offsets refer to original UTF-16 text. Comparison-only cleanup never
// supplies a coordinate. A broken region cannot consume the next paragraph.
function linkTranslations10(text,nodes,spans,pairs){
  const stop=/[.!?…]["'”’»*_~]*\s*$/u
  const note=/^(?:참고|주석|설명|예시|주의|역주|각주|해설|메모)\s*[:：]/u
  const raw=n=>text.slice(n.start,n.end)
  const visible=n=>raw(n.inset??n)
  const eligible=n=>n&&!n.cells&&!n.drawing&&!n.line&&!n.metadata&&!n.ornament10&&
    (n.inset&&/[a-z가-힣]/iu.test(visible(n))||
    /^(?:prose|field|heading|subheading|checklist|text-art|list-item)$/.test(n.kind))
  const adjacent=(i,j)=>i>=0&&j<nodes.length&&eligible(nodes[i])&&eligible(nodes[j])&&!!nodes[i].inset===!!nodes[j].inset&&
    /^\r?\n$/.test(text.slice(nodes[i].end,nodes[j].start))&&
    spans.some(s=>s.start<=nodes[i].start&&nodes[j].end<=s.end)
  let owner=-1,through=-1
  for(let i=0;i<nodes.length;i++){
    const n=nodes[i]
    if(!eligible(n)||!/[（(]/u.test(raw(n)))continue
    for(const start of raw(n).matchAll(/[（(]/gu)){
      const left=n.start+start.index
      if(left<through||n.links?.some(id=>pairs[id-1]?.translation.start===left))continue
      let index=i,source=n.start
      if(owner>=0&&nodes[owner].translationEnd===n.end)source=through
      // Previous complete links on the same line must remain independent.
      for(const id of n.links??[]){
        const used=pairs[id-1]?.translation
        if(used&&used.end<=left)source=Math.max(source,used.end)
      }
      if(!text.slice(Math.max(source,n.inset?.start??n.start),left).trim()){
        if(source!==n.start||!adjacent(i-1,i))continue
        source=nodes[--index].start
      }
      const before=n.inset&&index<i?visible(nodes[index]):text.slice(source,left)
      if(!stop.test(before)||!/[a-z]{2}/i.test(before))continue
      // Allow a gloss or proper name in parentheses inside the English.
      if(/[가-힣]/.test(before.replace(/[（(][^()（）\r\n]+[)）]/gu,'')))continue
      if(nodes[index].pair&&!nodes[index].links)continue
      // Attach only unfinished English fragments from preceding lines.
      if(source===nodes[index].start){
        while(adjacent(index-1,index)){
          const prev=nodes[index-1]
          if(prev.kind!=='prose'&&!prev.inset||prev.language!=='en'||prev.pair||prev.end<=through||
             stop.test(visible(prev))||/[:：]\s*$/.test(visible(prev))||/^\s*[-•*]\s/.test(visible(nodes[index])))break
          source=prev.start;index--
        }
      }
      let endRow=i,right=-1
      const stack=[]
      scan:for(;endRow<nodes.length;endRow++){
        if(endRow>i&&(!adjacent(endRow-1,endRow)||nodes[endRow].role))break
        const row=nodes[endRow]
        for(let at=endRow===i?left:row.start;at<row.end;at++){
          const mark=text[at]
          if(mark==='('||mark==='（')stack.push(mark==='('?')':'）')
          else if(mark===')'||mark==='）'){
            if(stack.pop()!==mark)break scan
            if(!stack.length){right=at+1;break scan}
          }
        }
      }
      if(right<0)continue
      const ko=(n.inset?nodes.slice(i,endRow+1).map(row=>
        text.slice(Math.max(row.inset.start,left+1),Math.min(row.inset.end,right-1)).trim()).join(' '):
        text.slice(left+1,right-1)).trim()
      if(!stop.test(ko)||note.test(ko)||!/[가-힣][\s\S]*[가-힣]/.test(ko))continue
      const id=pairs.length+1
      const pair={id,original:{start:source,end:left},translation:{start:left,end:right},
        via:endRow>i?'balanced-multiline':'balanced-inline'}
      pairs.push(pair)
      const group=owner>=0&&nodes[owner].translationEnd===n.end&&source>=through?owner:index
      const first=nodes[group]
      ;(first.links??=[]).push(id)
      if(!first.pair){first.pair=id;first.original=pair.original;first.translation=pair.translation}
      if(endRow>group){
        first.translationEnd=nodes[endRow].end
        for(let j=Math.max(group+1,i+1);j<=endRow;j++){
          for(const other of nodes[j].links??[])if(!first.links.includes(other))first.links.push(other)
        }
      }
      owner=group;through=right
    }
  }
}

return {linkTranslations10};
})();
// semantics.mjs
const {annotate}=(()=>{

// Layout-independent source annotations. Do not pass normalised text to the reader.
function annotate(text,nodes,spans){
  const content=n=>text.slice(n.start,n.end)
  const pairs=[],candidates=[]
  const add=(a,b,via)=>{
    const id=pairs.length+1
    pairs.push({id,original:{start:a.start,end:a.end},translation:{start:b.start,end:b.end},via})
    return id
  }
  let en=[],alternating=[],marked=false,lastSpan=-1
  function flush(){
    if(alternating.length>=2)for(const [a,b] of alternating){
      const id=add(a,b,'repeated-alternation')
      a.pair=b.pair=id;a.role='original';b.role='translation'
    }
    alternating=[]
  }
  for(const [i,n] of nodes.entries()){
    const raw=content(n),t=raw.trim(),next=nodes[i+1]
    const span=spans.findIndex(s=>s.start<=n.start&&s.end>=n.end)
    if(span!==lastSpan){flush();en=[];marked=false;lastSpan=span}
    const visual=/[┌┐└┘╔╗╚╝├┤┬┴┼╠╣╦╩╬┃│║]/u.test(t)
    const rule=/^[-=_─━═·•*~—.─\s]{3,}$/u.test(t)
    const art=/[⠁-⣿]|(?:[\\\/_^()|~]{2,})|(?:[\\\/]\s{2,}[\\\/])/.test(t)
    const box=visual&&/[-─━═┌┐└┘╔╗╚╝]/.test(t)
    const caption=raw.match(/(?:\s{2,}|[│┃║])((?:[\p{L} ]{1,22}\s*[:：]|[📅☀⛅🌤🗓]|<--|>>>).+)$/u)
    const rim=rule&&/[-─━═_=]{6}/u.test(t)&&next?.kind==='table-row'&&
      nodes[i+2]?.kind==='table-row'&&[next,nodes[i+2]].every(row=>
        row.end<=spans[span].end&&/^[|│┃║]/.test(content(row).trim()))
    if(rim){n.kind='box-border';n.frame=true;n.edge='top'}
    else if(rule)n.kind='decoration'
    else if(box)n.kind='box-border'
    else if(/^#{2,6}\s+/.test(t))n.kind='subheading'
    else if(/^#\s+/.test(t))n.kind='heading'
    else if(/^(?:[-*]\s*)?(?:\[[xX ✔✓☑]\]|[☐☑✅])\s*/u.test(t))n.kind='checklist'
    else if(art&&!visual&&n.kind==='prose'&&!/[가-힣a-z]{4}/i.test(t))n.kind='text-art'
    if(visual)n.frame=true
    if(visual&&!n.cells&&/^[│┃║].*[│┃║]$/u.test(t)){
      const offset=raw.indexOf(t)
      n.inset={start:n.start+offset+1,end:n.start+offset+t.length-1}
    }
    if(n.frame&&/^[┌╔┏╭]/.test(t))n.edge='opening'
    if(n.frame&&/^[└╚┗╰]/.test(t))n.edge='closing'
    if(caption&&(art||visual||/✈/.test(raw))){
      const mid=n.end-caption[1].length
      n.sideBySide={drawing:{start:n.start,end:mid},caption:{start:mid,end:n.end}}
    }
    // Keep drawing evidence separate from punctuation-only dividers and prose.
    const symbolLine=!/[\p{L}\p{N}]{2}/u.test(t)&&/[\\\/^()<>|_⠁-⣿]/u.test(t)
    if(!rule&&!box&&!n.cells&&!n.frame&&(symbolLine||n.kind==='text-art'&&!/[\p{L}]{4}/u.test(t)))n.drawing=true
    if(!box&&!n.cells&&!n.inset&&caption&&/[\-\\\/|_✈^()]/u.test(raw.slice(0,caption.index))&&
       !/[\p{L}]{3}/u.test(raw.slice(0,caption.index))){
      const mid=n.end-caption[1].length
      n.drawing=true
      n.sideBySide={drawing:{start:n.start,end:mid},caption:{start:mid,end:n.end}}
    }
    if(rule||box&&!/[\p{L}\p{N}]/u.test(t))n.line=true
    if(/^(?:📅|🌤|💭|날짜|기분|날씨|작성일|date\b|weather\b|bgm\b)/iu.test(t))n.metadata=true
    const marks=[...raw.matchAll(/~~[^~\n]+~~|\*\*[^*\n]+\*\*|\*[^*\n]+\*|__[^_\n]+__/g)]
    if(marks.length)n.inline=marks.map(m=>({kind:m[0].startsWith('~~')?'strike':'emphasis',start:m.index+n.start,end:m.index+n.start+m[0].length}))
    if(n.kind==='prose'&&/[\p{L}]/u.test(t)&&!visual&&!n.drawing&&!n.metadata&&t.length>=8)candidates.push({start:n.start,end:n.end})
    // Replace the earlier provisional line links with validated ranges.
    delete n.pair;delete n.role;delete n.link;delete n.original;delete n.translation
    if(n.kind==='translation-label'){marked=true;continue}
    if(!['prose','heading','subheading','field'].includes(n.kind)){flush();en=[];marked=false;continue}
    if(n.language==='mixed'){
      flush();en=[];marked=false
      let cursor=0
      for(const m of raw.matchAll(/[（(]([^()（）]*[가-힣][^()（）]*)[)）]/gu)){
        const origin=raw.slice(cursor,m.index),ko=m[1].trim()
        if(!/[a-z]{2}/i.test(origin)||/[가-힣]/.test(origin)||
          !/[.!?…]["'”’]?\s*$/.test(origin)||!/[가-힣].*[가-힣]/.test(ko)||
          !/[.!?…]["'”’]?$/.test(ko)||/^(?:참고|주석|설명|예시|주의|역주|각주)\s*[:：]/.test(ko))continue
        const a={start:n.start+cursor,end:n.start+m.index},b={start:n.start+m.index,end:n.start+m.index+m[0].length}
        const id=add(a,b,'inline-parentheses')
        ;(n.links??=[]).push(id)
        if(!n.pair){n.pair=id;n.original=a;n.translation=b}
        cursor=m.index+m[0].length
      }
    }else if(n.language==='en'){
      if(en.length&&text.slice(en.at(-1).end,n.start).split('\n').length>2)en=[]
      en.push(n)
    }else if(n.language==='ko'&&en.length){
      const bracket=/^[（(].+[)）]$/u.test(t)
      const note=/^[（(]\s*(?:참고|주석|설명|예시|주의|역주|각주)\s*[:：]/u.test(t)
      const sentence=/[.!?…]["'”’]?\s*$/.test(content(en.at(-1)))
      if(!note&&(marked||bracket&&sentence&&/[.!?…]["'”’]?[)）]$/u.test(t))){
        flush()
        const group={start:en[0].start,end:en.at(-1).end}
        const id=add(group,n,marked?'label':'parentheses')
        for(const part of en){part.pair=id;part.role='original'}
        n.pair=id;n.role='translation'
      }else if(!bracket&&sentence&&en.length===1&&/[.!?…]$/.test(t))alternating.push([en[0],n])
      else flush()
      marked=false;en=[]
    }else{flush();en=[];marked=false}
    if(!next)flush()
  }
  flush()
  // Continue a caption column beside a drawing even when following lines
  // have no "key: value" marker. Do not derive offsets from trimmed strings.
  for(const [i,n] of nodes.entries()){
    if(!nodes[i-1]?.drawing||n.drawing||n.cells||n.frame||n.line)continue
    if(!/^\r?\n$/.test(text.slice(nodes[i-1].end,n.start)))continue
    const m=content(n).match(/^(\s*[^a-zA-Z가-힣\d]{1,32}?\s{2,})(\S.*)$/u)
    if(!m||!/[()^_\\\/|<>]/.test(m[1])||!/\p{L}/u.test(m[2]))continue
    const mid=n.start+m[1].length
    n.drawing=true
    n.sideBySide={drawing:{start:n.start,end:mid},caption:{start:mid,end:n.end}}
  }
  const regions=regions10(text,nodes,spans)
  linkTranslations10(text,nodes,spans,pairs)
  return {pairs,preview:candidates[0]??null,regions}
}
// Refine local hints only within an intact source span. A frame is a container;
// text, lists and drawings inside it still retain their own evidence and offsets.
function regions10(text,nodes,spans){
  const regions=[]
  const raw=n=>text.slice(n.start,n.end)
  const data=nodes.map((n,i)=>{
    const t=raw(n),v=t.trim(),prev=nodes[i-1]
    const contiguous=prev&&/^\r?\n$/.test(text.slice(prev.end,n.start))&&
      spans.some(s=>s.start<=prev.start&&n.end<=s.end)
    const open=/^[╒╓╔┏┌╭][─━═┄┅╌╍]+/.test(v)
    const close=/^[╘╙╚┗└╰][─━═┄┅╌╍]+/.test(v)
    const ornament=!/[\p{L}\p{N}]/u.test(v)&&
      /[─━═⋯…╌┄┅━·.\-_=—~]{4,}|(?:[✦✧★☆⋆♡♥⭐✨]\s*){3,}/u.test(v)
    const bullet=(/^(?:[*•●‣◦▪-]\s+|\d+[.)]\s+)\S/u.test(v)||
      /^[★☆✦✧]/u.test(v)&&/\p{L}/u.test(v))&&n.kind!=='checklist'
    const metadata=n.metadata||/^(?:🌡|🌧|⛅|☀|📆|🗓|🎵|🎧|🎶|음악|시간|일시|기온|mood\b|music\b|time\b|playlist\b)/iu.test(v)
    return {n,i,t,v,contiguous,open,close,ornament,bullet,metadata}
  })
  function mark(first,last,kind,extra={}){
    const a=nodes[first],z=nodes[last]
    const region={start:a.start,end:z.end,kind,...extra}
    regions.push(region)
    for(let i=first;i<=last;i++)nodes[i].region=kind
    return region
  }
  let start=-1
  for(const x of data){
    if(!x.contiguous&&start>=0&&!spans.some(s=>s.start<=nodes[start].start&&x.n.end<=s.end))start=-1
    if(x.open){start=x.i;continue}
    if(!x.close||start<0||x.i<=start+1)continue
    const top=data[start]
    const variant=/[═╔╒]/.test(top.v)?'double':/[━┏]/.test(top.v)?'heavy':/╭/.test(top.v)?'round':'single'
    top.n.container10=mark(start,x.i,'frame',{variant})
    for(const item of [top,x]){
      const n=item.n
      n.frame=true;n.line=!/[\p{L}\p{N}]/u.test(item.v);n.kind='box-border';n.edge=item===top?'opening':'closing'
      if(!n.line)n.edgeLabel10=item.v.replace(/^[╒╓╔┏┌╭╘╙╚┗└╰─━═┄┅╌╍]+|[╕╖╗┓┐╮╛╜╝┛┘╯─━═┄┅╌╍]+$/gu,'').trim()
      delete n.drawing;delete n.sideBySide
    }
    for(const row of data.slice(start+1,x.i)){
      const n=row.n
      if(!n.inset&&/^[┃│║|].*[┃│║|]$/u.test(row.v)&&!n.cells){
        const left=n.start+row.t.indexOf(row.v)+1
        n.inset={start:left,end:left+row.v.length-2}
      }
    }
    start=-1
  }
  // A stable grid needs neighbouring columns. Prefer surrounding art over
  // one row resembling cells, and never treat tally strokes as field dividers.
  for(const {n,i,v,contiguous} of data){
    const a=nodes[i-1],b=nodes[i+1]
    const between=contiguous&&data[i+1]?.contiguous&&a?.drawing&&b?.drawing
    const repeated=n.cells&&(contiguous&&a?.cells?.length===n.cells.length||
      data[i+1]?.contiguous&&b?.cells?.length===n.cells.length)
    const tally=/[|│┃]{3,}/.test(v)&&!repeated
    if(n.cells&&!repeated&&(between||tally)){
      delete n.cells;delete n.table;delete n.sideBySide;delete n.inset
      if(between){n.kind='text-art';n.drawing=true}
      else{n.kind='prose';n.literal10=true;mark(i,i,'preserve',{reason:'conflict'})}
    }
  }
  for(const {n,i,t,v,contiguous,open,close,ornament,bullet,metadata} of data){
    if(n.edge==='top'||n.container10||n.region==='frame'&&n.edge==='closing')continue
    const next=data[i+1],prev=data[i-1]
    const leadingPart=/^\s+[_][-\s_.^]*$/u.test(t)
    if(leadingPart&&next?.contiguous&&!next.n.drawing&&next.n.kind==='prose'){
      const split=next.t.match(/^(\s*[_=\\\/|·.()<>^\-+\s]+\s{2,})(\S.*)$/u)
      if(split&&/\p{L}/u.test(split[2])){
        const mid=next.n.start+split[1].length
        next.n.sideBySide={drawing:{start:next.n.start,end:mid},caption:{start:mid,end:next.n.end}}
        next.n.drawing=true
      }
    }
    const tail=(leadingPart||/^\s+(?:[-_]{1,}|\|+|[\\\/.]+)\s*$/u.test(t))&&
      next?.contiguous&&next.n.drawing&&!next.open&&!next.close
    if(tail){n.drawing=true;delete n.line}
    if((open||close)&&!n.region){
      n.literal10=true
      delete n.drawing;delete n.line
      mark(i,i,'preserve',{reason:'incomplete'})
    }
    if(n.drawing&&n.sideBySide){
      const c=n.sideBySide.caption
      // A short isolated glyph before a wide gutter can be an arm or prop.
      // Keep it in the drawing when the line above establishes a silhouette.
      const glyph=raw(c).match(/^[^\s:：]{1,3}\s{2,}(?=\S)/u)
      if(glyph&&contiguous&&prev.n.drawing&&!/[a-z\d]{2}/iu.test(glyph[0])){
        c.start+=glyph[0].length
        n.sideBySide.drawing.end=c.start
      }
    }
    if(!n.drawing&&contiguous&&prev.n.drawing&&!n.cells&&!n.line&&!n.inset&&!bullet){
      const split=t.match(/^(\s*[^\p{L}\p{N}]{2,42}\s{2,})(\S.*)$/u)
      if(split&&/[\\\/()^|_<>]/.test(split[1])&&/\p{L}/u.test(split[2])){
        const mid=n.start+split[1].length
        n.drawing=true;n.sideBySide={drawing:{start:n.start,end:mid},caption:{start:mid,end:n.end}}
      }
    }
    if(n.drawing&&!tail&&ornament&&/[☆★♡♥✦✧⋆]/u.test(v))delete n.drawing
    if(n.drawing||n.cells||n.literal10)continue
    if(ornament&&!n.frame&&!n.inset){
      n.ornament10=/[═=]/.test(v)?'double':/[·.…⋯]/.test(v)?'dotted':/[-╌┄┅]/.test(v)?'dashed':'solid'
      n.motif10=v.replace(/[\s─━═⋯…╌┄┅·.\-_=—~]+/gu,'')
      const ends=v.match(/^([★☆♡♥✦✧⋆⭐✨]+)\s*[─━═⋯…╌┄┅·.\-_=—~\s]{4,}([★☆♡♥✦✧⋆⭐✨]+)$/u)
      if(ends)n.ends10=ends.slice(1)
      mark(i,i,'ornament')
    }else if(bullet){
      n.bullet10=true;n.metadata=false
      if(n.kind==='field')n.kind='prose'
    }else if(metadata)n.metadata=true
  }
  silhouettes11(data,regions,text)
  for(let i=0;i<data.length;){
    const n=nodes[i],classify=x=>x.drawing?'drawing':x.cells?'table':x.bullet10?'list':x.metadata?'metadata':null
    const kind=classify(n)
    if(!kind){i++;continue}
    let end=i
    while(data[end+1]?.contiguous&&classify(nodes[end+1])===kind)end++
    mark(i,end,kind)
    i=end+1
  }
  return regions
}

// Resolve *complete*, contiguous silhouettes after line hints and before final
// region grouping. No whitespace normalisation: all cuts use source offsets.
function silhouettes11(data,regions,text){
  const rowText=x=>text.slice(x.start,x.end)
  const letters=s=>(s.match(/[\p{L}\p{N}]/gu)||[]).length
  function shape({n,t,v}){
    if(n.container10||n.region==='frame'||n.literal10||n.metadata||n.pair||
       n.kind==='checklist'||n.kind==='heading'||n.kind==='subheading'||t.length>512)return
    let cut=t.length
    // Split only a substantial annotation (arrow, bracket, or word after
    // a prop). A face and arms in an adjacent column stay in the picture.
    for(const m of t.matchAll(/\s+(?=\S)/gu)){
      const i=m.index+m[0].length,a=t.slice(0,i).trim(),b=t.slice(i)
      if(a.length<3||letters(a)>7||letters(b)<4)continue
      if(/^[←→⇐⇒]|^[*_~]{0,2}[(（[][\p{L}\p{N}]/u.test(b)||
        (m[0].length>=2||/\s{3,}\S$/u.test(a))&&/^[\p{L}\p{N}]{2}/u.test(b)&&/[^\p{L}\p{N}\s]$/u.test(a)){
        cut=i;break
      }
    }
    const left=t.slice(0,cut).trimEnd(),x=left.search(/\S/),w=letters(left)
    if(x<0||left.length>64||n.ornament10&&x===0&&!n.drawing||w>7||w>0&&(!/[^\s\p{L}\p{N}]/u.test(left)||x===0&&!n.drawing&&!/^[|│┃║].*[|│┃║]$/.test(left)))return
    const strokes=left.replace(/[\p{L}\p{N}\s]/gu,'').length
    if(!strokes||w>3&&strokes<2||/\b\d{1,2}[./:]\d{2}\b/.test(left))return
    return {n,cut,x,right:left.length,w,strokes,external:cut<t.length}
  }
  function join(rows){
    if(rows.length<3||rows.length>40||!rows.some(x=>x.n.drawing)||
       !rows.some(x=>x.x>0)||rows.some((x,i)=>i&&
         Math.max(x.x,rows[i-1].x)>Math.min(x.right,rows[i-1].right)+2))return
    const grid=rows.filter(x=>x.n.cells)
    // A grid remains a grid unless each row has material OUTSIDE a
    // single enclosure, with a drawn cap, a drawn base and a caption.
    if(grid.length){
      const sidePanel=rows[0].n.edge==='top'&&rows.at(-1).n.drawing&&
        grid.length===rows.length-2&&grid.every(x=>x.n.cells.length===3&&x.external&&
          x.n.cells.at(-1).start<x.n.start+x.cut)
      const label=grid.length===1&&grid[0].external&&/^[←→⇐⇒]/.test(text.slice(grid[0].n.start+grid[0].cut,grid[0].n.end))&&grid[0].n.cells.length===3&&
        grid[0]!==rows[0]&&grid[0]!==rows.at(-1)&&rows.filter(x=>x.n.drawing).length>=2
      if(!sidePanel&&!label)return
    }
    if(rows.filter(x=>!x.w).length<2||
       rows.some(x=>x.n.bullet10&&!x.external))return
    for(const {n,cut,external,w,x} of rows){
      if(external&&!n.sideBySide){
        const split=n.start+cut
        n.sideBySide={drawing:{start:n.start,end:split},caption:{start:split,end:n.end}}
      }else if(n.sideBySide&&!external&&w<=3&&n.sideBySide.caption.start<=n.start+x+4&&
         /[|│┃║]/.test(rowText(n.sideBySide.caption)))delete n.sideBySide
      if(n.ornament10){
        const at=regions.findIndex(r=>r.kind==='ornament'&&r.start===n.start)
        if(at>=0)regions.splice(at,1)
      }
      if(n.edge==='top'&&n.frame)n.drawingEdge=n.edge
      for(const k of ['line','edge','frame','inset','ornament10','ends10','motif10','cells','table','bullet10'])delete n[k]
      n.drawing=true
      n.kind='text-art'
    }
  }
  let rows=[]
  for(const row of data){
    const x=shape(row)
    if(!row.contiguous||!x){join(rows);rows=[]}
    if(x)rows.push(x)
  }
  join(rows)
}

return {annotate};
})();
// evidence.mjs
const {folded,compact,byline,authorFields,framedDocument,consonantKey,requestEvidence,outerSpans}=(()=>{
// Comparison values only. No index in these strings is an original offset.
function folded(t){
  return t.normalize('NFKC').replace(/[\u200b-\u200f\u2060\ufeff]/gu,'').replace(/[’‘]/g,"'").trim()
}
function compact(t){return folded(t).toLowerCase().replace(/[\s·•._-]/gu,'')}
// Compare complete fields, never use an index from a folded line in the reader.
function fieldLine(t){
  const plain=folded(t).replace(/[\uFE0E\uFE0F*_~]/gu,'')
  const match=plain.match(/^([^:=]{1,48})[:=](.*)$/u)
  if(!match)return null
  const label=match[1].replace(/[^\p{L}\p{N}]/gu,'')
  if(!/^(?:작성자|작성인|저자|기록자|글쓴이|지은이|서명|글|writer|author|signed(?:by)?|by)$/iu.test(label))return null
  return match[2].replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{M}\p{N}.]+$/gu,'').trim().replace(/\s+/gu,' ')
}
function byline(t){
  const name=fieldLine(t)
  return name&&/^[\p{L}\p{M}][\p{L}\p{M} .'·-]{0,46}$/u.test(name)&&name.split(' ').length<=5?name:null
}
function authorFields(t){
  const lines=t.split(/\r?\n/).filter(x=>x.trim())
  const unique=new Map()
  for(const [i,line] of lines.entries()){
    if(line.length>160)continue
    const value=fieldLine(line)
    if(value===null)continue
    const name=byline(value||!lines[i+1]?line:line+' '+lines[i+1])
    if(name)unique.set(compact(name),name)
  }
  return [...unique.values()]
}

// A panel, an explicit narrator and an independently titled log must agree.
// Reject ambiguous annexes and preserve every unmodified source offset.
function framedDocument(text,dom,units,character){
  if(!character||units.length!==2)return null
  const [panel,doc]=units
  const head=text.slice(doc.start,doc.end).trim().split(/\r?\n/).filter(Boolean).slice(0,8).join('\n')
  if(!/상태\s*창|유저\s*정보|사용자\s*정보|status/iu.test(text.slice(panel.outer,panel.end))||
    !/일기|일지|\blog\b|diary|journal/iu.test(head)||!/date|날짜|작성일/iu.test(head))return null
  const narrative=dom.filter(b=>b.start>=panel.end&&b.end<=doc.outer)
  const after=dom.filter(b=>b.start>=doc.end)
  const outside=narrative.concat(after)
  if(text.slice(0,panel.outer).trim()||!narrative.length||!narrative.every(b=>b.tag==='P')||
    !/메타\s*나?레이터|메타\s*내레이터|meta[- ]?narrator/iu.test(text.slice(panel.end,doc.outer))||
    outside.some(b=>/추신|덧붙임|그림|삽화|낙서|번역|메모|작성자|내가|나는|나의|p\.?\s*s\.?\s*[:.]|[┌-╿]/iu.test(text.slice(b.start,b.end))))return null
  const cuts=[{start:0,end:doc.start,kind:'outside-narration'}]
  if(after.length&&after.at(-1).end===text.trimEnd().length&&after.every(b=>b.tag==='P'&&text.slice(b.start,b.end).includes(character)&&/다[.。]$/.test(text.slice(b.start,b.end).trim())))
    cuts.push({start:doc.end,end:text.length,kind:'outside-narration'})
  return cuts
}
function consonantKey(t){
  let key=''
  for(const ch of compact(t)){
    const j=ch.charCodeAt(0)-44032
    if(j>=0&&j<11172){
      key+='ggnddrmbbss_jjcktph'[Math.floor(j/588)]
      key+=['_','g','g','gs','n','nj','nh','d','l','lg','lm','lb','ls','lt','lp','lh','m','b','bs','s','s','ng','j','ch','k','t','p','h'][j%28]
    }else if(/[a-z]/.test(ch))key+=ch
  }
  return key.replace(/[_aeiouy]/g,'').replace(/(.)\1+/g,'$1')
}
function requestEvidence(intent,lines,writer){
  const asked=intent?.requested??[]
  if(!asked.length)return {count:0,possible:[]}
  const cues=lines.slice(0,5).concat(lines.slice(-4)).map(folded)
  const possible=[]
  for(const item of asked){
    const candidate=folded(item).replace(/의\s*(?:일기|기록|일지).*$/u,'').trim()
    if(!/^[\p{L}·'-]+(?: [\p{L}·'-]+){0,3}$/u.test(candidate))continue
    const key=compact(candidate)
    if(writer&&compact(writer)===key){possible.push(candidate);continue}
    if(cues.some(l=>{
      const tag=l.replace(/^[# \t*[【(「—–-]+|[ \t*\]】)」]+$/gu,'')
      return (l!==tag||l===lines.at(-1))&&compact(tag)===key||
        compact(tag).startsWith(key+'의일기')||compact(tag).startsWith(key+"'sdiary")
    }))possible.push(candidate)
  }
  return {count:asked.length,possible:[...new Set(possible)]}
}

// Never remove a solitary date, weather line or quotation. Require a distinct
// metadata cluster placed before the diary and a structural break or panel.
// A stand-alone closing scene outside the final document can mention a
// drawing. A caption or an action depicted in the drawing stays in the diary.
function closingScene(text,dom,units,character){
  const doc=units.at(-1),tail=dom.at(-1)
  if(!doc||doc.outside||tail?.tag!=='P'||tail.start<doc.end||
    text.slice(tail.end).trim()||text.slice(doc.end,tail.start).trim())return null
  const line=folded(text.slice(tail.start,tail.end))
  if(/[\r\n]|추신|덧붙임|메모|낙서|그림\s*설명|삽화|스케치|(?:그림|설명)\s*[:：]|p\.?\s*s\.?\s*[:.]|내가|나는|나의|[┌-╿⠁-⣿]/iu.test(line))return null
  const actor=typeof character==='string'&&folded(character)
  const scene=line.split(/(?:일기장?|노트|수첩|기록장|다이어리)(?:을|를)/u)[0]
  const third=/^그(?:녀)?[가이는은]\s/u.test(scene)||actor&&scene.split(actor).slice(1).some(x=>/^[이는은가][\s,，]/u.test(x))
  if(/(?:덮|닫)(?:는|은|던)\s*(?:그림|모습|장면|사진|낙서|내|삽화)/u.test(line))return null
  if(!third||!/(?:일기장?|노트|수첩|기록장|다이어리)(?:을|를)\s*[^.!?。]{0,30}(?:덮|닫)(?:었|았|고|으며|자|은\s*뒤|어|는다|으)/u.test(line)||!/다[.。]$/u.test(line))return null
  return {start:doc.end,end:tail.end,kind:'outside-closing'}
}
function outerSpans(text,dom,units,character){
  const drop=[]
  const closing=closingScene(text,dom,units,character)
  if(closing)drop.push(closing)
  const at=d=>text.slice(d.start,d.end)
  const diary=t=>/작성자|BGM|기분|내가|나는|일기장|추신|낙서|삽화|일기\s*[:：]|[┌-╿]/iu.test(t)
  for(const u of units){
    if(u.outer<u.start&&!u.outside&&/^(?:text|info|plain(?:text)?|markdown|txt)$/iu.test(u.label))
      drop.push({start:u.outer,end:u.start,kind:'wrapper'})
  }
  for(const [i,d] of dom.slice(0,5).entries()){
    const t=at(d),before=dom.slice(0,i)
    const next=units.find(u=>u.outer===dom[i+1]?.start)
    const divider=before.some(x=>x.tag==='HR')
    const clock=/\d{1,2}\s*:\s*\d{2}|[0-9]시\s*\d+분/.test(t)
    const turn=/(?:\d+\s*턴|(?:턴|turn)\s*[#:=：]?\s*\d+)/iu.test(t)
    const calendar=/\d+\s*월|\d{2,4}[./-]\d+|📅|🗓/u.test(t)
    const glyph=/📍|⏰|🌡|🕒|☀|⛅|🌦|[|│]/u.test(t)
    const score=[clock,turn,calendar,glyph].filter(Boolean).length
    if(t.length>260||score<3||!clock||!turn||diary(t)||!(divider||next?.outside))continue
    if(!text.slice(next?.end??d.end).trim())continue
    const expendable=before.length<=3&&before.every(b=>b.tag==='HR'||b.tag==='P'&&at(b).length<=220&&!diary(at(b)))
    drop.push({start:expendable&&divider?0:d.start,end:d.end,kind:'outside-prefix'})
  }
  return drop
}

return {folded,compact,byline,authorFields,framedDocument,consonantKey,requestEvidence,outerSpans};
})();
// extract.mjs
const {extract}=(()=>{


// Boundaries always address the original UTF-16 string. Never trim or normalise
// before computing offsets. A code block can be a drawing, not an entry.
const diaryWord=/(?:일기(?:장)?|일지|기록장|diary|journal|\blog\b|logbook|日記)/iu
const protectedText=/(?:추신|덧붙임|그림|삽화|낙서|스케치|메모|첨부|번역|번역문|원문|p\.?\s*s\.?\s*[:.]|[─━═┌└│┃]{2}|[~*]{2}[^~*\n]+[~*]{2})/iu
const external=/^[\s#>*【[(〈⚙️📋]*(?:상태\s*창|유저\s*정보|사용자\s*정보|시스템\s*정보|상황\s*(?:묘사|설명)|해설|장면\s*해설|status(?:\s+window)?|user\s*info)(?:[\s:：\]】)>]|$)/iu
const datePattern=/(?:\d{2,4}\s*년\s*)?\d{1,2}\s*월\s*\d{1,2}\s*일|\b\d{4}[./-]\s?\d{1,2}[./-]\s?\d{1,2}\b|\b(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.?\s+\d{1,2}(?:st|nd|rd|th)?(?:,?\s+\d{4})?|\bDAY\s*[-:#]?\s*\d+\b/iu
function infoOf(text){
  const head=text.slice(0,450).split(/\r?\n/).slice(0,10)
  const lines=head.map(l=>l.replace(/^[^\p{L}\p{N}]+|[\s─━═│┃|#*】\]]+$/gu,'').trim()).filter(l=>l&&l.length<=105)
  const header=lines.slice(0,5)
  const names=new Set()
  const rawHead=head.join('\n')
  for(const m of rawHead.matchAll(/(?:^|[^\p{L}])([a-zA-Z-]{2,30})['’]s\s+(?:\w+\s+){0,2}(?:diary|journal|log|logbook)\b/giu)){
    if(!/^(?:my|pilot|captain|today|yesterday|tomorrow|user|someone|author|writer|character|day|night|week|month|year)$/i.test(m[1]))names.add(m[1])
  }
  for(const m of rawHead.matchAll(/(?:^|[│┃|【\[\s])(?:작성자|글쓴이|기록자|author|writer)\s*[:：]\s*([\p{L}\p{M}.'’-]+(?: [\p{L}\p{M}.'’-]+){0,2})(?=\s*(?:$|[│┃|\]】]))/gimu))names.add(m[1])
  const dateLine=lines.find(l=>/^(?:date|날짜|작성일|일시)\s*[:：]/iu.test(l))
  let title='',date=dateLine?.match(datePattern)?.[0]||''
  for(const l of header){
    const explicit=l.match(/^(?:작성자|글쓴이|기록자|지은이|writer|author)\s*[:：]\s*([\p{L}\p{M}.'’-]+(?: [\p{L}\p{M}.'’-]+){0,3})$/iu)
    const owner=l.match(/^([\p{L}\p{M}·_-]{1,26})의\s*(?:[\p{L}]{1,10}\s+){0,2}(?:일기|일지|기록|비망록)/u)
    const name=explicit?.[1]||owner?.[1]
    if(name&&!/^(?:나|오늘|어제|내일|우리|그|그녀|한밤|하루|my|today|yesterday|오늘날)$/iu.test(name))names.add(name)
    const value=l.match(/^(?:제목|표제|title|subject)\s*[:：]\s*(.+)$/iu)?.[1]
    if(value)title=value
    if(!date && (l.length<=58||/^(?:날짜|일시|date|day)\b/iu.test(l)))date=l.match(datePattern)?.[0]||''
  }
  const heading=header.find(l=>l.length<72&&diaryWord.test(l)&&!/[.!?。]$|(?:일기|일지)(?:를|에|가|는|로)/u.test(l))
  if(!title&&heading&&!/^(일기|일지|diary|journal|log)$/iu.test(heading))title=heading
  return {writer:names.size===1?[...names][0]:null,title:title.slice(0,100),date,heading:!!heading}
}
function archiveOffsets(text,pieces){
  const result=[]
  let end=0
  for(const piece of pieces){
    if(!piece.trim())continue
    const start=text.indexOf(piece,end)
    if(start<0)return null
    end=start+piece.length
    result.push({start,end})
  }
  return result
}
function extract(response,request={},character=''){
  const text=response.text
  const whole={start:0,end:text.length}
  const at=p=>text.slice(p.start,p.end)
  function finish(ranges,confidence){
    return ranges.map((p,i)=>{
      const {title,date,writer}=infoOf(at(p))
      const hint=typeof character==='string'?character.trim():''
      // A room label alone cannot establish who wrote an entry.
      const corroborated=hint&&/^[\p{L}\p{M} ._-]{2,36}$/u.test(hint)&&
        request.text?.includes(hint)&&at(p).slice(0,160).includes(hint)&&ranges.length===1
      return {id:String(i+1),start:p.start,end:p.end,writer:p.writer||writer||(corroborated?hint:null),title,date,confidence}
    })
  }
  const codes=archiveOffsets(text,response.code??[])
  const containers=archiveOffsets(text,(response.blocks??[]).map(b=>b.text))
  if(!codes||!containers)return finish([whole],'review')
  if(!codes.length){
    // Named outside sections are safe to remove only with a complete diary heading.
    const hs=[...text.matchAll(/^#{1,6}[ \t]+([^\r\n]+)\r?$/gm)]
    const entryHeading=h=>/^(?:[\p{L}\p{N}_-]{1,30}의\s+)?(?:일기|일지|diary|journal)$/iu.test(h[1].trim())
    if(hs.length>1&&!text.slice(0,hs[0].index).trim()&&!/^(?:~~~|\x60{3}|>)/m.test(text)&&
      hs.every(h=>entryHeading(h)||external.test(h[1]))&&hs.some(entryHeading)&&hs.some(h=>!entryHeading(h))){
      const sections=hs.map((h,i)=>({start:h.index,end:hs[i+1]?.index??text.length,h}))
      if(sections.every(p=>at(p).slice(p.h[0].length).trim()&&(entryHeading(p.h)||!protectedText.test(at(p))))){
        return finish(sections.filter(p=>entryHeading(p.h)),'heading')
      }
      return finish([whole],'review')
    }
    const md=split(text)
    if(md.length>1||md[0].start||md[0].end!==text.length)return finish(md,'heading')
    const cuts=[...text.matchAll(/^(?:【[^】\n]*(?:일기|일지|diary|journal)[^】\n]*】|\[[^\]\n]*(?:일기|일지|diary|journal)[^\]\n]*\])[ \t]*\r?$/gimu)]
    if(cuts.length>1&&!text.slice(0,cuts[0].index).trim()&&!/^(?:~~~|\x60{3})/m.test(text)){
      const ranges=cuts.map((m,i)=>({start:m.index,end:cuts[i+1]?.index??text.length}))
      if(ranges.every(p=>at(p).trim().includes('\n')))return finish(ranges,'heading')
    }
    return finish([whole],'review')
  }
  const units=codes.map(p=>{
    const body=at(p),head=body.slice(0,250),meta=infoOf(body)
    const container=containers.find(c=>c.start<=p.start&&c.end===p.end&&p.start-c.start<20&&
      !protectedText.test(text.slice(c.start,p.start))&&!/[⠁-⣿┌-╿]/.test(text.slice(c.start,p.start)))
    const banner=container?text.slice(container.start,p.start).trim():''
    const panel=external.test(banner)||external.test(head)||(/📅/u.test(head)&&/📍/u.test(head)&&body.length<400&& !/(오늘|나는|내가|추신|낙서|그림)/u.test(body)&& !meta.writer)
    const prose=/(?:오늘|나는|내가|나의|내 마음|어제|\bI\b|\bmy\b)/iu.test(body)
    const full=!panel&&((meta.heading||meta.writer&&/날씨|기분/.test(head))&&body.trim().includes('\n')||body.length>=240&&prose&&body.includes('\n'))
    return {...p,container:container??p,meta,panel,full,labelled:external.test(banner)}
  })
  const main=units.filter(u=>u.full)
  if(!main.length){
    const leading=units[0]
    if(leading.labelled&&leading.container.start===0&&text.slice(leading.container.end).trim()&&
        !/(?:추신|낙서|삽화|그림)/.test(at(leading))){
      return finish([{start:leading.container.end,end:text.length}],'review')
    }
    return finish([whole],'review')
  }
  const first=main[0],last=main.at(-1)
  const between=(l,r)=>text.slice(l.container.end,r.container.start)
  const gapOK=(l,r)=>!between(l,r).replace(/[\s\-‒–—*_]/gu,'')
  const before=text.slice(0,first.container.start),after=text.slice(last.container.end)
  const panel=units[0]!==first&&units[0].panel&&units[1]===first
  const intro=panel?between(units[0],first):before
  const protect=s=>protectedText.test(s)||/[⠁-⣿┌-╿]|(?:^|\n)\s*[^\p{L}\p{N}\s]{4,}\s*(?:$|\n)/u.test(s)
  const outside=s=>!s.trim()||(!protect(s)&&(external.test(s)||
    /(?:그는|그녀는|그가|그녀가|그의 |그녀의 )/.test(s)&&!/(?:나는|내가|나의|오늘|일기장에 적|나를)/.test(s)))
  const cleanLeft=panel&&!text.slice(0,units[0].container.start).trim()&&!protect(intro)&&
    (!intro.trim()||externallyNarrated(intro)||first.meta.heading&&!/(?:나는|내가|나의|오늘|[│┃╔┌]|📖)/u.test(intro))||!panel&&units[0]===first&&outside(before)
  function externallyNarrated(s){return outside(s)||(!/(?:나[는의]|내가|오늘)/.test(s)&&/(?:했다|였다|었다|있다|한다)[.。]?\s*$/.test(s))}
  const cleanRight=outside(after)&&units.at(-1)===last
  const start=cleanLeft?first.start:0,end=cleanRight?last.end:text.length
  const independent=main.length>1&&main.length===units.length-Number(panel)&&
    main.every((u,i)=>(!i||gapOK(main[i-1],u))&&
      (u.meta.heading||u.meta.date&&u.meta.writer||u.meta.date&&u.meta.title||u.meta.writer&&/날씨|기분/.test(at(u).slice(0,240))))
  const parallel=main.some(u=>/(번역(?:문)?|영문판|한글판|translated|translation|english version)/iu.test(at(u).slice(0,100)))
  if(independent&&!parallel){
    return finish(main.map((u,i)=>({start:i?u.start:start,end:i===main.length-1?end:u.end})),'independent')
  }
  if(main.length>1)return finish([whole],'review').map(p=>({...p,writer:null,date:'',title:''}))
  if(!cleanLeft&&panel&&!text.slice(0,units[0].container.start).trim()&&(units[0].labelled||!protectedText.test(at(units[0])))){
    return finish([{start:units[0].container.end,end}],'review')
  }
  return finish([{start,end}],cleanLeft&&cleanRight?'block':'review')
}
return {extract};
})();
// structure.mjs
const {structure}=(()=>{




// All spans refer to the captured, unmodified response, including line endings.
const asideLabel=/^(?:상태\s*(?:창|정보)|사용자\s*정보|유저\s*정보|인물\s*정보|시스템\s*정보|상황\s*(?:묘사|설명)|(?:장면\s*)?해설|status(?:\s*(?:panel|window|bar))?|user\s*info|commentary|scene description)$/iu
const entryLabel=/(?:일기|일지|diary|journal|기록장|logbook|\blog\b)/iu
const translationLabel=/^(?:한국어|한글|번역(?:문)?|국문|해석|korean|translation|translated)(?:\s*(?:번역|version|문))?$/iu
const trimLabel=t=>t.trim().replace(/^[#\[【〈<*>\s]+|[\]】〉>:：*\s]+$/gu,'')
const sliceOf=(t,p)=>t.slice(p.start,p.end)
const tagKey=t=>t.normalize('NFKC').toLowerCase().replace(/\s+/g,' ').trim()
function rowsOf(text,offset=0){
  return [...text.matchAll(/[^\r\n]+/g)].map(m=>({start:offset+m.index,end:offset+m.index+m[0].length,text:m[0]}))
}
function layoutHints(text,spans){
  const elements=[]
  let pairs=0
  for(const span of spans){
    let prev,english=null,translated=false
    const startIndex=elements.length
    for(const line of rowsOf(sliceOf(text,span),span.start)){
      const t=line.text.trim()
      if(!t)continue
      const ko=/[가-힣]/.test(t),en=/[a-z]{3}/i.test(t)
      const language=ko&&en?'mixed':ko?'ko':en?'en':'und'
      const columns=[...t.matchAll(/[|│┃\t]/gu)]
      const fields=t.match(/^([^:：\n]{1,32})[:：]\s*(\S.*)$/)
      const label=trimLabel(t)
      let kind=translationLabel.test(label)?'translation-label':
        /^(?:추신|덧붙임|p\.?\s*s\.?)(?:\s|[:.：]|$)/iu.test(label)?'postscript':
        /(?:낙서|삽화|그림|doodle|sketch)/iu.test(t)&&t.length<65?'illustration':
        columns.length>=2&&t.split(/[|│┃\t]/).filter(x=>/[\p{L}\d]/u.test(x)).length>=2?'table-row':
        /[┌-╿⠁-⣿]|[\\/]{2}|\/\\|\\\/|[()^_]{3}/.test(t)?'text-art':
        /^[^\p{L}\p{N}]{3,}$/u.test(t)?'decoration':fields?'field':
        entryLabel.test(label)&&t.length<=70?'heading':'prose'
      const node={kind,start:line.start,end:line.end,language}
      if(kind==='table-row'){
        node.cells=[]
        let left=line.start
        for(const m of line.text.matchAll(/[|│┃\t]/gu)){
          node.cells.push({start:left,end:line.start+m.index});left=line.start+m.index+1
        }
        node.cells.push({start:left,end:line.end})
        node.table=prev?.kind===kind?prev.table:line.start
      }
      if(kind==='field')node.separator=line.start+line.text.indexOf(t)+fields[1].length
      if(kind==='translation-label')translated=true
      else if(ko&&english&&prev===english&&(translated||/^[（(]/.test(t))){
        const pair=++pairs
        node.pair=english.pair=pair;node.role='translation';english.role='original';english=null
      }else if(en&&!ko)english=node
      else if(ko&&en){
        const m=line.text.match(/[（(][^()（）]*[가-힣][^()（）]*[)）]/u)
        if(m&&/[a-z]{3}/i.test(line.text.slice(0,m.index))){
          node.pair=++pairs
          node.original={start:line.start,end:line.start+m.index}
          node.translation={start:line.start+m.index,end:line.start+m.index+m[0].length}
        }
      }else if(translated&&ko)node.role='translation'
      elements.push(node);prev=node
    }
    // Unmarked alternation is weaker than parentheses. Require a repeated run.
    const run=[]
    function linkRun(){
      if(run.length>=2)for(const [a,b] of run){
        a.pair=b.pair=++pairs
        a.role='original';b.role='translation';b.link='alternating'
      }
      run.length=0
    }
    for(let i=startIndex;i<elements.length;i++){
      const a=elements[i],b=elements[i+1]
      if(a.kind==='prose'&&b?.kind==='prose'&&a.language==='en'&&b.language==='ko'&&!a.pair&&!b.pair){
        run.push([a,b]);i++
      }else linkRun()
    }
    linkRun()
  }
  return elements
}
function captured(text,response){
  let cursor=0
  const dom=[]
  for(const b of response.blocks??[]){
    if(!b.text.trim()){
      if(b.tag==='HR')dom.push({start:cursor,end:cursor,tag:b.tag})
      continue
    }
    const start=text.indexOf(b.text,cursor)
    if(start<0)return null
    cursor=start+b.text.length
    dom.push({start,end:cursor,tag:b.tag,panel:b.panel})
  }
  cursor=0
  const units=[]
  for(const c of response.code??[]){
    if(!c.trim())continue
    const start=text.indexOf(c,cursor)
    if(start<0)return null
    cursor=start+c.length
    const box=dom.find(d=>d.start<=start&&d.end===cursor&&start-d.start<=50)
    const label=box?.panel?'STATUS':box?trimLabel(text.slice(box.start,start)):''
    const header=c.trim().split(/\r?\n/)[0]
    const outside=asideLabel.test(label)||asideLabel.test(trimLabel(header))
    const first=c.slice(0,280)
    const writer=explicitWriter(c)
    const translated=translationLabel.test(label)||translationLabel.test(trimLabel(header))
    const pairs=layoutHints(c,[{start:0,end:c.length}]).filter(n=>n.role==='translation').length
    const labelled=entryLabel.test(label)||entryLabel.test(header)||writer||/^(?:날짜|작성일|date)\s*[:：]/imu.test(first)
    units.push({start,end:cursor,outer:box?.start??start,label,header,writer,outside,translated,pairs,
      prose:c.trim().length>180&&c.trim().split(/\r?\n/).length>=4, labelled:!!labelled})
  }
  return {dom,units}
}
function explicitWriter(t){
  const labelled=authorFields(t)
  if(labelled.length)return labelled.length===1?labelled[0]:null
  const field=t.match(/^[\s|│┃>*#-]*(?:작성자|저자|기록자|글쓴이|writer|author|by)\s*[:：]\s*([\p{L}\p{M}·.'’-]+(?:[ \t][\p{L}\p{M}·.'’-]+){0,3})(?=[ \t]*(?:$|[|│┃]))/imu)
  const owner=t.match(/^[^\p{L}\n]*([\p{L}·-]{1,24}(?: [\p{L}·-]{1,24})?)의\s*(?:비밀\s*)?(?:일기|일지|기록장)(?:\s|$|[\]】·:：])/mu)
  const en=t.match(/^[^\p{L}\n]*([A-Za-z-]+(?: [A-Za-z-]+){0,2})['’]s\s+(?:[a-z]+\s+){0,2}(?:diary|journal|logbook|log)\b/imu)
  let name=field?.[1]||owner?.[1]||en?.[1]
  if(en&&!field&&!owner)name=name.replace(/^(?:the|by|personal|private|captain|pilot|dear|journal|flight)\s+/i,'')
  return name&&!/^(나|오늘|내일|어제|우리|그녀|그|pilot|today|captain|my|author|user)$/i.test(name)?name:null
}
function without(span,exclusions){
  let at=span.start
  const ranges=[]
  for(const x of exclusions){
    if(x.start>=span.end||x.end<=at)continue
    if(x.start>at)ranges.push({start:at,end:x.start})
    at=Math.max(at,x.end)
  }
  if(at<span.end)ranges.push({start:at,end:span.end})
  return ranges
}
function labelledSections(text){
  const marks=[]
  let fence=''
  for(const line of rowsOf(text)){
    const v=line.text.trim()
    if(/^(?:\x60{3}|~~~)/.test(v)){fence=fence?'':v.slice(0,3);continue}
    if(fence||!v||v.length>90||v.startsWith('>'))continue
    const label=trimLabel(v)
    const exterior=asideLabel.test(label)
    const tagged=/^(?:#{1,6}\s|【|\[|<|\*\*)/u.test(v)||/[:：]$/.test(v)
    const entry=entryLabel.test(label)&&!/[.!?。]$/.test(v)&&
      (tagged||/의\s*(?:일기|일지)$/.test(v)||/^(?:일기|diary|journal)$/i.test(v))
    const inner=/^(?:본문|일기 본문|계속|추신|낙서|삽화|번역|번역문|원문|postscript|translation)$/iu.test(label)
    if(exterior||entry||inner)marks.push({...line,exterior,entry:entry&&!inner,inner})
  }
  return fence?[]:marks
}
// Reader 4.4. Analyze the original string, with all offsets in UTF-16.
function boundaries44(answer,request,previous){
 const {text,blocks=[],code=[],cuts=[]}=answer
 const units=[]
 let cursor=0,j=0,panelEnd=0
 for(const b of blocks){
   if(!b.text.trim())continue
   const start=text.indexOf(b.text,cursor)
   if(start<0)return null
   cursor=start+b.text.length
   if(b.tag!=='DIV')continue
   const raw=code[j++]
   if(!raw||!b.text.endsWith(raw))return null
   const label=b.text.slice(0,-raw.length).trim()
   const u={start,end:cursor,at:cursor-raw.length,raw,label}
   if(/^(상태\s*창|유저\s*정보|status|hud)$/iu.test(label)&&
      /(?:\d{1,2}:\d{2}|위치|호감도|의상|HP|📍|\d+\s*턴)/iu.test(raw)&&
      !/(?:^|\n)\s*(?:.{0,15}의 일기|오늘은|일기 본문|추신)/mu.test(raw)){
        if(units.length||text.slice(panelEnd,start).replace(/[\x60~\s]/g,''))return null
        panelEnd=cursor;continue
      }
   units.push(u)
 }
 if(!units.length||j!==code.length)return null
 const generic=t=>/^(?:text|info|txt|markdown|plaintext|)$/i.test(t)
 const doc=t=>/^(?:[가-힣]{0,5}일기|다이어리|diary|journal)$/iu.test(t)
 const groups=[]
 for(const u of units){
   const prev=groups.at(-1)?.at(-1)
   const linked=prev&&cuts.some(k=>k>=prev.end&&k<=u.start)&&!text.slice(prev.end,u.start).replace(/[\x60~\s]/g,'')
   if(linked&&(generic(u.label)||u.label===prev.label)&&!/(?:^|\n).{0,8}(?:작성자|저자|writer)\s*[:：]/iu.test(u.raw.slice(0,125)))groups.at(-1).push(u)
   else groups.push([u])
 }
 const first=units[0],last=units.at(-1),prompt=request.text||''
 const named=groups.map(g=>g[0].label.replace(/의$/u,''))
 const roster=groups.length>=2&&new Set(named).size===groups.length&&
   named.every(t=>/^[가-힣]{1,10}$/u.test(t)&&!doc(t)&&!/^(?:본문|번역|원문|메모|해설|상태창|그림|일러스트|한국어|영어|추신|낙서)$/u.test(t))&&
   named.filter(t=>prompt.includes(t)).length>=2&&groups.every(g=>/[═─━=]{5}/u.test(g[0].raw.slice(0,150)))
 const titled=groups.length>=2&&groups.every(g=>doc(g[0].label))&&previous.length===groups.length
 const isBox=/[═─━=]{6}/u.test(first.raw.slice(0,300))
 const head=first.raw.slice(0,550)
 const journal=doc(first.label)||isBox&&/(?:\b(?:log|logbook|diary|journal|classified|property of)\b|일기|일지)/iu.test(head)
 const wrapper=t=>!t.trim()||/^(?:\s*(?:\x60{3,}|~{3,}|---)\s*)+$/u.test(t)
 const after=text.slice(last.end).replace(/^\s*(?:\x60{3,}|~{3,})/,'').trim()
 const before=text.slice(0,first.start).replace(/(?:\x60{3,}|~{3,})\s*$/,'').trim()
 const keep=t=>/(?:^|\n)\s*(?:[（(]|[\[【]\d|추신|덧붙임|p\.?\s*s\.?\s*[:.]|메모[:：]|서명[:：]|낙서|그림|삽화|나는 |내가 |오늘은 |[┌-╿]{2}|\[.\]\s)/imu.test(t)
 const sceneStart=/(?:일기장|노트|다이어리|비행일지|책상|만년필|볼펜|관물대|페이지|펜촉|펜을|숙소|침대|서랍)/u
 const sceneEnd=/(?:만년필|볼펜|펜촉|다이어리|일기장|마지막 줄|마지막 획|펜을|노트를|스탠드|기지개)/u
 const bodyOnly=t=>t.replace(/^(?:\s*(?:\x60{3,}|~{3,}))+/, '').trim()
 const pre=bodyOnly(text.slice(panelEnd,first.start).replace(/(?:\x60{3,}|~{3,})\s*$/,''))
 const allowStart=(!before||!pre||(!keep(pre)&&sceneStart.test(pre)&&/(?:그는|그녀는|[가-힣]{2,}는 |[가-힣]{2,}의 |[가-힣]{2,}가 |그가 |그녀가 )/u.test(pre)))
 const allowEnd=(!after||(!keep(after)&&sceneEnd.test(after.slice(0,175))&&!/^(?:마지막 줄|페이지|종이|여백|글씨|글자).{0,45}(?:취소선|잉크|흔적|자국|낙서)/u.test(after)&&/(?:었다|았다|했다|였다|졌다|렸다|냈다|웠다|셨다|켰다|혔다|있다|이다|겼다|겼고|냈다|갔다|섰다)[.。]/u.test(after)))
 const isolated=groups.length===1&&journal&&allowStart&&allowEnd&&(isBox||first.raw.length>80)
 if(!roster&&!titled&&!isolated)return null
 if((roster||titled)&&(!wrapper(before)||after&&!/^💡\s*(?:꿀팁|tip)\s*[:：]/iu.test(after)))return null
 for(let i=1;i<units.length;i++)if(!wrapper(text.slice(units[i-1].end,units[i].start)))return null
 return groups.map((g,i)=>{
   const z=g[0],end=g.at(-1).end
   const start=generic(z.label)?z.at:z.start
   const base=previous.length===groups.length?previous[i]:null
   return {...base,start,end,writer:roster?named[i]:base?.writer,blockWriter:roster?named[i]:null,
     title:titled?z.label:base?.title||'',confidence:roster?'roster-label':titled?'labelled-journal':'framed-journal'}
 })
}

function structure(response,request={},character=''){
  const text=response.text
  // Take only corroborated panel rows. A code box may also contain a sketch or P.S.
  const panels=[],lines=rowsOf(text,0)
  const heading15=/^(?:상태\s*(?:창|정보|패널)|(?:캐릭터|유저|사용자|인물|시스템)\s*정보|status(?: panel| window)?|user info|info)$/iu
  const field15=/^(?:hp|mp|lv|level|이름|소속|성별|나이|체력|정신력|마력|호감도|친밀도|위치|소지품|장비|스탯|경험치|레벨|턴|turn|관계|기력)(?:\s*[:：|=]|\s*\d)/iu
  const clean15=t=>t.trim().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu,'')
  for(let i=0;i<lines.length;i++){
    const l=lines[i]
    if(!heading15.test(clean15(l.text))||/[|│┃].*[|│┃]/u.test(l.text))continue
    let j=i+1
    while(j<lines.length&&field15.test(lines[j].text.trim())&&!/[|│┃].*[|│┃]/u.test(lines[j].text))j++
    if(j>i+1)panels.push({start:l.start,end:lines[j-1].end,kind:'outside-panel'})
  }
  const previous=extract(response,request,character)
  const capturedData=captured(text,response)
  const exclusions=[...panels,...(response.wrappers||[])]
  let decisions=previous
  const whole={start:0,end:text.length}
  if(!capturedData)decisions=[{...whole,confidence:'review'}]
  else{
    const {units,dom}=capturedData
    for(const u of units){
      const panel=panels.find(p=>p.start>=u.outer&&p.start<=u.start&&p.end<=u.end)
      if(u.label==='STATUS'&&!panel){
        const body=lines.filter(l=>l.start>=u.start&&l.end<=u.end&&l.text.trim())
        let k=0
        while(k<body.length&&field15.test(body[k].text.trim()))k++
        if(k)exclusions.push({start:u.start,end:body[k-1].end,kind:'outside-panel'})
        if(k<body.length)u.outside=false
      }
      if(panel&&text.slice(panel.end,u.end).trim()){
        u.outside=false
        decisions=[{...whole,confidence:'mixed-panel'}]
      }
    }
    exclusions.push(...outerSpans(text,dom,units,character))
    const framed=framedDocument(text,dom,units,character)
    if(framed)exclusions.push(...framed)
    const all=units.filter(u=>!u.outside)
    const prompt=request.text||''
    const asked=entryLabel.test(prompt)
    const headers=new Set(all.map(u=>u.label))
    const labelsDistinct=headers.size===all.length&&all.every(u=>/^[가-힣]{1,12}$/.test(u.label)&&
      !/^(?:텍스트|코드|메모|본문|내용|낙서|삽화|해설|표|추신|번역|한글|영어|원문|한국어)$/.test(u.label))
    const namesInPrompt=all.filter(u=>u.label&&prompt.includes(u.label)).length
    const roster=labelsDistinct&&asked&&namesInPrompt>=2
    const repeated=asked&&all.every(u=>u.pairs>=2&&/^[\[【]/.test(u.header))
    const languageOf=u=>{
      const s=sliceOf(text,u),ko=(s.match(/[가-힣]/g)||[]).length,en=(s.match(/[A-Za-z]/g)||[]).length
      return ko>en*4?'ko':en>ko*4?'en':'mixed'
    }
    const dual=all.length===2&&new Set(all.map(languageOf)).size===2&&
      !all.some(u=>languageOf(u)==='mixed')&&!roster&&!(all[0].writer&&all[1].writer&&all[0].writer!==all[1].writer)
    if(dual||all.some(u=>u.translated))decisions=[{...whole,confidence:'parallel-review'}]
    const separate=!dual&&all.length>1&&all.every(u=>!u.translated&&
      (u.labelled||u.prose&&(roster||repeated)))&&
      all.every((u,i)=>!i||/^[\s\-—_*]*$/.test(text.slice(all[i-1].end,u.outer).replace(/^(?:[ \t]*)(?:\x60{3,}|~{3,})[ \t]*$/gm,'')))&&
      !all.some(u=>/(번역문|한글판|영문판|한국어 번역|translated version)/i.test(u.header))
    for(const u of units)if(u.outside&&(all.length||text.slice(u.end).trim()||text.slice(0,u.outer).trim()))exclusions.push({start:u.outer,end:u.end,kind:'outside-block'})
    if(separate){
      decisions=all.map((u,i)=>{
        const meta=extract({text:sliceOf(text,u)},request,'')[0]
        const pre=text.slice(0,u.outer).replace(/[\x60~]+$/,''),post=text.slice(u.end).replace(/^[\s\x60~]+/,'')
        return {start:!i&&pre.trim()&&!asideLabel.test(trimLabel(pre))?0:u.start,
          end:i===all.length-1&&post.trim()?text.length:u.end,
          writer:u.writer||(roster&&prompt.includes(u.label)?u.label:null),
          title:meta.title,date:meta.date,confidence:roster?'roster':repeated?'parallel-documents':'structured'}
      })
    }else if(units.length===0){
      const marks=labelledSections(text),heads=marks.filter(m=>m.entry)
      for(const [i,m] of marks.entries()){
        const next=marks[i+1]
        if(!m.exterior||!heads.length)continue
        const body=text.slice(m.end,next?.start)
        if(!/추신|삽화|낙서|[┌-╿]|~~|\/\\/.test(body)&&
          (next||/해설|상황|commentary|scene|상태창|유저 정보/i.test(m.text)))
          exclusions.push({start:m.start,end:next?.start??text.length,kind:'outside-section'})
      }
      if(heads.length>=2&&heads.every((h,i)=>text.slice(h.end,heads[i+1]?.start).trim())&&
        !marks.some(m=>m.inner&&translationLabel.test(trimLabel(m.text)))&&
        !/번역문|translation|영문판|한국어판/iu.test(text)){
        decisions=heads.map((h,i)=>({start:i?h.start:0,end:heads[i+1]?.start??text.length,confidence:'heading'}))
      }else if(exclusions.length)decisions=[{...whole,confidence:'sections'}]
    }
  }
  const refined=boundaries44(response,request,decisions)
  if(refined){
    decisions=refined
    exclusions.length=0
    for(const w of response.wrappers||[]){const d=refined.find(p=>w.start<p.start&&w.end>p.start);exclusions.push(d?{...w,end:d.start}:w)}
    for(const b of response.blocks||[])if(b.tag==='DIV'&&/^(INFO|TEXT)\r?\n/i.test(b.text)){
      const pos=text.indexOf(b.text)
      if(pos>=0&&response.cuts?.some(k=>k<=pos&&!text.slice(k,pos).trim()))exclusions.push({start:pos,end:pos+b.text.indexOf('\n')+1,kind:'wrapper'})
    }
  }
  exclusions.sort((a,b)=>a.start-b.start)
  return decisions.map((p,i)=>{
    let spans=without(p,exclusions).filter(r=>sliceOf(text,r).trim())
    if(!spans.length)spans=[{start:p.start,end:p.end}]
    if(exclusions.length)spans=spans.map(s=>{
      const v=sliceOf(text,s)
      return {start:s.start+(v.match(/^[\r\n]+/)?.[0].length||0),end:s.end-(v.match(/[\r\n]+$/)?.[0].length||0)}
    })
    const content=spans.map(r=>sliceOf(text,r)).join('\n')
    const meta=extract({text:content},{},'')[0]
    const fields=authorFields(content)
    const explicit=fields[0]||explicitWriter(content.slice(0,350))
    const signatures=new Set(content.split(/\r?\n/)
      .filter(l=>/^[\s|│┃>*#-]*(?:작성자|저자|기록자|글쓴이|writer|author|by)\s*[:：]/iu.test(l))
      .map(explicitWriter).filter(Boolean).map(tagKey))
    const conflict=fields.length>1||signatures.size>1||explicit&&p.writer&&compact(explicit)!==compact(p.writer)&&!tagKey(explicit).split(' ').includes(tagKey(p.writer))&&p.confidence==='roster'
    const hints=requestEvidence(request.intent,content.split(/\r?\n/).filter(x=>x.trim()),explicit||p.writer)
    const supported=hints.possible.length===1?hints.possible[0]:null
    const writer=p.blockWriter||(conflict?null:explicit||p.writer||supported||null)
    const elements=layoutHints(text,spans)
    const annotations=annotate(text,elements,spans)
    return {id:String(i+1),start:spans[0].start,end:spans.at(-1).end,spans,elements,annotations,
      writer,title:p.title||meta.title||'',date:p.date||meta.date||'',confidence:p.confidence,
      evidence:{boundary:p.confidence,requested:hints.count,supported:hints.possible.length,orderCompatible:hints.count===decisions.length,identity:conflict?'conflict':explicit?'signature':writer?'context':'unknown',
        excluded:exclusions.filter(x=>x.start<p.end&&x.end>p.start)}}
  })
}

return {structure};
})();
// admit12.mjs
const {admit12}=(()=>{
// Called only after registered command detection and response association.
// The caller retains the original even when the reading list abstains.
function admit12(answer,parts){
  if(!answer?.text||!parts?.length)return 'uncertain'
  const status=/^(?:상태\s*(?:창|정보|패널)|(?:캐릭터|유저|사용자|인물|시스템)\s*정보|status(?: panel| window)?|user info)(?:$|\s*[:|])/iu
  const metric=/^(?:hp|mp|lv|level|체력|정신력|마력|호감도|친밀도|위치|소지품|장비|스탯|경험치|레벨|턴|turn|관계|기력)(?:\s*[:|=]|\s*\d)/iu
  const qa=/^(?:(?:독자|작가|reader)\s*)?(?:q\s*(?:&|and|\/)\s*a|문답|질의응답|질문과 답변)(?:$|[\s:])/iu
  const question=/^(?:q|질문|문)\s*[.:\d)]/iu,reply=/(?:^|\s)(?:a|답변|답)\s*[.:\d)]/iu
  const header=/^(?:.{0,46}?(?:일기장?|일지|다이어리|기록장|diary|journal|logbook)(?:$|[,:#\s—-])|(?:작성자|저자|기록자|글쓴이|writer|author|by)\s*:)/iu
  const conversational=/(?:질문이|궁금한|알려\s*주|도와\s*드|하실래|가능한가|도움이 필요|답변해|원하시)/u
  const narrator=/^(?:그(?:녀|들)?[는가를의]|두 사람은|한 남자|한 여자|he\b|she\b|they\b)/iu
  const normal=t=>t.normalize('NFKC').replace(/^[^\p{L}\p{N}"“'「]+|[\s*#|\]】>]+$/gu,'')
  // Evaluate section boundaries before classifying a whole entry. A bare
  // dialogue label inside the entry does not identify an external appendix.
  const named=/^(?:독자|작가|reader)\s*/iu
  const by=/^(?:작성자|저자|기록자|글쓴이|writer|author|by)\s*:\s*(.+)$/iu
  const ending=/^(?:(?:일기|일지|기록|다이어리)\s*(?:끝|종료|마침)|end of (?:diary|journal|entry))[\s.!]*$/iu
  function crop(part){
    const rows=part.elements,lines=rows.map(r=>normal(answer.text.slice(r.start,r.end)))
    const drop=new Set()
    let document=false
    for(let i=0;i<lines.length;i++){
      const t=lines[i]
      if(ending.test(t)&&document){
        for(let j=i+1;j<lines.length&&narrator.test(lines[j]);j++)drop.add(j)
        continue
      }
      if(header.test(t)||(!qa.test(t)&&!question.test(t)&&!reply.test(t)&&!by.test(t)))document=true
      if(!qa.test(t))continue
      let j=i+1
      while(j<lines.length&&question.test(lines[j])){
        if(reply.test(lines[j]))j++
        else if(reply.test(lines[j+1]||''))j+=2
        else break
      }
      if(j===i+1||!named.test(t)&&(document||!header.test(lines[j]||'')))continue
      let first=i
      if(i>1&&by.test(lines[i-1])&&lines.slice(0,i-1).some(x=>by.test(x)))first--
      for(let k=first;k<j;k++)drop.add(k)
      i=j-1
    }
    if(!drop.size||!document)return
    const elements=rows.filter((n,i)=>!drop.has(i))
    if(!elements.length)return
    const spans=[]
    let span
    for(const [i,n] of rows.entries()){
      if(drop.has(i)){span=null;continue}
      if(!span||n.start>=span.limit){
        const src=part.spans.find(s=>s.start<=n.start&&s.end>=n.end)
        if(!src)return
        span={start:n.start,end:n.end,limit:src.end}
        spans.push(span)
      }else span.end=n.end
    }
    const inside=n=>n&&spans.some(s=>s.start<=n.start&&s.end>=n.end)
    const a=part.annotations
    if(a.pairs.some(b=>!inside(b.original)||!inside(b.translation))||
      a.regions.some(r=>!inside(r)&&spans.some(s=>s.start<r.end&&r.start<s.end)))return
    part.elements=elements
    part.spans=spans.map(({start,end})=>({start,end}))
    part.start=spans[0].start;part.end=spans.at(-1).end
    for(const i of drop)part.evidence.excluded.push({start:rows[i].start,end:rows[i].end,kind:'outside-section'})
    a.regions=a.regions.filter(inside)
    if(!inside(a.preview))a.preview=elements.find(n=>n.kind==='prose')||null
    const names=elements.map(n=>by.exec(normal(answer.text.slice(n.start,n.end)))?.[1]).filter(Boolean)
    if(part.evidence.identity==='conflict'&&names.length===1){
      part.writer=names[0];part.evidence.identity='signature'
    }
  }
  function classify(part){
    crop(part)
    const lines=part.spans.flatMap(s=>answer.text.slice(s.start,s.end).split(/\r?\n/)).map(normal).filter(Boolean)
    const fields=lines.filter(t=>metric.test(t)).length
    const panel=lines.some(t=>status.test(t)||/^info$/i.test(t))
    const rest=lines.filter(t=>!metric.test(t)&&!status.test(t)&&!/^info$/i.test(t))
    if(panel&&!rest.some(t=>header.test(t))&&rest.every(t=>/^(?:이름|성별|소속|나이)\s*[:：]|체력은?\s*\d/iu.test(t)))return 'status'
    if(fields>=2&&!rest.length)return 'status'
    if(lines.some(t=>qa.test(t)||question.test(t))&&lines.every(t=>qa.test(t)||question.test(t)||reply.test(t)))return 'qa'
    if(!lines.length)return 'uncertain'
    if(lines.every(t=>conversational.test(t)||/^["“「].*["”」]$/.test(t)))return 'uncertain'
    if(lines.length===1){
      const t=lines[0]
      if(/^\d{2,4}[./-]\d{1,2}[./-]\d{1,2}$/.test(t)||/^(?:답변이 준비|이것은 일기 요청이 아니|일기$|다이어리$|["“「])/.test(t)||conversational.test(t))return 'uncertain'
      const scene=t.replace(/^(?:오늘|어제|방금)(?:은|는)?\s*/u,'')
      if(narrator.test(scene)&&/^[^.!?。]*(?:았|었|였|섰|웠|켰|갔|났|했|렸|졌)다[.!。]?$/.test(scene))return 'narrative'
    }
    return 'diary'
  }
  const kinds=parts.map(classify),reasons=new Set(kinds)
  if(reasons.has('diary')){
    for(let i=parts.length-1;i>=0;i--)if(['qa','status','narrative'].includes(kinds[i]))parts.splice(i,1)
    return 'diary'
  }
  return reasons.size===1?[...reasons][0]:'uncertain'
}

return {admit12};
})();
function markdown15(text){
  const blocks=[],code=[],wrappers=[],stack=[]
  const fence=/^\s*(\x60{3,}|~{3,})\s*([^~\x60]*)$/
  const plain=t=>{for(const line of t.split(/\r?\n/))if(line.trim())blocks.push(/^\s*(?:---+|\*\*\*+)\s*$/.test(line)?{tag:'HR',text:''}:{tag:'P',text:line})}
  let at=0
  for(const line of text.matchAll(/[^\r\n]*(?:\r?\n|$)/g)){
    const m=line[0].trimEnd().match(fence)
    if(!m)continue
    const top=stack.at(-1)
    if(top&&top.key===m[1]&&!m[2]){
      stack.pop()
      if(stack.length)continue
      plain(text.slice(at,top.start))
      const t=text.slice(top.content,line.index).replace(/\r?\n$/,'')
      if(t.trim()){
        blocks.push({tag:'DIV',text:top.label?text.slice(top.labelStart,top.content)+t:t})
        code.push(t)
      }
      at=line.index+line[0].length
      wrappers.push({start:top.start,end:top.content,kind:'wrapper'},{start:line.index,end:at,kind:'wrapper'})
    }else if(!top||top.key!==m[1]&&m[2]){
      stack.push({key:m[1],start:line.index,content:line.index+line[0].length,labelStart:line.index+line[0].indexOf(m[2].trim()),label:m[2].trim()})
    }
  }
  plain(text.slice(at))
  return {blocks,code,wrappers}
}

// The caller supplies a previously associated diary response, never an entire conversation.
function analyze(source,{request='',commands=['/일기','/속마음일기','/다이어리'],character=''}={}){
 const text=typeof source==='string'?source:source?.text
 if(typeof text!=='string')throw TypeError('Expected a response string or an object with text')
 const answer={...markdown15(text),text,cuts:source?.cuts||[]}
 if(source?.formatted && Array.isArray(source.blocks)&&source.blocks.length){
   Object.assign(answer,{formatted:true,blocks:source.blocks,code:source.code||[],wrappers:source.wrappers||[]})
 }
 const intent=parseShortcut(request,{common:commands})
 if(!text.trim())return {kind:'uncertain',original:text,parts:[]}
 const parts=structure(answer,{text:request,intent},character)
 const kind=admit12(answer,parts)
 if(answer.formatted)for(const p of parts){
        for(const n of p.elements){
          if(!n.drawing||!n.inline?.length||!p.annotations.regions.some(r=>r.kind==='drawing'&&r.start===n.start&&r.end===n.end))continue
          const t=answer.text.slice(n.start,n.end)
          if(answer.code.some(c=>c.includes(t))||!/[\p{L}]{2}/u.test(t)||!/[.!?。]\s*$/.test(t))continue
          delete n.drawing;n.kind='prose';n.region='prose'
          p.annotations.regions=p.annotations.regions.filter(r=>r.kind!=='drawing'||r.start!==n.start)
        }
      }
      
 return {kind,original:text,parts:kind==='diary'?parts.map(p=>({...p,
    body:p.spans.map(s=>text.slice(s.start,s.end)).join('\n')})):[]}
}

return Object.freeze({analyze,structure,admit12,parseShortcut,markdown15});
})();

  // Only store coordinates for optional ordered block metadata, never another copy of the prose.
  function blockMap(text,raw){
    if(!Array.isArray(raw?.blocks)||!raw.blocks.length) return;
    const locate=(list,code)=>{
      let at=0;
      const out=[];
      for(const b of list){
        const v=code?b:b?.text;
        if(typeof v!=='string') return;
        const start=text.indexOf(v,at);
        if(start<0 || (!code && text.slice(at,start).trim())) return;
        at=start+v.length;
        out.push({start,end:at,tag:code?'':String(b.tag||'P').toUpperCase()});
      }
      if(!code && text.slice(at).trim()) return;
      return out;
    };
    const blocks=locate(raw.blocks,false),code=locate(Array.isArray(raw.code)?raw.code:[],true);
    if(blocks&&code) return {blocks,code};
  }
  function bodyInput(parts,projection,text){
    const ranges=projection?.spans??[{start:0,end:text.length,sourceStart:0,sourceEnd:text.length}];
    if(parts.length!==ranges.length) throw Error('projection');
    const base={text,cuts:ranges.slice(1).map(s=>s.start)};
    const blocks=[],code=[];
    for(const [i,p] of parts.entries()){
      const r=ranges[i],map=p.layout||p.raw?.layout;
      if(text.slice(r.start,r.end)!==p.text.slice(r.sourceStart,r.sourceEnd)) throw Error('source');
      if(!map) return base;
      for(const k of ['blocks','code']) for(const b of map[k]){
        if(b.end<=r.sourceStart && b.end>b.start) continue;
        const start=r.start+Math.max(0,b.start-r.sourceStart),end=r.start+b.end-r.sourceStart;
        if(end>r.end||start>end) return base;
        const value=text.slice(start,end);
        if(k==='blocks') blocks.push({tag:b.tag,text:value});
        else if(value.trim()) code.push(value);
      }
    }
    return {...base,formatted:true,blocks,code};
  }
  // Without DOM metadata use only an explicit journal heading or a framed log.
  // Keep the entire suffix, including signatures, translations and postscripts.
  function plainStart(text){
    if(/^[ \t]*(?:\x60{3,}|~{3,}|<pre\b|<code\b)/im.test(text)) return 0;
    const header=/^(?:INFO|TEXT)\r?\n(?=[^\r\n])/gm;
    const matches=[];
    for(const m of text.matchAll(header)){
      const start=m.index+m[0].length;
      const head=text.slice(start,start+320);
      const named=/^[^\r\n]{0,32}(?:의\s*일기|의\s*일지|일기장|다이어리|diary|journal)\s*(?:\r?\n|$)/iu.test(head);
      const framed=/^[^\r\n]{0,24}[═─━=]{6}/u.test(head) &&
        /(?:\b(?:logbook|log|diary|journal)\b|일기|일지)/iu.test(head);
      if(!named&&!framed) continue;
      const prefix=text.slice(0,m.index).trim();
      if(!prefix) return start;
      if(!/^(?:상태\s*창|status|hud)\r?\n/i.test(prefix) ||
        !/(?:\d{1,2}:\d{2}|📍|위치|호감도|HP\s*[:\d])/i.test(prefix.slice(0,350)) ||
        !/(?:일기장|다이어리|노트|펜을|만년필|페이지|서랍|책상)/.test(prefix) ||
        !/(?:그는|그녀는|그가|그녀가|[가-힣]{2,}[은는이가] )/.test(prefix) ||
        /^(?:INFO|TEXT|추신|오늘은|나는 |내가 |[^\n]{0,15}의 일기|[┌-╿]{3})/mu.test(prefix)) continue;
      matches.push(start);
    }
    return matches.length===1?matches[0]:0;
  }
  function prepareReading(input,projection){
    const c={afterSeams:input.text,seams:projection?.seams||[]};
    if(input.formatted) return {input,edits:[]};

 let s=c.afterSeams, edits=[], f='\x60\x60\x60', cuts=c.seams.map(x=>x.at+x.sep.length);
 function edit(i,j,r,why){edits.push({i,j,width:r.length,why});s=s.slice(0,i)+r+s.slice(j);cuts=cuts.map(k=>k<=i?k:k>=j?k+r.length-j+i:i+r.length)}
 {
 let h=s.match(/(?:^|\n)\[\/\/\]: # \(Never describe (?:the [^()\n]{1,60} actions, dialogues, or feelings predictively\.|or predict user's dialogue, actions, or thoughts\.)\)\s*$/);
 if(h)edit(h.index,s.length,'','comment')
 }
 {
 for(let k=cuts.length-1;k>=0;k--){
 const at=c.seams[k].at,j=cuts[k],l=s.slice(0,at),r=s.slice(j);
 const fences=x=>[...x.matchAll(/^[ \t]*\x60{3}([^\x60\n]*)$/gm)];
 const left=fences(l),right=fences(r),label=right[0]?.[1]?.trim(),prior=left.at(-1)?.[1]?.trim();
 if(!r.includes('\n')||left.length%2!==1||right.length%2!==0||right[0]?.index!==0||right.at(-1)?.[1]?.trim()||c.seams[k].reason!=='code')continue;
 let rest=r.slice(r.indexOf('\n')+1),tail=l.split('\n').at(-1),start=at,sep='\n',why='fence';
 if(label&&label.toLowerCase()!=='text'){
 if(!prior||label!==prior+' (계속)')continue;
 const border=rest.match(/^([═─━]{6,})\n\n/);
 if(!border||!l.includes(border[1])||!rest.slice(border[0].length).startsWith(tail)||tail.length<5)continue;
 rest=rest.slice(border[0].length);why='continued';
 }
 if(tail.trim().length>=4&&rest.startsWith(tail)&&/[\p{L}]/u.test(tail)&&!/[.!?。]$/u.test(tail)&&rest[tail.length]&&rest[tail.length]!=='\n'){
 start-=tail.length;sep='';why+='-repeat';
 }else if(/^[.)!?，。]/.test(rest)||(/이$/.test(tail)&&/^었[가-힣]/.test(rest))){sep='';why+='-join'}
 else if(/^\s*\[[^\]]?\]\s+[A-Za-z]+$/.test(tail)&&/^[a-z]/.test(rest)){sep=' ';why+='-space'}
 edit(start,j+r.length-rest.length,sep,why)
 }
 let p=s.match(/^P\.S\.\x60{3}\r?$/im);
 if(p&&(s.split(f).length-1)%2===1&&s.slice(p.index+7).includes('\n'+f))edit(p.index+4,p.index+7,'','ps');
 }

    return {input:{...input,text:s,cuts},edits};
  }
  // Invert text edits to keep the original comparison and source ranges exact.
  function sourceRanges(ranges,edits){
    for(let k=edits.length-1;k>=0;k--){
      const {i,j,width}=edits[k], limit=i+width;
      const next=[];
      for(const {start,end} of ranges){
        if(start<i) next.push({start,end:Math.min(end,i)});
        if(end>limit) next.push({start:Math.max(start,limit)+j-limit,end:end+j-limit});
      }
      ranges=next;
    }
    return ranges;
  }
  function readingLabels(input,edits){
    const labels=[];
    let open=null;
    for(const m of input.text.matchAll(/^[ \t]*(\x60{3,}|~{3,})[ \t]*([^\x60~\r\n]*)\r?$/gm)){
      const label=m[2].trim();
      if(open){
        if(m[1]===open.key&&!label){open.end=m.index;open=null;}
        continue;
      }
      const at=m.index+m[0].indexOf(label,m[0].indexOf(m[1])+m[1].length);
      open={key:m[1],label,start:m.index,end:input.text.length,at};
      if(label&&/(?:일기|일지|다이어리|diary|journal|logbook)/iu.test(label)) labels.push(open);
    }
    return spans=>labels.filter(l=>spans.some(p=>p.start<l.end&&p.end>l.start))
      .map(l=>({label:l.label,ranges:sourceRanges([{start:l.at,end:l.at+l.label.length}],edits)}));
  }


  function diaryReading(entry,projection,text,key) {
    const {link,response,request}=entry;
    if(link?.provisional) return {kind:'pending'};
    try {
      const parts=link?.parts?.length?link.parts:[response];
      const {input,edits}=prepareReading(bodyInput(parts,projection,text),projection);
      const prompt=request.text.replace(token,(_,id,name)=>'/'+name.trim().replace(/^[/／]/,''));
      const result=DiaryBody.analyze(input,{request:prompt,commands:[key]});
      let mode=input.formatted?'blocks':/^[ \t]*(?:\x60{3,}|~{3,})/m.test(text)?'markdown':'text';
      if(!edits.length && mode==='text' && result.kind==='diary' && result.parts.length===1 && result.parts[0].body===text){
        const start=plainStart(text);
        if(start){
          mode='inferred';
          result.parts=[{spans:[{start,end:text.length}],body:text.slice(start),confidence:'review'}];
        }
      }
      if(result.kind!=='diary') return {kind:result.kind,mode};
      const labelsFor=readingLabels(input,edits),sections=[];
      const first=result.parts[0],image=first?.body.match(/^!\[(?:기본::\d+)?\]\(https:\/\/[^()\s]+\)\r?\n(?:\r?\n)?(?=╔|\*\*\[|═)/);
      if(image){
        let n=image[0].length;
        const spans=[];
        for(const p of first.spans){
          if(n<=0){spans.push(p);continue;}
          if(n>=p.end-p.start){n-=p.end-p.start+1;continue;}
          spans.push({start:p.start+n,end:p.end});n=0;
        }
        if(spans.length&&spans.map(p=>input.text.slice(p.start,p.end)).join('\n')===first.body.slice(image[0].length)){
          first.spans=spans;first.body=first.body.slice(image[0].length);
        }
      }
      const spans=[],sources=[];
      let end=0;
      for(const part of result.parts){
        if(!part.body.trim()) throw Error('empty');
        const mapped=sourceRanges(part.spans,edits);
        const section={labels:labelsFor(part.spans),spans:mapped};
        sections.push(section);
        const sourceIndex=sources.length;
        for(const {start,end:stop} of mapped){
          if(!Number.isInteger(start)||!Number.isInteger(stop)||start<end||stop<=start||stop>text.length) throw Error('range');
          spans.push({start,end:stop});
          end=stop;
          const ranges=projection?.spans??[{start:0,end:text.length,sourceStart:0}];
          for(const [i,r] of ranges.entries()){
            const a=Math.max(start,r.start),b=Math.min(stop,r.end);
            if(a>=b) continue;
            const x=r.sourceStart+a-r.start,y=x+b-a;
            if(parts[i].text.slice(x,y)!==text.slice(a,b)) throw Error('mapping');
            sources.push({index:i,start:x,end:y});
          }
        }
        section.sources=sources.slice(sourceIndex);
      }
      const body=result.parts.map(p=>p.body).join('\n\n');
      if(!sources.length || !body.trim()) throw Error('empty');
      return {kind:'diary',mode,body,spans,sources,sections,repairs:edits.map(e=>e.why),count:result.parts.length,
        changed:body!==text,review:result.parts.some(p=>p.confidence?.includes('review'))};
    }catch {return {kind:'error'};}
  }
// ansi-regex 5.0.1
// MIT License
// 
// Copyright (c) Sindre Sorhus <sindresorhus@gmail.com> (sindresorhus.com)
// 
// Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:
// 
// The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.
// 
// THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
// 
// 
// strip-ansi 6.0.1
// MIT License
// 
// Copyright (c) Sindre Sorhus <sindresorhus@gmail.com> (sindresorhus.com)
// 
// Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:
// 
// The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.
// 
// THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
// 
// 
// emoji-regex 8.0.0
// Copyright Mathias Bynens <https://mathiasbynens.be/>
// 
// Permission is hereby granted, free of charge, to any person obtaining
// a copy of this software and associated documentation files (the
// "Software"), to deal in the Software without restriction, including
// without limitation the rights to use, copy, modify, merge, publish,
// distribute, sublicense, and/or sell copies of the Software, and to
// permit persons to whom the Software is furnished to do so, subject to
// the following conditions:
// 
// The above copyright notice and this permission notice shall be
// included in all copies or substantial portions of the Software.
// 
// THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
// EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
// MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
// NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE
// LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION
// OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION
// WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
// 
// 
// is-fullwidth-code-point 3.0.0
// MIT License
// 
// Copyright (c) Sindre Sorhus <sindresorhus@gmail.com> (sindresorhus.com)
// 
// Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:
// 
// The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.
// 
// THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
// 
// 
// string-width 4.2.3
// MIT License
// 
// Copyright (c) Sindre Sorhus <sindresorhus@gmail.com> (sindresorhus.com)
// 
// Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:
// 
// The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.
// 
// THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
// 
// 
// markdown-it 12.3.2
// Copyright (c) 2014 Vitaly Puzrin, Alex Kocharin.
// 
// Permission is hereby granted, free of charge, to any person
// obtaining a copy of this software and associated documentation
// files (the "Software"), to deal in the Software without
// restriction, including without limitation the rights to use,
// copy, modify, merge, publish, distribute, sublicense, and/or sell
// copies of the Software, and to permit persons to whom the
// Software is furnished to do so, subject to the following
// conditions:
// 
// The above copyright notice and this permission notice shall be
// included in all copies or substantial portions of the Software.
// 
// THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
// EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES
// OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
// NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT
// HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY,
// WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING
// FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR
// OTHER DEALINGS IN THE SOFTWARE.
// 
// 
// 
// V5 · local scope only. Third-party notices in LICENSES.txt.
// Scene geometry is independent of the reader width. Intervals are half-open
// UTF-16 spans, left/right are approximate display columns from V5 graphemes.
const DiaryScenes=(()=>{
  'use strict';
  const wave=/^\s*~+(?:\s+~+)+\s*$/u;
  const stroke=/^\s*[│┃|]\s*$/u;
  const pointer=/^\s*[▲▼↑↓⇧⇩](?:\s|$)/u;
  const arrow=/(?:<[-=─━]+>|[+]?[-=─━]{2,}>|<[-=─━]{2,}|←|→|↔|⇔|⇒|⇐|⟶|⟷)/gu;
  const box=/[┌┏╔╭└┗╚╰][─━═┬┳╦┴┻╩]+[┐┓╗╮┘┛╝╯]|\+[-=]{3,}\+/gu;
  const artKind=k=>k==='art'||k==='face'||k==='emoji';
  const middle=a=>(a.left+a.right)/2;
  const distance=(a,b)=>Math.max(a.left-b.right,b.left-a.right,0);
  function closest(a,list,limit){
    let best,score=Infinity;
    for(const b of list){
      const d=distance(a,b);
      if(d>limit)continue;
      const s=d*3+Math.abs(middle(a)-middle(b))*.25;
      if(s<score){score=s;best=b}
    }
    return best;
  }
  function analyze(text,rows,rels=[]){
    const scenes=[], flags=[], lines=rows.map(r=>r.t??text.slice(r.x,r.x+r.length));
    for(const {k,A,B} of rels){
      if(k==='그림'||k==='부분 그림'){
        for(const a of A)flags[a.i]='art';
        for(const b of B)flags[b.i]??='caption';
      }
    }
    const info=rows.map((r,i)=>{
      const t=lines[i],has=k=>r.k.includes(k);
      const frame=has('테두리')&&(/[┌┏╔╭└┗╚╰┐┓╗╮┘┛╝╯├┣╠┤┫╣]/u.test(t)||/^\s*[│┃║|].*[│┃║|]\s*$/u.test(t)||/^\s*\+[-=]+\+\s*$/.test(t));
      // A run of short headings, quotes and checkboxes can match V5's
      // multi-line symbol heuristic. A textual marker does not imply ink.
      const leading=t.match(/^\s*(?:#{1,6}|>+|[-*+•]|\d+[.)])\s+(.+)$/u);
      const literal=/^\s*(?:[*_~]{1,3}[^*_~\n]+[*_~]{1,3}|\x60[^\x60]*\x60)\s*$/u.test(t);
      const normal=!frame&&(has('체크')||leading&&/[\p{L}\p{N}]/u.test(leading[1])&&
        !/^\s*(?:[-+*]\s+)?[A-Za-z0-9]\s+[-+*](?:\s|$)/u.test(leading[1])||
        literal&&/[\p{L}\p{N}]/u.test(t)&&!/[\\/|]/u.test(t));
      if(normal)return {r,t,plain:true,adjacent:false};
      const draw=flags[i]==='art'||has('그림')||wave.test(t);
      const stem=stroke.test(t)||pointer.test(t);
      const complex=has('화살표')&&(/^\s*(?:←|→|<--|-->)|\[.*\]/.test(t)||has('카오모지')||has('이모지'))||/^\s*[─━]+>/.test(t);
      const adjacent=stem||draw||frame||complex||flags[i]==='caption';
      return {r,t,frame,draw,stem,complex,adjacent};
    });
    for(let i=0;i<info.length;i++){
      const o=info[i];
      if(o.plain||o.adjacent||!o.t.trim()||o.t.length>160||o.r.k.some(k=>['목록','체크','코드 경계','구분선'].includes(k)))continue;
      const before=info[i-1],after=info[i+1];
      if(before?.stem||after?.stem||before?.draw&&(/^\s{2,}[\p{L}\[(（"“]/u.test(o.t)||/^\s*\*?[\[(（]/.test(o.t))||
        after?.complex&&/^\s*\[/.test(o.t))o.adjacent=true;
    }
    for(let i=0;i<info.length;i++){
      if(!info[i].adjacent)continue;
      let last=i;
      while(info[last+1]?.adjacent)last++;
      const block=info.slice(i,last+1);
      if(block.some(o=>o.frame||o.draw||o.complex||o.stem&&last>i)){
        // Bound extra work on long machine-generated rows. V5 tags remain available.
        if(block.every(o=>o.t.length<=4096))scenes.push(build(block,scenes.length));
      }
      i=last;
    }
    return scenes;
  }
  function build(block,id){
    const parts=[],links=[],byLine=new Map(),bands=[];
    const first=block[0].r.i,last=block.at(-1).r.i;
    const framed=block.some(o=>o.frame), hasArt=block.some(o=>o.draw);
    const state=last>first||framed?'confirmed':'candidate';
    const scene={id,first,last,start:block[0].r.x,end:block.at(-1).r.x+block.at(-1).t.length,
      state,why:framed?'모서리와 세로선의 위치를 행별로 대조':hasArt?'기존 그림 범위와 인접 행의 기호·정렬':'기호의 방향과 인접한 설명',parts,links};
    function link(a,b,kind,why,state='confirmed'){
      if(a&&b&&a!==b)links.push({from:a.id,to:b.id,kind,why,state});
    }
    let leftMargin=Infinity;
    for(const o of block){
      o.cells=o.r.c??DiaryStructureV5.cells(o.t);
      leftMargin=Math.min(leftMargin,o.cells.find(c=>c.v.trim())?.x??Infinity);
    }
    for(const o of block){
      const {r,t,cells,draw,frame,stem}=o, {i,x}=r;
      const list=[];byLine.set(i,list);
      const marks=new Array(t.length);
      function mark(p,e,kind,role,why,protect=false,confidence='confirmed'){
        marks.fill({kind,role,why,protect,state:confidence},p,e);
      }
      function matches(re,...args){
        for(const m of t.matchAll(re))mark(m.index,m.index+m[0].length,...args);
      }
      for(const a of r.a)if(a.k==='그림'||a.k==='부분 그림')mark(a.p,a.e,'art','그림 획','인접한 그림의 기호 영역',true);
      if(wave.test(t))mark(0,t.length,'art','물결','공백을 사이에 둔 물결 무늬',true);
      if(draw){
        matches(/\*[-_]{2,}[\p{L}\p{N}()]{1,6}[-_]{2,}\*/gu,'art','그림 획','짧은 중심 양쪽에 놓인 반복 획',true);
        matches(/\[[^\]\r\n]{1,100}\]/gu,'label','이름표','그림에 붙은 대괄호 문구');
        matches(/[(（][^()（）]*[\p{L}\d]{2}[^()（）]*[)）]/gu,'label','부연','괄호 속 문자 설명');
        matches(/(?<!\S)(?:\*{1,3}|~{2}|_{1,2})[\p{L}][^*~_\n]*[*~_]+(?=\s|$)/gu,'text','서식 문구','공백 뒤의 서식과 문자');
      }else matches(/\[[^\]\r\n]{2,100}\]/gu,'label','이름표','장면에 인접한 대괄호 문구');
      for(const a of r.a){
        if(a.k==='카오모지')mark(a.p,a.e,'face','얼굴','얼굴 기호의 쌍',true);
        if(a.k==='이모지')mark(a.p,a.e,'emoji','그림 문자','문자소 단위의 그림 문자',true);
      }
      if(frame){
        matches(/[│┃║|┤├┫┣╠╣]/gu,'frame','칸막이','같은 틀 안의 세로 경계',true);
        matches(/[├┣╠][─━═┼╋╬]+[┤┫╣]/gu,'frame','구획선','좌우 모서리를 잇는 내부 선',true);
        matches(box,'frame','틀 경계','대응하는 양끝 모서리와 수평선',true);
        // A table separator ends at the outer corners. A cable starts
        // inside the first box and stops before the second box's contents.
        for(const m of t.matchAll(/(?<=[├┣╠])[─━═]{2,}(?=[┤┫╣])/gu)){
          const p=m.index,e=p+m[0].length;
          if(/[│┃║][^│┃║]*\S/.test(t.slice(0,p-1))&&/\S[^│┃║]*[│┃║]/.test(t.slice(e+1))){
            mark(p-1,p,'frame','칸막이','왼쪽 틀의 접합점',true);
            mark(p,e,'line','연결선','마주 보는 안쪽 두 모서리 사이의 선',true);
            mark(e,e+1,'frame','칸막이','오른쪽 틀의 접합점',true);
          }
        }
      }
      matches(arrow,'line','화살표','선과 방향 기호의 결합',true);
      if(stem)matches(/[▲▼↑↓⇧⇩│┃|]/gu,'line','세로 연결','인접 행과 같은 열의 수직 기호',true);
      for(const m of t.matchAll(/(?<!\S)(?:vs\.?|[+=≠×÷≈])(?=\s|$)/giu)){
        const p=m.index,e=p+m[0].length;
        if(!t.slice(0,p).trim()||!t.slice(e).trim()||!/^vs/i.test(m[0])&&!/\p{Extended_Pictographic}|[\p{L}\d]{2}|[()]/u.test(t))continue;
        mark(p,e,'operator','연산·비교','양쪽이 분리된 비교 기호',true);
      }
      const segments=[];
      // A range begins and ends at grapheme boundaries, even when a tag crosses
      // only the base character of a combined emoji or a decomposed syllable.
      const plain={kind:'text',role:frame?'칸 안 글':'문구',why:frame?'테두리 내부의 문자열':'그림 또는 선에 인접한 문자열',protect:false,state:'candidate'};
      for(const [j,c] of cells.entries()){
        let m=c.v.trim()?marks[c.p]||plain:null;
        const prev=segments.at(-1);
        // A label is a single selectable phrase, not one relation per word.
        if(!m&&c.w===1&&prev?.m&&['text','label'].includes(prev.m.kind)){
          const after=cells[j+1];
          if(after?.v.trim()&&(marks[after.p]||plain)===prev.m)m=prev.m;
        }
        if(prev&&prev.m===m){prev.e=c.e;prev.right=c.x+c.w}
        else segments.push({p:c.p,e:c.e,left:c.x,right:c.x+c.w,m});
      }
      for(const a of segments){
        const {p,e,left,right,m}=a;
        const item={id:parts.length,i,p,e,start:x+p,end:x+e,left,right,group:null,...m};
        if(!m)Object.assign(item,{kind:'space',role:'문구 공백',protect:false,state:'confirmed',why:'글자 사이의 공백'});
        if(m?.kind==='line'){
          const v=t.slice(p,e);
          item.direction=/^<.*>$|[↔⇔⟷]/.test(v)?'both':/^[<←⇐]/.test(v)?'left':/[>→⇒⟶]$/.test(v)?'right':
            /[▼↓⇩]/.test(v)?'down':/[▲↑⇧]/.test(v)?'up':null;
        }
        parts.push(item);list.push(item);
      }
    }
    // Vertical projection of empty columns distinguishes internal holes from
    // persistent gutters. A closed pair such as /     \ keeps its own gap.
    const occupied=new Map();
    for(const [i,list] of byLine)occupied.set(i,list.filter(z=>z.kind==='space'&&z.p&&z!==list.at(-1)&&z.right-z.left>=2));
    const tOf=a=>block[a.i-first].t.slice(a.p,a.e);
    for(const [i,list] of byLine){
      const frame=block[i-first].frame;
      for(let j=0;j<list.length;j++){
        const a=list[j];
        if(a.kind!=='space')continue;
        const prev=list[j-1],next=list[j+1],size=a.right-a.left;
        const gap=(role,why,protect=false,state='confirmed')=>Object.assign(a,{role,why,protect,state});
        if(!prev){gap('들여쓰기','공통 왼쪽 여백 '+leftMargin+'열, 나머지는 행별 위치',true);a.flex=Math.min(leftMargin,a.right);continue}
        if(!next){gap('끝 여백','행 마지막 빈 공간');continue}
        if([prev,next].some(b=>['operator','line'].includes(b.kind))){gap('연결 간격','연산 또는 연결 기호 옆의 공백');continue}
        if(frame&&(prev.kind==='frame'||next.kind==='frame')){
          gap(prev.kind==='frame'&&next.kind==='frame'&&size>2?'열·틀 간격':'틀 안 정렬','수직 경계 옆의 공백');continue;
        }
        if(artKind(prev.kind)&&artKind(next.kind)){
          const aligned=size>=2&&[i-1,i+1].some(k=>occupied.get(k)?.some(b=>Math.min(a.right,b.right)-Math.max(a.left,b.left)>=2));
          const closed=/[(/\[|]$/u.test(tOf(prev))&&/^[)\\\]|]/u.test(tOf(next));
          const gutter=!closed&&(size>=5||size>=2&&aligned&&(prev.kind==='emoji'||next.kind==='emoji'||/[~=_]{3}/.test(tOf(prev)+tOf(next)))||size>=3&&aligned&&/[()]|[\p{L}\d]/u.test(tOf(prev)+tOf(next)));
          if(gutter)gap('그림 간격',aligned?'인접 행에도 반복된 빈 열':'넓은 그림 사이의 공간',false,aligned?'confirmed':'candidate');
          else gap('그림 내부','형태를 구성하는 기호 사이',true);
        }else if(artKind(prev.kind)||artKind(next.kind))gap('설명 간격','그림과 글이 만나는 공백');
        else if(size>=3)gap('열 간격','서로 떨어진 두 문구',false,'candidate');
      }
    }

    // Assign compact component numbers independently of the row segmentation.
    // Top/bottom edges pair by column, not by the contents of the label.
    let number=0;
    const open=[];
    for(const [i,list] of byLine){
      for(const a of list){
        if(a.kind==='frame'&&a.role==='틀 경계'){
          const value=tOf(a), top=/^[┌┏╔╭]/.test(value),bottom=/^[└┗╚╰]/.test(value);
          const find=open.findLastIndex(b=>Math.abs(b.left-a.left)<=1&&Math.abs(b.right-a.right)<=2&&b.i<i);
          if(!top&&find>=0){
            const b=open.splice(find,1)[0];
            a.group=b.group;link(b,a,'상하 테두리','좌우 위치가 일치하는 닫힌 틀');continue;
          }
          if(!bottom){
            const parent=open.findLast(b=>b.left<a.left&&b.right>a.right);
            a.group=number++;open.push(a);
            if(parent)link(parent,a,'틀 포함','외곽선 안에 다시 열린 틀');
            continue;
          }
        }
        if(a.kind==='space'||a.kind==='line'||a.kind==='operator')continue;
        const parent=open.findLast(b=>b.left<=a.left+1&&b.right>=a.right-3);
        if(parent){
          if(a.kind==='frame')a.group=parent.group;
          else if(a.kind==='art'&&/[\p{L}\p{N}]{2}/u.test(tOf(a)))Object.assign(a,{kind:'text',role:'칸 안 글',protect:false,why:'닫힌 틀의 문자 구간'});
          if(a.kind==='text'||a.kind==='label')a.group=parent.group;
          link(parent,a,'틀 포함','열 범위에 포함되는 내부 구간');
        }
      }
      const current=[],previous=bands.at(-1)||[];
      let band;
      for(const a of list){
        if(a.kind==='space'&&a.role==='그림 내부')continue;
        if(!artKind(a.kind)){band=null;continue}
        if(!band){
          band={left:a.left,right:a.right,items:[]};
          current.push(band);
        }
        band.items.push(a);band.right=a.right;
      }
      const used=new Set();
      for(const b of current){
        let prior=closest(b,previous.filter(z=>!used.has(z)),2);
        if(!prior&&bands.length>=2){
          const gap=closest(b,(byLine.get(i-1)||[]).filter(p=>p.kind==='label'),0);
          if(gap)prior=closest(gap,bands.at(-2).filter(z=>!used.has(z)&&!previous.some(v=>v.group===z.group)),0);
        }
        b.group=prior?.group??number++;
        if(prior){
          used.add(prior);
          const gap=prior.items[0].i<i-1;
          link(prior.items[0],b.items[0],'세로 정렬',gap?'중간 문구와 같은 표시 열':'인접 행에서 겹치는 표시 열',gap||distance(b,prior)?'candidate':'confirmed');
        }
        b.items.forEach((a,j)=>{
          a.group=b.group;
          if(j)link(b.items[0],a,'그림 포함','그림 내부 공백 또는 연속 기호');
        });
      }
      bands.push(current);
    }
    for(const a of open){a.state='held';a.why='짝이 맞는 닫힌 테두리 미확인'}
    const visual=a=>artKind(a.kind)||a.kind==='frame';
    const words=a=>a.kind==='text'||a.kind==='label';
    for(const [i,list] of byLine){
      const row=bands[i-first], prior=bands[i-first-1]||[], earlier=bands[i-first-2]||[];
      const nearest=(a,step)=>{
        for(let j=i+step;j>=first&&j<=last&&Math.abs(j-i)<=5;j+=step){
          const node=closest(a,byLine.get(j).filter(b=>visual(b)||words(b)),3);
          if(node)return node;
        }
      };
      for(let j=0;j<list.length;j++){
        const a=list[j],prev=list[j-1];
        if(a.kind==='line'||a.kind==='operator'){
          const vertical=a.role==='세로 연결';
          const before=list.slice(0,j),after=list.slice(j+1);
          const operand=b=>visual(b)||words(b);
          let left=vertical?closest(a,(byLine.get(i-1)||[]).filter(p=>p.role==='세로 연결'),1)||nearest(a,-1):before.findLast(operand);
          let right=vertical?closest(a,(byLine.get(i+1)||[]).filter(p=>p.role==='세로 연결'),1)||nearest(a,1):after.find(operand);
          if(a.kind==='operator'&&left?.kind==='emoji'&&right?.kind==='emoji'&&tOf(left)===tOf(right)){
            const outerLeft=before.slice(0,before.indexOf(left)).findLast(operand);
            const outerRight=after.slice(after.indexOf(right)+1).find(operand);
            if(outerLeft&&outerRight){
              link(a,left,'양끝 장식','기호 좌우의 동일한 그림 문자');
              link(a,right,'양끝 장식','기호 좌우의 동일한 그림 문자');
              left=outerLeft;right=outerRight;
            }
          }
          const reverse=['up','left'].includes(a.direction);
          const kind=a.kind==='operator'?'연산·비교':a.direction==='both'?'양방향 연결':a.direction?'방향 연결':'연결';
          if(!left||!right){a.state='held';a.why+=' · 한쪽 끝 미확인'}
          if(!vertical||left?.role!=='세로 연결'||a.direction)link(reverse?right:left,a,kind,'기호 앞뒤에서 가장 가까운 구간',a.state);
          if(!vertical||right?.role!=='세로 연결'||!right.direction)link(a,reverse?left:right,kind,'기호 앞뒤에서 가장 가까운 구간',a.state);
          if(vertical&&after.some(words))link(a,after.find(words),'연결 문구','수직 방향 기호 옆의 문구','candidate');
          const above=closest(a,prior,0);
          if(above&&a.kind==='line'&&!vertical)link(above.items[0],a,'연결 표식','연결선 위의 그림','candidate');
          if(a.role==='연결선'){
            const label=closest(a,(byLine.get(i+1)||[]).filter(words),0);
            if(label)link(a,label,'연결 문구','선 바로 아래 겹치는 문구','candidate');
          }
          continue;
        }
        if(a.kind==='space'&&a.role==='그림 내부'){a.group=prev?.group;continue}
        if(!words(a)||a.group!=null)continue;
        const inRow=closest(a,row,10);
        let over=closest(a,prior,3);
        if(!over&&earlier.length){
          const anchor=closest(a,(byLine.get(i-1)||[]).filter(b=>words(b)&&b.group!=null),1);
          if(anchor)over=earlier.find(b=>b.group===anchor.group);
        }
        const parent=over&&(!inRow||distance(a,over)<distance(a,inRow))?over:inRow;
        if(parent){
          a.group=parent.group;
          const relation=parent===over?'아래 문구':'옆 문구';
          if(a.kind==='text'&&a.role==='문구')a.role=relation;
          link(parent.items[0],a,relation,'그림 경계와 가까운 정렬 위치','candidate');
        }
      }
    }
    return scene;
  }
  return Object.freeze({analyze});
})();

const DiaryStructureV5=(()=>{
'use strict';
let impl,displayCells;
function initialize(){
const {md,width,emoji}=createLocalDependencies();
const seg=new Intl.Segmenter('und',{granularity:'grapheme'}),widths=new Map(),emojiSet=new Map();
function kind(c){
 if(/^\s+$/u.test(c))return c==='\t'?'탭':'공백'
 if(!emojiSet.has(c))emojiSet.set(c,emoji().test(c))
 if(emojiSet.get(c))return '이모지'
 for(let [re,k] of [[/\p{Script=Hangul}/u,'한글'],[/\p{Script=Latin}/u,'라틴'],[/\p{Script=Cyrillic}/u,'키릴'],[/\p{Script=Han}/u,'한자'],[/[\p{Script=Katakana}\p{Script=Hiragana}]/u,'가나'],[/\p{N}/u,'숫자'],[/\p{L}/u,'기타 문자'],[/[\u2500-\u257f]/,'괘선'],[/\p{P}/u,'문장부호'],[/\p{Cf}/u,'제어 문자']])if(re.test(c))return k
 return '기호'
}
displayCells=t=>{const r={c:[]};let x=0;
 for(let {segment:v,index:p} of seg.segment(t)){
 if(!widths.has(v))widths.set(v,width(v))
 let w=v==='\t'?4-x%4:widths.get(v)
 r.c.push({p,e:p+v.length,v,x,w,k:kind(v)});x+=w
 }
 widths.clear();emojiSet.clear();return r.c;};
function scanRows(s){
 let rows=[],groups=[],tags=new Set()
 for(let m of s.matchAll(/([^\r\n]*)(\r\n?|\n|$)/g)){
 if(!m[0])continue
 let [,t,nl]=m,r={i:rows.length,x:m.index,t,nl,c:[],a:[],k:[],links:[]},x=0
 rows.push(r)
 for(let {segment:v,index:p} of seg.segment(t)){
 if(!widths.has(v))widths.set(v,width(v))
 let w=v==='\t'?4-x%4:widths.get(v)
 r.c.push({p,e:p+v.length,v,x,w,k:kind(v)});x+=w
 }
 }
 function mark(r,k,p=0,e=r.t.length,why='',q=false){
 if(!r.k.includes(k))r.k.push(k);tags.add(k)
 r.a.push({k,p,e,why,q})
 }
function group(i,j,k,note){groups.push({i,j,k,note})}
 // Mask only the first character of a wave candidate for the Markdown
 // parser. Keep the original rows and UTF-16 offsets for every other pass.
 // A real closer may be much longer than its opener.
 const trailing=/^([ \t]*(?:>[ \t]?)*)(~{3,})(.*)$/;
 let cleaned=null,opening=0;
 for(const r of rows){
   const m=r.t.match(trailing);
   if(!m)continue;
   const info=m[3].trim(),size=m[2].length;
   if(!info&&opening&&size>=opening){opening=0;continue}
   if(!info.includes('~')&&(info||size<=6))opening=size;
   if(info.includes('~')||!info&&size>6){
     const p=m[1].length;
     (cleaned??=rows.map(x=>x.t+x.nl))[r.i]=r.t.slice(0,p)+'·'+r.t.slice(p+1)+r.nl;
     mark(r,'물결 무늬',p,r.t.trimEnd().length,'긴 반복 또는 간격을 둔 물결. 코드 시작 보류',true)
   }
 }
 for(let b of md.parse(cleaned?cleaned.join(''):s,{})){
 if(!b.map||b.type==='inline'||b.type==='paragraph_open'||!rows[b.map[0]])continue
 let [i,end]=b.map,j=Math.min(rows.length,end)-1
 if(b.type==='fence'){
 let close=j>i&&rows[j].t.replace(/^(?:\s*>\s*)+/,'').trim().match(/^(\x60{3,}|~{3,})$/)?.[1]
 let paired=close&&close[0]===b.markup[0]&&close.length>=b.markup.length
 mark(rows[i],'코드 경계',0,rows[i].t.length,'시작 기호 '+b.markup)
 if(paired)mark(rows[j],'코드 경계',0,rows[j].t.length,'닫는 기호')
 else mark(rows[i],'검토',0,rows[i].t.length,'닫는 기호 미확인',true)
 for(let h=i+1;h<=j-(paired?1:0);h++)mark(rows[h],'블록 내부',0,rows[h].t.length,(i+1)+'행에서 시작')
 group(i,j,'코드 블록',paired?'시작과 끝 확인':'끝 확인 필요')
 }else{
 let label=({heading_open:'제목 문법',blockquote_open:'인용문',bullet_list_open:'글머리 목록',ordered_list_open:'번호 목록',table_open:'표 문법',hr:'수평선',code_block:'들여쓴 코드'})[b.type]
 if(label){mark(rows[i],'마크다운',0,rows[i].t.length,label);if(j>i)group(i,j,label,'markdown-it')}
 }
 }
 for(let r of rows){
 let {t}=r
 function matches(re,k,why,q=false){for(let m of t.matchAll(re))mark(r,k,m.index,m.index+m[0].length,why,q)}
 if(!t.trim())mark(r,'빈 줄')
 matches(/^(?:[ \t]*>[ \t]?)+/g,'인용','행 앞 > 기호. 그림일 가능성도 있음',true)
 matches(/^[ \t]*(?:>[ \t]*)*(?:[-*•]\s*)?(?:\[[ ✓✔VvxX✗☑]\]|[☑☐☒□])(?=\s|$)/gu,'체크','줄 앞의 칸 기호. 상태는 추정하지 않음')
 matches(/^\s*(?:>\s*)*(?:[-*•▪●]|\d+[.)])(?=\s)/gu,'목록','행 앞 기호와 공백',true)
 matches(/^\s*\[\/\/\]:\s*#\s*\(.*\)\s*$/gu,'숨김 표기','대괄호와 #, 괄호의 조합')
 matches(/(?:[★☆⭐]\uFE0F?[ \t]*){2,}/gu,'별점','별 모양이 연속됨',true)
 matches(/<[-=]+|[-=]+>|[←→↑↓↔⇒▶]/gu,'화살표','방향 기호')
 matches(/[-─═━=_·~*]{5,}/gu,'구분선','선 모양 기호 5개 이상',true)
 matches(/[┌┐└┘╔╗╚╝║│┃╠╣├┤┏┓┗┛]+/gu,'테두리','모서리 또는 세로 괘선',true)
 matches(/\*\*[^*]+\*\*|~~[^~]+~~|__[^_]+__/gu,'강조 기호','대칭 기호의 범위',true)
 matches(/!\[[^\]]*\]\([^)]*\)/gu,'이미지 문법','이미지 링크 모양. 접속하지 않음')
 for(let m of t.matchAll(/(?<!\p{L})(?:[A-Z][ \t]+){3,}[A-Z](?!\p{L})/gu))mark(r,'간격 문자',m.index,m.index+m[0].length,'공백 제외 후보 '+m[0].replace(/\s/g,''),true)
 let stack=[]
 for(let c of r.c){
 if(c.k==='이모지')mark(r,'이모지',c.p,c.e,'emoji-regex')
 if('([（【{'.includes(c.v))stack.push(c)
 let z=')]）】}'.indexOf(c.v)
 if(z>=0&&stack.length&&stack.at(-1).v==='([（【{'[z]){
 let o=stack.pop(),inside=t.slice(o.e,c.p),before=t.slice(0,o.p)
 mark(r,'괄호쌍',o.p,c.e,/[a-zа-я]{2}/i.test(before)&&/[가-힣]/.test(inside)?'앞에 라틴·키릴 문자열, 안에 한글. 번역 또는 부연 가능':'같은 행에서 여닫는 기호 대응')
 }
 }
 let scripts=[...new Set(r.c.map(c=>c.k).filter(k=>['한글','라틴','키릴','한자','가나','기타 문자'].includes(k)))]
 if(scripts.length>1)mark(r,'복수 문자 체계',0,t.length,scripts.join(' + '))
 }

 const has=(r,k)=>r?.k.includes(k)
 const faces=/[•◣◢￣¬｀´╬˘◜◝°˃˂⇀↼ÒÓ✖◉ᵕಠఠ■●★눈ㅇㅠㅜಥʘ･・᷄᷅ꐦˊˋ≧≦≖ᗒᗕ˙＾ʕʔ◡◕▀◔ｰ⊙ﾟˆ✧▔ゝ∂]/u
 function face(t){
 let u=t.replace(/\s/g,'')
 return !/^[★☆⭐\uFE0F]+$/u.test(u)&&!/[A-Za-z]{3}|\d{2}|[가-힣]{3}/.test(u)&&!/^[_\\\/]+$/.test(u)&&
 (([...u].filter(c=>faces.test(c)).length>=2)||(/^[^a-z]{0,2}[oOTxX^;>ಠ][_.\-﹏ㅅωᴥ︵‿ᗜ^][oOTxX^;<ಠ]/.test(u))||/^(?:[-_][-_.‿][-_]|[´｀]-ω-|>ω・|つ﹏<|><|[-]ω-|-\.-|[.]{2};|．．;|[´｀]_[ゝω][\x60´]|╯°□°)/.test(u))
 }
 for(let r of rows){
 let t=r.t
 for(let m of t.matchAll(/(?:[ᕙᕦっヽヾ╰＼凸ʕ])?[（(]([^()（）\n]{2,19})[）)](?:[ᕗᕤづっノ凸╯／ツ♡]+)?|ʕ[^ʔ\n]{1,13}ʔ/gu)){
 if(face(m[1]??m[0]))mark(r,'카오모지',m.index,m.index+m[0].length,'얼굴 기호 배열과 바깥 동작 기호. 괄호도 별도 보존',true)
 }
 function add(re,k,w,q=true){for(let m of t.matchAll(re))mark(r,k,m.index,m.index+m[0].length,w,q)}
 add(/(?<![\p{L}\d])(?:[:;=8][-^']?[)D(Pp]|XD|T_T|ㅠㅠ+|ㅜㅜ+)(?![\p{L}\d])/gu,'문자 이모티콘','독립된 눈·입 기호')
 add(/[\u2801-\u28ff]{2,}|[█▀▄▌▐░▒▓]{2,}/gu,'점자·블록','점자 또는 블록 문자의 반복',false)
 add(/[Ａ-Ｚａ-ｚ０-９]{2,}/gu,'전각 문자열','전각 문자 연속',false)
 add(/(?:\p{L}[\u0334-\u0338\u0300-\u036f]+){2,}/gu,'결합 문자열','연속된 결합 부호. 글리치 또는 발음 표기 가능')
 add(/[✧✦⋆★☆♥♡•·ﾟ*~彡♪♫✿❀]{3,}|(?:[✧✦⋆★☆♥♡♪♫]\s*){3,}/gu,'장식열','장식용 기호 반복')
 add(/(?:[←→↑↓↔⇒]|[-=]+>)(?:[^←→↑↓↔⇒\n]{1,25})(?:[←→↑↓↔⇒]|[-=]+>)/gu,'도식','여러 방향 표지 사이에 다른 내용이 있음')
 add(/(?:^|[║│|]\s*)\s*[\p{L}][\p{L} ._/-]{0,24}\s*[:：](?=\s*\S)/gu,'항목명','행 앞 또는 틀 안의 짧은 문자열 뒤 콜론')
 add(/(?<![\d])\d{1,4}[./-]\d{1,2}[./-]\d{1,4}(?!\d)|\b\d{1,2}:\d{2}(?::\d{2})?\b/gu,'숫자 서식','날짜·시각처럼 구분 기호가 있는 숫자')
 add(/^(?:\s*>\s*)*\s*(?:\[[^\]\n]{1,60}\]|【[^】]{1,60}】)\s*$/gu,'독립 라벨','괄호 한 쌍이 독립 행을 감쌈')
 add(/^\s*>?\s*(?:[-+•*]\s+)?(?:\[[✓✔VvXx✗ ]\]|[☐☑☒□])(?=\s|$)/gu,'칸 표지','목록 머리에 놓인 칸 기호',false)
 let l=t.replace(/^\s*>\s+/,'').replace(/^\s*[║┃│]\s*/,'').replace(/\s*[║┃│]\s*$/,'').trim()
 if(l.startsWith('\x60')&&l.endsWith('\x60'))l=l.slice(1,-1).trim()
 let p=t.indexOf(l),arrow=l.search(/<--+|←|→/),e=arrow>0?arrow:l.length
 for(let m of l.matchAll(/\s{2,}(?=["“(]?[a-zA-Z가-힣]{2}|["“])/gu))if(m.index>0)e=Math.min(e,m.index)
 let a=l.slice(0,e).trimEnd(),u=a.replace(/\s/g,''),fc=has(r,'카오모지')
 let art=!/^\|[^|]+\|[^|]+\|$/.test(l)&&!/^\|{2}\s*\[/.test(l)&&!/^\|+$/.test(u)&&!(r.k.some(k=>['체크','칸 표지','코드 경계','숨김 표기','목록','숫자 서식'].includes(k))&&e===l.length)&&u.length>=2&&u.length<65&&!/[a-zA-Z가-힣]{3}|[0-9]{2}/.test(u)&&!/^[-_~=─═━*#·.<>!]+$/.test(u)&&!/[╔╗╚╝┌┐└┘]/.test(u)&&
 (fc||((u.match(/[\\\/|()_><.╰╯┼┴┬~\x60'*]/g)||[]).length>=2&&/[\\\/|()_><╰╯┼┴┬]/.test(u)))
 let col=r.c.find(c=>c.p===p)?.x??0
 r.box={p,e:p+a.length,left:col,right:col+width(a),art,fc}
 if((art||/^(?:\p{Extended_Pictographic}[\ufe0f‍ ]*)+$/u.test(a))&&a&&e<l.length){
 let j=p+e;if(e===arrow)j+=l.slice(e).match(/^(?:<--+|←|→)/)[0].length
 while(j<t.length&&/\s/.test(t[j]))j++
 if(j<p+l.length){r.right=j;mark(r,'좌우 배치',p,p+a.length,'왼쪽 기호 영역',true);mark(r,'오른쪽 구간',j,p+l.length,'기호 영역과 간격 또는 화살표로 분리됨',true)}
 }
 if(/^\s*[│┃|]\s*$/.test(t)&&/^\s*[▼↓]/.test(rows[r.i+1]?.t||'')){for(let v of [r,rows[r.i+1]])mark(v,'도식',0,v.t.length,'세로선 아래에 방향 표지',true)}
 }
 function touches(a,b){return a.art&&b.art&&Math.max(a.left,b.left)<=Math.min(a.right,b.right)+2}
 for(let i=0;i<rows.length;i++){
 let a=rows[i].box;if(!a.art)continue
 let j=i;while(j+1<rows.length&&touches(rows[j].box,rows[j+1].box))j++
 let many=j>i&&rows.slice(i,j+1).some(v=>!v.box.fc)
 if(many)group(i,j,'문자 그림','이웃 행에서 기호 영역의 예상 열이 겹치거나 두 칸 이내')
 for(let h=i;h<=j;h++){
 let v=rows[h],z=v.box
 if(!many&&z.fc)continue
 if(!many&&!/[\\/|_]/.test(v.t.slice(z.p,z.e))&&!has(v,'점자·블록'))continue
 mark(v,'그림',z.p,z.e,many?'인접 행과 열이 이어지는 그림 영역':'고립된 기호 밀집 영역',true)
 if(!many)mark(v,'검토',z.p,z.e,'인접 행과 연결되지 않은 그림 후보',true)
 v.a=v.a.filter(a=>!(a.p>=z.p&&a.e<=z.e&&['구분선','강조 기호','인용','장식열'].includes(a.k)))
 v.k=[...new Set(v.a.map(a=>a.k))]
 }
 i=j
 }
 for(let r of rows){
 if(has(r,'별점'))r.a=r.a.filter(a=>a.k!=='장식열'||!r.a.some(b=>b.k==='별점'&&a.p<b.e&&a.e>b.p))
 if(has(r,'칸 표지')&&!has(r,'체크'))mark(r,'체크',0,r.a.find(a=>a.k==='칸 표지').e,'목록 속 칸 표지',true)
 r.a=r.a.filter(a=>a.k!=='칸 표지')
 if(has(r,'체크')&&has(r,'목록'))r.a=r.a.filter(a=>a.k!=='목록')
 r.k=[...new Set(r.a.map(a=>a.k))]
 }
 if(rows.map(r=>r.c.map(c=>c.v).join('')+r.nl).join('')!==s||rows.some(r=>r.c.some(c=>s.slice(r.x+c.p,r.x+c.e)!==c.v)||r.a.some(a=>a.p<0||a.e>r.t.length||a.e<a.p)))throw Error('위치 불일치')
 return {rows,groups,tags:[...new Set(rows.flatMap(r=>r.k))]}
}
function scanFeatures(s){const {rows,groups}=scanRows(s)
 const has=(r,k)=>r?.a.some(a=>a.k===k),of=(r,k)=>r.a.filter(a=>a.k===k)
 function put(r,k,p,e,why,q=true){
 while(p<e&&/\s/.test(r.t[p]))p++
 while(e>p&&/\s/.test(r.t[e-1]))e--
 if(e<=p||r.a.some(a=>a.k===k&&a.p===p&&a.e===e))return
 r.a.push({k,p,e,why,q})
 }
 function drop(r,...ks){r.a=r.a.filter(a=>!ks.includes(a.k))}
 function full(r,k,why){put(r,k,0,r.t.length,why)}
 function group(i,j,k,note){if(j>i&&!groups.some(g=>g.i===i&&g.j===j&&g.k===k))groups.push({i,j,k,note})}
 const col=(r,p)=>r.c.find(c=>c.p===p)?.x??width(r.t.slice(0,p))
 const block=r=>!r||!r.t.trim()||['코드 경계','숨김 표기','이미지 문법','독립 괄호행','구분선'].some(k=>has(r,k))
 const protectedAt=(r,p)=>r.a.some(a=>['그림','카오모지','문자 이모티콘','화살표','숫자 서식','이미지 문법','숨김 표기','코드 경계','테두리','별점'].includes(a.k)&&a.p<=p&&p<a.e)
 for(let r of rows){
 let t=r.t
drop(r,'전각 문자열')
 for(let a of [...r.a]){
 if(a.k==='독립 라벨')a.k='독립 괄호행'
 if(a.k==='좌우 배치'){a.k='왼쪽 구간';full(r,'좌우 배치','같은 행에서 왼쪽과 오른쪽 구간이 나뉨')}
 if(a.k==='카오모지'){
 let b=t.slice(0,a.p).match(/[（(][\\/＼／]\s*$/),c=t.slice(a.e).match(/^\s*[\\/／＼][)）]/)
 if(b&&c){a.p-=b[0].length;a.e+=c[0].length;a.why='안쪽 얼굴과 양옆의 팔·외곽 괄호'}
 }
 }
 function scan(re,k,w,q=true){for(let m of t.matchAll(re))put(r,k,m.index,m.index+m[0].length,w,q)}
 scan(/[Ａ-Ｚａ-ｚ０-９]+/gu,'전각 문자열','전각 영문 또는 숫자. 한 글자 포함',false)
 scan(/[！-／：-＠［-｀｛-～]+/gu,'전각 기호','전각 문장부호와 기호',false)
 scan(/[\u{1D400}-\u{1D7F5}]+/gu,'장식 영문','수학용 영숫자 영역 문자. 일반 표기 후보는 NFKC로 확인',false)
 if(has(r,'숨김 표기')||has(r,'이미지 문법')||has(r,'코드 경계'))continue
 scan(/"[^"\n]+"|“[^”\n]+”|「[^」]+」|『[^』]+』|‘[^’]+’|(?<![\p{L}\d])'[^'\n]+'(?!\p{L})/gu,'따옴표쌍','짝을 이루는 인용 기호. 발화 여부 미확정',false)
 for(let m of t.matchAll(/(?<![\p{L}\p{N}*_])([*_])(?=[^\s*_])([^*\n]+?)(?<![\s*_])\1(?![\p{L}\p{N}*_])/gu))
 if(/\p{L}/u.test(m[2])&&!protectedAt(r,m.index)&&!m[2].includes(m[1]))put(r,'강조 기호',m.index,m.index+m[0].length,'단일 별표 또는 밑줄이 내용을 감쌈')
 let edge=t.match(/^[\s║│┃>]*([★☆✧✦⋆｡˚ﾟ✈︎️彡♪♫♡♥·*~✨❀✿][★☆✧✦⋆｡˚ﾟ✈︎️彡♪♫♡♥·*~✨❀✿ ]{0,18})([\p{L}\d].*?)([★☆✧✦⋆｡˚ﾟ✈︎️彡♪♫♡♥·*~✨❀✿][★☆✧✦⋆｡˚ﾟ✈︎️彡♪♫♡♥·*~✨❀✿ ]{0,18})[\s║│┃]*$/u)
 if(edge&&/\p{L}/u.test(edge[2])&&!/^[*~]+$/.test(edge[1])&&[...edge[1]].some(c=>c.trim()&&edge[3].includes(c))){
 for(let p of [t.indexOf(edge[1]),t.lastIndexOf(edge[3])])put(r,'양끝 장식',p,p+(p===t.indexOf(edge[1])?edge[1]:edge[3]).length,'행 양쪽에 공통 장식 기호가 있음')
 }
 let n=t.match(/^[\s>║│【[*★☆✧✦#-]*(\d{1,3}[.)])(?=\s+\S)/u)
 if(n)put(r,'번호 표지',n[0].length-n[1].length,n[0].length,'행 앞 또는 장식 안쪽의 숫자와 마침표·괄호')
 let speech=t.match(/^(\s*)([（(][^()）]{1,18}[)）])\s*([<〈])\s*(?=["“「'])/)
 if(speech&&has(r,'카오모지')){
 let p=speech[1].length,e=p+speech[2].length,j=t.indexOf(speech[3],e)
 r.box={art:true,fc:true,p,e,left:col(r,p),right:col(r,e)};r.right=j+1
 put(r,'왼쪽 구간',p,e,'말풍선 앞의 얼굴');put(r,'화살표',j,j+1,'발화 앞의 단일 방향 기호');put(r,'오른쪽 구간',j+1,t.length,'말풍선 옆 문자열');full(r,'좌우 배치','얼굴과 발화 구간')
 if(rows[r.i-1]?.box.art&&rows[r.i+1]?.box.art){
 for(let v of rows.slice(r.i-1,r.i+2)){
 put(v,'그림',v.box.p,v.box.e,'상하 기호와 가운데 얼굴이 이어짐');v.a=v.a.filter(a=>a.k!=='검토'||!a.why.includes('인접 행'))}
 group(r.i-1,r.i+1,'문자 그림','얼굴 위아래의 연속 영역')
 }}
 r.a=r.a.filter(a=>!(a.k==='강조 기호'&&!/[\p{L}\p{N}]/u.test(t.slice(a.p,a.e))))
 }
 // Adjacent rows with repeated symbol islands, sharing vertical gaps.
 for(let i=0;i<rows.length;i++){
 let r=rows[i],wave=r.t.match(/[~≈∼～]{4,}/u)
 if(!wave||!r.t.slice(0,wave.index).trim()||!r.t.slice(wave.index+wave[0].length).trim())continue
 let cells=[]
 for(let v of rows.slice(i,i+8)){
 let m=v.t.match(/[~≈∼～]{4,}/u);if(!m||Math.abs(m.index-wave.index)>3||m.index<2)break
 let end=m.index+m[0].length,start=end+v.t.slice(end).search(/\S/)
 if(start<end||!/[\\/_|]/.test(v.t.slice(start,start+2)))break
 let right=v.t.slice(start).match(/^(?:\/ *\\|\\ *\/|\/_+\\|_+\|_+|[|\\/_]+(?: +[|\\/_]+)*)/)
 if(!right||!v.t.slice(0,m.index).trim()||/[\p{L}]{2}/u.test(v.t.slice(0,m.index)))break
 cells.push([v,m.index,end,start,start+right[0].length])
 }
 if(cells.length<2)continue
 for(let [v,a,b,c,d] of cells){
 drop(v,'목록','그림','구분선','장식열','왼쪽 구간','좌우 배치','오른쪽 구간','강조 기호','검토')
 for(let [n,[p,e]] of [[0,a],[a,b],[c,d]].entries())put(v,'그림',p,e,'연속된 기호 영역 '+(n+1)+'열')
 full(v,'다중 열','반복되는 물결과 그 좌우에 별도 기호 영역이 이어짐')
 if(v.t.slice(d).trim()){full(v,'좌우 배치','여러 기호 영역과 오른쪽 내용');put(v,'왼쪽 구간',0,d,'왼쪽 그림 구역');put(v,'오른쪽 구간',d,v.t.length,'오른쪽 잔여 구역');v.right=d}
 }
 group(i,i+cells.length-1,'다중 열','왼쪽·물결·오른쪽을 각각 추적');i+=cells.length-1
 }
 for(let r of rows){
 const t=r.t
 if(has(r,'숨김 표기')||has(r,'이미지 문법')||has(r,'코드 경계'))continue
 for(let m of t.matchAll(/[|｜:：;；/／·]|[-–—]/gu)){
 let p=m.index,z=m[0],b=t.slice(0,p),a=t.slice(p+1)
 if(protectedAt(r,p)||!b.trim()&&!/[:：]/.test(z)||!a.trim()||/https?:\/\/\S*$/i.test(b)||/^[/:]/.test(a)&&z===':')continue
 if(/[|｜]/.test(z)?!(/[\p{L}\p{N}\p{Extended_Pictographic}]/u.test(t)):!(/[:：;；]/.test(z)?/^\s/.test(a)||/\p{L}$/u.test(b)&&/^\p{L}/u.test(a):/\s$/.test(b)&&/^\s/.test(a)))continue
 put(r,'구분자',p,p+1,'항목 사이 기호. 표의 열·단어·설명 경계 여부는 문맥에 따라 다름')
 }
 if(has(rows[r.i-1],'구분선')&&has(rows[r.i+1],'구분선')&&!block(r)){
 full(r,'구분선 사이','위와 아래의 구분선으로 격리된 한 행');group(r.i-1,r.i+1,'구분선 사이','양쪽의 선과 내부 행')
 }
 }
for(let r of rows)r.k=[...new Set(r.a.map(a=>a.k))];return {rows,groups}}
const ko=/[가-힣]/,other=/[\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]{2}/u
function classify(s){
 let features=scanFeatures(s),rows=features.rows.map(r=>({...r,links:[],a:r.a.filter(a=>!['대응 후보','연속 문단','여러 줄 괄호','표 후보','일반 문자열','그림','검토','좌우 배치','왼쪽 구간','오른쪽 구간','다중 열'].includes(a.k)).map(a=>({...a}))}))
 let groups=features.groups.filter(g=>/구분선 사이|코드 블록/.test(g.k)),rels=[],channels=new Map(),art=[]
 const part=(r,p=0,e=r.t.length)=>({i:r.i,p,e}),txt=a=>rows[a.i].t.slice(a.p,a.e),trim=a=>{let t=txt(a);return {...a,p:a.p+t.search(/\S|$/),e:a.p+t.trimEnd().length}},has=(r,k)=>r?.a.some(a=>a.k===k)
 function mark(a,k,why,q=true){
 let r=rows[a.i];if(a.e>a.p&&!r.a.some(b=>b.k===k&&b.p===a.p&&b.e===a.e))r.a.push({k,p:a.p,e:a.e,why,q})
 }
 function link(k,A,B,why,zone=''){
 let parts=A.concat(B),i=Math.min(...parts.map(x=>x.i)),j=Math.max(...parts.map(x=>x.i))
 rels.push({k,A,B,why,zone,i,j});groups.push({k:k+(zone?' · '+zone:''),i,j,note:why})
 }
 let grid=null,frame=0
 function push(a,id,zone){
 let t=txt(a);if(!t.trim())return
 if(!channels.has(id))channels.set(id,[])
 channels.get(id).push({...trim(a),zone})
 }
 const bars=/[│┃║｜|]/g
 for(let r of rows){
 let {i,t}=r,u=rows[i-1],v=rows[i+1]
 for(let a of r.a.filter(a=>a.k==='목록'))a.p+=t.slice(a.p,a.e).search(/\S|$/)
 if(!/[\p{L}\d]/u.test(t)||/^\s*[-–—]\s+.+\s[-–—]\s*$/.test(t))r.a=r.a.filter(a=>a.k!=='목록')
 let edge=t.match(/^[\s│┃║]*([★☆✦✧♥♡✿♠♦✈✨])\s*[\[({【「].+[\])}】」]\s*\1[\s│┃║]*$/u)
 if(edge)for(let p of [t.indexOf(edge[1]),t.lastIndexOf(edge[1])])mark(part(r,p,p+edge[1].length),'양끝 장식','괄호 묶음 양끝의 같은 기호')
 if(/[┏┌╔╭][─━═]+/.test(t)){
 let n=(t.match(/[┏┌╔╭]/g)||[]).length,c=(t.match(/[┳┬╦]/g)||[]).length+1
 grid={i,n,c,lines:[]};frame++
 }
 if(grid){
 let {n,c}=grid
 if(!t.trim()||i-grid.i>100||(!/[╭╰┌┏╔┝├┣╠┗└╚│┃║]/.test(t)&&!has(r,'구분선')))grid=null
 else{
 let type=n>1?'나란한 틀':c>1?'표 후보':'테두리'
 if(type!=='테두리')mark(part(r),type,n>1?'각각 닫힌 상단선이 나란히 있음':'상단 분기와 내부 열을 함께 추적')
 r.frame=true;let opening=i===grid.i?t.search(/[┏┌╔╭]/):0;grid.lines.push(part(r,Math.max(0,opening)));if(opening>0&&t.slice(0,opening).trim())mark(trim(part(r,0,opening)),'항목명','框 앞의 외부 표기'.replace('框','틀'))
 if(/^\s*[├┣╠┝]/.test(t))frame++
 if(/^\s*[┗└╚╰]/.test(t)){link(type,grid.lines,[],'위아래 외곽선과 내부 행을 한 영역으로 유지');let edge=t.search(/[┘╝┛]\s{2,}\S/);if(edge>=0){let a=trim(part(r,edge+1));mark(a,'오른쪽 구간','틀 바깥의 이어지는 글');push(a,'out','틀 밖');let z=rows[i+1];if(z&&z.t.search(/\S/)>=edge-5&&ko.test(z.t)){push(part(z),'out','틀 밖');z.external=true}}
 grid=null;continue}
 }}
 if(r.external||!t.trim()||['숨김 표기','코드 경계','이미지 문법'].some(k=>has(r,k))||/^\s*[┏┌╔├┣╠└┗╚]/.test(t))continue
 let b=[...t.matchAll(bars)].map(m=>m.index)
 if(grid&&grid.c===1&&grid.n===1&&b.length>2)b=[b[0],b.at(-1)];let pipe=!grid&&b.length>=3&&/^\s*[|｜│┃║].+[|｜│┃║]\s*$/.test(t)&&[u,v].some(z=>z&&(z.t.match(bars)||[]).length===b.length)&&[u,r,v].some(z=>z&&/[\p{L}\d]{2}/u.test(z.t))
 if((grid||pipe)&&b.length>=2){
 let multi=grid?.n>1
 if(grid&&b.length===2)r.inner=part(r,b[0]+1,b[1]);if(pipe)mark(part(r),'표 후보','반복되는 세로선과 문자 내용')
 for(let h=0;h<b.length-1;h+=multi?2:1){
 let a=part(r,b[h]+1,b[h+1]),zone=multi?(h/2+1)+'번 틀':b.length===2?'틀 안':(h+1)+'열'
 if(b.length>2)mark(a,'칸',zone+' · 외곽선 사이의 범위',false)
 push(a,'box'+frame+'-'+h+'-'+b.length,zone)
 }
 if(b.at(-1)+1<t.trimEnd().length){let a=trim(part(r,b.at(-1)+1));mark(a,'오른쪽 구간','틀 밖의 문구');push(a,'out','틀 밖');link('좌우 배치',[part(r,0,b.at(-1)+1)],[a],'외곽선 뒤의 글을 별도로 보존')}
 continue
 }
 if(!has(r,'구분선'))push(part(r),'main','본문')
 }

 // Grid cells use estimated display columns. Offsets in annotations stay in the original line.
 const X=(r,p)=>r.c.find(c=>c.p===p)?.x??width(r.t.slice(0,p))
 function shape(a){
 let x=txt(a).trim(),z=x.normalize('NFKC')
 if(/^[（(ʕ].{1,9}[）)ʔ]$/u.test(x)&&!/[A-Za-z가-힣0-9]{2}/u.test(x)&&/[\p{S}\p{Lm}\p{Sk}]/u.test(x))return true
 if(!x||/^(?:[-=─━═*~]{6,}|[₩$#]{4,}|[┌└╔╚┏┗├┝╠┣╭╰].*[┐┘╗╝┓┛┤╣┫╮╯]|[+][-+=]+[+])$/u.test(x)||/^(?:[-=]+>|[←→]|[✓✔✗]|[📎🔗👥🔈]\uFE0F?｜)/u.test(x)||/^[^\p{L}]{1,5}｜/u.test(x))return false
 if(/^[|│][^|│]+[|│]$/u.test(x)&&!/[가-힣A-Za-z]{2}/.test(x))return true
 if(/^[\/\\][^\/\\]{1,14}[\\\/]$/.test(x)||/^[_.'-]{3,}$/.test(x)&&/[_.'']/u.test(x))return true
 if(/^[★☆✧✦◇◆]$/u.test(x))return true
 if(/[█▇▓▒░]{2}/.test(x)&&/\p{L}{2}/u.test(x))return false
 if(/^([^\p{L}\d]*)(?:\[[✓✔xX ]?\]|[•▪●])\s*$/u.test(x))return false
 let q=z.replace(/^[zZ]{2,}\s+|[zZ]{2,}$/g,''),chars=q.replace(/[\s\p{L}\p{N}]/gu,'')
 if(/[\p{L}\d]{3}/u.test(q)||/[\p{L}\d]/u.test(q)&&q.replace(/[^\p{L}\d]/gu,'').length>5)return false
 return (chars.length>=2||/^[\/\\]\s+\S$/u.test(x))&&/[^\s:：,;!?'"“”]/.test(chars)
 }
 const candidates=[]
 function consider(r,a,scope){
 let raw=txt(a),i=r.i,w=trim(a);if(!raw.trim()||has(r,'숨김 표기')||has(r,'코드 경계')||has(r,'이미지 문법'))return
 let s=txt(w),begin=w.p,end=w.e,cut=end,tail=end,code=false,aux=[],extra=[]
 // Adjacent short headings and checklist entries do not form a drawing.
 // Require a content cue so a star, hash or slash in a drawing can remain ink.
 if(/^(?:>\s*)*(?:#{1,6}\s+(?=.*[\p{L}\p{N}])|(?:[-+*]|\d+[.)])\s+(?:\[[ xXvV✓✔✗☑]\]|[☐☑☒□])(?:\s|$)|[*_~]{1,3}[\p{L}\p{N}])/u.test(s))return
 if(/^(\x60+).+\1/.test(s)){
 let tok=md.parseInline(s,{})[0]?.children?.[0]
 if(tok?.type==='code_inline'){let n=tok.markup.length,y=s.indexOf(tok.markup,n);if(y>n){begin+=n;cut=w.p+y;tail=cut+n;code=true}}
 }
 let gutter=0,geom=false
 if(!code){
 // Keep parallel drawings in the same scene, but separate their labels.
 let labels=[...s.matchAll(/\[[^\]]*\p{L}[^\]]*\]/gu)]
 if(labels.length>=2&&shape(part(r,begin,begin+labels[0].index))&&shape(part(r,begin+labels[0].index+labels[0][0].length,begin+labels[1].index))){
 let prev=begin
 for(let m of labels){let b=begin+m.index;extra.push(trim(part(r,prev,b)));aux.push(part(r,b,b+m[0].length));prev=b+m[0].length}
 geom=true
 }
 let vs=s.match(/\s{2,}([^\s]*\s*VS\.?\s*[^\s]*)\s{2,}/i)
 if(vs&&shape(part(r,begin,begin+vs.index))){let e=begin+vs.index+vs[0].length;extra=[trim(part(r,begin,begin+vs.index)),trim(part(r,e,end))];aux=[trim(part(r,begin+vs.index,e))];geom=true}
 if(/^[|│].+[|│]$/.test(s)&&[rows[i-1],rows[i+1]].some(y=>y&&/^\s*[|│].+[|│]\s*$/.test(y.t)))geom=true
 let box=s.match(/^[|│][^|│]{1,35}[|│](?=\s{2,}\S)/u)
 if(!geom&&box&&[rows[i-1],rows[i+1]].some(v=>v&&/^\s*[|│_]/.test(v.t))){cut=tail=begin+box[0].length;geom=true}
 if(!geom){
 let arrow=s.search(/(?:<[-=]{1,}|←|⇐|↖|↙|<\s*["“가-힣A-Za-z])/u)
 if(arrow>0&&shape(part(r,begin,begin+arrow))){cut=tail=begin+arrow}
 else {
 let multi=/[~_]{4,}/.test(s)&&/(\S\s{2,}){3}/.test(s)
 for(let m of s.matchAll(/\s{2,}|\s+(?=[(（*<“"])/gu)){
 let l=s.slice(0,m.index),right=s.slice(m.index+m[0].length)
 if(!shape(part(r,begin,begin+m.index))&&!(multi&&/^['"“]/.test(right)))continue
 if(/^([*#+~])\s/.test(l)&&right.startsWith(l[0])&&/^\S\s{2,}\S/.test(right))continue
 if(multi&&/^(?:[\[（(]|[~_\\\/])/u.test(right))continue
 // A short core between matching arms is part of the surrounding
 // drawing. Keep a following, separately spaced caption independent.
 if(/^([*#_~])[-=─━]{2,}[\p{L}\p{N}]{1,4}[-=─━]{2,}\1(?=\s{2,}|$)/u.test(right))continue
 if(!/^(?:[^\p{L}\p{N}]{0,8})[\p{L}\p{N}]{2}/u.test(right)&&!/^["“][A-Za-z]/u.test(right))continue
 if(/^[\p{Extended_Pictographic}\uFE0F\s]+$/u.test(l)&&!/[★☆]/.test(l))continue
 cut=begin+m.index;tail=cut+m[0].length;gutter=width(m[0]);break
 }
 if(multi&&/[_~]{4}/.test(s))geom=true
 }
 }}
 let left=trim(part(r,begin,cut)),x=txt(left)
 let border=/^[|│]\s+.{1,28}\s+[|│]$/.test(x)&&[rows[i-1],rows[i+1]].some(o=>o&&/^\s*[|│].*[|│]\s*$/.test(o.t))
 if(code&&!border&&/[\p{L}\p{N}]{2}/u.test(x)&&!/[│┃║█▓▒░]/u.test(x))return
 const arms=/([*#_~])[-=─━]{2,}[\p{L}\p{N}]{1,4}[-=─━]{2,}\1$/u.test(x)
 if(!geom&&!shape(left)&&!border&&!/^[_]{3,}$/.test(x)&&!(arms&&shape(part(r,begin,begin+x.search(/[*#_~][-=─━]{2,}[\p{L}\p{N}]/u)))))return
 if(!geom&&!code&&/^\s*(?:[-*•]\s+)?[\p{L}]{2}/u.test(x)&&!/^z{2,}\s/i.test(x))return
 if(/^[.:\-–—]+$/.test(x)&&!x.includes('.')||/^[(（][가-힣]+[）)]$/.test(x))return
 let A=(extra.length?extra:[left]).filter(a=>a.e>a.p),B=(aux.length?aux:[trim(part(r,tail,end))]).filter(a=>a.e>a.p)
 if(!A.length)return
 candidates[i]={i,A,B,scope,code,geom,gutter,start:X(r,left.p),end:X(r,left.e),x,weak:border&&/\p{L}/u.test(x)}
 }
 // Frame discovery precedes the local symbol pass.
 for(let r of rows){
 let {i,t}=r
 if(/^\s*[+][-+=]{4,}[+]\s*$/.test(t)){
 let j=i+1;while(j<rows.length&&/^\s*\|.*\|\s*$/.test(rows[j].t))j++
 if(j>i+1&&/^\s*[+][-+=]{4,}[+]\s*$/.test(rows[j]?.t||'')){
 let A=rows.slice(i,j+1).map(y=>trim(part(y)));link('테두리',A,[],'상하단의 모서리와 안쪽 세로선')
 for(let a of A){let y=rows[a.i];y.frame=true;mark(a,'테두리','닫힌 문자 틀');if(a.i>i&&a.i<j)y.inner=part(y,a.p+1,a.e-1)}
 }}
 if(/^\s*([^\p{L}\p{N}\s])\1{5,}\s*$/u.test(t)&&!/^[-=~─━═*]/.test(t.trim())){
 let j=rows.findIndex(y=>y.i>i+1&&y.i<i+9&&y.t.trim()===t.trim())
 if(j>0&&rows.slice(i+1,j).every(y=>/[:：]/.test(y.t))){
 let A=rows.slice(i,j+1).map(y=>trim(part(y)));link('장식 구역',A,[],'같은 기호의 두 선과 내부 항목')
 for(let a of A){rows[a.i].decor=true;mark(a,'장식 구역','같은 장식선으로 감싼 항목')}
 }}
 }
 for(let r of rows){
 if(r.decor||r.external)continue
 if(r.inner)consider(r,r.inner,'틀 안')
 else if(!r.frame&&!has(r,'칸'))consider(r,part(r),'본문')
 }
 for(let i=0;i<candidates.length;i++){
 let h=candidates[i];if(!h)continue
 let j=i
 while(candidates[j+1]&&candidates[j+1].scope===h.scope&&candidates[j+1].start<=candidates[j].end+4&&candidates[j+1].end>=candidates[j].start-4)j++
 let chunk=candidates.slice(i,j+1)
 if(!chunk.some(v=>!v.weak&&/[_|\\\/∧╱╲()（）*★☆▀-▟~⠁-⣿]/u.test(v.x)||v.geom||v.code))continue
 if(i===j&&!has(rows[i],'점자·블록')&&!(features.rows[i].k.includes('그림')&&/[_|\\\/]{2}/.test(h.x)))continue
 let A=chunk.flatMap(v=>v.A),B=chunk.flatMap(v=>v.B)
 let parallel=chunk.some(v=>v.A.length>1),many=parallel||chunk.some(v=>v.geom||/(\S\s{2,}){3}/.test(v.x))
 let edge=chunk.at(-1).end,start=B.length?Math.min(...B.map(a=>X(rows[a.i],a.p))):0
 let space=0
 if(B.length&&!parallel){
 let maxEnd=Math.max(...chunk.map(v=>v.end))
 // Project occupied columns across the candidate region, ignoring outer frames.
 let filled=new Set()
 for(let a of A.concat(B))for(let c of rows[a.i].c)if(c.p>=a.p&&c.p<a.e&&c.v.trim())for(let n=0;n<c.w;n++)filled.add(c.x+n)
 if(start>maxEnd)for(let x=maxEnd;x<start&&!filled.has(x);x++)space++
 if(!many&&space<2&&!chunk.some(v=>v.geom)){
 let bands=chunk.map(v=>v.A[0]).filter(a=>a&&txt(a).length>=3)
 let gaps=new Map()
 for(let a of bands){let r=rows[a.i];for(let m of txt(a).matchAll(/\s{3,}(?=\S)/g)){let p=a.p+m.index,e=p+m[0].length
 if(!shape({...a,e:p})||!/\p{L}{2}/u.test(r.t.slice(e,a.e)))continue
 let x=X(r,e);if(Math.abs(start-x)>6)continue
 gaps.set(a,[p,e])
 }}
 for(let [a,[p,e]] of gaps)if(!B.some(b=>b.i===a.i)){B.push({...a,p:e});a.e=p}
 B.sort((a,b)=>a.i-b.i)
 }
 }
 // Continue a caption independently of the drawing.
 if(!parallel&&B.length&&B.at(-1).i===j){
 for(let k=j+1;k<=j+10&&rows[k]&&!candidates[k];k++){
 let r=rows[k],z=trim(r.inner||part(r)),v=txt(z),last=txt(B.at(-1)),col=X(r,z.p)
 if(!v||!/\p{L}/u.test(v)||has(r,'코드 경계')||has(r,'구분선')||has(r,'칸')||col<edge-1||Math.abs(col-X(rows[B.at(-1).i],B.at(-1).p))>7||/^[^\p{L}]{0,4}[\p{Lu} ]{2,}[:：]/u.test(v))break
 if(!/^[（(“"가-힣a-z]/u.test(v)&&!/[,(（]$/.test(last))break
 B.push(z);r.captionOnly=true
 }}
 let why=(h.scope==='틀 안'?'틀 내부 · ':'')+(chunk.some(v=>v.code)?'백틱 안쪽 코드 · ':'')+(parallel?'나란한 기호와 설명을 별도 범위로 보존':space>=2?'그림과 글 사이에 최소 '+space+'열의 빈 공간':'인접 행의 가로 범위와 기호 연결')
 for(let a of A){
 let r=rows[a.i];r.art=true;r.a=r.a.filter(v=>!['목록','구분자','구분선'].includes(v.k)||v.p>=a.e||v.e<=a.p)
 mark(a,'그림',why);if(many)mark(a,'다중 열','한 장면의 기호 덩어리')
 if(B.some(b=>b.i===a.i)){mark(a,'왼쪽 구간','그림 영역');mark(part(r),'좌우 배치','같은 줄의 그림과 문구')}
 if(i===j)mark(a,'검토','한 행만 검출되어 이웃 기호 연결이 불확실함')
 }
 for(let a of B){
 mark(a,'그림 옆 글',a.i>j?'앞선 설명의 들여쓰기와 글 흐름이 이어짐':'기호 영역 옆의 문구')
 mark(a,'오른쪽 구간','그림과 구별한 문구')
 if(!parallel)push(a,'caption'+i,'그림 옆')
 }
 link('그림',A,B,why)
 if(parallel){for(let l=0;l<2;l++){let pieces=[]
 for(let v of chunk){if(v.A.length>1)pieces.push(v.A[l]);else{let t=txt(v.A[0]),m=t.match(/\s{5,}/)
 if(m)pieces.push(l?{...v.A[0],p:v.A[0].p+m.index+m[0].length}:{...v.A[0],e:v.A[0].p+m.index})}}
 for(let part of pieces)mark(part,'부분 그림',l?'장면 오른쪽 그림':'장면 왼쪽 그림');if(pieces.length)link('부분 그림',pieces,chunk.filter(v=>v.B.length>1).map(v=>v.B[l]),'같은 장면의 좌우 그림과 각 설명',l?'오른쪽':'왼쪽')
 }}
 for(let n=0;n<B.length-1;n++){
 let a=B[n],b=B[n+1],m=txt(a).match(/["“][^"”]+$/),e=txt(b).search(/["”]/)
 if(m&&e>=0&&b.i===a.i+1&&Math.abs(X(rows[a.i],a.p)-X(rows[b.i],b.p))<=6){
 let set=[{...a,p:a.p+m.index},{...b,e:b.p+e+1}];for(let w of set)mark(w,'여러 줄 인용','같은 열에서 열린 따옴표가 다음 줄에서 닫힘')
 link('여러 줄 인용',set,[],'오른쪽 설명에서 이어진 따옴표')
 }}
 i=j
 }
 for(let seq of channels.values())for(let n=seq.length-1;n>=0;n--){
 let a=seq[n],r=rows[a.i];if((r.art||r.captionOnly)&&['본문','틀 안'].includes(a.zone))seq.splice(n,1)
 }




 function pair(A,B,why,hold=false){
 let zone=A[0].zone,k=hold?'대응 보류':'대응 후보'
 for(let arr of [A,B])for(let a of arr){
 mark(a,k,why)
 if(!hold&&arr.length>1)mark(a,'연속 문단','같은 쪽의 여러 행')
 if(hold)mark(a,'검토',why)
 }
 link(k,A,B,why,zone)
 }
 for(let seq of channels.values()){
 let run=[],last=-2
 function flush(){
 let F=[],H=[]
 function done(){
 if(F.length&&H.length){
 let left=txt(F[0]),right=txt(H[0])
 let hold=(!/[a-z]/.test(left)&&/[A-Z]{3}/.test(left)&&/[:：]/.test(left)&&/^\p{Extended_Pictographic}/u.test(right))||(/^\p{Extended_Pictographic}/u.test(left)&&/^\p{Extended_Pictographic}/u.test(right)&&[...left][0]!==[...right][0]&&/[:：]/.test(left))
 let clue=F[0].zone+' 안에서 외국 문자 뒤에 한글이 이어짐'+(H.length>1?' · 여러 행':'')+(/^[（(]/.test(right)?' · 괄호':' · 괄호 없이 경계 추정')+(F.concat(H).some(a=>has(rows[a.i],'별점'))?' · 별점 포함':'')
 if(/^[（(]/.test(right)&&!/[）)]/.test(H.map(txt).join("")))hold=true
 if(!hold&&F.length===H.length&&F.length>1&&H.every(a=>/^[（(].*[)）]$/.test(txt(a)))&&F.every(a=>/[.!?。！？:：]$/.test(txt(a)))){
 F.forEach((a,h)=>pair([a],[H[h]],'문장 종결과 독립 괄호가 반복되어 순서대로 짝지음'))
 }else pair(F,H,hold&&!/[）)]/.test(H.map(txt).join(''))?'괄호 끝이 없어 범위가 불확실함':hold?'표제 형식과 다른 머리 기호가 함께 나타나 독립 문구일 수 있음':clue,hold)
 }
 F=[];H=[]
 }
 for(let a of run){
 let x=txt(a)
 if(F.length&&has(rows[F.at(-1).i],'별점')&&/[\[（(]\s*[★☆]{2,}\s*[\]）)]$/.test(txt(F.at(-1)))&&/^[▪•●⭐\p{Extended_Pictographic}]/u.test(rows[F.at(-1).i].t.trim())&&!ko.test(x))done()
 if(ko.test(x)){if(H.length&&/[)）]$/.test(txt(H.at(-1)))&&!/^[（(]/.test(x))done();H.push(a)}
 else if(other.test(x)){
 if(H.length)done()
 if(F.length&&(/[:：]$/.test(txt(F.at(-1)))||/^\s*[\p{Extended_Pictographic}].*[:：]/u.test(x)||/^[^a-z가-힣]*[A-Z]{4}[^a-z가-힣]*$/.test(txt(F.at(-1)))&&/[a-z]/.test(x)&&!/[.!?,]$/.test(txt(F.at(-1)))))done()
 F.push(a)
 }else done()
 }
 done();run=[]
 }
 for(let a of seq){
 let r=rows[a.i],x=txt(a)
 if(a.i!==last+1||/^(?:\[[ xX✓✔✗❌✅]\]|[-*•▪]\s|\d+[.)]\s)/u.test(x))flush()
 last=a.i
 if(r.art&&a.zone==='본문'){flush();continue}
 let field=x.match(/^([^\p{L}\d]*)([\p{L}\d_.' -]{1,36}?)([:：])\s*(.+)$/u)
 if(field){
 let p=a.p+field[1].length,e=p+field[2].length,b=part(r,p,e),z=part(r,a.e-field[4].length,a.e)
 mark(b,'항목과 값','콜론 앞의 표기');mark(z,'항목과 값','콜론 뒤의 내용');mark(part(r,e,e+1),'구분자','항목과 내용 사이',false)
 link('항목과 값',[b],[z],'항목명 또는 대화 상대일 수 있어 화자로 확정하지 않습니다.',a.zone)
 }
 let prefix=x.match(/^(?:\[[ xX✓✔✗❌✅]\]|[-*•▪]\s|\d+[.)]\s)\s*/u)
 if(prefix){a={...a,p:a.p+prefix[0].length};x=txt(a)}
 if(/^[:：]/.test(x)&&run.length&&has(rows[run.at(-1).i],'별점'))flush()
 let split=x.search(/[（(][^()（）]*[가-힣][^()（）]*$/)
 if(split>0&&other.test(x.slice(0,split))&&!ko.test(x.slice(0,split))){
 flush();run.push(trim({...a,e:a.p+split}),{...a,p:a.p+split});continue
 }
 let used=false,cur=0
 for(let m of x.matchAll(/[（(][^()（）\n]*[가-힣][^()（）\n]*[)）]/gu)){
 let slash=m[0].match(/^[（(]([^가-힣/／]+?)\s*[/／]\s*([^/／]+)[）)]$/)
 if(slash&&other.test(slash[1])&&ko.test(slash[2])){
 let p=a.p+m.index+1,e=a.p+m.index+m[0].length-1
 flush();pair([{...a,p,e:p+slash[1].length}],[{...a,p:e-slash[2].length,e}],'괄호 안 빗금 양쪽의 문자 전환');cur=m.index+m[0].length;used=true;continue
 }
 let left=trim({...a,p:a.p+cur,e:a.p+m.index})
 if(other.test(txt(left))&&!ko.test(txt(left))){
 flush();pair([left],[{...a,p:a.p+m.index,e:a.p+m.index+m[0].length}],'같은 구간 안의 한글 괄호 · 부연일 수도 있음');cur=m.index+m[0].length;used=true
 }}
 if(!used&&ko.test(x)&&other.test(x)){
 let m=x.match(/^([^가-힣]+?)\s*[/／]\s*([^/／]*[가-힣].*)$/u)
 if(m&&other.test(m[1])){flush();pair([trim({...a,e:a.p+m[1].length})],[trim({...a,p:a.e-m[2].length})],'빗금 양쪽의 문자 전환');used=true}
 }
 if(!used&&ko.test(x)&&other.test(x)){
 let b=x.match(/^([^가-힣]+?)(?:\s+[-—–]\s+|\s{2,})([가-힣].+)$/u)
 if(b&&other.test(b[1])){flush();pair([trim({...a,e:a.p+b[1].length})],[{...a,p:a.e-b[2].length}],'공백 또는 대시 앞뒤의 문자 전환 · 설명일 수도 있음');used=true}
 }
 if(!used&&x)run.push(a)
 }
 flush()
 }
 for(let r of rows){
 let {t,i}=r
 if(has(r,'숨김 표기')||has(r,'이미지 문법'))continue
 function name(p,e,why){
 let a=part(r,p,e);mark(a,'인명 후보',why)
 let sub=r.a.filter(v=>v.k==='따옴표쌍'&&v.p>=p&&v.e<=e).map(v=>part(r,v.p,v.e))
 let author=/소유격|서명/.test(why);if(!author&&/두 어절 뒤/.test(why)&&i<=12&&has(r,'테두리'))author=true;if(author)mark(a,'작성자 후보','서명 또는 표제의 인명 단서');link('인명 후보',[a],sub,why+(author?' · 작성자 후보':' · 평가 대상일 수 있음'))
 }
 let m=t.match(/(?:^|[^\p{L}])([A-Z][a-z]+(?:\s+["“][^"”]+["”])?\s+[A-Z][a-z]+)(?=\s*[(（\[]?\s*[★☆])/u)
 if(m&&/[★☆]{2}/.test(t.slice(m.index))){let p=m.index+m[0].length-m[1].length;name(p,p+m[1].length,'별점 앞의 대문자로 시작하는 어절과 인용 부분')}
 else if(has(r,'칸')&&/^[│┃║|]\s*[A-Z][a-z]+ [A-Z][a-z]+\s*[│┃║|]\s*[★☆]/.test(t.trim())){let b=t.match(/[A-Z][a-z]+ [A-Z][a-z]+/);name(b.index,b.index+b[0].length,'별점 칸 바로 앞의 두 어절')}
 for(let b of t.matchAll(/(?<![A-Za-z])(?:[A-ZＡ-Ｚ]\s+){2,}[A-ZＡ-Ｚ](?![A-Za-z])/gu)){
 let v=b[0].split(/\s{2,}/),y=v.slice(0,2).join(''),p=b.index
 if(/^\s*['’]\s*S\b/i.test(t.slice(p+b[0].length)))y=v[0]
 else if(!/^\s*[^a-z]*$/i.test(t.slice(0,p))||v.length!==2||!/^\s*[:：]/.test(t.slice(p+b[0].length)))continue
 let e=p+(y===v[0]?v[0].length:b[0].indexOf(v[1],v[0].length)+v[1].length)
 mark(part(r,p,e),'간격 문자','공백을 사이에 둔 글자',false);if(/^\s*['’]\s*S\b/i.test(t.slice(p+b[0].length)))name(p,e,'간격 표기 뒤의 소유격');else if(!/^\s*[:：]\s*(?:[A-Z]\s+){2,}[^:]*['’]\s*S/i.test(t.slice(p+b[0].length)))name(p,e,'간격 표기와 두 어절 뒤 콜론')
 }
 let by=t.match(/(?:(?:^\s*(?:[-*]\s*)?[Bb]y|\b[Ss]igned)\s*[,：:]?\s+|(?:작성자|글쓴이|기록자)\s*[:：]\s*)([가-힣]{2,5}(?: [가-힣]{2,5})?|[A-Z][a-z]+(?: [A-Z][a-z]+)?)/u)
 if(by)name(by.index+by[0].length-by[1].length,by.index+by[0].length,'서명이나 작성자 표기 뒤의 어절')
 if(!r.art&&!has(r,'칸')&&/[(（][^()（）]*[가-힣][^()（）]*$/.test(t)){
 let tail=t.slice(Math.max(t.lastIndexOf('('),t.lastIndexOf('（'))),next=rows.slice(i+1,i+9),end=next.findIndex(v=>/[)）]/.test(v.t)),repeat=next.find(v=>tail.trim().length>=4&&v.t.trim().startsWith(tail.trim()))
 if(repeat||end>=0&&next.slice(0,end+1).some(v=>/^\s*\x60{3}/.test(v.t))){
 let z=repeat||next[end],b=part(r,t.length-tail.length),c=part(z,0,repeat?z.t.indexOf(tail.trim())+tail.trim().length:z.t.search(/[)）]/)+1),why=repeat?'미완성 앞부분이 뒤에서 반복됨':'괄호 안에서 코드 경계가 끼어듦'
 mark(b,'검토',why);mark(b,'이어짐 후보',why);mark(c,'이어짐 후보',why);link('이어짐 후보',[b],[c],why+' · 원문을 합치거나 삭제하지 않음')
 }else if(end>=0&&next.slice(0,end+1).every(z=>z.t.trim()&&!has(z,'구분선')&&!/[(（]/.test(z.t))){
 for(let h=i;h<=i+end+1;h++)mark(part(rows[h],h===i?t.length-tail.length:0,h===i+end+1?rows[h].t.search(/[)）]/)+1:rows[h].t.length),'여러 줄 괄호','여는 괄호와 뒤 행의 닫는 괄호')
 }else if(end<0)mark(part(r),'검토','인접 영역에서 괄호 끝을 찾지 못함')
 }
 if(!r.a.some(a=>!['블록 내부','복수 문자 체계','괄호쌍','이모지','검토','전각 기호'].includes(a.k)))mark(trim(part(r)),'일반 문자열','다른 구조 없이 놓인 글',false)
 r.k=[...new Set(r.a.map(a=>a.k))]
 }

 for(let r of rows){
 if(has(r,'칸')||r.art||r.captionOnly)r.a=r.a.filter(a=>!(['괄호쌍','따옴표쌍'].includes(a.k)&&(/[│┃║｜]/.test(r.t.slice(a.p,a.e))&&has(r,'칸')||r.a.some(b=>b.k==='그림 옆 글'&&a.p<b.p&&a.e>b.p)))&&!(r.art&&a.k==='여러 줄 괄호'))
 }
 for(let seq of channels.values()){
 let stack=[],prev=-2
 for(let a of seq){
 if(prev+1!==a.i)stack=[];prev=a.i
 let r=rows[a.i]
 if(a.zone==='본문')continue
 for(let p=a.p;p<a.e;p++){
 let ch=r.t[p]
 if(/[（(]/.test(ch))stack.push({p,i:a.i})
 if(/[)）]/.test(ch)&&stack.length){
 let begin=stack.pop()
 if(begin.i===a.i)continue
 let pieces=seq.filter(b=>b.i>=begin.i&&b.i<=a.i).map(b=>({...b,p:b.i===begin.i?begin.p:b.p,e:b.i===a.i?p+1:b.e}))
 for(let b of pieces)mark(b,'여러 줄 괄호','같은 '+a.zone+' 안에서 닫힌 괄호')
 link('여러 줄 괄호',pieces,[],'영역을 넘지 않고 괄호 시작과 끝을 추적',a.zone)
 }
 }
 }}
 for(let r of rows){
 if(r.a.some(a=>['여러 줄 괄호','그림','그림 옆 글'].includes(a.k)))r.a=r.a.filter(a=>a.k!=='일반 문자열')
 const {t}=r;
 if(has(r,'코드 경계')&&!r.a.some(a=>a.why==='닫는 기호')&&
    features.rows[r.i].a.some(a=>a.why==='닫는 기호 미확인'))
   mark(part(r),'검토','닫는 기호 미확인')
 if(!has(r,'코드 경계')){
   // Per-line backtick runs cannot pair across independent lines.
   const ticks=t.includes('\x60')?[...t.matchAll(/\x60+/g)].filter(m=>t[m.index-1]!=='\\'):[];
   const next=new Map(),ends=[];
   for(let k=ticks.length-1;k>=0;k--){
     const v=ticks[k][0];ends[k]=next.get(v);next.set(v,k);
   }
   for(let k=0;k<ticks.length;k++)if(ends[k]!=null){
     const p=ticks[k].index,n=ticks[k][0].length,e=ticks[ends[k]].index+n;
     if(!t.slice(p+n,e-n).trim()||r.a.some(a=>a.k==='그림'&&p<a.e&&e>a.p))continue;
     mark(part(r,p,e),'인라인 코드','같은 행에서 같은 길이의 백틱이 짝을 이룸',false);
     k=ends[k];
   }
   for(const m of t.matchAll(/<s>[^<>\r\n]+<\/s>|~~[^~\r\n]+~~|(?:[\u0335\u0336]?(?:[\p{L}\p{N}][\u0335\u0336])+)(?:[ \t][\u0335\u0336]?(?:[\p{L}\p{N}][\u0335\u0336])+)*|█{2,}/gu)){
     const p=m.index,e=p+m[0].length,first=m[0][0];
     if(t[p-1]==='\\'||r.a.some(a=>['카오모지','인라인 코드'].includes(a.k)&&a.p<e&&a.e>p))continue;
     if(first==='█')mark(part(r,p,e),'가림 표기','연속 블록. 도형이나 상태 표시일 수 있음');
     else if(first==='<'||first==='~'){
       if(!/[\p{L}\p{N}]/u.test(m[0].slice(first==='<'?3:2,first==='<'?-4:-2)))continue;
       mark(part(r,p,e),'서식 취소선',first==='<'?'속성 없는 s 태그 한 쌍':'본문 양쪽의 이중 물결');
     }else mark(part(r,p,e),'결합 취소선','글자에 결합된 가로 덧줄',false);
   }
 }
 if(r.art){
   const ink=r.a.filter(a=>a.k==='그림');
   r.a=r.a.filter(a=>!(a.k==='강조 기호'&&ink.some(b=>a.p>=b.p&&a.e<=b.e)&&
      /^([*#_~])[-=─━]{2,}[\p{L}\p{N}]{1,4}[-=─━]{2,}\1$/u.test(t.slice(a.p,a.e))));
 }
 r.k=[...new Set(r.a.map(a=>a.k))]
 }


 groups.sort((a,b)=>a.i-b.i)
 return {rows,groups,rels,tags:[...new Set(rows.flatMap(r=>r.k))]}
}
return s=>{
  try {
    const {rows,rels,groups,tags}=classify(s);
    return {version:'5.1',rows:rows.map(({i,x,t,nl,a,k})=>({i,x,length:t.length,breakLength:nl.length,a,k})),rels,groups,tags};
  } finally { widths.clear(); emojiSet.clear(); }
};
}
function analyze(text){
 if(typeof text!=='string')throw TypeError('text');
 const result=(impl??=initialize())(text);
 // Split-only callers never need to materialize the scene graph.
 let scenes;
 Object.defineProperty(result,'scenes',{enumerable:true,get(){
   return scenes??=DiaryScenes.analyze(text,result.rows,result.rels);
 }});
 return result;
}
return Object.freeze({analyze,cells:t=>displayCells(t)});
function createLocalDependencies(){
const markdownit=(()=>{const module={exports:{}},exports=module.exports;
/*! markdown-it 12.3.2 https://github.com/markdown-it/markdown-it @license MIT */
!function(e,r){"object"==typeof exports&&"undefined"!=typeof module?module.exports=r():"function"==typeof define&&define.amd?define(r):(e="undefined"!=typeof globalThis?globalThis:e||self).markdownit=r()}(this,(function(){"use strict";function e(e){if(e.__esModule)return e;var r=Object.defineProperty({},"__esModule",{value:!0});return Object.keys(e).forEach((function(t){var n=Object.getOwnPropertyDescriptor(e,t);Object.defineProperty(r,t,n.get?n:{enumerable:!0,get:function(){return e[t]}})})),r}var r={Aacute:"\xc1",aacute:"\xe1",Abreve:"\u0102",abreve:"\u0103",ac:"\u223e",acd:"\u223f",acE:"\u223e\u0333",Acirc:"\xc2",acirc:"\xe2",acute:"\xb4",Acy:"\u0410",acy:"\u0430",AElig:"\xc6",aelig:"\xe6",af:"\u2061",Afr:"\ud835\udd04",afr:"\ud835\udd1e",Agrave:"\xc0",agrave:"\xe0",alefsym:"\u2135",aleph:"\u2135",Alpha:"\u0391",alpha:"\u03b1",Amacr:"\u0100",amacr:"\u0101",amalg:"\u2a3f",amp:"&",AMP:"&",andand:"\u2a55",And:"\u2a53",and:"\u2227",andd:"\u2a5c",andslope:"\u2a58",andv:"\u2a5a",ang:"\u2220",ange:"\u29a4",angle:"\u2220",angmsdaa:"\u29a8",angmsdab:"\u29a9",angmsdac:"\u29aa",angmsdad:"\u29ab",angmsdae:"\u29ac",angmsdaf:"\u29ad",angmsdag:"\u29ae",angmsdah:"\u29af",angmsd:"\u2221",angrt:"\u221f",angrtvb:"\u22be",angrtvbd:"\u299d",angsph:"\u2222",angst:"\xc5",angzarr:"\u237c",Aogon:"\u0104",aogon:"\u0105",Aopf:"\ud835\udd38",aopf:"\ud835\udd52",apacir:"\u2a6f",ap:"\u2248",apE:"\u2a70",ape:"\u224a",apid:"\u224b",apos:"'",ApplyFunction:"\u2061",approx:"\u2248",approxeq:"\u224a",Aring:"\xc5",aring:"\xe5",Ascr:"\ud835\udc9c",ascr:"\ud835\udcb6",Assign:"\u2254",ast:"*",asymp:"\u2248",asympeq:"\u224d",Atilde:"\xc3",atilde:"\xe3",Auml:"\xc4",auml:"\xe4",awconint:"\u2233",awint:"\u2a11",backcong:"\u224c",backepsilon:"\u03f6",backprime:"\u2035",backsim:"\u223d",backsimeq:"\u22cd",Backslash:"\u2216",Barv:"\u2ae7",barvee:"\u22bd",barwed:"\u2305",Barwed:"\u2306",barwedge:"\u2305",bbrk:"\u23b5",bbrktbrk:"\u23b6",bcong:"\u224c",Bcy:"\u0411",bcy:"\u0431",bdquo:"\u201e",becaus:"\u2235",because:"\u2235",Because:"\u2235",bemptyv:"\u29b0",bepsi:"\u03f6",bernou:"\u212c",Bernoullis:"\u212c",Beta:"\u0392",beta:"\u03b2",beth:"\u2136",between:"\u226c",Bfr:"\ud835\udd05",bfr:"\ud835\udd1f",bigcap:"\u22c2",bigcirc:"\u25ef",bigcup:"\u22c3",bigodot:"\u2a00",bigoplus:"\u2a01",bigotimes:"\u2a02",bigsqcup:"\u2a06",bigstar:"\u2605",bigtriangledown:"\u25bd",bigtriangleup:"\u25b3",biguplus:"\u2a04",bigvee:"\u22c1",bigwedge:"\u22c0",bkarow:"\u290d",blacklozenge:"\u29eb",blacksquare:"\u25aa",blacktriangle:"\u25b4",blacktriangledown:"\u25be",blacktriangleleft:"\u25c2",blacktriangleright:"\u25b8",blank:"\u2423",blk12:"\u2592",blk14:"\u2591",blk34:"\u2593",block:"\u2588",bne:"=\u20e5",bnequiv:"\u2261\u20e5",bNot:"\u2aed",bnot:"\u2310",Bopf:"\ud835\udd39",bopf:"\ud835\udd53",bot:"\u22a5",bottom:"\u22a5",bowtie:"\u22c8",boxbox:"\u29c9",boxdl:"\u2510",boxdL:"\u2555",boxDl:"\u2556",boxDL:"\u2557",boxdr:"\u250c",boxdR:"\u2552",boxDr:"\u2553",boxDR:"\u2554",boxh:"\u2500",boxH:"\u2550",boxhd:"\u252c",boxHd:"\u2564",boxhD:"\u2565",boxHD:"\u2566",boxhu:"\u2534",boxHu:"\u2567",boxhU:"\u2568",boxHU:"\u2569",boxminus:"\u229f",boxplus:"\u229e",boxtimes:"\u22a0",boxul:"\u2518",boxuL:"\u255b",boxUl:"\u255c",boxUL:"\u255d",boxur:"\u2514",boxuR:"\u2558",boxUr:"\u2559",boxUR:"\u255a",boxv:"\u2502",boxV:"\u2551",boxvh:"\u253c",boxvH:"\u256a",boxVh:"\u256b",boxVH:"\u256c",boxvl:"\u2524",boxvL:"\u2561",boxVl:"\u2562",boxVL:"\u2563",boxvr:"\u251c",boxvR:"\u255e",boxVr:"\u255f",boxVR:"\u2560",bprime:"\u2035",breve:"\u02d8",Breve:"\u02d8",brvbar:"\xa6",bscr:"\ud835\udcb7",Bscr:"\u212c",bsemi:"\u204f",bsim:"\u223d",bsime:"\u22cd",bsolb:"\u29c5",bsol:"\\",bsolhsub:"\u27c8",bull:"\u2022",bullet:"\u2022",bump:"\u224e",bumpE:"\u2aae",bumpe:"\u224f",Bumpeq:"\u224e",bumpeq:"\u224f",Cacute:"\u0106",cacute:"\u0107",capand:"\u2a44",capbrcup:"\u2a49",capcap:"\u2a4b",cap:"\u2229",Cap:"\u22d2",capcup:"\u2a47",capdot:"\u2a40",CapitalDifferentialD:"\u2145",caps:"\u2229\ufe00",caret:"\u2041",caron:"\u02c7",Cayleys:"\u212d",ccaps:"\u2a4d",Ccaron:"\u010c",ccaron:"\u010d",Ccedil:"\xc7",ccedil:"\xe7",Ccirc:"\u0108",ccirc:"\u0109",Cconint:"\u2230",ccups:"\u2a4c",ccupssm:"\u2a50",Cdot:"\u010a",cdot:"\u010b",cedil:"\xb8",Cedilla:"\xb8",cemptyv:"\u29b2",cent:"\xa2",centerdot:"\xb7",CenterDot:"\xb7",cfr:"\ud835\udd20",Cfr:"\u212d",CHcy:"\u0427",chcy:"\u0447",check:"\u2713",checkmark:"\u2713",Chi:"\u03a7",chi:"\u03c7",circ:"\u02c6",circeq:"\u2257",circlearrowleft:"\u21ba",circlearrowright:"\u21bb",circledast:"\u229b",circledcirc:"\u229a",circleddash:"\u229d",CircleDot:"\u2299",circledR:"\xae",circledS:"\u24c8",CircleMinus:"\u2296",CirclePlus:"\u2295",CircleTimes:"\u2297",cir:"\u25cb",cirE:"\u29c3",cire:"\u2257",cirfnint:"\u2a10",cirmid:"\u2aef",cirscir:"\u29c2",ClockwiseContourIntegral:"\u2232",CloseCurlyDoubleQuote:"\u201d",CloseCurlyQuote:"\u2019",clubs:"\u2663",clubsuit:"\u2663",colon:":",Colon:"\u2237",Colone:"\u2a74",colone:"\u2254",coloneq:"\u2254",comma:",",commat:"@",comp:"\u2201",compfn:"\u2218",complement:"\u2201",complexes:"\u2102",cong:"\u2245",congdot:"\u2a6d",Congruent:"\u2261",conint:"\u222e",Conint:"\u222f",ContourIntegral:"\u222e",copf:"\ud835\udd54",Copf:"\u2102",coprod:"\u2210",Coproduct:"\u2210",copy:"\xa9",COPY:"\xa9",copysr:"\u2117",CounterClockwiseContourIntegral:"\u2233",crarr:"\u21b5",cross:"\u2717",Cross:"\u2a2f",Cscr:"\ud835\udc9e",cscr:"\ud835\udcb8",csub:"\u2acf",csube:"\u2ad1",csup:"\u2ad0",csupe:"\u2ad2",ctdot:"\u22ef",cudarrl:"\u2938",cudarrr:"\u2935",cuepr:"\u22de",cuesc:"\u22df",cularr:"\u21b6",cularrp:"\u293d",cupbrcap:"\u2a48",cupcap:"\u2a46",CupCap:"\u224d",cup:"\u222a",Cup:"\u22d3",cupcup:"\u2a4a",cupdot:"\u228d",cupor:"\u2a45",cups:"\u222a\ufe00",curarr:"\u21b7",curarrm:"\u293c",curlyeqprec:"\u22de",curlyeqsucc:"\u22df",curlyvee:"\u22ce",curlywedge:"\u22cf",curren:"\xa4",curvearrowleft:"\u21b6",curvearrowright:"\u21b7",cuvee:"\u22ce",cuwed:"\u22cf",cwconint:"\u2232",cwint:"\u2231",cylcty:"\u232d",dagger:"\u2020",Dagger:"\u2021",daleth:"\u2138",darr:"\u2193",Darr:"\u21a1",dArr:"\u21d3",dash:"\u2010",Dashv:"\u2ae4",dashv:"\u22a3",dbkarow:"\u290f",dblac:"\u02dd",Dcaron:"\u010e",dcaron:"\u010f",Dcy:"\u0414",dcy:"\u0434",ddagger:"\u2021",ddarr:"\u21ca",DD:"\u2145",dd:"\u2146",DDotrahd:"\u2911",ddotseq:"\u2a77",deg:"\xb0",Del:"\u2207",Delta:"\u0394",delta:"\u03b4",demptyv:"\u29b1",dfisht:"\u297f",Dfr:"\ud835\udd07",dfr:"\ud835\udd21",dHar:"\u2965",dharl:"\u21c3",dharr:"\u21c2",DiacriticalAcute:"\xb4",DiacriticalDot:"\u02d9",DiacriticalDoubleAcute:"\u02dd",DiacriticalGrave:"`",DiacriticalTilde:"\u02dc",diam:"\u22c4",diamond:"\u22c4",Diamond:"\u22c4",diamondsuit:"\u2666",diams:"\u2666",die:"\xa8",DifferentialD:"\u2146",digamma:"\u03dd",disin:"\u22f2",div:"\xf7",divide:"\xf7",divideontimes:"\u22c7",divonx:"\u22c7",DJcy:"\u0402",djcy:"\u0452",dlcorn:"\u231e",dlcrop:"\u230d",dollar:"$",Dopf:"\ud835\udd3b",dopf:"\ud835\udd55",Dot:"\xa8",dot:"\u02d9",DotDot:"\u20dc",doteq:"\u2250",doteqdot:"\u2251",DotEqual:"\u2250",dotminus:"\u2238",dotplus:"\u2214",dotsquare:"\u22a1",doublebarwedge:"\u2306",DoubleContourIntegral:"\u222f",DoubleDot:"\xa8",DoubleDownArrow:"\u21d3",DoubleLeftArrow:"\u21d0",DoubleLeftRightArrow:"\u21d4",DoubleLeftTee:"\u2ae4",DoubleLongLeftArrow:"\u27f8",DoubleLongLeftRightArrow:"\u27fa",DoubleLongRightArrow:"\u27f9",DoubleRightArrow:"\u21d2",DoubleRightTee:"\u22a8",DoubleUpArrow:"\u21d1",DoubleUpDownArrow:"\u21d5",DoubleVerticalBar:"\u2225",DownArrowBar:"\u2913",downarrow:"\u2193",DownArrow:"\u2193",Downarrow:"\u21d3",DownArrowUpArrow:"\u21f5",DownBreve:"\u0311",downdownarrows:"\u21ca",downharpoonleft:"\u21c3",downharpoonright:"\u21c2",DownLeftRightVector:"\u2950",DownLeftTeeVector:"\u295e",DownLeftVectorBar:"\u2956",DownLeftVector:"\u21bd",DownRightTeeVector:"\u295f",DownRightVectorBar:"\u2957",DownRightVector:"\u21c1",DownTeeArrow:"\u21a7",DownTee:"\u22a4",drbkarow:"\u2910",drcorn:"\u231f",drcrop:"\u230c",Dscr:"\ud835\udc9f",dscr:"\ud835\udcb9",DScy:"\u0405",dscy:"\u0455",dsol:"\u29f6",Dstrok:"\u0110",dstrok:"\u0111",dtdot:"\u22f1",dtri:"\u25bf",dtrif:"\u25be",duarr:"\u21f5",duhar:"\u296f",dwangle:"\u29a6",DZcy:"\u040f",dzcy:"\u045f",dzigrarr:"\u27ff",Eacute:"\xc9",eacute:"\xe9",easter:"\u2a6e",Ecaron:"\u011a",ecaron:"\u011b",Ecirc:"\xca",ecirc:"\xea",ecir:"\u2256",ecolon:"\u2255",Ecy:"\u042d",ecy:"\u044d",eDDot:"\u2a77",Edot:"\u0116",edot:"\u0117",eDot:"\u2251",ee:"\u2147",efDot:"\u2252",Efr:"\ud835\udd08",efr:"\ud835\udd22",eg:"\u2a9a",Egrave:"\xc8",egrave:"\xe8",egs:"\u2a96",egsdot:"\u2a98",el:"\u2a99",Element:"\u2208",elinters:"\u23e7",ell:"\u2113",els:"\u2a95",elsdot:"\u2a97",Emacr:"\u0112",emacr:"\u0113",empty:"\u2205",emptyset:"\u2205",EmptySmallSquare:"\u25fb",emptyv:"\u2205",EmptyVerySmallSquare:"\u25ab",emsp13:"\u2004",emsp14:"\u2005",emsp:"\u2003",ENG:"\u014a",eng:"\u014b",ensp:"\u2002",Eogon:"\u0118",eogon:"\u0119",Eopf:"\ud835\udd3c",eopf:"\ud835\udd56",epar:"\u22d5",eparsl:"\u29e3",eplus:"\u2a71",epsi:"\u03b5",Epsilon:"\u0395",epsilon:"\u03b5",epsiv:"\u03f5",eqcirc:"\u2256",eqcolon:"\u2255",eqsim:"\u2242",eqslantgtr:"\u2a96",eqslantless:"\u2a95",Equal:"\u2a75",equals:"=",EqualTilde:"\u2242",equest:"\u225f",Equilibrium:"\u21cc",equiv:"\u2261",equivDD:"\u2a78",eqvparsl:"\u29e5",erarr:"\u2971",erDot:"\u2253",escr:"\u212f",Escr:"\u2130",esdot:"\u2250",Esim:"\u2a73",esim:"\u2242",Eta:"\u0397",eta:"\u03b7",ETH:"\xd0",eth:"\xf0",Euml:"\xcb",euml:"\xeb",euro:"\u20ac",excl:"!",exist:"\u2203",Exists:"\u2203",expectation:"\u2130",exponentiale:"\u2147",ExponentialE:"\u2147",fallingdotseq:"\u2252",Fcy:"\u0424",fcy:"\u0444",female:"\u2640",ffilig:"\ufb03",fflig:"\ufb00",ffllig:"\ufb04",Ffr:"\ud835\udd09",ffr:"\ud835\udd23",filig:"\ufb01",FilledSmallSquare:"\u25fc",FilledVerySmallSquare:"\u25aa",fjlig:"fj",flat:"\u266d",fllig:"\ufb02",fltns:"\u25b1",fnof:"\u0192",Fopf:"\ud835\udd3d",fopf:"\ud835\udd57",forall:"\u2200",ForAll:"\u2200",fork:"\u22d4",forkv:"\u2ad9",Fouriertrf:"\u2131",fpartint:"\u2a0d",frac12:"\xbd",frac13:"\u2153",frac14:"\xbc",frac15:"\u2155",frac16:"\u2159",frac18:"\u215b",frac23:"\u2154",frac25:"\u2156",frac34:"\xbe",frac35:"\u2157",frac38:"\u215c",frac45:"\u2158",frac56:"\u215a",frac58:"\u215d",frac78:"\u215e",frasl:"\u2044",frown:"\u2322",fscr:"\ud835\udcbb",Fscr:"\u2131",gacute:"\u01f5",Gamma:"\u0393",gamma:"\u03b3",Gammad:"\u03dc",gammad:"\u03dd",gap:"\u2a86",Gbreve:"\u011e",gbreve:"\u011f",Gcedil:"\u0122",Gcirc:"\u011c",gcirc:"\u011d",Gcy:"\u0413",gcy:"\u0433",Gdot:"\u0120",gdot:"\u0121",ge:"\u2265",gE:"\u2267",gEl:"\u2a8c",gel:"\u22db",geq:"\u2265",geqq:"\u2267",geqslant:"\u2a7e",gescc:"\u2aa9",ges:"\u2a7e",gesdot:"\u2a80",gesdoto:"\u2a82",gesdotol:"\u2a84",gesl:"\u22db\ufe00",gesles:"\u2a94",Gfr:"\ud835\udd0a",gfr:"\ud835\udd24",gg:"\u226b",Gg:"\u22d9",ggg:"\u22d9",gimel:"\u2137",GJcy:"\u0403",gjcy:"\u0453",gla:"\u2aa5",gl:"\u2277",glE:"\u2a92",glj:"\u2aa4",gnap:"\u2a8a",gnapprox:"\u2a8a",gne:"\u2a88",gnE:"\u2269",gneq:"\u2a88",gneqq:"\u2269",gnsim:"\u22e7",Gopf:"\ud835\udd3e",gopf:"\ud835\udd58",grave:"`",GreaterEqual:"\u2265",GreaterEqualLess:"\u22db",GreaterFullEqual:"\u2267",GreaterGreater:"\u2aa2",GreaterLess:"\u2277",GreaterSlantEqual:"\u2a7e",GreaterTilde:"\u2273",Gscr:"\ud835\udca2",gscr:"\u210a",gsim:"\u2273",gsime:"\u2a8e",gsiml:"\u2a90",gtcc:"\u2aa7",gtcir:"\u2a7a",gt:">",GT:">",Gt:"\u226b",gtdot:"\u22d7",gtlPar:"\u2995",gtquest:"\u2a7c",gtrapprox:"\u2a86",gtrarr:"\u2978",gtrdot:"\u22d7",gtreqless:"\u22db",gtreqqless:"\u2a8c",gtrless:"\u2277",gtrsim:"\u2273",gvertneqq:"\u2269\ufe00",gvnE:"\u2269\ufe00",Hacek:"\u02c7",hairsp:"\u200a",half:"\xbd",hamilt:"\u210b",HARDcy:"\u042a",hardcy:"\u044a",harrcir:"\u2948",harr:"\u2194",hArr:"\u21d4",harrw:"\u21ad",Hat:"^",hbar:"\u210f",Hcirc:"\u0124",hcirc:"\u0125",hearts:"\u2665",heartsuit:"\u2665",hellip:"\u2026",hercon:"\u22b9",hfr:"\ud835\udd25",Hfr:"\u210c",HilbertSpace:"\u210b",hksearow:"\u2925",hkswarow:"\u2926",hoarr:"\u21ff",homtht:"\u223b",hookleftarrow:"\u21a9",hookrightarrow:"\u21aa",hopf:"\ud835\udd59",Hopf:"\u210d",horbar:"\u2015",HorizontalLine:"\u2500",hscr:"\ud835\udcbd",Hscr:"\u210b",hslash:"\u210f",Hstrok:"\u0126",hstrok:"\u0127",HumpDownHump:"\u224e",HumpEqual:"\u224f",hybull:"\u2043",hyphen:"\u2010",Iacute:"\xcd",iacute:"\xed",ic:"\u2063",Icirc:"\xce",icirc:"\xee",Icy:"\u0418",icy:"\u0438",Idot:"\u0130",IEcy:"\u0415",iecy:"\u0435",iexcl:"\xa1",iff:"\u21d4",ifr:"\ud835\udd26",Ifr:"\u2111",Igrave:"\xcc",igrave:"\xec",ii:"\u2148",iiiint:"\u2a0c",iiint:"\u222d",iinfin:"\u29dc",iiota:"\u2129",IJlig:"\u0132",ijlig:"\u0133",Imacr:"\u012a",imacr:"\u012b",image:"\u2111",ImaginaryI:"\u2148",imagline:"\u2110",imagpart:"\u2111",imath:"\u0131",Im:"\u2111",imof:"\u22b7",imped:"\u01b5",Implies:"\u21d2",incare:"\u2105",in:"\u2208",infin:"\u221e",infintie:"\u29dd",inodot:"\u0131",intcal:"\u22ba",int:"\u222b",Int:"\u222c",integers:"\u2124",Integral:"\u222b",intercal:"\u22ba",Intersection:"\u22c2",intlarhk:"\u2a17",intprod:"\u2a3c",InvisibleComma:"\u2063",InvisibleTimes:"\u2062",IOcy:"\u0401",iocy:"\u0451",Iogon:"\u012e",iogon:"\u012f",Iopf:"\ud835\udd40",iopf:"\ud835\udd5a",Iota:"\u0399",iota:"\u03b9",iprod:"\u2a3c",iquest:"\xbf",iscr:"\ud835\udcbe",Iscr:"\u2110",isin:"\u2208",isindot:"\u22f5",isinE:"\u22f9",isins:"\u22f4",isinsv:"\u22f3",isinv:"\u2208",it:"\u2062",Itilde:"\u0128",itilde:"\u0129",Iukcy:"\u0406",iukcy:"\u0456",Iuml:"\xcf",iuml:"\xef",Jcirc:"\u0134",jcirc:"\u0135",Jcy:"\u0419",jcy:"\u0439",Jfr:"\ud835\udd0d",jfr:"\ud835\udd27",jmath:"\u0237",Jopf:"\ud835\udd41",jopf:"\ud835\udd5b",Jscr:"\ud835\udca5",jscr:"\ud835\udcbf",Jsercy:"\u0408",jsercy:"\u0458",Jukcy:"\u0404",jukcy:"\u0454",Kappa:"\u039a",kappa:"\u03ba",kappav:"\u03f0",Kcedil:"\u0136",kcedil:"\u0137",Kcy:"\u041a",kcy:"\u043a",Kfr:"\ud835\udd0e",kfr:"\ud835\udd28",kgreen:"\u0138",KHcy:"\u0425",khcy:"\u0445",KJcy:"\u040c",kjcy:"\u045c",Kopf:"\ud835\udd42",kopf:"\ud835\udd5c",Kscr:"\ud835\udca6",kscr:"\ud835\udcc0",lAarr:"\u21da",Lacute:"\u0139",lacute:"\u013a",laemptyv:"\u29b4",lagran:"\u2112",Lambda:"\u039b",lambda:"\u03bb",lang:"\u27e8",Lang:"\u27ea",langd:"\u2991",langle:"\u27e8",lap:"\u2a85",Laplacetrf:"\u2112",laquo:"\xab",larrb:"\u21e4",larrbfs:"\u291f",larr:"\u2190",Larr:"\u219e",lArr:"\u21d0",larrfs:"\u291d",larrhk:"\u21a9",larrlp:"\u21ab",larrpl:"\u2939",larrsim:"\u2973",larrtl:"\u21a2",latail:"\u2919",lAtail:"\u291b",lat:"\u2aab",late:"\u2aad",lates:"\u2aad\ufe00",lbarr:"\u290c",lBarr:"\u290e",lbbrk:"\u2772",lbrace:"{",lbrack:"[",lbrke:"\u298b",lbrksld:"\u298f",lbrkslu:"\u298d",Lcaron:"\u013d",lcaron:"\u013e",Lcedil:"\u013b",lcedil:"\u013c",lceil:"\u2308",lcub:"{",Lcy:"\u041b",lcy:"\u043b",ldca:"\u2936",ldquo:"\u201c",ldquor:"\u201e",ldrdhar:"\u2967",ldrushar:"\u294b",ldsh:"\u21b2",le:"\u2264",lE:"\u2266",LeftAngleBracket:"\u27e8",LeftArrowBar:"\u21e4",leftarrow:"\u2190",LeftArrow:"\u2190",Leftarrow:"\u21d0",LeftArrowRightArrow:"\u21c6",leftarrowtail:"\u21a2",LeftCeiling:"\u2308",LeftDoubleBracket:"\u27e6",LeftDownTeeVector:"\u2961",LeftDownVectorBar:"\u2959",LeftDownVector:"\u21c3",LeftFloor:"\u230a",leftharpoondown:"\u21bd",leftharpoonup:"\u21bc",leftleftarrows:"\u21c7",leftrightarrow:"\u2194",LeftRightArrow:"\u2194",Leftrightarrow:"\u21d4",leftrightarrows:"\u21c6",leftrightharpoons:"\u21cb",leftrightsquigarrow:"\u21ad",LeftRightVector:"\u294e",LeftTeeArrow:"\u21a4",LeftTee:"\u22a3",LeftTeeVector:"\u295a",leftthreetimes:"\u22cb",LeftTriangleBar:"\u29cf",LeftTriangle:"\u22b2",LeftTriangleEqual:"\u22b4",LeftUpDownVector:"\u2951",LeftUpTeeVector:"\u2960",LeftUpVectorBar:"\u2958",LeftUpVector:"\u21bf",LeftVectorBar:"\u2952",LeftVector:"\u21bc",lEg:"\u2a8b",leg:"\u22da",leq:"\u2264",leqq:"\u2266",leqslant:"\u2a7d",lescc:"\u2aa8",les:"\u2a7d",lesdot:"\u2a7f",lesdoto:"\u2a81",lesdotor:"\u2a83",lesg:"\u22da\ufe00",lesges:"\u2a93",lessapprox:"\u2a85",lessdot:"\u22d6",lesseqgtr:"\u22da",lesseqqgtr:"\u2a8b",LessEqualGreater:"\u22da",LessFullEqual:"\u2266",LessGreater:"\u2276",lessgtr:"\u2276",LessLess:"\u2aa1",lesssim:"\u2272",LessSlantEqual:"\u2a7d",LessTilde:"\u2272",lfisht:"\u297c",lfloor:"\u230a",Lfr:"\ud835\udd0f",lfr:"\ud835\udd29",lg:"\u2276",lgE:"\u2a91",lHar:"\u2962",lhard:"\u21bd",lharu:"\u21bc",lharul:"\u296a",lhblk:"\u2584",LJcy:"\u0409",ljcy:"\u0459",llarr:"\u21c7",ll:"\u226a",Ll:"\u22d8",llcorner:"\u231e",Lleftarrow:"\u21da",llhard:"\u296b",lltri:"\u25fa",Lmidot:"\u013f",lmidot:"\u0140",lmoustache:"\u23b0",lmoust:"\u23b0",lnap:"\u2a89",lnapprox:"\u2a89",lne:"\u2a87",lnE:"\u2268",lneq:"\u2a87",lneqq:"\u2268",lnsim:"\u22e6",loang:"\u27ec",loarr:"\u21fd",lobrk:"\u27e6",longleftarrow:"\u27f5",LongLeftArrow:"\u27f5",Longleftarrow:"\u27f8",longleftrightarrow:"\u27f7",LongLeftRightArrow:"\u27f7",Longleftrightarrow:"\u27fa",longmapsto:"\u27fc",longrightarrow:"\u27f6",LongRightArrow:"\u27f6",Longrightarrow:"\u27f9",looparrowleft:"\u21ab",looparrowright:"\u21ac",lopar:"\u2985",Lopf:"\ud835\udd43",lopf:"\ud835\udd5d",loplus:"\u2a2d",lotimes:"\u2a34",lowast:"\u2217",lowbar:"_",LowerLeftArrow:"\u2199",LowerRightArrow:"\u2198",loz:"\u25ca",lozenge:"\u25ca",lozf:"\u29eb",lpar:"(",lparlt:"\u2993",lrarr:"\u21c6",lrcorner:"\u231f",lrhar:"\u21cb",lrhard:"\u296d",lrm:"\u200e",lrtri:"\u22bf",lsaquo:"\u2039",lscr:"\ud835\udcc1",Lscr:"\u2112",lsh:"\u21b0",Lsh:"\u21b0",lsim:"\u2272",lsime:"\u2a8d",lsimg:"\u2a8f",lsqb:"[",lsquo:"\u2018",lsquor:"\u201a",Lstrok:"\u0141",lstrok:"\u0142",ltcc:"\u2aa6",ltcir:"\u2a79",lt:"<",LT:"<",Lt:"\u226a",ltdot:"\u22d6",lthree:"\u22cb",ltimes:"\u22c9",ltlarr:"\u2976",ltquest:"\u2a7b",ltri:"\u25c3",ltrie:"\u22b4",ltrif:"\u25c2",ltrPar:"\u2996",lurdshar:"\u294a",luruhar:"\u2966",lvertneqq:"\u2268\ufe00",lvnE:"\u2268\ufe00",macr:"\xaf",male:"\u2642",malt:"\u2720",maltese:"\u2720",Map:"\u2905",map:"\u21a6",mapsto:"\u21a6",mapstodown:"\u21a7",mapstoleft:"\u21a4",mapstoup:"\u21a5",marker:"\u25ae",mcomma:"\u2a29",Mcy:"\u041c",mcy:"\u043c",mdash:"\u2014",mDDot:"\u223a",measuredangle:"\u2221",MediumSpace:"\u205f",Mellintrf:"\u2133",Mfr:"\ud835\udd10",mfr:"\ud835\udd2a",mho:"\u2127",micro:"\xb5",midast:"*",midcir:"\u2af0",mid:"\u2223",middot:"\xb7",minusb:"\u229f",minus:"\u2212",minusd:"\u2238",minusdu:"\u2a2a",MinusPlus:"\u2213",mlcp:"\u2adb",mldr:"\u2026",mnplus:"\u2213",models:"\u22a7",Mopf:"\ud835\udd44",mopf:"\ud835\udd5e",mp:"\u2213",mscr:"\ud835\udcc2",Mscr:"\u2133",mstpos:"\u223e",Mu:"\u039c",mu:"\u03bc",multimap:"\u22b8",mumap:"\u22b8",nabla:"\u2207",Nacute:"\u0143",nacute:"\u0144",nang:"\u2220\u20d2",nap:"\u2249",napE:"\u2a70\u0338",napid:"\u224b\u0338",napos:"\u0149",napprox:"\u2249",natural:"\u266e",naturals:"\u2115",natur:"\u266e",nbsp:"\xa0",nbump:"\u224e\u0338",nbumpe:"\u224f\u0338",ncap:"\u2a43",Ncaron:"\u0147",ncaron:"\u0148",Ncedil:"\u0145",ncedil:"\u0146",ncong:"\u2247",ncongdot:"\u2a6d\u0338",ncup:"\u2a42",Ncy:"\u041d",ncy:"\u043d",ndash:"\u2013",nearhk:"\u2924",nearr:"\u2197",neArr:"\u21d7",nearrow:"\u2197",ne:"\u2260",nedot:"\u2250\u0338",NegativeMediumSpace:"\u200b",NegativeThickSpace:"\u200b",NegativeThinSpace:"\u200b",NegativeVeryThinSpace:"\u200b",nequiv:"\u2262",nesear:"\u2928",nesim:"\u2242\u0338",NestedGreaterGreater:"\u226b",NestedLessLess:"\u226a",NewLine:"\n",nexist:"\u2204",nexists:"\u2204",Nfr:"\ud835\udd11",nfr:"\ud835\udd2b",ngE:"\u2267\u0338",nge:"\u2271",ngeq:"\u2271",ngeqq:"\u2267\u0338",ngeqslant:"\u2a7e\u0338",nges:"\u2a7e\u0338",nGg:"\u22d9\u0338",ngsim:"\u2275",nGt:"\u226b\u20d2",ngt:"\u226f",ngtr:"\u226f",nGtv:"\u226b\u0338",nharr:"\u21ae",nhArr:"\u21ce",nhpar:"\u2af2",ni:"\u220b",nis:"\u22fc",nisd:"\u22fa",niv:"\u220b",NJcy:"\u040a",njcy:"\u045a",nlarr:"\u219a",nlArr:"\u21cd",nldr:"\u2025",nlE:"\u2266\u0338",nle:"\u2270",nleftarrow:"\u219a",nLeftarrow:"\u21cd",nleftrightarrow:"\u21ae",nLeftrightarrow:"\u21ce",nleq:"\u2270",nleqq:"\u2266\u0338",nleqslant:"\u2a7d\u0338",nles:"\u2a7d\u0338",nless:"\u226e",nLl:"\u22d8\u0338",nlsim:"\u2274",nLt:"\u226a\u20d2",nlt:"\u226e",nltri:"\u22ea",nltrie:"\u22ec",nLtv:"\u226a\u0338",nmid:"\u2224",NoBreak:"\u2060",NonBreakingSpace:"\xa0",nopf:"\ud835\udd5f",Nopf:"\u2115",Not:"\u2aec",not:"\xac",NotCongruent:"\u2262",NotCupCap:"\u226d",NotDoubleVerticalBar:"\u2226",NotElement:"\u2209",NotEqual:"\u2260",NotEqualTilde:"\u2242\u0338",NotExists:"\u2204",NotGreater:"\u226f",NotGreaterEqual:"\u2271",NotGreaterFullEqual:"\u2267\u0338",NotGreaterGreater:"\u226b\u0338",NotGreaterLess:"\u2279",NotGreaterSlantEqual:"\u2a7e\u0338",NotGreaterTilde:"\u2275",NotHumpDownHump:"\u224e\u0338",NotHumpEqual:"\u224f\u0338",notin:"\u2209",notindot:"\u22f5\u0338",notinE:"\u22f9\u0338",notinva:"\u2209",notinvb:"\u22f7",notinvc:"\u22f6",NotLeftTriangleBar:"\u29cf\u0338",NotLeftTriangle:"\u22ea",NotLeftTriangleEqual:"\u22ec",NotLess:"\u226e",NotLessEqual:"\u2270",NotLessGreater:"\u2278",NotLessLess:"\u226a\u0338",NotLessSlantEqual:"\u2a7d\u0338",NotLessTilde:"\u2274",NotNestedGreaterGreater:"\u2aa2\u0338",NotNestedLessLess:"\u2aa1\u0338",notni:"\u220c",notniva:"\u220c",notnivb:"\u22fe",notnivc:"\u22fd",NotPrecedes:"\u2280",NotPrecedesEqual:"\u2aaf\u0338",NotPrecedesSlantEqual:"\u22e0",NotReverseElement:"\u220c",NotRightTriangleBar:"\u29d0\u0338",NotRightTriangle:"\u22eb",NotRightTriangleEqual:"\u22ed",NotSquareSubset:"\u228f\u0338",NotSquareSubsetEqual:"\u22e2",NotSquareSuperset:"\u2290\u0338",NotSquareSupersetEqual:"\u22e3",NotSubset:"\u2282\u20d2",NotSubsetEqual:"\u2288",NotSucceeds:"\u2281",NotSucceedsEqual:"\u2ab0\u0338",NotSucceedsSlantEqual:"\u22e1",NotSucceedsTilde:"\u227f\u0338",NotSuperset:"\u2283\u20d2",NotSupersetEqual:"\u2289",NotTilde:"\u2241",NotTildeEqual:"\u2244",NotTildeFullEqual:"\u2247",NotTildeTilde:"\u2249",NotVerticalBar:"\u2224",nparallel:"\u2226",npar:"\u2226",nparsl:"\u2afd\u20e5",npart:"\u2202\u0338",npolint:"\u2a14",npr:"\u2280",nprcue:"\u22e0",nprec:"\u2280",npreceq:"\u2aaf\u0338",npre:"\u2aaf\u0338",nrarrc:"\u2933\u0338",nrarr:"\u219b",nrArr:"\u21cf",nrarrw:"\u219d\u0338",nrightarrow:"\u219b",nRightarrow:"\u21cf",nrtri:"\u22eb",nrtrie:"\u22ed",nsc:"\u2281",nsccue:"\u22e1",nsce:"\u2ab0\u0338",Nscr:"\ud835\udca9",nscr:"\ud835\udcc3",nshortmid:"\u2224",nshortparallel:"\u2226",nsim:"\u2241",nsime:"\u2244",nsimeq:"\u2244",nsmid:"\u2224",nspar:"\u2226",nsqsube:"\u22e2",nsqsupe:"\u22e3",nsub:"\u2284",nsubE:"\u2ac5\u0338",nsube:"\u2288",nsubset:"\u2282\u20d2",nsubseteq:"\u2288",nsubseteqq:"\u2ac5\u0338",nsucc:"\u2281",nsucceq:"\u2ab0\u0338",nsup:"\u2285",nsupE:"\u2ac6\u0338",nsupe:"\u2289",nsupset:"\u2283\u20d2",nsupseteq:"\u2289",nsupseteqq:"\u2ac6\u0338",ntgl:"\u2279",Ntilde:"\xd1",ntilde:"\xf1",ntlg:"\u2278",ntriangleleft:"\u22ea",ntrianglelefteq:"\u22ec",ntriangleright:"\u22eb",ntrianglerighteq:"\u22ed",Nu:"\u039d",nu:"\u03bd",num:"#",numero:"\u2116",numsp:"\u2007",nvap:"\u224d\u20d2",nvdash:"\u22ac",nvDash:"\u22ad",nVdash:"\u22ae",nVDash:"\u22af",nvge:"\u2265\u20d2",nvgt:">\u20d2",nvHarr:"\u2904",nvinfin:"\u29de",nvlArr:"\u2902",nvle:"\u2264\u20d2",nvlt:"<\u20d2",nvltrie:"\u22b4\u20d2",nvrArr:"\u2903",nvrtrie:"\u22b5\u20d2",nvsim:"\u223c\u20d2",nwarhk:"\u2923",nwarr:"\u2196",nwArr:"\u21d6",nwarrow:"\u2196",nwnear:"\u2927",Oacute:"\xd3",oacute:"\xf3",oast:"\u229b",Ocirc:"\xd4",ocirc:"\xf4",ocir:"\u229a",Ocy:"\u041e",ocy:"\u043e",odash:"\u229d",Odblac:"\u0150",odblac:"\u0151",odiv:"\u2a38",odot:"\u2299",odsold:"\u29bc",OElig:"\u0152",oelig:"\u0153",ofcir:"\u29bf",Ofr:"\ud835\udd12",ofr:"\ud835\udd2c",ogon:"\u02db",Ograve:"\xd2",ograve:"\xf2",ogt:"\u29c1",ohbar:"\u29b5",ohm:"\u03a9",oint:"\u222e",olarr:"\u21ba",olcir:"\u29be",olcross:"\u29bb",oline:"\u203e",olt:"\u29c0",Omacr:"\u014c",omacr:"\u014d",Omega:"\u03a9",omega:"\u03c9",Omicron:"\u039f",omicron:"\u03bf",omid:"\u29b6",ominus:"\u2296",Oopf:"\ud835\udd46",oopf:"\ud835\udd60",opar:"\u29b7",OpenCurlyDoubleQuote:"\u201c",OpenCurlyQuote:"\u2018",operp:"\u29b9",oplus:"\u2295",orarr:"\u21bb",Or:"\u2a54",or:"\u2228",ord:"\u2a5d",order:"\u2134",orderof:"\u2134",ordf:"\xaa",ordm:"\xba",origof:"\u22b6",oror:"\u2a56",orslope:"\u2a57",orv:"\u2a5b",oS:"\u24c8",Oscr:"\ud835\udcaa",oscr:"\u2134",Oslash:"\xd8",oslash:"\xf8",osol:"\u2298",Otilde:"\xd5",otilde:"\xf5",otimesas:"\u2a36",Otimes:"\u2a37",otimes:"\u2297",Ouml:"\xd6",ouml:"\xf6",ovbar:"\u233d",OverBar:"\u203e",OverBrace:"\u23de",OverBracket:"\u23b4",OverParenthesis:"\u23dc",para:"\xb6",parallel:"\u2225",par:"\u2225",parsim:"\u2af3",parsl:"\u2afd",part:"\u2202",PartialD:"\u2202",Pcy:"\u041f",pcy:"\u043f",percnt:"%",period:".",permil:"\u2030",perp:"\u22a5",pertenk:"\u2031",Pfr:"\ud835\udd13",pfr:"\ud835\udd2d",Phi:"\u03a6",phi:"\u03c6",phiv:"\u03d5",phmmat:"\u2133",phone:"\u260e",Pi:"\u03a0",pi:"\u03c0",pitchfork:"\u22d4",piv:"\u03d6",planck:"\u210f",planckh:"\u210e",plankv:"\u210f",plusacir:"\u2a23",plusb:"\u229e",pluscir:"\u2a22",plus:"+",plusdo:"\u2214",plusdu:"\u2a25",pluse:"\u2a72",PlusMinus:"\xb1",plusmn:"\xb1",plussim:"\u2a26",plustwo:"\u2a27",pm:"\xb1",Poincareplane:"\u210c",pointint:"\u2a15",popf:"\ud835\udd61",Popf:"\u2119",pound:"\xa3",prap:"\u2ab7",Pr:"\u2abb",pr:"\u227a",prcue:"\u227c",precapprox:"\u2ab7",prec:"\u227a",preccurlyeq:"\u227c",Precedes:"\u227a",PrecedesEqual:"\u2aaf",PrecedesSlantEqual:"\u227c",PrecedesTilde:"\u227e",preceq:"\u2aaf",precnapprox:"\u2ab9",precneqq:"\u2ab5",precnsim:"\u22e8",pre:"\u2aaf",prE:"\u2ab3",precsim:"\u227e",prime:"\u2032",Prime:"\u2033",primes:"\u2119",prnap:"\u2ab9",prnE:"\u2ab5",prnsim:"\u22e8",prod:"\u220f",Product:"\u220f",profalar:"\u232e",profline:"\u2312",profsurf:"\u2313",prop:"\u221d",Proportional:"\u221d",Proportion:"\u2237",propto:"\u221d",prsim:"\u227e",prurel:"\u22b0",Pscr:"\ud835\udcab",pscr:"\ud835\udcc5",Psi:"\u03a8",psi:"\u03c8",puncsp:"\u2008",Qfr:"\ud835\udd14",qfr:"\ud835\udd2e",qint:"\u2a0c",qopf:"\ud835\udd62",Qopf:"\u211a",qprime:"\u2057",Qscr:"\ud835\udcac",qscr:"\ud835\udcc6",quaternions:"\u210d",quatint:"\u2a16",quest:"?",questeq:"\u225f",quot:'"',QUOT:'"',rAarr:"\u21db",race:"\u223d\u0331",Racute:"\u0154",racute:"\u0155",radic:"\u221a",raemptyv:"\u29b3",rang:"\u27e9",Rang:"\u27eb",rangd:"\u2992",range:"\u29a5",rangle:"\u27e9",raquo:"\xbb",rarrap:"\u2975",rarrb:"\u21e5",rarrbfs:"\u2920",rarrc:"\u2933",rarr:"\u2192",Rarr:"\u21a0",rArr:"\u21d2",rarrfs:"\u291e",rarrhk:"\u21aa",rarrlp:"\u21ac",rarrpl:"\u2945",rarrsim:"\u2974",Rarrtl:"\u2916",rarrtl:"\u21a3",rarrw:"\u219d",ratail:"\u291a",rAtail:"\u291c",ratio:"\u2236",rationals:"\u211a",rbarr:"\u290d",rBarr:"\u290f",RBarr:"\u2910",rbbrk:"\u2773",rbrace:"}",rbrack:"]",rbrke:"\u298c",rbrksld:"\u298e",rbrkslu:"\u2990",Rcaron:"\u0158",rcaron:"\u0159",Rcedil:"\u0156",rcedil:"\u0157",rceil:"\u2309",rcub:"}",Rcy:"\u0420",rcy:"\u0440",rdca:"\u2937",rdldhar:"\u2969",rdquo:"\u201d",rdquor:"\u201d",rdsh:"\u21b3",real:"\u211c",realine:"\u211b",realpart:"\u211c",reals:"\u211d",Re:"\u211c",rect:"\u25ad",reg:"\xae",REG:"\xae",ReverseElement:"\u220b",ReverseEquilibrium:"\u21cb",ReverseUpEquilibrium:"\u296f",rfisht:"\u297d",rfloor:"\u230b",rfr:"\ud835\udd2f",Rfr:"\u211c",rHar:"\u2964",rhard:"\u21c1",rharu:"\u21c0",rharul:"\u296c",Rho:"\u03a1",rho:"\u03c1",rhov:"\u03f1",RightAngleBracket:"\u27e9",RightArrowBar:"\u21e5",rightarrow:"\u2192",RightArrow:"\u2192",Rightarrow:"\u21d2",RightArrowLeftArrow:"\u21c4",rightarrowtail:"\u21a3",RightCeiling:"\u2309",RightDoubleBracket:"\u27e7",RightDownTeeVector:"\u295d",RightDownVectorBar:"\u2955",RightDownVector:"\u21c2",RightFloor:"\u230b",rightharpoondown:"\u21c1",rightharpoonup:"\u21c0",rightleftarrows:"\u21c4",rightleftharpoons:"\u21cc",rightrightarrows:"\u21c9",rightsquigarrow:"\u219d",RightTeeArrow:"\u21a6",RightTee:"\u22a2",RightTeeVector:"\u295b",rightthreetimes:"\u22cc",RightTriangleBar:"\u29d0",RightTriangle:"\u22b3",RightTriangleEqual:"\u22b5",RightUpDownVector:"\u294f",RightUpTeeVector:"\u295c",RightUpVectorBar:"\u2954",RightUpVector:"\u21be",RightVectorBar:"\u2953",RightVector:"\u21c0",ring:"\u02da",risingdotseq:"\u2253",rlarr:"\u21c4",rlhar:"\u21cc",rlm:"\u200f",rmoustache:"\u23b1",rmoust:"\u23b1",rnmid:"\u2aee",roang:"\u27ed",roarr:"\u21fe",robrk:"\u27e7",ropar:"\u2986",ropf:"\ud835\udd63",Ropf:"\u211d",roplus:"\u2a2e",rotimes:"\u2a35",RoundImplies:"\u2970",rpar:")",rpargt:"\u2994",rppolint:"\u2a12",rrarr:"\u21c9",Rrightarrow:"\u21db",rsaquo:"\u203a",rscr:"\ud835\udcc7",Rscr:"\u211b",rsh:"\u21b1",Rsh:"\u21b1",rsqb:"]",rsquo:"\u2019",rsquor:"\u2019",rthree:"\u22cc",rtimes:"\u22ca",rtri:"\u25b9",rtrie:"\u22b5",rtrif:"\u25b8",rtriltri:"\u29ce",RuleDelayed:"\u29f4",ruluhar:"\u2968",rx:"\u211e",Sacute:"\u015a",sacute:"\u015b",sbquo:"\u201a",scap:"\u2ab8",Scaron:"\u0160",scaron:"\u0161",Sc:"\u2abc",sc:"\u227b",sccue:"\u227d",sce:"\u2ab0",scE:"\u2ab4",Scedil:"\u015e",scedil:"\u015f",Scirc:"\u015c",scirc:"\u015d",scnap:"\u2aba",scnE:"\u2ab6",scnsim:"\u22e9",scpolint:"\u2a13",scsim:"\u227f",Scy:"\u0421",scy:"\u0441",sdotb:"\u22a1",sdot:"\u22c5",sdote:"\u2a66",searhk:"\u2925",searr:"\u2198",seArr:"\u21d8",searrow:"\u2198",sect:"\xa7",semi:";",seswar:"\u2929",setminus:"\u2216",setmn:"\u2216",sext:"\u2736",Sfr:"\ud835\udd16",sfr:"\ud835\udd30",sfrown:"\u2322",sharp:"\u266f",SHCHcy:"\u0429",shchcy:"\u0449",SHcy:"\u0428",shcy:"\u0448",ShortDownArrow:"\u2193",ShortLeftArrow:"\u2190",shortmid:"\u2223",shortparallel:"\u2225",ShortRightArrow:"\u2192",ShortUpArrow:"\u2191",shy:"\xad",Sigma:"\u03a3",sigma:"\u03c3",sigmaf:"\u03c2",sigmav:"\u03c2",sim:"\u223c",simdot:"\u2a6a",sime:"\u2243",simeq:"\u2243",simg:"\u2a9e",simgE:"\u2aa0",siml:"\u2a9d",simlE:"\u2a9f",simne:"\u2246",simplus:"\u2a24",simrarr:"\u2972",slarr:"\u2190",SmallCircle:"\u2218",smallsetminus:"\u2216",smashp:"\u2a33",smeparsl:"\u29e4",smid:"\u2223",smile:"\u2323",smt:"\u2aaa",smte:"\u2aac",smtes:"\u2aac\ufe00",SOFTcy:"\u042c",softcy:"\u044c",solbar:"\u233f",solb:"\u29c4",sol:"/",Sopf:"\ud835\udd4a",sopf:"\ud835\udd64",spades:"\u2660",spadesuit:"\u2660",spar:"\u2225",sqcap:"\u2293",sqcaps:"\u2293\ufe00",sqcup:"\u2294",sqcups:"\u2294\ufe00",Sqrt:"\u221a",sqsub:"\u228f",sqsube:"\u2291",sqsubset:"\u228f",sqsubseteq:"\u2291",sqsup:"\u2290",sqsupe:"\u2292",sqsupset:"\u2290",sqsupseteq:"\u2292",square:"\u25a1",Square:"\u25a1",SquareIntersection:"\u2293",SquareSubset:"\u228f",SquareSubsetEqual:"\u2291",SquareSuperset:"\u2290",SquareSupersetEqual:"\u2292",SquareUnion:"\u2294",squarf:"\u25aa",squ:"\u25a1",squf:"\u25aa",srarr:"\u2192",Sscr:"\ud835\udcae",sscr:"\ud835\udcc8",ssetmn:"\u2216",ssmile:"\u2323",sstarf:"\u22c6",Star:"\u22c6",star:"\u2606",starf:"\u2605",straightepsilon:"\u03f5",straightphi:"\u03d5",strns:"\xaf",sub:"\u2282",Sub:"\u22d0",subdot:"\u2abd",subE:"\u2ac5",sube:"\u2286",subedot:"\u2ac3",submult:"\u2ac1",subnE:"\u2acb",subne:"\u228a",subplus:"\u2abf",subrarr:"\u2979",subset:"\u2282",Subset:"\u22d0",subseteq:"\u2286",subseteqq:"\u2ac5",SubsetEqual:"\u2286",subsetneq:"\u228a",subsetneqq:"\u2acb",subsim:"\u2ac7",subsub:"\u2ad5",subsup:"\u2ad3",succapprox:"\u2ab8",succ:"\u227b",succcurlyeq:"\u227d",Succeeds:"\u227b",SucceedsEqual:"\u2ab0",SucceedsSlantEqual:"\u227d",SucceedsTilde:"\u227f",succeq:"\u2ab0",succnapprox:"\u2aba",succneqq:"\u2ab6",succnsim:"\u22e9",succsim:"\u227f",SuchThat:"\u220b",sum:"\u2211",Sum:"\u2211",sung:"\u266a",sup1:"\xb9",sup2:"\xb2",sup3:"\xb3",sup:"\u2283",Sup:"\u22d1",supdot:"\u2abe",supdsub:"\u2ad8",supE:"\u2ac6",supe:"\u2287",supedot:"\u2ac4",Superset:"\u2283",SupersetEqual:"\u2287",suphsol:"\u27c9",suphsub:"\u2ad7",suplarr:"\u297b",supmult:"\u2ac2",supnE:"\u2acc",supne:"\u228b",supplus:"\u2ac0",supset:"\u2283",Supset:"\u22d1",supseteq:"\u2287",supseteqq:"\u2ac6",supsetneq:"\u228b",supsetneqq:"\u2acc",supsim:"\u2ac8",supsub:"\u2ad4",supsup:"\u2ad6",swarhk:"\u2926",swarr:"\u2199",swArr:"\u21d9",swarrow:"\u2199",swnwar:"\u292a",szlig:"\xdf",Tab:"\t",target:"\u2316",Tau:"\u03a4",tau:"\u03c4",tbrk:"\u23b4",Tcaron:"\u0164",tcaron:"\u0165",Tcedil:"\u0162",tcedil:"\u0163",Tcy:"\u0422",tcy:"\u0442",tdot:"\u20db",telrec:"\u2315",Tfr:"\ud835\udd17",tfr:"\ud835\udd31",there4:"\u2234",therefore:"\u2234",Therefore:"\u2234",Theta:"\u0398",theta:"\u03b8",thetasym:"\u03d1",thetav:"\u03d1",thickapprox:"\u2248",thicksim:"\u223c",ThickSpace:"\u205f\u200a",ThinSpace:"\u2009",thinsp:"\u2009",thkap:"\u2248",thksim:"\u223c",THORN:"\xde",thorn:"\xfe",tilde:"\u02dc",Tilde:"\u223c",TildeEqual:"\u2243",TildeFullEqual:"\u2245",TildeTilde:"\u2248",timesbar:"\u2a31",timesb:"\u22a0",times:"\xd7",timesd:"\u2a30",tint:"\u222d",toea:"\u2928",topbot:"\u2336",topcir:"\u2af1",top:"\u22a4",Topf:"\ud835\udd4b",topf:"\ud835\udd65",topfork:"\u2ada",tosa:"\u2929",tprime:"\u2034",trade:"\u2122",TRADE:"\u2122",triangle:"\u25b5",triangledown:"\u25bf",triangleleft:"\u25c3",trianglelefteq:"\u22b4",triangleq:"\u225c",triangleright:"\u25b9",trianglerighteq:"\u22b5",tridot:"\u25ec",trie:"\u225c",triminus:"\u2a3a",TripleDot:"\u20db",triplus:"\u2a39",trisb:"\u29cd",tritime:"\u2a3b",trpezium:"\u23e2",Tscr:"\ud835\udcaf",tscr:"\ud835\udcc9",TScy:"\u0426",tscy:"\u0446",TSHcy:"\u040b",tshcy:"\u045b",Tstrok:"\u0166",tstrok:"\u0167",twixt:"\u226c",twoheadleftarrow:"\u219e",twoheadrightarrow:"\u21a0",Uacute:"\xda",uacute:"\xfa",uarr:"\u2191",Uarr:"\u219f",uArr:"\u21d1",Uarrocir:"\u2949",Ubrcy:"\u040e",ubrcy:"\u045e",Ubreve:"\u016c",ubreve:"\u016d",Ucirc:"\xdb",ucirc:"\xfb",Ucy:"\u0423",ucy:"\u0443",udarr:"\u21c5",Udblac:"\u0170",udblac:"\u0171",udhar:"\u296e",ufisht:"\u297e",Ufr:"\ud835\udd18",ufr:"\ud835\udd32",Ugrave:"\xd9",ugrave:"\xf9",uHar:"\u2963",uharl:"\u21bf",uharr:"\u21be",uhblk:"\u2580",ulcorn:"\u231c",ulcorner:"\u231c",ulcrop:"\u230f",ultri:"\u25f8",Umacr:"\u016a",umacr:"\u016b",uml:"\xa8",UnderBar:"_",UnderBrace:"\u23df",UnderBracket:"\u23b5",UnderParenthesis:"\u23dd",Union:"\u22c3",UnionPlus:"\u228e",Uogon:"\u0172",uogon:"\u0173",Uopf:"\ud835\udd4c",uopf:"\ud835\udd66",UpArrowBar:"\u2912",uparrow:"\u2191",UpArrow:"\u2191",Uparrow:"\u21d1",UpArrowDownArrow:"\u21c5",updownarrow:"\u2195",UpDownArrow:"\u2195",Updownarrow:"\u21d5",UpEquilibrium:"\u296e",upharpoonleft:"\u21bf",upharpoonright:"\u21be",uplus:"\u228e",UpperLeftArrow:"\u2196",UpperRightArrow:"\u2197",upsi:"\u03c5",Upsi:"\u03d2",upsih:"\u03d2",Upsilon:"\u03a5",upsilon:"\u03c5",UpTeeArrow:"\u21a5",UpTee:"\u22a5",upuparrows:"\u21c8",urcorn:"\u231d",urcorner:"\u231d",urcrop:"\u230e",Uring:"\u016e",uring:"\u016f",urtri:"\u25f9",Uscr:"\ud835\udcb0",uscr:"\ud835\udcca",utdot:"\u22f0",Utilde:"\u0168",utilde:"\u0169",utri:"\u25b5",utrif:"\u25b4",uuarr:"\u21c8",Uuml:"\xdc",uuml:"\xfc",uwangle:"\u29a7",vangrt:"\u299c",varepsilon:"\u03f5",varkappa:"\u03f0",varnothing:"\u2205",varphi:"\u03d5",varpi:"\u03d6",varpropto:"\u221d",varr:"\u2195",vArr:"\u21d5",varrho:"\u03f1",varsigma:"\u03c2",varsubsetneq:"\u228a\ufe00",varsubsetneqq:"\u2acb\ufe00",varsupsetneq:"\u228b\ufe00",varsupsetneqq:"\u2acc\ufe00",vartheta:"\u03d1",vartriangleleft:"\u22b2",vartriangleright:"\u22b3",vBar:"\u2ae8",Vbar:"\u2aeb",vBarv:"\u2ae9",Vcy:"\u0412",vcy:"\u0432",vdash:"\u22a2",vDash:"\u22a8",Vdash:"\u22a9",VDash:"\u22ab",Vdashl:"\u2ae6",veebar:"\u22bb",vee:"\u2228",Vee:"\u22c1",veeeq:"\u225a",vellip:"\u22ee",verbar:"|",Verbar:"\u2016",vert:"|",Vert:"\u2016",VerticalBar:"\u2223",VerticalLine:"|",VerticalSeparator:"\u2758",VerticalTilde:"\u2240",VeryThinSpace:"\u200a",Vfr:"\ud835\udd19",vfr:"\ud835\udd33",vltri:"\u22b2",vnsub:"\u2282\u20d2",vnsup:"\u2283\u20d2",Vopf:"\ud835\udd4d",vopf:"\ud835\udd67",vprop:"\u221d",vrtri:"\u22b3",Vscr:"\ud835\udcb1",vscr:"\ud835\udccb",vsubnE:"\u2acb\ufe00",vsubne:"\u228a\ufe00",vsupnE:"\u2acc\ufe00",vsupne:"\u228b\ufe00",Vvdash:"\u22aa",vzigzag:"\u299a",Wcirc:"\u0174",wcirc:"\u0175",wedbar:"\u2a5f",wedge:"\u2227",Wedge:"\u22c0",wedgeq:"\u2259",weierp:"\u2118",Wfr:"\ud835\udd1a",wfr:"\ud835\udd34",Wopf:"\ud835\udd4e",wopf:"\ud835\udd68",wp:"\u2118",wr:"\u2240",wreath:"\u2240",Wscr:"\ud835\udcb2",wscr:"\ud835\udccc",xcap:"\u22c2",xcirc:"\u25ef",xcup:"\u22c3",xdtri:"\u25bd",Xfr:"\ud835\udd1b",xfr:"\ud835\udd35",xharr:"\u27f7",xhArr:"\u27fa",Xi:"\u039e",xi:"\u03be",xlarr:"\u27f5",xlArr:"\u27f8",xmap:"\u27fc",xnis:"\u22fb",xodot:"\u2a00",Xopf:"\ud835\udd4f",xopf:"\ud835\udd69",xoplus:"\u2a01",xotime:"\u2a02",xrarr:"\u27f6",xrArr:"\u27f9",Xscr:"\ud835\udcb3",xscr:"\ud835\udccd",xsqcup:"\u2a06",xuplus:"\u2a04",xutri:"\u25b3",xvee:"\u22c1",xwedge:"\u22c0",Yacute:"\xdd",yacute:"\xfd",YAcy:"\u042f",yacy:"\u044f",Ycirc:"\u0176",ycirc:"\u0177",Ycy:"\u042b",ycy:"\u044b",yen:"\xa5",Yfr:"\ud835\udd1c",yfr:"\ud835\udd36",YIcy:"\u0407",yicy:"\u0457",Yopf:"\ud835\udd50",yopf:"\ud835\udd6a",Yscr:"\ud835\udcb4",yscr:"\ud835\udcce",YUcy:"\u042e",yucy:"\u044e",yuml:"\xff",Yuml:"\u0178",Zacute:"\u0179",zacute:"\u017a",Zcaron:"\u017d",zcaron:"\u017e",Zcy:"\u0417",zcy:"\u0437",Zdot:"\u017b",zdot:"\u017c",zeetrf:"\u2128",ZeroWidthSpace:"\u200b",Zeta:"\u0396",zeta:"\u03b6",zfr:"\ud835\udd37",Zfr:"\u2128",ZHcy:"\u0416",zhcy:"\u0436",zigrarr:"\u21dd",zopf:"\ud835\udd6b",Zopf:"\u2124",Zscr:"\ud835\udcb5",zscr:"\ud835\udccf",zwj:"\u200d",zwnj:"\u200c"},t=/[!-#%-\*,-\/:;\?@\[-\]_\{\}\xA1\xA7\xAB\xB6\xB7\xBB\xBF\u037E\u0387\u055A-\u055F\u0589\u058A\u05BE\u05C0\u05C3\u05C6\u05F3\u05F4\u0609\u060A\u060C\u060D\u061B\u061E\u061F\u066A-\u066D\u06D4\u0700-\u070D\u07F7-\u07F9\u0830-\u083E\u085E\u0964\u0965\u0970\u09FD\u0A76\u0AF0\u0C84\u0DF4\u0E4F\u0E5A\u0E5B\u0F04-\u0F12\u0F14\u0F3A-\u0F3D\u0F85\u0FD0-\u0FD4\u0FD9\u0FDA\u104A-\u104F\u10FB\u1360-\u1368\u1400\u166D\u166E\u169B\u169C\u16EB-\u16ED\u1735\u1736\u17D4-\u17D6\u17D8-\u17DA\u1800-\u180A\u1944\u1945\u1A1E\u1A1F\u1AA0-\u1AA6\u1AA8-\u1AAD\u1B5A-\u1B60\u1BFC-\u1BFF\u1C3B-\u1C3F\u1C7E\u1C7F\u1CC0-\u1CC7\u1CD3\u2010-\u2027\u2030-\u2043\u2045-\u2051\u2053-\u205E\u207D\u207E\u208D\u208E\u2308-\u230B\u2329\u232A\u2768-\u2775\u27C5\u27C6\u27E6-\u27EF\u2983-\u2998\u29D8-\u29DB\u29FC\u29FD\u2CF9-\u2CFC\u2CFE\u2CFF\u2D70\u2E00-\u2E2E\u2E30-\u2E4E\u3001-\u3003\u3008-\u3011\u3014-\u301F\u3030\u303D\u30A0\u30FB\uA4FE\uA4FF\uA60D-\uA60F\uA673\uA67E\uA6F2-\uA6F7\uA874-\uA877\uA8CE\uA8CF\uA8F8-\uA8FA\uA8FC\uA92E\uA92F\uA95F\uA9C1-\uA9CD\uA9DE\uA9DF\uAA5C-\uAA5F\uAADE\uAADF\uAAF0\uAAF1\uABEB\uFD3E\uFD3F\uFE10-\uFE19\uFE30-\uFE52\uFE54-\uFE61\uFE63\uFE68\uFE6A\uFE6B\uFF01-\uFF03\uFF05-\uFF0A\uFF0C-\uFF0F\uFF1A\uFF1B\uFF1F\uFF20\uFF3B-\uFF3D\uFF3F\uFF5B\uFF5D\uFF5F-\uFF65]|\uD800[\uDD00-\uDD02\uDF9F\uDFD0]|\uD801\uDD6F|\uD802[\uDC57\uDD1F\uDD3F\uDE50-\uDE58\uDE7F\uDEF0-\uDEF6\uDF39-\uDF3F\uDF99-\uDF9C]|\uD803[\uDF55-\uDF59]|\uD804[\uDC47-\uDC4D\uDCBB\uDCBC\uDCBE-\uDCC1\uDD40-\uDD43\uDD74\uDD75\uDDC5-\uDDC8\uDDCD\uDDDB\uDDDD-\uDDDF\uDE38-\uDE3D\uDEA9]|\uD805[\uDC4B-\uDC4F\uDC5B\uDC5D\uDCC6\uDDC1-\uDDD7\uDE41-\uDE43\uDE60-\uDE6C\uDF3C-\uDF3E]|\uD806[\uDC3B\uDE3F-\uDE46\uDE9A-\uDE9C\uDE9E-\uDEA2]|\uD807[\uDC41-\uDC45\uDC70\uDC71\uDEF7\uDEF8]|\uD809[\uDC70-\uDC74]|\uD81A[\uDE6E\uDE6F\uDEF5\uDF37-\uDF3B\uDF44]|\uD81B[\uDE97-\uDE9A]|\uD82F\uDC9F|\uD836[\uDE87-\uDE8B]|\uD83A[\uDD5E\uDD5F]/,n={};function s(e,r,t){var o,i,a,c,l,u="";for("string"!=typeof r&&(t=r,r=s.defaultChars),void 0===t&&(t=!0),l=function(e){var r,t,s=n[e];if(s)return s;for(s=n[e]=[],r=0;r<128;r++)t=String.fromCharCode(r),/^[0-9a-z]$/i.test(t)?s.push(t):s.push("%"+("0"+r.toString(16).toUpperCase()).slice(-2));for(r=0;r<e.length;r++)s[e.charCodeAt(r)]=e[r];return s}(r),o=0,i=e.length;o<i;o++)if(a=e.charCodeAt(o),t&&37===a&&o+2<i&&/^[0-9a-f]{2}$/i.test(e.slice(o+1,o+3)))u+=e.slice(o,o+3),o+=2;else if(a<128)u+=l[a];else if(a>=55296&&a<=57343){if(a>=55296&&a<=56319&&o+1<i&&(c=e.charCodeAt(o+1))>=56320&&c<=57343){u+=encodeURIComponent(e[o]+e[o+1]),o++;continue}u+="%EF%BF%BD"}else u+=encodeURIComponent(e[o]);return u}s.defaultChars=";/?:@&=+$,-_.!~*'()#",s.componentChars="-_.!~*'()";var o=s,i={};function a(e,r){var t;return"string"!=typeof r&&(r=a.defaultChars),t=function(e){var r,t,n=i[e];if(n)return n;for(n=i[e]=[],r=0;r<128;r++)t=String.fromCharCode(r),n.push(t);for(r=0;r<e.length;r++)n[t=e.charCodeAt(r)]="%"+("0"+t.toString(16).toUpperCase()).slice(-2);return n}(r),e.replace(/(%[a-f0-9]{2})+/gi,(function(e){var r,n,s,o,i,a,c,l="";for(r=0,n=e.length;r<n;r+=3)(s=parseInt(e.slice(r+1,r+3),16))<128?l+=t[s]:192==(224&s)&&r+3<n&&128==(192&(o=parseInt(e.slice(r+4,r+6),16)))?(l+=(c=s<<6&1984|63&o)<128?"\ufffd\ufffd":String.fromCharCode(c),r+=3):224==(240&s)&&r+6<n&&(o=parseInt(e.slice(r+4,r+6),16),i=parseInt(e.slice(r+7,r+9),16),128==(192&o)&&128==(192&i))?(l+=(c=s<<12&61440|o<<6&4032|63&i)<2048||c>=55296&&c<=57343?"\ufffd\ufffd\ufffd":String.fromCharCode(c),r+=6):240==(248&s)&&r+9<n&&(o=parseInt(e.slice(r+4,r+6),16),i=parseInt(e.slice(r+7,r+9),16),a=parseInt(e.slice(r+10,r+12),16),128==(192&o)&&128==(192&i)&&128==(192&a))?((c=s<<18&1835008|o<<12&258048|i<<6&4032|63&a)<65536||c>1114111?l+="\ufffd\ufffd\ufffd\ufffd":(c-=65536,l+=String.fromCharCode(55296+(c>>10),56320+(1023&c))),r+=9):l+="\ufffd";return l}))}a.defaultChars=";/?:@&=+$,#",a.componentChars="";var c=a;function l(){this.protocol=null,this.slashes=null,this.auth=null,this.port=null,this.hostname=null,this.hash=null,this.search=null,this.pathname=null}var u=/^([a-z0-9.+-]+:)/i,p=/:[0-9]*$/,h=/^(\/\/?(?!\/)[^\?\s]*)(\?[^\s]*)?$/,f=["{","}","|","\\","^","`"].concat(["<",">",'"',"`"," ","\r","\n","\t"]),d=["'"].concat(f),m=["%","/","?",";","#"].concat(d),g=["/","?","#"],_=/^[+a-z0-9A-Z_-]{0,63}$/,k=/^([+a-z0-9A-Z_-]{0,63})(.*)$/,b={javascript:!0,"javascript:":!0},v={http:!0,https:!0,ftp:!0,gopher:!0,file:!0,"http:":!0,"https:":!0,"ftp:":!0,"gopher:":!0,"file:":!0};l.prototype.parse=function(e,r){var t,n,s,o,i,a=e;if(a=a.trim(),!r&&1===e.split("#").length){var c=h.exec(a);if(c)return this.pathname=c[1],c[2]&&(this.search=c[2]),this}var l=u.exec(a);if(l&&(s=(l=l[0]).toLowerCase(),this.protocol=l,a=a.substr(l.length)),(r||l||a.match(/^\/\/[^@\/]+@[^@\/]+/))&&(!(i="//"===a.substr(0,2))||l&&b[l]||(a=a.substr(2),this.slashes=!0)),!b[l]&&(i||l&&!v[l])){var p,f,d=-1;for(t=0;t<g.length;t++)-1!==(o=a.indexOf(g[t]))&&(-1===d||o<d)&&(d=o);for(-1!==(f=-1===d?a.lastIndexOf("@"):a.lastIndexOf("@",d))&&(p=a.slice(0,f),a=a.slice(f+1),this.auth=p),d=-1,t=0;t<m.length;t++)-1!==(o=a.indexOf(m[t]))&&(-1===d||o<d)&&(d=o);-1===d&&(d=a.length),":"===a[d-1]&&d--;var C=a.slice(0,d);a=a.slice(d),this.parseHost(C),this.hostname=this.hostname||"";var y="["===this.hostname[0]&&"]"===this.hostname[this.hostname.length-1];if(!y){var A=this.hostname.split(/\./);for(t=0,n=A.length;t<n;t++){var x=A[t];if(x&&!x.match(_)){for(var D="",w=0,E=x.length;w<E;w++)x.charCodeAt(w)>127?D+="x":D+=x[w];if(!D.match(_)){var q=A.slice(0,t),S=A.slice(t+1),F=x.match(k);F&&(q.push(F[1]),S.unshift(F[2])),S.length&&(a=S.join(".")+a),this.hostname=q.join(".");break}}}}this.hostname.length>255&&(this.hostname=""),y&&(this.hostname=this.hostname.substr(1,this.hostname.length-2))}var L=a.indexOf("#");-1!==L&&(this.hash=a.substr(L),a=a.slice(0,L));var z=a.indexOf("?");return-1!==z&&(this.search=a.substr(z),a=a.slice(0,z)),a&&(this.pathname=a),v[s]&&this.hostname&&!this.pathname&&(this.pathname=""),this},l.prototype.parseHost=function(e){var r=p.exec(e);r&&(":"!==(r=r[0])&&(this.port=r.substr(1)),e=e.substr(0,e.length-r.length)),e&&(this.hostname=e)};var C={encode:o,decode:c,format:function(e){var r="";return r+=e.protocol||"",r+=e.slashes?"//":"",r+=e.auth?e.auth+"@":"",e.hostname&&-1!==e.hostname.indexOf(":")?r+="["+e.hostname+"]":r+=e.hostname||"",r+=e.port?":"+e.port:"",r+=e.pathname||"",r+=e.search||"",r+=e.hash||""},parse:function(e,r){if(e&&e instanceof l)return e;var t=new l;return t.parse(e,r),t}},y=/[\0-\uD7FF\uE000-\uFFFF]|[\uD800-\uDBFF][\uDC00-\uDFFF]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?:[^\uD800-\uDBFF]|^)[\uDC00-\uDFFF]/,A=/[\0-\x1F\x7F-\x9F]/,x=/[ \xA0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000]/,D={Any:y,Cc:A,Cf:/[\xAD\u0600-\u0605\u061C\u06DD\u070F\u08E2\u180E\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u206F\uFEFF\uFFF9-\uFFFB]|\uD804[\uDCBD\uDCCD]|\uD82F[\uDCA0-\uDCA3]|\uD834[\uDD73-\uDD7A]|\uDB40[\uDC01\uDC20-\uDC7F]/,P:t,Z:x},w=function(e,r,t){return t={path:r,exports:{},require:function(e,r){return function(){throw new Error("Dynamic requires are not currently supported by @rollup/plugin-commonjs")}(null==r&&t.path)}},e(t,t.exports),t.exports}((function(e,n){var s=Object.prototype.hasOwnProperty;function o(e,r){return s.call(e,r)}function i(e){return!(e>=55296&&e<=57343)&&(!(e>=64976&&e<=65007)&&(65535!=(65535&e)&&65534!=(65535&e)&&(!(e>=0&&e<=8)&&(11!==e&&(!(e>=14&&e<=31)&&(!(e>=127&&e<=159)&&!(e>1114111)))))))}function a(e){if(e>65535){var r=55296+((e-=65536)>>10),t=56320+(1023&e);return String.fromCharCode(r,t)}return String.fromCharCode(e)}var c=/\\([!"#$%&'()*+,\-.\/:;<=>?@[\\\]^_`{|}~])/g,l=new RegExp(c.source+"|"+/&([a-z#][a-z0-9]{1,31});/gi.source,"gi"),u=/^#((?:x[a-f0-9]{1,8}|[0-9]{1,8}))/i;var p=/[&<>"]/,h=/[&<>"]/g,f={"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"};function d(e){return f[e]}var m=/[.?*+^$[\]\\(){}|-]/g;n.lib={},n.lib.mdurl=C,n.lib.ucmicro=D,n.assign=function(e){var r=Array.prototype.slice.call(arguments,1);return r.forEach((function(r){if(r){if("object"!=typeof r)throw new TypeError(r+"must be object");Object.keys(r).forEach((function(t){e[t]=r[t]}))}})),e},n.isString=function(e){return"[object String]"===function(e){return Object.prototype.toString.call(e)}(e)},n.has=o,n.unescapeMd=function(e){return e.indexOf("\\")<0?e:e.replace(c,"$1")},n.unescapeAll=function(e){return e.indexOf("\\")<0&&e.indexOf("&")<0?e:e.replace(l,(function(e,t,n){return t||function(e,t){var n=0;return o(r,t)?r[t]:35===t.charCodeAt(0)&&u.test(t)&&i(n="x"===t[1].toLowerCase()?parseInt(t.slice(2),16):parseInt(t.slice(1),10))?a(n):e}(e,n)}))},n.isValidEntityCode=i,n.fromCodePoint=a,n.escapeHtml=function(e){return p.test(e)?e.replace(h,d):e},n.arrayReplaceAt=function(e,r,t){return[].concat(e.slice(0,r),t,e.slice(r+1))},n.isSpace=function(e){switch(e){case 9:case 32:return!0}return!1},n.isWhiteSpace=function(e){if(e>=8192&&e<=8202)return!0;switch(e){case 9:case 10:case 11:case 12:case 13:case 32:case 160:case 5760:case 8239:case 8287:case 12288:return!0}return!1},n.isMdAsciiPunct=function(e){switch(e){case 33:case 34:case 35:case 36:case 37:case 38:case 39:case 40:case 41:case 42:case 43:case 44:case 45:case 46:case 47:case 58:case 59:case 60:case 61:case 62:case 63:case 64:case 91:case 92:case 93:case 94:case 95:case 96:case 123:case 124:case 125:case 126:return!0;default:return!1}},n.isPunctChar=function(e){return t.test(e)},n.escapeRE=function(e){return e.replace(m,"\\$&")},n.normalizeReference=function(e){return e=e.trim().replace(/\s+/g," "),"\u1e7e"==="\u1e9e".toLowerCase()&&(e=e.replace(/\u1e9e/g,"\xdf")),e.toLowerCase().toUpperCase()}})),E=w.unescapeAll,q=w.unescapeAll,S=function(e,r,t){var n,s,o=r,i={ok:!1,pos:0,lines:0,str:""};if(60===e.charCodeAt(r)){for(r++;r<t;){if(10===(n=e.charCodeAt(r)))return i;if(60===n)return i;if(62===n)return i.pos=r+1,i.str=E(e.slice(o+1,r)),i.ok=!0,i;92===n&&r+1<t?r+=2:r++}return i}for(s=0;r<t&&32!==(n=e.charCodeAt(r))&&!(n<32||127===n);)if(92===n&&r+1<t){if(32===e.charCodeAt(r+1))break;r+=2}else{if(40===n&&++s>32)return i;if(41===n){if(0===s)break;s--}r++}return o===r||0!==s||(i.str=E(e.slice(o,r)),i.lines=0,i.pos=r,i.ok=!0),i},F=function(e,r,t){var n,s,o=0,i=r,a={ok:!1,pos:0,lines:0,str:""};if(r>=t)return a;if(34!==(s=e.charCodeAt(r))&&39!==s&&40!==s)return a;for(r++,40===s&&(s=41);r<t;){if((n=e.charCodeAt(r))===s)return a.pos=r+1,a.lines=o,a.str=q(e.slice(i+1,r)),a.ok=!0,a;if(40===n&&41===s)return a;10===n?o++:92===n&&r+1<t&&(r++,10===e.charCodeAt(r)&&o++),r++}return a},L={parseLinkLabel:function(e,r,t){var n,s,o,i,a=-1,c=e.posMax,l=e.pos;for(e.pos=r+1,n=1;e.pos<c;){if(93===(o=e.src.charCodeAt(e.pos))&&0===--n){s=!0;break}if(i=e.pos,e.md.inline.skipToken(e),91===o)if(i===e.pos-1)n++;else if(t)return e.pos=l,-1}return s&&(a=e.pos),e.pos=l,a},parseLinkDestination:S,parseLinkTitle:F},z=w.assign,T=w.unescapeAll,I=w.escapeHtml,M={};function R(){this.rules=z({},M)}M.code_inline=function(e,r,t,n,s){var o=e[r];return"<code"+s.renderAttrs(o)+">"+I(e[r].content)+"</code>"},M.code_block=function(e,r,t,n,s){var o=e[r];return"<pre"+s.renderAttrs(o)+"><code>"+I(e[r].content)+"</code></pre>\n"},M.fence=function(e,r,t,n,s){var o,i,a,c,l,u=e[r],p=u.info?T(u.info).trim():"",h="",f="";return p&&(h=(a=p.split(/(\s+)/g))[0],f=a.slice(2).join("")),0===(o=t.highlight&&t.highlight(u.content,h,f)||I(u.content)).indexOf("<pre")?o+"\n":p?(i=u.attrIndex("class"),c=u.attrs?u.attrs.slice():[],i<0?c.push(["class",t.langPrefix+h]):(c[i]=c[i].slice(),c[i][1]+=" "+t.langPrefix+h),l={attrs:c},"<pre><code"+s.renderAttrs(l)+">"+o+"</code></pre>\n"):"<pre><code"+s.renderAttrs(u)+">"+o+"</code></pre>\n"},M.image=function(e,r,t,n,s){var o=e[r];return o.attrs[o.attrIndex("alt")][1]=s.renderInlineAsText(o.children,t,n),s.renderToken(e,r,t)},M.hardbreak=function(e,r,t){return t.xhtmlOut?"<br />\n":"<br>\n"},M.softbreak=function(e,r,t){return t.breaks?t.xhtmlOut?"<br />\n":"<br>\n":"\n"},M.text=function(e,r){return I(e[r].content)},M.html_block=function(e,r){return e[r].content},M.html_inline=function(e,r){return e[r].content},R.prototype.renderAttrs=function(e){var r,t,n;if(!e.attrs)return"";for(n="",r=0,t=e.attrs.length;r<t;r++)n+=" "+I(e.attrs[r][0])+'="'+I(e.attrs[r][1])+'"';return n},R.prototype.renderToken=function(e,r,t){var n,s="",o=!1,i=e[r];return i.hidden?"":(i.block&&-1!==i.nesting&&r&&e[r-1].hidden&&(s+="\n"),s+=(-1===i.nesting?"</":"<")+i.tag,s+=this.renderAttrs(i),0===i.nesting&&t.xhtmlOut&&(s+=" /"),i.block&&(o=!0,1===i.nesting&&r+1<e.length&&("inline"===(n=e[r+1]).type||n.hidden||-1===n.nesting&&n.tag===i.tag)&&(o=!1)),s+=o?">\n":">")},R.prototype.renderInline=function(e,r,t){for(var n,s="",o=this.rules,i=0,a=e.length;i<a;i++)void 0!==o[n=e[i].type]?s+=o[n](e,i,r,t,this):s+=this.renderToken(e,i,r);return s},R.prototype.renderInlineAsText=function(e,r,t){for(var n="",s=0,o=e.length;s<o;s++)"text"===e[s].type?n+=e[s].content:"image"===e[s].type?n+=this.renderInlineAsText(e[s].children,r,t):"softbreak"===e[s].type&&(n+="\n");return n},R.prototype.render=function(e,r,t){var n,s,o,i="",a=this.rules;for(n=0,s=e.length;n<s;n++)"inline"===(o=e[n].type)?i+=this.renderInline(e[n].children,r,t):void 0!==a[o]?i+=a[e[n].type](e,n,r,t,this):i+=this.renderToken(e,n,r,t);return i};var B=R;function N(){this.__rules__=[],this.__cache__=null}N.prototype.__find__=function(e){for(var r=0;r<this.__rules__.length;r++)if(this.__rules__[r].name===e)return r;return-1},N.prototype.__compile__=function(){var e=this,r=[""];e.__rules__.forEach((function(e){e.enabled&&e.alt.forEach((function(e){r.indexOf(e)<0&&r.push(e)}))})),e.__cache__={},r.forEach((function(r){e.__cache__[r]=[],e.__rules__.forEach((function(t){t.enabled&&(r&&t.alt.indexOf(r)<0||e.__cache__[r].push(t.fn))}))}))},N.prototype.at=function(e,r,t){var n=this.__find__(e),s=t||{};if(-1===n)throw new Error("Parser rule not found: "+e);this.__rules__[n].fn=r,this.__rules__[n].alt=s.alt||[],this.__cache__=null},N.prototype.before=function(e,r,t,n){var s=this.__find__(e),o=n||{};if(-1===s)throw new Error("Parser rule not found: "+e);this.__rules__.splice(s,0,{name:r,enabled:!0,fn:t,alt:o.alt||[]}),this.__cache__=null},N.prototype.after=function(e,r,t,n){var s=this.__find__(e),o=n||{};if(-1===s)throw new Error("Parser rule not found: "+e);this.__rules__.splice(s+1,0,{name:r,enabled:!0,fn:t,alt:o.alt||[]}),this.__cache__=null},N.prototype.push=function(e,r,t){var n=t||{};this.__rules__.push({name:e,enabled:!0,fn:r,alt:n.alt||[]}),this.__cache__=null},N.prototype.enable=function(e,r){Array.isArray(e)||(e=[e]);var t=[];return e.forEach((function(e){var n=this.__find__(e);if(n<0){if(r)return;throw new Error("Rules manager: invalid rule name "+e)}this.__rules__[n].enabled=!0,t.push(e)}),this),this.__cache__=null,t},N.prototype.enableOnly=function(e,r){Array.isArray(e)||(e=[e]),this.__rules__.forEach((function(e){e.enabled=!1})),this.enable(e,r)},N.prototype.disable=function(e,r){Array.isArray(e)||(e=[e]);var t=[];return e.forEach((function(e){var n=this.__find__(e);if(n<0){if(r)return;throw new Error("Rules manager: invalid rule name "+e)}this.__rules__[n].enabled=!1,t.push(e)}),this),this.__cache__=null,t},N.prototype.getRules=function(e){return null===this.__cache__&&this.__compile__(),this.__cache__[e]||[]};var O=N,P=/\r\n?|\n/g,j=/\0/g,U=w.arrayReplaceAt;function V(e){return/^<\/a\s*>/i.test(e)}var Z=/\+-|\.\.|\?\?\?\?|!!!!|,,|--/,G=/\((c|tm|r|p)\)/i,$=/\((c|tm|r|p)\)/gi,H={c:"\xa9",r:"\xae",p:"\xa7",tm:"\u2122"};function J(e,r){return H[r.toLowerCase()]}function W(e){var r,t,n=0;for(r=e.length-1;r>=0;r--)"text"!==(t=e[r]).type||n||(t.content=t.content.replace($,J)),"link_open"===t.type&&"auto"===t.info&&n--,"link_close"===t.type&&"auto"===t.info&&n++}function Y(e){var r,t,n=0;for(r=e.length-1;r>=0;r--)"text"!==(t=e[r]).type||n||Z.test(t.content)&&(t.content=t.content.replace(/\+-/g,"\xb1").replace(/\.{2,}/g,"\u2026").replace(/([?!])\u2026/g,"$1..").replace(/([?!]){4,}/g,"$1$1$1").replace(/,{2,}/g,",").replace(/(^|[^-])---(?=[^-]|$)/gm,"$1\u2014").replace(/(^|\s)--(?=\s|$)/gm,"$1\u2013").replace(/(^|[^-\s])--(?=[^-\s]|$)/gm,"$1\u2013")),"link_open"===t.type&&"auto"===t.info&&n--,"link_close"===t.type&&"auto"===t.info&&n++}var K=w.isWhiteSpace,Q=w.isPunctChar,X=w.isMdAsciiPunct,ee=/['"]/,re=/['"]/g;function te(e,r,t){return e.substr(0,r)+t+e.substr(r+1)}function ne(e,r){var t,n,s,o,i,a,c,l,u,p,h,f,d,m,g,_,k,b,v,C,y;for(v=[],t=0;t<e.length;t++){for(n=e[t],c=e[t].level,k=v.length-1;k>=0&&!(v[k].level<=c);k--);if(v.length=k+1,"text"===n.type){i=0,a=(s=n.content).length;e:for(;i<a&&(re.lastIndex=i,o=re.exec(s));){if(g=_=!0,i=o.index+1,b="'"===o[0],u=32,o.index-1>=0)u=s.charCodeAt(o.index-1);else for(k=t-1;k>=0&&("softbreak"!==e[k].type&&"hardbreak"!==e[k].type);k--)if(e[k].content){u=e[k].content.charCodeAt(e[k].content.length-1);break}if(p=32,i<a)p=s.charCodeAt(i);else for(k=t+1;k<e.length&&("softbreak"!==e[k].type&&"hardbreak"!==e[k].type);k++)if(e[k].content){p=e[k].content.charCodeAt(0);break}if(h=X(u)||Q(String.fromCharCode(u)),f=X(p)||Q(String.fromCharCode(p)),d=K(u),(m=K(p))?g=!1:f&&(d||h||(g=!1)),d?_=!1:h&&(m||f||(_=!1)),34===p&&'"'===o[0]&&u>=48&&u<=57&&(_=g=!1),g&&_&&(g=h,_=f),g||_){if(_)for(k=v.length-1;k>=0&&(l=v[k],!(v[k].level<c));k--)if(l.single===b&&v[k].level===c){l=v[k],b?(C=r.md.options.quotes[2],y=r.md.options.quotes[3]):(C=r.md.options.quotes[0],y=r.md.options.quotes[1]),n.content=te(n.content,o.index,y),e[l.token].content=te(e[l.token].content,l.pos,C),i+=y.length-1,l.token===t&&(i+=C.length-1),a=(s=n.content).length,v.length=k;continue e}g?v.push({token:t,pos:o.index,single:b,level:c}):_&&b&&(n.content=te(n.content,o.index,"\u2019"))}else b&&(n.content=te(n.content,o.index,"\u2019"))}}}}function se(e,r,t){this.type=e,this.tag=r,this.attrs=null,this.map=null,this.nesting=t,this.level=0,this.children=null,this.content="",this.markup="",this.info="",this.meta=null,this.block=!1,this.hidden=!1}se.prototype.attrIndex=function(e){var r,t,n;if(!this.attrs)return-1;for(t=0,n=(r=this.attrs).length;t<n;t++)if(r[t][0]===e)return t;return-1},se.prototype.attrPush=function(e){this.attrs?this.attrs.push(e):this.attrs=[e]},se.prototype.attrSet=function(e,r){var t=this.attrIndex(e),n=[e,r];t<0?this.attrPush(n):this.attrs[t]=n},se.prototype.attrGet=function(e){var r=this.attrIndex(e),t=null;return r>=0&&(t=this.attrs[r][1]),t},se.prototype.attrJoin=function(e,r){var t=this.attrIndex(e);t<0?this.attrPush([e,r]):this.attrs[t][1]=this.attrs[t][1]+" "+r};var oe=se;function ie(e,r,t){this.src=e,this.env=t,this.tokens=[],this.inlineMode=!1,this.md=r}ie.prototype.Token=oe;var ae=ie,ce=[["normalize",function(e){var r;r=(r=e.src.replace(P,"\n")).replace(j,"\ufffd"),e.src=r}],["block",function(e){var r;e.inlineMode?((r=new e.Token("inline","",0)).content=e.src,r.map=[0,1],r.children=[],e.tokens.push(r)):e.md.block.parse(e.src,e.md,e.env,e.tokens)}],["inline",function(e){var r,t,n,s=e.tokens;for(t=0,n=s.length;t<n;t++)"inline"===(r=s[t]).type&&e.md.inline.parse(r.content,e.md,e.env,r.children)}],["linkify",function(e){var r,t,n,s,o,i,a,c,l,u,p,h,f,d,m,g,_,k,b=e.tokens;if(e.md.options.linkify)for(t=0,n=b.length;t<n;t++)if("inline"===b[t].type&&e.md.linkify.pretest(b[t].content))for(f=0,r=(s=b[t].children).length-1;r>=0;r--)if("link_close"!==(i=s[r]).type){if("html_inline"===i.type&&(k=i.content,/^<a[>\s]/i.test(k)&&f>0&&f--,V(i.content)&&f++),!(f>0)&&"text"===i.type&&e.md.linkify.test(i.content)){for(l=i.content,_=e.md.linkify.match(l),a=[],h=i.level,p=0,c=0;c<_.length;c++)d=_[c].url,m=e.md.normalizeLink(d),e.md.validateLink(m)&&(g=_[c].text,g=_[c].schema?"mailto:"!==_[c].schema||/^mailto:/i.test(g)?e.md.normalizeLinkText(g):e.md.normalizeLinkText("mailto:"+g).replace(/^mailto:/,""):e.md.normalizeLinkText("http://"+g).replace(/^http:\/\//,""),(u=_[c].index)>p&&((o=new e.Token("text","",0)).content=l.slice(p,u),o.level=h,a.push(o)),(o=new e.Token("link_open","a",1)).attrs=[["href",m]],o.level=h++,o.markup="linkify",o.info="auto",a.push(o),(o=new e.Token("text","",0)).content=g,o.level=h,a.push(o),(o=new e.Token("link_close","a",-1)).level=--h,o.markup="linkify",o.info="auto",a.push(o),p=_[c].lastIndex);p<l.length&&((o=new e.Token("text","",0)).content=l.slice(p),o.level=h,a.push(o)),b[t].children=s=U(s,r,a)}}else for(r--;s[r].level!==i.level&&"link_open"!==s[r].type;)r--}],["replacements",function(e){var r;if(e.md.options.typographer)for(r=e.tokens.length-1;r>=0;r--)"inline"===e.tokens[r].type&&(G.test(e.tokens[r].content)&&W(e.tokens[r].children),Z.test(e.tokens[r].content)&&Y(e.tokens[r].children))}],["smartquotes",function(e){var r;if(e.md.options.typographer)for(r=e.tokens.length-1;r>=0;r--)"inline"===e.tokens[r].type&&ee.test(e.tokens[r].content)&&ne(e.tokens[r].children,e)}]];function le(){this.ruler=new O;for(var e=0;e<ce.length;e++)this.ruler.push(ce[e][0],ce[e][1])}le.prototype.process=function(e){var r,t,n;for(r=0,t=(n=this.ruler.getRules("")).length;r<t;r++)n[r](e)},le.prototype.State=ae;var ue=le,pe=w.isSpace;function he(e,r){var t=e.bMarks[r]+e.tShift[r],n=e.eMarks[r];return e.src.substr(t,n-t)}function fe(e){var r,t=[],n=0,s=e.length,o=!1,i=0,a="";for(r=e.charCodeAt(n);n<s;)124===r&&(o?(a+=e.substring(i,n-1),i=n):(t.push(a+e.substring(i,n)),a="",i=n+1)),o=92===r,n++,r=e.charCodeAt(n);return t.push(a+e.substring(i)),t}var de=w.isSpace,me=w.isSpace,ge=w.isSpace;function _e(e,r){var t,n,s,o;return n=e.bMarks[r]+e.tShift[r],s=e.eMarks[r],42!==(t=e.src.charCodeAt(n++))&&45!==t&&43!==t||n<s&&(o=e.src.charCodeAt(n),!ge(o))?-1:n}function ke(e,r){var t,n=e.bMarks[r]+e.tShift[r],s=n,o=e.eMarks[r];if(s+1>=o)return-1;if((t=e.src.charCodeAt(s++))<48||t>57)return-1;for(;;){if(s>=o)return-1;if(!((t=e.src.charCodeAt(s++))>=48&&t<=57)){if(41===t||46===t)break;return-1}if(s-n>=10)return-1}return s<o&&(t=e.src.charCodeAt(s),!ge(t))?-1:s}var be=w.normalizeReference,ve=w.isSpace,Ce="<[A-Za-z][A-Za-z0-9\\-]*(?:\\s+[a-zA-Z_:][a-zA-Z0-9:._-]*(?:\\s*=\\s*(?:[^\"'=<>`\\x00-\\x20]+|'[^']*'|\"[^\"]*\"))?)*\\s*\\/?>",ye="<\\/[A-Za-z][A-Za-z0-9\\-]*\\s*>",Ae={HTML_TAG_RE:new RegExp("^(?:"+Ce+"|"+ye+"|\x3c!----\x3e|\x3c!--(?:-?[^>-])(?:-?[^-])*--\x3e|<[?][\\s\\S]*?[?]>|<![A-Z]+\\s+[^>]*>|<!\\[CDATA\\[[\\s\\S]*?\\]\\]>)"),HTML_OPEN_CLOSE_TAG_RE:new RegExp("^(?:"+Ce+"|"+ye+")")},xe=Ae.HTML_OPEN_CLOSE_TAG_RE,De=[[/^<(script|pre|style|textarea)(?=(\s|>|$))/i,/<\/(script|pre|style|textarea)>/i,!0],[/^<!--/,/-->/,!0],[/^<\?/,/\?>/,!0],[/^<![A-Z]/,/>/,!0],[/^<!\[CDATA\[/,/\]\]>/,!0],[new RegExp("^</?("+["address","article","aside","base","basefont","blockquote","body","caption","center","col","colgroup","dd","details","dialog","dir","div","dl","dt","fieldset","figcaption","figure","footer","form","frame","frameset","h1","h2","h3","h4","h5","h6","head","header","hr","html","iframe","legend","li","link","main","menu","menuitem","nav","noframes","ol","optgroup","option","p","param","section","source","summary","table","tbody","td","tfoot","th","thead","title","tr","track","ul"].join("|")+")(?=(\\s|/?>|$))","i"),/^$/,!0],[new RegExp(xe.source+"\\s*$"),/^$/,!1]],we=w.isSpace,Ee=w.isSpace;function qe(e,r,t,n){var s,o,i,a,c,l,u,p;for(this.src=e,this.md=r,this.env=t,this.tokens=n,this.bMarks=[],this.eMarks=[],this.tShift=[],this.sCount=[],this.bsCount=[],this.blkIndent=0,this.line=0,this.lineMax=0,this.tight=!1,this.ddIndent=-1,this.listIndent=-1,this.parentType="root",this.level=0,this.result="",p=!1,i=a=l=u=0,c=(o=this.src).length;a<c;a++){if(s=o.charCodeAt(a),!p){if(Ee(s)){l++,9===s?u+=4-u%4:u++;continue}p=!0}10!==s&&a!==c-1||(10!==s&&a++,this.bMarks.push(i),this.eMarks.push(a),this.tShift.push(l),this.sCount.push(u),this.bsCount.push(0),p=!1,l=0,u=0,i=a+1)}this.bMarks.push(o.length),this.eMarks.push(o.length),this.tShift.push(0),this.sCount.push(0),this.bsCount.push(0),this.lineMax=this.bMarks.length-1}qe.prototype.push=function(e,r,t){var n=new oe(e,r,t);return n.block=!0,t<0&&this.level--,n.level=this.level,t>0&&this.level++,this.tokens.push(n),n},qe.prototype.isEmpty=function(e){return this.bMarks[e]+this.tShift[e]>=this.eMarks[e]},qe.prototype.skipEmptyLines=function(e){for(var r=this.lineMax;e<r&&!(this.bMarks[e]+this.tShift[e]<this.eMarks[e]);e++);return e},qe.prototype.skipSpaces=function(e){for(var r,t=this.src.length;e<t&&(r=this.src.charCodeAt(e),Ee(r));e++);return e},qe.prototype.skipSpacesBack=function(e,r){if(e<=r)return e;for(;e>r;)if(!Ee(this.src.charCodeAt(--e)))return e+1;return e},qe.prototype.skipChars=function(e,r){for(var t=this.src.length;e<t&&this.src.charCodeAt(e)===r;e++);return e},qe.prototype.skipCharsBack=function(e,r,t){if(e<=t)return e;for(;e>t;)if(r!==this.src.charCodeAt(--e))return e+1;return e},qe.prototype.getLines=function(e,r,t,n){var s,o,i,a,c,l,u,p=e;if(e>=r)return"";for(l=new Array(r-e),s=0;p<r;p++,s++){for(o=0,u=a=this.bMarks[p],c=p+1<r||n?this.eMarks[p]+1:this.eMarks[p];a<c&&o<t;){if(i=this.src.charCodeAt(a),Ee(i))9===i?o+=4-(o+this.bsCount[p])%4:o++;else{if(!(a-u<this.tShift[p]))break;o++}a++}l[s]=o>t?new Array(o-t+1).join(" ")+this.src.slice(a,c):this.src.slice(a,c)}return l.join("")},qe.prototype.Token=oe;var Se=qe,Fe=[["table",function(e,r,t,n){var s,o,i,a,c,l,u,p,h,f,d,m,g,_,k,b,v,C;if(r+2>t)return!1;if(l=r+1,e.sCount[l]<e.blkIndent)return!1;if(e.sCount[l]-e.blkIndent>=4)return!1;if((i=e.bMarks[l]+e.tShift[l])>=e.eMarks[l])return!1;if(124!==(v=e.src.charCodeAt(i++))&&45!==v&&58!==v)return!1;if(i>=e.eMarks[l])return!1;if(124!==(C=e.src.charCodeAt(i++))&&45!==C&&58!==C&&!pe(C))return!1;if(45===v&&pe(C))return!1;for(;i<e.eMarks[l];){if(124!==(s=e.src.charCodeAt(i))&&45!==s&&58!==s&&!pe(s))return!1;i++}for(u=(o=he(e,r+1)).split("|"),f=[],a=0;a<u.length;a++){if(!(d=u[a].trim())){if(0===a||a===u.length-1)continue;return!1}if(!/^:?-+:?$/.test(d))return!1;58===d.charCodeAt(d.length-1)?f.push(58===d.charCodeAt(0)?"center":"right"):58===d.charCodeAt(0)?f.push("left"):f.push("")}if(-1===(o=he(e,r).trim()).indexOf("|"))return!1;if(e.sCount[r]-e.blkIndent>=4)return!1;if((u=fe(o)).length&&""===u[0]&&u.shift(),u.length&&""===u[u.length-1]&&u.pop(),0===(p=u.length)||p!==f.length)return!1;if(n)return!0;for(_=e.parentType,e.parentType="table",b=e.md.block.ruler.getRules("blockquote"),(h=e.push("table_open","table",1)).map=m=[r,0],(h=e.push("thead_open","thead",1)).map=[r,r+1],(h=e.push("tr_open","tr",1)).map=[r,r+1],a=0;a<u.length;a++)h=e.push("th_open","th",1),f[a]&&(h.attrs=[["style","text-align:"+f[a]]]),(h=e.push("inline","",0)).content=u[a].trim(),h.children=[],h=e.push("th_close","th",-1);for(h=e.push("tr_close","tr",-1),h=e.push("thead_close","thead",-1),l=r+2;l<t&&!(e.sCount[l]<e.blkIndent);l++){for(k=!1,a=0,c=b.length;a<c;a++)if(b[a](e,l,t,!0)){k=!0;break}if(k)break;if(!(o=he(e,l).trim()))break;if(e.sCount[l]-e.blkIndent>=4)break;for((u=fe(o)).length&&""===u[0]&&u.shift(),u.length&&""===u[u.length-1]&&u.pop(),l===r+2&&((h=e.push("tbody_open","tbody",1)).map=g=[r+2,0]),(h=e.push("tr_open","tr",1)).map=[l,l+1],a=0;a<p;a++)h=e.push("td_open","td",1),f[a]&&(h.attrs=[["style","text-align:"+f[a]]]),(h=e.push("inline","",0)).content=u[a]?u[a].trim():"",h.children=[],h=e.push("td_close","td",-1);h=e.push("tr_close","tr",-1)}return g&&(h=e.push("tbody_close","tbody",-1),g[1]=l),h=e.push("table_close","table",-1),m[1]=l,e.parentType=_,e.line=l,!0},["paragraph","reference"]],["code",function(e,r,t){var n,s,o;if(e.sCount[r]-e.blkIndent<4)return!1;for(s=n=r+1;n<t;)if(e.isEmpty(n))n++;else{if(!(e.sCount[n]-e.blkIndent>=4))break;s=++n}return e.line=s,(o=e.push("code_block","code",0)).content=e.getLines(r,s,4+e.blkIndent,!1)+"\n",o.map=[r,e.line],!0}],["fence",function(e,r,t,n){var s,o,i,a,c,l,u,p=!1,h=e.bMarks[r]+e.tShift[r],f=e.eMarks[r];if(e.sCount[r]-e.blkIndent>=4)return!1;if(h+3>f)return!1;if(126!==(s=e.src.charCodeAt(h))&&96!==s)return!1;if(c=h,(o=(h=e.skipChars(h,s))-c)<3)return!1;if(u=e.src.slice(c,h),i=e.src.slice(h,f),96===s&&i.indexOf(String.fromCharCode(s))>=0)return!1;if(n)return!0;for(a=r;!(++a>=t)&&!((h=c=e.bMarks[a]+e.tShift[a])<(f=e.eMarks[a])&&e.sCount[a]<e.blkIndent);)if(e.src.charCodeAt(h)===s&&!(e.sCount[a]-e.blkIndent>=4||(h=e.skipChars(h,s))-c<o||(h=e.skipSpaces(h))<f)){p=!0;break}return o=e.sCount[r],e.line=a+(p?1:0),(l=e.push("fence","code",0)).info=i,l.content=e.getLines(r+1,a,o,!0),l.markup=u,l.map=[r,e.line],!0},["paragraph","reference","blockquote","list"]],["blockquote",function(e,r,t,n){var s,o,i,a,c,l,u,p,h,f,d,m,g,_,k,b,v,C,y,A,x=e.lineMax,D=e.bMarks[r]+e.tShift[r],w=e.eMarks[r];if(e.sCount[r]-e.blkIndent>=4)return!1;if(62!==e.src.charCodeAt(D++))return!1;if(n)return!0;for(a=h=e.sCount[r]+1,32===e.src.charCodeAt(D)?(D++,a++,h++,s=!1,b=!0):9===e.src.charCodeAt(D)?(b=!0,(e.bsCount[r]+h)%4==3?(D++,a++,h++,s=!1):s=!0):b=!1,f=[e.bMarks[r]],e.bMarks[r]=D;D<w&&(o=e.src.charCodeAt(D),de(o));)9===o?h+=4-(h+e.bsCount[r]+(s?1:0))%4:h++,D++;for(d=[e.bsCount[r]],e.bsCount[r]=e.sCount[r]+1+(b?1:0),l=D>=w,_=[e.sCount[r]],e.sCount[r]=h-a,k=[e.tShift[r]],e.tShift[r]=D-e.bMarks[r],C=e.md.block.ruler.getRules("blockquote"),g=e.parentType,e.parentType="blockquote",p=r+1;p<t&&(A=e.sCount[p]<e.blkIndent,!((D=e.bMarks[p]+e.tShift[p])>=(w=e.eMarks[p])));p++)if(62!==e.src.charCodeAt(D++)||A){if(l)break;for(v=!1,i=0,c=C.length;i<c;i++)if(C[i](e,p,t,!0)){v=!0;break}if(v){e.lineMax=p,0!==e.blkIndent&&(f.push(e.bMarks[p]),d.push(e.bsCount[p]),k.push(e.tShift[p]),_.push(e.sCount[p]),e.sCount[p]-=e.blkIndent);break}f.push(e.bMarks[p]),d.push(e.bsCount[p]),k.push(e.tShift[p]),_.push(e.sCount[p]),e.sCount[p]=-1}else{for(a=h=e.sCount[p]+1,32===e.src.charCodeAt(D)?(D++,a++,h++,s=!1,b=!0):9===e.src.charCodeAt(D)?(b=!0,(e.bsCount[p]+h)%4==3?(D++,a++,h++,s=!1):s=!0):b=!1,f.push(e.bMarks[p]),e.bMarks[p]=D;D<w&&(o=e.src.charCodeAt(D),de(o));)9===o?h+=4-(h+e.bsCount[p]+(s?1:0))%4:h++,D++;l=D>=w,d.push(e.bsCount[p]),e.bsCount[p]=e.sCount[p]+1+(b?1:0),_.push(e.sCount[p]),e.sCount[p]=h-a,k.push(e.tShift[p]),e.tShift[p]=D-e.bMarks[p]}for(m=e.blkIndent,e.blkIndent=0,(y=e.push("blockquote_open","blockquote",1)).markup=">",y.map=u=[r,0],e.md.block.tokenize(e,r,p),(y=e.push("blockquote_close","blockquote",-1)).markup=">",e.lineMax=x,e.parentType=g,u[1]=e.line,i=0;i<k.length;i++)e.bMarks[i+r]=f[i],e.tShift[i+r]=k[i],e.sCount[i+r]=_[i],e.bsCount[i+r]=d[i];return e.blkIndent=m,!0},["paragraph","reference","blockquote","list"]],["hr",function(e,r,t,n){var s,o,i,a,c=e.bMarks[r]+e.tShift[r],l=e.eMarks[r];if(e.sCount[r]-e.blkIndent>=4)return!1;if(42!==(s=e.src.charCodeAt(c++))&&45!==s&&95!==s)return!1;for(o=1;c<l;){if((i=e.src.charCodeAt(c++))!==s&&!me(i))return!1;i===s&&o++}return!(o<3)&&(n||(e.line=r+1,(a=e.push("hr","hr",0)).map=[r,e.line],a.markup=Array(o+1).join(String.fromCharCode(s))),!0)},["paragraph","reference","blockquote","list"]],["list",function(e,r,t,n){var s,o,i,a,c,l,u,p,h,f,d,m,g,_,k,b,v,C,y,A,x,D,w,E,q,S,F,L,z=!1,T=!0;if(e.sCount[r]-e.blkIndent>=4)return!1;if(e.listIndent>=0&&e.sCount[r]-e.listIndent>=4&&e.sCount[r]<e.blkIndent)return!1;if(n&&"paragraph"===e.parentType&&e.sCount[r]>=e.blkIndent&&(z=!0),(w=ke(e,r))>=0){if(u=!0,q=e.bMarks[r]+e.tShift[r],g=Number(e.src.slice(q,w-1)),z&&1!==g)return!1}else{if(!((w=_e(e,r))>=0))return!1;u=!1}if(z&&e.skipSpaces(w)>=e.eMarks[r])return!1;if(m=e.src.charCodeAt(w-1),n)return!0;for(d=e.tokens.length,u?(L=e.push("ordered_list_open","ol",1),1!==g&&(L.attrs=[["start",g]])):L=e.push("bullet_list_open","ul",1),L.map=f=[r,0],L.markup=String.fromCharCode(m),k=r,E=!1,F=e.md.block.ruler.getRules("list"),C=e.parentType,e.parentType="list";k<t;){for(D=w,_=e.eMarks[k],l=b=e.sCount[k]+w-(e.bMarks[r]+e.tShift[r]);D<_;){if(9===(s=e.src.charCodeAt(D)))b+=4-(b+e.bsCount[k])%4;else{if(32!==s)break;b++}D++}if((c=(o=D)>=_?1:b-l)>4&&(c=1),a=l+c,(L=e.push("list_item_open","li",1)).markup=String.fromCharCode(m),L.map=p=[r,0],u&&(L.info=e.src.slice(q,w-1)),x=e.tight,A=e.tShift[r],y=e.sCount[r],v=e.listIndent,e.listIndent=e.blkIndent,e.blkIndent=a,e.tight=!0,e.tShift[r]=o-e.bMarks[r],e.sCount[r]=b,o>=_&&e.isEmpty(r+1)?e.line=Math.min(e.line+2,t):e.md.block.tokenize(e,r,t,!0),e.tight&&!E||(T=!1),E=e.line-r>1&&e.isEmpty(e.line-1),e.blkIndent=e.listIndent,e.listIndent=v,e.tShift[r]=A,e.sCount[r]=y,e.tight=x,(L=e.push("list_item_close","li",-1)).markup=String.fromCharCode(m),k=r=e.line,p[1]=k,o=e.bMarks[r],k>=t)break;if(e.sCount[k]<e.blkIndent)break;if(e.sCount[r]-e.blkIndent>=4)break;for(S=!1,i=0,h=F.length;i<h;i++)if(F[i](e,k,t,!0)){S=!0;break}if(S)break;if(u){if((w=ke(e,k))<0)break;q=e.bMarks[k]+e.tShift[k]}else if((w=_e(e,k))<0)break;if(m!==e.src.charCodeAt(w-1))break}return(L=u?e.push("ordered_list_close","ol",-1):e.push("bullet_list_close","ul",-1)).markup=String.fromCharCode(m),f[1]=k,e.line=k,e.parentType=C,T&&function(e,r){var t,n,s=e.level+2;for(t=r+2,n=e.tokens.length-2;t<n;t++)e.tokens[t].level===s&&"paragraph_open"===e.tokens[t].type&&(e.tokens[t+2].hidden=!0,e.tokens[t].hidden=!0,t+=2)}(e,d),!0},["paragraph","reference","blockquote"]],["reference",function(e,r,t,n){var s,o,i,a,c,l,u,p,h,f,d,m,g,_,k,b,v=0,C=e.bMarks[r]+e.tShift[r],y=e.eMarks[r],A=r+1;if(e.sCount[r]-e.blkIndent>=4)return!1;if(91!==e.src.charCodeAt(C))return!1;for(;++C<y;)if(93===e.src.charCodeAt(C)&&92!==e.src.charCodeAt(C-1)){if(C+1===y)return!1;if(58!==e.src.charCodeAt(C+1))return!1;break}for(a=e.lineMax,k=e.md.block.ruler.getRules("reference"),f=e.parentType,e.parentType="reference";A<a&&!e.isEmpty(A);A++)if(!(e.sCount[A]-e.blkIndent>3||e.sCount[A]<0)){for(_=!1,l=0,u=k.length;l<u;l++)if(k[l](e,A,a,!0)){_=!0;break}if(_)break}for(y=(g=e.getLines(r,A,e.blkIndent,!1).trim()).length,C=1;C<y;C++){if(91===(s=g.charCodeAt(C)))return!1;if(93===s){h=C;break}(10===s||92===s&&++C<y&&10===g.charCodeAt(C))&&v++}if(h<0||58!==g.charCodeAt(h+1))return!1;for(C=h+2;C<y;C++)if(10===(s=g.charCodeAt(C)))v++;else if(!ve(s))break;if(!(d=e.md.helpers.parseLinkDestination(g,C,y)).ok)return!1;if(c=e.md.normalizeLink(d.str),!e.md.validateLink(c))return!1;for(o=C=d.pos,i=v+=d.lines,m=C;C<y;C++)if(10===(s=g.charCodeAt(C)))v++;else if(!ve(s))break;for(d=e.md.helpers.parseLinkTitle(g,C,y),C<y&&m!==C&&d.ok?(b=d.str,C=d.pos,v+=d.lines):(b="",C=o,v=i);C<y&&(s=g.charCodeAt(C),ve(s));)C++;if(C<y&&10!==g.charCodeAt(C)&&b)for(b="",C=o,v=i;C<y&&(s=g.charCodeAt(C),ve(s));)C++;return!(C<y&&10!==g.charCodeAt(C))&&(!!(p=be(g.slice(1,h)))&&(n||(void 0===e.env.references&&(e.env.references={}),void 0===e.env.references[p]&&(e.env.references[p]={title:b,href:c}),e.parentType=f,e.line=r+v+1),!0))}],["html_block",function(e,r,t,n){var s,o,i,a,c=e.bMarks[r]+e.tShift[r],l=e.eMarks[r];if(e.sCount[r]-e.blkIndent>=4)return!1;if(!e.md.options.html)return!1;if(60!==e.src.charCodeAt(c))return!1;for(a=e.src.slice(c,l),s=0;s<De.length&&!De[s][0].test(a);s++);if(s===De.length)return!1;if(n)return De[s][2];if(o=r+1,!De[s][1].test(a))for(;o<t&&!(e.sCount[o]<e.blkIndent);o++)if(c=e.bMarks[o]+e.tShift[o],l=e.eMarks[o],a=e.src.slice(c,l),De[s][1].test(a)){0!==a.length&&o++;break}return e.line=o,(i=e.push("html_block","",0)).map=[r,o],i.content=e.getLines(r,o,e.blkIndent,!0),!0},["paragraph","reference","blockquote"]],["heading",function(e,r,t,n){var s,o,i,a,c=e.bMarks[r]+e.tShift[r],l=e.eMarks[r];if(e.sCount[r]-e.blkIndent>=4)return!1;if(35!==(s=e.src.charCodeAt(c))||c>=l)return!1;for(o=1,s=e.src.charCodeAt(++c);35===s&&c<l&&o<=6;)o++,s=e.src.charCodeAt(++c);return!(o>6||c<l&&!we(s))&&(n||(l=e.skipSpacesBack(l,c),(i=e.skipCharsBack(l,35,c))>c&&we(e.src.charCodeAt(i-1))&&(l=i),e.line=r+1,(a=e.push("heading_open","h"+String(o),1)).markup="########".slice(0,o),a.map=[r,e.line],(a=e.push("inline","",0)).content=e.src.slice(c,l).trim(),a.map=[r,e.line],a.children=[],(a=e.push("heading_close","h"+String(o),-1)).markup="########".slice(0,o)),!0)},["paragraph","reference","blockquote"]],["lheading",function(e,r,t){var n,s,o,i,a,c,l,u,p,h,f=r+1,d=e.md.block.ruler.getRules("paragraph");if(e.sCount[r]-e.blkIndent>=4)return!1;for(h=e.parentType,e.parentType="paragraph";f<t&&!e.isEmpty(f);f++)if(!(e.sCount[f]-e.blkIndent>3)){if(e.sCount[f]>=e.blkIndent&&(c=e.bMarks[f]+e.tShift[f])<(l=e.eMarks[f])&&(45===(p=e.src.charCodeAt(c))||61===p)&&(c=e.skipChars(c,p),(c=e.skipSpaces(c))>=l)){u=61===p?1:2;break}if(!(e.sCount[f]<0)){for(s=!1,o=0,i=d.length;o<i;o++)if(d[o](e,f,t,!0)){s=!0;break}if(s)break}}return!!u&&(n=e.getLines(r,f,e.blkIndent,!1).trim(),e.line=f+1,(a=e.push("heading_open","h"+String(u),1)).markup=String.fromCharCode(p),a.map=[r,e.line],(a=e.push("inline","",0)).content=n,a.map=[r,e.line-1],a.children=[],(a=e.push("heading_close","h"+String(u),-1)).markup=String.fromCharCode(p),e.parentType=h,!0)}],["paragraph",function(e,r){var t,n,s,o,i,a,c=r+1,l=e.md.block.ruler.getRules("paragraph"),u=e.lineMax;for(a=e.parentType,e.parentType="paragraph";c<u&&!e.isEmpty(c);c++)if(!(e.sCount[c]-e.blkIndent>3||e.sCount[c]<0)){for(n=!1,s=0,o=l.length;s<o;s++)if(l[s](e,c,u,!0)){n=!0;break}if(n)break}return t=e.getLines(r,c,e.blkIndent,!1).trim(),e.line=c,(i=e.push("paragraph_open","p",1)).map=[r,e.line],(i=e.push("inline","",0)).content=t,i.map=[r,e.line],i.children=[],i=e.push("paragraph_close","p",-1),e.parentType=a,!0}]];function Le(){this.ruler=new O;for(var e=0;e<Fe.length;e++)this.ruler.push(Fe[e][0],Fe[e][1],{alt:(Fe[e][2]||[]).slice()})}Le.prototype.tokenize=function(e,r,t){for(var n,s=this.ruler.getRules(""),o=s.length,i=r,a=!1,c=e.md.options.maxNesting;i<t&&(e.line=i=e.skipEmptyLines(i),!(i>=t))&&!(e.sCount[i]<e.blkIndent);){if(e.level>=c){e.line=t;break}for(n=0;n<o&&!s[n](e,i,t,!1);n++);e.tight=!a,e.isEmpty(e.line-1)&&(a=!0),(i=e.line)<t&&e.isEmpty(i)&&(a=!0,i++,e.line=i)}},Le.prototype.parse=function(e,r,t,n){var s;e&&(s=new this.State(e,r,t,n),this.tokenize(s,s.line,s.lineMax))},Le.prototype.State=Se;var ze=Le;function Te(e){switch(e){case 10:case 33:case 35:case 36:case 37:case 38:case 42:case 43:case 45:case 58:case 60:case 61:case 62:case 64:case 91:case 92:case 93:case 94:case 95:case 96:case 123:case 125:case 126:return!0;default:return!1}}for(var Ie=w.isSpace,Me=w.isSpace,Re=[],Be=0;Be<256;Be++)Re.push(0);"\\!\"#$%&'()*+,./:;<=>?@[]^_`{|}~-".split("").forEach((function(e){Re[e.charCodeAt(0)]=1}));function Ne(e,r){var t,n,s,o,i,a=[],c=r.length;for(t=0;t<c;t++)126===(s=r[t]).marker&&-1!==s.end&&(o=r[s.end],(i=e.tokens[s.token]).type="s_open",i.tag="s",i.nesting=1,i.markup="~~",i.content="",(i=e.tokens[o.token]).type="s_close",i.tag="s",i.nesting=-1,i.markup="~~",i.content="","text"===e.tokens[o.token-1].type&&"~"===e.tokens[o.token-1].content&&a.push(o.token-1));for(;a.length;){for(n=(t=a.pop())+1;n<e.tokens.length&&"s_close"===e.tokens[n].type;)n++;t!==--n&&(i=e.tokens[n],e.tokens[n]=e.tokens[t],e.tokens[t]=i)}}var Oe={tokenize:function(e,r){var t,n,s,o,i=e.pos,a=e.src.charCodeAt(i);if(r)return!1;if(126!==a)return!1;if(s=(n=e.scanDelims(e.pos,!0)).length,o=String.fromCharCode(a),s<2)return!1;for(s%2&&(e.push("text","",0).content=o,s--),t=0;t<s;t+=2)e.push("text","",0).content=o+o,e.delimiters.push({marker:a,length:0,token:e.tokens.length-1,end:-1,open:n.can_open,close:n.can_close});return e.pos+=n.length,!0},postProcess:function(e){var r,t=e.tokens_meta,n=e.tokens_meta.length;for(Ne(e,e.delimiters),r=0;r<n;r++)t[r]&&t[r].delimiters&&Ne(e,t[r].delimiters)}};function Pe(e,r){var t,n,s,o,i,a;for(t=r.length-1;t>=0;t--)95!==(n=r[t]).marker&&42!==n.marker||-1!==n.end&&(s=r[n.end],a=t>0&&r[t-1].end===n.end+1&&r[t-1].marker===n.marker&&r[t-1].token===n.token-1&&r[n.end+1].token===s.token+1,i=String.fromCharCode(n.marker),(o=e.tokens[n.token]).type=a?"strong_open":"em_open",o.tag=a?"strong":"em",o.nesting=1,o.markup=a?i+i:i,o.content="",(o=e.tokens[s.token]).type=a?"strong_close":"em_close",o.tag=a?"strong":"em",o.nesting=-1,o.markup=a?i+i:i,o.content="",a&&(e.tokens[r[t-1].token].content="",e.tokens[r[n.end+1].token].content="",t--))}var je={tokenize:function(e,r){var t,n,s=e.pos,o=e.src.charCodeAt(s);if(r)return!1;if(95!==o&&42!==o)return!1;for(n=e.scanDelims(e.pos,42===o),t=0;t<n.length;t++)e.push("text","",0).content=String.fromCharCode(o),e.delimiters.push({marker:o,length:n.length,token:e.tokens.length-1,end:-1,open:n.can_open,close:n.can_close});return e.pos+=n.length,!0},postProcess:function(e){var r,t=e.tokens_meta,n=e.tokens_meta.length;for(Pe(e,e.delimiters),r=0;r<n;r++)t[r]&&t[r].delimiters&&Pe(e,t[r].delimiters)}},Ue=w.normalizeReference,Ve=w.isSpace,Ze=w.normalizeReference,Ge=w.isSpace,$e=/^([a-zA-Z0-9.!#$%&'*+\/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*)$/,He=/^([a-zA-Z][a-zA-Z0-9+.\-]{1,31}):([^<>\x00-\x20]*)$/,Je=Ae.HTML_TAG_RE;var We=w.has,Ye=w.isValidEntityCode,Ke=w.fromCodePoint,Qe=/^&#((?:x[a-f0-9]{1,6}|[0-9]{1,7}));/i,Xe=/^&([a-z][a-z0-9]{1,31});/i;function er(e,r){var t,n,s,o,i,a,c,l,u={},p=r.length;if(p){var h=0,f=-2,d=[];for(t=0;t<p;t++)if(s=r[t],d.push(0),r[h].marker===s.marker&&f===s.token-1||(h=t),f=s.token,s.length=s.length||0,s.close){for(u.hasOwnProperty(s.marker)||(u[s.marker]=[-1,-1,-1,-1,-1,-1]),i=u[s.marker][(s.open?3:0)+s.length%3],a=n=h-d[h]-1;n>i;n-=d[n]+1)if((o=r[n]).marker===s.marker&&o.open&&o.end<0&&(c=!1,(o.close||s.open)&&(o.length+s.length)%3==0&&(o.length%3==0&&s.length%3==0||(c=!0)),!c)){l=n>0&&!r[n-1].open?d[n-1]+1:0,d[t]=t-n+l,d[n]=l,s.open=!1,o.end=t,o.close=!1,a=-1,f=-2;break}-1!==a&&(u[s.marker][(s.open?3:0)+(s.length||0)%3]=a)}}}var rr=w.isWhiteSpace,tr=w.isPunctChar,nr=w.isMdAsciiPunct;function sr(e,r,t,n){this.src=e,this.env=t,this.md=r,this.tokens=n,this.tokens_meta=Array(n.length),this.pos=0,this.posMax=this.src.length,this.level=0,this.pending="",this.pendingLevel=0,this.cache={},this.delimiters=[],this._prev_delimiters=[],this.backticks={},this.backticksScanned=!1}sr.prototype.pushPending=function(){var e=new oe("text","",0);return e.content=this.pending,e.level=this.pendingLevel,this.tokens.push(e),this.pending="",e},sr.prototype.push=function(e,r,t){this.pending&&this.pushPending();var n=new oe(e,r,t),s=null;return t<0&&(this.level--,this.delimiters=this._prev_delimiters.pop()),n.level=this.level,t>0&&(this.level++,this._prev_delimiters.push(this.delimiters),this.delimiters=[],s={delimiters:this.delimiters}),this.pendingLevel=this.level,this.tokens.push(n),this.tokens_meta.push(s),n},sr.prototype.scanDelims=function(e,r){var t,n,s,o,i,a,c,l,u,p=e,h=!0,f=!0,d=this.posMax,m=this.src.charCodeAt(e);for(t=e>0?this.src.charCodeAt(e-1):32;p<d&&this.src.charCodeAt(p)===m;)p++;return s=p-e,n=p<d?this.src.charCodeAt(p):32,c=nr(t)||tr(String.fromCharCode(t)),u=nr(n)||tr(String.fromCharCode(n)),a=rr(t),(l=rr(n))?h=!1:u&&(a||c||(h=!1)),a?f=!1:c&&(l||u||(f=!1)),r?(o=h,i=f):(o=h&&(!f||c),i=f&&(!h||u)),{can_open:o,can_close:i,length:s}},sr.prototype.Token=oe;var or=sr,ir=[["text",function(e,r){for(var t=e.pos;t<e.posMax&&!Te(e.src.charCodeAt(t));)t++;return t!==e.pos&&(r||(e.pending+=e.src.slice(e.pos,t)),e.pos=t,!0)}],["newline",function(e,r){var t,n,s,o=e.pos;if(10!==e.src.charCodeAt(o))return!1;if(t=e.pending.length-1,n=e.posMax,!r)if(t>=0&&32===e.pending.charCodeAt(t))if(t>=1&&32===e.pending.charCodeAt(t-1)){for(s=t-1;s>=1&&32===e.pending.charCodeAt(s-1);)s--;e.pending=e.pending.slice(0,s),e.push("hardbreak","br",0)}else e.pending=e.pending.slice(0,-1),e.push("softbreak","br",0);else e.push("softbreak","br",0);for(o++;o<n&&Ie(e.src.charCodeAt(o));)o++;return e.pos=o,!0}],["escape",function(e,r){var t,n=e.pos,s=e.posMax;if(92!==e.src.charCodeAt(n))return!1;if(++n<s){if((t=e.src.charCodeAt(n))<256&&0!==Re[t])return r||(e.pending+=e.src[n]),e.pos+=2,!0;if(10===t){for(r||e.push("hardbreak","br",0),n++;n<s&&(t=e.src.charCodeAt(n),Me(t));)n++;return e.pos=n,!0}}return r||(e.pending+="\\"),e.pos++,!0}],["backticks",function(e,r){var t,n,s,o,i,a,c,l,u=e.pos;if(96!==e.src.charCodeAt(u))return!1;for(t=u,u++,n=e.posMax;u<n&&96===e.src.charCodeAt(u);)u++;if(c=(s=e.src.slice(t,u)).length,e.backticksScanned&&(e.backticks[c]||0)<=t)return r||(e.pending+=s),e.pos+=c,!0;for(i=a=u;-1!==(i=e.src.indexOf("`",a));){for(a=i+1;a<n&&96===e.src.charCodeAt(a);)a++;if((l=a-i)===c)return r||((o=e.push("code_inline","code",0)).markup=s,o.content=e.src.slice(u,i).replace(/\n/g," ").replace(/^ (.+) $/,"$1")),e.pos=a,!0;e.backticks[l]=i}return e.backticksScanned=!0,r||(e.pending+=s),e.pos+=c,!0}],["strikethrough",Oe.tokenize],["emphasis",je.tokenize],["link",function(e,r){var t,n,s,o,i,a,c,l,u="",p="",h=e.pos,f=e.posMax,d=e.pos,m=!0;if(91!==e.src.charCodeAt(e.pos))return!1;if(i=e.pos+1,(o=e.md.helpers.parseLinkLabel(e,e.pos,!0))<0)return!1;if((a=o+1)<f&&40===e.src.charCodeAt(a)){for(m=!1,a++;a<f&&(n=e.src.charCodeAt(a),Ve(n)||10===n);a++);if(a>=f)return!1;if(d=a,(c=e.md.helpers.parseLinkDestination(e.src,a,e.posMax)).ok){for(u=e.md.normalizeLink(c.str),e.md.validateLink(u)?a=c.pos:u="",d=a;a<f&&(n=e.src.charCodeAt(a),Ve(n)||10===n);a++);if(c=e.md.helpers.parseLinkTitle(e.src,a,e.posMax),a<f&&d!==a&&c.ok)for(p=c.str,a=c.pos;a<f&&(n=e.src.charCodeAt(a),Ve(n)||10===n);a++);}(a>=f||41!==e.src.charCodeAt(a))&&(m=!0),a++}if(m){if(void 0===e.env.references)return!1;if(a<f&&91===e.src.charCodeAt(a)?(d=a+1,(a=e.md.helpers.parseLinkLabel(e,a))>=0?s=e.src.slice(d,a++):a=o+1):a=o+1,s||(s=e.src.slice(i,o)),!(l=e.env.references[Ue(s)]))return e.pos=h,!1;u=l.href,p=l.title}return r||(e.pos=i,e.posMax=o,e.push("link_open","a",1).attrs=t=[["href",u]],p&&t.push(["title",p]),e.md.inline.tokenize(e),e.push("link_close","a",-1)),e.pos=a,e.posMax=f,!0}],["image",function(e,r){var t,n,s,o,i,a,c,l,u,p,h,f,d,m="",g=e.pos,_=e.posMax;if(33!==e.src.charCodeAt(e.pos))return!1;if(91!==e.src.charCodeAt(e.pos+1))return!1;if(a=e.pos+2,(i=e.md.helpers.parseLinkLabel(e,e.pos+1,!1))<0)return!1;if((c=i+1)<_&&40===e.src.charCodeAt(c)){for(c++;c<_&&(n=e.src.charCodeAt(c),Ge(n)||10===n);c++);if(c>=_)return!1;for(d=c,(u=e.md.helpers.parseLinkDestination(e.src,c,e.posMax)).ok&&(m=e.md.normalizeLink(u.str),e.md.validateLink(m)?c=u.pos:m=""),d=c;c<_&&(n=e.src.charCodeAt(c),Ge(n)||10===n);c++);if(u=e.md.helpers.parseLinkTitle(e.src,c,e.posMax),c<_&&d!==c&&u.ok)for(p=u.str,c=u.pos;c<_&&(n=e.src.charCodeAt(c),Ge(n)||10===n);c++);else p="";if(c>=_||41!==e.src.charCodeAt(c))return e.pos=g,!1;c++}else{if(void 0===e.env.references)return!1;if(c<_&&91===e.src.charCodeAt(c)?(d=c+1,(c=e.md.helpers.parseLinkLabel(e,c))>=0?o=e.src.slice(d,c++):c=i+1):c=i+1,o||(o=e.src.slice(a,i)),!(l=e.env.references[Ze(o)]))return e.pos=g,!1;m=l.href,p=l.title}return r||(s=e.src.slice(a,i),e.md.inline.parse(s,e.md,e.env,f=[]),(h=e.push("image","img",0)).attrs=t=[["src",m],["alt",""]],h.children=f,h.content=s,p&&t.push(["title",p])),e.pos=c,e.posMax=_,!0}],["autolink",function(e,r){var t,n,s,o,i,a,c=e.pos;if(60!==e.src.charCodeAt(c))return!1;for(i=e.pos,a=e.posMax;;){if(++c>=a)return!1;if(60===(o=e.src.charCodeAt(c)))return!1;if(62===o)break}return t=e.src.slice(i+1,c),He.test(t)?(n=e.md.normalizeLink(t),!!e.md.validateLink(n)&&(r||((s=e.push("link_open","a",1)).attrs=[["href",n]],s.markup="autolink",s.info="auto",(s=e.push("text","",0)).content=e.md.normalizeLinkText(t),(s=e.push("link_close","a",-1)).markup="autolink",s.info="auto"),e.pos+=t.length+2,!0)):!!$e.test(t)&&(n=e.md.normalizeLink("mailto:"+t),!!e.md.validateLink(n)&&(r||((s=e.push("link_open","a",1)).attrs=[["href",n]],s.markup="autolink",s.info="auto",(s=e.push("text","",0)).content=e.md.normalizeLinkText(t),(s=e.push("link_close","a",-1)).markup="autolink",s.info="auto"),e.pos+=t.length+2,!0))}],["html_inline",function(e,r){var t,n,s,o=e.pos;return!!e.md.options.html&&(s=e.posMax,!(60!==e.src.charCodeAt(o)||o+2>=s)&&(!(33!==(t=e.src.charCodeAt(o+1))&&63!==t&&47!==t&&!function(e){var r=32|e;return r>=97&&r<=122}(t))&&(!!(n=e.src.slice(o).match(Je))&&(r||(e.push("html_inline","",0).content=e.src.slice(o,o+n[0].length)),e.pos+=n[0].length,!0))))}],["entity",function(e,t){var n,s,o=e.pos,i=e.posMax;if(38!==e.src.charCodeAt(o))return!1;if(o+1<i)if(35===e.src.charCodeAt(o+1)){if(s=e.src.slice(o).match(Qe))return t||(n="x"===s[1][0].toLowerCase()?parseInt(s[1].slice(1),16):parseInt(s[1],10),e.pending+=Ye(n)?Ke(n):Ke(65533)),e.pos+=s[0].length,!0}else if((s=e.src.slice(o).match(Xe))&&We(r,s[1]))return t||(e.pending+=r[s[1]]),e.pos+=s[0].length,!0;return t||(e.pending+="&"),e.pos++,!0}]],ar=[["balance_pairs",function(e){var r,t=e.tokens_meta,n=e.tokens_meta.length;for(er(0,e.delimiters),r=0;r<n;r++)t[r]&&t[r].delimiters&&er(0,t[r].delimiters)}],["strikethrough",Oe.postProcess],["emphasis",je.postProcess],["text_collapse",function(e){var r,t,n=0,s=e.tokens,o=e.tokens.length;for(r=t=0;r<o;r++)s[r].nesting<0&&n--,s[r].level=n,s[r].nesting>0&&n++,"text"===s[r].type&&r+1<o&&"text"===s[r+1].type?s[r+1].content=s[r].content+s[r+1].content:(r!==t&&(s[t]=s[r]),t++);r!==t&&(s.length=t)}]];function cr(){var e;for(this.ruler=new O,e=0;e<ir.length;e++)this.ruler.push(ir[e][0],ir[e][1]);for(this.ruler2=new O,e=0;e<ar.length;e++)this.ruler2.push(ar[e][0],ar[e][1])}cr.prototype.skipToken=function(e){var r,t,n=e.pos,s=this.ruler.getRules(""),o=s.length,i=e.md.options.maxNesting,a=e.cache;if(void 0===a[n]){if(e.level<i)for(t=0;t<o&&(e.level++,r=s[t](e,!0),e.level--,!r);t++);else e.pos=e.posMax;r||e.pos++,a[n]=e.pos}else e.pos=a[n]},cr.prototype.tokenize=function(e){for(var r,t,n=this.ruler.getRules(""),s=n.length,o=e.posMax,i=e.md.options.maxNesting;e.pos<o;){if(e.level<i)for(t=0;t<s&&!(r=n[t](e,!1));t++);if(r){if(e.pos>=o)break}else e.pending+=e.src[e.pos++]}e.pending&&e.pushPending()},cr.prototype.parse=function(e,r,t,n){var s,o,i,a=new this.State(e,r,t,n);for(this.tokenize(a),i=(o=this.ruler2.getRules("")).length,s=0;s<i;s++)o[s](a)},cr.prototype.State=or;var lr=cr;function ur(e){var r=Array.prototype.slice.call(arguments,1);return r.forEach((function(r){r&&Object.keys(r).forEach((function(t){e[t]=r[t]}))})),e}function pr(e){return Object.prototype.toString.call(e)}function hr(e){return"[object Function]"===pr(e)}function fr(e){return e.replace(/[.?*+^$[\]\\(){}|-]/g,"\\$&")}var dr={fuzzyLink:!0,fuzzyEmail:!0,fuzzyIP:!1};var mr={"http:":{validate:function(e,r,t){var n=e.slice(r);return t.re.http||(t.re.http=new RegExp("^\\/\\/"+t.re.src_auth+t.re.src_host_port_strict+t.re.src_path,"i")),t.re.http.test(n)?n.match(t.re.http)[0].length:0}},"https:":"http:","ftp:":"http:","//":{validate:function(e,r,t){var n=e.slice(r);return t.re.no_http||(t.re.no_http=new RegExp("^"+t.re.src_auth+"(?:localhost|(?:(?:"+t.re.src_domain+")\\.)+"+t.re.src_domain_root+")"+t.re.src_port+t.re.src_host_terminator+t.re.src_path,"i")),t.re.no_http.test(n)?r>=3&&":"===e[r-3]||r>=3&&"/"===e[r-3]?0:n.match(t.re.no_http)[0].length:0}},"mailto:":{validate:function(e,r,t){var n=e.slice(r);return t.re.mailto||(t.re.mailto=new RegExp("^"+t.re.src_email_name+"@"+t.re.src_host_strict,"i")),t.re.mailto.test(n)?n.match(t.re.mailto)[0].length:0}}},gr="biz|com|edu|gov|net|org|pro|web|xxx|aero|asia|coop|info|museum|name|shop|\u0440\u0444".split("|");function _r(e){var r=e.re=function(e){var r={};return r.src_Any=y.source,r.src_Cc=A.source,r.src_Z=x.source,r.src_P=t.source,r.src_ZPCc=[r.src_Z,r.src_P,r.src_Cc].join("|"),r.src_ZCc=[r.src_Z,r.src_Cc].join("|"),r.src_pseudo_letter="(?:(?![><\uff5c]|"+r.src_ZPCc+")"+r.src_Any+")",r.src_ip4="(?:(25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\\.){3}(25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)",r.src_auth="(?:(?:(?!"+r.src_ZCc+"|[@/\\[\\]()]).)+@)?",r.src_port="(?::(?:6(?:[0-4]\\d{3}|5(?:[0-4]\\d{2}|5(?:[0-2]\\d|3[0-5])))|[1-5]?\\d{1,4}))?",r.src_host_terminator="(?=$|[><\uff5c]|"+r.src_ZPCc+")(?!-|_|:\\d|\\.-|\\.(?!$|"+r.src_ZPCc+"))",r.src_path="(?:[/?#](?:(?!"+r.src_ZCc+"|[><\uff5c]|[()[\\]{}.,\"'?!\\-;]).|\\[(?:(?!"+r.src_ZCc+"|\\]).)*\\]|\\((?:(?!"+r.src_ZCc+"|[)]).)*\\)|\\{(?:(?!"+r.src_ZCc+'|[}]).)*\\}|\\"(?:(?!'+r.src_ZCc+'|["]).)+\\"|\\\'(?:(?!'+r.src_ZCc+"|[']).)+\\'|\\'(?="+r.src_pseudo_letter+"|[-]).|\\.{2,}[a-zA-Z0-9%/&]|\\.(?!"+r.src_ZCc+"|[.]).|"+(e&&e["---"]?"\\-(?!--(?:[^-]|$))(?:-*)|":"\\-+|")+",(?!"+r.src_ZCc+").|;(?!"+r.src_ZCc+").|\\!+(?!"+r.src_ZCc+"|[!]).|\\?(?!"+r.src_ZCc+"|[?]).)+|\\/)?",r.src_email_name='[\\-;:&=\\+\\$,\\.a-zA-Z0-9_][\\-;:&=\\+\\$,\\"\\.a-zA-Z0-9_]*',r.src_xn="xn--[a-z0-9\\-]{1,59}",r.src_domain_root="(?:"+r.src_xn+"|"+r.src_pseudo_letter+"{1,63})",r.src_domain="(?:"+r.src_xn+"|(?:"+r.src_pseudo_letter+")|(?:"+r.src_pseudo_letter+"(?:-|"+r.src_pseudo_letter+"){0,61}"+r.src_pseudo_letter+"))",r.src_host="(?:(?:(?:(?:"+r.src_domain+")\\.)*"+r.src_domain+"))",r.tpl_host_fuzzy="(?:"+r.src_ip4+"|(?:(?:(?:"+r.src_domain+")\\.)+(?:%TLDS%)))",r.tpl_host_no_ip_fuzzy="(?:(?:(?:"+r.src_domain+")\\.)+(?:%TLDS%))",r.src_host_strict=r.src_host+r.src_host_terminator,r.tpl_host_fuzzy_strict=r.tpl_host_fuzzy+r.src_host_terminator,r.src_host_port_strict=r.src_host+r.src_port+r.src_host_terminator,r.tpl_host_port_fuzzy_strict=r.tpl_host_fuzzy+r.src_port+r.src_host_terminator,r.tpl_host_port_no_ip_fuzzy_strict=r.tpl_host_no_ip_fuzzy+r.src_port+r.src_host_terminator,r.tpl_host_fuzzy_test="localhost|www\\.|\\.\\d{1,3}\\.|(?:\\.(?:%TLDS%)(?:"+r.src_ZPCc+"|>|$))",r.tpl_email_fuzzy='(^|[><\uff5c]|"|\\(|'+r.src_ZCc+")("+r.src_email_name+"@"+r.tpl_host_fuzzy_strict+")",r.tpl_link_fuzzy="(^|(?![.:/\\-_@])(?:[$+<=>^`|\uff5c]|"+r.src_ZPCc+"))((?![$+<=>^`|\uff5c])"+r.tpl_host_port_fuzzy_strict+r.src_path+")",r.tpl_link_no_ip_fuzzy="(^|(?![.:/\\-_@])(?:[$+<=>^`|\uff5c]|"+r.src_ZPCc+"))((?![$+<=>^`|\uff5c])"+r.tpl_host_port_no_ip_fuzzy_strict+r.src_path+")",r}(e.__opts__),n=e.__tlds__.slice();function s(e){return e.replace("%TLDS%",r.src_tlds)}e.onCompile(),e.__tlds_replaced__||n.push("a[cdefgilmnoqrstuwxz]|b[abdefghijmnorstvwyz]|c[acdfghiklmnoruvwxyz]|d[ejkmoz]|e[cegrstu]|f[ijkmor]|g[abdefghilmnpqrstuwy]|h[kmnrtu]|i[delmnoqrst]|j[emop]|k[eghimnprwyz]|l[abcikrstuvy]|m[acdeghklmnopqrstuvwxyz]|n[acefgilopruz]|om|p[aefghklmnrstwy]|qa|r[eosuw]|s[abcdeghijklmnortuvxyz]|t[cdfghjklmnortvwz]|u[agksyz]|v[aceginu]|w[fs]|y[et]|z[amw]"),n.push(r.src_xn),r.src_tlds=n.join("|"),r.email_fuzzy=RegExp(s(r.tpl_email_fuzzy),"i"),r.link_fuzzy=RegExp(s(r.tpl_link_fuzzy),"i"),r.link_no_ip_fuzzy=RegExp(s(r.tpl_link_no_ip_fuzzy),"i"),r.host_fuzzy_test=RegExp(s(r.tpl_host_fuzzy_test),"i");var o=[];function i(e,r){throw new Error('(LinkifyIt) Invalid schema "'+e+'": '+r)}e.__compiled__={},Object.keys(e.__schemas__).forEach((function(r){var t=e.__schemas__[r];if(null!==t){var n={validate:null,link:null};if(e.__compiled__[r]=n,"[object Object]"===pr(t))return!function(e){return"[object RegExp]"===pr(e)}(t.validate)?hr(t.validate)?n.validate=t.validate:i(r,t):n.validate=function(e){return function(r,t){var n=r.slice(t);return e.test(n)?n.match(e)[0].length:0}}(t.validate),void(hr(t.normalize)?n.normalize=t.normalize:t.normalize?i(r,t):n.normalize=function(e,r){r.normalize(e)});!function(e){return"[object String]"===pr(e)}(t)?i(r,t):o.push(r)}})),o.forEach((function(r){e.__compiled__[e.__schemas__[r]]&&(e.__compiled__[r].validate=e.__compiled__[e.__schemas__[r]].validate,e.__compiled__[r].normalize=e.__compiled__[e.__schemas__[r]].normalize)})),e.__compiled__[""]={validate:null,normalize:function(e,r){r.normalize(e)}};var a=Object.keys(e.__compiled__).filter((function(r){return r.length>0&&e.__compiled__[r]})).map(fr).join("|");e.re.schema_test=RegExp("(^|(?!_)(?:[><\uff5c]|"+r.src_ZPCc+"))("+a+")","i"),e.re.schema_search=RegExp("(^|(?!_)(?:[><\uff5c]|"+r.src_ZPCc+"))("+a+")","ig"),e.re.pretest=RegExp("("+e.re.schema_test.source+")|("+e.re.host_fuzzy_test.source+")|@","i"),function(e){e.__index__=-1,e.__text_cache__=""}(e)}function kr(e,r){var t=e.__index__,n=e.__last_index__,s=e.__text_cache__.slice(t,n);this.schema=e.__schema__.toLowerCase(),this.index=t+r,this.lastIndex=n+r,this.raw=s,this.text=s,this.url=s}function br(e,r){var t=new kr(e,r);return e.__compiled__[t.schema].normalize(t,e),t}function vr(e,r){if(!(this instanceof vr))return new vr(e,r);var t;r||(t=e,Object.keys(t||{}).reduce((function(e,r){return e||dr.hasOwnProperty(r)}),!1)&&(r=e,e={})),this.__opts__=ur({},dr,r),this.__index__=-1,this.__last_index__=-1,this.__schema__="",this.__text_cache__="",this.__schemas__=ur({},mr,e),this.__compiled__={},this.__tlds__=gr,this.__tlds_replaced__=!1,this.re={},_r(this)}vr.prototype.add=function(e,r){return this.__schemas__[e]=r,_r(this),this},vr.prototype.set=function(e){return this.__opts__=ur(this.__opts__,e),this},vr.prototype.test=function(e){if(this.__text_cache__=e,this.__index__=-1,!e.length)return!1;var r,t,n,s,o,i,a,c;if(this.re.schema_test.test(e))for((a=this.re.schema_search).lastIndex=0;null!==(r=a.exec(e));)if(s=this.testSchemaAt(e,r[2],a.lastIndex)){this.__schema__=r[2],this.__index__=r.index+r[1].length,this.__last_index__=r.index+r[0].length+s;break}return this.__opts__.fuzzyLink&&this.__compiled__["http:"]&&(c=e.search(this.re.host_fuzzy_test))>=0&&(this.__index__<0||c<this.__index__)&&null!==(t=e.match(this.__opts__.fuzzyIP?this.re.link_fuzzy:this.re.link_no_ip_fuzzy))&&(o=t.index+t[1].length,(this.__index__<0||o<this.__index__)&&(this.__schema__="",this.__index__=o,this.__last_index__=t.index+t[0].length)),this.__opts__.fuzzyEmail&&this.__compiled__["mailto:"]&&e.indexOf("@")>=0&&null!==(n=e.match(this.re.email_fuzzy))&&(o=n.index+n[1].length,i=n.index+n[0].length,(this.__index__<0||o<this.__index__||o===this.__index__&&i>this.__last_index__)&&(this.__schema__="mailto:",this.__index__=o,this.__last_index__=i)),this.__index__>=0},vr.prototype.pretest=function(e){return this.re.pretest.test(e)},vr.prototype.testSchemaAt=function(e,r,t){return this.__compiled__[r.toLowerCase()]?this.__compiled__[r.toLowerCase()].validate(e,t,this):0},vr.prototype.match=function(e){var r=0,t=[];this.__index__>=0&&this.__text_cache__===e&&(t.push(br(this,r)),r=this.__last_index__);for(var n=r?e.slice(r):e;this.test(n);)t.push(br(this,r)),n=n.slice(this.__last_index__),r+=this.__last_index__;return t.length?t:null},vr.prototype.tlds=function(e,r){return e=Array.isArray(e)?e:[e],r?(this.__tlds__=this.__tlds__.concat(e).sort().filter((function(e,r,t){return e!==t[r-1]})).reverse(),_r(this),this):(this.__tlds__=e.slice(),this.__tlds_replaced__=!0,_r(this),this)},vr.prototype.normalize=function(e){e.schema||(e.url="http://"+e.url),"mailto:"!==e.schema||/^mailto:/i.test(e.url)||(e.url="mailto:"+e.url)},vr.prototype.onCompile=function(){};var Cr=vr,yr=2147483647,Ar=36,xr=/^xn--/,Dr=/[^\x20-\x7E]/,wr=/[\x2E\u3002\uFF0E\uFF61]/g,Er={overflow:"Overflow: input needs wider integers to process","not-basic":"Illegal input >= 0x80 (not a basic code point)","invalid-input":"Invalid input"},qr=Math.floor,Sr=String.fromCharCode;
/*! https://mths.be/punycode v1.4.1 by @mathias */function Fr(e){throw new RangeError(Er[e])}function Lr(e,r){for(var t=e.length,n=[];t--;)n[t]=r(e[t]);return n}function zr(e,r){var t=e.split("@"),n="";return t.length>1&&(n=t[0]+"@",e=t[1]),n+Lr((e=e.replace(wr,".")).split("."),r).join(".")}function Tr(e){for(var r,t,n=[],s=0,o=e.length;s<o;)(r=e.charCodeAt(s++))>=55296&&r<=56319&&s<o?56320==(64512&(t=e.charCodeAt(s++)))?n.push(((1023&r)<<10)+(1023&t)+65536):(n.push(r),s--):n.push(r);return n}function Ir(e){return Lr(e,(function(e){var r="";return e>65535&&(r+=Sr((e-=65536)>>>10&1023|55296),e=56320|1023&e),r+=Sr(e)})).join("")}function Mr(e,r){return e+22+75*(e<26)-((0!=r)<<5)}function Rr(e,r,t){var n=0;for(e=t?qr(e/700):e>>1,e+=qr(e/r);e>455;n+=Ar)e=qr(e/35);return qr(n+36*e/(e+38))}function Br(e){var r,t,n,s,o,i,a,c,l,u,p,h=[],f=e.length,d=0,m=128,g=72;for((t=e.lastIndexOf("-"))<0&&(t=0),n=0;n<t;++n)e.charCodeAt(n)>=128&&Fr("not-basic"),h.push(e.charCodeAt(n));for(s=t>0?t+1:0;s<f;){for(o=d,i=1,a=Ar;s>=f&&Fr("invalid-input"),((c=(p=e.charCodeAt(s++))-48<10?p-22:p-65<26?p-65:p-97<26?p-97:Ar)>=Ar||c>qr((yr-d)/i))&&Fr("overflow"),d+=c*i,!(c<(l=a<=g?1:a>=g+26?26:a-g));a+=Ar)i>qr(yr/(u=Ar-l))&&Fr("overflow"),i*=u;g=Rr(d-o,r=h.length+1,0==o),qr(d/r)>yr-m&&Fr("overflow"),m+=qr(d/r),d%=r,h.splice(d++,0,m)}return Ir(h)}function Nr(e){var r,t,n,s,o,i,a,c,l,u,p,h,f,d,m,g=[];for(h=(e=Tr(e)).length,r=128,t=0,o=72,i=0;i<h;++i)(p=e[i])<128&&g.push(Sr(p));for(n=s=g.length,s&&g.push("-");n<h;){for(a=yr,i=0;i<h;++i)(p=e[i])>=r&&p<a&&(a=p);for(a-r>qr((yr-t)/(f=n+1))&&Fr("overflow"),t+=(a-r)*f,r=a,i=0;i<h;++i)if((p=e[i])<r&&++t>yr&&Fr("overflow"),p==r){for(c=t,l=Ar;!(c<(u=l<=o?1:l>=o+26?26:l-o));l+=Ar)m=c-u,d=Ar-u,g.push(Sr(Mr(u+m%d,0))),c=qr(m/d);g.push(Sr(Mr(c,0))),o=Rr(t,f,n==s),t=0,++n}++t,++r}return g.join("")}function Or(e){return zr(e,(function(e){return xr.test(e)?Br(e.slice(4).toLowerCase()):e}))}function Pr(e){return zr(e,(function(e){return Dr.test(e)?"xn--"+Nr(e):e}))}var jr="1.4.1",Ur={decode:Tr,encode:Ir},Vr={version:jr,ucs2:Ur,toASCII:Pr,toUnicode:Or,encode:Nr,decode:Br},Zr=e(Object.freeze({__proto__:null,decode:Br,encode:Nr,toUnicode:Or,toASCII:Pr,version:jr,ucs2:Ur,default:Vr})),Gr={default:{options:{html:!1,xhtmlOut:!1,breaks:!1,langPrefix:"language-",linkify:!1,typographer:!1,quotes:"\u201c\u201d\u2018\u2019",highlight:null,maxNesting:100},components:{core:{},block:{},inline:{}}},zero:{options:{html:!1,xhtmlOut:!1,breaks:!1,langPrefix:"language-",linkify:!1,typographer:!1,quotes:"\u201c\u201d\u2018\u2019",highlight:null,maxNesting:20},components:{core:{rules:["normalize","block","inline"]},block:{rules:["paragraph"]},inline:{rules:["text"],rules2:["balance_pairs","text_collapse"]}}},commonmark:{options:{html:!0,xhtmlOut:!0,breaks:!1,langPrefix:"language-",linkify:!1,typographer:!1,quotes:"\u201c\u201d\u2018\u2019",highlight:null,maxNesting:20},components:{core:{rules:["normalize","block","inline"]},block:{rules:["blockquote","code","fence","heading","hr","html_block","lheading","list","reference","paragraph"]},inline:{rules:["autolink","backticks","emphasis","entity","escape","html_inline","image","link","newline","text"],rules2:["balance_pairs","emphasis","text_collapse"]}}}},$r=/^(vbscript|javascript|file|data):/,Hr=/^data:image\/(gif|png|jpeg|webp);/;function Jr(e){var r=e.trim().toLowerCase();return!$r.test(r)||!!Hr.test(r)}var Wr=["http:","https:","mailto:"];function Yr(e){var r=C.parse(e,!0);if(r.hostname&&(!r.protocol||Wr.indexOf(r.protocol)>=0))try{r.hostname=Zr.toASCII(r.hostname)}catch(e){}return C.encode(C.format(r))}function Kr(e){var r=C.parse(e,!0);if(r.hostname&&(!r.protocol||Wr.indexOf(r.protocol)>=0))try{r.hostname=Zr.toUnicode(r.hostname)}catch(e){}return C.decode(C.format(r),C.decode.defaultChars+"%")}function Qr(e,r){if(!(this instanceof Qr))return new Qr(e,r);r||w.isString(e)||(r=e||{},e="default"),this.inline=new lr,this.block=new ze,this.core=new ue,this.renderer=new B,this.linkify=new Cr,this.validateLink=Jr,this.normalizeLink=Yr,this.normalizeLinkText=Kr,this.utils=w,this.helpers=w.assign({},L),this.options={},this.configure(e),r&&this.set(r)}return Qr.prototype.set=function(e){return w.assign(this.options,e),this},Qr.prototype.configure=function(e){var r,t=this;if(w.isString(e)&&!(e=Gr[r=e]))throw new Error('Wrong `markdown-it` preset "'+r+'", check name');if(!e)throw new Error("Wrong `markdown-it` preset, can't be empty");return e.options&&t.set(e.options),e.components&&Object.keys(e.components).forEach((function(r){e.components[r].rules&&t[r].ruler.enableOnly(e.components[r].rules),e.components[r].rules2&&t[r].ruler2.enableOnly(e.components[r].rules2)})),this},Qr.prototype.enable=function(e,r){var t=[];Array.isArray(e)||(e=[e]),["core","block","inline"].forEach((function(r){t=t.concat(this[r].ruler.enable(e,!0))}),this),t=t.concat(this.inline.ruler2.enable(e,!0));var n=e.filter((function(e){return t.indexOf(e)<0}));if(n.length&&!r)throw new Error("MarkdownIt. Failed to enable unknown rule(s): "+n);return this},Qr.prototype.disable=function(e,r){var t=[];Array.isArray(e)||(e=[e]),["core","block","inline"].forEach((function(r){t=t.concat(this[r].ruler.disable(e,!0))}),this),t=t.concat(this.inline.ruler2.disable(e,!0));var n=e.filter((function(e){return t.indexOf(e)<0}));if(n.length&&!r)throw new Error("MarkdownIt. Failed to disable unknown rule(s): "+n);return this},Qr.prototype.use=function(e){var r=[this].concat(Array.prototype.slice.call(arguments,1));return e.apply(e,r),this},Qr.prototype.parse=function(e,r){if("string"!=typeof e)throw new Error("Input data should be a String");var t=new this.core.State(e,this,r);return this.core.process(t),t.tokens},Qr.prototype.render=function(e,r){return r=r||{},this.renderer.render(this.parse(e,r),this.options,r)},Qr.prototype.parseInline=function(e,r){var t=new this.core.State(e,this,r);return t.inlineMode=!0,this.core.process(t),t.tokens},Qr.prototype.renderInline=function(e,r){return r=r||{},this.renderer.render(this.parseInline(e,r),this.options,r)},Qr}));


return module.exports})();
const modules={},require=k=>modules[k];
modules["ansi-regex"]=(()=>{let module={exports:{}};
'use strict';

module.exports = ({onlyFirst = false} = {}) => {
	const pattern = [
		'[\\u001B\\u009B][[\\]()#;?]*(?:(?:(?:(?:;[-a-zA-Z\\d\\/#&.:=?%@~_]+)*|[a-zA-Z\\d]+(?:;[-a-zA-Z\\d\\/#&.:=?%@~_]*)*)?\\u0007)',
		'(?:(?:\\d{1,4}(?:;\\d{0,4})*)?[\\dA-PR-TZcf-ntqry=><~]))'
	].join('|');

	return new RegExp(pattern, onlyFirst ? undefined : 'g');
};

return module.exports})();
modules["strip-ansi"]=(()=>{let module={exports:{}};
'use strict';
const ansiRegex = require('ansi-regex');

module.exports = string => typeof string === 'string' ? string.replace(ansiRegex(), '') : string;

return module.exports})();
modules["emoji-regex"]=(()=>{let module={exports:{}};
"use strict";

module.exports = function () {
  // https://mths.be/emoji
  return /\uD83C\uDFF4\uDB40\uDC67\uDB40\uDC62(?:\uDB40\uDC65\uDB40\uDC6E\uDB40\uDC67|\uDB40\uDC73\uDB40\uDC63\uDB40\uDC74|\uDB40\uDC77\uDB40\uDC6C\uDB40\uDC73)\uDB40\uDC7F|\uD83D\uDC68(?:\uD83C\uDFFC\u200D(?:\uD83E\uDD1D\u200D\uD83D\uDC68\uD83C\uDFFB|\uD83C[\uDF3E\uDF73\uDF93\uDFA4\uDFA8\uDFEB\uDFED]|\uD83D[\uDCBB\uDCBC\uDD27\uDD2C\uDE80\uDE92]|\uD83E[\uDDAF-\uDDB3\uDDBC\uDDBD])|\uD83C\uDFFF\u200D(?:\uD83E\uDD1D\u200D\uD83D\uDC68(?:\uD83C[\uDFFB-\uDFFE])|\uD83C[\uDF3E\uDF73\uDF93\uDFA4\uDFA8\uDFEB\uDFED]|\uD83D[\uDCBB\uDCBC\uDD27\uDD2C\uDE80\uDE92]|\uD83E[\uDDAF-\uDDB3\uDDBC\uDDBD])|\uD83C\uDFFE\u200D(?:\uD83E\uDD1D\u200D\uD83D\uDC68(?:\uD83C[\uDFFB-\uDFFD])|\uD83C[\uDF3E\uDF73\uDF93\uDFA4\uDFA8\uDFEB\uDFED]|\uD83D[\uDCBB\uDCBC\uDD27\uDD2C\uDE80\uDE92]|\uD83E[\uDDAF-\uDDB3\uDDBC\uDDBD])|\uD83C\uDFFD\u200D(?:\uD83E\uDD1D\u200D\uD83D\uDC68(?:\uD83C[\uDFFB\uDFFC])|\uD83C[\uDF3E\uDF73\uDF93\uDFA4\uDFA8\uDFEB\uDFED]|\uD83D[\uDCBB\uDCBC\uDD27\uDD2C\uDE80\uDE92]|\uD83E[\uDDAF-\uDDB3\uDDBC\uDDBD])|\u200D(?:\u2764\uFE0F\u200D(?:\uD83D\uDC8B\u200D)?\uD83D\uDC68|(?:\uD83D[\uDC68\uDC69])\u200D(?:\uD83D\uDC66\u200D\uD83D\uDC66|\uD83D\uDC67\u200D(?:\uD83D[\uDC66\uDC67]))|\uD83D\uDC66\u200D\uD83D\uDC66|\uD83D\uDC67\u200D(?:\uD83D[\uDC66\uDC67])|(?:\uD83D[\uDC68\uDC69])\u200D(?:\uD83D[\uDC66\uDC67])|[\u2695\u2696\u2708]\uFE0F|\uD83D[\uDC66\uDC67]|\uD83C[\uDF3E\uDF73\uDF93\uDFA4\uDFA8\uDFEB\uDFED]|\uD83D[\uDCBB\uDCBC\uDD27\uDD2C\uDE80\uDE92]|\uD83E[\uDDAF-\uDDB3\uDDBC\uDDBD])|(?:\uD83C\uDFFB\u200D[\u2695\u2696\u2708]|\uD83C\uDFFF\u200D[\u2695\u2696\u2708]|\uD83C\uDFFE\u200D[\u2695\u2696\u2708]|\uD83C\uDFFD\u200D[\u2695\u2696\u2708]|\uD83C\uDFFC\u200D[\u2695\u2696\u2708])\uFE0F|\uD83C\uDFFB\u200D(?:\uD83C[\uDF3E\uDF73\uDF93\uDFA4\uDFA8\uDFEB\uDFED]|\uD83D[\uDCBB\uDCBC\uDD27\uDD2C\uDE80\uDE92]|\uD83E[\uDDAF-\uDDB3\uDDBC\uDDBD])|\uD83C[\uDFFB-\uDFFF])|(?:\uD83E\uDDD1\uD83C\uDFFB\u200D\uD83E\uDD1D\u200D\uD83E\uDDD1|\uD83D\uDC69\uD83C\uDFFC\u200D\uD83E\uDD1D\u200D\uD83D\uDC69)\uD83C\uDFFB|\uD83E\uDDD1(?:\uD83C\uDFFF\u200D\uD83E\uDD1D\u200D\uD83E\uDDD1(?:\uD83C[\uDFFB-\uDFFF])|\u200D\uD83E\uDD1D\u200D\uD83E\uDDD1)|(?:\uD83E\uDDD1\uD83C\uDFFE\u200D\uD83E\uDD1D\u200D\uD83E\uDDD1|\uD83D\uDC69\uD83C\uDFFF\u200D\uD83E\uDD1D\u200D(?:\uD83D[\uDC68\uDC69]))(?:\uD83C[\uDFFB-\uDFFE])|(?:\uD83E\uDDD1\uD83C\uDFFC\u200D\uD83E\uDD1D\u200D\uD83E\uDDD1|\uD83D\uDC69\uD83C\uDFFD\u200D\uD83E\uDD1D\u200D\uD83D\uDC69)(?:\uD83C[\uDFFB\uDFFC])|\uD83D\uDC69(?:\uD83C\uDFFE\u200D(?:\uD83E\uDD1D\u200D\uD83D\uDC68(?:\uD83C[\uDFFB-\uDFFD\uDFFF])|\uD83C[\uDF3E\uDF73\uDF93\uDFA4\uDFA8\uDFEB\uDFED]|\uD83D[\uDCBB\uDCBC\uDD27\uDD2C\uDE80\uDE92]|\uD83E[\uDDAF-\uDDB3\uDDBC\uDDBD])|\uD83C\uDFFC\u200D(?:\uD83E\uDD1D\u200D\uD83D\uDC68(?:\uD83C[\uDFFB\uDFFD-\uDFFF])|\uD83C[\uDF3E\uDF73\uDF93\uDFA4\uDFA8\uDFEB\uDFED]|\uD83D[\uDCBB\uDCBC\uDD27\uDD2C\uDE80\uDE92]|\uD83E[\uDDAF-\uDDB3\uDDBC\uDDBD])|\uD83C\uDFFB\u200D(?:\uD83E\uDD1D\u200D\uD83D\uDC68(?:\uD83C[\uDFFC-\uDFFF])|\uD83C[\uDF3E\uDF73\uDF93\uDFA4\uDFA8\uDFEB\uDFED]|\uD83D[\uDCBB\uDCBC\uDD27\uDD2C\uDE80\uDE92]|\uD83E[\uDDAF-\uDDB3\uDDBC\uDDBD])|\uD83C\uDFFD\u200D(?:\uD83E\uDD1D\u200D\uD83D\uDC68(?:\uD83C[\uDFFB\uDFFC\uDFFE\uDFFF])|\uD83C[\uDF3E\uDF73\uDF93\uDFA4\uDFA8\uDFEB\uDFED]|\uD83D[\uDCBB\uDCBC\uDD27\uDD2C\uDE80\uDE92]|\uD83E[\uDDAF-\uDDB3\uDDBC\uDDBD])|\u200D(?:\u2764\uFE0F\u200D(?:\uD83D\uDC8B\u200D(?:\uD83D[\uDC68\uDC69])|\uD83D[\uDC68\uDC69])|\uD83C[\uDF3E\uDF73\uDF93\uDFA4\uDFA8\uDFEB\uDFED]|\uD83D[\uDCBB\uDCBC\uDD27\uDD2C\uDE80\uDE92]|\uD83E[\uDDAF-\uDDB3\uDDBC\uDDBD])|\uD83C\uDFFF\u200D(?:\uD83C[\uDF3E\uDF73\uDF93\uDFA4\uDFA8\uDFEB\uDFED]|\uD83D[\uDCBB\uDCBC\uDD27\uDD2C\uDE80\uDE92]|\uD83E[\uDDAF-\uDDB3\uDDBC\uDDBD]))|\uD83D\uDC69\u200D\uD83D\uDC69\u200D(?:\uD83D\uDC66\u200D\uD83D\uDC66|\uD83D\uDC67\u200D(?:\uD83D[\uDC66\uDC67]))|(?:\uD83E\uDDD1\uD83C\uDFFD\u200D\uD83E\uDD1D\u200D\uD83E\uDDD1|\uD83D\uDC69\uD83C\uDFFE\u200D\uD83E\uDD1D\u200D\uD83D\uDC69)(?:\uD83C[\uDFFB-\uDFFD])|\uD83D\uDC69\u200D\uD83D\uDC66\u200D\uD83D\uDC66|\uD83D\uDC69\u200D\uD83D\uDC69\u200D(?:\uD83D[\uDC66\uDC67])|(?:\uD83D\uDC41\uFE0F\u200D\uD83D\uDDE8|\uD83D\uDC69(?:\uD83C\uDFFF\u200D[\u2695\u2696\u2708]|\uD83C\uDFFE\u200D[\u2695\u2696\u2708]|\uD83C\uDFFC\u200D[\u2695\u2696\u2708]|\uD83C\uDFFB\u200D[\u2695\u2696\u2708]|\uD83C\uDFFD\u200D[\u2695\u2696\u2708]|\u200D[\u2695\u2696\u2708])|(?:(?:\u26F9|\uD83C[\uDFCB\uDFCC]|\uD83D\uDD75)\uFE0F|\uD83D\uDC6F|\uD83E[\uDD3C\uDDDE\uDDDF])\u200D[\u2640\u2642]|(?:\u26F9|\uD83C[\uDFCB\uDFCC]|\uD83D\uDD75)(?:\uD83C[\uDFFB-\uDFFF])\u200D[\u2640\u2642]|(?:\uD83C[\uDFC3\uDFC4\uDFCA]|\uD83D[\uDC6E\uDC71\uDC73\uDC77\uDC81\uDC82\uDC86\uDC87\uDE45-\uDE47\uDE4B\uDE4D\uDE4E\uDEA3\uDEB4-\uDEB6]|\uD83E[\uDD26\uDD37-\uDD39\uDD3D\uDD3E\uDDB8\uDDB9\uDDCD-\uDDCF\uDDD6-\uDDDD])(?:(?:\uD83C[\uDFFB-\uDFFF])\u200D[\u2640\u2642]|\u200D[\u2640\u2642])|\uD83C\uDFF4\u200D\u2620)\uFE0F|\uD83D\uDC69\u200D\uD83D\uDC67\u200D(?:\uD83D[\uDC66\uDC67])|\uD83C\uDFF3\uFE0F\u200D\uD83C\uDF08|\uD83D\uDC15\u200D\uD83E\uDDBA|\uD83D\uDC69\u200D\uD83D\uDC66|\uD83D\uDC69\u200D\uD83D\uDC67|\uD83C\uDDFD\uD83C\uDDF0|\uD83C\uDDF4\uD83C\uDDF2|\uD83C\uDDF6\uD83C\uDDE6|[#\*0-9]\uFE0F\u20E3|\uD83C\uDDE7(?:\uD83C[\uDDE6\uDDE7\uDDE9-\uDDEF\uDDF1-\uDDF4\uDDF6-\uDDF9\uDDFB\uDDFC\uDDFE\uDDFF])|\uD83C\uDDF9(?:\uD83C[\uDDE6\uDDE8\uDDE9\uDDEB-\uDDED\uDDEF-\uDDF4\uDDF7\uDDF9\uDDFB\uDDFC\uDDFF])|\uD83C\uDDEA(?:\uD83C[\uDDE6\uDDE8\uDDEA\uDDEC\uDDED\uDDF7-\uDDFA])|\uD83E\uDDD1(?:\uD83C[\uDFFB-\uDFFF])|\uD83C\uDDF7(?:\uD83C[\uDDEA\uDDF4\uDDF8\uDDFA\uDDFC])|\uD83D\uDC69(?:\uD83C[\uDFFB-\uDFFF])|\uD83C\uDDF2(?:\uD83C[\uDDE6\uDDE8-\uDDED\uDDF0-\uDDFF])|\uD83C\uDDE6(?:\uD83C[\uDDE8-\uDDEC\uDDEE\uDDF1\uDDF2\uDDF4\uDDF6-\uDDFA\uDDFC\uDDFD\uDDFF])|\uD83C\uDDF0(?:\uD83C[\uDDEA\uDDEC-\uDDEE\uDDF2\uDDF3\uDDF5\uDDF7\uDDFC\uDDFE\uDDFF])|\uD83C\uDDED(?:\uD83C[\uDDF0\uDDF2\uDDF3\uDDF7\uDDF9\uDDFA])|\uD83C\uDDE9(?:\uD83C[\uDDEA\uDDEC\uDDEF\uDDF0\uDDF2\uDDF4\uDDFF])|\uD83C\uDDFE(?:\uD83C[\uDDEA\uDDF9])|\uD83C\uDDEC(?:\uD83C[\uDDE6\uDDE7\uDDE9-\uDDEE\uDDF1-\uDDF3\uDDF5-\uDDFA\uDDFC\uDDFE])|\uD83C\uDDF8(?:\uD83C[\uDDE6-\uDDEA\uDDEC-\uDDF4\uDDF7-\uDDF9\uDDFB\uDDFD-\uDDFF])|\uD83C\uDDEB(?:\uD83C[\uDDEE-\uDDF0\uDDF2\uDDF4\uDDF7])|\uD83C\uDDF5(?:\uD83C[\uDDE6\uDDEA-\uDDED\uDDF0-\uDDF3\uDDF7-\uDDF9\uDDFC\uDDFE])|\uD83C\uDDFB(?:\uD83C[\uDDE6\uDDE8\uDDEA\uDDEC\uDDEE\uDDF3\uDDFA])|\uD83C\uDDF3(?:\uD83C[\uDDE6\uDDE8\uDDEA-\uDDEC\uDDEE\uDDF1\uDDF4\uDDF5\uDDF7\uDDFA\uDDFF])|\uD83C\uDDE8(?:\uD83C[\uDDE6\uDDE8\uDDE9\uDDEB-\uDDEE\uDDF0-\uDDF5\uDDF7\uDDFA-\uDDFF])|\uD83C\uDDF1(?:\uD83C[\uDDE6-\uDDE8\uDDEE\uDDF0\uDDF7-\uDDFB\uDDFE])|\uD83C\uDDFF(?:\uD83C[\uDDE6\uDDF2\uDDFC])|\uD83C\uDDFC(?:\uD83C[\uDDEB\uDDF8])|\uD83C\uDDFA(?:\uD83C[\uDDE6\uDDEC\uDDF2\uDDF3\uDDF8\uDDFE\uDDFF])|\uD83C\uDDEE(?:\uD83C[\uDDE8-\uDDEA\uDDF1-\uDDF4\uDDF6-\uDDF9])|\uD83C\uDDEF(?:\uD83C[\uDDEA\uDDF2\uDDF4\uDDF5])|(?:\uD83C[\uDFC3\uDFC4\uDFCA]|\uD83D[\uDC6E\uDC71\uDC73\uDC77\uDC81\uDC82\uDC86\uDC87\uDE45-\uDE47\uDE4B\uDE4D\uDE4E\uDEA3\uDEB4-\uDEB6]|\uD83E[\uDD26\uDD37-\uDD39\uDD3D\uDD3E\uDDB8\uDDB9\uDDCD-\uDDCF\uDDD6-\uDDDD])(?:\uD83C[\uDFFB-\uDFFF])|(?:\u26F9|\uD83C[\uDFCB\uDFCC]|\uD83D\uDD75)(?:\uD83C[\uDFFB-\uDFFF])|(?:[\u261D\u270A-\u270D]|\uD83C[\uDF85\uDFC2\uDFC7]|\uD83D[\uDC42\uDC43\uDC46-\uDC50\uDC66\uDC67\uDC6B-\uDC6D\uDC70\uDC72\uDC74-\uDC76\uDC78\uDC7C\uDC83\uDC85\uDCAA\uDD74\uDD7A\uDD90\uDD95\uDD96\uDE4C\uDE4F\uDEC0\uDECC]|\uD83E[\uDD0F\uDD18-\uDD1C\uDD1E\uDD1F\uDD30-\uDD36\uDDB5\uDDB6\uDDBB\uDDD2-\uDDD5])(?:\uD83C[\uDFFB-\uDFFF])|(?:[\u231A\u231B\u23E9-\u23EC\u23F0\u23F3\u25FD\u25FE\u2614\u2615\u2648-\u2653\u267F\u2693\u26A1\u26AA\u26AB\u26BD\u26BE\u26C4\u26C5\u26CE\u26D4\u26EA\u26F2\u26F3\u26F5\u26FA\u26FD\u2705\u270A\u270B\u2728\u274C\u274E\u2753-\u2755\u2757\u2795-\u2797\u27B0\u27BF\u2B1B\u2B1C\u2B50\u2B55]|\uD83C[\uDC04\uDCCF\uDD8E\uDD91-\uDD9A\uDDE6-\uDDFF\uDE01\uDE1A\uDE2F\uDE32-\uDE36\uDE38-\uDE3A\uDE50\uDE51\uDF00-\uDF20\uDF2D-\uDF35\uDF37-\uDF7C\uDF7E-\uDF93\uDFA0-\uDFCA\uDFCF-\uDFD3\uDFE0-\uDFF0\uDFF4\uDFF8-\uDFFF]|\uD83D[\uDC00-\uDC3E\uDC40\uDC42-\uDCFC\uDCFF-\uDD3D\uDD4B-\uDD4E\uDD50-\uDD67\uDD7A\uDD95\uDD96\uDDA4\uDDFB-\uDE4F\uDE80-\uDEC5\uDECC\uDED0-\uDED2\uDED5\uDEEB\uDEEC\uDEF4-\uDEFA\uDFE0-\uDFEB]|\uD83E[\uDD0D-\uDD3A\uDD3C-\uDD45\uDD47-\uDD71\uDD73-\uDD76\uDD7A-\uDDA2\uDDA5-\uDDAA\uDDAE-\uDDCA\uDDCD-\uDDFF\uDE70-\uDE73\uDE78-\uDE7A\uDE80-\uDE82\uDE90-\uDE95])|(?:[#\*0-9\xA9\xAE\u203C\u2049\u2122\u2139\u2194-\u2199\u21A9\u21AA\u231A\u231B\u2328\u23CF\u23E9-\u23F3\u23F8-\u23FA\u24C2\u25AA\u25AB\u25B6\u25C0\u25FB-\u25FE\u2600-\u2604\u260E\u2611\u2614\u2615\u2618\u261D\u2620\u2622\u2623\u2626\u262A\u262E\u262F\u2638-\u263A\u2640\u2642\u2648-\u2653\u265F\u2660\u2663\u2665\u2666\u2668\u267B\u267E\u267F\u2692-\u2697\u2699\u269B\u269C\u26A0\u26A1\u26AA\u26AB\u26B0\u26B1\u26BD\u26BE\u26C4\u26C5\u26C8\u26CE\u26CF\u26D1\u26D3\u26D4\u26E9\u26EA\u26F0-\u26F5\u26F7-\u26FA\u26FD\u2702\u2705\u2708-\u270D\u270F\u2712\u2714\u2716\u271D\u2721\u2728\u2733\u2734\u2744\u2747\u274C\u274E\u2753-\u2755\u2757\u2763\u2764\u2795-\u2797\u27A1\u27B0\u27BF\u2934\u2935\u2B05-\u2B07\u2B1B\u2B1C\u2B50\u2B55\u3030\u303D\u3297\u3299]|\uD83C[\uDC04\uDCCF\uDD70\uDD71\uDD7E\uDD7F\uDD8E\uDD91-\uDD9A\uDDE6-\uDDFF\uDE01\uDE02\uDE1A\uDE2F\uDE32-\uDE3A\uDE50\uDE51\uDF00-\uDF21\uDF24-\uDF93\uDF96\uDF97\uDF99-\uDF9B\uDF9E-\uDFF0\uDFF3-\uDFF5\uDFF7-\uDFFF]|\uD83D[\uDC00-\uDCFD\uDCFF-\uDD3D\uDD49-\uDD4E\uDD50-\uDD67\uDD6F\uDD70\uDD73-\uDD7A\uDD87\uDD8A-\uDD8D\uDD90\uDD95\uDD96\uDDA4\uDDA5\uDDA8\uDDB1\uDDB2\uDDBC\uDDC2-\uDDC4\uDDD1-\uDDD3\uDDDC-\uDDDE\uDDE1\uDDE3\uDDE8\uDDEF\uDDF3\uDDFA-\uDE4F\uDE80-\uDEC5\uDECB-\uDED2\uDED5\uDEE0-\uDEE5\uDEE9\uDEEB\uDEEC\uDEF0\uDEF3-\uDEFA\uDFE0-\uDFEB]|\uD83E[\uDD0D-\uDD3A\uDD3C-\uDD45\uDD47-\uDD71\uDD73-\uDD76\uDD7A-\uDDA2\uDDA5-\uDDAA\uDDAE-\uDDCA\uDDCD-\uDDFF\uDE70-\uDE73\uDE78-\uDE7A\uDE80-\uDE82\uDE90-\uDE95])\uFE0F|(?:[\u261D\u26F9\u270A-\u270D]|\uD83C[\uDF85\uDFC2-\uDFC4\uDFC7\uDFCA-\uDFCC]|\uD83D[\uDC42\uDC43\uDC46-\uDC50\uDC66-\uDC78\uDC7C\uDC81-\uDC83\uDC85-\uDC87\uDC8F\uDC91\uDCAA\uDD74\uDD75\uDD7A\uDD90\uDD95\uDD96\uDE45-\uDE47\uDE4B-\uDE4F\uDEA3\uDEB4-\uDEB6\uDEC0\uDECC]|\uD83E[\uDD0F\uDD18-\uDD1F\uDD26\uDD30-\uDD39\uDD3C-\uDD3E\uDDB5\uDDB6\uDDB8\uDDB9\uDDBB\uDDCD-\uDDCF\uDDD1-\uDDDD])/g;
};

return module.exports})();
modules["is-fullwidth-code-point"]=(()=>{let module={exports:{}};
/* eslint-disable yoda */
'use strict';

const isFullwidthCodePoint = codePoint => {
	if (Number.isNaN(codePoint)) {
		return false;
	}

	// Code points are derived from:
	// http://www.unix.org/Public/UNIDATA/EastAsianWidth.txt
	if (
		codePoint >= 0x1100 && (
			codePoint <= 0x115F || // Hangul Jamo
			codePoint === 0x2329 || // LEFT-POINTING ANGLE BRACKET
			codePoint === 0x232A || // RIGHT-POINTING ANGLE BRACKET
			// CJK Radicals Supplement .. Enclosed CJK Letters and Months
			(0x2E80 <= codePoint && codePoint <= 0x3247 && codePoint !== 0x303F) ||
			// Enclosed CJK Letters and Months .. CJK Unified Ideographs Extension A
			(0x3250 <= codePoint && codePoint <= 0x4DBF) ||
			// CJK Unified Ideographs .. Yi Radicals
			(0x4E00 <= codePoint && codePoint <= 0xA4C6) ||
			// Hangul Jamo Extended-A
			(0xA960 <= codePoint && codePoint <= 0xA97C) ||
			// Hangul Syllables
			(0xAC00 <= codePoint && codePoint <= 0xD7A3) ||
			// CJK Compatibility Ideographs
			(0xF900 <= codePoint && codePoint <= 0xFAFF) ||
			// Vertical Forms
			(0xFE10 <= codePoint && codePoint <= 0xFE19) ||
			// CJK Compatibility Forms .. Small Form Variants
			(0xFE30 <= codePoint && codePoint <= 0xFE6B) ||
			// Halfwidth and Fullwidth Forms
			(0xFF01 <= codePoint && codePoint <= 0xFF60) ||
			(0xFFE0 <= codePoint && codePoint <= 0xFFE6) ||
			// Kana Supplement
			(0x1B000 <= codePoint && codePoint <= 0x1B001) ||
			// Enclosed Ideographic Supplement
			(0x1F200 <= codePoint && codePoint <= 0x1F251) ||
			// CJK Unified Ideographs Extension B .. Tertiary Ideographic Plane
			(0x20000 <= codePoint && codePoint <= 0x3FFFD)
		)
	) {
		return true;
	}

	return false;
};

module.exports = isFullwidthCodePoint;
module.exports.default = isFullwidthCodePoint;

return module.exports})();
modules["string-width"]=(()=>{let module={exports:{}};
'use strict';
const stripAnsi = require('strip-ansi');
const isFullwidthCodePoint = require('is-fullwidth-code-point');
const emojiRegex = require('emoji-regex');

const stringWidth = string => {
	if (typeof string !== 'string' || string.length === 0) {
		return 0;
	}

	string = stripAnsi(string);

	if (string.length === 0) {
		return 0;
	}

	string = string.replace(emojiRegex(), '  ');

	let width = 0;

	for (let i = 0; i < string.length; i++) {
		const code = string.codePointAt(i);

		// Ignore control characters
		if (code <= 0x1F || (code >= 0x7F && code <= 0x9F)) {
			continue;
		}

		// Ignore combining characters
		if (code >= 0x300 && code <= 0x36F) {
			continue;
		}

		// Surrogates
		if (code > 0xFFFF) {
			i++;
		}

		width += isFullwidthCodePoint(code) ? 2 : 1;
	}

	return width;
};

module.exports = stringWidth;
// TODO: remove this in the next major version
module.exports.default = stringWidth;

return module.exports})();
const md=markdownit(),width=modules["string-width"],emoji=modules["emoji-regex"];

return {md,width,emoji};
}
})();

// Coordinates are UTF-16, end exclusive. No text copied into the map.
const DiaryV5Bridge=(()=>{
  const valid=(v,n)=>Number.isSafeInteger(v)&&v>=0&&v<=n;
  function check(ok){if(!ok)throw Error('V5 coordinate mismatch')}
  function resolve(map,start,end){
    check(valid(start,end)&&valid(end,map.length));
    const out=[];
    for(const s of map.runs){
      const a=Math.max(start,s.start),b=Math.min(end,s.end);
      if(a>=b)continue;
      const span={start:a,end:b,type:s.type};
      if(s.type==='source'){
        span.part=s.part;
        span.sourceStart=s.sourceStart+a-s.start;
        span.sourceEnd=span.sourceStart+b-a;
      }
      out.push(span);
    }
    return out;
  }
  function coordinates(parts,projection,body,prepared,edits){
    const spans=projection?.spans??[{start:0,end:body.length,sourceStart:0,sourceEnd:body.length}];
    check(parts.length===spans.length&&parts.length>0);
    let map={length:body.length,runs:[]},pos=0;
    for(const [part,r] of spans.entries()){
      const {start,end,sourceStart,sourceEnd}=r,t=parts[part].text;
      check(valid(pos,start)&&valid(start,end)&&valid(end,body.length)&&valid(sourceStart,sourceEnd)&&valid(sourceEnd,t.length));
      check(body.slice(start,end)===t.slice(sourceStart,sourceEnd));
      if(start>pos)map.runs.push({start:pos,end:start,type:'separator'});
      if(end>start)map.runs.push({start,end,part,sourceStart,sourceEnd,type:'source'});
      pos=end;
    }
    check(pos===body.length&&spans[0].start===0);
    for(const {i,j,width} of edits){
      check(valid(i,j)&&valid(j,map.length)&&valid(width,1));
      const delta=i+width-j,runs=resolve(map,0,i);
      if(width)runs.push({start:i,end:i+width,type:'insert'});
      for(const r of resolve(map,j,map.length))runs.push({...r,start:r.start+delta,end:r.end+delta});
      map={runs,length:map.length+delta};
    }
    check(map.length===prepared.length);
    for(const r of map.runs){
      const text=prepared.slice(r.start,r.end);
      check(r.type==='source'?text===parts[r.part].text.slice(r.sourceStart,r.sourceEnd):/^\s+$/.test(text));
    }
    return map;
  }
  function inspect(item){
    const {source,projection,body}=item;
    if(source.link?.provisional||['pending','error'].includes(item.analysis?.kind))return {status:'skip'};
    const parts=source.link?.parts?.length?source.link.parts:[source.response];
    if(body.length>65536)return {status:'limit'};
    const {input,edits}=prepareReading(bodyInput(parts,projection,body),projection);
    const map=coordinates(parts,projection,body,input.text,edits);
    const result=DiaryTypeset.structure(input.text);
    for(const r of result.rows){
      check(valid(r.x,map.length)&&valid(r.x+r.length+r.breakLength,map.length));
      for(const a of r.a)check(valid(a.p,a.e)&&valid(a.e,r.length));
    }
    for(const rel of result.rels)for(const a of [...rel.A,...rel.B]){
      check(valid(a.i,result.rows.length-1)&&valid(a.p,a.e)&&valid(a.e,result.rows[a.i].length));
    }
    return {status:'ok',map,result,prepared:input.text};
  }
  const cache=new WeakMap();
  function observe(item){
    item=item.responseUnit||item;
    try {
      if(cache.has(item))return cache.get(item);
      let v;
      try { v=inspect(item) } catch { v={status:'error'} }
      cache.set(item,v);
      return v;
    }catch{return {status:'error'}}
  }
  return Object.freeze({observe,resolve,coordinates,peek:item=>cache.get(item)});
})();



  // Diagnostic copy only. Inspect 'comparison' locally at the marked line.
  const enableV5Comparison=true;
  let pendingV5=0;
  function queueV5(item){
    if(!enableV5Comparison)return;
    clearTimeout(pendingV5);
    pendingV5=setTimeout(()=>{
      if(!reader.open||session?.units?.[session.index]!==item)return;
      const comparison=DiaryV5Bridge.observe(item);
      if(v5Visible() && v5Slot?.item===item) v5Slot.render(comparison);
      return comparison.status; // V5_BREAKPOINT
    },100);
  }

// 4-5. Index the exact V5 input. Keep every range half-open and in UTF-16.
const DiarySplit=(()=>{
  const cache=new WeakMap();
  const doc=/(?:일기(?:장)?|일지|다이어리|diary|journal|logbook)\s*(?:[①-⑳\d]+|제?\s*\d+\s*편)?\s*$/iu;
  const continued=/(?:^\s*계속|이어쓰기|이어짐|이어서|\(\s*계속\s*\)|continued|continuation)/iu;
  const field=/^(?:작성자|기록자|글쓴이|저자|writer|author|by)(?:\s*[:：]\s*|\s+)(.{1,44})$/iu;
  const date=/^(?:(?:\d{2,4}\s*[./-]\s*)?\d{1,2}\s*[./-]\s*\d{1,2}\.?|(?:\d{2,4}년\s*)?\d{1,2}월\s*\d{1,2}일)(?:\s*(?:\([월화수목금토일]요일?\)|[월화수목금토일]요일|[월화수목금토일]|맑음|흐림|밤|아침|저녁|비))?$/u;
  const rule=/^[\s*_═━─=\-·•✦✧]{3,}$/u;
  const endMark=/^(?:일기|기록|일지|다이어리)\s*(?:끝|종료)[.!。]?$/u;
  const outside=/^(?:장면 전환|일기 밖|대화 재개|해설|상황 설명|이후 상황|독자 질의응답|독자 Q&A|꿀팁|tip)\s*(?:[:：]|$)/iu;
  const scene=/^(?:그는|그녀는|그가|그녀가|[가-힣]{2,8}(?:은|는|이|가))\s.{0,75}(?:일기장|다이어리|노트|수첩|펜|책장|공책|페이지|서랍|책상).{0,36}(?:닫|덮|놓|열|접|펼|꺼|건네|건넸|넣|내려|집어|밀어|넘|폈|시작|돌려).{0,25}다[.。]$/u;
    const clean=s=>s.trim().replace(/^[\x60~#>*_\s\[【「📓📖📝💡🖋️✧☆♡▣]+|[\s\]*_】」✧☆♡]+$/gu,'').replace(/\*{2}/g,'').trim();
  const add=(xs,s)=>{if(s&&!xs.includes(s))xs.push(s)};
  function merge(list){
    const result=[];
    for(const r of list.filter(r=>r.end>r.start).sort((a,b)=>a.start-b.start)){
      const last=result.at(-1);
      if(last&&r.start<=last.end)last.end=Math.max(r.end,last.end);
      else result.push({...r});
    }
    return result;
  }
  // 4-4 stores pre-repair positions. Reapply its actual edits; never infer offsets from repeated text.
  function project(ranges,edits){
    return ranges.map(({start,end})=>{
      for(const {i,j,width} of edits){
        const move=x=>x<=i?x:x>=j?x+width-(j-i):i;
        start=move(start);end=move(end);
      }
      return {start,end};
    }).filter(s=>s.start<s.end);
  }
  function compute(item,view){
    if(view?.status!=='ok')return {state:view?.status||'error',entries:[]};
    const {source,analysis,body,projection}=item;
    const parts=source.link?.parts?.length?source.link.parts:[source.response];
    if(analysis.kind!=='diary'||!analysis.sections?.length)return {state:'unclassified',entries:[]};
    const {prepared:text,map,result}=view;
    const {input,edits}=prepareReading(bodyInput(parts,projection,body),projection);
    if(input.text!==text)throw Error('input');
    const notes=[],prior=analysis.sections.map(s=>({
      pieces:project(s.spans,edits),labels:project(s.labels.flatMap(l=>l.ranges),edits)
    }));
    let kept=merge(prior.flatMap(s=>[...s.pieces,...s.labels]));
    const rows=result.rows.map(r=>{
      const raw=text.slice(r.x,r.x+r.length),v=clean(raw);
      const fence=r.k.includes('코드 경계')&&/^\s*\x60{3,}/.test(raw),divider=r.k.includes('구분선')||rule.test(raw.trim());
      const isDate=date.test(v)&&r.k.some(k=>['숫자 서식','괄호쌍','일반 문자열','강조 기호','마크다운'].includes(k));
      const title=doc.test(v)&&v.length<=54&&!continued.test(v)&&!endMark.test(v)&&
        !/^(?:[-+]\s|\d+[.)]\s|>\s*(?!#))/.test(raw.trim()) &&
        (fence||/^(?:#{1,6} |[*]{2}|\[|【|📓|📝)/u.test(raw.trim())||/의\s*(?:일기|일지|다이어리)|^(?:[가-힣]{0,5}일기|diary|journal|다이어리)$/iu.test(v));
      return {...r,raw,v,fence,divider,isDate,title,author:field.test(v)&&!r.k.includes('칸'),
        start:r.x,end:r.x+r.length};
    });
    const inRows=(a,b)=>text.slice(a,b);
    const first=kept[0].start,last=kept.at(-1).end;
    // A long run of waves inside a journal can be a drawing. Recover only the
    // symbols themselves when the Markdown pass consumed them as fence syntax.
    kept=merge([...kept,...rows.filter(r=>r.start>=first&&r.end<=last&&/^\s*~{6,}\s*$/.test(r.raw))
      .map(({start,end})=>({start,end}))]);
    const lineAt=x=>rows.find(r=>r.end>=x)||rows.at(-1);
    const blocks=new Set(),anchors=[],hints=[];
    const nearCut=x=>input.cuts.some(c=>x>=c&&x-c<=4&&!text.slice(c,x).trim());
    // A translation, sketch or quotation across an apparent boundary is counter-evidence.
    for(const g of result.rels)if(['대응 후보','그림','여러 줄 괄호','여러 줄 인용','이어짐 후보'].includes(g.k))
      for(let j=g.i+1;j<=g.j;j++)blocks.add(j);
    const visible=r=>r.end>first&&r.start<last;
    const candidates=rows.filter(r=>visible(r)&&r.v&&!r.divider);
    const hasProse=(a,b)=>/[\p{L}]{2}/u.test(inRows(a,b).replace(/^[ \t]*(?:\x60{3,}|~{3,}).*$/gm,''));
    const prompt=source.request.text||'';
    const requested=/(?:각각|두\s*편|여러\s*편|비교|과거.{0,25}(?:현재|오늘)|[2-9]\s*편|한 편씩)/u.test(prompt);
    function accept(set,why){
      const lines=set.filter((r,i)=>!i||hasProse(set[i-1].end,r.start));
      if(lines.length<2||lines.length!==set.length||!hasProse(lines.at(-1).end,last))return false;
      if(lines.slice(1).some(r=>blocks.has(r.i)||continued.test(r.raw)||
        nearCut(r.start)&&!r.author&&!r.title)){
        add(notes,'이어쓰기 또는 행 사이 관계와 경계가 겹쳐 분리를 보류했습니다.');return false;
      }
      for(const r of lines)anchors.push({at:r.start,row:r,why});return true;
    }
    // Strong document boundaries previously detected by the body engine.
    if(prior.length>1){
      const starts=prior.map(s=>lineAt(Math.min(s.pieces[0].start,s.labels[0]?.start??Infinity)));
      const distinctHeaders=starts.every(r=>r.title||rows[r.i+1]?.divider||r.k.includes('괄호쌍'));
      const corroborated=starts.every((r,i)=>{
        const end=starts[i+1]?.start??last;
        return rows.slice(r.i,r.i+14).some(x=>x.start<end&&(x.author||x.isDate||x.divider||x.title))||
          result.rels.some(g=>g.k==='대응 후보'&&g.i>=r.i&&rows[g.i].start<end);
      });
      if((distinctHeaders||corroborated||requested)&&!starts.slice(1).some(r=>continued.test(r.raw))){
        const why=['기존 본문 판별에서 독립 구간 '+prior.length+'개'];
        if(distinctHeaders)why.push('문서 표지나 틀이 각 구간에서 다시 시작');
        if(corroborated)why.push('V5 행 구조와 표제·날짜·구분선·대응 관계 대조');
        if(requested)why.push('요청에 복수 작성 단서');
        accept(starts,why);
      }
      if(!anchors.length)add(notes,'기존 본문 후보 사이의 독립성이 불명확해 한 편으로 유지했습니다.');
    }
    const headings=candidates.filter(r=>r.title&&!r.k.includes('그림 옆 글'));
    const authors=candidates.filter(r=>r.author);
    const days=candidates.filter(r=>r.isDate&&!r.k.includes('칸'));
    const separated=r=>rows.slice(Math.max(0,r.i-3),r.i).some(x=>x.divider||endMark.test(x.v)||scene.test(x.v));
    const hasHeader=(r,pred)=>rows.slice(r.i+1,r.i+6).some(x=>pred(x)&&x.raw.trim());
    if(!anchors.length&&headings.length>1){
      const named=headings.every(r=>/의\s*(?:일기|일지|다이어리)/u.test(r.v)||r.fence);
      const framed=headings.every(r=>hasHeader(r,x=>x.isDate||x.author));
      const repeated=new Set(headings.map(r=>r.v)).size===1;
      if((named&&!repeated)||framed||headings.slice(1).every(separated)||requested)
        accept(headings,['독립 일기 표제 반복',named?'인물 또는 문서 라벨':framed?'표제 다음에 날짜·작성자 반복':'문서 전환 단서','각 표제 아래 별도 내용']);
      else hints.push('일기 표제');
    }
    if(!anchors.length&&authors.length>=2){
      const named=authors.every(r=>r.k.includes('작성자 후보')||r.k.includes('항목과 값'));
      if(named||authors.every(r=>hasHeader(r,x=>x.isDate))||requested)
        accept(authors,['작성자 항목이 새 문단에서 반복','각 항목 뒤 별도 본문',named?'V5 작성자·항목 구조':'날짜 또는 요청과 일치']);
      else hints.push('작성자');
    }
    if(!anchors.length&&days.length>=2){
      const dates=new Set(days.map(r=>r.v));
      const styled=days.every(r=>/^\s*(?:#{1,6}\s|\*\*|\[|【|📅)/u.test(r.raw));
      const compare=/(?:\bvs\.?\b|비교|과거.{0,20}(?:오늘|현재)|예전.{0,20}지금)/iu.test(prompt+'\n'+text.slice(0,100));
      const dated=days.every(r=>hasHeader(r,x=>x.author||/^(?:날씨|기분|장소)\s*[:：]/u.test(x.v)));
      const closed=days.slice(1).every(separated);
      const full=days.every(r=>/^\d{4}(?:년|\s*[.\-/])/.test(r.v));
      const separateParagraphs=days.slice(1).every(r=>!rows[r.i-1]?.raw.trim());
      if(dates.size>=2&&(dated||styled&&(closed||compare||requested)||compare&&closed||
        full&&styled&&separateParagraphs&&days.length===2&&!authors.length&&
        days.every(r=>hasHeader(r,x=>/^(?:오늘|어제|아침|새벽|저녁|나는|날씨|기분)/u.test(x.v)))))
        accept(days,['서로 다른 날짜가 독립 행에서 반복',compare?'시점 비교 표제 또는 요청':dated?'날짜마다 기록 항목 반복':closed?'날짜 사이에 문서 구분선':requested?'복수 요청과 날짜 표지':'새 문단과 기록 시작 문구']);
      else hints.push('날짜');
      if(anchors.length&&!compare&&!requested&&!dated)add(notes,'날짜 중심의 분리입니다. 한 글 안의 연표인지 확인하세요.');
    }
    if(!anchors.length){
      if(hints.length)add(notes,hints.join('·')+' 단서가 반복되지만 내부 소제목·회고일 수 있어 분리하지 않았습니다.');
      if(requested)add(notes,'복수 요청처럼 보이나 독립된 시작점을 확인하지 못했습니다.');

    }

    // Keep detected titles in the extract; structural code fences stay in the raw view.
    const removals=[];
    function omit(a,b,why){if(b>a)removals.push({start:a,end:b,why})}
    function cutRow(r,why){omit(r.start,r.end+r.breakLength,why)}
    const starts=anchors.length?anchors:[{at:first,row:lineAt(first),why:['기존 본문 유지','추가로 확정할 수 있는 독립 경계 없음']}];
    const bounds=starts.map((x,i)=>i?x.at:first);
    const fences=rows.filter(r=>r.fence&&visible(r));
    if(fences.length===2&&starts.length===1){
      const [open,close]=fences;
      const pre=text.slice(first,open.start).trim(),post=text.slice(close.end,last).trim();
      const head=text.slice(open.end,Math.min(open.end+380,close.start));
      if(/(?:[═─━=]{6})/.test(head)&&/(?:diary|journal|logbook|flight log|property of|일기|일지)/iu.test(head)){
        if(/^\*[^\n]+\*$/u.test(pre)&&/(?:그는|그녀는|[가-힣]{2,}은|[가-힣]{2,}는)/u.test(pre))omit(first,open.start,'기록 앞 장면');
        if(/^\*.*\*$/su.test(post)&&/(?:일기장|다이어리|펜촉|만년필|마지막 획)/u.test(post)&&
          !/(?:추신|서명|번역|낙서|P\.S\.)/iu.test(post))omit(close.end,last,'기록 뒤 장면');
      }
    }
    // Only remove independently recognizable exterior passages, never all prose between two dates.
    for(let j=0;j<starts.length;j++){
      const stop=bounds[j+1]??last;
      const region=rows.filter(r=>r.end>bounds[j]&&r.start<stop&&r.raw.trim());
      if(region.filter(r=>/^\s*\[\d{4}(?:[.\-/]|\s+[봄여가겨])/.test(r.raw)).length>=2)
        add(notes,'한 문서 안의 연대별 소제목을 유지했습니다. 날짜별로 독립된 글인지 확인하세요.');
      let n=region.length-1;
      if(j<starts.length-1)while(n>0&&/^(?:-{3,}|\*{3,}|_{3,})$/.test(region[n].raw.trim()))
        cutRow(region[n--],'일기 사이 구분선');
      const lead=region.findIndex(r=>r.title||r.author||r.isDate);
      if(j===0&&lead>0&&region.slice(0,lead).every(r=>scene.test(r.v)||r.divider||r.fence))
        omit(bounds[0],region[lead].start,'도입 장면');
      const stopAt=region.findIndex((r,k)=>k>0&&!r.k.includes('블록 내부')&&
        (outside.test(r.v)||endMark.test(r.v)));
      if(stopAt>0){
        const r=region[stopAt],tail=region.slice(stopAt+1);
        if(!tail.some(x=>/^(?:추신|서명|P\.?\s*S\.?\s*[:.]|번역|덧붙임)/iu.test(x.v)||x.title))
          omit(endMark.test(r.v)?r.end:r.start,stop,endMark.test(r.v)?'명시된 일기 끝 이후':'외부 해설·안내');
      }
      while(n>0){
        const r=region[n];
        if(r.fence&&!r.v){n--;continue}
        const quote=/^["“「].+["”」]$/u.test(r.raw.trim());
        if(!r.k.includes('블록 내부')&&(scene.test(r.v)||
           quote&&j+1<starts.length&&scene.test(region[n-1]?.v||''))){
          cutRow(r,'일기 밖 장면·대화');n--;continue;
        }
        break;
      }
    }
    // Quoted diary preceded by a status bar and an image; avoid swallowing the following chat.
    const quoted=rows.find(r=>/^\s*>\s*#{1,5}\s/u.test(r.raw)&&r.k.includes('인용')&&
      /[📓📝]|일기|diary/iu.test(r.raw));
    if(quoted&&starts.length===1&&rows.slice(0,quoted.i).some(r=>r.k.includes('이미지 문법'))){
      omit(0,quoted.start,'상태 표시와 이미지');
      const after=rows.find(r=>r.i>quoted.i+2&&r.divider&&/^\s*>\s*(?:💭|💬|【)/u.test(rows[r.i+1]?.raw||rows[r.i+2]?.raw||''));
      if(after)omit(after.start,text.length,'일기 뒤 대화');
    }
    // A preserved Markdown title can be a fence label; keep the text without the ticks.
    for(const r of rows)if(r.fence){
      const m=r.raw.match(/^\s*(?:\x60{3,}|~{3,})\s*/);
      if(m)omit(r.start,r.title?r.start+m[0].length:r.end,'코드 경계');
    }
    const remove=merge(removals),filtered=[];
    for(const keptRange of kept){
      let at=keptRange.start;
      for(const cut of remove){
        if(cut.end<=at||cut.start>=keptRange.end)continue;
        if(at<cut.start)filtered.push({start:at,end:cut.start});
        at=cut.end;
      }
      if(at<keptRange.end)filtered.push({start:at,end:keptRange.end});
    }
    const entries=[];
    for(const [j,lo] of bounds.entries()){
      const hi=bounds[j+1]??last;
      const ranges=filtered.map(r=>({start:Math.max(lo,r.start),end:Math.min(hi,r.end)})).filter(r=>r.start<r.end);
      const spans=[],sources=[];
      let bodyText='';
      for(const r of ranges){
        let str=text.slice(r.start,r.end);
        if(!str.trim())continue;
        const l=str.match(/^[\r\n]*/)[0].length;
        const z=str.match(/[\r\n]*$/)[0].length;
        const start=r.start+l,end=r.end-z;
        if(bodyText)bodyText+='\n';
        const offset=bodyText.length;
        bodyText+=text.slice(start,end);
        spans.push({start,end,offset});
        for(const seg of DiaryV5Bridge.resolve(map,start,end)){
          if(seg.type!=='source')continue;
          const p=parts[seg.part];
          if(p.text.slice(seg.sourceStart,seg.sourceEnd)!==text.slice(seg.start,seg.end))throw Error('coordinates');
          sources.push({index:seg.part,messageId:p.id,number:p.number,start:seg.sourceStart,end:seg.sourceEnd,
            offset:offset+seg.start-start});
        }
      }
      if(!bodyText.trim()||!sources.length)continue;
      const a=spans[0].start,b=spans.at(-1).end;
      const why=[...starts[j].why];
      if(starts[j].row.isDate)add(why,'날짜 행으로 구획');
      if(starts[j].row.k.includes('마크다운'))add(why,'V5 마크다운 표제');
      if(new Set(sources.map(x=>x.index)).size>1)add(why,'후속 조각을 같은 편에 유지');
      entries.push({requestId:source.request.id,responseId:source.response.id,order:j+1,
        origin:{requestText:source.request.text,requestNumber:source.request.number,method:source.method,
          responseNumber:source.response.number,parts:parts.map(p=>({id:p.id,number:p.number})),
          edges:source.link?.edges||[],inputs:source.inputs||[]},
        start:a,end:b,firstLine:lineAt(a).i+1,lastLine:lineAt(b-1).i+1,spans,sources,body:bodyText,why,
        labels:prior.flatMap(p=>p.labels).filter(r=>r.start<b&&r.end>a).map(r=>text.slice(r.start,r.end))});
    }
    if(entries.length!==bounds.length)throw Error('empty split');
    const excluded=[];
    for(const [index,part] of parts.entries()){
      let cursor=0;
      const skip=end=>{
        if(end>cursor)excluded.push({index,number:part.number,start:cursor,end});
      };
      for(const e of entries)for(const r of e.sources)if(r.index===index){
        if(r.start<cursor||r.end>part.text.length)throw Error('overlap');
        skip(r.start);cursor=r.end;
      }
      skip(part.text.length);
    }

    // A review flag is a fallback confidence level, not a finding of lost text.
    if(!anchors.length&&analysis.review&&!headings.length&&!days.length&&!authors.length){
      const missing=excluded.some(r=>parts[r.index].text.slice(r.start,r.end)
        .replace(/^[ \t]*(?:\x60{3,}|~{3,})(?:text|info|markdown)?[ \t]*$/gim,'')
        .replace(/^[ \t]*\[(?:\/\/| )?\]\s*(?::\s*#|[(]#).*$/gm,'').trim());
      const bodyLines=entries[0].body.split(/\r?\n/);
      const banner=l=>l.length<200&&/(?:['’]s\s+(?:(?:flight|private|personal|classified|secret|top|confidential|conquest|&)\s+)*(?:log(?:book)?|journal|diary|property|black box)\b|\b(?:log(?:book)?|journal|diary|property of)\s*[:|–—-]\s*[a-z]|\bproperty of\s+(?:lt\.?\s*)?[a-z]|의\s*(?:일기장?|다이어리)\s*$)/iu.test(l);
      const banners=bodyLines.filter(banner);
      const risky=missing||requested||parts.length>1||entries.length!==1||hints.length||
        analysis.spans.length!==1||source.link?.uncertain||source.link?.provisional||
        bodyLines.filter(l=>/^\s*(?:서명|signed|author|작성자)\s*[:|]/i.test(l)).length>1;
      if(risky||banners.length!==1||!bodyLines.slice(0,7).some(banner)){
        add(notes,missing?'본문 밖에 남은 글이 있습니다. 제외 구간에서 일기 내용이 빠졌는지 확인하세요.':
          '편을 나눌 단서가 불분명해 한 편으로 유지했습니다. 여러 기록이 이어졌는지 확인하세요.');
      }
    }


    if(analysis.count!==entries.length&&analysis.count>1)add(notes,'기존 본문 후보 수와 달라 경계 대조가 필요합니다.');
    if(source.link?.uncertain||source.link?.candidates?.length)add(notes,'연결하지 않은 후속 조각이 있을 수 있습니다.');
    if(!anchors.length&&rows.some(r=>r.k.includes('작성자 후보'))&&rows.filter(r=>r.k.includes('작성자 후보')).length>1)
      add(notes,'여러 작성자 단서만으로는 분리하지 않습니다.');
    return {schema:1,state:notes.length?'review':'ready',entries,excluded,notes,
      removed:[...new Set(removals.filter(r=>kept.some(s=>r.start<s.end&&r.end>s.start)).map(r=>r.why))]};
  }
  function inspect(item,view){
    if(!cache.has(item)){
      try{cache.set(item,compute(item,view))}
      catch{cache.set(item,{state:'error',entries:[]})}
    }
    return cache.get(item);
  }
  return Object.freeze({inspect});
})();


  const readingCache=new WeakMap();
  function readingData(entry,key){
    const cached=readingCache.get(entry);
    if(cached?.command===key) return cached;
    const {link,response}=entry;
    const projection=DiarySeams.project(link);
    const original=link && !link.provisional && link.parts.length?link.parts.map(p=>p.text).join('\n'):response.text;
    const body=projection?.text??original;
    const analysis=diaryReading(entry,projection,body,key);
    const data={projection,original,body,analysis,command:key};
    readingCache.set(entry,data);
    return data;
  }
  function bodyReport(s){
    const cases=[];
    for(const e of [...(s.visible||[]),...(s.checks||[])]){
      const hit=e.inputs.map(f=>detect(f.text,keys,f.shortcut)).find(Boolean);
      const {analysis:a,body}=readingData(e,hit?.key||'요청');
      cases.push({request:e.request.number,kind:a.kind,mode:a.mode,count:a.count||0,
        inputLength:body.length,bodyLength:a.body?.length||0,changed:!!a.changed,review:!!a.review});
    }
    return {saved:true,total:cases.length,cases};
  }
  function sourceMessage(m) {
    const {id,number,role,turn,branch,group,time,text,complex}=m;
    const raw={};
    for(const k of ['content','message','text','parts','createdAt','parentTurnId','parentMessageId','replyToMessageId','turnId','continuationOf','branchId','messageGroupId','groupId','regenerated','isContinuallyGeneratable','status'])
      if(m.raw[k]!==undefined) raw[k]=m.raw[k];
    const layout=blockMap(text,m.raw);
    if(layout) raw.layout=layout;
    return {id,number,role,turn,branch,group,time,text,complex,raw};
  }
  function buildBook(current) {
    const records=current.results.map(u=>({
      request:sourceMessage(u.m), response:u.pair?sourceMessage(u.pair.a):null,
      path:u.path||null,inputs:u.fields.map(({path,text,shortcut})=>({path,text,shortcut})),
      method:u.pair?.method||'', reason:u.reason, state:'active',link:u.link||null,firstOptions:u.firstOptions||[]
    }));
    return {schema:1,id:current.id,completedAt:current.completedAt,complete:true,
      count:current.rows.length,pages:current.d.pages,continuation:current.d.continuation,livePath:current.d.livePath,records};
  }
  function mergeBook(old,snapshot,seen,picks=new Map()) {
    const {records,...meta}=snapshot;
    const prior=new Map((old?.entries||[]).map(e=>[e.request.id,e]));
    const delta={added:0,updated:0,unchanged:0,deleted:0,excluded:0,unlinked:0};
    const entries=[];
    for(const record of records) {
      const key=record.request.id, prev=prior.get(key);
      prior.delete(key);
      if(!prev || prev.state!=='active') delta.added++;
      else if(prev.request.text!==record.request.text || prev.response?.id!==record.response?.id ||
        prev.response?.text!==record.response?.text ||
        JSON.stringify(prev.response?.raw)!==JSON.stringify(record.response?.raw) ||
        JSON.stringify(prev.link)!==JSON.stringify(record.link) ||
        JSON.stringify(prev.firstOptions)!==JSON.stringify(record.firstOptions)) delta.updated++;
      else delta.unchanged++;
      if(!record.response) {
        delta.unlinked++;
        const last=prev?.response || prev?.lastResponse;
        if(last) {
          record.lastResponse=last;
          record.lastLink=prev?.response?prev.link:prev?.lastLink;
          if(!seen.has(last.id)) record.reason='응답 원본 삭제 또는 경로 이탈 여부 미확인 · '+record.reason;
        }
      }
      entries.push(record);
    }
    // 설정 제외와 삭제는 물리적으로 지우지 않는다. 재등장 시 같은 ID로 복원 가능하다.
    // 설정에서 빠진 요청도 같은 분기 판정을 거쳐 보관한다.
    const hidden=new Set([...prior.keys()].filter(id=>seen.get(id)?.role==='user'));
    const refreshed=new Map();
    if(hidden.size){
      const shadow={rows:[...seen.values()],offset:Math.max(0,(seen.values().next().value?.number||0)-seen.size),d:{complete:true},
        choices:new Map([...picks].map(([q,a])=>[seen.get(q),seen.get(a)]))};
      analyze(shadow,[],hidden);
      for(const r of buildBook(shadow).records)
        if(r.link?.path || prior.get(r.request.id)?.link?.path) refreshed.set(r.request.id,r);
    }
    const archivedStarts=[...prior.values()].flatMap(p=>{
      const ai=p.response||p.lastResponse;
      return seen.has(p.request.id) && ai && seen.has(ai.id)?[ai.id]:[];
    });
    const archivedLinks=archivedStarts.length?DiaryContinuation.batch([...seen.values()].reverse(),
      [...archivedStarts,...records.map(r=>r.response?.id||r.link?.parts[0]?.id).filter(Boolean)]):null;
    for(const prev of prior.values()) {
      const found=seen.get(prev.request.id);
      const state=found?'excluded':'deleted'; // Legacy tombstone means absent from this full snapshot only.
      if(prev.state!==state) delta[state]++;
      if(refreshed.has(prev.request.id)){
        const record=refreshed.get(prev.request.id);
        if(!record.response){
          record.lastResponse=prev.response||prev.lastResponse;
          record.lastLink=prev.response?prev.link:prev.lastLink;
        }
        entries.push({...record,state});
        continue;
      }
      const archived={...prev,state};
      if(found) {
        archived.request=sourceMessage(found);
        archived.inputs=inputs(found.raw);
        if(!prev.response && prev.link?.provisional) {
          archived.link=null;
          archived.firstOptions=[];
        }
        const priorAI=prev.response || prev.lastResponse;
        if(priorAI) {
          const latest=seen.get(priorAI.id);
          if(latest?.role==='ai') {
            archived.response=sourceMessage(latest);
            archived.link=packLink(archivedLinks.get(latest.id),seen);
            archived.firstOptions=[];
            delete archived.lastResponse;
          } else {
            archived.lastResponse=priorAI;
            archived.lastLink=prev.link||prev.lastLink;
            archived.link=null;
            archived.response=null;
          }
        }
      }
      entries.push(archived);
    }
    // Keep the IDs outside the current refresh window as well. A missing
    // request still follows the normal deleted / off-path visibility rule.
    if(old?.imported?.length)meta.imported=old.imported.slice();
    return {...meta,entries,delta,revision:(old?.revision||0)+1};
  }
  function eligible(current) {
    if(!current?.d.complete || current.busy) return false;
    const d=current.d;
    return !d.noId && !d.conflicts && !d.pending && !d.reversedTime && !d.empty &&
      !d.other && (!d.cursorPresent||d.partial) && !(d.screenKeys && !d.uniqueRows);
  }
/* Moabom Author Lab 0.2.0 | no I/O. One index per room and account. */
const DiaryAuthors = (() => {
'use strict';
const clean=s=>String(s??'').normalize('NFKC').replace(/[\u200B-\u200D\uFEFF]/g,'').replace(/[’‘]/g,"'").trim().replace(/[ \t]+/g,' ');
const key=s=>clean(s).toLowerCase().replace(/\s+/g,'');
const lines=s=>String(s??'').split(/\r?\n/).map(clean).filter(Boolean);
const nameOK=s=>s.length<=45 && /^(?:[\p{L}][\p{L}'’-]*\.?)(?: [\p{L}][\p{L}'’-]*\.?){0,3}$/u.test(s)
 && !/^(?:나|내|저|우리|나의|내가|오늘|어제|그|그녀|너|너희|두 사람|각각|모두|개인|관찰|오늘의|비밀|첫|어느|익명|미상|이름|인물|목록|사용자|유저|화자|대사|나레이션|내레이터|상태창|상태|기분|기타|달력|관계|감정|의상|시간|속마음|일기|일기장|다이어리|공동|육아|한국어|번역|번역 포함|한국어 번역 포함|한국어로|본문만|본문만 출력|지시|요약|작성자|작가|날짜|날씨|위치|장소|내용|독백|정보|캐릭터|제목|없음|교수|학생|남자|여자|npc|pc|ai|user|assistant|unknown|you|my|me|the|private|secret|log|dear|today|info|text|do not|to do|do not touch|keep out|status|top secret|diary|anonymous)$/i.test(s)
 && !/(?:^내 |^우리 |^너의 |^나의 |^그녀의 |^친구$|등장인물| 상태$|^상태$|에 |에서 |남은 |기대선 |앉은 |^그의 |담당|전문의|비뇨기|진행자| 의사$| 박사$|을 |를 |으신 |오신 |했을|이랑 |번역|출력|포함|없음|해줘|써줘|해 줘|일기|다이어리|상태창|남학생|여학생|직원|경비원|선생님|해주세요|작성해|본문만|상황|잠든|때문에|에 대한|에 관한|[가-힣]와 함께)/.test(s);
const splitNames=s=>s.split(/\s*(?:[,、&+·/]| 그리고 | 및 |와 |과 )\s*/).map(clean).filter(Boolean);
const trimLabel=s=>clean(s).replace(/^[^A-Za-z가-힣\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]+/u,'').replace(/[.!~\]】」》>★*✈️"“” )-]+$/gu,'').trim();

const period='(?:과거|옛날|예전|이전|그때|어제|오늘|현재|지금|미래|내일)';
const temporal=new RegExp('^('+period+'(?:의)?\\s+)?(.{1,38}?)의\\s*(?:'+period+'(?:의)?\\s*)?(?:일기장?|다이어리)');
const timeline=new RegExp('^('+period+'(?:의)?\\s+)?([가-힣A-Za-z. ]{1,32}?)의\\s*('+period+')?(?:의)?\\s*(?:일기장?|다이어리)\\s*(?:vs\\.?|와|과|및|/|↔|대)\\s*('+period+')(?:의)?\\s*(?:일기장?|다이어리)(?:\\s*비교)?[.!?]*$','i');
function timelineName(value){
  const m=trimLabel(value).match(timeline);
  if(!m||!(m[1]||m[3])||clean(m[1]||m[3]).replace(/의$/,'')===m[4])return '';
  const n=clean(m[2]);
  return nameOK(n)&&!/(?:의 |각각|비교|그리고| 및 |와 |과 )/.test(n)?n:'';
}
function requestTimeline(request,commands){
  const s=clean(String(request||'').split(/\[\s*\]\s*\(#|<!--|\n/)[0]).replace(/\(shortcut:[^:)\s]+:\/?([^)]+)\)/gi,'/$1');
  const cmd=s.match(/^[/!]([^\s]+)\s+/);
  if(cmd&&!commands.some(k=>key(k.replace(/^[/!]/,''))===key(cmd[1])))return '';
  return timelineName(cmd?s.slice(cmd[0].length):s);
}
// Never infer a shared writer from ordering or dates alone.
function applyComparisons(entries,room){
  const groups=new Map(),out=new Map();
  for(const e of entries){
    if(e.count!==2||e.requestId==null)continue;
    if(!groups.has(e.requestId))groups.set(e.requestId,[]);
    groups.get(e.requestId).push(e);
  }
  for(const pair of groups.values()){
    if(pair.length!==2||pair[0].request!==pair[1].request)continue;
    const first=pair[0],ask=requestTimeline(first.request,first.commands||[]);
    if(!ask)continue;
    const titles=[...lines(first.title),...lines(first.fence),...lines(first.text).slice(0,2)].map(timelineName).filter(Boolean);
    const name=titles[0];
    if(!name||!room.match(ask,name)||!room.resolve(name).name||titles.some(t=>key(t)!==key(name)))continue;
    if(pair.some(e=>evidence(e).some(v=>v.names.length!==1||!room.match(v.names[0],name))))continue;
    for(const e of pair)out.set(e,name);
  }
  return out;
}


function requestNames(request,commands=[]){
  const str=clean(String(request||'').split(/\[\s*\]\s*\(#|<!--/)[0].split('\n')[0])
    .replace(/\(shortcut:[^:)\s]+:([^)]+)\)/gi,'/$1');
  const when=requestTimeline(request,commands);if(when)return [when];
  const match=str.match(/(?:^|\s)[/!]([^\s(,!.?]+)/);
  if(!match){
    const natural=str.match(/^(.{1,32}?)의\s*(?:일기장?|다이어리)(?:를|를?\s|$)/);
    return natural&&splitNames(natural[1]).every(nameOK)?splitNames(natural[1]):[];
  }
  if( !/^(?:일기장?|다이어리|속마음일기|육아일기|다꾸일기)$/i.test(match[1])&&!commands.map(x=>x.replace(/^[/!]/,'')).includes(match[1]))return [];
  const rest=str.slice(match.index+match[0].length).trim();
  const possessive=rest.replace(/^.*잠든 사이 /,'').match(/(?:^|[!?.]\s*|잠든 사이 |날 밤 |쓰는 )([가-힣A-Za-z. ]{1,32}?)(?:\s+(?:소위|대위|중위|대령)님?)?의\s*(?:육아일기|일기장?|다이어리)/);
  if(possessive&&nameOK(possessive[1])&&!/각각|사이 |다툼|^그날|잠든|^처음|^아직/.test(possessive[1]))return splitNames(possessive[1]);
  let s=str.slice(match.index+match[0].length).trim().replace(/^\((?=[^)]*의 (?:일기|다이어리))/,'').split(/[([！!?。]/)[0].trim();
  s=s.split(/\s+각각(?:\s|$)/)[0].replace(/\s*(?:소위|대위|중위|대령|님|소위님|대위님)?의\s*(?:육아일기|일기장?|다이어리).*$/,'').replace(/[.]+$/,'').trim();
  if(!s || /[가-힣](?:가|이) .+(?:사이|후|때)|번역|출력|없이|서술|요청/.test(s))return [];
  if(/(?:다툼|[를을] |아직 |사이 |회상|현재 |만 출력|생각은|당시|첫날|^기타|오늘 |^(?:그|이|저) )/.test(s))return [];
  s=s.replace(/\s+(?:다이어리|일기)$/,'');
  return splitNames(s).filter(nameOK);
}

function forms(name){
  const parts=clean(name).split(' ');
  const forms=[];
  if(parts.length>=2){
    if(/^[a-z]{2,}$/i.test(parts[0]) && /^[a-z'-]{2,}$/i.test(parts.at(-1))){
      forms.push(parts[0],parts.at(-1),parts[0][0]+'. '+parts.at(-1));
      if(parts.length===3&&/^[a-z]\.$/i.test(parts[1]))forms.push(parts[0]+' '+parts[2]);
    } else if(/^[가-힣]+(?: [가-힣]+)+$/.test(name)){
      forms.push(parts[0]);if(parts.length===2&&parts[1].length>=2)forms.push(parts[1]);
    }
  }else if(/^[가-힣]{3}$/.test(name))forms.push(name.slice(1));
  return forms;
}
function aliasPairs(text){
  const pairs=[];
  for(const l of lines(text)){
    if(l.length>200)continue;
    const m=l.replace(/^[■●◆▶\s]+/,'').match(/^(?:이름\s*[:|]\s*)?([\p{L}.' -]{1,44}?)\s*[(\[|,·/]\s*(?:별명|별칭|코드명|콜사인|이명|alias|aka|call\s*sign|code\s*name)\s*[:=]?\s*["']?([\p{L}.' -]{1,30}?)(?:["')\]|,]|$)/iu);
    const bi=l.match(/^(?:이름\s*[:|]\s*)?([가-힣 ]{2,24})\s*\(([A-Za-z.' -]{2,36})\)\s*(?:[|:]|$)/);
    const pair=m||bi;
    if(pair&&nameOK(clean(pair[1]))&&nameOK(clean(pair[2])))pairs.push(pair.slice(1,3).map(clean));
  }
  return pairs;
}

function evidence(entry){

  const out=[];
  function put(kind,raw){
    if(kind==='title'||kind==='author'||kind==='signature'){
      const owner=clean(raw).match(/^([a-z][a-z.' -]{0,40}?)'s(?:\s+(?:private|personal|confidential|classified|secret|top|flight|daily|mission|logbook|diary|journal|log|notebook|record|file|notes|black box|&))+$/i);
      if(owner)raw=owner[1];
    }
    const a=splitNames(trimLabel(raw));
    if(!a.length||!a.every(nameOK))return;
    if(!out.some(e=>e.kind===kind&&e.raw===raw))out.push({kind,raw,names:a});
  }
  const body=lines(entry.text);
  const heads=[...lines(entry.title),...lines(entry.fence),...body.slice(0,2)];
  for(const l of heads){
    const t=trimLabel(l);
    if(/(?:이|가)\s*(?:직접\s*)?(?:쓴|작성한|남긴)\s*(?:일기|다이어리)/.test(t))continue;
    if(/(?:읽|발견|찾았|훔|보았|대한|관한|떠올|에서는|아닌|아니라)/.test(t))continue;
    // Require a possessive owner and a bounded document descriptor.
    const described=t.match(/^(.{1,36}?)의\s*(?:(?:과거|오늘|현재|어제|예전|미래|당시|그날|그때)(?:의)?\s*)?(?:속마음|내면|비밀|개인|비공개|관찰|감정|육아|심경|회상|시점|독백|일상|하루|교환|성장)\s*(?:일기장?|다이어리)(?:$|[\s\-:：|])/);
    if(described&&!/의\s/.test(described[1])){
      put('title',described[1]);continue;
    }
    const when=t.match(temporal);
    if(when&&(/^(과거|현재|오늘|지금|예전|어제|내일|그때|미래|옛날)\s/.test(t)||/의\s*(과거|현재|오늘|지금|예전|어제|내일|그때|미래|옛날)\s/.test(t))){
      if(!/의\s*.*의/.test(when[2])&&nameOK(when[2]))put('title',when[2]);
      continue;
    }
    let m=t.match(/^(.{1,42}?)(?:의\s*|\s+)(?:공동\s*)?(?:일기장?|다이어리|육아일기)(?:$|[ \-:：|].*)/);
    if(m&&!/^[^ ]+(?:을|를|에게|에서) /.test(m[1])&&!/의 .+의/.test(m[1]))put('title',m[1]);
  }
  if(entry.author)put('author',[].concat(entry.author).join(', '));
  if(entry.signature)put('signature',entry.signature);
  for(const l of [...heads,...body.slice(0,14)]){
    const t=trimLabel(l);
    let m=t.match(/^(?:작성자|기록자|글쓴이|author|written by|by)\s*(?:[:|]| )\s*([^|[\];]{1,44})$/i);
    if(m)put('author',m[1]);
    m=t.match(/^(?:HOST|PILOT)\s*:\s*(?:DJ [^(]+\()?([A-Za-z. '’-]+?)(?:\)|\s*[|(/]|$)/i);
    if(m)put('author',m[1]);
  }
  for(let l of [...lines(entry.title),...lines(entry.fence),...body.slice(0,7)]){
    if(l.length>160)continue;
    let t=l.replace(/(?:\b[A-Z] ){2,}[A-Z]\b/g,x=>x.replace(/ /g,'')).replace(/PROPERTYOF([A-Z])\s*\.\s*([A-Z]+)/g,'PROPERTY OF $1. $2').replace(/' S ?(LOGBOOK|TOPSECRETFLIGHTLOG|BLACKBOX)/g,"'S $1").replace(/TOPSECRETFLIGHTLOG/g,'TOP SECRET FLIGHT LOG').replace(/BLACKBOX/g,'BLACK BOX').replace(/[★彡/]+/g,' ').replace(/ +/g,' ').replace(/\bPROPERTYOFS\s*\.\s*([A-Z]+)/g,'PROPERTY OF S. $1').replace(/\s*'\s*S\b/gi,"'S")
      .replace(/\b(?:CAPT(?:AIN)?|MAJOR|LIEUTENANT|(?:[12](?:ST|ND)?\s*)?LT)\.?\s+/gi,'')
      .replace(/\s*["“][A-Za-z -]+["”]\s*/g,' ').replace(/\s+\([Ss]oon\)\s*/g,' ')
      .replace(/([A-Z])\s+\.\s*([A-Z])/g,'$1. $2');
    const owner=t.match(/([A-Za-z][A-Za-z'-]*(?:\.\s*|\s+)?(?:[A-Za-z]\.\s*)?[A-Za-z'-]*)'S\s+(?:(?:PERSONAL|PRIVATE|TOP SECRET|SECRET|CLASSIFIED|CONFIDENTIAL|FLIGHT|CONQUEST|&)\s+)*(?:DIARY|JOURNAL|LOG(?:BOOK)?|PROPERTY|BLACK BOX)\b/i);
    if(owner&&!/\b(?:read|found|stole|saw|about|from)\b/i.test(t))put('title',owner[1].replace(/^(?:SECRET|CLASSIFIED|PRIVATE|THE|NO|DIE) /i,''));
    const prop=t.match(/(?:PROPERTY OF\s*:?|PROP\s*:|(?:FLIGHT(?: & LIFE)? LOG|비행 일지)(?: & PERSONAL JOURNAL)?\s*(?::|\bOF\b)?\s*(?:THE GREAT)?)\s*(?:\(soon\)\s*)?([A-Za-z][A-Za-z.'-]*(?: [A-Z]\.)? [A-Za-z][A-Za-z'-]*)/i);
    if(prop&&!/^(?:DO |TOP |OF |AND |THE |FINAL |KEEP |EYES |ONLY |NOT |PERSONAL |PRIVATE |FLIGHT |DEAR )/i.test(prop[1]))put(/PROP/i.test(t)?'description':'title',prop[1]);
  }
  for(let l of body.slice(-6)){
    const m=l.match(/(?:^[-–—\s]*)(?:signed|서명|사인)\s*[:,.]\s*(?:(?:\d+(?:nd|st)?\s*)?Lt\.?\s+)?(.{1,45})$/i);
    if(m)put('signature',m[1].replace(/[^\p{L}.' -]+.*$/u,''));
  }
  for(const l of lines(entry.description)){
    const m=trimLabel(l).match(/^(.{1,35}?)(?:이|가)\s*(?:직접\s*)?(?:쓴|작성한|남긴)\s*(?:일기|다이어리)/);
    if(m)put('description',m[1]);
  }

  // Scan only this unit's own metadata and first substantive lines.
  const header=[...lines(entry.title),...lines(entry.fence),...body.slice(0,32).filter(l=>/[\p{L}]/u.test(l)).slice(0,4)];
  for(const l of header){
    if(l.length>240)continue;
    const t=l.replace(/^[^\p{L}]+/u,'').replace(/[*_]+/g,'').replace(/\s+/g,' ');
    const m=t.match(/^(?:(?:TOP SECRET|SECRET|PERSONAL|PRIVATE|CONFIDENTIAL|CLASSIFIED|FLIGHT|DAILY|FIELD|MISSION)[ :|-]+)*(?:LOG(?:BOOK)?|DIARY|JOURNAL)\s*(?:[:|–—-]|OF\b)\s*(?:(?:LT|CAPT|DR|MAJOR)\.?\s+)?([a-z][a-z.'-]*(?: [a-z][a-z.'-]*){0,3})\s*(?=$|[^\p{L}\d])/iu);
    if(m&&!/["“].+["”]\s+[a-z]/i.test(t)&&!/^(?:THE |DO |ENTRY|KEEP |NO |DAY |DATE|TOP |PRIVATE |REPORT|UNKNOWN|REDACTED|DO NOT|PERSONAL |CONFIDENTIAL|CLASSIFIED|PROPERTY)/i.test(m[1]))put('title',m[1]);
  }
  if(entry.rawUnit && entry.rawUnit!==entry.text){
    const extra=evidence({text:entry.rawUnit});
    for(const v of extra)if(!out.some(o=>o.kind===v.kind&&key(o.raw)===key(v.raw)))out.push({...v,origin:'rawUnit'});
  }
  return out;
}
// Keep observations separate from their interpretation in the current room.
function observeNames(m){
  const seen=[],record=(name,kind)=>{if(nameOK(clean(name)))seen.push([clean(name),kind])};
  if(m.speaker)record(m.speaker,'speaker');
  for(const n of m.characters||[])record(n,'status');
  for(const l of lines(m.text)){
    const tag=l.match(/^\[([가-힣A-Za-z .'-]{1,30})\]\s*["“「『]/);
    if(tag)record(tag[1],'speaker');
    let a=l.match(/^([\p{L} .'-]{1,35})\s*(?:\||:)\s*(?:\([^)]{1,20}\)\s*)?["“「『‘]/u);
    if(a)record(a[1],'speaker');
    a=l.match(/^(?:🔈|👥|👤|🎇?화신|등장인물|현재 인물|등장 인물|참여자|화자)\s*[:|]\s*(.+)$/u);
    if(a)for(const n of splitNames(a[1].replace(/\([^)]*\)/g,'').replace(/[\p{Extended_Pictographic}\p{Emoji_Modifier}\uFE0F]/gu,'')))record(n,'status');
    a=l.match(/^([가-힣 ]{1,16}):\s*\p{Extended_Pictographic}[^|]*\|.+\|/u);
    if(a)record(a[1],'status');
  }
  return seen;
}
function spellings(text){
  const pairs=[];
  for(const l of lines(text)){
    if(l.length>220)continue;
    const q=l.match(/(?:^|[^\p{L}])([a-z][a-z'-]{1,26})\s+["“]([a-z][a-z'-]{1,22})["”]\s+([a-z][a-z'-]{1,26})\b/iu);
    if(q&&nameOK(q[2])&&!/^(?:THE|BY|OF|LOG|SECRET|PRIVATE|CAPTAIN|LT|PILOT|AUTHOR)$/i.test(q[1])){
      const full=q[1]+' '+q[3].replace(/'s$/i,'');
      if(nameOK(full))pairs.push([q[2],full,'quotedNick',!(/\b(?:log|diary|journal|pilot|author|property|name|callsign|flight|by)\b|(?:이름|작성자)/i.test(l)||
        trimLabel(l)===q[0].trim())]);
    }
    const bi=trimLabel(l).match(/^([가-힣]{2,10}(?: [가-힣]{1,10}){0,2})\s*[(（]([a-z][a-z.' -]{1,42})[)）]?(?:의\s*(?:일기|다이어리)|\s*[:|]|$)/i);
    if(bi&&nameOK(bi[1])&&nameOK(bi[2]))pairs.push([bi[2],bi[1],'explicitAlias']);
  }
  return pairs;
}
function buildRoom({sources=[],cast,people=cast?.people||[],persona=[],messages=[],entries=[]}={}){
  const dict=new Map(),blocked=new Set((cast?.ambiguous||[]).map(a=>key(a.token))),user=new Set(persona.map(key)),seen=new Map();
  function record(s,kind,id){
    s=clean(s);
    if(!nameOK(s)||user.has(key(s)))return;
    const k=key(s);if(!seen.has(k))seen.set(k,{name:s,sources:new Set(),ids:new Set()});
    let r=seen.get(k);r.sources.add(kind);r.ids.add(id);
  }
  function register(value,name){
    const k=key(value);if(!k)return;
    if(!dict.has(k))dict.set(k,new Set());
    dict.get(k).add(name);
  }

  // Cast 0.1.2 records code names on evidence and matching short forms on links.
  const preferred=new Map(),codeOwners=new Map();
  const codes=p=>new Set((p?.evidence||[]).map(x=>key(x.code||x.codeHint)).filter(Boolean));
  for(const l of cast?.links||[]){
    if(!l.grouped||l.reason!=='matchingCode')continue;
    const short=people.find(p=>p.name===l.short),full=people.find(p=>p.name===l.full);
    if(!full?.evidence?.some(e=>e.code)||!short||!full||short.conflict||full.conflict||user.has(key(short.name))||user.has(key(full.name)))continue;
    const a=codes(short),b=codes(full);
    if(a.size!==1||b.size!==1||![...a].every(c=>b.has(c)))continue;
    const owners=people.filter(p=>codes(p).has([...a][0]));
    if(owners.length!==2||people.some(p=>p!==short&&p!==full&&forms(p.name).some(n=>key(n)===key(short.name))))continue;
    if((cast.ambiguous||[]).some(v=>key(v.token)===key(l.short)&&v.names?.some(n=>![l.short,l.full].includes(n))))continue;
    preferred.set(key(short.name),full.name);
    blocked.delete(key(short.name));
  }
  for(const p of people){
    if(p.conflict||user.has(key(p.name))||codes(p).size!==1)continue;
    for(const ev of p.evidence||[]){
      const code=clean(ev.code);
      if(!nameOK(code)||user.has(key(code)))continue;
      const k=key(code);
      if(!codeOwners.has(k))codeOwners.set(k,new Set());
      codeOwners.get(k).add(preferred.get(key(p.name))||p.name);
    }
  }
  for(const [k,owners] of codeOwners){
    if(owners.size>1||people.some(p=>key(p.name)===k&&!owners.has(p.name)))blocked.add(k);
    else register(k,[...owners][0]);
  }
  for(const p of people){
    const name=clean(p.name);
    if(!nameOK(name)||user.has(key(name)))continue;
    if(p.conflict){for(const n of [name,...(p.aliases||[])])blocked.add(key(n));continue;}
    register(name,preferred.get(key(name))||name);
    if(p.review&&!p.verified)for(const a of p.aliases||[])blocked.add(key(a));
    if(!p.review||p.verified)for(const a of [...(p.aliases||[]),...(p.verified?p.hints||[]:[])])register(a,name);
  }
  const entriesByRequest=new Set(entries.map(e=>e.requestId).filter(x=>x!=null));
  for(const [i,m] of messages.entries()){
    const id=m.id??i;
    if(m.role==='user'){
      if(m.count>1||entriesByRequest.has(m.id))continue;
      const ns=m.asks||requestNames(m.text,m.commands);
      for(const n of ns)if(n.split(' ').length<=3)record(n,'request',id);
      continue;
    }
    if(m.role!=='assistant')continue;
    for(const [n,type] of m.observed||observeNames(m))record(n,type,id);
  }
  for(const [i,e]of entries.entries()){
    for(const v of evidence(e))for(const name of v.names)record(name,v.kind,e.id??i);
    const ns=requestNames(e.request,e.commands);
    for(const n of ns){
      if(e.count>1&&ns.length===1&&n.includes(' '))continue;
      record(n,'request',e.requestId??e.id??i);
    }
  }
  // Reconcile first + family title with a single full cast name before
  // generating short forms. Never resolve competing owners by longest name.
  const omittedMiddle=new Map();
  for(const [k,r] of seen){
    const pair=r.name.split(' ');
    if(pair.length!==2||!pair.every(x=>/^[가-힣]{1,12}$/.test(x))||
       ![...r.sources].some(x=>['title','author','signature'].includes(x))||
       blocked.has(k)||user.has(k)||dict.has(k))continue;
    const owners=people.filter(p=>clean(p.name).split(' ')[0]===pair[0]);
    if(owners.length!==1)continue;
    const owner=owners[0],name=clean(owner.name),parts=name.split(' ');
    if(owner.review||owner.conflict||parts.length!==3||parts[2]!==pair[1]||
       !/^[가-힣]+$/.test(parts[1])||!resolve(name).name||blocked.has(key(pair[0]))||
       user.has(key(pair[0]))||people.some(p=>p!==owner&&p.aliases?.some(a=>key(a)===k)))continue;
    register(r.name,name);omittedMiddle.set(k,name);
  }
  const candidates=[];
  for(const [k,r]of seen){
    const weak=[...r.sources].every(s=>['request','speaker','status'].includes(s));
    candidates.push({name:r.name,sources:[...r.sources],count:r.ids.size,review:weak||blocked.has(k)||dict.get(k)?.size>1});
    if(!dict.has(k)&&!weak)register(r.name,r.name);
  }
  function resolve(s){
    const k=key(s),a=dict.get(k);
    return blocked.has(k)?{raw:s,reason:'ambiguous'}:user.has(k)?{raw:s,reason:'persona'}:a?.size>1?{raw:s,reason:'ambiguous'}:{raw:s,name:a?[...a][0]:s,known:!!a};
  }
  // Edit distance one is a review signal only. Never rewrite or register it.
  function typo(raw,expected){
    const a=key(raw);
    if(!/^[가-힣]{2,6}$/.test(a)||dict.has(a)||user.has(a))return false;
    const b=key(expected.split(' ')[0]);
    return b.length===a.length&&[...a].filter((c,i)=>c!==b[i]).length===1;
  }

  const links=new Map(), roots=new Map();
  function propose(alias,name,source){
    const k=key(alias);
    if(!k||k===key(name)||user.has(k)||user.has(key(name)))return;
    if(!links.has(k))links.set(k,new Map());
    links.get(k).set(key(name),{name,source});
  }
  for(const p of people)if(!p.conflict&&!p.review&&nameOK(clean(p.name)))roots.set(key(p.name),clean(p.name));
  for(const c of candidates)if(!c.review&&c.sources.some(s=>['title','author','signature'].includes(s)))roots.set(key(c.name),c.name);
  function pair(a,b,source){
    if(!nameOK(a)||!nameOK(b)||user.has(key(a))||user.has(key(b)))return;
    roots.set(key(a),a);propose(b,a,source);
  }
  for(const s of [...sources,...messages.filter(m=>m.role==='assistant')]){
    for(const [a,b] of s.aliases||aliasPairs(s.text??s))pair(a,b,'explicitAlias');
  }
  // A detached callsign can be attached only inside a single structured profile.
  for(const s of sources){
    const ls=lines(s.text??s);
    const boundary=l=>/^[■●◆▶#]|^(?:이름|name|캐릭터|인물)\s*[:|]/i.test(l);
    const pairs=ls.flatMap(l=>aliasPairs(l));
    if(pairs.length!==1||ls.length>18||ls.slice(1).some(boundary))continue;
    const [owner,alt]=pairs[0];
    if(!key(ls[0]).includes(key(owner))||!key(ls[0]).includes(key(alt)))continue;
    const codes=ls.slice(1,5).map(l=>l.match(/^(?:call\s*sign|code\s*name|콜사인|코드명)\s*:\s*([A-Za-z가-힣 -]{1,24})$/i)).filter(Boolean);
    if(codes.length===1&&ls.slice(1,ls.indexOf(codes[0].input)).every(l=>/^(?:\d+세|(?:직업|나이|소속)\s*:.+|[가-힣]{2,8}|[A-Za-z]+)$/.test(l)&&!people.some(p=>key(p.name)===key(l))))pair(owner,clean(codes[0][1]),'callsign');
  }
  for(const e of entries){
    const titles=evidence(e).filter(v=>v.kind==='title'&&v.names.length===1);
    const full=titles.map(t=>t.names[0]).filter(n=>n.includes(' '));
    if(new Set(full.map(key)).size!==1)continue;
    for(const l of lines(e.text).slice(0,8)){
      if(!key(l).includes(key(full[0])))continue;
      const m=l.match(/(?:\[|\()(?:call\s*sign|code\s*name|코드명|콜사인)\s*:\s*([A-Za-z가-힣 -]{1,24})[\])]/i);
      if(m)pair(full[0],clean(m[1]),'callsign');
    }
  }

  // A middle initial is optional only when exactly one expanded form exists.
  const base=new Map();
  for(const p of people)if(!p.review&&!p.conflict)for(const a of p.aliases||[])if(a.includes(' '))roots.set(key(a),a);
  for(const name of roots.values()){
    const m=name.match(/^([a-z]{2,}) [a-z]\. ([a-z'-]{2,})$/i);
    if(!m)continue;
    const k=key(m[1]+' '+m[2]);
    if(!base.has(k))base.set(k,new Set());
    base.get(k).add(key(name));
  }
  for(const name of roots.values()){
    const plain=name.replace(/ [a-z]\. /i,' ');
    const owner=base.get(key(plain))?.size===1&&roots.has(key(plain))?roots.get(key(plain)):name;
    if(owner!==name)propose(name,owner,'middle');
    for(const f of forms(name))propose(f,owner,'short');
  }
  for(const opts of links.values())for(const [k,v] of [...opts]){
    if(v.source!=='callsign'||!/^[a-z]\. /i.test(v.name))continue;
    const candidates=links.get(k);
    if(candidates?.size===1){
      const target=[...candidates.values()][0].name;
      opts.delete(k);opts.set(key(target),{name:target,source:'callsign'});
    }
  }
  for(const opts of links.values())for(const [k,v] of [...opts]){
    const owner=resolve(v.name).name;
    if(owner&&key(owner)!==k){
      opts.delete(k);opts.set(key(owner),{name:owner,source:v.source});
    }
  }
  function match(raw,expected){
    const k=key(raw),target=resolve(expected);
    if(!target.name||user.has(k)||blocked.has(k))return false;
    const r=resolve(raw);
    if(!r.name)return false;
    if(key(r.name)===key(target.name))return true;
    if(r.known&&key(r.name)!==k)return false;
    if(people.some(p=>key(p.name)===k))return false;
    
    const opts=links.get(k);
    if(opts?.size>1)return false;
    if(opts?.size===1)return key(resolve([...opts.values()][0].name).name)===key(target.name);
    return forms(expected).some(f=>key(f)===k);
  }

  // Additional room-local links. Strong, unambiguous profiles take precedence.
  const spellingLinks=new Map();
  function connect(alias,full,via){
    const k=key(alias),target=resolve(full);
    if(!k||!target.name||target.reason||k===key(target.name)||blocked.has(k)||user.has(k)||
      people.some(p=>key(p.name)===k&&key(p.name)!==key(full))||
      (dict.has(k)&&[...dict.get(k)].some(x=>key(x)!==k&&key(x)!==key(target.name))))return;
    if(!spellingLinks.has(k))spellingLinks.set(k,new Map());
    spellingLinks.get(k).set(key(target.name),{name:target.name,via});
  }
  const snippets=entries.flatMap(e=>[e.title,e.fence,lines(e.text).slice(0,8).join('\n')]);
  for(const s of [...sources,...messages.filter(m=>m.role==='assistant'),...snippets]){
    for(const [alias,full,via,needsRoot] of s?.spellings||spellings(s?.text??s)){
      if(!needsRoot||roots.has(key(full)))connect(alias,full,via);
    }
  }
  // Match a short Korean form only against unique independent full-name headings.
  const fullByFirst=new Map(),titles=new Set(),requests=new Map(),reverse=new Map();
  for(const e of entries){
    const proof=evidence(e).filter(v=>['title','author','signature'].includes(v.kind));
    const names=[...new Set(proof.flatMap(v=>v.names).map(clean))];
    for(const n of names){
      titles.add(key(n));
      if(!/^[가-힣]{2,10} [가-힣]{1,12}(?: [가-힣]{1,12})?$/.test(n))continue;
      const k=key(n.split(' ')[0]);
      if(!fullByFirst.has(k))fullByFirst.set(k,new Set());
      fullByFirst.get(k).add(n);
    }
    if(e.count!==1||e.requestId==null||names.length!==1||!/^[a-z]{2,24}$/i.test(names[0])||
       !proof.some(v=>v.kind==='title'))continue;
    const asks=requestNames(e.request,e.commands);
    if(asks.length!==1||!/^[가-힣]{2,10}$/.test(asks[0]))continue;
    const en=key(names[0]),ko=key(asks[0]);
    if(!requests.has(en))requests.set(en,new Map());
    if(!requests.get(en).has(ko))requests.get(en).set(ko,new Set());
    requests.get(en).get(ko).add(e.requestId);
    if(!reverse.has(ko))reverse.set(ko,new Set());
    reverse.get(ko).add(en);
  }
  for(const [k,opts] of fullByFirst){
    if(opts.size!==1||!titles.has(k))continue;
    const shortTitle=[...opts][0],full=omittedMiddle.get(key(shortTitle))||shortTitle;
    if(people.some(p=>key(p.name)!==key(full)&&[p.name,...forms(p.name)].some(f=>key(f)===k)))continue;
    if(!match(k,full))continue;
    connect(k,full,'roomShort');
    for(const [en,byKo] of requests){
      if(byKo.size!==1||!(byKo.get(k)?.size>=2)||reverse.get(k)?.size!==1||
        links.has(en)||spellingLinks.has(en)||seen.get(en)?.sources.has('speaker')||seen.get(en)?.sources.has('status')||
        people.some(p=>p.aliases?.some(x=>key(x)===en)))continue;
      connect(en,full,'pairedTitles');
    }
  }


  // Resolve an explicit callsign through one unambiguous bilingual credit.
  for(const [alias,opts] of links){
    if(opts.size!==1)continue;
    const edge=[...opts.values()][0];
    if(edge.source!=='callsign')continue;
    const k=key(edge.name),targets=links.get(k),other=spellingLinks.get(k);
    if(targets?.size!==1||!resolve(edge.name).name||people.some(p=>key(p.name)===k))continue;
    const next=[...targets.values()][0];
    if(next.source!=='explicitAlias'||key(next.name)===alias||!match(edge.name,next.name)||
       (other&&(other.size!==1||!other.has(key(next.name)))))continue;
    const parallel=spellingLinks.get(alias);
    if(parallel?.size===1&&parallel.get(k)?.via==='quotedNick'){
      parallel.clear();parallel.set(key(next.name),{name:next.name,via:'quotedNick'});
    }
    opts.clear();opts.set(key(next.name),{name:next.name,source:'callsign'});
  }
  function linked(raw){
    const r=resolve(raw),opts=links.get(key(raw));
    const extra=spellingLinks.get(key(raw));
    // Keep all competing spellings until the independent room-level check.
    // A title link alone cannot override a persona or ambiguous roster.
    function collision(){
      const owners=new Map();
      for(const v of [...(opts?.values()||[]),...(extra?.values()||[])])owners.set(key(v.name),v.name);
      if(r.known&&key(r.name)!==key(raw))owners.set(key(r.name),r.name);
      return {raw,reason:'ambiguous',ownerReason:'multipleOwners',ownerCount:owners.size,
        ownerForms:owners.size<=8?[...owners.values()]:[]};
    }
    if(r.name&&extra){
      if(extra.size!==1)return collision();
      const candidate=[...extra.values()][0];
      if(opts&&[...opts.values()].some(o=>key(resolve(o.name).name)!==key(candidate.name)))return collision();
      return {...r,...candidate};
    }
    if(r.name&&omittedMiddle.has(key(raw))&&!opts)return {...r,via:'omittedMiddle'};
    if(!r.name||!opts)return r;
    if(r.known&&key(r.name)!==key(raw)&&[...opts.values()].some(v=>v.source!=='short'&&key(resolve(v.name).name)!==key(r.name)))return collision();
    if(opts.size!==1)return (/^[a-z]\. /i.test(raw)||[...opts.values()].some(v=>v.source!=='short'))?collision():r;
    const link=[...opts.values()][0];
    if(link.source==='short'&&!/^[a-z]\.\s+[a-z'-]+$/i.test(raw)){
      const target=resolve(link.name);
      if(user.has(key(raw))||!target.name||!people.some(p=>!p.review&&key(p.name)===key(target.name))||people.some(p=>key(p.name)===key(raw)))return r;
      return {...r,name:target.name,via:'castShort'};
    }
    if(!match(raw,link.name))return r;
    return {...r,name:resolve(link.name).name,via:link.source};
  }
  function separate(s){
    return people.some(p=>key(p.name)===key(s))||blocked.has(key(s))||user.has(key(s))||
      !!seen.get(key(s))?.sources.has('speaker')||!!seen.get(key(s))?.sources.has('status')||
      ((seen.get(key(s))?.ids.size||0)>1&&[...seen.get(key(s)).sources].some(x=>x!=='request'))||links.has(key(s));
  }
  function supported(s){
    return people.some(p=>!p.review&&!p.conflict&&key(p.name)===key(s))||(seen.get(key(s))?.ids.size||0)>1;
  }
  const support=new Map();
  for(const c of candidates){
    const n=linked(c.name).name;
    if(!n)continue;
    const k=key(n);
    if(!support.has(k))support.set(k,new Set());
    for(const s of c.sources)if(s==='speaker'||s==='status')support.get(k).add(s);
  }
  for (const item of candidates){
    const resolved=linked(item.name);
    if(resolved.reason)item.review=true;
    if(resolved.name&&key(resolved.name)!==key(item.name))item.canonical=resolved.name;
  }
  const same=(a,b)=>{
    const left=linked(a),right=linked(b);
    return !!(left.name&&right.name&&(key(left.name)===key(right.name)||match(a,b)));
  };
  return {candidates,resolve:linked,match:same,separate,supported,typo,context:name=>[...(support.get(key(name))||[])]};
}
function judge(entry,room=buildRoom(),only=null){
  let ev=evidence(entry);
  if(entry.sharedWriter)ev.push({kind:'shared',raw:entry.sharedWriter,names:[entry.sharedWriter]});
  let asks=requestNames(entry.request,entry.commands);
  if(!entry.sharedWriter&&entry.count>1&&asks.length===1&&asks[0].split(' ').length===entry.count)asks=asks[0].split(' ');
  if(asks.length)ev.push({kind:'request',names:asks,raw:asks.join(', ')});
  if(only)ev=ev.filter(e=>only.includes(e.kind));
  const votes=ev.map(e=>({...e,choices:e.names.map(room.resolve)}));
  const direct=votes.filter(e=>e.kind!=='request');
  const request=votes.find(e=>e.kind==='request');
  const result=(state,reason,names=[])=>({state,reason,names,evidence:votes,context:names.map(name=>({name,sources:room.context(name)}))});
  if(!direct.length){
    if(!request)return result('unknown','noEvidence');
    const list=request.choices;
    if(list.length!==1||entry.count>1||list.some(x=>x.reason))return result('review','requestScope');
    return result('review','requestOnly',[list[0].name]);
  }
  if(direct.some(v=>v.choices.some(c=>c.reason)))return result('review','ambiguousOrPersona');

  direct.sort((a,b)=>Number(b.kind==='author')-Number(a.kind==='author')||
    Number(b.choices[0].name.includes(' '))-Number(a.choices[0].name.includes(' ')));
  const first=[...new Set(direct[0].choices.map(c=>c.name))];
  const token=a=>[...new Set(a.map(key))].sort().join('|');
  const matches=c=>c.name&&first.length===1&&room.match(c.raw,first[0]);
  const different=direct.filter(v=>token(v.choices.map(c=>c.name))!==token(first)&&!(v.choices.length===1&&matches(v.choices[0])));
  if(different.length){
    // A code-like inner heading may decorate a named outer section. Never learn this as a global alias.
    const outer=evidence({title:entry.title,fence:entry.fence});
    const inner=lines(entry.text).slice(0,6);
    if(first.length===1&&first[0].includes(' ')&&entry.count>1&&request?.choices.some(matches)
      &&outer.some(v=>v.kind==='title'&&v.names.length===1&&key(v.names[0])===key(direct[0].choices[0].raw))
      &&different.length===1&&different[0].kind==='title'&&different[0].choices.length===1){
      const nick=different[0].choices[0].raw;
      if(/^[A-Z]{2,10}$/.test(nick)&&!room.separate(nick)&&inner.some(l=>l.includes(nick+"'s")&&/private (?:log|diary|journal)/i.test(l)))
        return {...result('suggested','outerTitle',first),unverifiedLabel:nick};
    }
    return result('review','conflict');
  }
  if(request&&first.length>1&&token(request.choices.map(c=>c.name))!==token(first))return result('review','requestConflict',first);
  if(request&&first.length===1&&!request.choices.some(matches)){
    const unmatched=request.choices.filter(c=>!c.reason&&!c.known&&room.typo(c.raw,first[0]));
    if(unmatched.length===1){
      const strong=entry.count>1&&request.choices.filter(c=>!c.known&&!c.reason&&!room.separate(c.raw)&&!room.match(c.raw,first[0])).length===1&&request.choices.length===entry.count&&first[0].includes(' ')&&
        direct.some(v=>['author','title'].includes(v.kind))&&!room.separate(unmatched[0].raw)&&room.supported(first[0]);
      return {...result(strong?'suggested':'review',strong?'unitOverTypo':'possibleTypo',first),check:unmatched[0].raw};
    }
    // An explicit credit may stand on its own. This is not an alias edge.
    const sole=request.choices.length===1&&request.choices[0];
    if(sole&&entry.count===1&&first.length===1&&
       !sole.reason&&!sole.known&&!room.separate(sole.raw)&&
       /^[가-힣]+(?: [가-힣]+)?$/.test(sole.raw)){
      const en=direct.flatMap(v=>v.choices).find(c=>/^[a-z][a-z'-]+ [a-z][a-z'-]+$/i.test(c.raw));
      if(en){
        const header=[...lines(entry.title),...lines(entry.fence),...lines(entry.text).slice(0,8)];
        const codes=new Set();
        for(const line of header){
          const m=line.match(/[\[(](?:call\s*sign|code\s*name|코드명|콜사인)\s*:\s*([a-z가-힣 -]{1,24})[\])]/i);
          if(m&&key(line.slice(0,m.index)).endsWith(key(en.raw)))codes.add(clean(m[1]));
        }
        if(codes.size===1&&direct.some(v=>v.kind==='title')){
          const callSign=[...codes][0];
          if(room.match(callSign,first[0]))
            return {...result('suggested','codeFirst',first),callSign,callCheck:{state:'same',reason:'headingCode',owners:1}};
        }
        if(direct.some(v=>v.kind==='author'&&v.choices.some(c=>c.raw===en.raw))&&
           sole.raw.split(' ').length===2)
          return result('suggested','bylineFirst',first);
        if(codes.size===1&&direct.some(v=>v.kind==='title')){
          const code=room.resolve([...codes][0]);
          return {...result('review','spellingPending',first),pendingCode:code,
            callCheck:{state:'review',reason:code.ownerReason||code.reason||'unmatched',owners:code.ownerCount??null}};
        }
        return result('review','spellingPending',first);
      }
    }

    return result('review',request.choices.length>1?'requestSetMismatch':'requestConflict',first);
  }
  return result('suggested',entry.sharedWriter?'timeline':first.length>1?'joint':'direct',first);
}
// The caller supplies one already-split unit. Do not concatenate other diaries.
function fromSection(section,{id,request,requestId,count,text,commands,rawUnit,title,description,author,signature}={}){
  return {id,request,requestId,count,text,commands,rawUnit,title,description,author,signature,
    fence:(section?.labels||[]).map(l=>typeof l==='string'?l:l.label).filter(Boolean).join('\n')};
}
function analyze({sources=[],cast,people=cast?.people||[],persona=[],entries=[],messages=[]}={}){
  const room=buildRoom({sources,cast,people,persona,messages,entries});
  const shared=applyComparisons(entries,room);
  return {candidates:room.candidates,decisions:entries.map((entry,i)=>({id:entry.id??i,...judge(shared.has(entry)?{...entry,sharedWriter:shared.get(entry)}:entry,room)}))};
}
// Diagnostics return counts only. Each stage must contain the same individual unit.
function trace(stages){
  return Object.entries(stages).map(([stage,unit])=>{
    const e=typeof unit==='string'?{text:unit}:unit||{};
    const evidenceByType={};
    for(const v of evidence(e))evidenceByType[v.kind]=(evidenceByType[v.kind]||0)+1;
    return {stage,chars:e.text?.length||0,labels:lines(e.fence).length,evidenceByType};
  });
}
return {observeNames,aliasPairs,spellings,trace,buildRoom,judge,evidence,requestNames,fromSection,analyze};
})();

  // One room snapshot. No I/O and no changes to the saved book or split ranges.
/* RoomIdentity 0.1.1. No network, persistence or cross-room state. */
const RoomIdentity=(()=>{
'use strict';
const clean=s=>String(s??'').normalize('NFKC').replace(/[\u200b-\u200d\ufeff]/g,'').replace(/[’‘]/g,"'").replace(/\s+/g,' ').trim();
const key=s=>clean(s).toLowerCase();
const good=s=>/^[\p{L}][\p{L}\p{M} .'_-]{0,47}$/u.test(s)&&!/^(?:i|me|you|user|ai|npc|unknown|none|나|너|그|작성자|미상|일기|비밀|아무개|미분류|없음|이름|사용자|상태|비공개|본인)$/i.test(s);
const pair=(a,b)=>[a,b].sort().join('\t');
const add=(m,k,v)=>{if(!m.has(k))m.set(k,new Set());m.get(k).add(v)};
const full=s=>s.includes(' ')&&!/^[a-z]\. /i.test(s);
// A deliberately lossy candidate filter. Never used as an identifier.
function skeleton(s){
 if(/^[가-힣]+$/.test(s)){
   let t='';
   for(const c of s){
     const z=c.charCodeAt(0)-44032;
     t+='kknttrmppss_jjjktph'[Math.floor(z/588)].replace('_','');
     const tail=z%28;
     t+=['','k','k','k','n','n','n','t','r','k','m','p','r','r','p','r','m','p','p','t','t','n','t','t','k','t','p','t'][tail];
   }
   return t.replace(/(.)\1+/g,'$1');
 }
 return s.toLowerCase().replace(/ch/g,'j').replace(/th/g,'s').replace(/ph/g,'p').replace(/[cgq]/g,'k').replace(/[dbvflz]/g,c=>({d:'t',b:'p',v:'p',f:'p',l:'r',z:'s'})[c]).replace(/[aeiouyw.'-]/g,'').replace(/(.)\1+/g,'$1');
}
function cross(a,b){
 if(/^[a-z .'-]+$/i.test(a))[a,b]=[b,a];
 if(!/^[가-힣 ]+$/.test(a)||!/^[a-z .'-]+$/i.test(b))return false;
 const x=a.split(' '),y=b.split(' ');
 return x.length===y.length&&x.every((s,i)=>skeleton(s).length>=2&&skeleton(s)===skeleton(y[i]));
}
function subsets(s){
 const a=s.split(' '),out=[];
 if(a.length>1){
   out.push(a[0],a.at(-1));
   if(/^[a-z]{2,}$/i.test(a[0])&&/^[a-z'-]{2,}$/i.test(a.at(-1)))out.push(a[0][0]+'. '+a.at(-1));
 }else if(/^[가-힣]{3}$/.test(s))out.push(s.slice(1));
 return out;
}
function readLabels(text,origin,link){
   for(const line of String(text||'').split(/\r?\n/)){
    if(line.length>180)continue;
    const s=clean(line).replace(/^[■◆●▶#*\s]+/,'');
    const m=s.match(/^(?:이름\s*:\s*)?([\p{L}.' -]{1,44}?)\s*[(\[|,·/]\s*(?:별명|별칭|코드명|콜사인|이명|alias|aka|call\s*sign|code\s*name)\s*[:=]\s*["']?([\p{L}.' -]{1,32}?)(?:["')\]|,]|$)/iu);
    if(m&&m[1].trim().split(' ').length<=3&&!/(?:라고|말한|불렀|said |met |called )/i.test(m[1]))link(m[1],m[2],origin+'Label');
    const n=s.match(/^(?:이름\s*:\s*)?([가-힣]{1,8}(?: [가-힣]{1,8}){0,2})\s*\(([A-Za-z.'-]+(?: [A-Za-z.'-]+){0,3})\)\s*(?:$|[:|])/);
    if(n&&(origin==='profile'||cross(n[1],n[2])))link(n[1],n[2],origin+'Bilingual');
   }
 }
function actorNames(m){
  const names=new Set();
  const take=s=>{const n=clean(s);if(good(n))names.add(n)};
  for(const s of [m.speaker,...(m.characters||[])])take(s);
   for(const l of String(m.text||'').split(/\r?\n/)){
    const a=clean(l).match(/^([\p{L}.' -]{1,36})\s*[|:]\s*["“「『]/u);if(a)take(a[1]);
   }
  return [...names];
}
function build({roomId,cast={},people=cast.people||[],persona=[],entries=[],decisions=[],messages=[],sources=[],manual=[],distinct=[]}={}){
 if(!clean(roomId))throw Error('roomId required');
 for(const item of [...entries,...decisions,...messages,...manual,...sources])if(item?.roomId!=null&&item.roomId!==roomId)throw Error('room mismatch');
 if(cast?.roomId!=null&&cast.roomId!==roomId)throw Error('cast room mismatch');
 const labels=new Map(),blocked=new Set(),users=new Set(persona.map(key)),anchors=new Set(),hard=new Map(),negative=new Map(),direct=new Map(),observed=new Map(),shorts=new Map(),standalone=new Set(),actors=new Set(),headers=new Set(),ownerIds=new Map(),ambiguous=new Set(),examples=new Map();
 const remember=s=>{s=clean(s);if(!good(s))return '';const k=key(s);if(!labels.has(k))labels.set(k,s);return k};
 const label=k=>labels.get(k)||k;
 function deny(x,y,why){const a=remember(x),b=remember(y);if(a&&b&&a!==b)add(negative,pair(a,b),why)}
 function link(owner,alias,reason){
   const a=remember(owner),b=remember(alias);
   if(!a||!b||a===b)return;
   anchors.add(a);add(hard,b,a);add(direct,pair(a,b),reason);
 }
 const jointActors=new Map(),actorSets=new Set(),direction=new Map();
 const groups=new Map(),owners=new Map();
 const codes=p=>new Set((p?.evidence||[]).map(e=>key(e.code||e.codeHint)).filter(Boolean));
 for(const p of people)for(const code of codes(p))add(owners,code,key(p.name));
 for(const l of cast.links||[]){
   const a=people.find(p=>key(p.name)===key(l.full)),b=people.find(p=>key(p.name)===key(l.short));
   const code=[...codes(a)][0];
   if(l.grouped&&l.reason==='matchingCode'&&a&&b&&!a.conflict&&!b.conflict&&codes(a).size===1&&codes(b).size===1&&codes(b).has(code)&&owners.get(code)?.size===2&&a.evidence.some(e=>e.code)&&
     !people.some(p=>p!==a&&p!==b&&subsets(key(p.name)).includes(key(b.name))))groups.set(key(b.name),a.name);
 }
 for(const p of people){
   const k=remember(p.name);if(!k)continue;
   if(p.conflict){blocked.add(k);for(const a of p.aliases||[])blocked.add(key(a));continue}
   if(groups.has(k)){link(groups.get(k),p.name,'castCodePair');continue}
   standalone.add(k);anchors.add(k);
   if(p.id!=null){add(ownerIds,k,String(p.id));if(ownerIds.get(k).size>1)blocked.add(k)}
   if(!p.review||p.verified)for(const a of p.aliases||[])link(p.name,a,'castAlias');
   for(const e of p.evidence||[])if(e.code&&codes(p).size===1)link(p.name,e.code,'castCode');
 }
 for(const t of cast.ambiguous||[])if(!groups.has(key(t.token))||t.names?.some(n=>![key(t.token),key(groups.get(key(t.token)))].includes(key(n))))ambiguous.add(key(t.token));
 for(const [x,y] of distinct)deny(x,y,'different');
 for(const m of manual){
  if(m.roomId!==roomId)throw Error('manual link must be scoped');
  if(m.different)deny(m.name,m.alias,'userSeparate');else link(m.name,m.alias,'userLink');
 }
 const read=(text,origin)=>readLabels(text,origin,link);
 for(const s of sources)read(s.text??s,'profile');
 for(const m of messages){
   if(m.role!=='assistant')continue;
   if(m.labels)for(const [owner,alias,why] of m.labels)link(owner,alias,why);
   else read(m.text,'dialogue');
   const present=new Set();
   for(const s of m.actors||actorNames(m)){
     const a=remember(s);if(a){actors.add(a);present.add(a)}
   }
   if(present.size>1){
     const id=[...present].sort().join('\t');
     if(!actorSets.has(id)){actorSets.add(id);for(const a of present)add(jointActors,a,present)}
   }
 }
 const byId=new Map(decisions.map(d=>[d.id,d]));
 if(byId.size!==decisions.length)throw Error('duplicate decision id');
 const units=new Map();
 for(const [i,e] of entries.entries()){
   if(e.id==null||units.has(e.id))throw Error('unique entry id required');
   const d=byId.get(e.id),votes=d?.evidence||[];
   const claims=votes.filter(v=>['title','author','signature'].includes(v.kind)),asks=votes.find(v=>v.kind==='request')?.names||[];
   for(const v of votes)for(const s of v.names)remember(s);
   const roots=[...new Set(claims.filter(v=>v.names.length===1).map(v=>remember(v.names[0])).filter(Boolean))];
   for(const k of roots){headers.add(k);if(full(k))anchors.add(k)}
   units.set(e.id,{asks,roots});
   const head=[e.title,e.fence,...String(e.text||'').split(/\r?\n/,9)].filter(Boolean);
   for(const line of head){
    const s=clean(line);if(s.length>260)continue;
    const m=s.match(/[(\[]\s*(?:CALL\s*SIGN|CODE\s*NAME|콜사인|코드명|별명|별칭)\s*[:=]\s*([\p{L}.' -]{1,32})\s*[)\]]/iu);
    if(m){
     const before=key(s.slice(0,m.index));
     const candidates=roots.filter(k=>before===k||before.endsWith(' '+k));
     if(candidates.length===1)link(label(candidates[0]),m[1],'headingCode');
     else if(!roots.length)read(s,'heading');
    }
   }
   if(e.count>1||asks.length!==1||roots.length!==1||claims.some(v=>v.names.length!==1)||!claims.some(v=>v.kind==='author'||v.kind==='title'))continue;
   const a=remember(asks[0]),b=roots[0];if(!a||a===b)continue;
   const k=pair(a,b);
   add(examples,k,clean(e.requestId)||'missing');
   add(observed,a,b);add(direction,a+'\t'+b,clean(e.requestId)||'missing');
 }

 for(const k of anchors)for(const s of subsets(k))add(shorts,s,k);
 // Do not close the graph transitively. Each safe group is a star with one owner.
 const index=new Map(),risks=new Map();
 function forbid(a,b){
   if(users.has(a)||users.has(b))return 'persona';
   if(blocked.has(a)||blocked.has(b))return 'ambiguous';
   if(a!==b&&[...(jointActors.get(a)||[])].some(set=>set.has(b)))return 'separateActors';
   if(negative.has(pair(a,b)))return [...negative.get(pair(a,b))][0];
   if(a!==b&&standalone.has(a)&&standalone.has(b))return 'separateCast';
   if(ambiguous.has(a)||ambiguous.has(b))return 'ambiguous';
   return null;
 }
 // Only names explicitly paired in a trusted, bilingual profile can relay a callsign.
 const bilingual=new Map();
 for(const [b,t]of hard){
   const a=[...t][0];
   if(t.size===1&&!hard.has(a)&&!standalone.has(b)&&!forbid(a,b)&&
      [...direct.get(pair(a,b))].some(r=>['castAlias','profileBilingual'].includes(r))&&
      full(a)&&full(b)&&/[가-힣]/.test(a)!==/[가-힣]/.test(b))bilingual.set(b,a);
 }

 // Validate the upstream form hints against a unique roster, not against a prior suggestion.
 const middle=new Map(),variants=new Map(),knownForms=new Map(),byToken=new Map();
 for(const other of bilingual.keys())anchors.add(other);
 for(const name of anchors){
   const base=name.replace(/^([a-z'-]+) [a-z]\. ([a-z'-]+)$/,'$1 $2');
   if(name!==base)add(variants,base,name);
 }
 for(const [base,set] of variants){
   const longer=[...set][0];
   if(set.size===1&&anchors.has(base)&&!standalone.has(longer)&&!hard.has(longer)&&!forbid(longer,base)&&!actors.has(longer))middle.set(longer,bilingual.get(base)||base);
 }
 // 0.4.13 supplies the original spelling and a proposed full name per vote.
 // Validate before counting owners. A request alone cannot create a middle-name link.
 const roster=new Map(),soft=new Set();
 for(const p of people)add(roster,key(p.name).split(' ')[0],p);
 for(const d of decisions){
   if(!units.has(d.id))continue;
   for(const v of d.evidence||[]){
     if(!['title','author','signature'].includes(v.kind)||v.names.length!==1)continue;
     for(const c of v.choices||[]){
       if(c.via!=='omittedMiddle'||!c.known||key(c.raw)!==key(v.names[0]))continue;
       const k=key(c.raw),a=key(c.name),[first,mid,last,...tail]=a.split(' ');
       const pool=roster.get(first),p=pool?.size===1?[...pool][0]:null;
       if(!p||p.review||p.conflict||key(p.name)!==a||tail.length||!last||
         ![first,mid,last].every(x=>/^[가-힣]{1,12}$/.test(x))||k!==first+' '+last||
         standalone.has(k)||hard.has(a)||hard.has(k)||forbid(k,a)||forbid(first,a))continue;
       middle.set(k,a);link(p.name,c.raw,'omittedMiddle');
     }
   }
 }
 for(const a of anchors){
   const owner=bilingual.get(a)||middle.get(a)||a;
   for(const part of subsets(a))add(byToken,part,owner);
   if(standalone.has(owner)&&!blocked.has(owner))add(knownForms,owner,a);
 }
 for(const [s,t] of byToken)if(t.size>1){
   if(!ambiguous.has(s)&&!blocked.has(s)&&[...t].filter(x=>standalone.has(x)).length<2)soft.add(s);
   ambiguous.add(s);
 }
 // Use collapsed owners for initial and repeated bilingual checks as well.
 for(const [s,t] of byToken)if([...shorts.get(s)||[]].some(a=>middle.has(a)))shorts.set(s,t);
 for(const d of decisions){
   for(const v of d.evidence||[])for(const c of v.choices||[]){
    const k=key(c.raw),owner=key(c.name);
    if(!k||!owner||k===owner||standalone.has(k)||forbid(k,owner))continue;
    if(!knownForms.has(owner)){
      if(c.via==='short'&&/^[a-z]\. /i.test(k)&&byToken.get(k)?.size===1&&byToken.get(k).has(owner))link(c.name,c.raw,'uniqueInitial');
      if(c.via==='middle'&&middle.get(k)===owner)link(c.name,c.raw,'middleVariant');
      continue;
    }
    const forms=knownForms.get(owner);
    if(c.via==='middle'&&middle.get(k)===owner)link(c.name,c.raw,'castMiddle');
    if(['castShort','short','roomShort'].includes(c.via)&&byToken.get(k)?.size===1&&byToken.get(k).has(owner)&&
      [...forms].some(n=>subsets(n).includes(k))&&k.length>=2)link(c.name,c.raw,'castForm');
    if(c.via==='callsign'&&sources.some(s=>{
      const l=String(s.text??s).split(/\r?\n/).map(clean).filter(Boolean);
      return l.length<=18&&[...forms].some(n=>key(l[0]).startsWith(n+'(')||key(l[0]).startsWith(n+' ('))&&
        l.slice(1,5).some((x,i)=>key(x).match(/^(?:call\s*sign|code\s*name|콜사인|코드명)\s*:\s*(.+)$/)?.[1]===k&&
          l.slice(1,i+1).every(y=>/^(?:\d+세|[가-힣]{2,8}|(?:직업|나이|소속)\s*:.+)$/.test(y)&&!standalone.has(key(y))));
    }))link(c.name,c.raw,'profileCode');
   }
 }
 function uniqueInitial(s){
   if(!/^[a-z]\. /i.test(s)||standalone.has(s)||blocked.has(s)||ambiguous.has(s)||users.has(s))return null;
   const choices=shorts.get(s);
   if(choices?.size!==1)return null;
   const a=[...choices][0];
   if(forbid(a,s))return null;
   return bilingual.get(a)||a;
 }
 // A short owner is local to this one code. Require an independent
 // full-name credit for the same code and a unique bilingual profile.
 const givenOwners=new Map();
 const profiles=new Set(bilingual.values());
 function codeGiven(s,targets){
   if(!s||s.length<2||s.includes(' ')||standalone.has(s)||actors.has(s)||headers.has(s))return;
   const pool=byToken.get(s);
   if(pool?.size!==1)return;
   const a=[...pool][0];
   if(hard.has(s)&&(hard.get(s).size!==1||!hard.get(s).has(a)))return;
   if(!profiles.has(a)||!knownForms.has(a)||forbid(s,a)||
      ![...knownForms.get(a)].some(n=>n.startsWith(s+' '))||
      ![...targets].some(n=>n===a||bilingual.get(n)===a))return;
   return a;
 }
 for(const [alias,t]of hard)for(const owner of [...t]){
   const code=[...direct.get(pair(alias,owner))].some(s=>['headingCode','headingLabel','dialogueLabel','profileLabel'].includes(s));
   if(!code)continue;
   const given=codeGiven(owner,t);
   const a=bilingual.get(owner)||middle.get(owner)||uniqueInitial(owner)||given;
   if(!a||forbid(alias,owner)||forbid(owner,a)||forbid(alias,a))continue;
   if(given)add(givenOwners,alias,owner);
   t.delete(owner);t.add(a);add(direct,pair(alias,a),'scopedCode');
 }
 for(const [b,targets]of hard){
   const a=[...targets][0];
   const reason=forbid(a,b)||(targets.size!==1?'multipleOwners':standalone.has(b)?'castCollision':hard.has(a)||anchors.has(b)&&!bilingual.has(b)&&[...hard.values()].some(t=>t.has(b))?'aliasChain':null);
   if(reason)risks.set(b,reason);else index.set(b,a);
 }
 function root(s){return index.get(s)||s}
 function guard(a,b){
   const x=root(a),y=root(b);
   return forbid(a,b)||risks.get(a)||risks.get(b)||forbid(x,y)||forbid(a,y)||forbid(x,b);
 }
 function choose(alias,owner,why){
   if(!alias||alias===owner||guard(alias,owner)||index.has(alias)||index.has(owner)||standalone.has(alias)||anchors.has(alias)&&!uniqueInitial(alias))return;
   index.set(alias,owner);add(direct,pair(alias,owner),why);
 }
 for(const [s,targets] of shorts){
   if(targets.size!==1||ambiguous.has(s)||hard.has(s))continue;
   const a=[...targets][0];
   if(/^[a-z]\. /i.test(s)){
     if([...units.values()].some(r=>r.roots.includes(a)&&r.roots.includes(s))||bilingual.has(a)&&headers.has(s))choose(s,root(a),'uniqueInitial');
   }else if(s.length>=2&&a.startsWith(s+' ')&&standalone.has(a)&&[...bilingual.values()].includes(a)&&!actors.has(s)&&!standalone.has(s)){
     remember(label(a).split(' ')[0]);choose(s,a,'uniqueProfileGiven');
   }else if(s.length>=2&&a.startsWith(s+' ')&&examples.has(pair(s,a))&&headers.has(s)&&!actors.has(s)&&
     [...(observed.get(s)||[])].every(t=>t===a||cross(s,t)))choose(s,a,'shortAndFull');
 }
 // Paired requests can support a phonetic candidate only if they have independent IDs.
 for(const [a,targets] of observed){
   for(const b of targets){
     const ids=direction.get(a+'\t'+b),k=root(a);
     if(observed.get(b)?.has(a)||skeleton(a).length<3||ids.has('missing')||ids.size<2||!cross(a,b)||!headers.has(a)||actors.has(b)&&actors.has(a)||hard.has(b)||shorts.get(a)?.size>1)continue;
     if([...targets].some(t=>t!==b&&root(t)!==k))continue;
     if([...observed].some(([s,v])=>s!==a&&v.has(b)&&root(s)!==k))continue;
     if([...anchors].some(s=>s!==k&&s!==b&&cross(a,s.split(' ')[0])))continue;
     if(k!==a&&!k.startsWith(a+' '))continue;
     choose(b,k,'repeatedPhonetic');
   }
 }
 // If two independently present roles would fold into one, keep both for review.
 for(const [a,sets]of jointActors)if(index.has(a))for(const set of sets){
   for(const b of set)if(b!==a&&root(a)===root(b)){
     risks.set(a,'separateActors');if(index.has(b))risks.set(b,'separateActors');
   }
 }
 // A later negative assertion between two aliases invalidates both spokes.
 for(const k of negative.keys()){
   const [a,b]=k.split('\t');
   if(root(a)===root(b))for(const s of [a,b])if(index.has(s))risks.set(s,'groupConflict');
 }
 for(const k of risks.keys())index.delete(k);
 const reasons=(x,y)=>[...(direct.get(pair(x,y))||[])];

 // Count only aligned evidence for an existing request/author hypothesis.
 // No new person is extracted from body text. No vote feeds back into the index.
 const aligned=new Map();
 const probes=new Map();
 for(const id of examples.keys()){
   const [a,b]=id.split('\t');
   if(!/[가-힣]/.test(a)&&!/[가-힣]/.test(b))continue;
   for(const [alias,target] of index){
     if(!/^[a-z]{3,24}$/.test(alias)||!/Code|Label/.test(reasons(alias,target).join(' ')))continue;
     const ko=root(a)===target?b:root(b)===target?a:null;
     if(!ko||!/^[가-힣]{2,12}$/.test(ko)||guard(a,b)||root(ko)===target)continue;
     if(probes.size<128)probes.set(pair(ko,alias),{ko,alias,target});
   }
 }
 if(probes.size)for(const e of entries){
   const v=e.v5?.result||e.v5,text=e.text;
   if(!v?.rels||!v.rows||typeof text!=='string'||text.length>65536)continue;
   const lines=text.split(/\r?\n/);
   if(v.rows.some((r,i)=>text.slice(r.x,r.x+r.length)!==lines[i]))continue;
   function read(parts){
     const ans=[];
     for(const s of parts||[]){
       const row=v.rows[s.i];
       if(!row||!Number.isInteger(s.p)||!Number.isInteger(s.e)||s.p<0||s.e>row.length||s.e<=s.p)return '';
       ans.push(text.slice(row.x+s.p,row.x+s.e));
     }
     return key(ans.join(' '));
   }
   for(const r of v.rels){
     if(r.k!=='대응 후보'||r.zone!=='본문')continue;
     const left=new Set(read(r.A).match(/[a-z]+/g)||[]),right=read(r.B);
     for(const {alias,ko,target} of probes.values()){
       if(!left.has(alias)||!right.includes(ko))continue;
       if(!new RegExp('(?:^|[^가-힣])'+ko+'(?:은|는|이|가|을|를|와|과|야|의|에게|도|라고|한테|만|처럼)?(?:$|[^가-힣])').test(right))continue;
       add(aligned,pair(ko,target),clean(e.requestId)||'missing');
       add(aligned,pair(ko,alias),clean(e.requestId)||'missing');
     }
   }
 }
 function compare(left,right){
   const a=key(left),b=key(right),x=root(a),y=root(b);
   const ids=examples.get(pair(a,b)),count=ids?ids.size-Number(ids.has('missing')):0;
   const support=aligned.get(pair(x,y)),parallel=support?support.size-Number(support.has('missing')):0;
   const result=(state,reasons,name=null)=>({state,reasons:[...new Set(reasons)],name,count,parallel});
   if(!good(clean(left))||!good(clean(right)))return result('unknown',['invalidName']);
   const why=guard(a,b);
   if(why)return result('conflict',[why]);
   if(x===y)return result('same',a===b?['exact']:[...reasons(a,x),...reasons(b,y),...reasons(a,b)],label(x));
   if(standalone.has(x)&&standalone.has(y))return result('conflict',['separateCast']);
   const matches=subsets(x).includes(y)?y:subsets(y).includes(x)?x:subsets(a).includes(b)?b:subsets(b).includes(a)?a:null;
   if(matches&&shorts.get(matches)?.size>1)return result('conflict',['sharedPart']);
   const ev=[];
   if(parallel>=2)ev.push('parallelAlias');
   if(/^[가-힣]{2,6}$/.test(a)&&/^[가-힣 ]+$/.test(b)||/^[가-힣]{2,6}$/.test(b)&&/^[가-힣 ]+$/.test(a)){
    const p=a.split(' ')[0],q=b.split(' ')[0];
    if(p.length===q.length&&p.length>=2&&[...p].filter((c,i)=>q[i]!==c).length===1)ev.push('possibleTypo');
   }
   if(matches)ev.push('shortForm');
   if(cross(a,b))ev.push('phonetic');
   if(count)ev.push(count>1?'repeat':'singleRequest');
   if(ev.some(s=>s!=='singleRequest'))return result('candidate',ev);
   return result('unknown',ev.length?ev:['noEvidence']);
 }
 function resolve(value){
   const k=key(value),r=root(k);
   if(!good(clean(value)))return {state:'unknown',name:null,reasons:['invalidName']};
   const why=guard(k,r);
   if(why==='aliasChain')return {state:'candidate',name:null,reasons:['aliasChain']};
   if(why==='ambiguous'&&soft.has(k)&&!hard.has(k))return {state:'candidate',name:null,reasons:['multipleForms']};
   if(why)return {state:'conflict',name:null,reasons:[why]};
   if(k===r)return {state:'unknown',name:clean(value),reasons:['noLink']};
   return {state:'same',name:label(r),reasons:reasons(k,r)};
 }
 const links=[...index].map(([a,b])=>({alias:label(a),...compare(a,b)}));
 const checks=[...new Set([...examples.keys(),...direct.keys(),...negative.keys(),...aligned.keys()])].map(k=>{
   const [a,b]=k.split('\t');return {left:label(a),right:label(b),...compare(a,b)};
 });
 function codeOwner(c){
   if(!c?.ownerForms||c.ownerForms.length<2)return;
   const k=key(c.raw),a=index.get(k);
   if(!a||guard(k,a)||!profiles.has(a)||!reasons(k,a).some(r=>/Code$/.test(r)))return;
   // No blind union of aliases. Every spelling from either parser must
   // independently match the verified owner, including quoted nicknames.
   for(const name of c.ownerForms){
     const n=key(name);
     if(guard(n,a)||forbid(n,k)||root(n)!==a&&!givenOwners.get(k)?.has(n))return;
   }
   return label(a);
 }
 return {roomId,compare,resolve,links,checks,codeOwner};
}
function apply(room,decisions){
 return decisions.map(d=>{
   if(d.roomId!=null&&d.roomId!==room.roomId)throw Error('decision room mismatch');
   const original={...d,identityChanged:false};
   // Reconsider only the unresolved code, never an unrelated title or a
   // competing request. Require all remaining direct credits to agree.
   if(d.state==='review'&&d.evidence?.length&&(d.reason==='ambiguousOrPersona'||d.pendingCode)){
     const direct=d.evidence.filter(v=>v.kind!=='request');
     const uncertain=d.pendingCode?[d.pendingCode]:direct.flatMap(v=>(v.choices||[]).filter(c=>c.reason));
     const owner=room.codeOwner?.(uncertain[0]);
     if(owner&&direct.length&&uncertain.every(c=>room.codeOwner(c)===owner)&&
        d.evidence.every(v=>v.kind==='request'&&d.pendingCode||
          v.choices?.length===1&&room.compare(v.choices[0].raw,owner).state==='same'&&
          (!v.choices[0].reason||uncertain.includes(v.choices[0])))){
       const evidence=d.evidence.map(v=>({...v,choices:v.choices.map(c=>uncertain.includes(c)?
         {raw:c.raw,name:owner,known:true,via:'scopedCode',ownerReason:'sameProfile',ownerCount:c.ownerCount}:c)}));
       const callCheck={state:'same',reason:'sameProfile',owners:uncertain[0].ownerCount};
       return {...d,evidence,state:'suggested',reason:d.pendingCode?'codeFirst':'identitySupported',
         names:[owner],identityNote:['scopedCode'],identityChanged:true,callCheck,
         ...(d.pendingCode?{callSign:d.pendingCode.raw,pendingCode:undefined}:{})};
     }
   }
   if(d.state==='suggested'&&d.reason==='codeFirst'&&d.callSign&&d.names.length===1){
     const rel=room.compare(d.callSign,d.names[0]);
     if(rel.state==='conflict')return {...original,state:'review',identityChanged:true,identityNote:'blocked',
       identity:rel,callCheck:{state:'review',reason:rel.reasons[0],owners:null}};
   }
   const names=d.names||[];
   if(names.length!==1){
     if(d.state==='suggested'&&names.some(n=>room.resolve(n).state==='conflict'))return {...original,state:'review',identityNote:'blocked',identityChanged:true};
     return original;
   }
   const mapped=room.resolve(names[0]);
   const votes=d.evidence||[];
   const requests=votes.filter(v=>v.kind==='request').flatMap(v=>v.names);
   const direct=votes.filter(v=>v.kind!=='request');
   const matches=direct.length&&direct.every(v=>v.names.length===1&&room.compare(v.names[0],names[0]).state==='same');
   // Compare explicit assertions even when neither endpoint has an alias.
   const opposed=direct.some(v=>(v.choices||[]).some(c=>{
     if(key(c.name)!==key(names[0])||!c.raw)return false;
     const rel=room.compare(c.raw,c.name),raw=room.resolve(c.raw);
     if(rel.reasons.some(r=>['different','userSeparate','separateActors','separateCast'].includes(r)))return true;
     return rel.state==='conflict'&&raw.state!=='candidate'||
       raw.state==='same'&&room.compare(raw.name,names[0]).reasons.includes('separateCast');
   }));
   if(d.state==='suggested'&&(opposed||mapped.state==='conflict'||direct.some(v=>v.names.some(n=>room.resolve(n).state==='conflict'))))
     return {...original,state:'review',identityChanged:true,identityNote:'blocked'};
   if(d.reason==='possibleTypo'||d.reason==='unitOverTypo')return {...original,identityNote:'typoOnly'};
   if(d.state==='suggested'){
     if(mapped.state!=='same'||!matches)return original;
     return {...original,names:[mapped.name],identityChanged:true,identityNote:mapped.reasons};
   }
   if(!['requestConflict','spellingPending'].includes(d.reason)||d.state!=='review'||requests.length!==1||!matches||!direct.some(v=>['author','title'].includes(v.kind)))return original;
   const relation=room.compare(requests[0],names[0]);
   if(relation.state!=='same'||relation.reasons.includes('exact'))return {...original,identity:relation};
   return {...original,state:'suggested',reason:'identitySupported',names:[relation.name],identityChanged:true,identity:relation};
 });
}
// Feed only the original output of AuthorAdapter.analyze, never an adapted result.
function adapt413(result,{roomId,entries,ctx,cast,sources=[],manual=[],distinct=[]}){
 const input=result.decisions;
 if(ctx?.mixed||!clean(roomId))return {...result,identityStatus:'skipped'};
 if(!Array.isArray(entries)||entries.length!==input.length||entries.some((e,i)=>e.id!==input[i].id))
   throw Error('entry and decision mismatch');
 const people=cast?.people||[];
 const blocked=people.filter(p=>p.conflict).flatMap(p=>(p.evidence||[]).flatMap(e=>e.aliases||[]));
 const room=build({roomId,entries,decisions:input,cast:{...cast,people,
   ambiguous:[...(cast?.ambiguous||[]),...blocked.map(token=>({token}))]},
   messages:ctx?.messages||[],persona:result.persona||ctx?.persona||[],sources:sources||[],manual,distinct});
 // The observed-name panel should use the same verified code owner.
 const codes=new Map();
 for(const d of input)for(const v of d.evidence||[])for(const c of v.choices||[]){
   if(!c.ownerForms)continue;
   const owner=room.codeOwner(c);
   if(owner)codes.set(key(c.raw),owner);
 }
 const candidates=codes.size&&result.candidates?result.candidates.map(c=>{
   const canonical=codes.get(key(c.name));
   return canonical?{...c,canonical,review:false}:c;
 }):result.candidates;
 return {...result,candidates,decisions:apply(room,input),identityStatus:'applied'};
}
return {build,apply,adapt413,actorNames,readLabels};
})();
  function analyzeRoomAuthors(roomId,entries,ctx,cast,extra=[],sources=[]){
    const base=AuthorAdapter.analyze(entries,ctx,cast,extra,sources);
    try{return {...RoomIdentity.adapt413(base,{roomId,entries,ctx,cast,sources}),beforeIdentity:base.decisions}}
    catch{return {...base,identityStatus:'fallback'}}
  }

  const AuthorAdapter=(()=>{
    const strings=v=>(Array.isArray(v)?v:[v]).map(x=>typeof x==='string'?x:x?.name)
      .filter(x=>typeof x==='string'&&x.trim()).map(x=>x.trim());
    const diaryId=e=>'d:'+JSON.stringify([e.requestId,e.responseId,e.order]);
    const messageId=id=>'m:'+id;
    // Reconstruct each individual envelope in original message coordinates only.
    // The gaps inside the envelope include pre-cleanup markup and seam repetitions.
    function rawUnits(item,entries){
      const {link,response}=item.source;
      const parts=link?.parts?.length?link.parts:[response];
      let index=-1,end=0;
      const raw=[];
      for(const e of entries){
        const first=e.sources[0],last=e.sources.at(-1);
        if(!first)return [];
        for(const r of e.sources){
          const p=parts[r.index];
          if(!p||p.id!==r.messageId||r.index<index||(index===r.index&&r.start<end)||
            r.start<0||r.end>p.text.length||r.end<=r.start||
            p.text.slice(r.start,r.end)!==e.body.slice(r.offset,r.offset+r.end-r.start))return [];
          index=r.index;end=r.end;
        }
        const slices=[];
        for(let i=first.index;i<=last.index;i++){
          const text=parts[i].text;
          slices.push(text.slice(i===first.index?first.start:0,i===last.index?last.end:text.length));
        }
        raw.push(slices.join('\n'));
      }
      return raw;
    }
    function units(item,split,commands){
      const raw=rawUnits(item,split.entries);
      return split.entries.map(e=>{
        const id=diaryId(e);
        const entry=DiaryAuthors.fromSection(e,{id,count:split.entries.length,text:e.body,
          rawUnit:raw[e.order-1],requestId:messageId(e.requestId),request:e.origin.requestText,commands});
        // Only descriptions actually attached to this unit, never a neighbouring entry.
        const desc=/^[#*\s\[【]*[가-힣A-Za-z .'-]{1,35}(?:이|가)\s*(?:직접\s*)?(?:쓴|작성한|남긴)\s*(?:일기|다이어리)/;
        entry.description=[...e.labels,...e.body.split(/\r?\n/,2)].filter(x=>desc.test(x)).join('\n');
        const headers=e.body.split(/\r?\n/).filter(l=>/^\s*#{1,6}\s+.{1,42}의\s*(?:일기장?|다이어리)\s*$/.test(l));
        if(headers.length>1)entry.fence+='\n'+headers.join('\n');
        return entry;
      });
    }
    function context(history,commands,extract=false){
      const messages=new Map(),persona=new Set(),accounts=new Set(),reject=new Set(),keep=new Set();
      for(const u of history?.results||[]){
        if(u.pair)keep.add(u.pair.a.id);
        for(const p of u.link?.parts||[])if(!u.link.provisional)keep.add(p.id);
        for(const c of u.options||[])if(c.a!==u.pair?.a)reject.add(c.a.id);
      }
      // Collector rows run from newest to oldest. Ignore superseded branches.
      const rows=history?.rows||[];
      for(const m of rows){
        const r=m.raw||{};
        if(!m.id||m.pending||r.quoted||r.isDeleted||r.isError||r.deletedAt||r.isActive===false)continue;
        if(m.role==='user'&&r.userId)accounts.add(String(r.userId));
        if(m.role==='ai'&&!keep.has(m.id)&&r.regenerated===true)reject.add(m.id);
      }
      let changed=true;
      while(changed){
        changed=false;
        for(const m of rows){
          if(m.role!=='ai'||reject.has(m.id)||keep.has(m.id))continue;
          const r=m.raw||{};
          if([r.parentMessageId,r.replyToMessageId,r.continuationOf].some(x=>x&&reject.has(String(x)))){
            reject.add(m.id);changed=true;
          }
        }
      }
      for(const m of rows){
        const r=m.raw||{};
        if(!m.id||messages.has(m.id)||m.pending||r.quoted||r.isDeleted||r.isError||r.deletedAt||r.isActive===false||
          !['user','ai'].includes(m.role)||reject.has(m.id)&&!keep.has(m.id))continue;
        const local=[];
        if(m.role==='user'){
          for(const v of [r.persona,r.personaName,r.persona?.aliases,r.userPersona,r.userPersona?.aliases,r.personaAliases,r.userPersonaName])
            for(const name of strings(v)){persona.add(name);local.push(name)}
        }
        const speaker=typeof r.speaker==='string'&&!/^(ai|assistant|character|bot|user|human)$/i.test(r.speaker)?r.speaker:'';
        messages.set(m.id,{id:messageId(m.id),role:m.role==='user'?'user':'assistant',text:m.text,commands,
          speaker,characters:strings(r.characters),...(extract?{number:m.number,local}:null)});
      }
      return {messages:accounts.size>1?[]:[...messages.values()],persona:[...persona],mixed:accounts.size>1,
        ...(extract?{account:accounts.size===1?fingerprint([...accounts][0]):null}:null)};
    }
    function analyze(entries,ctx,cast,extra=[],sources=[]){
      const persona=[...new Set([...ctx.persona,...extra])];
      const blocked=cast?.people?.filter(p=>p.conflict).flatMap(p=>p.evidence?.flatMap(e=>e.aliases||[])||[])||[];
      const data={...cast,people:cast?.people||[],ambiguous:[...(cast?.ambiguous||[]),...blocked.map(token=>({token}))]};
      const result=DiaryAuthors.analyze({entries,cast:data,sources,messages:ctx.messages,persona});
      return {...result,persona,castCount:data.people.length,sourceCount:sources.length};
    }
    return {units,context,analyze,diaryId};
  })();


  // Sparse, room-local observations. Never persist generated names, dialogue
  // text, or a reader's temporary persona. Resolve against the current cast.
  const AuthorEvidence=(()=>{
    const version=1;
    function take(m){
      const row={id:m.id,number:m.number,role:m.role};
      function set(key,values){
        if(values.length)row[key]=values;
      }
      if(m.role==='user'){
        set('asks',DiaryAuthors.requestNames(m.text,m.commands));
        set('persona',[...new Set(m.local)]);
      }else{
        set('observed',DiaryAuthors.observeNames(m));
        set('aliases',DiaryAuthors.aliasPairs(m.text));
        set('spellings',DiaryAuthors.spellings(m.text));
        set('actors',RoomIdentity.actorNames(m));
        const labels=[];
        RoomIdentity.readLabels(m.text,'dialogue',(...parts)=>labels.push(parts));
        set('labels',labels);
      }
      return Object.keys(row).length>3?row:null;
    }
    function saved(book){
      const e=book?.authorEvidence;
      if(e?.version!==version||e.room!==book.id||e.end!==book.count||
         !Number.isSafeInteger(e.start)||e.start<1||e.start>e.end+1||!Array.isArray(e.rows))return null;
      return e;
    }
    // A partial scan is meaningful only within the same account and branch.
    // The overlap itself has already been verified by tryWindow.
    function compatible(book,rows,added){
      const e=saved(book);
      if(!e)return true;
      if(e.mixed)return false;
      const ids=new Set(rows.filter(m=>m.role==='user'&&m.raw?.userId).map(m=>fingerprint(String(m.raw.userId))));
      if(ids.size>1||ids.size===1&&e.account!==[...ids][0])return false;
      if(added){
        const appended=new Set(rows.slice(0,added).map(m=>'m:'+m.id));
        if(e.rows.some(r=>appended.has(r.id)))return false;
        if(e.branch!=null&&rows.slice(0,added).some(m=>m.branch!=null&&m.branch!==''&&m.branch!==e.branch))return false;
      }
      return true;
    }
    function capture(old,book,run,commands){
      const prev=saved(old),partial=!!run.d.partial;
      const ctx=AuthorAdapter.context(run,commands,true);
      const start=1+(run.offset||0);
      const merge=partial&&prev&&!ctx.mixed&&!prev.mixed&&
        (!ctx.account||ctx.account===prev.account)&&prev.room===book.id;
      // Older rows before the confirmed request boundary have not changed.
      // Do not reclassify a cut-off answer from the edge of the overlap.
      const from=merge?Math.max(run.cut,prev.start):start;
      const rows=[],seen=new Set();
      for(const m of ctx.messages){
        if(m.number<from)continue;
        const fact=take(m);
        if(fact){rows.push(fact);seen.add(m.id)}
      }
      if(merge)for(const r of prev.rows)if(r.number<from&&!seen.has(r.id))rows.push(r);
      const comparable=prev&&prev.room===book.id&&(!ctx.account||prev.account===ctx.account);
      const prior=new Map((comparable?prev.rows:[]).map(r=>[r.id,r]));
      const delta={added:0,updated:0,removed:0,kept:0};
      for(const r of rows){
        const b=prior.get(r.id);prior.delete(r.id);
        if(!b)delta.added++;
        else if(b===r||JSON.stringify(b)===JSON.stringify(r))delta.kept++;
        else delta.updated++;
      }
      delta.removed=prior.size;
      const branch=run.rows.find(m=>m.branch!=null&&m.branch!=='')?.branch??(merge?prev.branch:null);
      return {version,room:book.id,branch,account:ctx.account||(merge?prev.account:null),mixed:ctx.mixed,
        start:merge?prev.start:start,end:book.count,from,rows,delta};
    }
    function restore(book,commands){
      const e=saved(book);
      if(!e)return {messages:[],persona:[],mixed:false,source:'savedOnly'};
      const same=book.commands===JSON.stringify(commands);
      const messages=e.mixed?[]:same?e.rows:e.rows.filter(m=>m.role!=='user');
      const persona=e.mixed?[]:[...new Set(e.rows.flatMap(m=>m.persona||[]))];
      return {messages,persona,mixed:e.mixed,source:'savedEvidence',
        coverage:{version,range:[e.start,e.end],complete:e.start===1&&!e.mixed,
          updatedFrom:e.from,observations:messages.length,personaCount:persona.length,
          account:e.mixed?'mixed':e.account?'single':'unavailable',commandsMatch:same,delta:e.delta}};
    }
    return {capture,restore,compatible};
  })();

/* DiaryList 0.1.0. Local, read-only. */
const DiaryDate=(()=>{
'use strict';
const months='jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
const ord='first second third fourth fifth sixth seventh eighth ninth tenth eleventh twelfth thirteenth fourteenth fifteenth sixteenth seventeenth eighteenth nineteenth twentieth twenty-first twenty-second twenty-third twenty-fourth twenty-fifth twenty-sixth twenty-seventh twenty-eighth twenty-ninth thirtieth thirty-first'.split(' ');
const mon='(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\\.?';
const day='(?:\\d{1,2}(?:st|nd|rd|th)?|'+ord.join('|')+')';
const pad=n=>('0'+n).slice(-2);
const valid=(y,m,d)=>m>=1&&m<=12&&(!d?d==null:d>0&&d<=[31,(!y||y%4===0&&(y%100!==0||y%400===0))?29:28,31,30,31,30,31,31,30,31,30,31][m-1]);
function scan(line){
 const out=[];
 function add(re,fn){
  for(const m of line.matchAll(re)){
   const start=m.index,end=start+m[0].length;
   if(out.some(o=>start<o.end&&end>o.start))continue;
   const [year,month,date,issue]=fn(m);
   const yy=year?.length===2?year:null,y=yy||!year?null:+year;
   const mo=month==null?null:+month,d=date==null?null:+date;
   const reason=issue||((mo!==null&&!valid(y,mo,d))?'invalid':yy?'shortYear':null);
   out.push({raw:m[0],start,end,year:y,month:mo,day:d,yy,reason});
  }
 }
 add(/(?<!\d)(?:\d{0,3}[Xx?]{1,4}|\d{4})\s*년\s*(?:\d{1,2}|[Xx?]+)\s*월\s*[Xx?]+\s*일/g,()=>[null,null,null,'masked']);
 add(/(?<!\d)(\d{2,4})\s*년\s*(\d{1,2})\s*월(?:\s*(\d{1,2})\s*일)?/g,m=>m.slice(1));
 add(/(?<![\d.])(\d{2,4})\s*([.\/-])\s*(\d{1,2})\s*\2\s*(\d{1,4})(?!\d)/g,m=>m[4].length>2?[m[4],null,null,'order']:[m[1],m[3],m[4]]);
 add(/(?<!\d)(\d{1,2})\s*월\s*(\d{1,2})\s*일/g,m=>[null,m[1],m[2]]);
 add(/(?<!\d)(\d{4})[-./](\d{1,2})(?!\d|[./]\s*\d)/g,m=>[m[1],m[2]]);
 add(/(?<!\d)(?:\d{2}[Xx?]{2}|[Xx?]{4})\s*년\s*\d+\s*월(?:\s*\d+\s*일)?/g,()=>[null,null,null,'masked']);
 add(/(?<!\d)(\d{3,4})\s*(?:봄|여름|가을|겨울)/g,m=>[m[1],null,null,'season']);
 add(/(?:제국력|황력|왕국력|제국 달력|건국력|성력)\s*\d{1,5}(?![\d년])/g,()=>[null,null,null,'custom']);
 add(/(?<!\d)(\d{1,2})\s*월(?!\s*\d)/g,m=>[null,m[1]]);
 add(/(?<!\d)(\d{1,2})\s*일(?![가-힣])/g,m=>[null,null,m[1],'dayOnly']);
 add(/(?:왕국력|제국력|건국력|성력|황력)\s*\d{1,4}년(?:\s*\d+월\s*\d+일)?/g,()=>[null,null,null,'custom']);
 add(/(?<=날짜[:：] |작성일[:：] |Date: |DATE: )(?:오늘|어제|그제|내일|yesterday|today|tomorrow)/gi,()=>[null,null,null,'relative']);
 const mn=s=>months.indexOf(s.toLowerCase().slice(0,3))+1;
 const dn=s=>parseInt(s,10)||ord.indexOf(s.toLowerCase())+1;
 add(new RegExp('\\b('+mon+')\\s+(?:the\\s+)?('+day+')\\b(?:,?\\s+(\\d{4})\\b)?','gi'),m=>[m[3],mn(m[1]),dn(m[2])]);
 add(new RegExp('\\b('+day+')\\s+('+mon+')(?:,?\\s+(\\d{4})\\b)?','gi'),m=>[m[3],mn(m[2]),dn(m[1])]);
 add(new RegExp('\\b(?:early |late |mid[- ])?('+mon+'),?\\s+(\\d{4})\\b','gi'),m=>[m[2],mn(m[1])]);
 add(/(?<!\d)(\d{3,4})\s*년(?!\s*[\dXx?])/g,m=>[m[1]]);
 add(/(?<!\d)(\d{1,2})[./](\d{1,2})(?![\d./])/g,m=>[null,m[1],m[2],'order']);
 add(/(?<!\d)(\d{4})(?=\s*(?:$|[\]】]))/g,m=>[m[1]]);
 return out.sort((a,b)=>a.start-b.start);
}
function extract(u={}){
 const candidates=[],notes=[];
 function read(text,src){
  const lines=String(text||'').split(/\r?\n/);
  let content=0;
  for(let i=0;i<lines.length;i++){
   const l=lines[i];if(!l.trim()||l.length>2000||/https?:\/\//.test(l))continue;
   const status=src==='status'||/♻|(?:상태창|INFO)\s*[:|：]|[│|｜].{0,12}\d+턴|[📆📅].{0,55}[|｜│].*📍/iu.test(l);
   if(src==='excluded'&&!status&&!/[📅📆].{0,45}\d{1,2}:\d{2}/u.test(l))continue;
   for(const o of scan(l)){
    const pre=l.slice(0,o.start),post=l.slice(o.end);
    const marker=/(?:\bDATE|ENTRY|날짜|작성일|일자)\s*[:：|]?\s*$|[📆📅][^\p{L}\d]*$/iu.test(pre);
    const lead=!/[\p{L}\d]/u.test(pre.replace(/(?:--[o@-]+|\(_\)|[o@]-+|(?:mon|tues|wednes|thurs|fri|satur|sun)day,?)/gi,''));
    const recall=/회상|사건일|생일은|과거의|기억하|anniversary|deadline|flashback/i.test(pre)||/^(?:에|엔|부터|까지|을|를|의|은|는|이었|이었다|였|이 되| 전| 후|간)/.test(post);
    const scoped=src==='title'||src==='fence'||src==='signature';
    const standalone=/^\s*[\[【]\s*$/.test(pre)&&/^\s*\.?\s*[\]】]/.test(post);
    const authorDate=standalone||/(?:왕국력|제국력|건국력|성력|황력)\s*$/.test(pre)&&i<6||src==='signature'||(marker||lead||scoped)&&!recall&&(scoped||content<5&&i<32||/작성일|signed|서명/i.test(pre));
    if(/(?:왕국력|제국력|건국력|성력|황력)\s*$/.test(pre))o.reason='custom';
    const role=src==='request'?'request':status||src==='excluded'?'status':authorDate?'diary':'mention';
    if(role==='mention'&&candidates.filter(x=>x.role==='mention').length>=4)continue;
    candidates.push({...o,source:src,line:i+1,role});
    if(role==='diary'&&/(?:\(\s*\?|아마|I think|불확실)/i.test(post.slice(0,20)))notes.push('uncertain');
    if(role==='diary'&&/아니.{0,14}\d|(?:→|~|～|–)\s*\d/.test(post))notes.push('boundary');
   }
   if(/[가-힣a-z]{2}/i.test(l)&&!/[║═]|[📅📆]|DATE\s*:|WEATHER|TOP SECRET|PROPERTY OF|CALLSIGN|FLIGHT LOG|PRIVATE LOG|KEEP OUT|EYES ONLY|일기|다이어리/i.test(l))content++;
  }
 }
 for(const k of ['title','fence','text','signature','request','status','excluded'])read(u[k],k);
 const own=candidates.filter(o=>o.role==='diary'),context=candidates.filter(o=>o.role==='status'&&!o.reason&&o.year&&o.day);
 const blank={state:'none',raw:null,value:null,reason:'noDiaryDate',candidates,notes};
 if(!own.length)return blank;
 const a=own[0],base={...blank,raw:a.raw,source:a.source,line:a.line,state:'held'};
 const hold=reason=>({...base,reason});
 if(own.some(b=>b.reason&&b.reason!=='shortYear'))return hold(own.find(b=>b.reason&&b.reason!=='shortYear').reason);
 if(notes.includes('uncertain'))return hold('uncertain');
 if(notes.includes('boundary')||own.some(b=>b.month!==a.month||b.day!==a.day||b.year&&a.year&&b.year!==a.year||b.yy&&a.yy&&b.yy!==a.yy||b.year&&a.yy&&!String(b.year).endsWith(a.yy)||b.yy&&a.year&&!String(a.year).endsWith(b.yy)))return hold('conflict');
 
 let y=a.year||own.find(b=>b.year)?.year||null,via=null;
 if(a.yy&&!y){
   const validYears=[...new Set([...own,...context].filter(b=>!b.reason&&b.year>=1000&&b.month===a.month&&b.day===a.day&&String(b.year).endsWith(a.yy)).map(b=>b.year))];
   if((u.count>1&&!own.some(b=>b.year))||validYears.length!==1||context.some(b=>b.year!==validYears[0]||b.month!==a.month||b.day!==a.day))return hold('shortYear');
   y=validYears[0];via=own.some(b=>b.year===y)?'diary':'status';
 }
 if(context.some(b=>y&&y!==b.year||a.month&&a.month!==b.month||a.day&&a.day!==b.day))notes.push('statusDiffers');
 const value=(y?String(y):'-')+(a.month?'-'+pad(a.month):'')+(a.day?'-'+pad(a.day):'');
 return {...base,state:y&&a.day?'full':'partial',value,year:y,month:a.month,day:a.day,via,reason:null,calendar:'asWritten'};
}
return {extract,scan};
})();

const DiaryExcerpt=(()=>{
'use strict';
function cut(s,max){
 const chars=typeof Intl!=='undefined'&&Intl.Segmenter?new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(s):s;
 let n=0,t='';
 for(const part of chars){if(n++===max)return {text:t.trimEnd()+'…',truncated:true};t+=part.segment??part}
 return {text:t,truncated:false};
}
function plain(s){
 return s.replace(/!\[[^\]]*\]\([^)]*\)/g,'').replace(/\[([^\]]+)\]\([^)]*\)/g,'$1')
 .replace(/<[^>\n]{1,250}>/g,'').replace(/https?:\/\/\S+/g,'').replace(/^[\s│┃║|>▌#*•◈◆◇▪■▶➤★☆✦✧☞─━═]+|[\s│┃║|]+$/gu,'')
 .replace(/(\*\*|__|~~|[\x60*])(.+?)\1/g,'$2').replace(/^[\x60*~]+|[\x60*~]+$/g,'').replace(/\s+/g,' ').trim();
}
function extract(u={},limit=80){
 const text=String(u.text||''),raw=text.split(/\r?\n/),v=u.v5?.result||u.v5;
 const valid=(v?.rows?.length===raw.length||v?.rows?.length===raw.length-1&&raw.at(-1)==='')&&v.rows.every((r,i)=>text.slice(r.x,r.x+r.length)===raw[i]);
 const translations=new Set(),pool=[];
 if(valid)for(const rel of v.rels||[])if(rel.k==='대응 후보'&&rel.zone==='본문')for(const b of rel.B)translations.add(b.i);
 const dates=new Set((u.date?.candidates||[]).filter(c=>c.source==='text'&&c.role!=='mention').map(c=>c.line-1));
 const firstDate=Math.min(...(u.date?.candidates||[]).filter(c=>c.source==='text'&&c.role==='diary').map(c=>c.line-1));
 const labels=[u.title,u.fence].filter(Boolean).flatMap(t=>String(t).split('\n')).map(plain);
 let suppress=null;
 for(let i=0;i<raw.length;i++){
  let l=raw[i].trim();
  if(suppress){if(l.includes(suppress))suppress=null;continue}
  if(/^(?:\x60{3,}|~~~)/.test(l)){if(/^(?:\x60{3,}|~~~)\s*(?:info|status|상태창|유저정보|svg|css|script)\s*$/i.test(l))suppress=l.slice(0,3);continue}
  if(/<(?:svg|script|style)\b/i.test(l)){let end='</'+l.match(/<(svg|script|style)/i)[1]+'>';if(!l.includes(end))suppress=end;continue}
  if(!l||/^(?:\[\s*\/\s*\]:|<!--|!\[)/.test(l))continue;
  if(dates.has(i)){
    const c=u.date.candidates.find(c=>c.line===i+1&&c.source==='text'&&c.role==='diary');
    if(!c||!/^(\*{0,2})\[/.test(l)||!/^\]\**\s+\p{L}/u.test(l.slice(c.end)))continue;
    l=l.slice(c.end).replace(/^\]\**\s+/,'');
  }
  if(i<firstDate&&firstDate<25&&!/^\s*(?:[-*]\s*)?\[[ x✓]\]/.test(l)&&!/(?:서명|signed)/i.test(raw[firstDate]))continue;
  if(/(?:←|<-|->|TOUCH THIS|IF FOUND|손대면|손대지|건드리면|^.{0,8}(?:상태|작전명|작전 보고|목표물|상황 보고|작전 보고서)\s*[:：])/.test(l))continue;
  if(i>0&&/^\s*\(/.test(l)&&/weather|mood|location|BGM|DATE\s*:|PROPERTY OF|^\s*[★■◆▶]/i.test(raw[i-1]))continue;
  let s=plain(l);
  if(translations.has(i)&&/[A-Za-z]/.test(s)&&/\([^)]*[가-힣]/.test(s)&&!/^(\d+[.)]\s*)?[A-Z '\d:.-]{6,}\s*\(/.test(s)){
    const idx=s.search(/\([^)]*[가-힣]/);
    if((s.slice(idx).match(/[가-힣]/g)||[]).length>=8)s=s.slice(idx);
  }
  if(/^[a-z]/.test(s)&&i>0&&/[a-z,]$/i.test(raw[i-1].trim())&&!/[가-힣]/.test(s))continue;
  if(/^\(?\d+[.)]\s+/.test(s)&&!/[.!?다요][).!?]*$/.test(s))continue;
  if(/^[^가-힣]{0,6}(?:상태|작전명|작전 보고|목표물|상황 보고|작전 보고서)\s*[:：]/.test(s))continue;
  const tags=valid?v.rows[i]?.k||[]:[];
  if(!/\p{L}/u.test(s)||labels.includes(s)||/^[─━═=┌└╚╔╭╰]/.test(s))continue;
  if(/^(?:\[\s*)?(?:\p{Extended_Pictographic}\uFE0F?\s*)?(?:날짜|시간|날씨|기분|상태창|상태|장소|위치|작성자|작성일|일자|서명|제목|이름|작성|컨디션|감정|복장|의상|유저정보|정보|DATE|BGM|MUSIC|MOOD|WEATHER|STATUS|LOCATION|TIME|PROPERTY OF|PROP|PILOT|CALL\s?SIGN|FUEL|AUTHOR|HOST|ENTRY|INFO|SIGNED|RANK|CURRENT [A-Z ]{2,20}|[A-Z ]{2,24})\s*[:：|｜]/u.test(s)
    ||/^(?:[\W_]*)(?:date|weather|mood|bgm|location|host|property of|prop|pilot|time|signed|entry|status|by)\s*[:： ]/i.test(s)
    ||/^(?:[📖📓📅📆🗓🌤☀☁🌧💭📝📍🔒⚠🎵]|맑음|흐림|비옴|♻|(?:\d{1,4}[년./-]){2}|[[(]?\d+월\s*\d+일)/u.test(s)
    ||/^(?:[\[(]?\s*)?(?:날씨|기분|위치|장소|시간|날짜|서명|작성자|제목)\s*[:：]/.test(s)
    ||/^(?:\[.*\]|【.*】|[-=_\s]+)$/.test(s)&&!/\[[ xX✓✔]\]/.test(s)
    ||/^.{0,30}(?:의\s*일기(?:장)?|일기장|다이어리|육아일기|일기)$/.test(s)
    ||/^(?:.{0,40}'s (?:private )?(?:diary|journal|log)|dear diary[,! .]*$|(?:#|제)\s*\d+\s*(?:장|화))/i.test(s))continue;
  const check=/^(?:[-+*]\s*)?(?:\[[ xX✓✔]\]|[☐✅☑✓✔])\s*/u;
  const task=check.test(s);
  if(task)s=s.replace(check,'').trim();
  const hang=(s.match(/[가-힣]/g)||[]).length,eng=(s.match(/[a-z]/ig)||[]).length;
  const trans=hang>=3&&(translations.has(i)||/^\(.*\)$/.test(s)&&/[a-z]{2}/i.test(raw[i-1]||''));
  if(trans&&s.startsWith('('))s=s.slice(1).replace(/\)$/,'');
  const art=tags.includes('그림')||/[-_=]{3}|[─━═]{3}|[_\\]{2}|<--|-->|\(_\)|\|.*\||[╔╚]/.test(l);
  const meta=/TOP SECRET|PROPERTY OF|DO NOT TOUCH|CLASSIFIED|KEEP OUT|EYES ONLY|PRIVATE LOG|FLIGHT LOG|^.{0,10}(?:[A-Z]\s+){4}|^.{0,6}[\[(].{1,65}[\])]\s*$/.test(s);
  if(!task&&(art||meta||eng>6&&!/[a-z]/.test(s)&&hang<5||/^(?:#+\s|[\[■★◆]|[0-9]{1,2}[.)]\s)/.test(l)&&s.length<85))continue;
  if(/^(?:.{0,20}(?:사후 기록|보고서|기록용|개인용)\s*[.·/]|.{0,15}서류 아님)/.test(s))continue;
  if(!s||!/\p{L}/u.test(s))continue;
  s=s.replace(/^[-+]\s+/,'');
  const score=(task?1:hang>=5?7:eng>=12?5:3)+(trans?2:0)+(s.length>=18?2:0)-Math.min(i,90)*.025;
  pool.push({s,i,score,kind:task?'checklist':trans?'translation':'body',hang,eng});
 }
 if(!pool.length)return {text:'',kind:'empty',lines:[],truncated:false};
 const start=pool[0].i,window=pool.filter(p=>p.i<=start+18);
 let best=window.reduce((a,b)=>b.score>a.score?b:a);
 let picked=[best];
 for(const p of pool){
  if(p.i<=best.i)continue;
  if(p.i-picked.at(-1).i>2||picked.length>=3||picked.map(q=>q.s).join(' ').length>=45||p.kind!==best.kind||!!p.hang!==!!best.hang)break;
  picked.push(p);
 }
 return {...cut(picked.map(p=>p.s).join(' '),Math.max(1,Math.min(400,limit))),kind:best.kind,lines:picked.map(p=>p.i+1),usedV5:!!valid};
}
return {extract};
})();

const DiaryList=(()=>{
'use strict';
const D=typeof DiaryDate!=='undefined'?DiaryDate:require('./date.js');
const P=typeof DiaryExcerpt!=='undefined'?DiaryExcerpt:require('./preview.js');
function one(unit,limit=80){
 const date=D.extract(unit);
 return {id:unit.id,date,preview:P.extract({...unit,date},limit)};
}
// Call separately per room in original order. Entry text and analysis use the same coordinates.
function list(entries,limit=80){
 const seq=new Map();
 return entries.map(u=>{
  const name=u.authorName?.trim()||'미분류';
  const key=u.authorId||name,n=(seq.get(key)||0)+1;seq.set(key,n);
  return {...(u.meta||one(u,limit)),authorName:name,ordinal:n,title:u.customTitle?.trim()||name+'의 일기 '+String(n).padStart(2,'0')};
 });
}
function fromSection({afterSeams,section,removed=[],analyze,...fields}){
 let last=0;
 if(typeof afterSeams!=='string'||!section?.spans?.length)throw Error('Missing section coordinates');
 const text=section.spans.map(({start,end})=>{
  if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<last||end<=start||end>afterSeams.length)throw Error('Invalid section coordinates');
  last=end;return afterSeams.slice(start,end);
 }).join('\n');
 const fence=(section.labels||[]).map(a=>typeof a==='string'?a:a.label).filter(Boolean).join('\n');
 return {...fields,text,fence,excluded:removed.map(a=>typeof a==='string'?a:a.text).join('\n'),v5:analyze?.(text)};
}
return {one,list,fromSection};
})();
  const BookList=(()=>{
    // Only coordinates in original messages may identify an edit. Do not use
    // room order, author decisions, or offsets in the concatenated response.
    function uid(e,parts){
      const ranges=e.sources.map(r=>[parts[r.index].id,r.start,r.end]);
      const raw=e.sources.map(r=>parts[r.index].text.slice(r.start,r.end)).join('\n');
      let a=2166136261,b=5381;
      for(let i=0;i<raw.length;i++){
        a=Math.imul(a^raw.charCodeAt(i),16777619);
        b=Math.imul(b,33)^raw.charCodeAt(i);
      }
      return JSON.stringify([e.requestId,e.responseId,ranges,a>>>0,b>>>0]);
    }
    function prepare(item,split){
      const parts=item.source.link?.parts?.length?item.source.link.parts:[item.source.response];
      const count=split.entries.length;
      if(!count)return [{...item,responseUnit:item,unresolved:true}];
      const omitted=count===1?split.excluded.map(r=>parts[r.index].text.slice(r.start,r.end)):[];
      const status=[],excluded=[];
      for(const block of omitted)for(const row of block.split(/\r?\n/))
        (/^\s*(?:♻|상태창\s*[:：|]|INFO\s*[:：|])/iu.test(row)?status:excluded).push(row);
      return split.entries.map(piece=>{
        const id=uid(piece,parts),text=piece.body;
        let meta;
        try{
          const rows=text.split(/\r?\n/);
          const head=rows.find(l=>l.trim())||'';
          const title=/^\s*#{1,6}\s+.{0,90}(?:일기|다이어리|diary|journal)/i.test(head)?head:'';
          const signature=rows.slice(-4).filter(l=>/^\s*(?:서명|signed)\s*[:：]/i.test(l)).join('\n');
          const input={id,text,count,title,signature,fence:piece.labels.join('\n'),request:piece.origin.requestText,
            status:status.join('\n'),excluded:excluded.join('\n'),v5:DiaryTypeset.structure(text)};
          meta=DiaryList.one(input);
        }catch{meta={id,error:true,date:{state:'none'},preview:{text:'',lines:[]}}}
        return {...item,responseUnit:item,piece,pieceCount:count,uid:id,meta,preview:meta.preview.text};
      });
    }
    function classification(d){
      const state=d?.state||'unknown';
      const votes=d?.evidence||[];
      const direct=votes.filter(v=>v.kind!=='request');
      const choices=(direct.length?direct:votes).flatMap(v=>v.choices);
      const names=d?.names?.length?d.names.slice():[...new Set(choices
        .filter(c=>c.reason!=='persona').map(c=>c.name||c.raw).filter(Boolean))];
      const group=state==='suggested'&&names.length?names.join(' · '):
        state==='review'?'확인 필요'+(names.length?' · '+names.join(' / '):''):'미분류';
      return {state,group,names,reason:d?.reason||'noDecision'};
    }

    // Rules live in the room edit record. The evidence is derived from the original
    // decision, never from a previous application of a user rule.
    const norm=x=>String(x||'').normalize('NFC').trim().replace(/\s+/g,' ').toLowerCase();
    function facts(d){
      const auto=classification(d),votes=d?.evidence||[];
      const choices=votes.flatMap(v=>v.choices.map(c=>({...c,kind:v.kind})));
      const valid=choices.filter(c=>!c.reason&&c.name);
      const single=auto.names.length===1?auto.names[0]:'';
      const asks=[...new Set(valid.filter(v=>v.kind==='request').map(v=>norm(v.raw||v.name)))];
      const writes=valid.filter(v=>v.kind!=='request');
      const blocked=!single||choices.some(c=>c.reason)||d?.identityNote==='blocked'||
        /conflict|ambiguous|scope|persona/i.test(auto.reason)||d?.identity?.state==='conflict';
      const signs=[...new Set(writes.map(v=>v.kind))].sort();
      const condition=auto.state==='review'&&!blocked&&asks.length===1&&
        writes.every(v=>norm(v.name)===norm(single))?
        JSON.stringify([norm(single),asks[0],auto.reason,signs]):'';
      return {auto,single,condition,blocked,valid,writes,asks};
    }
    function inScope(r,uid){
      const n=Number(uid?.slice(1));
      return r.ids.includes(uid)||(/^d\d+$/.test(uid)&&n>r.after&&(r.until==null||n<=r.until));
    }
    function judgeRule(f,r){
      const from=norm(r.from),to=norm(r.to);
      const match=v=>norm(v.name)===from||norm(v.raw)===from;
      if(r.type==='same'){
        if(!r.key)return '';
        if(f.condition===r.key)return 'apply';
        if(f.asks.length===1&&f.asks[0]===r.ask&&f.writes.some(v=>!match(v)&&norm(v.name)!==to))return 'hold';
        return '';
      }
      if(f.asks.length===1&&f.asks[0]===from&&f.writes.length&&
        f.writes.every(v=>!match(v)&&norm(v.name)!==to)&&f.auto.state==='review')return 'hold';
      if(norm(f.single)!==from&&!f.writes.some(match)&&!f.auto.names.some(n=>norm(n)===from))return '';
      if(f.blocked||f.writes.some(v=>!match(v)&&norm(v.name)!==to)||
        ![from,to].includes(norm(f.single)))return 'hold';
      return 'apply';
    }
    // Room edits own the directory. Never change the automatic author or the
    // original per-piece override when grouping display identities.
    function directory(edits={}){
      const groups=edits.directory?.groups||[],index=new Map();
      for(const g of groups)for(const name of g.names)index.set(norm(name),g);
      return index;
    }
    function resolve(f,uid,edits,index=directory(edits)){
      const base=ruleResult(f,uid,edits);
      if(!index.size||base.source==='personal'||base.source==='hold')return base;
      const name=base.names.length===1?base.names[0]:'';
      const chosen=index.get(norm(name));
      // A user alias precedes a same-condition rule, but an unrelated
      // credit or an ambiguous identity must not be silently overwritten.
      const original=base.source==='same'?index.get(norm(f.single)):null;
      const g=original||chosen;
      if(!g||f.blocked||!name||g.names.length===1&&g.label===name)return base;
      if(base.source==='auto'&&f.writes.some(v=>index.get(norm(v.name))!==g&&index.get(norm(v.raw))!==g))return base;
      if(base.state!=='suggested'&&(!f.condition||g.label===name))return base;
      return {...base,state:'suggested',names:[g.label],group:g.label,person:g.id,
        source:'directory',prior:base.source,reason:'directory'};
    }


    function ruleResult(f,uid,edits){
      const manual=edits[uid]?.author;
      const use=(name,source,rule)=>({state:'suggested',names:[name],group:name,reason:source,source,rule:rule?.id,person:rule?.person});
      if(manual)return {...use(manual,'personal'),person:edits[uid].person};
      const rules=edits.authorRules||[];
      for(const type of ['alias','same']){
        const hits=rules.filter(r=>r.type===type&&inScope(r,uid)&&judgeRule(f,r));
        if(!hits.length)continue;
        const r=hits[0];
        if(hits.some(h=>judgeRule(f,h)==='hold'||norm(h.to)!==norm(r.to))){
          const names=f.auto.names;
          return {state:'review',group:'확인 필요'+(names.length?' · '+names.join(' / '):''),names,
            reason:'ruleConflict',source:'hold',rule:r.id,hold:'일기 표기 또는 다른 규칙과 달라 적용을 보류했습니다.'};
        }
        return use(r.to,type,r);
      }
      return {...f.auto,source:'auto'};
    }
    function makeRule(card,name,type,all,future,cards,edits,serial){
      const f=card.writer;
      if(f.blocked||!f.single||type==='same'&&!f.condition)throw Error('개별 일기에서만 변경할 수 있습니다.');
      const r={type,from:f.single,to:name,after:serial,until:future?null:serial,ids:[]};
      if(type==='same'){r.key=f.condition;r.ask=f.asks[0]}
      const rules=edits.authorRules||[];
      if(type==='alias'&&(norm(name)===norm(r.from)||rules.some(x=>x.type==='alias'&&
        (norm(x.from)===norm(name)||norm(x.to)===norm(r.from)))))
        throw Error('연결이 이어지거나 순환합니다. 인물 관리에서 기존 연결을 먼저 해제하세요.');
      const overlaps=x=>x.type===type&&(type==='same'?x.key===r.key:norm(x.from)===norm(r.from));
      const selected=cards.filter(c=>c.writer&&c.uid&&!edits[c.uid]?.excluded&&!edits[c.uid]?.author&&
        (all||c.uid===card.uid)&&!rules.some(x=>overlaps(x)&&inScope(x,c.uid))&&judgeRule(c.writer,r)==='apply'&&
        !(type==='same'&&c.classification?.source==='alias'));
      if(!selected.some(c=>c.uid===card.uid))throw Error('기존 지정을 먼저 해제하세요.');
      r.ids=selected.map(c=>c.uid);
      if(rules.some(x=>overlaps(x)&&future&&x.until==null))throw Error('같은 범위의 규칙이 있습니다. 인물 관리에서 먼저 해제하세요.');
      return r;
    }
    function assign(cards,byId,titles,edits={}){
      const index=directory(edits);
      const active=[],omitted=[];
      for(const c of cards)if(c.piece)(edits[c.uid]?.excluded?omitted:active).push(c);
      // Rebuild both views from the same evidence. Hidden entries never consume a visible number.
      for(const pieces of [active,omitted]){
      const data=DiaryList.list(pieces.map(c=>{
        c.writer=facts(byId?.get(AuthorAdapter.diaryId(c.piece)));
        c.classification=resolve(c.writer,c.uid,edits,index);
        return {authorName:c.classification.group,meta:c.meta,customTitle:titles[c.uid]};
      }));
        pieces.forEach((c,i)=>{
          const info={...data[i],classification:c.classification};
          c.list=pieces===active?info:null;
          c.hiddenList=pieces===omitted?info:null;
        });
      }
    }
    return {uid,prepare,assign,resolve,makeRule,norm,inScope,facts,directory};


  })();

  // A cursor proves pagination, not a fixed history snapshot. Only accept an
  // append after comparing two complete overlapping pages in server order.
  function fingerprint(text){
    let a=2166136261,b=5381;
    for(let i=0;i<text.length;i++){
      a=Math.imul(a^text.charCodeAt(i),16777619);
      b=Math.imul(b,33)^text.charCodeAt(i);
    }
    return text.length+'.'+(a>>>0)+'.'+(b>>>0);
  }
  function stamp(m){return fingerprint(JSON.stringify(m.raw))}
  function checkpoint(rows){
    return rows.slice(0,180).map(m=>[m.id,stamp(m)]);
  }
  function tryWindow(run){
    const old=run.baseline,trail=old?.trail;
    if(!trail||trail.length<120||run.rows.length<120||run.d.conflicts||run.d.noId||
      run.d.pending||run.d.reversedTime||run.d.duplicates||old.livePath?.multiple||
      old.rounds>=5||Date.now()-old.fullAt>=7*86400000)return false;
    const rows=run.rows,added=rows.findIndex(m=>m.id===trail[0][0]);
    if(added<0||added+120>rows.length||old.count<=rows.length-added)return false;
    if(rows.length-added>trail.length||!trail.slice(0,rows.length-added).every(([id,sign],i)=>rows[i+added].id===id&&stamp(rows[i+added])===sign))return false;
    if(!AuthorEvidence.compatible(old,rows,added))return false;
    // Re-evaluate the most recent user turns, including the previous trailing response.
    const boundary=rows.findIndex((m,i)=>i>=added+59&&i<added+110&&m.role==='user');
    if(boundary<0)return false;
    const cut=old.count-(boundary-added);
    const tail=rows.slice(0,boundary+1),ids=new Set(tail.map(m=>m.id)),turns=new Set(tail.map(m=>String(m.turn||'')));
    // Check every new row and the verified overlap. Missing IDs do not reset
    // the last known branch. A mismatch keeps pagination running to the end.
    let branch;
    for(const m of rows){
      const id=m.branch;
      if(id==null||id==='')continue;
      if(!Number.isSafeInteger(id)&&(typeof id!=='string'||!id.trim()))return false;
      if(branch!==undefined&&id!==branch)return false;
      branch=id;
    }
    for(const m of rows.slice(0,added)){
      const r=m.raw;
      if(r.regenerated||r.isDeleted||r.deletedAt||r.isActive===false||
         [r.parentMessageId,r.replyToMessageId,r.continuationOf].some(x=>x&&!ids.has(String(x)))||
         (r.parentTurnId&&!turns.has(String(r.parentTurnId))))return false;
    }
    for(const e of old.entries){
      if(e.state==='deleted')continue;
      if(e.request.number>=cut&&!ids.has(e.request.id))return false;
      if(e.request.number<cut&&(ids.has(e.request.id)||ids.has(e.response?.id)||
         e.link?.parts?.some(p=>ids.has(p.id))))return false;
    }
    run.offset=old.count+added-rows.length;
    run.cut=cut;
    run.d.partial=true;
    run.d.complete=true;
    run.d.status='최근 구간 확인 완료 · 이전 기록 120개 일치';
    return true;
  }
  function reconcileBook(old,snap,current,merged){
    const partial=current.d.partial;
    let prior=old,head=[];
    if(partial){
      const inWindow=e=>e.request.number>=current.cut&&current.seen.has(e.request.id);
      head=old.entries.filter(e=>!inWindow(e));
      prior={...old,entries:old.entries.filter(inWindow)};
      snap.records=snap.records.filter(r=>r.request.number>=current.cut);
    }
    const book=mergeBook(prior,snap,current.seen,merged);
    book.entries=head.concat(book.entries);
    book.trail=checkpoint(current.rows);
    if(partial&&book.trail.length<180){
      const added=book.trail.findIndex(([id])=>id===old.trail[0][0]);
      book.trail=book.trail.slice(0,added).concat(old.trail).slice(0,180);
    }
    book.fullAt=partial?old.fullAt:book.completedAt;
    book.rounds=partial?old.rounds+1:0;
    book.count+=current.offset||0;
    book.partial=!!partial;
    book.firstCollectedAt=old?old.firstCollectedAt??(old.revision===1?old.completedAt:null):book.completedAt;
    book.lastQuery=snap.lastQuery;
    const totals=savedCounts(book.entries);
    book.diary=totals.diary;
    if(partial)Object.assign(book,totals);
    return book;
  }

  // Bump when persisted split coordinates or preview/date rules change.
  const INDEX_FORMAT=1;
  const responseKey=e=>JSON.stringify([e.request.id,e.response?.id]);
  const normalizedBody=s=>s.normalize('NFC').replace(/\s/g,'');
  function similarity(a,b){
    if(a===b)return 1;
    if(!a||!b)return 0;
    const short=Math.min(a.length,b.length),long=Math.max(a.length,b.length);
    if(short<12){
      let left=0,right=0;
      while(left<short&&a[left]===b[left])left++;
      while(right<short-left&&a.at(-1-right)===b.at(-1-right))right++;
      return long>=7&&long-left-right<=1 ? .88 : 0;
    }
    if(short/long<.64)return 0;
    const bags=new Map();
    for(let i=2;i<a.length;i++){
      const gram=a.slice(i-2,i+1);
      bags.set(gram,(bags.get(gram)||0)+1);
    }
    let common=0;
    for(let i=2;i<b.length;i++){
      const gram=b.slice(i-2,i+1),left=bags.get(gram);
      if(left){common++;bags.set(gram,left-1)}
    }
    return 2*common/(a.length+b.length-4);
  }
  function reconnect(old,fresh,edits,allocate,issues){
    // Within one request + same initial response only. Never use author or ordinal as identity.
    const before=new Set(old),after=new Set(fresh);
    function bind(p,n){
      n.uid=p.uid;
      n.previous=[...new Set([...(p.previous||[]),p.legacy])].filter(k=>k!==n.legacy);
      before.delete(p);after.delete(n);
    }
    for(const n of fresh){
      const exact=old.find(p=>p.legacy===n.legacy);
      if(exact&&before.has(exact))bind(exact,n);
    }
    for(const n of after){
      const candidates=[...before].filter(p=>p.previous?.includes(n.legacy));
      if(candidates.length===1&&[...after].filter(other=>candidates[0].previous.includes(other.legacy)).length===1)
        bind(candidates[0],n);
    }
    function reshape(){
      const a=[...before],b=[...after];
      if(!a.length||!b.length||(a.length===1)===(b.length===1))return false;
      if(!a.every(p=>p.text)||!b.every(n=>n.text))return false;
      const whole=a.length===1?a[0]:b[0],many=a.length===1?b:a;
      // Heading removal during reanalysis is acceptable only when the
      // remaining ordered passages also cover the combined text.
      const passages=many.map(p=>whole.text.includes(p.text)?p.text:
        p.text.replace(/^#{1,6}[\p{L}.]{1,32}?의일기/u,''));
      let cursor=0;
      for(const p of passages){
        const at=whole.text.indexOf(p,cursor);
        if(at<0||!p.length)return false;
        cursor=at+p.length;
      }
      if(similarity(whole.text,passages.join(''))<.88)return false;
      const src=a.map(p=>edits[p.uid]||{}),merged={},conflicts=[];
      if(src.some(e=>e.favorite))merged.favorite=true;
      for(const field of ['title','author','excluded']){
        const vals=new Set(src.map(e=>field==='excluded'?!!e[field]:e[field]).filter(v=>v!=null&&v!==''));
        if(vals.size===1)merged[field]=[...vals][0];
        if(vals.size>1)conflicts.push(field);
      }
      for(const [i,n] of b.entries()){
        n.uid=allocate();
        n.parents=a.map(p=>p.uid);
        const edit={...merged};
        if(i)delete edit.title;
        if(a.length===1&&edit.author&&(!n.hint||n.hint!==whole.hint)){
          delete edit.author;
          if(!conflicts.includes('author'))conflicts.push('author');
        }
        if(edit.author){const person=edits.writerPeople?.find(p=>p.name===edit.author);if(person)edit.person=person.id}
        edits[n.uid]=edit;
      }
      if(conflicts.length)issues.push({kind:'merge',fields:conflicts,ids:a.map(p=>p.uid),targets:b.map(n=>n.uid)});
      before.clear();after.clear();return true;
    }
    if(!reshape()){
      const scores=[];
      for(const p of before)for(const n of after){
        const score=p.text&&n.text?similarity(p.text,n.text):0;
        if(score>.57)scores.push({p,n,score});
      }
      for(const x of scores){
        if(x.score<.76||scores.some(y=>y!==x&&(y.p===x.p||y.n===x.n)&&y.score>x.score-.13))continue;
        if(before.has(x.p)&&after.has(x.n))bind(x.p,x.n);
      }
      reshape();
    }
    for(const n of after)n.uid=allocate();
    const lost=[...before].filter(p=>Object.keys(edits[p.uid]||{}).length);
    if(lost.length)issues.push({kind:'uncertain',ids:lost.map(p=>p.uid),targets:[...after].map(n=>n.uid)});
  }

// Reader-only projection. All offsets are half-open UTF-16 ranges in piece.body.
// The index keeps the original spans. Only a few recent V5 results survive indexing.
const DiaryTypeset=(()=>{
  const recent=new Map(),plans=new WeakMap();
  function structure(text){
    if(recent.has(text))return recent.get(text);
    const result=DiaryStructureV5.analyze(text);
    if(recent.size>=12)recent.delete(recent.keys().next().value);
    recent.set(text,result);
    return result;
  }
  function check(ok){if(!ok)throw Error('invalid reading range')}
  const fence=/^[ \t]*(?:>[ \t]?)*(\x60{3,}|~{3,})(.*)$/;
  const rule=/^(?:-{3,4}|\*{3}|_{3}|(?:-[ \t]+){2}-|(?:\*[ \t]+){2}\*)$/;
  const divider=t=>rule.test(t)||/^[-─━═=_]{4,}$/u.test(t);
  const symbolArt=t=>/[\u2500-\u259f\u2800-\u28ff]/u.test(t)||
    (!/[\p{L}\p{N}]{2}/u.test(t)&&!(/[\p{L}\p{N}]/u.test(t)&&/[*_~]{1,3}[^*_~]+[*_~]{1,3}/.test(t))&&
      /(?:[\\\/|^_()<>*~\x60.=+-][ \t]*){3,}/.test(t));
  function project(card,text,rows){
    const item=card?.responseUnit,spans=card?.piece?.spans;
    if(!item||!spans?.length)return [];
    const prepared=DiaryV5Bridge.peek(item)?.prepared??preparedSource(item);
    let end=0,offset=0;
    for(const s of spans){
      check(s.start>=end&&s.end>s.start&&s.end<=prepared.length&&s.offset===offset);
      end=s.end;
      const next=offset+s.end-s.start;
      check(text.slice(offset,next)===prepared.slice(s.start,end));
      offset=next+1;
    }
    check(offset===text.length+1);
    const clipped=[];
    let index=0;
    for(const r of rows){
      while(spans[index+1]?.offset<=r.x)index++;
      const s=spans[index];
      r.source=s.start+r.x-s.offset;
      check(r.source+r.t.length<=s.end);
      if(r.x===s.offset&&s.start>0&&/[> \t]/.test(prepared[s.start-1]))clipped.push(r);
    }
    // A retained span can start after an outer quote marker. Do not subtract
    // that level a second time from a deeper quote on the same line.
    if(prepared===text)return [];
    if(!clipped.length&&!/(?:\x60{3}|~{3})/.test(prepared))return [];
    const view=DiaryV5Bridge.observe(item);
    check(view.status==='ok'&&view.prepared===prepared);
    const raw=view.result.rows;
    let i=0;
    for(const r of clipped){
      while(raw[i+1]?.x<=r.source)i++;
      const q=raw[i].a.find(a=>a.k==='인용'&&a.p===0);
      if(q&&raw[i].x+q.e>=r.source)r.removedQuote=prepared.slice(raw[i].x,r.source).includes('>');
    }
    return fences(view.result,prepared);
  }
  function fences(v,text){
    return v.groups.filter(g=>g.k==='코드 블록').map(({i,j})=>{
      const a=v.rows[i],b=v.rows[j],paired=j>i&&b.a.some(x=>x.k==='코드 경계'&&x.why==='닫는 기호');
      const opening=text.slice(a.x,a.x+a.length).match(fence);
      const info=opening?.[2].trim()||'';
      if(!opening)return null;
      return {start:a.x,inside:a.x+a.length+a.breakLength,stop:paired?b.x:b.x+b.length+b.breakLength,
        end:b.x+b.length,paired,info};
    }).filter(Boolean);
  }
  function applyFences(rows,ranges,key){
    let cursor=0;
    const content=rows.filter(r=>r.t.trim()&&!divider(r.t.trim()));
    for(const g of ranges){
      while(cursor<rows.length&&rows[cursor][key]<g.start)cursor++;
      const label=content[0],retained=label?.[key]>g.start&&label[key]<g.inside&&label.t.trim()===g.info;
      const generic=/^(?:text|plain(?:text)?|txt|md|markdown)?$/i.test(g.info);
      const outer=g.paired&&label?.[key]>=g.start&&content.at(-1)?.[key]<=g.end&&
        (generic||retained||/일기|diary|journal/i.test(g.info));
      const fenceInfo={source:key==='source'?'원응답':'본문',start:g.start,end:g.end,
        openText:!g.paired&&generic&&g.start===0&&key==='source'&&rows[0]?.source===g.inside,
        paired:g.paired,mode:outer?'outer':'code',state:g.paired?'확정':'보류',
        why:outer?'본문 전체를 감싸는 바깥 서식':g.paired?'유효한 시작과 끝을 확인':'닫는 기호 미확인 · 원형 보호'};
      for(;cursor<rows.length&&rows[cursor][key]<=g.end;cursor++){
        const r=rows[cursor],p=r[key];
        r.fenceInfo=fenceInfo;
        if(p>=g.inside&&p<g.stop){
          if(!outer)r.code=true;
          else r.wrapped=true;
        }else if(g.paired&&!r.code){
          if(retained&&label===r&&generic)r.boundary=true;
          if(fence.test(r.t)){
            if(outer&&!generic&&p===g.start)r.begin=r.t.indexOf(g.info);
            else r.boundary=true;
          }
        }
      }
    }
  }
  function protect(r){
    const {t}=r,mask=r.mask=new Uint8Array(t.length);
    function keep(p,e){check(Number.isInteger(p)&&Number.isInteger(e)&&p>=0&&p<=e&&e<=t.length);mask.fill(1,p,e)}
    function guard(p,e,why){
      keep(p,e);
      (r.guards??=[]).push({p,e,why});
    }
    for(const a of r.a){
      const v=t.slice(a.p,a.e);
      if(a.k==='물결 무늬'&&!r.fenceInfo){
        r.fenceInfo={source:'본문',start:r.x+a.p,end:r.x+a.e,state:'보류',mode:'pattern',paired:false,why:a.why};
        guard(a.p,a.e,a.why);
      }
      if(['이모지','카오모지','문자 이모티콘','점자·블록','별점','테두리'].includes(a.k)||
        a.k==='장식열'&&!/^(?:\*{3}|_{3})$/.test(v)||
        a.k==='괄호쌍'&&symbolArt(v)&&!/\p{L}{2}/u.test(v))keep(a.p,a.e);
    }
    // V5 can group short headings and list markers with a nearby drawing.
    // Keep the picture side of A/B pairs without consuming the caption.
    for(const {p,e} of r.art){
      const v=t.slice(p,e);
      // A drawing may start with a list marker or contain two apparent
      // emphasis delimiters. Isolate its range, leaving real prose editable.
      const arms=/([*#_~])[-=─━]{2,}[\p{L}\p{N}]{1,4}[-=─━]{2,}\1/u.test(v);
      const marks=/^[ \t]*(?:[-+*]|#{1,6}|\d{1,9}[.)])[ \t]+(?=\S)/.test(v);
      const lineArt=!/[\p{L}\p{N}]{2}/u.test(v)&&!rule.test(v.trim())&&
        /[\\\/()·★☆*~|^_]/u.test(v)&&!/^(\*{1,3}|_{1,3}|~~)\S+\1$/u.test(v);
      if(arms||lineArt||marks&&/(?:~{4,}|_{4,}|[\/\\][ \t]{3,}[\/\\])/.test(v)){
        guard(p,e,'인접한 그림의 기호 보호');
        if(!t.slice(0,p).trim()&&!t.slice(e).trim())r.drawing=true;
        else if(r.beside)r.fragments.push({p,e});
        continue;
      }
      if(!symbolArt(v)&&(!r.beside||/^[ \t>]*[*_~\x60]{1,3}[\p{L}\p{N}]/u.test(v)))continue;
      if(!r.beside&&/[\p{L}\p{N}]/u.test(v)&&/[*_~]{1,3}[^*_~]+[*_~]{1,3}/.test(v)&&!/[│┃║]/.test(v))continue;
      if(/^(?:[ \t]*>[ \t]?)*\s*(?:#{1,6}|[-+*]|\d+[.)])\s+\S/.test(v)&&/\p{L}/u.test(v))continue;
      if(/\p{L}{2}/u.test(v)&&!r.beside&&!/[\u2500-\u259f\u2800-\u28ff]/u.test(v))continue;
      guard(p,e,'그림 영역의 형태 유지');
      if(!t.slice(0,p).replace(/^[ \t>]+/,'').trim()&&!t.slice(e).trim())r.drawing=true;
      else if(r.beside&&e>p)r.fragments.push({p,e});
    }
    for(const m of t.matchAll(/[(（][^()（）\r\n]{1,36}[)）]|(?:[*>^T;ಠ][_.\-][*<^T;ಠ])|[<>][_.-][<>]/gu)){
      if(!/[\p{L}\p{N}]{2}/u.test(m[0])&&/[*_~^<>;ಠ]/.test(m[0]))keep(m.index,m.index+m[0].length);
    }
    for(const m of t.matchAll(/\\[*_~\x60]|[*_~]{4,}/g))keep(m.index,m.index+m[0].length);
    // Apply confirmed geometry directly, including unequal stroke lengths.
    // Text, labels and tentative regions still take the normal inline path.
    for(const {p,e} of r.sceneInk||[]){
      if(!r.guards?.some(a=>a.p<=p&&a.e>=e))guard(p,e,'장면의 확정 그림 조각');
    }
    if(r.table||r.decor)keep(0,t.length);
  }

  // Only paired delimiters become tags. Unmatched runs, escaped symbols and
  // raw HTML stay literal. Code spans take precedence over emphasis.
  function inline(r){
    const {t,mask}=r,events=[];
    const runs=[...t.matchAll(/\x60+|\*+|_+|~+/g)].filter(m=>m.index>=r.begin&&!mask.subarray(m.index,m.index+m[0].length).some(Boolean));
    const next=new Map(),pairs=new Map();
    for(let i=runs.length-1;i>=0;i--){
      const v=runs[i][0];
      if(v[0]!=='\x60')continue;
      if(next.has(v))pairs.set(i,next.get(v));
      next.set(v,i);
    }
    const stack=[],literal=[];
    for(let i=0;i<runs.length;i++){
      const m=runs[i],v=m[0],p=m.index,e=p+v.length,c=v[0];
      if(c==='\x60'){
        if(!pairs.has(i))continue;
        i=pairs.get(i);
        const stop=runs[i].index,inside=t.slice(e,stop);
        if(!inside.trim()||symbolArt(inside)||r.art.some(a=>a.p<stop&&a.e>e&&r.beside))continue;
        events.push({p,e,html:'<code>'},{p:stop,e:stop+v.length,html:'</code>'});
        literal.push({p,e:stop+v.length});
        continue;
      }
      if(c==='~'&&v.length!==2||v.length>3)continue;
      const left=p>r.begin&&!/\s/.test(t[p-1]),right=e<t.length&&!/\s/.test(t[e]);
      if(c==='_'&&/[a-z0-9]/i.test(t[p-1]||'')&&/[a-z0-9]/i.test(t[e]||''))continue;
      let at=p;
      while(left&&at<e&&stack.at(-1)?.c===c){
        const open=stack.at(-1);
        if(open.e===p||open.n>e-at)break;
        stack.pop();
        events.push(open,{p:at,e:at+open.n,html:'</'+open.tag+'>'});
        at+=open.n;
      }
      while(right&&at<e&&stack.length<24){
        const n=e-at>=2?2:1,tag=c==='~'?'s':n===2?'strong':'em';
        stack.push({p:at,e:at+n,n,c,tag,html:'<'+tag+'>'});
        at+=n;
      }
    }
    const spans=r.a.filter(a=>a.p>=r.begin&&['서식 취소선','결합 취소선','가림 표기'].includes(a.k));
    for(const {p,e,k} of spans){
      const s=t.slice(p,e);
      if(k==='서식 취소선'&&!s.startsWith('<s>'))continue;
      if(r.guards?.some(a=>a.p<e&&a.e>p)||literal.some(a=>a.p<e&&a.e>p))continue;
      if(events.some(a=>a.p<e&&a.e>p))continue;
      if(k==='서식 취소선'){
        // Never interpolate the source as markup. Only the literal pair
        // <s> ... </s> is recognized, with all content escaped as usual.
        events.push({p,e:p+3,html:'<s>'},{p:e-4,e,html:'</s>'});
      }else if(k==='결합 취소선'){
        events.push({p,e:p,html:'<s>'});
        for(const m of s.matchAll(/[\u0335\u0336]/g)){
          events.push({p:p+m.index,e:p+m.index+1,html:''});
        }
        events.push({p:e,e,html:'</s>'});
      }else if(s.length<=32&&!/[\[░▒▓]/.test(t[p-1]||'')&&!/[\]░▒▓]/.test(t[e]||'')){
        const close=e===t.length-1&&/[\])）】」]/u.test(t[e])?e+1:e;
        events.push({p,e:p,html:'<span class="inkRun">'},{p:close,e:close,html:'</span>'});
      }
    }
    // Keep the last grapheme with its closing punctuation. Do not cross
    // any open/close events or overwrite an existing source range.
    if(t.length>=16&&!r.table&&!r.decor&&!r.drawing){
      const tail=t.match(/(?:\([ \t]*[^\p{L}\p{N}()]{1,8}[ \t]+[)]|(?:\p{Extended_Pictographic}\uFE0F?|[\p{L}\p{N}][)]?)[ \t]{1,3}[\])）】」])[.!?]?$/u);
      if(tail&&tail.index>=r.begin&&!events.some(a=>a.e>=tail.index)&&
         !r.fragments.some(a=>a.e>tail.index)&&
         !/[\u200d\uFE0F\p{M}]/u.test(t[tail.index-1]||'')){
        events.push({p:tail.index,e:tail.index,tail:true,html:'<span class="endPair">'},{p:t.length,e:t.length,tail:true,html:'</span>'});
      }
    }
    let end=r.begin;
    for(const {p,e} of r.fragments.sort((a,b)=>a.p-b.p)){
      if(p<end)continue;
      events.push({p,e:p,html:'<span class="picture">'},{p:e,e,html:'</span>'});
      end=e;
    }
    return events.sort((a,b)=>a.p-b.p||a.e-b.e);
  }
  const cell=(r,p,e)=>{
    const t=r.t.slice(p,e),a=r.a.filter(x=>x.p>=p&&x.e<=e)
      .map(x=>({...x,p:x.p-p,e:x.e-p}));
    const local=range=>range?.filter(x=>x.p<e&&x.e>p).map(x=>({p:Math.max(0,x.p-p),e:Math.min(e,x.e)-p}));
    const c={t,a,art:local(r.art)||[],sceneInk:local(r.sceneInk),fragments:[],begin:0};
    protect(c);
    const list=t.match(/^([ \u3000]*)(?:([-+*•▪●]|\d{1,9}[.)]) +)?(\[[ xXvV✓✔✗☑]\]|[☐☑☒□])(?: +|$)/)||
      t.match(/^([ \u3000]*)([-+*•▪●]|\d{1,9}[.)]) +(?=\S)/);
    if(list&&!c.guards?.some(x=>x.p<list[0].length)){
      c.begin=list[0].length;
      c.marker=list[3]?(/^\[ \]$|^[☐□]$/.test(list[3])?'☐':/✗|☒/.test(list[3])?'☒':'☑'):
        /^\d/.test(list[2])?list[2]:'•';
    }
    const events=inline(c);
    const label=/^[ \u3000]*([A-Z][A-Z ._\-]{1,23})\s*[:：](?=\s*\S)/.exec(t);
    if(!list&&label&&!events.some(x=>x.p<label[0].length)){
      const i=t.indexOf(label[1]);
      events.unshift({p:i,e:i,html:'<span class="infoKey">'},{p:label[0].length,e:label[0].length,html:'</span>'});
    }
    return {p,e,begin:c.begin,marker:c.marker,pad:list?.[1]||'',events};
  };

  function showCell(r,c,show,esc){
    const x=r.x+c.p;
    // A run of spaced capitals uses wider gaps between words. Keep the
    // original spaces searchable even when a whole word moves down.
    if(r.flow?.title&&!c.begin&&!c.marker&&!c.events.length&&!r.flow.literal){
      const text=r.t.slice(c.p,c.e);
      if(/[A-Z](?: [A-Z]){3}/.test(text)&&/ {2,}/.test(text)){
        let from=0,out='';
        for(const m of text.matchAll(/(?:^| {2,})([A-Z](?: [A-Z.'])*)(?= {2,}|$)/g)){
          const end=m.index+m[0].length,start=end-m[1].length;
          out+=show(x+from,x+start)+'<span class="spacedWord">'+show(x+start,x+end)+'</span>';
          from=end;
        }
        if(from)return out+show(x+from,r.x+c.e);
      }
    }
    let p=c.begin,s=show(x,x+p,true);

    if(c.marker)s='<span class="marker">'+esc(c.pad)+(s||c.marker)+'</span><span>';
    for(const a of c.events){
      check(a.p>=p&&a.e<=c.e-c.p);
      s+=show(x+p,x+a.p)+a.html+show(x+a.p,x+a.e,true);
      p=a.e;
    }
    return s+show(x+p,r.x+c.e)+(c.marker?'</span>':'');
  }

  function normalRow(r,show,esc){
    let out="";
    const {kind,x,t,depth,begin}=r;
    const at=' data-at="'+x+'"';
    if(kind==='blank'||kind==='omit'||kind==='rule'){
      const hit=show(x,x+t.length,true);
      if(hit)out+='<div class="line"'+at+'>'+hit+'</div>';
      else if(kind==='rule')out+='<hr'+at+'>';
      return out;
    }
    const heading=kind==='heading'?' role="heading" aria-level="'+r.level+'"':'';
    const cls=kind+(r.fixed?' fixed':'')+(depth?' quoted':'')+(r.gap?' spaced':'')+(heading?' h'+Math.min(3,r.level):'');
    const style=' style="--depth:'+Math.min(3,depth)+';--indent:'+(r.indent||0)+'"';
    let s=show(x,x+begin,true),i=begin;
    if(r.marker)s='<span class="marker">'+(s||r.marker)+'</span><span>';
    for(const e of r.events){
      check(e.p>=i&&e.e<=t.length);
      s+=show(x+i,x+e.p)+e.html+show(x+e.p,x+e.e,true);
      i=e.e;
    }
    s+=show(x+i,x+t.length)+(r.marker?'</span>':'');
    out+='<div class="'+cls+'"'+heading+at+style+'>'+s+'</div>';
    return out;
  }
  // Each physical line keeps its own source coordinates. Bands are logical
  // records between two complete rules. Only cells in the same band can join.
  function grids(rows,v){
    const frames={
      '┌':'─┬┐│├┼┤└┴┘','╔':'═╦╗║╠╬╣╚╩╝','┏':'━┳┓┃┣╋┫┗┻┛','+':'-++|++++++'
    };
    const groups=new Map(v.rels.filter(x=>x.k==='표 후보'||x.k==='나란한 틀').map(x=>[x.i,x]));
    const valid=r=>r&&!r.code&&!r.boundary&&!r.grid&&!r.prefix;
    const pair=/^([^\s].*?)( {4,})(\S.*)$/u;
    const cols=t=>Array.from(t).reduce((k,c)=>k+(/[\u1100-\u11ff\u2e80-\u9fff\uac00-\ud7af\uff01-\uff60]/.test(c)?2:1),0);
    const aligned=r=>{
      if(!valid(r)||r.table||r.kind!=='line'||r.art.length||!r.t.includes('    '))return;
      const m=r.t.trimEnd().match(pair);
      if(!m||!m[1].match(/\p{L}{2}/u)||!m[3].match(/\p{L}{2}/u)||/ {3,}/.test(m[3])||
         /[\u2500-\u259f|\\\x60←→↓↑\t]|->|<-/.test(m[0]))return;
      const p=m[1].length+m[2].length;
      return {width:cols(r.t.slice(0,p)),parts:[{p:0,e:m[1].length},{p,e:m[0].length}]};
    };
    function candidate(first){
      const top=rows[first].t.trim(),frame=top[0],spec=frames[frame],target=groups.get(first);
      const markdown=frame==='|'&&/^\|(?:\s*:?-{3,}:?\s*\|){2,}$/.test(rows[first+1]?.t.trim()||'');
      const loose=!markdown&&!spec&&aligned(rows[first]);
      if(!markdown&&!spec&&!loose)return;
      const [h,branch,right,wall,mid,cross,join,bot,base,end]=spec||'   |';
      const parallel=spec&&frame!=='+'&&top.includes(right)&&top.indexOf(right)<top.length-1;
      const split=parallel?top.split(/\s+/):null;
      const columns=loose?2:markdown?top.split('|').length-2:parallel?split.length:top.split(branch).length-(frame==='+'?2:0);
      if(columns<2||columns>8)return;
      const rule=(s,l,m,r)=>s.startsWith(l)&&s.endsWith(r)&&s.slice(1,-1).split(m).length===columns&&
        s.slice(1,-1).split(m).every(t=>t.length>=2&&t===h.repeat(t.length));
      const bars=(s,l,r)=>s.split(/\s+/).length===columns&&s.split(/\s+/).every(t=>
        t.length>=4&&t[0]===l&&t.at(-1)===r&&t.slice(1,-1)===h.repeat(t.length-2));
      if(spec&&!(parallel?bars(top,frame,right):rule(top,frame,branch,right)))return;
      const lines=[];
      let band=0,closed=false,hasSeen=false;
      for(let i=first;valid(rows[i]);i++){
        const row=rows[i],t=row.t,s=t.trim();
        if(loose){
          const a=aligned(row);
          if(a?.width!==loose.width)break;
          lines.push({parts:a.parts,band:band++});continue;
        }
        if(markdown){
          if(!s.startsWith('|')||!s.endsWith('|'))break;
          if(i===first+1){lines.push({parts:[]});continue}
        }else{
          if(i===first){lines.push({parts:[]});continue}
          const last=parallel?bars(s,bot,end):rule(s,bot,base,end);
          if(last||(parallel?bars(s,mid,join):rule(s,mid,cross,join))){
            if(!hasSeen)return;
            lines.push({parts:[]});
            if(last&&(frame!=='+'||!rows[i+1]?.t.trim().startsWith('|'))){closed=true;break}
            hasSeen=false;band++;continue;
          }
        }
        if(!s.startsWith(wall)||!s.endsWith(wall))return;
        const marks=row.a.filter(a=>a.k==='칸').sort((a,b)=>a.p-b.p);
        const edges=[];
        for(let p=0;p<t.length;p++)if(t[p]===wall)edges.push(p);
        if(edges.length!==(parallel?columns*2:columns+1))return;
        const parts=[];
        for(let c=0;c<columns;c++){
          const j=parallel?2*c:c;
          const p=edges[j]+1,e=edges[j+1],a=marks[c];
          if(marks.length&&(marks.length!==columns||a.p!==p||a.e!==e))return;
          const raw=t.slice(p,e);
          if(/[\u2500-\u257f|\\\x60←↔↓↑→]/u.test(raw)||/<-|->/.test(raw)&&!(/^\s*-> +\p{L}/u.test(raw)))return;
          parts.push({p:a?.p??p,e:a?.e??e});
          if(parallel&&c>0){
            const start=edges[j-1]+1,gap=t.slice(start,p-1);
            if(gap.trim()){
              if(columns!==2||i!==first+1||!/^(?:vs\.?|대|[:↔])$/iu.test(gap.trim()))return;
              parts.push({p:start,e:p-1,bridge:true});
            }
          }
        }
        lines.push({parts,band,i});
        if(markdown)band++;
        hasSeen=true;
      }
      const last=first+lines.length-1;
      if(spec&&(!closed||target&&target.j!==last)||loose&&lines.length<3||markdown&&lines.length<3)return;
      const records=lines.filter(r=>r.parts.length);
      if(!records.length)return;
      // A single line of labels over a complete divider can identify the
      // columns. Plain aligned prose retains row order without guessed labels.
      const header=!loose&&records[1]?.band===1&&records[0].parts.slice(0,columns).every(p=>{
        const t=rows[first+(markdown?0:1)].t.slice(p.p,p.e).trim();
        return t.length>0&&t.length<=56&&/\p{L}/u.test(t)&&!/^[-*•▪] /u.test(t);
      });
      if(!header&&(markdown||records[0].parts.some(p=>p.bridge)))return;
      if(!loose&&!header&&records.length===1)return;
      const notice=frame==='+'&&columns===2&&records.every((l,j)=>{
        const a=l.parts[0],s=rows[l.i].t.slice(a.p,a.e).trim();
        return !j?/^[!?⚠]+$/u.test(s):!s;
      });
      if(frame==='+'&&!notice&&!header)return;
      // Parallel checklists have one pair per line, even without inner rules.
      const separate=parallel&&header&&records.slice(1).every(l=>l.parts.every(p=>
        /^\s*(?:[-+•▪●*]|\d+[.)]) +\S/.test(rows[l.i].t.slice(p.p,p.e))));
      const type=notice?'알림 상자':loose?'나란한 글':parallel?'나란한 상자':columns===2&&header?'비교표':'표';
      let number=0;
      for(let n=0;n<lines.length;n++){
        const row=rows[first+n],line=lines[n];
        if(separate&&line.parts.length)line.band=number++;
        const parts=line.parts.map(({p,e,bridge},j)=>{
          while(p<e&&/\s/.test(row.t[p]))p++;
          while(e>p&&/\s/.test(row.t[e-1]))e--;
          const text=row.t.slice(p,e);
          const paired=row.a.some(a=>a.k==='대응 후보'&&a.p<e&&a.e>p);
          return {...cell(row,p,e),column:bridge?-1:j,band:line.band,bridge,
            secondary:/^[（(]/.test(text)&&(paired||/[가-힣]/.test(text))};
        }).sort((a,b)=>a.p-b.p);
        row.grid={first,last,type,frame,header,columns,parts};
      }
      return last;
    }
    for(let i=0;i<rows.length;i++)if(valid(rows[i]))i=candidate(i)??i;
  }

  function renderGrid(rows,grid,show,esc){
    const {first,last,columns,type,header,frame}=grid;
    const records=[],labels=[];
    const notice=type==='알림 상자',parallel=type==='나란한 상자';
    let dense=columns>2&&header,bridge='';
    for(let i=first;i<=last;i++){
      const row=rows[i],{parts}=row.grid;
      if(!parts.length){records.push({rule:row.x});continue}
      let band=records.at(-1);
      if(!band||band.id!==parts[0].band){
        band={id:parts[0].band,cells:Array.from({length:columns},()=>[])};
        records.push(band);
      }
      for(const part of parts){
        const {p,e,column,marker,secondary}=part;
        const text=row.t.slice(p,e);
        const at=' data-at="'+row.x+'" data-from="'+(row.x+p)+'" data-to="'+(row.x+e)+'"';
        const content=showCell(row,part,show,esc);
        if(part.bridge){bridge='<span class="gBridge"'+at+'>'+content+'</span>';continue}
        if(header&&!band.id)labels[column]=text.replace(/[*~_]/g,'');
        else if(!/^[\d .,:%+\-–/]*$/.test(text)&&column)dense=false;
        const col=band.cells[column],prev=col.at(-1),empty=!text;
        const second=secondary||prev?.second&&!empty&&!/^[（(]/.test(text)&&!/[）)]$/.test(prev.text);
        const start=empty||marker||!prev||prev.empty||prev.marker||secondary||prev.second&&!second||notice&&/[:：]$/.test(prev.text);
        const cls='gPart'+(marker?' item':'')+(empty?' gEmpty':'')+(start?' gNew':'')+(second?' gSecond':'');
        col.push({text,empty,marker,second,html:(!start?' ':'')+'<span class="'+cls+'"'+at+'>'+content+'</span>'});
      }
    }
    const skin=frame==='╔'?' gDouble':frame==='┏'?' gHeavy':'';
    const variant=notice?' gNotice':dense?' gValues':columns===3?' gThree':columns===2?' gTwo':' gMany';
    const classes='rGrid'+skin+variant+(parallel?' gParallel':'')+(rows[first].gap?' spaced':'');
    let s='<div class="'+classes+'" style="--cols:'+columns+'" role="group" aria-label="'+type+'">';
    for(const band of records){
      if(band.rule!=null){s+='<div class="gRule" data-at="'+band.rule+'"></div>';continue}
      const head=header&&band.id===0;
      s+='<div class="gBand'+(head?' gHead':'')+(head&&bridge?' gVersus':'')+'">';
      for(const [j,col] of band.cells.entries()){
        if(j===1&&head&&bridge)s+=bridge;
        const label=!head&&labels[j]?' data-label="'+esc(labels[j])+'"':'';
        s+='<div class="gCell"'+label+'>'+col.map(c=>c.html).join('')+'</div>';
      }
      s+='</div>';
    }
    return s+'</div>';
  }
  // Complete the structural plan before the general frame and figure pass.
  // Only text inside explicit cell bounds can move to a second column.
  function editorial(rows,v){
    const bars={'╔':'═╗║╠╣╚╝','┌':'─┐│├┤└┘','┏':'━┓┃┣┫┗┛'};
    const art=new Map(),notes=new Map();
    for(const rel of v.rels)if(rel.k==='그림'){
      for(const a of rel.A)art.set(a.i,a);
      for(const a of rel.B)notes.set(a.i,a);
    }
    const free=r=>r&&!r.grid&&!r.flow&&!r.code&&!r.boundary&&!r.depth&&!r.begin;
    for(let i=0;i<rows.length;i++){
      const r=rows[i],s=r.t.trim();
      if(!free(r)||!s)continue;
      const spec=bars[s[0]];
      if(spec&&s.length>=5&&s.slice(1,-1)===spec[0].repeat(s.length-2)&&s.endsWith(spec[1])){
        const [line,,wall,junction,right,foot,end]=spec;
        const group=[];
        let rigid=false,open=false,first=-1,last=-1,closed=false,invalid=false;
        for(let k=i+1;k<rows.length&&free(rows[k]);k++){
          const t=rows[k].t,u=t.trim();
          if(u.startsWith(foot)&&u.endsWith(end)&&u.slice(1,-1)===line.repeat(Math.max(0,u.length-2))){
            closed=u.length>=5;break;
          }
          if(!u||bars[u[0]])break;
          if(u.startsWith(junction)&&u.endsWith(right)&&u.slice(1,-1)===line.repeat(u.length-2)){
            group.push({});rigid=true;continue;
          }
          if(!u.startsWith(wall)&&!u.endsWith(wall)){
            if(group.length>=12||/[\u2500-\u257f]|\t/.test(t))break;
            open=true;group.push({});continue;
          }
          if(u.length<2||!u.startsWith(wall)||!u.endsWith(wall))break;
          rigid=true;
          const p=t.indexOf(wall)+1,e=t.lastIndexOf(wall);
          const inner=t.slice(p,e),lo=p+inner.length-inner.trimStart().length,hi=p+inner.trimEnd().length;
          const a=art.get(k),b=notes.get(k);
          // Box drawing characters can also occur inside a face. Inspect
          // the unprotected part for dividers without altering the text.
          let shape=inner;
          for(const face of rows[k].a)if(face.k==='카오모지'&&face.p>=p&&face.e<=e){
            shape=shape.slice(0,face.p-p)+'·'.repeat(face.e-face.p)+shape.slice(face.e-p);
          }
          if(/[|\t]/.test(shape)&&!a||/[\u2500-\u257f]/.test(shape))invalid=true;
          if(a){
            if(a.p!==lo||a.e>(b?.p??hi)||b&&b.e!==hi||t.slice(a.e,b?.p??hi).trim())invalid=true;
            if(first<0)first=k;
            last=k;
          }else if(/ {3,}/.test(shape.trim().replace(/ +·+$/,''))||/[←→]/.test(shape))invalid=true;
          group.push({lo:Math.min(lo,hi),hi,a,b});
        }
        if(!closed||invalid||!group.length||rigid&&open)continue;
        const stop=i+group.length+1;
        if(open){
          // Some diaries use the top and bottom rails without side strokes.
          if(!group.every((_,j)=>/\p{L}/u.test(rows[i+j+1].t)))continue;
          r.divider='상자 시작';r.openFrame=s[0];
          rows[stop].divider='상자 끝';rows[stop].closeFrame=true;
          i=stop;continue;
        }
        if(last<=first)continue;
        const strokes=group.slice(first-i-1,last-i);
        if(!strokes.every(x=>x.a)||!strokes.some(x=>symbolArt(rows[x.a.i].t.slice(x.a.p,x.a.e))))continue;
        const side=strokes.find(x=>x.b)?.b.p;
        while(side&&last+1<stop&&group[last-i].lo===side&&group[last-i].hi>side)last++;
        const base=Math.min(...strokes.map(x=>x.lo));
        const pads=group.filter((x,j)=>x.hi>x.lo&&(i+j+1<first||i+j+1>last)).map(x=>x.lo);
        const common=Math.min(...pads);
        for(let k=i;k<=stop;k++){
          const row=rows[k],x=group[k-i-1];
          const f=row.flow={type:'box',frame:s[0],first:i,last:stop};
          if(x?.lo==null)continue;
          if(k>=first&&k<=last){
            f.inside={first,last};
            if(x.a)f.ink={p:base,e:x.a.e};
            if(x.b||!x.a)f.content=cell(row,x.b?.p??x.lo,x.hi);
          }else f.content=cell(row,Math.min(common,x.lo),x.hi);
        }
        i=stop;continue;
      }
      // Converging connectors form a diagram. Moving the labels separately
      // would alter the topology, so size the entire diagram as one picture.
      if(/[─━═]{2,}/.test(s)&&/[<>◄►→←]/.test(s)&&/\p{L}/u.test(s)&&/^[│┃║ ]+$/.test(rows[i+1]?.t||'')){
        let j=i+1;
        while(j<rows.length&&free(rows[j])&&/[│┃║└┘┗┛◄►]/.test(rows[j].t))j++;
        if(j-i>=3&&rows.slice(i,j).some(x=>/[└┘┗┛]/.test(x.t))){
          if(free(rows[j])&&/^\s{3,}\S/.test(rows[j].t))j++;
          for(let k=i;k<j;k++)rows[k].flow={type:'figure',first:i,last:j-1,diagram:true,ink:{p:0,e:rows[k].t.trimEnd().length}};
          i=j-1;continue;
        }
      }
      if(!art.has(i)&&/^([-─━═=_])\1{4,}$/.test(s)&&!r.table&&!r.decor){
        r.divider='구분선';r.double=/^[═=]/.test(s);
        continue;
      }
      // Standalone ink or hatch marks, optionally wrapped in a pair of
      // backticks. A short emoticon in ordinary prose is not a caption.
      const a=art.get(i),b=notes.get(i);
      const tick=r.t.match(/^(\s*)\x60([^\x60]+)\x60(?:[ \t]+(.*?))?\s*$/);
      const block=r.t.match(/^(\s*)([░▒▓█╱╲]{3,})(?:[ \t]+(.*?))?\s*$/);
      const match=tick||block;
      if(!match||!/[░▒▓█╱╲]{3,}/.test(match[2])||/[\p{L}\p{N}]/u.test(match[2]))continue;
      const label=match[3]||'';
      if(label&&!/^(?:[*_]{0,2}[（(]|[*_]\S)/.test(label)&&!b)continue;
      const p=match[1].length+(tick?1:0),e=p+match[2].length;
      if(a&&(a.p<p||a.e>e))continue;
      r.flow={type:'figure',first:i,last:i,ink:{p,e},single:true};
      if(label){
        const at=r.t.lastIndexOf(label);
        r.flow.content=cell(r,at,at+label.length);r.flow.dir='right';
      }
    }
  }
  function finishGroups(rows){
    for(let i=0;i<rows.length;i++){
      const r=rows[i],f=r.flow;
      if(f){
        if(f.first!==i)continue;
        const group=rows.slice(i,f.last+1);
        if(f.type==='figure'&&!f.linked){
          const labels=group.filter(x=>x.flow.content);
          if(labels.length===1){
            const note=labels[0],c=note.flow.content,s=note.t.slice(c.p,c.e);
            if(s.length<=180&&/^(?:[*_]{0,2}[（(].*[)）][*_]{0,2}|[*_][^*_]+[*_])$/u.test(s))
              for(const x of group)x.flow.caption=true;
          }
        }
        if(f.type==='box'){
          const head=group[1],c=head.flow.content;
          if(c&&group.length>=4&&!head.flow.inside&&c.e>c.p){
            const title=head.t.slice(c.p,c.e).trim();
            if(!group[2].flow.content||group[2].flow.content.p===group[2].flow.content.e||
               /^[^\p{L}]*[A-Z][A-Z .\-]{3,}/u.test(title))head.flow.title=true;
          }
        }
        i=f.last;continue;
      }
      if(r.grid||r.code||r.boundary||r.depth)continue;
      if(i===0&&r.kind==='line'&&r.t.length<=40&&/^\s*📅\s*\d/u.test(rows[2]?.t||'')&&rows[1].kind==='blank')
        r.sectionTitle='문서 제목';
      if(i>2&&r.kind==='line'&&r.gap&&/^(?:P\.?S\.?|추신)\s*[:：. ]\s*\S/i.test(r.t)&&i>=rows.length-4)
        r.postscript=true;
      if(r.divider==='구분선'){
        for(let k=i+2;k<=i+3;k++){
          if(rows[k]?.divider!=='구분선')continue;
          const mid=rows.slice(i+1,k);
          if(mid.every(x=>!x.grid&&!x.flow&&!x.code&&!x.depth&&!x.divider&&x.kind==='line'&&x.t.trim()&&x.t.length<135)){
            mid.forEach((x,j)=>x.sectionTitle=j?'부제':'구역 제목');
          }
          break;
        }
      }else if(r.kind==='line'&&/^\s*\[\d{1,3}\]\s+\S/.test(r.t)&&r.t.length<126)r.sectionTitle='구역 제목';
      if(r.sectionTitle)r.titleCell=cell(r,0,r.t.length);
    }
  }
  // V5 links describe ranges, not the meaning of a translation. Keep the
  // punctuation, the two voices and every original line addressable.
  function editProse(rows,v){
    const free=r=>r&&!r.flow&&!r.grid&&!r.code&&!r.divider&&!r.sectionTitle&&
      (r.kind==='line'||r.kind==='item');
    const info=rows.map((r,i)=>free(r)?{
      first:i,last:i,labels:[],parts:[],pad:r.t.match(/^[ \t]*/)[0].length,
      run:r.a.some(a=>a.k==='연속 문단'||a.k==='여러 줄 괄호')
    }:null);
    const foreign=/[\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;
    const hangul=/\p{Script=Hangul}/u;
    const pairs=new Map();
    for(const g of v.rels){
      if(g.zone!=='본문'||!g.A.length||!g.B.length)continue;
      const a=g.A[0],b=g.B[0],i=a.i,m=info[i];
      if(!m||!info[b.i])continue;
      const t=rows[i].t;
      if(g.k==='항목과 값'&&i===b.i&&a.p>=rows[i].begin&&
         !/^\/\//.test(t.slice(b.p))&&!/^\d{1,2}$/.test(t.slice(a.p,a.e))&&
         !/^\s*[(（]/.test(t)){
        m.key={label:'항목명',p:a.p,e:a.e};
        m.value={label:'값',p:b.p,e:b.e};
      }
      if(g.k!=='대응 후보')continue;
      const left=t.slice(a.p,a.e),right=rows[b.i].t.slice(b.p,b.e);
      if(!foreign.test(left)||!hangul.test(right))continue;
      if(i===b.i){
        if(/^[（(]/.test(right)&&b.p>=rows[i].begin)m.aside={label:'같은 행 대응',p:b.p,e:b.e};
        continue;
      }
      // Only a continuous A then B sequence can be reflowed. Interleaved
      // columns, unclosed pairs, and unrelated material stay separate.
      const last=g.B.at(-1).i;
      if(b.i!==i+g.A.length||g.A.some((p,k)=>p.i!==i+k||!info[p.i])||
         g.B.some((p,k)=>p.i!==b.i+k||!info[p.i]))continue;
      const bracket=/^[（(]/.test(right);
      if(!bracket&&(a.p>rows[i].begin+4||left.length<4||right.length<4))continue;
      if(rows.slice(i+1,last+1).some(r=>r.marker||r.depth))continue;
      pairs.set(i,{first:i,last,ko:b.i});
    }

    // Keep a state strip atomic and scale only its repeated marks. Unlike a
    // drawn progress bar it remains selectable and searchable as written.
    for(const [i,r] of rows.entries()){
      const m=info[i];if(!m)continue;
      // A label can contain a parenthesised name or a time. Only consider
      // a colon followed by spacing, never the separator in a URL or 12:30.
      if(r.marker&&!m.key){
        const key=/^([^:：!?\n]{1,45})[:：][ \t]+(?=\S)/u.exec(r.t.slice(r.begin));
        if(key&&/\p{L}/u.test(key[1])){
          m.key={label:'항목명',p:r.begin,e:r.begin+key[1].length};
          m.value={label:'값',p:r.begin+key[0].length,e:r.t.length};
        }
      }
      const meter=/\[[■□▣●○█░▓▒]{3,64}\]/u.exec(r.t);
      if(meter&&meter.index>=r.begin&&(!r.t.slice(0,meter.index).trim()||m.key)){
        m.meter={label:'상태 표시',p:meter.index,e:meter.index+meter[0].length};
      }
      if(m.key&&!r.marker&&!m.meter&&!info[i-1]?.key&&!info[i+1]?.key&&
        !/^[A-Z][A-Z _.-]+$/.test(r.t.slice(m.key.p,m.key.e)))m.key=null;
    }
    // Wrappers are selected independently of the reading width. Only
    // physically adjacent rows with conventional list/quote indents inherit.
    for(let i=0;i<rows.length;i++){
      const first=rows[i],m=info[i];if(!m)continue;
      let pair=pairs.get(i),last=pair?.last??i;
      const lead=first.depth||first.marker;
      if(!pair&&lead){
        for(let j=i+1;j<rows.length;j++){
          const n=info[j],r=rows[j];
          if(!n||r.depth||n.pad<=m.pad||r.marker&&!first.depth)break;
          if(pairs.has(j)){pair=pairs.get(j);last=pair.last;break}
          last=j;
        }
      }
      if(!pair&&i===last&&!m.key&&!m.meter&&!m.aside)continue;
      const quote=first.depth>0;
      // When an indented list is echoed as another list, V5 may pair
      // just the final item with the next heading. Keep both lists inside
      // the enclosing quotation, stopping at the first structural break.
      if(quote&&pair&&pair.first>i&&rows[pair.first].marker&&rows[last+1]?.marker){
        for(let j=last+1;info[j]&&info[j].pad>m.pad&&!rows[j].depth&&hangul.test(rows[j].t);j++)last=j;
        pair.first=i;
      }
      let marker='';
      for(let j=i;j<=last;j++){
        const n=info[j],r=rows[j];
        if(r.marker)marker=r.marker;
        else if(pair?.ko===j&&!first.marker)marker='';
        n.marker=marker;
        n.first=i;n.last=last;
        if(quote)n.labels.push('인용 묶음');
        if(first.marker)n.labels.push(j===i?'목록 항목':'목록 이어짐');
        if(pair&&j>=pair.first){
          n.lang=j>=pair.ko?'koEcho':'otherScript';
          n.labels.push(j>=pair.ko?'대응 · 한글':'대응 · 앞 구간');
          n.parts.push({label:'대응 구간',p:Math.max(n.pad,r.begin),e:r.t.length});
        }
        if(n.key){n.labels.push('항목과 값');n.parts.push(n.key,n.value)}
        for(const p of [n.aside,n.meter])if(p){n.labels.push(p.label);n.parts.push(p)}
        // Preserve short, emphatic and poetic breaks. A long, unfinished
        // phrase in a confirmed run can flow into its following source line.
        if(j>i){
          const prev=rows[j-1].t.trim();
          n.join=!r.marker&&n.lang===info[j-1].lang&&
            (n.run||first.marker&&j>i+1)&&!/[.!?。！？…:："'”’)]$/u.test(prev)&&
            (prev.length>=32||n.lang==='koEcho'&&prev.length>=16);
        }
        r.prose=n;
      }
      m.quote=quote;m.pair=!!pair;
      i=last;
    }
  }

  function proseBlock(rows,i,show,esc){
    const first=rows[i],m=first.prose;
    if(!m)return null;
    let html='<div class="passage'+(first.gap?' spaced':'')+(m.quote?' partQuote':'')+
      (m.pair?' paired':'')+(first.marker?' enumerated':'')+(m.meter?' statusLine':'')+'">';
    let opened=false;
    for(let j=i;j<=m.last;j++){
      const r=rows[j],p=r.prose,{t,x}=r;
      if(!p.join){
        if(opened)html+='</div>';
        const marker=p.marker;
        const hanging=marker?' style="--gutter:'+Math.min(3.8,Math.max(1.65,marker.length*.66+.5))+'em"':'';
        html+='<div class="phrase '+(p.lang||'')+(marker?' hanging':'')+'"'+hanging+'>';
        opened=true;
      }else html+=' ';
      const events=r.events.slice();
      function wrap(span,cls,style=''){
        if(!span||span.p<r.begin||events.some(a=>!(a.tail&&span.e===t.length&&a.p>span.p)&&(a.p<span.e&&a.e>span.p||
           a.e===a.p&&a.p>=span.p&&a.p<=span.e&&!(a.p===span.p&&a.html==='</span>'))))return;
        events.push({p:span.p,e:span.p,html:'<span class="'+cls+'"'+style+'>'},{p:span.e,e:span.e,html:'</span>'});
      }
      if(p.key&&p.meter)wrap({p:p.key.p,e:p.meter.p},'keyName stateLabel');
      else wrap(p.key,'keyName');
      const aside=p.aside;
      const joined=aside&&events.some(a=>a.tail&&a.p>aside.p&&a.p<aside.e);
      wrap(joined?{...aside,e:t.length}:aside,'echoAside');
      if(p.meter)wrap(p.meter,'stateTrack',' style="--ticks:'+(p.meter.e-p.meter.p)+'"');
      const begin=Math.min(Math.max(r.begin,p.pad),r.events[0]?.p??t.length);
      const gap=show(x,x+begin,true);
      html+='<span data-at="'+x+'" data-from="'+(x+begin)+'" data-to="'+(x+t.length)+'" class="phraseLine'+(r.marker?' hasMark':'')+'">';
      if(r.marker)html+='<span class="bullet">'+(gap||esc(r.marker))+'</span>';
      else html+=gap;
      let pos=begin;
      for(const a of events.sort((a,b)=>a.p-b.p||a.e-b.e)){
        check(a.p>=pos&&a.e<=t.length);
        html+=show(x+pos,x+a.p)+a.html+show(x+a.p,x+a.e,true);
        pos=a.e;
      }
      html+=show(x+pos,x+t.length)+'</span>';
    }
    return {html:html+'</div></div>',last:m.last};
  }
  // Build display fragments in original UTF-16 coordinates. Nothing here
  // changes the V5 rows, the split, or the text saved in the library.
  // Only split at a matched frame and a visible gutter. A suffix must
  // belong to exactly one output range, including the last corner's note.
  function panels(rows){
    for(let i=0;i+2<rows.length;i++){
      const r=rows[i],top=r.t.trimEnd();
      if(r.flow||r.grid||r.code||r.divider||r.depth||r.boundary)continue;
      // Independently backticked lines sometimes form one panel. Require
      // matching rails and walls, keeping the closing note outside the ink.
      const rail=top.match(/^\s*\x60([=-]{4,})\x60$/u);
      if(rail){
        const parts=[];
        for(let j=i;j<rows.length&&j<=i+24;j++){
          const row=rows[j];
          if(row.flow||row.grid||row.code||row.divider||row.depth||row.boundary)break;
          const m=row.t.match(/^(\s*)\x60([^\x60]+)\x60(\s*)(.*)$/u);
          if(!m)break;
          const p=m[1].length+1,e=p+m[2].length;
          const ink={p,e};
          if(j>i+1&&m[2]===rail[1]){
            if(m[4]&&(!m[3]||!/\p{L}/u.test(m[4])))break;
            parts.push({ink,content:m[4]?cell(row,e+1+m[3].length,row.t.trimEnd().length):null});
            parts.forEach((part,k)=>rows[i+k].flow={type:'figure',first:i,last:j,dir:'right',...part});
            i=j;break;
          }
          if(m[4]||j!==i&&!/^\|{1,2}[^|]+\|{1,2}$/u.test(m[2]))break;
          parts.push({ink});
        }
        continue;
      }
      const side=top.match(/^(\s*)([┌╔┏╭])([─═━]{4,})([┐╗┓╮])$/u);
      if(side){
        const shape={'┌':'─┐│└┘','╔':'═╗║╚╝','┏':'━┓┃┗┛','╭':'─╮│╰╯'}[side[2]];
        const [rail,right,wall,bottom,end]=shape;
        if(right!==side[4]||rail.repeat(side[3].length)!==side[3])continue;
        const parts=[{ink:{p:side[1].length,e:top.length}}];
        let closed=false,arrow=false,j=i+1;
        for(;j<rows.length&&j<=i+12;j++){
          const row=rows[j],t=row.t;
          if(row.code||row.depth||row.boundary||row.flow||row.grid||row.divider||!t.startsWith(side[1]))break;
          const p=side[1].length,last=t.startsWith(bottom+side[3]+end,p);
          const e=last?top.length:t.indexOf(wall,p+1)+1;
          if(!last&&(t[p]!==wall||e<=p+2))break;
          const suffix=t.slice(e),part={ink:{p,e}};
          if(suffix.trim()){
            if(!/^\s{2,}/.test(suffix)||!/\p{L}/u.test(suffix)||/[│┃║└┌╔╚]/u.test(suffix))break;
            if(/^\s*(?:<[-=]+|←|⇐)/.test(suffix))arrow=true;
            part.content=cell(row,t.length-suffix.trimStart().length,t.trimEnd().length);
          }
          parts.push(part);
          if(last){closed=true;break}
        }
        if(closed&&arrow){
          parts.forEach((part,k)=>rows[i+k].flow={type:'figure',first:i,last:j,dir:'right',...part});
          i=j;
        }
        continue;
      }
      // Closed ASCII frame with a single illustrated note. Require both
      // the arrow and a stable empty column between strokes and prose.
      if(!/^\s*\+-{8,}\+$/.test(top))continue;
      const block=[];
      let j=i+1;
      for(;j<rows.length&&j<=i+18;j++){
        const row=rows[j];
        if(row.code||row.depth||row.boundary||row.flow||row.grid||row.divider)break;
        if(row.t.trimEnd()===top)break;
        const m=row.t.match(/^(\s*\|)([^|]*)\|\s*$/u);
        if(!m)break;
        block.push({row,p:m[1].length,e:m[1].length+m[2].trimEnd().length,inner:m[2].trimEnd()});
      }
      if(rows[j]?.t.trimEnd()!==top||rows[j].code||rows[j].grid||rows[j].flow||rows[j].boundary||
         rows[j].divider||rows[j].depth||block.length<3||j!==i+block.length+1)continue;
      const title=/^\s*\[.+\]\s*$/.test(block[0].inner)?1:0;
      const marks=block.slice(title).flatMap(({inner})=>[...inner.matchAll(/(?<=\s{2})(?:<-+|←)\s+(?=\p{L})/gu)]);
      if(marks.length!==1)continue;
      const cut=marks[0].index;
      const bits=block.slice(title).map(({row,p,e,inner})=>{
        const a=inner.slice(0,cut),b=inner.slice(cut);
        if(!a.trim()||/\p{L}{2}/u.test(a)||!/[\\\/()_.\x60'-]/.test(a)||
           b&&(!/\s{2}$/.test(a)||!/\p{L}/u.test(b)))return null;
        return {ink:{p,e:p+a.trimEnd().length},content:b?cell(row,p+cut+b.length-b.trimStart().length,e):null};
      });
      if(bits.includes(null))continue;
      const props={type:'box',frame:'+',first:i,last:j};
      rows[i].flow={...props};rows[j].flow={...props};
      if(title){
        const {row,p,e}=block[0];
        row.flow={...props,title:true,content:cell(row,p,e)};
      }
      bits.forEach((bit,k)=>block[k+title].row.flow={...props,inside:{last:j-1},dir:'right',...bit});
      i=j;
    }
  }
  // Conservative fallback after grids, illustrated panels and plain frames.
  // Rebuild only closed single-column notices. In an unclosed outer text
  // fence the inner text stays literal, even when it resembles markup.
  function notices(rows){
    const edges={'╔':'═╗║╠╣╚╝','┌':'─┐│├┤└┘','┏':'━┓┃┣┫┗┛','╭':'─╮│├┤╰╯','+':'-+|++++'};
    for(let i=0;i+2<rows.length;i++){
      const first=rows[i],top=first.t.trim();
      if(first.flow||first.grid||first.depth||first.boundary||first.divider||first.prefix)continue;
      const literal=!!first.code;
      if(literal&&!first.fenceInfo?.openText)continue;
      const emblem=top.match(/^(\p{Extended_Pictographic}\uFE0F?)([═─━]{8,})\1$/u);
      const spec=emblem?'═╗║╠╣╚╝':edges[top[0]];
      if(!spec)continue;
      const [rail,right,side,leftCut,rightCut,bl,br]=spec;
      if(!emblem&&(top.length<10||top!==top[0]+rail.repeat(top.length-2)+right))continue;
      const bottom=emblem?top:bl+rail.repeat(top.length-2)+br;
      const mid=leftCut+rail.repeat(top.length-2)+rightCut;
      const parts=[null];
      let j=i+1,letters=0,numbered=0,hasArrow=false;
      for(;j<=i+72&&j<rows.length;j++){
        const row=rows[j],t=row.t,s=t.trim();
        if(row.flow||row.grid||row.depth||row.boundary||row.divider||row.prefix||
          !!row.code!==literal||literal&&first.fenceInfo!==row.fenceInfo)break;
        if(s===bottom){
          if(letters<10||parts.length<3||hasArrow&&numbered<2)break;
          parts.push(null);
          for(let n=i;n<=j;n++){
            const a=rows[n],c=parts[n-i];
            const f=a.flow={type:'box',frame:emblem?'╔':top[0],first:i,last:j,notice:true,literal};
            if(c)f.content=literal?{...c,begin:0,events:[]}:cell(a,c.p,c.e);
            else if(emblem&&(n===i||n===j)){
              const p=a.t.indexOf(emblem[1]),e=a.t.lastIndexOf(emblem[1]);
              f.corners=[{p,e:p+emblem[1].length},{p:e,e:e+emblem[1].length}];
            }
            delete a.hold;
          }
          i=j;break;
        }
        if(s===mid){parts.push(null);continue}
        if(!s.startsWith(side)||!s.endsWith(side)||s.length<2)break;
        const inner=s.slice(1,-1),label=inner.trim(),p=t.indexOf(side)+1+inner.length-inner.trimStart().length;
        // A pair of labelled values separated by a single pipe is prose.
        // Exclude tables, shapes, nested boxes and diagram connectors.
        const columns=label.split('|');
        if(columns.length>1&&(columns.length!==2||!columns.every(c=>/^\s*[\p{L} ._-]{2,24}[:：]\s*\S/u.test(c))))break;
        if(/[\u2500-\u259f\u2800-\u28ff\t\x60\\]|<-|->|={2,}|[-_*]{4,}|[ ]{4,}\S/u.test(label))break;
        if(/[←→↔↑↓↗↘↙↖]/u.test(label))hasArrow=true;
        if(/^\d+[.)]\s/.test(label))numbered++;
        if(label&&!/\p{L}{2}/u.test(label)&&!/\d\.\s+\p{L}/u.test(label))break;
        letters+=(label.match(/\p{L}/gu)||[]).length;
        parts.push({p,e:p+label.length});
      }
    }
    // Hanging paragraphs in numbered information cards. Keep each source
    // row addressable, and never join across a rail, item or language pair.
    for(let i=0;i<rows.length;i++){
      const f=rows[i].flow;
      if(!f||f.type!=='box'||!f.content||f.inside||f.content.marker)continue;
      const value=r=>r.t.slice(r.flow.content.p,r.flow.content.e).trim();
      if(!/^#\d+\s+\p{L}/u.test(value(rows[i])))continue;
      let j=i+1;
      for(;j<f.last;j++){
        const r=rows[j],c=r.flow?.content;
        if(!c||c.marker||r.flow.inside||!value(r)||/^(?:#|\d+[.)]\s|[-*•]\s)/u.test(value(r)))break;
      }
      if(j-i<3)continue;
      for(let k=i;k<j;k++){
        const row=rows[k],c=row.flow.content;
        c.p+=row.t.slice(c.p,c.e).length-row.t.slice(c.p,c.e).trimStart().length;
        if(!row.flow.literal)row.flow.content=cell(row,c.p,c.e);
        row.flow.paragraph=k===i||/^[（(]/u.test(value(row))?'start':'continued';
      }
      i=j-1;
    }
  }

  function compose(rows,v){
    panels(rows);
    const frames={'╔':'═╗║╠╣╚╝','┌':'─┐│├┤└┘','┏':'━┓┃┣┫┗┛','╭':'─╮│├┤╰╯'};
    const reasons=(a,b,why)=>{
      for(let i=a;i<=b;i++)if(!rows[i].flow&&!rows[i].grid&&!rows[i].divider)rows[i].hold??=why;
    };
    const drawings=v.rels.filter(g=>(g.k==='그림'||g.k==='부분 그림')&&g.A.length>=2);
    const covered=new Set();
    for(const g of drawings)for(const a of g.A)covered.add(a.i);
    const bar=(t,left,h,right)=>t.length>=5&&t[0]===left&&t.at(-1)===right&&
      t.slice(1,-1)===h.repeat(t.length-2);
    const edge=r=>r.t.slice(r.prefix?.length||0).trim();
    // A broken opening must not consume a later independent box.
    for(let i=0;i<rows.length;i++){
      if(rows[i].grid||rows[i].flow||rows[i].divider)continue;
      const top=edge(rows[i]),spec=frames[top[0]];
      if(!spec)continue;
      const [h,right,wall,l,r,b,e]=spec;
      let j=i+1,why='',closed=false,letters=0;
      const parts=[{rule:true}];
      if(!bar(top,top[0],h,right))why='복합 모서리 또는 칸막이';
      for(;j<rows.length;j++){
        const row=rows[j],s=edge(row);
        if(!s||frames[s[0]])break;
        if(bar(s,b,h,e)){closed=true;parts.push({rule:true});break}
        if(bar(s,l,h,r)){parts.push({rule:true});continue}
        if(!s.startsWith(wall)||!s.endsWith(wall)||s.length<2)break;
        const p=row.t.indexOf(wall)+1,t=s.slice(1,-1),trim=t.trim();
        letters+=(t.match(/\p{L}/gu)||[]).length;
        // A list arrow or an inline transition in a long bullet is still
        // prose. A connector between short labels may be a diagram.
        const bullet=/^(?:->|→|[•●▪])\s+\S/.test(trim)&&/\p{L}{3}/u.test(trim);
        const title=j===i+1&&/(?:[A-Z] ){3}/.test(trim)&&!/[a-z]|\d{2}/.test(trim);
        // A stroke wholly inside a face is not a cell separator.
        let shape=t;
        for(const a of row.a)if(a.k==='카오모지'&&a.p>=p&&a.e<=p+t.length&&a.e-a.p<24)
          shape=shape.slice(0,a.p-p)+'o'.repeat(a.e-a.p)+shape.slice(a.e-p);
        if(/[\u2500-\u259f\u2800-\u28ff|←↔↑↓↗↘↙↖\t\x60\\]|<-|\u3000{2}/u.test(shape.trim())||t.includes('\t')||
           !title&&/ {3,}/.test(trim)||!bullet&&/→|->/.test(trim))
          why='내부 구획·연결선 또는 열 정렬';
        if(covered.has(j)||trim&&!/[\p{L}\p{N}]/u.test(trim))why='그림 또는 도식';
        parts.push({p,e:p+t.trimEnd().length,pad:t.slice(0,t.length-t.trimStart().length)});
      }
      if(!closed){
        reasons(i,Math.max(i,j-1),why||'테두리 닫힘 또는 옆선 불명확');
        if(j<rows.length&&frames[edge(rows[j])[0]]&&j>i+1){
          // Protect the complete nested run, including its inner opening.
          let k=j;
          while(k<rows.length&&/^[\u2500-\u257f]/u.test(edge(rows[k])))k++;
          reasons(i,k-1,'중첩 또는 연속 테두리 불명확');i=k-1;
        }
        continue;
      }
      const block=rows.slice(i,j+1);
      if(block.some(x=>x.code||x.boundary))why='코드 보호';
      if(block.some(x=>x.depth!==rows[i].depth||x.prefix!==rows[i].prefix))why='인용 경계 변화';
      if(letters<4)why='본문 근거 부족';
      const filled=parts.filter(x=>!x.rule&&x.e>x.p);
      let common=filled[0]?.pad||'';
      for(const x of filled){
        let k=0;while(k<common.length&&common[k]===x.pad[k])k++;
        common=common.slice(0,k);
      }
      if(why)reasons(i,j,why);
      else for(const [k,part] of parts.entries()){
        const row=rows[i+k],p=part.p+common.length;
        const content=part.rule?null:cell(row,Math.min(p,part.e),part.e);
        // A padded, short title above a divider can be centred by CSS.
        const center=k===1&&parts[2]?.rule&&parts.length>3&&part.pad?.length>common.length+3;
        if(center&&content)Object.assign(content,cell(row,part.p+part.pad.length,part.e));
        row.flow={type:'box',first:i,last:j,frame:top[0],content,center};
      }
      i=j;
    }
    for(const row of rows)if(!row.flow&&!row.grid&&!row.divider&&/[┌┐└┘╔╗╚╝┏┓┗┛├┤┼┬┴╠╣╬]/.test(row.t))
      row.hold??=row.code?'코드 보호':'불완전한 틀 또는 내부 칸막이';
    for(const g of drawings){
      const {A,B}=g,indices=[...A,...B].map(a=>a.i);
      const first=Math.min(...indices),last=Math.max(...indices);
      if(first<0||last>=rows.length)continue;
      const block=rows.slice(first,last+1);
      if(block.some(r=>r.grid||r.divider||r.flow))continue;
      const reject=why=>reasons(first,last,why);
      if(block.some(r=>r.code||r.boundary)){reject('코드 보호');continue}
      if(B.length&&A.every(a=>/^[\s\p{L}\p{N}.:([（【\-]+$/u.test(rows[a.i].t.slice(a.p,a.e)))){
        reject('문장 표지 또는 항목명');continue;
      }
      if(A.some(a=>{
        const r=rows[a.i],s=r.t.slice(a.p,a.e).trim();
        return r.kind==='heading'||r.kind==='item'||/^(?:#{1,6}\s|>\s+[*_]|[-*+]\s+\[)/.test(s)||
          /[*_~]{1,3}[^*_~]*\p{L}[^*_~]*[*_~]{1,3}/u.test(s)&&!/[|/\\]/.test(s)||
          r.table&&/\p{L}/u.test(s)&&!/^\x60/.test(r.t)&&(/[*_~]/.test(s)||/\p{L}{2}/u.test(s));
      })){reject('제목·목록 또는 본문 서식 보호');continue}
      if(block.some(r=>r.flow||r.hold)||g.zone||g.k!=='그림'){reject('중첩 범위 또는 다중 열');continue}
      const aa=new Map(A.map(a=>[a.i,a])),bb=new Map(B.map(a=>[a.i,a]));
      if(aa.size!==A.length||bb.size!==B.length){reject('한 행에 여러 그림 또는 글');continue}
      const parts=[];
      let bad='',dir='',ref=0;
      for(let i=first;i<=last;i++){
        const row=rows[i],{t}=row,a=aa.get(i),b=bb.get(i),part={};
        if(!a&&!b){bad='연결되지 않은 행';break}
        if([a,b].some(x=>x&&(x.p<0||x.e<=x.p||x.e>t.length))){bad='범위 불일치';break}
        let start=0,end=t.trimEnd().length;
        if(a&&b){
          const side=a.e<=b.p?'right':b.e<=a.p?'left':'';
          if(!side||dir&&dir!==side){bad='좌우 관계 불명확';break}
          dir=side;
        }
        if(b){
          let {p,e}=b;
          if(a&&dir==='right'){
            // A detached paw, wing or stroke may be classified as the
            // beginning of B. Keep it with A when followed by a clear gutter.
            const seam=t.slice(p,e).match(/^(?:[<>\\/|()^]+|\(\x60\\|\) \)) {2,}(?=\S)/);
            if(seam)p+=seam[0].length;
            end=t.slice(0,p).trimEnd().length;
          }else if(a)start=e;
          if(!a&&t.slice(0,p).trim()||t.slice(e).trim()&&(!a||dir==='right')){
            bad='옆 글 밖에 다른 내용';break;
          }
          if(a&&dir==='left'&&t.slice(0,p).trim()){bad='왼쪽 글 경계 불명확';break}
          const caption=t.slice(p,e);
          if(!caption.trim()||/^[│║┃]|[│║┃]\s*$/.test(caption)){bad='글과 테두리 겹침';break}
          part.content=cell(row,p,e);
          if(a&&(dir==='right'?/^\s*(?:<[-=]+|[←⇐↖↙])/u:/([-=]+>|[→⇒↗↘])\s*$/u).test(caption))part.ref=++ref;
        }
        if(a){
          const before=t.slice(start,a.p),after=t.slice(a.e,end);
          const tick=before.match(/^\s*(\x60+)[ \t]*$/);
          if(tick&&after.trim()===tick[1]){
            start+=before.indexOf(tick[1])+tick[1].length;
            end-=tick[1].length;
          }else if(before.trim()||after.trim()&&!/^[\s<>\\/|()^\x60]+$/.test(after)){
            bad='그림 외부 기호 또는 인용 경계';break;
          }
          if(start>a.p||end<a.e){bad='그림 범위 불일치';break}
          part.ink={p:start,e:end};
        }
        parts.push(part);
      }
      if(bad||B.length&&!dir||B.length&&!parts.some((p,k)=>p.content&&/\p{L}/u.test(block[k].t.slice(p.content.p,p.content.e)))){
        reject(bad||'독립적인 옆 글 근거 부족');continue;
      }
      for(const [k,part] of parts.entries())block[k].flow={type:'figure',first,last,dir,linked:!!ref,...part};
    }
  }
  // Each lane owns a disjoint set of source fragments. Only replace a
  // complete block, after checking every non-blank code unit at its boundary.
  function arrangeScenes(rows,v){
    const artwork=p=>['art','emoji','face'].includes(p.kind);
    const title=p=>p.kind==='text'||p.kind==='label';
    for(const s of v.scenes||[]){
      if(s.state!=='confirmed'||s.last<=s.first||s.last-s.first>24||s.parts.length>320)continue;
      let {first,last}=s;
      const items=s.parts.filter(p=>p.kind!=='space');
      const rowOf=p=>rows[p.i],raw=p=>rowOf(p).t.slice(p.p,p.e);
      const marks=items.filter(p=>p.kind==='operator'||p.kind==='line');
      const vertical=marks.filter(p=>p.role==='세로 연결');
      const cable=marks.find(p=>p.role==='연결선');
      const groups=[...new Set(items.filter(artwork).map(p=>p.group))];
      const branch=vertical.length&&first>0&&/^\s*│\s+│\s*$/.test(rows[first].t)&&
        /[<←]─{2,}.+─{2,}[>→]/u.test(rows[first-1].t);
      if(branch)first--;
      if(!marks.length&&groups.length<3)continue;
      const set=rows.slice(first,last+1);
      if(set.some(r=>r.grid||r.sceneLayout||r.code||r.boundary||r.depth||r.divider||r.sectionTitle||r.openFrame||r.closeFrame||
        r.kind==='heading'||r.kind==='item'||r.flow?.type==='box'||[r.flow,r.prose].some(f=>f&&(f.first<first||f.last>last))))continue;
      const plan=set.map(()=>[]);
      let type='',why='';
      const add=(i,p,e,group,role,pad=0)=>{
        if(e<p||p<0||e>rows[i].t.length)return;
        const r=rows[i],part=role==='label'?cell(r,p,e):{p,e};
        plan[i-first].push({...part,i,group,role,pad});
      };
      function note(i,p,e,group){
        const text=rows[i].t.slice(p,e);
        if(text.trim())add(i,p+text.length-text.trimStart().length,p+text.trimEnd().length,group,'label');
      }
      if(branch){
        type='diagram';why='여러 대상에 걸친 분기와 방향을 한 그림으로 유지';
        const margin=Math.min(...set.map(r=>r.t.match(/^ */)[0].length));
        const head=set[0].t.match(/^(\s*\[[^\]]+\][^─<←]*?)([<←]─{2,})([^─]+)(─{2,}[>→])([^─]*\[[^\]]+\]\s*)$/u);
        // Two converging elbows can share one scale while the endpoints
        // and the annotation below the shared stem use the reader's size.
        if(head&&set.length===5&&/^\s*└─+►.+◄─+┘\s*$/u.test(set[2].t)&&
          /^\s*│\s*$/u.test(set[3].t)&&/^\s*["“].*["”]/u.test(set[4].t)){
          type='fork';why='양쪽 이름과 대화 설명은 별도 줄바꿈 · 합류하는 두 꺾은선과 가운데 대상은 원형 보존';
          let p=0;
          for(let j=1;j<=5;j++){
            const e=p+head[j].length;
            if(j%2)note(first,p,e,j);else add(first,p,e,j,'sign');
            p=e;
          }
          const inset=Math.min(...set.slice(1,4).map(r=>r.t.match(/^ */)[0].length));
          for(let i=1;i<=3;i++)add(first+i,inset,set[i].t.trimEnd().length,6,'ink');
          note(last,0,set[4].t.length,7);
        }else for(const [k,r] of set.entries())add(first+k,margin,r.t.trimEnd().length,0,'ink');
      }else if(cable){
        // Two nested, closed panels bridged by one horizontal stroke. Reject
        // broken frames, extra terminals and text outside the outer rails.
        if(marks.length!==1||!s.links.some(l=>l.from===cable.id&&l.kind==='연결')||
          !s.links.some(l=>l.to===cable.id&&l.kind==='연결')||
          s.links.filter(l=>l.kind==='상하 테두리').length!==3)continue;
        const top=rows[first].t.trim();
        if(!/^\+[-=]+\+$/.test(top)||rows[last].t.trim()!==top)continue;
        let opened=false,closed=false,valid=true;
        add(first,0,0,0,'rail');add(last,0,0,0,'rail');
        for(let i=first+1;i<last;i++){
          const t=rows[i].t,body=t.trim(),p=t.indexOf('|')+1,e=t.lastIndexOf('|');
          if(!/^\|[^|]*\|$/.test(body)){valid=false;break}
          if(!opened&&/^┌─+┐\s+┌─+┐$/.test(t.slice(p,e).trim())){add(i,p,p,0,'rail');opened=true;continue}
          if(opened&&!closed&&/^└─+┘\s+└─+┘$/.test(t.slice(p,e).trim())){add(i,p,p,0,'rail');closed=true;continue}
          if(!opened||closed){
            if(closed&&t.slice(p,e).trim()){valid=false;break}
            if(t.slice(p,e).trim())note(i,p,e,0);
            else add(i,p,p,0,'rail');
            continue;
          }
          const walls=[...t.matchAll(/[│├┤]/gu)].map(m=>m.index);
          if(walls.length!==4){valid=false;break}
          const [a,b,c,d]=walls;
          note(i,a+1,b,1);
          if(i===cable.i)add(i,cable.p,cable.e,2,'sign');
          else note(i,b+1,c,2);
          note(i,c+1,d,3);
        }
        if(!valid||!closed||![1,3].every(g=>plan.some(row=>row.some(a=>a.group===g))))continue;
        type='wired';why='닫힌 두 틀과 양 끝이 확인된 선 · 연결 문구를 선과 함께 배치';
      }else if(vertical.length){
        // A downwards chain may contain one two-way exchange. A corner
        // or unpaired branch must not be flattened into a sequence.
        if(!vertical.some(p=>p.direction==='down')||vertical.some(p=>p.direction&&p.direction!=='down')||
          marks.filter(p=>p.direction==='both').length>1||items.some(p=>p.kind==='frame'))continue;
        let valid=true,before=0;
        for(let i=first;i<=last;i++){
          const t=rows[i].t,stem=vertical.find(a=>a.i===i);
          const pair=marks.find(a=>a.i===i&&a.direction==='both');
          if(stem){
            if(t.slice(0,stem.p).trim()||i===first||i===last){valid=false;break}
            add(i,stem.p,stem.e,before,'stem');
            note(i,stem.e,t.length,before);
          }else if(pair){
            if(!t.slice(0,pair.p).trim()||!t.slice(pair.e).trim()){valid=false;break}
            note(i,0,pair.p,1);add(i,pair.p,pair.e,2,'sign');note(i,pair.e,t.length,3);before=4;
          }else note(i,0,t.length,before);
        }
        if(!valid)continue;
        type='chain';why='세로 흐름을 유지하고 양방향 기호를 대화 상대 사이에 배치';
      }else{
        if(items.some(p=>p.kind==='frame')||groups.length<2||groups.length>6||groups.includes(null))continue;
        const links=marks.filter(m=>m.kind==='line');
        const ops=marks.filter(m=>m.kind==='operator');
        const signs=new Map();
        let order=[];
        if(ops.length&&!links.length){
          if(ops.length>2||ops.some(p=>p.i!==ops[0].i))continue;
          for(const op of ops){
            const edges=s.links.filter(l=>l.kind==='연산·비교'&&l.state==='confirmed');
            const a=s.parts[edges.find(l=>l.to===op.id)?.from],b=s.parts[edges.find(l=>l.from===op.id)?.to];
            if(!a||!b||!artwork(a)||!artwork(b)||a.group===b.group||order.length&&order.at(-1)!==a.group)break;
            if(!order.length)order.push(a.group);
            const n=order.length;
            order.push(null,b.group);signs.set(op.id,n);
            for(const l of s.links)if(l.from===op.id&&l.kind==='양끝 장식')signs.set(l.to,n);
          }
          if(order.length!==2*ops.length+1)continue;
          type=ops.length===1?'pair':'equation';why='연산·비교 양끝의 그림과 각 문구를 묶고 원래 순서를 유지';
        }else if(links.length===1&&!ops.length){
          const arrow=links[0];
          if(!['left','right','both'].includes(arrow.direction))continue;
          const ends=s.links.filter(l=>l.kind.endsWith('방향 연결')&&l.state==='confirmed'&&(l.to===arrow.id||l.from===arrow.id))
            .map(l=>s.parts[l.from===arrow.id?l.to:l.from]).sort((a,b)=>a.p-b.p);
          if(ends.length!==2||!ends.every(artwork)||ends[0].group===ends[1].group)continue;
          order=[ends[0].group,null,ends[1].group];signs.set(arrow.id,1);
          for(const link of s.links)if(link.to===arrow.id&&link.kind==='연결 표식')signs.set(link.from,1);
          type='route';why='양끝이 확인된 화살표와 위쪽 표식을 두 그림 사이에 유지';
        }else if(!marks.length&&groups.length>=3){
          const heads=items.filter(a=>artwork(a)&&a.i===first);
          order=[...new Set(heads.map(p=>p.group))];
          if(order.length!==groups.length||!order.every(g=>items.some(a=>a.group===g&&artwork(a)&&a.i>first)))continue;
          type='landscape';why='여러 행의 독립된 그림 열을 왼쪽부터 연결하고 각 열의 문구를 아래로 분리';
        }else continue;
        if(new Set(order.filter(a=>a!=null)).size!==order.filter(a=>a!=null).length)continue;
        const lane=p=>signs.get(p.id)??(p.group==null?-1:order.indexOf(p.group));
        if(items.some(a=>lane(a)<0)||items.some((a,j)=>j&&a.i===items[j-1].i&&lane(a)<lane(items[j-1])))continue;
        for(let n=0;n<order.length;n++){
          const pieces=items.filter(a=>lane(a)===n),symbol=order[n]===null;
          const base=Math.min(...pieces.filter(artwork).map(p=>p.left));
          for(let i=first;i<=last;i++){
            const parts=pieces.filter(p=>p.i===i);if(!parts.length)continue;
            if(symbol){add(i,parts[0].p,parts.at(-1).e,n,parts.some(p=>p.kind==='line')?'arrow':'sign');continue}
            const drawing=parts.filter(artwork),labels=parts.filter(title);
            if(drawing.length)add(i,drawing[0].p,drawing.at(-1).e,n,'ink',drawing[0].left-base);
            if(labels.length)add(i,labels[0].p,labels.at(-1).e,n,'label');
          }
        }
      }
      if(!type)continue;
      const skip=type==='wired'?/^[\s|+┌─┐└┘├┤│=-]*$/u:/^\s*$/u;
      const valid=plan.every((parts,k)=>{
        const r=set[k];
        if(!parts.length)return false;
        let end=0;
        for(const a of parts.sort((a,b)=>a.p-b.p)){
          if(a.p<end||!skip.test(r.t.slice(end,a.p)))return false;
          end=a.e;
        }
        return skip.test(r.t.slice(end));
      });
      if(!valid)continue;
      set.forEach((r,k)=>{
        delete r.prose;delete r.flow;delete r.hold;r.events=[];
        r.sceneLayout={first,last,type,parts:plan[k],why};
      });
    }
  }
  function plan(card,text){
    const key=card?.piece;
    if(key&&plans.has(key)&&key.body===text)return plans.get(key);
    const v=structure(text);
    let end=0;
    const rows=v.rows.map(row=>{
      const {x,length,breakLength}=row;
      check(x===end&&length>=0&&x+length+breakLength<=text.length);
      end=x+length+breakLength;
      return {x,t:text.slice(x,x+length),a:row.a,art:[],fragments:[],begin:0,depth:0,events:[]};
    });
    check(end===text.length);
    for(const {k,A,B} of v.rels){
      if(k==='그림'||k==='부분 그림'){
        for(const a of A)rows[a.i].art.push(a);
        for(const b of B)rows[b.i].beside=true;
      }
      if(k==='장식 구역')for(const a of A)rows[a.i].decor=true;
    }
    const original=project(card,text,rows);
    for(const scene of v.scenes||[])for(const a of scene.parts){
      if(a.protect&&['art','face','emoji'].includes(a.kind)&&a.state==='confirmed')
        (rows[a.i].sceneInk??=[]).push(a);
    }
    if(original.length)applyFences(rows,original,'source');
    // A longer outer fence can contain genuine inner fences. Never let a
    // leftover run inside an already identified code block reopen the rest.
    if(!original.length||rows.some(r=>r.wrapped))applyFences(rows,fences(v,text),'x');
    for(const r of rows){
      const {t,a}=r;
      r.table=a.some(b=>['표 후보','칸','나란한 틀'].includes(b.k))||/^[ \t]*[|│┃║].*[|│┃║][ \t]*$/.test(t);
      protect(r);
      const q=t.match(/^[ \t]*(?:>[ \t]?)+/);
      const face=/^>\s*[^<>가-힣a-z0-9]{0,10}</i.test(t.trimStart())||/^>[_.^]/.test(t.trimStart());
      if(q&&!face&&a.some(b=>b.k==='인용'&&b.p===0)&&
        (!r.code||/^\s*> /.test(t))&&(!r.drawing||/^\s*> /.test(t)||divider(t.slice(q[0].length)))){
        r.prefix=q[0];r.depth=q[0].split('>').length-1;
      }
    }
    const meaningful=rows.filter(r=>!r.boundary&&r.t.trim()&&!divider(r.t.trim()));
    const outer=meaningful.length>1&&meaningful.every(r=>r.depth>0||r.removedQuote);
    let gap=false,prev;
    for(const r of rows){
      let {t}=r;
      if(r.boundary){r.kind='omit';continue}
      if(r.depth&&(!r.code||outer)){
        r.begin=r.prefix.length;
        if(outer&&!r.removedQuote)r.depth--;
      }else r.depth=0;
      const line=t.slice(r.begin),trim=line.trim();
      const pureArt=symbolArt(trim)&&!/\p{L}{2}/u.test(trim)&&!rule.test(trim);
      if(!trim&&!r.code){gap=true;r.kind='blank';continue}
      if(r.code)r.kind='code';
      else if(r.table||r.decor||r.drawing&&!rule.test(trim)||pureArt||/^\* {2,}\*$/.test(trim))r.kind='art';
      else if(rule.test(trim))r.kind='rule';
      else {
        const heading=line.match(/^(#{1,6})[ \t]+(?=\S)/);
        const list=line.match(/^([ \t]*)(?:([-+*•▪●]|\d{1,9}[.)])[ \t]+)?(\[[ xXvV✓✔✗☑]\]|[☐☑☒□])(?:[ \t]+|$)/)||
          line.match(/^([ \t]*)([-+*•▪●]|\d{1,9}[.)])[ \t]+(?=\S)/);
        const protectedLead=(heading||list)&&r.guards?.some(a=>a.p<r.begin+(heading||list)[0].length&&a.e>r.begin);
        if(heading&&!protectedLead){
          r.kind='heading';r.level=heading[1].length;r.begin+=heading[0].length;
        }else if(list&&!protectedLead){
          r.kind='item';r.indent=Math.min(3,list[1].replaceAll('\t','    ').length);
          r.marker=list[3]?(/^\[ \]$|^[☐□]$/.test(list[3])?'☐':/✗|☒/.test(list[3])?'☒':'☑'):
            /^\d/.test(list[2])?list[2]:'•';
          r.begin+=list[0].length;
        }else r.kind='line';
        r.events=inline(r);
      }
      r.gap=!!prev&&gap;
      gap=false;prev=r;
    }
    grids(rows,v);
    editorial(rows,v);
    compose(rows,v);
    notices(rows);
    finishGroups(rows);
    editProse(rows,v);
    arrangeScenes(rows,v);
    for(const r of rows){
      if(r.code){
        const arrowNote=/^\s*[─━-]{2,}>[ \t]+[^│|┃║]*\p{L}{2}[^│|┃║]*$/u.test(r.t)&&
          (r.t.match(/[\p{L}\p{N}]/gu)||[]).length>=10;
        const wall=/^\s*[│┃║|].*[│┃║|]\s*$|^\s*_{5,}\s*$|^\s*█{3,}\s*$/u.test(r.t);
        if(wall||!arrowNote&&!r.beside&&(r.drawing||r.table||symbolArt(r.t.trim())))r.fixed=true;
      }
      delete r.mask;delete r.a;delete r.fragments;delete r.sceneInk;
    }
    if(key&&key.body===text)plans.set(key,rows);
    return rows;
  }

  function render(card,text,q,esc){
    const rows=plan(card,text);
    const pattern=q&&new RegExp(q.replace(/[.*+?^$()|[\]\\{}]/g,'\\$&'),'giu');
    const hits=q?[...text.matchAll(pattern)].map(m=>[m.index,m.index+m[0].length]):[];
    const show=(start,end,hidden=false)=>{
      let s='';
      if(start===end)return s;
      const h=lower(start);
      for(let i=h;i<hits.length&&hits[i][0]<end;i++){
        const [a,b]=hits[i],left=Math.max(a,start),right=Math.min(b,end);
        if(!hidden)s+=esc(text.slice(start,left));
        if(!hidden||a>=start&&b<=end)s+='<mark>'+esc(text.slice(left,right))+'</mark>';
        start=right;
      }
      return hidden?s:s+esc(text.slice(start,end));
    };
    // Match ranges against the unmodified source, even when a table cell is
    // painted before text from an earlier row. No DOM ordering assumptions.
    function lower(pos){
      let lo=0,hi=hits.length;
      while(lo<hi){
        const mid=(lo+hi)>>1;
        if(hits[mid][1]<=pos)lo=mid+1;else hi=mid;
      }
      return lo;
    }
    function hiddenMatch(first,last,visible){
      if(!hits.length)return false;
      let k=lower(rows[first].x);
      for(let i=first;i<=last&&k<hits.length;i++){
        const r=rows[i];
        for(;k<hits.length&&hits[k][0]<r.x+r.t.length;k++){
          const [a,b]=hits[k];
          if(!visible(r).some(c=>c&&a>=r.x+c.p&&b<=r.x+c.e))return true;
        }
      }
      return false;
    }
    const literal=(first,last)=>'<div class="literal'+(rows[first].gap?' spaced':'')+'">'+
      rows.slice(first,last+1).map(r=>'<div data-at="'+r.x+'">'+show(r.x,r.x+r.t.length)+'</div>').join('')+'</div>';
    function sceneHTML({first,last,type}){
      if(hiddenMatch(first,last,r=>r.sceneLayout.parts))return literal(first,last);
      const set=rows.slice(first,last+1),all=set.flatMap(r=>r.sceneLayout.parts);
      const fragment=a=>{
        const r=rows[a.i],{p,e,role}=a;
        const cls=role==='ink'?'sceneStroke':role==='label'?'sceneLabel':role==='rail'?'sceneRail':'sceneSign '+role;
        const style=a.pad?' style="padding-inline-start:'+a.pad+'ch"':'';
        return '<div data-at="'+r.x+'" data-from="'+(r.x+p)+'" data-to="'+(r.x+e)+'" class="'+cls+'"'+style+'>'+
          (role==='label'?showCell(r,a,show,esc):show(r.x+p,r.x+e))+'</div>';
      };
      const collect=parts=>parts.map(fragment).join('');
      const lane=n=>{
        const parts=all.filter(a=>a.group===n);
        const ink=parts.filter(a=>a.role==='ink'),labels=parts.filter(a=>a.role==='label');
        // Preserve a label above the short underline it belongs to.
        const bottom=ink.at(-1);
        const rule=type==='landscape'&&labels.length&&bottom&&labels.at(-1).i===bottom.i-1&&
          /^[=─_-]{3,}$/.test(rows[bottom.i].t.slice(bottom.p,bottom.e))?fragment(ink.pop()):'';
        const sign=parts.filter(a=>a.role==='sign'||a.role==='arrow');
        if(sign.length)return '<div class="sceneBridge">'+collect(sign)+collect(labels)+'</div>';
        return '<div class="sceneUnit">'+(ink.length?'<div class="sceneGlyph">'+collect(ink)+'</div>':'')+
          (labels.length?'<div class="sceneNotes">'+collect(labels)+rule+'</div>':'')+'</div>';
      };
      let body='';
      if(type==='fork'){
        body='<div class="sceneFork">'+collect(all.filter(a=>a.group<=5))+'</div>'+lane(6)+lane(7);
      }else if(type==='wired'){
        body='<div class="sceneHeading">'+collect(all.filter(a=>!a.group&&a.i<last-1))+'</div>'+
          '<div class="scenePair">'+lane(1)+lane(2)+lane(3)+'</div>'+collect(all.filter(a=>!a.group&&a.i>=last-1));
      }else if(type==='chain'){
        for(const row of set){
          const parts=row.sceneLayout.parts;
          if(parts.some(a=>a.role==='sign'))body+='<div class="scenePair">'+lane(1)+lane(2)+lane(3)+'</div>';
          else if(parts[0].role==='stem')body+='<div class="sceneStem">'+collect(parts)+'</div>';
          else body+='<div class="sceneStep">'+collect(parts)+'</div>';
        }
      }else body=Array.from(new Set(all.map(a=>a.group))).sort((a,b)=>a-b).map(lane).join('');
      return '<div class="rScene '+type+(set[0].gap?' spaced':'')+'" data-layout="'+type+'">'+body+'</div>';
    }
    function figureHTML(set,gap){
      const {dir,linked,caption,diagram}=set[0].flow;
      let ink='',copy='';
      for(const r of set){
        const f=r.flow,c=f.content,a=f.ink;
        const badge=f.ref?' data-ref="'+f.ref+'"':'';
        const fragment=(piece,cls,html)=>'<div data-at="'+r.x+'" data-from="'+(r.x+piece.p)+
          '" data-to="'+(r.x+piece.e)+'"'+badge+' class="'+cls+'">'+html+'</div>';
        if(a)ink+=fragment(a,'stroke',show(r.x+a.p,r.x+a.e));
        if(c)copy+=fragment(c,'words'+(c.marker?' item':''),showCell(r,c,show,esc));
      }
      return '<div class="figure'+gap+(linked?' linked':'')+(dir==='left'?' reverse':'')+
        (caption?' captioned':'')+(diagram?' diagram':'')+'"><div class="ink">'+ink+'</div>'+
        (copy?'<div class="legend">'+copy+'</div>':'')+'</div>';
    }
    function compound(first,last){
      if(hiddenMatch(first,last,r=>[r.flow.content,r.flow.ink]))return literal(first,last);
      const set=rows.slice(first,last+1),{type,frame}=set[0].flow;
      const gap=set[0].gap?' spaced':'';
      if(type==='figure')return figureHTML(set,gap);
      const depth=set[0].depth,quote=depth?' quoted':'';
      let out='<div style="--depth:'+Math.min(3,depth)+'" class="frame '+frameStyle(frame)+gap+quote+(set[0].flow.notice?' notice':'')+(set[0].flow.literal?' codeNotice':'')+'">';
      for(let i=first;i<=last;i++){
        const r=rows[i],{inside,content:c,center,title}=r.flow;
        if(inside){
          out+=figureHTML(rows.slice(i,inside.last+1),'');i=inside.last;continue;
        }
        const at=' data-at="'+r.x+'"';
        if(r.flow.corners){
          const [a,b]=r.flow.corners;
          out+='<div'+at+' class="capRail">'+show(r.x+a.p,r.x+a.e)+'<span></span>'+show(r.x+b.p,r.x+b.e)+'</div>';
          continue;
        }
        if(!c){out+='<div'+at+' class="rail"></div>';continue}
        if(r.flow.paragraph){
          if(r.flow.paragraph==='start')out+='<div class="words noticeText">';
          out+='<span'+at+' data-from="'+(r.x+c.p)+'" data-to="'+(r.x+c.e)+'" class="noticeLine">'+showCell(r,c,show,esc)+'</span>';
          if(rows[i+1]?.flow?.paragraph==='continued')out+=' ';
          else out+='</div>';
          continue;
        }
        out+='<div'+at+' data-from="'+(r.x+c.p)+'" data-to="'+(r.x+c.e)+'" class="words'+
          (c.marker?' item':'')+(center?' centered':'')+(title?' boxTitle':'')+'">'+showCell(r,c,show,esc)+'</div>';
      }
      return out+'</div>';
    }
    const frameStyle=f=>f==='╔'?'double':f==='┏'?'heavy':f==='╭'?'round':'single';
    let out='';
    for(let i=0;i<rows.length;i++){
      const r=rows[i],g=r.grid;
      if(r.sceneLayout){out+=sceneHTML(r.sceneLayout);i=r.sceneLayout.last;continue}
      if(g){
        out+=hiddenMatch(i,g.last,row=>row.grid.parts)?literal(i,g.last):renderGrid(rows,g,show,esc);
        i=g.last;continue;
      }
      if(r.flow){out+=compound(i,r.flow.last);i=r.flow.last;continue}
      if(r.divider){
        const hit=show(r.x,r.x+r.t.length,true);
        if(r.openFrame)out+='<div class="frame openFrame '+frameStyle(r.openFrame)+'">';
        const cls=r.openFrame||r.closeFrame?'rail':'ornament'+(r.double?' double':'');
        out+='<div data-at="'+r.x+'" class="'+(hit?'literal':cls)+'">'+hit+'</div>';
        if(r.closeFrame)out+='</div>';
        continue;
      }
      if(r.sectionTitle){
        const c=r.titleCell;
        out+='<div data-at="'+r.x+'" class="sectionTitle'+(r.gap?' spaced':'')+
          (r.sectionTitle==='부제'?' subhead':r.sectionTitle==='문서 제목'?' mast':'')+'">'+showCell(r,c,show,esc)+'</div>';
        continue;
      }
      if(r.prose&&hiddenMatch(i,r.prose.last,row=>[{p:Math.max(row.begin,row.prose.pad),e:row.t.length}])){
        out+=literal(i,r.prose.last);i=r.prose.last;continue;
      }
      const passage=proseBlock(rows,i,show,esc);
      if(passage){out+=passage.html;i=passage.last}
      else if(r.postscript)out+='<div class="afterword">'+normalRow(r,show,esc)+'</div>';
      else out+=normalRow(r,show,esc);
    }
    check(out);
    return out;
  }
  // Join the two V5 coordinate systems without re-splitting or persisting a view.
  function examine(card,view){
    const text=card.piece.body,rows=plan(card,text),v=describe(structure(text));
    const links=rows.map(()=>[]);
    for(const rel of v.rels){
      const seen=new Set();
      for(const part of [...rel.A,...rel.B])if(!seen.has(part.i)){
        links[part.i].push(rel);
        seen.add(part.i);
      }
    }
    let index=0;
    return rows.map((r,i)=>{
      const raw=view.result.rows;
      while(raw[index+1]?.x<=r.source)index++;
      const source=raw[index],start=r.source,end=start+r.t.length;
      check(start>=source.x&&end<=source.x+source.length&&view.prepared.slice(start,end)===r.t);
      const applied=[({line:'본문',item:'목록 '+r.marker,heading:'제목 '+r.level,art:'그림·배치 보존',
        code:'코드 블록',rule:'구분선',blank:'빈 줄 정리',omit:'바깥 기호 정리'})[r.kind]];
      if(r.depth)applied.unshift('인용 '+r.depth+'단계');
      for(const event of r.events){
        const name=({'<strong>':'굵게','<em>':'기울임','<s>':'취소선','<code>':'인라인 코드','<span class="picture">':'부분 그림'})[event.html];
        if(name&&!applied.includes(name))applied.push(name);
      }
      if(r.flow){
        const f=r.flow;
        applied.length=0;
        if(f.type==='box')applied.push(f.content?'테두리 재구성 · 내부 글':'테두리 재구성 · 선');
        if(f.ink)applied.push('그림');
        if(f.type==='figure'&&f.content)applied.push('옆 글');
        if(f.ref)applied.push('연결 '+f.ref);
        if(f.content?.marker)applied.push('목록 '+f.content.marker);
        for(const e of f.content?.events||[]){
          const name=({'<em>':'기울임','<strong>':'굵게','<s>':'취소선','<code>':'인라인 코드'})[e.html];
          if(name&&!applied.includes(name))applied.push(name);
        }
      }
      if(r.grid){
        const g=r.grid;
        applied.splice(0,applied.length,g.type,g.columns+'열',g.parts.length?
          g.header&&!g.parts[0].band?'열 제목':'항목 '+(g.parts[0].band+(g.header?0:1)):'구획선');
      }
      if(r.divider||r.sectionTitle)applied.splice(0,applied.length,r.divider||r.sectionTitle);
      if(r.prose)applied.push(...r.prose.labels);
      if(r.flow?.caption)applied.push('그림 아래 부연 설명');
      if(r.flow?.diagram)applied.push('도식 원형 유지');
      if(r.flow?.inside)applied.push('상자 안 그림과 글');
      if(r.flow?.title)applied.push('상자 제목');
      if(r.flow?.notice)applied.push(r.flow.literal?'외부 코드 안의 닫힌 틀 · 글자 그대로':'정보 상자');
      if(r.flow?.paragraph)applied.push(r.flow.paragraph==='start'?'항목 문단':'앞줄과 연결');
      if(r.wrapped)applied.push('바깥 코드 정리');
      if(r.removedQuote)applied.push('분리 시 인용 기호 제거');
      else if(r.prefix&&r.prefix.split('>').length-1>r.depth&&r.begin)applied.push('바깥 인용 정리');
      if(r.sceneLayout)applied.splice(0,applied.length,'복합 장면',r.sceneLayout.why);
      return {r,local:v.rows[i],links:links[i],source,applied};
    });
  }
  // Project scene geometry only in developer views. Structural hints used by
  // splitting and author recognition stay independent of display layers.
  function describe(v){
    if(!v.scenes?.length)return v;
    const rows=v.rows.map(r=>({...r,a:r.a.slice(),k:r.k.slice()}));
    const groups=v.groups.slice(),rels=v.rels.slice(),tags=new Set(v.tags);
    const kinds={art:'그림 조각',face:'장면 표정',emoji:'장면 이모지',label:'장면 문구',
      text:'장면 글',operator:'관계 기호',frame:'장면 테두리',line:'장면 선',space:'정렬 공백'};
    const status=s=>s==='confirmed'?'확정':s==='held'?'보류':'후보';
    function mark({i,p,e},k,state,why){
      const r=rows[i];
      r.a.push({p,e,k,q:state!=='confirmed',why:status(state)+' · '+why});
      if(!r.k.includes(k))r.k.push(k);
      tags.add(k);
    }
    const pos=({i,p,e})=>({i,p,e});
    for(const s of v.scenes){
      const byId=new Map(),members=new Map(),A=[],B=[];
      const note=status(s.state)+' · '+s.why;
      for(const t of s.parts){
        byId.set(t.id,t);
        const k=kinds[t.kind]||'장면 요소';
        const direction=({left:'왼쪽',right:'오른쪽',up:'위',down:'아래',both:'양방향'})[t.direction];
        const why=t.role+(direction?' · '+direction:'')+' · '+t.why+' · 표시 열 '+t.left+'–'+t.right+
          (t.group!=null?' · 묶음 '+t.group:'')+(t.protect?' · 형태 보존':'');
        mark(t,k,t.state,why);
        if(t.kind==='space')continue;
        (t.protect?A:B).push(pos(t));
        if(t.group!=null){
          if(!members.has(t.group))members.set(t.group,[]);
          members.get(t.group).push(t);
        }
      }
      for(let i=s.first;i<=s.last;i++)if(rows[i].length)
        mark({i,p:0,e:rows[i].length},'장면',s.state,s.why);
      const zone='장면 '+(s.id+1);
      groups.push({i:s.first,j:s.last,k:'장면',note});
      rels.push({i:s.first,j:s.last,k:'장면',A,B,why:note,zone});
      for(const [id,parts] of members){
        const ink=parts.filter(t=>t.protect),copy=parts.filter(t=>!t.protect);
        if(parts.length<2||!ink.length)continue;
        rels.push({k:'장면 소속',i:parts[0].i,j:parts.at(-1).i,A:ink.map(pos),B:copy.map(pos),
          why:zone+' · 묶음 '+id+' · 같은 요소에 속하는 조각',zone});
      }
      for(const link of s.links){
        const a=byId.get(link.from),b=byId.get(link.to);
        if(!a||!b)continue;
        rels.push({k:'장면 연결',i:Math.min(a.i,b.i),j:Math.max(a.i,b.i),A:[pos(a)],B:[pos(b)],
          why:status(link.state)+' · '+link.kind+' · '+link.why,zone});
      }
    }
    groups.sort((a,b)=>a.i-b.i);
    return {...v,rows,groups,rels,tags:[...tags]};
  }
  return {structure,plan,render,examine,describe};
})();


  function preparedSource(item){
    const parts=item.source.link?.parts?.length?item.source.link.parts:[item.source.response];
    return prepareReading(bodyInput(parts,item.projection,item.body),item.projection).input.text;
  }
  function descriptor(e,key){
    return fingerprint(JSON.stringify([key,e.request.text,e.request.number,e.response.number,
      e.response.text,e.link,e.inputs,e.method,e.response.raw?.layout]));
  }
  function restored(item,g){
    if(!g||g.format!==INDEX_FORMAT||g.sign!==descriptor(item.source,item.key))return;
    const text=preparedSource(item),source=item.source;
    const parts=source.link?.parts?.length?source.link.parts:[source.response];
    const entries=g.rows.map(r=>({...r.piece,body:r.piece.spans.map(s=>text.slice(s.start,s.end)).join('\n'),
      origin:{requestText:source.request.text,requestNumber:source.request.number,method:source.method,
        responseNumber:source.response.number,parts:parts.map(p=>({id:p.id,number:p.number})),
        edges:source.link?.edges||[],inputs:source.inputs||[]}}));
    if(entries.some((e,i)=>fingerprint(e.body)!==g.rows[i].hash))return;
    const cards=entries.map((piece,i)=>({...item,responseUnit:item,piece,pieceCount:entries.length,
      uid:g.rows[i].uid,meta:g.rows[i].meta,preview:g.rows[i].meta.preview.text}));
    return {cards,split:{entries}};
  }
  function legacyText(e,p){
    if(!e)return '';
    const parts=e.link?.parts?.length?e.link.parts:[e.response];
    return normalizedBody(p.sources.map(s=>parts[s.index]?.text?.slice(s.start,s.end)||'').join(''));
  }
  function importedCommands(s){
    const result=new Map();
    if(!s.book?.imported?.length)return result;
    const ids=new Set(s.book.imported);
    for(const e of s.book.entries){
      if(!ids.has(e.request.id))continue;
      // An unresolved regeneration can temporarily have only lastResponse.
      const response=e.response||e.lastResponse;
      const command=response&&s.catalog?.groups[JSON.stringify([e.request.id,response.id])]?.command;
      if(command&&!s.removedCommands?.has(slashName(command)))result.set(e.request.id,command);
    }
    return result;
  }
  async function indexBook(s,book,commands,position){
    const old=s.catalog||{serial:0,groups:{},issues:[]};
    const catalog={format:INDEX_FORMAT,serial:old.serial,groups:{...old.groups},issues:old.issues.slice()};
    const edits={...s.edits},allocate=()=>'d'+(++catalog.serial);
    const legacy=s.catalog?{}:titlesFor(s);
    const prior=new Map((s.book?.entries||[]).filter(e=>e.response).map(e=>[responseKey(e),e]));
    const stats={added:0,changed:0,total:0},retained=importedCommands(s);
    let started=Date.now(),reset=false;
    for(const e of book.entries){
      if(!e.response||e.state==='deleted'||e.link?.provisional)continue;
      const hit=e.inputs.map(f=>detect(f.text,commands,f.shortcut)).find(Boolean);
      const saved=retained.get(e.request.id);
      const key=responseKey(e),prev=old.groups[key],command=hit?.key||saved||prev?.command||'요청';
      const sign=descriptor(e,command);
      if(Date.now()-started>16){await new Promise(resolve=>setTimeout(resolve,0));started=Date.now()}
      if(prev?.format===INDEX_FORMAT&&prev.sign===sign){
        if(hit||saved)stats.total+=prev.rows.length;
        continue;
      }
      const item=readingUnits(e,command)[0],split=DiarySplit.inspect(item,DiaryV5Bridge.observe(item));
      if(!split.entries.length){
        if(prev?.rows.length&&split.state==='error')throw Error('analysis');
        continue;
      }
      const cards=BookList.prepare(item,split);
      const rows=cards.map(c=>{
        const {body,origin,...piece}=c.piece;
        const hint=body.match(/^\s*[#*\s]*([\p{L} .]{2,40})의\s*일기/mu)?.[1]?.trim();
        return {piece,meta:c.meta,hash:fingerprint(body),legacy:c.uid,text:normalizedBody(body),hint};
      });
      const before=(prev?.rows||[]).map(r=>({...r,text:legacyText(prior.get(key),r.piece)}));
      reconnect(before,rows,edits,allocate,catalog.issues);
      for(const [i,r] of rows.entries()){
        const was=before.find(x=>x.uid===r.uid);
        if(!s.catalog&&legacy[r.legacy])edits[r.uid]={title:legacy[r.legacy]};
        if(position?.uid===r.legacy)position={...position,uid:r.uid};
        if(hit||saved){
          stats.total++;
          if(!was)stats.added++;
          else if(was.hash!==r.hash)stats.changed++;
        }
        delete r.text;
      }
      if(position?.uid&&before.some(p=>p.uid===position.uid)){
        const origin=position.uid;
        const targets=rows.filter(r=>r.uid===origin||r.parents?.includes(origin));
        const matches=position.anchor?targets.filter(r=>paragraphs(cards[rows.indexOf(r)].piece.body)
          .filter(p=>p.key===position.anchor).length===1):[];
        if(matches.length===1&&position.fraction>0)position={...position,uid:matches[0].uid,seek:true};
        else if(targets.length&&(!targets.some(r=>r.uid===origin&&before.some(p=>p.uid===origin&&p.hash===r.hash)))){
          position={id:e.request.id,sourceId:e.response.id,uid:targets[0].uid,fraction:0};reset=true;
        }
      }
      catalog.groups[key]={format:INDEX_FORMAT,command,sign,rows};
    }
    return {catalog,edits,position,stats,reset};
  }
  function paragraphs(text){
    return [...text.matchAll(/[^\r\n]+/g)].filter(m=>m[0].trim()).map(m=>({start:m.index,key:fingerprint(m[0].trim())}));
  }

  // The query may cover only the tail. Count saved links once per merged request.
  function savedCounts(entries){
    const continuation={linked:0,extraParts:0,review:0,candidates:0,uncertainStart:0,missingStart:0,earlier:0,stops:{},proof:{},cases:[]};
    const livePath={multiple:0,selected:0,manual:0,unresolved:0,reasons:{},cases:[]};
    const diary={requests:0,linked:0,unlinked:0,ambiguous:0,methods:{},reasons:{}};
    const bump=(map,k)=>map[k]=(map[k]||0)+1;
    for(const e of entries){
      if(e.state!=='active')continue;
      diary.requests++;
      if(e.response){diary.linked++;bump(diary.methods,e.method)}
      else{diary.unlinked++;bump(diary.reasons,e.reason||'미확인')}
      const l=e.link,p=l?.path||e.path;
      if(p){
        diary.ambiguous++;
        livePath.multiple++;
        livePath[e.method==='직접 선택'||p.reason==='manual'?'manual':p.status==='selected'?'selected':'unresolved']++;
        bump(livePath.reasons,p.reason);
        livePath.cases.push(p);
      }
      if(!l?.parts?.length){continuation.missingStart++;continue}
      if(l.provisional)continuation.uncertainStart++;
      countLink(continuation,l,e.request.number,e.response?e.method:null);
    }
    return {diary,continuation,livePath};
  }
  function querySummary(current){
    if(!current)return null;
    const {d,rows}=current;
    const {requests,linked,unlinked,ambiguous}=d.diary||{};
    const {linked:joined,extraParts,candidates,uncertainStart,missingStart,review}=d.continuation||{};
    const {multiple,selected,manual,unresolved}=d.livePath||{};
    return {scope:d.complete?(d.partial?'recent':'full'):'incomplete',pages:d.pages,uniqueRows:d.uniqueRows,
      at:current.completedAt||null,range:d.complete&&rows.length?[1+(current.offset||0),rows.length+(current.offset||0)]:null,
      replacedFrom:current.cut||null,diary:d.diary?{requests,linked,unlinked,ambiguous}:null,
      continuation:d.continuation?.complete?{linked:joined,extraParts,candidates,uncertainStart,missingStart,review}:null,
      livePath:d.livePath?{multiple,selected,manual,unresolved}:null};
  }
  function savedSummary(s){
    const b=s.book;
    if(!b)return null;
    const analysis=s.drawn===s.visible&&s.authors?.units===s.responses?s.authors:null;
    const active=analysis?.byId&&!analysis.failed;
    const pieces=active?analysis.cards.filter(c=>c.piece):null;
    return {scope:'saved',revision:b.revision,firstCollectedAt:b.firstCollectedAt??null,
      completedAt:b.completedAt,lastFullAt:b.fullAt||(!b.partial?b.completedAt:null),partial:!!b.partial,
      messageCount:b.count,messageCountEstimated:!!b.partial,excluded:b.entries.filter(e=>e.state==='excluded').length,
      absent:b.entries.filter(e=>e.state==='deleted').length,diary:b.diary,continuation:b.continuation,livePath:b.livePath,
      limits:b.partial?['Saved request links only. Full chat relation and seam diagnostics unavailable. Older missing links may lack path evidence.']:[],
      lastQuery:b.lastQuery||null,reader:{scope:'currentSettings',state:active?'ready':analysis?.failed?'failed':'notReady',linked:s.visible.length,excluded:s.excluded,unlinked:s.unlinked,
        pieces:pieces?.length??null,authors:pieces?tally(pieces.map(c=>c.classification?.state||'unavailable')):null,
        context:analysis?.scope||null},lastChanges:b.changes?.counts||null};
  }
  function tally(values){
    const out=Object.create(null);
    for(const k of values)out[k]=(out[k]||0)+1;
    return out;
  }
  function recordChanges(s,next,indexed){
    const groups=indexed.catalog.groups,prior=s.catalog?.groups||{};
    const before=new Map((s.book?.entries||[]).map(e=>[e.request.id,e]));
    const changes={counts:indexed.stats,added:[],changed:[],requests:[],positionReset:indexed.reset};
    for(const e of next.entries){
      if(e.state!=='active')continue;
      const old=before.get(e.request.id),prev=prior[responseKey(e)],now=groups[responseKey(e)];
      const parts=e.link?.parts||[],last=old?.link?.parts||[];
      const kind=!old?'new':old.state!=='active'?'restored':old.response?.id!==e.response?.id?'responseChanged':
        old.request.text!==e.request.text||old.response?.text!==e.response?.text?'edited':
        parts.length!==last.length||parts.some((p,i)=>p.id!==last[i].id||p.text!==last[i].text)?'partsChanged':null;
      if(kind)changes.requests.push([e.request.number,kind]);
      if(!now||now===prev||!e.response||now.sign!==descriptor(e,now.command))continue;
      for(const r of now.rows){
        const was=prev?.rows.find(x=>x.uid===r.uid);
        if(!was)changes.added.push(r.uid);
        else if(was.hash!==r.hash)changes.changed.push(r.uid);
      }
    }
    return changes;
  }
  function basicDiagnostic(s,current){
    const b=s.book,stored=savedSummary(s),d=current?.d;
    // Keep the original top-level query fields for existing consumers.
    return {...(d||{version:'0.7.2',saved:true,livePath:b?.livePath,continuation:b?.continuation,diary:b?.diary}),
      formatVersion:2,generatedAt:new Date().toISOString(),topLevelScope:d?'query':'saved',writing:!!s.writing,
      query:querySummary(current),stored,bodyAnalysis:bodyReport(s),storageError:s.error||null};
  }

  // Room ownership is independent of the author classifier. A matching
  // fingerprint identifies stored evidence, never an authenticated session.
  const RoomOwner=(()=>{
    const valid=v=>typeof v==='string'&&/^\d+\.\d+\.\d+$/.test(v);
    const binding=(room,account)=>({version:1,room,account});
    const user=v=>(typeof v==='string'&&v.trim()||Number.isSafeInteger(v)&&v>0)?fingerprint(String(v)):null;
    function inspect(b){
      const o=b.ownership,e=b.authorEvidence;
      if(e?.mixed||o?.mixed)return {status:'mixed'};
      if(o&&(o.room!==b.id||o.version!==1||!valid(o.account))||e&&e.room!==b.id)return {status:'invalid'};
      const ids=new Set([o?.account,e?.account].filter(Boolean));
      let found=0;
      for(const row of b.entries){
        const who=user(row.request?.raw?.userId);
        if(who){ids.add(who);found++}
      }
      if(ids.size>1)return {status:'mixed'};
      const [account]=ids;
      if(account&&!valid(account))return {status:'invalid'};
      const source=o?'room':e?.account?'evidence':found&&found===b.entries.length?'requests':null;
      return source?{status:'identified',account,source}:{status:'unknown',hint:account};
    }
    // Only commit a new binding with a successful collection. Missing or
    // contradictory scans must never relabel an existing library.
    function capture(old,next,rows){
      const prior=old?inspect(old):{};
      const ids=new Set();
      for(const m of rows){
        const r=m.raw;
        if(m.role!=='user'||!m.id||m.pending||!r||r.quoted||r.isDeleted||r.isError||r.deletedAt||r.isActive===false)continue;
        const who=user(r.userId);if(who)ids.add(who);
      }
      const [observed]=ids,account=prior.account||observed;
      if(prior.account||prior.hint)ids.add(prior.account||prior.hint);
      if(ids.size>1||prior.status==='mixed'||prior.status==='invalid'){
        next.ownership={version:1,room:next.id,account:account||null,mixed:true};
      }else if(account)next.ownership=binding(next.id,account);
    }
    return {inspect,valid,binding,capture};
  })();


  // Versioned, offline archive. No cookie, API response or rendered HTML is read here.
  const Archive=(()=>{
    const format='moabom-library',version=1,limit=64*1024*1024;
    const prefsKey='crackHistory.preferences.v1';
    const allowed=/^crackHistory\.(?:preferences\.v1|titles\.v1\.[a-f\d]{24}|cast\.v1\.[a-z\d]+\.(?:info|main|sub|[a-f\d]{24}\.guide))$/i;
    const roomId=x=>typeof x==='string'&&/^[a-f\d]{24}$/i.test(x);
    const record=x=>!!x&&typeof x==='object'&&!Array.isArray(x);
    const str=x=>typeof x==='string', strings=x=>Array.isArray(x)&&x.every(str);
    const count=n=>Number.isSafeInteger(n)&&n>=0;
    const message=x=>str(x)&&x.length>0&&x.length<=1024;
    const json=JSON.stringify,same=(a,b)=>json(a)===json(b);
    const copy=x=>JSON.parse(json(x));
    const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
    const unique=a=>new Set(a).size===a.length;
    const union=(a,b)=>[...new Set([...a,...b])];
    const parts=e=>e.link?.parts?.length?e.link.parts:e.response?[e.response]:[];
    function check(ok,why='invalid'){if(!ok)throw Error('archive-'+why)}
    function safe(x,depth=0){
      check(depth<=64,'size');
      if(x&&typeof x==='object'){
        if(Array.isArray(x)){check(x.length<=250000,'size');for(const item of x)safe(item,depth+1)}
        else for(const k in x)if(own(x,k)){
          check(!/^(?:__proto__|prototype|constructor|access[_-]?token|refresh[_-]?token|authorization|cookie|password|session(?:Id|Token)?|credentials|id[_-]?token|api[_-]?key)$/i.test(k));
          safe(x[k],depth+1);
        }
      }else if(typeof x==='number')check(Number.isFinite(x));
    }
    function fields(o,keys){check(record(o)&&Object.keys(o).every(k=>keys.includes(k)))}
    function settingsData(values){
      check(record(values)&&own(values,prefsKey));
      for(const [key,v] of Object.entries(values)){
        check(allowed.test(key)&&record(v));
        if(key===prefsKey){
          fields(v,['schema','common','rooms','preferences','removed']);
          check(v.schema===1&&strings(v.common)&&record(v.rooms)&&record(v.preferences||{}));
          for(const [id,a] of Object.entries(v.rooms))check(roomId(id)&&strings(a));
          const p=v.preferences||{};
          fields(p,['welcomed','reading','readingFields','fontSize','shelves']);
          if(p.readingFields!=null)check(strings(p.readingFields)&&p.readingFields.every(k=>own(p.reading,k)));
          if(p.fontSize!=null)check(Number.isFinite(p.fontSize));
          if(p.reading!=null){
            fields(p.reading,['size','lh','gap','pad','font','paper']);
            for(const val of Object.values(p.reading))check(Number.isInteger(val));
          }
          if(p.shelves!=null){
            check(record(p.shelves));
            for(const [id,s] of Object.entries(p.shelves)){
              fields(s,['author','reading','folded']);
              check(roomId(id)&&(s.author==null||str(s.author))&&['reading','folded'].every(k=>s[k]==null||typeof s[k]==='boolean'));
            }
          }
          if(v.removed!=null){
            check(record(v.removed));
            for(const [k,a] of Object.entries(v.removed))check((k==='common'||roomId(k))&&strings(a));
          }
        }else if(key.startsWith('crackHistory.titles.')){
          for(const [k,t] of Object.entries(v))check(k.startsWith('[')&&str(t));
        }else check(strings(v.blocks)&&v.blocks.every(s=>s.trim()&&!/^(null|undefined)$/i.test(s.trim()))&&
          Number.isFinite(v.time)&&['ok','failed','partial'].includes(v.state));
      }
    }
    function checkMessage(m){
      check(record(m)&&message(m.id)&&count(m.number)&&str(m.text)&&m.text.length<=8*1024*1024);
      if(m.raw!=null)check(record(m.raw));
    }
    function checkEntry(e){
      check(record(e)&&['active','excluded','deleted'].includes(e.state)&&Array.isArray(e.firstOptions||[])&&Array.isArray(e.inputs)&&
        e.inputs.every(f=>record(f)&&str(f.text)));
      checkMessage(e.request);
      for(const m of [e.response,e.lastResponse,...(e.firstOptions||[])])if(m)checkMessage(m);
      for(const link of [e.link,e.lastLink])if(link){
        check(Array.isArray(link.parts)&&Array.isArray(link.edges));
        for(const a of [link.parts,link.candidates||[],link.earlier||[]]){
          check(Array.isArray(a));a.forEach(checkMessage);
        }
        check(unique(link.parts.map(x=>x.id)));
      }
      if(e.response&&e.link?.parts.length)check(e.link.parts[0].id===e.response.id&&e.link.parts[0].text===e.response.text);
    }
    function checkEdits(edits,valid){
      const people=new Map();
      check(record(edits)&&count(edits.version??0)&&Array.isArray(edits.writerPeople||[]));
      for(const p of edits.writerPeople||[]){
        check(/^p[1-9]\d*$/.test(p.id)&&str(p.name)&&!people.has(p.id));people.set(p.id,p.name);
      }
      const groups=edits.directory?.groups||[],rules=edits.authorRules||[];
      check(Array.isArray(groups)&&Array.isArray(rules)&&Array.isArray(edits.writerPeople||[])&&
        strings(edits.directory?.apart||[])&&strings(edits.retiredRules||[]));
      if(edits.directory)fields(edits.directory,['groups','apart']);
      for(const key of edits.directory?.apart||[]){
        const pair=JSON.parse(key);
        check(strings(pair)&&pair.length===2);
      }
      const names=new Set();
      for(const g of groups){
        check(/^g\d+$/.test(g.id)&&str(g.label)&&strings(g.names)&&g.names.includes(g.label));
        for(const n of g.names){const key=BookList.norm(n);check(key&&!names.has(key));names.add(key)}
      }
      check(unique(groups.map(g=>g.id))&&unique(rules.map(r=>r.id)));
      for(const r of rules){
        check(count(r.id)&&['same','alias'].includes(r.type)&&str(r.from)&&str(r.to)&&
          (r.type!=='same'||str(r.key))&&count(r.after)&&(r.until==null||count(r.until))&&
          Array.isArray(r.ids)&&r.ids.every(valid)&&(!r.person||people.get(r.person)===r.to));
      }
      for(const [id,v] of Object.entries(edits)){
        if(['version','writerPeople','directory','authorRules','retiredRules'].includes(id))continue;
        check(valid(id));fields(v,['title','author','person','favorite','excluded','authorCleared']);
        for(const k of ['title','author'])if(own(v,k))check(str(v[k]));
        for(const k of ['favorite','excluded','authorCleared'])if(own(v,k))check(typeof v[k]==='boolean');
        if(v.person)check(people.get(v.person)===v.author);
      }
    }
    async function inspectRoom(room){
      fields(room,['id','book','catalog','picks','position','edits']);
      const {id,book:b,catalog:c,edits,picks,position}=room;
      check(roomId(id)&&b?.schema===1&&b.id===id&&Array.isArray(b.entries)&&count(b.revision)&&count(b.count)&&
        c?.format===INDEX_FORMAT&&count(c.serial)&&record(c.groups)&&Array.isArray(c.issues));
      const valid=x=>str(x)&&/^d[1-9]\d*$/.test(x)&&Number(x.slice(1))<=c.serial;
      checkEdits(edits,valid);
      check(Array.isArray(picks)&&picks.every(p=>Array.isArray(p)&&p.length===2&&p.every(message))&&unique(picks.map(x=>x[0])));
      if(position!=null)check(record(position)&&(!position.uid||valid(position.uid)||str(position.uid)&&position.uid.startsWith('['))&&
        (position.fraction==null||Number.isFinite(position.fraction)&&position.fraction>=0&&position.fraction<=1)&&
        (position.at==null||count(position.at))&&(position.anchor==null||str(position.anchor)));
      if(b.commands!=null)check(str(b.commands)&&strings(JSON.parse(b.commands)));
      if(b.imported!=null)check(strings(b.imported)&&unique(b.imported));
      if(b.trail!=null)check(Array.isArray(b.trail)&&b.trail.every(t=>Array.isArray(t)&&message(t[0])&&str(t[1])));
      if(b.ownership){
        fields(b.ownership,['version','room','account','mixed']);
        check(b.ownership.version===1&&b.ownership.room===id&&RoomOwner.valid(b.ownership.account)&&!b.ownership.mixed,'account');
      }
      const ev=b.authorEvidence;
      if(ev){
        check(!ev.mixed,'account');
        check(ev.version===1&&ev.room===id&&ev.end===b.count&&count(ev.start)&&ev.start>=1&&ev.start<=ev.end+1&&
          (!ev.account||str(ev.account))&&Array.isArray(ev.rows));
        for(const r of ev.rows){
          check(message(r.id)&&count(r.number)&&['user','assistant'].includes(r.role));
          for(const k of ['asks','observed','aliases','actors','spellings','persona','labels'])if(r[k]!=null)check(Array.isArray(r[k]));
        }
      }
      const requests=new Map(),ids=new Set();
      for(const e of b.entries){
        checkEntry(e);
        check(!requests.has(e.request.id));requests.set(e.request.id,e);
        if(e.response&&e.state!=='deleted'&&!e.link?.provisional&&!c.groups[responseKey(e)]){
          const commands=b.commands?JSON.parse(b.commands):[];
          check(strings(commands));
          const key=e.inputs.map(f=>detect(f.text,commands,f.shortcut)).find(Boolean)?.key||'요청';
          const item=readingUnits(e,key);
          check(!DiarySplit.inspect(item[0],DiaryV5Bridge.observe(item[0])).entries.length,'range');
        }
      }
      if(b.imported)check(b.imported.every(id=>requests.has(id)),'range');
      for(const issue of c.issues)check(['merge','uncertain'].includes(issue.kind)&&Array.isArray(issue.ids)&&issue.ids.every(valid)&&
        Array.isArray(issue.targets)&&issue.targets.every(valid)&&(issue.kind!=='merge'||strings(issue.fields)));
      let tick=Date.now();
      for(const [k,g] of Object.entries(c.groups)){
        if(Date.now()-tick>35){await new Promise(resolve=>setTimeout(resolve,0));tick=Date.now()}
        const pair=JSON.parse(k);
        check(Array.isArray(pair)&&pair.length===2&&pair.every(message)&&json(pair)===k&&g.format===INDEX_FORMAT&&
          str(g.sign)&&str(g.command)&&Array.isArray(g.rows)&&g.rows.length);
        const e=requests.get(pair[0]),live=e?.response?.id===pair[1]&&e.state!=='deleted'&&!e.link?.provisional;
        let text;
        if(live){
          check(g.sign===descriptor(e,g.command),'range');
          const projection=DiarySeams.project(e.link);
          text=preparedSource({source:e,projection,body:projection?.text??e.response.text});
        }
        const spans=new Set();
        for(const r of g.rows){
          check(valid(r.uid)&&!ids.has(r.uid)&&str(r.hash)&&str(r.legacy)&&record(r.meta?.date)&&str(r.meta?.preview?.text)&&
            (r.parents||[]).every(valid)&&strings(r.previous||[]));
          ids.add(r.uid);
          const p=r.piece;
          check(p.requestId===pair[0]&&p.responseId===pair[1]&&Array.isArray(p.spans)&&p.spans.length&&Array.isArray(p.sources)&&p.sources.length&&
            count(p.order)&&Array.isArray(p.labels||[])&&Array.isArray(p.why||[]),'range');
          if(position?.uid===r.uid)check((position.id==null||position.id===p.requestId)&&
            (position.sourceId==null||position.sourceId===p.responseId),'range');
          let end=0;
          for(const a of p.spans){
            check(count(a.start)&&count(a.end)&&a.start>=end&&a.start<a.end&&(!live||a.end<=text.length),'range');
            end=a.end;
          }
          const key=json(p.spans.map(a=>[a.start,a.end]));
          check(!spans.has(key),'range');spans.add(key);
          const source=live?parts(e):null;
          for(const a of p.sources)check(count(a.index)&&count(a.start)&&count(a.end)&&a.start<=a.end&&
            (!live||source[a.index]?.id===a.messageId&&a.end<=source[a.index].text.length),'range');
          if(live)check(fingerprint(p.spans.map(a=>text.slice(a.start,a.end)).join('\n'))===r.hash&&
            r.legacy===BookList.uid(p,source)&&r.meta.id===r.legacy,'range');
        }
      }
    }
    function summary(data){
      const p=data.settings[prefsKey];
      const s={rooms:data.rooms.length,requests:0,responses:0,diaries:0,hidden:0,common:p.common.length,
        local:Object.values(p.rooms).reduce((n,v)=>n+v.length,0)};
      for(const {book:b,catalog:c,edits} of data.rooms)for(const e of b.entries){
        s.requests++;
        if(e.state==='deleted'||!e.response||e.link?.provisional)continue;
        s.responses++;
        for(const r of c.groups[responseKey(e)]?.rows||[]){s.diaries++;if(edits[r.uid]?.excluded)s.hidden++}
      }
      return s;
    }
    async function validate(data){
      safe(data);fields(data,['rooms','settings']);
      check(Array.isArray(data.rooms)&&unique(data.rooms.map(r=>r.id)));
      settingsData(data.settings);
      for(const room of data.rooms)await inspectRoom(room);
      const owners=new Set();
      for(const {book} of data.rooms){
        const o=RoomOwner.inspect(book);
        check(o.status!=='mixed'&&o.status!=='invalid','account');
        if(o.account||o.hint)owners.add(o.account||o.hint);
      }
      check(owners.size<=1,'account');
      return [...owners][0];
    }
    async function digest(text){
      const bytes=new TextEncoder().encode(text);
      check(bytes.length<=limit,'size');
      const hash=await crypto.subtle.digest('SHA-256',bytes);
      return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
    }
    async function encode(data){
      await validate(data);
      const body={format,formatVersion:version,appVersion:'0.7.2',minReader:'0.7.0',createdAt:new Date().toISOString(),
        scope:'all',summary:summary(data),data};
      const checksum=await digest(json(body));
      const text=json({...body,checksum});
      check(new TextEncoder().encode(text).length<=limit,'size');
      return text;
    }
    async function decode(text){
      check(str(text)&&text.length<=limit,'size');
      const file=JSON.parse(text);
      check(file?.format===format,'format');
      const {checksum,...body}=file;
      check(file.formatVersion===version&&file.minReader==='0.7.0'&&str(file.appVersion)&&/^\d+\.\d+\.\d+$/.test(file.appVersion),'version');
      check(file.scope==='all'&&str(file.createdAt)&&Number.isFinite(Date.parse(file.createdAt)));
      check(str(checksum)&&checksum===await digest(json(body)),'checksum');
      const owner=await validate(file.data);
      check(same(file.summary,summary(file.data)),'checksum');
      return {body,owner};
    }


    function mergeSettings(target,from,stats,newRooms){
      const a=target[prefsKey],b=from[prefsKey],p=a.preferences||={},q=b.preferences||{};
      const add=(scope,x,y)=>{
        const skip=new Set(a.removed?.[scope]||[]);
        stats.conflicts+=y.filter(n=>skip.has(n)).length;
        const out=union(x,y.filter(n=>!skip.has(n)));
        stats.shortcuts+=out.length-x.length;
        return out;
      };
      a.common=add('common',a.common,b.common);
      for(const [id,keys] of Object.entries(b.rooms))a.rooms[id]=add(id,a.rooms[id]||[],keys);
      for(const [scope,list] of Object.entries(b.removed||{})){
        const present=new Set(scope==='common'?a.common:a.rooms[scope]||[]);
        stats.conflicts+=list.filter(n=>present.has(n)).length;
        a.removed??={};
        a.removed[scope]=union(a.removed[scope]||[],list.filter(n=>!present.has(n)));
      }
      const explicit=new Set(p.readingFields||Object.keys(p.reading||{}));
      if(p.fontSize!=null)explicit.add('size');
      for(const [k,v] of Object.entries(q)){
        if(k==='readingFields')continue;
        if(k==='shelves'){
          p.shelves??={};
          for(const [id,s] of Object.entries(v)){
            const dest=p.shelves[id]??={};
            for(const [key,val] of Object.entries(s)){
              if(newRooms.has(id)||!own(dest,key))dest[key]=val;
              else if(dest[key]!==val)stats.conflicts++;
            }
          }
        }else if(k==='reading'){
          const local=p.reading??={};
          if(p.fontSize!=null&&!own(local,'size'))local.size=p.fontSize;
          for(const [key,val] of Object.entries(v)){
            if(!own(local,key)||!explicit.has(key))local[key]=val;
            else if(local[key]!==val&&(!q.readingFields||q.readingFields.includes(key)))stats.conflicts++;
          }
          if(p.readingFields||q.readingFields)p.readingFields=union([...explicit],q.readingFields||Object.keys(v)).filter(key=>own(local,key));
        }else if(k==='fontSize'&&!q.reading&&p.reading){
          if(!explicit.has('size')){
            p.reading.size=v;
            if(p.readingFields)p.readingFields=union(p.readingFields,['size']);
          }else if((p.reading.size??p.fontSize)!==v)stats.conflicts++;
        }else if(!own(p,k))p[k]=v;
      }
      a.preferences=p;
      for(const [key,value] of Object.entries(from)){
        if(key===prefsKey)continue;
        const local=target[key];
        if(!local)target[key]=value;
        else if(key.startsWith('crackHistory.titles.')){
          for(const [id,title] of Object.entries(value)){
            if(!own(local,id))local[id]=title;
            else if(local[id]!==title)stats.conflicts++;
          }
        }else if(!local.blocks.length&&local.state!=='ok'&&value.blocks.length)target[key]=value;
      }
    }
    const ruleKey=r=>json([r.type,r.type==='alias'?BookList.norm(r.from):r.key]);
    function mergeEdits(a,b,map,stats,priorSerial){
      const dest=a.edits,src=b.edits,norm=BookList.norm;
      let serial=dest.version||0;
      const localRules=(dest.authorRules||[]).slice(),after=a.catalog.serial;
      // Restored rows are historical records, even though they get fresh IDs.
      // Keep existing interval members and resume each live rule after the import.
      if(after>priorSerial&&localRules.some(r=>r.until==null)){
        const prior=Object.values(a.catalog.groups).flatMap(g=>g.rows.map(row=>row.uid))
          .filter(id=>Number(id.slice(1))<=priorSerial);
        for(const r of localRules)if(r.until==null){
          r.ids=union(r.ids,prior.filter(id=>Number(id.slice(1))>r.after));
          r.after=after;
        }
      }
      const personal=new Set([...map.values()].filter(id=>dest[id]?.author||dest[id]?.authorCleared));
      const blocked=new Set(dest.retiredRules||[]);
      const localDirectory=BookList.directory(dest),apartHere=new Set(dest.directory?.apart||[]);
      const pair=(x,y)=>json([norm(x),norm(y)].sort());
      const persons=new Map(),writers=new Map((src.writerPeople||[]).map(p=>[p.id,p]));
      function person(id){
        if(!id||persons.has(id))return persons.get(id);
        const p=writers.get(id);
        const list=dest.writerPeople??=[];
        let local=list.find(q=>q.name===p.name);
        if(!local){
          let i=list.length+1;while(list.some(q=>q.id==='p'+i))i++;
          local={name:p.name,id:'p'+i};list.push(local);
        }
        persons.set(p.id,local.id);
        return local.id;
      }
      // Keep standalone directory suggestions. A rejected override or rule
      // alone must not add its target back to the local people list.
      const referenced=new Set([...(src.authorRules||[]),...Object.values(src)].map(v=>v?.person));
      for(const id of writers.keys())if(!referenced.has(id))person(id);
      for(const [foreign,id] of map){
        const value=src[foreign];if(!value)continue;
        const target=dest[id]??={};
        for(const k of ['title','favorite','excluded','author']){
          const clear=k==='author'&&value.authorCleared&&!value.author;
          if(!own(value,k)&&!clear)continue;
          if(own(target,k)||k==='author'&&target.authorCleared){
            if(target[k]!==value[k]||k==='author'&&!!target.authorCleared!==!!clear)stats.conflicts++;
            continue;
          }
          if(clear)target.authorCleared=true;
          else target[k]=value[k];
          if(k==='author'&&value.person)target.person=person(value.person);
          stats.fields++;
        }
      }
      if(src.directory){
        const dir=dest.directory??={groups:[],apart:[]};
        const protectedNames=BookList.directory(dest);
        const apart=new Set(dir.apart);
        for(const g of src.directory.groups){
          const names=new Set(g.names.map(norm));
          const overlap=g.names.map(n=>protectedNames.get(norm(n))).filter(Boolean);
          if(overlap.length){
            const hit=overlap[0];
            if(!same([hit.label,hit.names,!!hit.deleted],[g.label,g.names,!!g.deleted]))stats.peopleHeld++;
            continue;
          }
          if([...apart].some(k=>JSON.parse(k).every(n=>names.has(n)))||
            [...names].some(n=>n!==norm(g.label)&&blocked.has(json(['alias',n])))||
            localRules.some(r=>norm(g.label)!==norm(r.to)&&
              (names.has(norm(r.to))||r.type==='same'&&names.has(norm(r.from))))){
            stats.peopleHeld++;continue;
          }
          const local={...g,id:'g'+(++serial)};
          dir.groups.push(local);stats.people++;
          for(const name of names)protectedNames.set(name,local);
        }
        for(const key of src.directory.apart){
          const [l,r]=JSON.parse(key),x=protectedNames.get(l);
          if(x&&x===protectedNames.get(r)){stats.peopleHeld++;continue}
          apart.add(key);
        }
        dir.apart=[...apart];
      }
      for(const r of src.authorRules||[]){
        const key=ruleKey(r),peers=localRules.filter(v=>ruleKey(v)===key);
        const matching=peers.filter(v=>v.to===r.to),match=matching.find(v=>v.until==null)||matching[0];
        const group=localDirectory.get(norm(r.from));
        const separated=apartHere.has(pair(r.from,r.to));
        const chained=r.type==='alias'&&localRules.some(x=>x.type==='alias'&&
          (norm(x.to)===norm(r.from)||norm(x.from)===norm(r.to)));
        if(blocked.has(key)||peers.length&&!match||chained||separated||
          !match&&group&&norm(group.label)!==norm(r.to)&&!group.names.some(n=>norm(n)===norm(r.to))){
          stats.peopleHeld++;continue;
        }
        // Only transfer mapped members, never another device's serial bounds.
        // A local rule owns its future policy even when it has been frozen.
        const other=localRules.filter(v=>v.type!==r.type&&norm(v.from)===norm(r.from));
        const selected=new Set(r.ids),ids=[];
        const covered=new Set(matching.flatMap(v=>v.ids));
        const ranges=matching.filter(v=>v.until==null||v.until>v.after);
        const alternatives=peers.filter(v=>v.to!==r.to);
        let held=r.ids.some(id=>!map.has(id));
        for(const [foreign,id] of map){
          const n=Number(foreign.slice(1));
          if(!selected.has(foreign)&&!(n>r.after&&(r.until==null||n<=r.until)))continue;
          const localNumber=Number(id.slice(1));
          if(covered.has(id)||ranges.some(v=>localNumber>v.after&&(v.until==null||localNumber<=v.until)))continue;
          const stopped=match&&match.until!=null&&localNumber<=priorSerial&&localNumber>match.until&&!selected.has(foreign);
          if(stopped||personal.has(id)||alternatives.some(v=>BookList.inScope(v,id))||other.some(v=>BookList.inScope(v,id))){
            held=true;continue;
          }
          ids.push(id);
        }
        stats.ruleTargets+=ids.length;
        if(match){
          if(ids.length)match.ids=union(match.ids,ids);
          if((match.until==null)!==(r.until==null))held=true;
        }else{
          const future=r.until==null&&!other.some(v=>v.until==null);
          if(r.until==null&&!future)held=true;
          if(ids.length||future&&!held){
            (dest.authorRules??=[]).push({...r,id:++serial,person:person(r.person),ids,after,until:future?null:after});
          }
        }
        if(held)stats.peopleHeld++;
      }
      if(src.retiredRules)dest.retiredRules=union(dest.retiredRules||[],src.retiredRules.filter(k=>{
        if(localRules.some(r=>ruleKey(r)===k)){stats.peopleHeld++;return false}
        return true;
      }));
      if(serial!==dest.version&&serial)dest.version=serial;
    }
    function mergeRoom(a,b,stats){
      const before=json(a),entries=new Map(a.book.entries.map(e=>[e.request.id,e]));
      const owner=new Map(),map=new Map(),picks=new Map(a.picks),accepted=new Set(),fresh=[];
      const c=a.catalog,d=b.catalog,priorSerial=c.serial,partial=new Set();
      for(const e of a.book.entries)for(const p of parts(e))owner.set(p.id,e.request.id);
      const shape=e=>[e.request.text,e.response?.id,e.response?.text,parts(e).map(p=>[p.id,p.text])];
      const handle=r=>json([r.hash,r.piece.spans.map(p=>[p.start,p.end]),r.piece.sources.map(p=>[p.messageId,p.start,p.end])]);
      const allocate=()=> 'd'+(++c.serial);
      const link=id=>{if(!map.has(id))map.set(id,allocate());return map.get(id)};
      for(const e of b.book.entries){
        const id=e.request.id,prev=entries.get(id),key=responseKey(e);
        const group=d.groups[key],rows=group?.rows||[],visible=e.response&&e.state!=='deleted'&&!e.link?.provisional;
        if(prev){
          if(!same(shape(prev),shape(e))||prev.state==='deleted'&&e.state!=='deleted'||!!prev.link?.provisional!==!!e.link?.provisional){
            stats.held++;if(visible)stats.heldDiaries+=rows.length;continue;
          }
          const matches=new Map((c.groups[key]?.rows||[]).map(r=>[handle(r),r.uid]));
          let held=false;
          for(const r of rows){
            const local=matches.get(handle(r));
            if(local){map.set(r.uid,local);if(visible)stats.duplicates++}
            else{held=true;if(visible)stats.heldDiaries++}
          }
          if(held){stats.held++;partial.add(id)}
          accepted.add(id);
          continue;
        }
        if(c.groups[key]||parts(e).some(p=>owner.has(p.id))){
          stats.held++;if(visible)stats.heldDiaries+=rows.length;continue;
        }
        accepted.add(id);fresh.push(e);a.book.entries.push(e);
        for(const p of parts(e))owner.set(p.id,id);
        if(group){
          const next=copy(group);
          for(const row of next.rows){
            row.uid=link(row.uid);
            if(row.parents)row.parents=row.parents.map(link);
          }
          c.groups[key]=next;
          if(visible)stats.added+=rows.length;
        }
      }
      // Local diary numbers may differ. Only transfer the reading marker for
      // an accepted request with matching sources and split boundaries.
      const readable=(b.book.imported||[]).filter(id=>{
        if(!accepted.has(id)||partial.has(id))return false;
        const prev=entries.get(id);
        if(!prev)return true;
        const key=responseKey(prev);
        return c.groups[key]?.rows.length===d.groups[key]?.rows.length;
      });
      if(readable.length)a.book.imported=union(a.book.imported||[],readable);
      for(const issue of d.issues)if(issue.targets.some(id=>map.has(id))&&issue.targets.every(id=>map.has(id))){
        const targets=issue.targets.map(id=>map.get(id));
        if(!c.issues.some(i=>i.kind===issue.kind&&same(i.targets,targets)))c.issues.push({...issue,ids:issue.ids.map(link),targets});
      }
      for(const [q,r] of b.picks){
        if(!accepted.has(q)){stats.linksHeld++;continue}
        if(!picks.has(q)){
          if(entries.has(q)&&entries.get(q).response?.id!==r){stats.linksHeld++;continue}
          picks.set(q,r);
        }
        else if(picks.get(q)!==r)stats.conflicts++;
      }
      a.picks=[...picks];
      if(b.position){
        const pos={...b.position,uid:map.get(b.position.uid)};
        if(!accepted.has(pos.id)||!pos.uid&&(b.position.uid||partial.has(pos.id)))stats.linksHeld++;
        else if(!a.position)a.position=pos;
        else if(!same(a.position,pos))stats.conflicts++;
      }
      mergeEdits(a,b,map,stats,priorSerial);
      // A restored confirmation may cover an older unbound copy of the
      // same room. Only inherit it if all existing requests correspond.
      if(b.book.ownership&&!a.book.ownership&&entries.size&&[...entries.keys()].every(id=>accepted.has(id)))
        a.book.ownership=copy(b.book.ownership);
      if(fresh.length){
        // A union of two histories has no verified pagination boundary.
        const book=a.book,source=b.book;
        book.trail=[];book.rounds=5;
        book.count=Math.max(book.count,source.count);Object.assign(book,savedCounts(book.entries));
        if(source.authorEvidence){
          const ev=book.authorEvidence,other=source.authorEvidence;
          if(!ev)book.authorEvidence=copy(other);
          else if(ev.account===other.account&&ev.branch===other.branch&&book.commands===source.commands){
            const known=new Set(ev.rows.map(r=>r.id));
            for(const r of other.rows)if(!known.has(r.id))ev.rows.push(r);
          }
        }
        if(book.authorEvidence)book.authorEvidence.end=book.count;
      }
      if(json(a)!==before){
        a.book.revision++;
        a.edits.version=(a.edits.version||0)+1;
        return true;
      }
      return false;
    }
    async function plan(local,incoming,checked){
      const left=await validate(local),right=checked?.body.data===incoming?checked.owner:await validate(incoming);
      check(!left||!right||left===right,'account');
      const stats={newRooms:0,added:0,duplicates:0,held:0,heldDiaries:0,linksHeld:0,conflicts:0,fields:0,people:0,peopleHeld:0,ruleTargets:0,shortcuts:0};
      const index=new Map(local.rooms.map(r=>[r.id,r])),updates=[];
      const settings=copy(local.settings);
      mergeSettings(settings,incoming.settings,stats,new Set(incoming.rooms.filter(r=>!index.has(r.id)).map(r=>r.id)));
      for(const foreign of incoming.rooms){
        const current=index.get(foreign.id);
        if(!current){
          stats.newRooms++;
          stats.added+=summary({rooms:[foreign],settings}).diaries;
          updates.push(foreign);
        }else{
          const next=copy(current);
          if(mergeRoom(next,foreign,stats))updates.push(next);
        }
      }
      await validate({settings,rooms:updates.filter(r=>index.has(r.id))});
      return {settings,updates,stats,verified:!!(left&&right)&&[...local.rooms,...incoming.rooms].every(r=>RoomOwner.inspect(r.book).account)};
    }
    return {allowed,encode,decode,plan,validate,summary,ruleKey,limit,check,roomId,copy,safe,digest};
  })();


  // Offline, transport-independent exchange. Only an internal, account-bound
  // caller can start it. Local backups never contain this replica or its clocks.
  const Exchange=(()=>{
    const {check,copy,digest,safe,roomId}=Archive;
    const json=JSON.stringify,eq=(a,b)=>json(a)===json(b);
    const prefs='crackHistory.preferences.v1',format='moabom-exchange-1';
    const uid=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('');
    const text=x=>typeof x==='string'&&x.length>0;
    const device=x=>text(x)&&/^[0-9a-f]{32}$/.test(x);
    const tag=x=>text(x)&&/^[0-9a-f]{64}$/.test(x);
    const bool=x=>typeof x==='boolean',num=x=>Number.isSafeInteger(x)&&x>0;
    const object=x=>!!x&&typeof x==='object'&&!Array.isArray(x);
    const unique=list=>[...new Set(list)];
    const sorted=o=>Object.fromEntries(Object.entries(o).sort(([a],[b])=>a<b?-1:a>b?1:0));
    const norm=BookList.norm,ruleId=r=>json([Archive.ruleKey(r),r.to]);
    const compare=(x,y)=>x.id<y.id?-1:x.id>y.id?1:0;
    function keyParts(key){
      const p=JSON.parse(key);
      check(Array.isArray(p)&&json(p)===key&&p.every(text)&&p.length>=3&&p.length<=4,'field');
      const [type,id,k,t]=p;
      check(roomId(id)||type==='shortcut'&&id==='common','room');
      check(['title','favorite','excluded','author','shortcut','pick','person','member','apart','rule','scope','retired'].includes(type),'field');
      if(['title','favorite','excluded','author','pick'].includes(type))check(tag(k),'field');
      if(type==='scope')check(tag(t),'field');else check(p.length===3,'field');
      if(type==='apart'){
        const names=JSON.parse(k);check(Array.isArray(names)&&names.length===2&&names.every(text),'field');
      }
      if(type==='scope'||type==='rule'||type==='retired'){
        const parts=type==='retired'?[k]:JSON.parse(k);
        check(Array.isArray(parts)&&parts.length===(type==='retired'?1:2)&&parts.every(text),'field');
        const tuple=JSON.parse(parts[0]);
        check(Array.isArray(tuple)&&tuple.length===2&&tuple.every(text)&&['alias','same'].includes(tuple[0]),'field');
      }
      return p;
    }
    function validateValue([type,id,k],v){
      if(type==='title')check(typeof v==='string','field');
      else if(type==='author'||type==='pick')check(v===null||text(v),'field');
      else if(type==='member')check(v===null||object(v)&&text(v.name)&&norm(v.name)===k&&text(v.label)&&bool(v.deleted),'field');
      else if(type==='rule')check(v===null||object(v)&&text(v.from)&&text(v.to)&&bool(v.future)&&
        (v.type==='alias'||v.type==='same'&&text(v.key)&&text(v.ask))&&ruleId(v)===k,'field');
      else check(bool(v),'field');
    }
    // A register carries only the latest concurrent writers and their observed
    // per-field counters. No timestamps or contiguous delivery are required.
    function validateCell(key,c){
      const p=keyParts(key);
      check(object(c)&&object(c.clock)&&Array.isArray(c.heads)&&c.heads.length&&Object.keys(c.clock).length<=512,'clock');
      const ids=new Set();
      for(const [id,n] of Object.entries(c.clock))check(device(id)&&num(n),'clock');
      for(const h of c.heads){
        check(object(h)&&device(h.id)&&num(h.n)&&c.clock[h.id]===h.n&&!ids.has(h.id)&&
          (h.initial==null||bool(h.initial)),'clock');
        ids.add(h.id);validateValue(p,h.value);
      }
    }
    function join(a,b){
      if(!a)return {clock:sorted(b.clock),heads:b.heads.slice().sort(compare)};
      const clock={...a.clock},heads=[];
      for(const [id,n] of Object.entries(b.clock))clock[id]=Math.max(clock[id]||0,n);
      for(const [x,y] of [[a,b],[b,a]])for(const h of x.heads){
        const other=y.heads.find(v=>v.id===h.id&&v.n===h.n);
        if(other)check(eq(h.value,other.value)&&h.initial===other.initial,'reused-id');
        if(other?x===a:h.n>(y.clock[h.id]||0))heads.push(h);
      }
      check(heads.length&&Object.keys(clock).length<=512,'clock');
      return {clock:sorted(clock),heads:heads.sort(compare)};
    }
    function write(state,key,value,initial=false){
      const id=state.device,clock={...state.cells[key]?.clock},n=(clock[id]||0)+1;
      clock[id]=n;
      const c={clock:sorted(clock),heads:[initial?{id,n,value,initial:true}:{id,n,value}]};
      validateCell(key,c);state.cells[key]=c;
    }
    // Same-field concurrent alternatives remain available to the review UI.
    // Prefer a reset, unlink or freeze for display until an explicit decision.
    function winner(key,c){
      const type=keyParts(key)[0],values=c.heads.slice().sort((a,b)=>Number(!!a.initial)-Number(!!b.initial)||compare(a,b)).map(h=>h.value);
      if(type==='retired'||type==='apart')return values.includes(true);
      if(values.includes(null))return null;
      if(values.includes(false))return false;
      if(values.includes(''))return '';
      if(type==='rule')return values.find(v=>!v.future)||values[0];
      return values[0];
    }
    function blank(account){return {format,account,device:uid(),cells:{},shadow:{},held:[]}}
    function checkAccount(r,account){
      check(r.book.id===r.id&&RoomOwner.inspect(r.book).account===account,'account');
    }
    // Classify each local room before it can contribute a source, a field
    // (including removed shortcuts), a cached variant or a manifest entry.
    async function select(local,state,operation,arg,shared){
      const rooms=[],reports=[],blocked=new Set(),seen=new Set();
      const config=local.settings[prefs];
      await Archive.validate({rooms:[],settings:{[prefs]:config}});
      const verify=operation==='verify';
      if(verify)check(arg&&roomId(arg.room)&&arg.account===state.account&&
        ['confirmed','retry','unavailable','different'].includes(arg.status),'account');
      let verified=false;
      for(const r of local.rooms){
        const {id,book}=r;
        check(roomId(id)&&!seen.has(id),'room');seen.add(id);
        let status='invalid',source=null,diaries=null;
        try{
          const owner=RoomOwner.inspect(book);
          status=owner.status;
          if(status==='identified'){
            status=owner.account===state.account?'matched':'different';
            source=owner.source;
          }
          if(book.id!==id||!r.catalog)status='invalid';
          diaries=Archive.summary(sourceData([r])).diaries;
          if(status==='matched'||status==='unknown')await Archive.validate(sourceData([r]));
        }catch{status='invalid'}
        if(verify&&arg.room===id){
          // The future connector may attest a room only after a successful
          // owner check. An accessible page or a guessed account is not proof.
          check(status==='unknown','account');
          verified=true;
          if(arg.status==='confirmed'){
            const hint=RoomOwner.inspect(book).hint;
            check(!hint||hint===state.account,'account');
            status='matched';source='verified';
          }else (state.failures??={})[id]=arg.status;
        }
        if(status==='unknown'&&['different','retry','unavailable'].includes(state.failures?.[id]))status=state.failures[id];
        if(status==='matched'){
          if(state.failures)delete state.failures[id];
          rooms.push(source==='verified'?{...r,book:{...book,ownership:RoomOwner.binding(id,state.account)}}:r);
        }else blocked.add(id);
        reports.push({id,status,source,diaries});
      }
      check(!verify||verified,'account');
      // Common preferences have no account label. Do not attribute them to
      // either user on a shared installation or while any room is unresolved.
      if(!seen.size&&(config.common.length||config.removed?.common?.length))state.unboundCommon=true;
      const common=!shared&&!blocked.size&&!state.unboundCommon;
      const scope={blocked,common,reports};
      return {scope,data:{rooms,settings:local.settings}};
    }
    function visible(state,idx,scope){
      const cells={},held=[];
      for(const [key,c] of Object.entries(state.cells)){
        const id=keyParts(key)[1];
        if(id==='common'?scope.common&&idx.rooms.size:idx.rooms.has(id))cells[key]=c;
      }
      for(const h of state.held)if(idx.rooms.has(h.room.id)){
        checkAccount(h.room,state.account);held.push(h);
      }
      return {...state,cells,held};
    }

    // Content identities are independent of display order, local d/p/g IDs
    // and inferred titles. Pin every piece to its exact source and boundaries.
    async function index(data,account){
      const rooms=new Map(),inventory=new Set(),needs=[];
      for(const r of data.rooms){
        checkAccount(r,account);
        const info={r,entries:[],byId:new Map(),byPiece:new Map(),requests:new Map()};
        rooms.set(r.id,info);
        const marked=new Set(r.book.imported),config=data.settings[prefs];
        const commands=[...config.common,...(config.rooms[r.id]||[])];
        const removed=new Set([...(config.removed?.common||[]),...(config.removed?.[r.id]||[])].map(slashName));
        info.roomTag=await digest(json(['room',r.id,account]));inventory.add(info.roomTag);
        for(const e of r.book.entries){
          const group=r.catalog.groups[responseKey(e)],parts=e.link?.parts||[];
          const root=await digest(json([r.id,e.request.id,e.request.text,e.response?.id,e.response?.text,
            parts.map(m=>[m.id,m.text]),!!e.link?.provisional]));
          const tokens=[];
          for(const row of group?.rows||[]){
            const p=row.piece;
            const token=await digest(json([root,row.hash,p.spans.map(a=>[a.start,a.end]),p.sources.map(a=>[a.messageId,a.start,a.end])]));
            check(!info.byPiece.has(token),'range');
            info.byPiece.set(token,row.uid);info.byId.set(row.uid,token);tokens.push(token);
          }
          const hash=await digest(json([root,tokens.sort(),e.state==='deleted']));
          const imported=marked.has(e.request.id);
          // '요청' is the legacy index fallback, not evidence that a shortcut
          // vanished. Do not ask the receiver to repair its own source.
          if(!imported&&e.state!=='deleted'&&group&&(e.state==='excluded'||group.command!=='요청')&&
            !removed.has(slashName(group.command))&&
            !e.inputs.some(f=>detect(f.text,commands,f.shortcut)))needs.push(hash);
          inventory.add(hash);info.entries.push({e,group,hash,readable:imported||e.state==='active'});
          info.requests.set(root,e);
        }
      }
      return {rooms,inventory,needs};
    }
    // Transfer a valid archive slice with local IDs renumbered inside the
    // slice. Cursor trails and editable fields never ride on source updates.
    function slice(info,entries){
      const {id,book:b}=info.r;
      const book={schema:1,id,revision:1,complete:b.complete,count:b.count,commands:b.commands,
        ownership:RoomOwner.binding(id,RoomOwner.inspect(b).account),authorEvidence:b.authorEvidence,
        completedAt:b.completedAt,firstCollectedAt:b.firstCollectedAt,
        entries:entries.map(x=>x.e),trail:[],rounds:5};
      const readable=entries.filter(x=>x.readable).map(x=>x.e.request.id);
      if(readable.length)book.imported=readable;
      const catalog={format:INDEX_FORMAT,serial:0,groups:{},issues:[]};
      for(const {e,group} of entries)if(group){
        const g=copy(group);
        for(const row of g.rows){row.uid='d'+(++catalog.serial);delete row.parents}
        catalog.groups[responseKey(e)]=g;
      }
      const result=copy({id,book,catalog,edits:{},picks:[]});
      for(const e of result.book.entries)if(e.request.raw)delete e.request.raw.userId;
      return result;
    }
    const sourceData=rooms=>({rooms,settings:{[prefs]:{schema:1,common:[],rooms:{},preferences:{}}}});
    function shortcuts(config,put){
      for(const [id,list] of Object.entries(config.removed||{}))for(const x of list)put(['shortcut',id,x],false);
      for(const [id,list] of Object.entries({...config.rooms,common:config.common}))for(const x of list)put(['shortcut',id,x],true);
    }
    function project(data,idx,scope){
      const fields=new Map(),config=data.settings[prefs];
      const put=(k,v)=>{
        if(k[1]==='common'?scope.common&&idx.rooms.size:idx.rooms.has(k[1]))fields.set(json(k),v);
      };
      shortcuts(config,put);
      for(const [id,{r,byId,requests}] of idx.rooms){
        const edits=r.edits,picks=new Map(r.picks);
        const titles=data.settings['crackHistory.titles.v1.'+id];
        if(titles)for(const g of Object.values(r.catalog.groups))for(const row of g.rows){
          const k=byId.get(row.uid),title=titles[row.legacy];
          if(k&&!edits[row.uid]&&typeof title==='string'&&title)put(['title',id,k],title);
        }
        for(const [root,e] of requests)if(picks.has(e.request.id))put(['pick',id,root],picks.get(e.request.id));
        for(const [local,k] of byId){
          const v=edits[local];
          if(!v)continue;
          for(const f of ['title','favorite','excluded','author'])if(Object.hasOwn(v,f))put([f,id,k],v[f]);
          if(v.authorCleared&&!v.author)put(['author',id,k],null);
        }
        for(const p of edits.writerPeople||[])put(['person',id,p.name],true);
        for(const g of edits.directory?.groups||[])for(const name of g.names)
          put(['member',id,norm(name)],{name,label:g.label,deleted:!!g.deleted});
        for(const key of edits.directory?.apart||[])put(['apart',id,key],true);
        for(const key of edits.retiredRules||[])put(['retired',id,key],true);
        for(const r of edits.authorRules||[]){
          const key=ruleId(r),field=['rule',id,key];
          const v={type:r.type,from:r.from,to:r.to,future:r.until==null||!!fields.get(json(field))?.future};
          if(r.type==='same'){v.key=r.key;v.ask=r.ask}
          put(field,v);
          const selected=new Set(r.ids);
          for(const [local,token] of byId){
            const n=Number(local.slice(1));
            if(selected.has(local)||n>r.after&&(r.until==null||n<=r.until))put(['scope',id,key,token],true);
          }
        }
      }
      return fields;
    }
    function capture(state,fields,idx,touched,initial){
      const last=new Map();
      for(const [key,c] of Object.entries(state.cells)){
        const [type,id,k,t]=keyParts(key),info=idx.rooms.get(id);
        if(Object.hasOwn(state.shadow,key)){
          const v=state.shadow[key];if(v.length)last.set(key,v[0]);
          continue;
        }
        const v=winner(key,c);
        if(v==null&&type!=='author'||v===false&&!['excluded','favorite','shortcut'].includes(type))continue;
        last.set(key,v);
        if(fields.has(key)||!info)continue;
        // Never turn a missing room, source, or unmatched piece into a deletion.
        if(type==='scope'&&info.byPiece.has(t)||type==='retired'||type==='apart')write(state,key,false);
        else if(type==='rule'||type==='member'||type==='pick'&&info.requests.has(k))write(state,key,null);
      }
      for(const [key,v] of fields){
        const [type,id,k]=keyParts(key),local=idx.rooms.get(id)?.byPiece.get(k);
        if(!eq(last.get(key),v)||local&&touched[id]?.[local]?.includes(type))write(state,key,v,initial);
      }
    }
    function shadow(state,fields){
      state.shadow={};
      for(const [key,c] of Object.entries(state.cells)){
        const v=winner(key,c),actual=fields.get(key);
        if(!eq(v,actual))state.shadow[key]=actual===undefined?[]:[actual];
      }
    }
    function applyFields(data,idx,state,blocked,changed,scope){
      const p=data.settings[prefs],perRoom=new Map(),commands=new Map();
      for(const key of Object.keys(state.cells).sort()){
        const [type,id,k,t]=keyParts(key),v=winner(key,state.cells[key]);
        if(type==='shortcut'){
          if(!changed.has(id))continue;
          if(id==='common'?!scope.common||!idx.rooms.size:!idx.rooms.has(id)){blocked.add(key);continue}
          if(!commands.has(id))commands.set(id,[]);
          commands.get(id).push([k,v]);continue;
        }
        if(!changed.has(id))continue;
        if(!idx.rooms.has(id)){blocked.add(key);continue}
        if(!perRoom.has(id))perRoom.set(id,[]);
        perRoom.get(id).push({key,type,k,t,v});
      }
      for(const [id,list] of commands){
        const enabled=list.filter(x=>x[1]).map(x=>x[0]),removed=list.filter(x=>!x[1]).map(x=>x[0]);
        if(id==='common')p.common=enabled;else p.rooms[id]=enabled;
        if(removed.length)(p.removed??={})[id]=removed;
        else if(p.removed)delete p.removed[id];
      }
      for(const [id,list] of perRoom){
        const {r,byPiece,requests}=idx.rooms.get(id),e=r.edits;
        let serial=e.version||0;
        const picks=new Map(r.picks),groups=new Map(),apart=[],members=new Map(),rules=[],scopes=new Map(),retired=[];
        // Older edits can store a name without a person record. Import only
        // explicit people, or the next checkpoint would echo a new edit.
        for(const {type,k:name,v} of list)if(type==='person'&&v){
          const people=e.writerPeople??=[];
          if(!people.some(p=>p.name===name)){
            let i=people.length+1;while(people.some(v=>v.id==='p'+i))i++;
            people.push({name,id:'p'+i});
          }
        }
        const people=new Map((e.writerPeople||[]).map(p=>[p.name,p.id]));
        for(const row of list){
          const {key,type,k,t,v}=row;
          if(type==='person')continue;
          if(type==='member'){if(v)members.set(k,row)}
          else if(type==='apart'){if(v)apart.push(k)}
          else if(type==='retired'){if(v)retired.push(k)}
          else if(type==='scope'){
            if(!v)continue;
            if(!byPiece.has(t)){blocked.add(key);continue}
            if(!scopes.has(k))scopes.set(k,[]);
            scopes.get(k).push(byPiece.get(t));
          }else if(type==='rule'){if(v)rules.push(row)}
          else if(type==='pick'){
            const entry=requests.get(k);
            if(!entry||v&&entry.response?.id!==v){blocked.add(key);continue}
            if(v)picks.set(entry.request.id,v);else picks.delete(entry.request.id);
          }else{
            const local=byPiece.get(k);
            if(!local){blocked.add(key);continue}
            const value=e[local]??={};
            if(type==='author'){
              if(v===null){delete value.author;delete value.person;value.authorCleared=true}
              else{
                value.author=v;value.authorCleared=false;
                if(people.has(v))value.person=people.get(v);else delete value.person;
              }
            }else value[type]=v;
          }
        }
        r.picks=[...picks];
        for(const {key,v} of members.values()){
          const main=members.get(norm(v.label))?.v;
          if(!main||main.name!==main.label||main.label!==v.label){blocked.add(key);continue}
          if(!groups.has(v.label)){
            const old=e.directory?.groups.find(g=>g.label===v.label);
            groups.set(v.label,{id:old?.id||'g'+(++serial),label:v.label,names:[v.label],deleted:main.deleted});
          }
          if(v.name!==v.label)groups.get(v.label).names.push(v.name);
        }
        for(const g of groups.values()){
          const names=new Set(g.names.map(norm));
          for(const pair of apart){
            const [a,b]=JSON.parse(pair);
            if(names.has(a)&&names.has(b)){
              const remove=norm(g.label)===b?a:b;
              g.names=g.names.filter(n=>norm(n)!==remove);
              blocked.add(json(['member',id,remove]));
            }
          }
        }
        if(e.directory||members.size||apart.length)e.directory={groups:[...groups.values()],apart};
        if(retired.length||e.retiredRules)e.retiredRules=retired;
        const next=[],old=e.authorRules||[];
        for(const {key,k,v} of rules){
          const identity=Archive.ruleKey(v),ids=scopes.get(k)||[],historic=old.filter(x=>ruleId(x)===k);
          const same=next.filter(x=>Archive.ruleKey(x)===identity);
          const chain=v.type==='alias'&&next.some(x=>x.type==='alias'&&(norm(x.to)===norm(v.from)||norm(x.from)===norm(v.to)));
          if(retired.includes(identity)||chain||apart.includes(json([norm(v.from),norm(v.to)].sort()))){
            blocked.add(key);continue;
          }
          const occupied=new Set(same.flatMap(x=>x.ids)),valid=ids.filter(x=>!occupied.has(x));
          const future=v.future&&!same.some(x=>x.until==null);
          if(future!==v.future||valid.length!==ids.length)blocked.add(key);
          if(!valid.length&&!future){blocked.add(key);continue}
          const prior=historic[0],after=r.catalog.serial;
          // Preserve local, dormant references, but never guess a new piece ID.
          for(const h of historic)for(const x of h.ids)if(!idx.rooms.get(id).byId.has(x))valid.push(x);
          const out={type:v.type,from:v.from,to:v.to,ids:unique(valid),after,until:future?null:after,
            id:prior?.id??++serial};
          if(people.has(v.to))out.person=people.get(v.to);
          if(v.type==='same'){out.key=v.key;out.ask=v.ask}
          next.push(out);
        }
        if(old.length||next.length)e.authorRules=next;
        if(serial)e.version=serial;
      }
    }
    async function known(idx,state){
      const fields=[];
      for(const [key,cell] of Object.entries(state.cells))fields.push([await digest(key),cell.clock,await digest(json(cell))]);
      const sources=[...idx.inventory,...state.held.map(x=>x.hash)];
      return {format,account:state.account,device:state.device,sources:unique(sources).sort(),needs:idx.needs.sort(),
        fields:fields.sort(([a],[b])=>a<b?-1:a>b?1:0)};
    }
    async function send(idx,state,peer,scope){
      if(peer)check(peer.format===format&&peer.account===state.account&&device(peer.device)&&peer.device!==state.device&&
        Array.isArray(peer.fields)&&peer.fields.every(v=>Array.isArray(v)&&tag(v[0])&&object(v[1])&&
          Object.entries(v[1]).every(([id,n])=>device(id)&&num(n))&&tag(v[2]))&&Array.isArray(peer.sources)&&peer.sources.every(tag),'peer');
      const entries=new Set(peer?.sources),fields=new Map((peer?.fields||[]).map(v=>[v[0],v])),rooms=[],cells=[];
      // Repair an older receiver's lost markers without resending originals.
      check(peer?.needs==null||Array.isArray(peer.needs)&&peer.needs.every(tag),'peer');
      const needs=new Set(peer?.needs),readable=[];
      for(const info of idx.rooms.values()){
        for(const x of info.entries)if(x.readable&&entries.has(x.hash)&&needs.has(x.hash))readable.push(x.hash);
        const missing=info.entries.filter(x=>!entries.has(x.hash));
        if(missing.length||!entries.has(info.roomTag))rooms.push(slice(info,missing));
      }
      for(const h of state.held)if(!entries.has(h.hash))rooms.push(copy(h.room));
      for(const [key,c] of Object.entries(state.cells)){
        const seen=fields.get(await digest(key));
        if(seen&&Object.entries(c.clock).every(([id,n])=>seen[1][id]>=n)){
          if(Object.entries(seen[1]).some(([id,n])=>n>(c.clock[id]||0))||seen[2]===await digest(json(c)))continue;
        }
        cells.push([key,c]);
      }
      if(!rooms.length&&!cells.length&&!readable.length)return null;
      if(!scope.common)for(const r of rooms)delete r.book.commands;
      const body={format,account:state.account,device:state.device,rooms,cells};
      if(readable.length)body.readable=readable;
      safe(body);
      const packet=json({...body,checksum:await digest(json(body))});
      check(new TextEncoder().encode(packet).length<=Archive.limit,'size');
      return packet;
    }
    async function receive(data,state,packet,idx,changed,scope){
      check(typeof packet==='string'&&packet.length<=Archive.limit&&new TextEncoder().encode(packet).length<=Archive.limit,'size');
      const {checksum,...b}=JSON.parse(packet);
      safe(b);
      check(b.format===format&&checksum===await digest(json(b)),'checksum');
      check(b.account===state.account&&device(b.device)&&b.device!==state.device,'account');
      check(Array.isArray(b.cells)&&Array.isArray(b.rooms),'packet');
      // A room can have local preferences before its first collection.
      // Include those only once a matching room arrives, before merging edits.
      const arriving=new Set();
      for(const r of b.rooms){
        checkAccount(r,state.account);
        if(!idx.rooms.has(r.id)&&!scope.blocked.has(r.id))arriving.add(r.id);
      }
      if(arriving.size)shortcuts(data.settings[prefs],(parts,value)=>{
        const key=json(parts);
        if(arriving.has(parts[1])&&!state.cells[key])write(state,key,value,true);
      });
      const keys=new Set();
      for(const item of b.cells){
        check(Array.isArray(item)&&item.length===2&&text(item[0])&&!keys.has(item[0]),'field');
        const [key,c]=item;keys.add(key);validateCell(key,c);
        const id=keyParts(key)[1];
        if(scope.blocked.has(id)||id==='common'&&!scope.common)continue;
        const own=state.cells[key];
        check((c.clock[state.device]||0)<=(own?.clock[state.device]||0),'clock');
        const next=join(own,c);
        if(!eq(own,next))changed.add(keyParts(key)[1]);
        state.cells[key]=next;
      }
      if(b.readable!=null){
        check(Array.isArray(b.readable)&&b.readable.every(tag),'packet');
        const offered=new Set(b.readable),needed=new Set(idx.needs);
        for(const {r,entries} of idx.rooms.values()){
          const restored=entries.filter(x=>needed.has(x.hash)&&offered.has(x.hash)).map(x=>x.e.request.id);
          if(restored.length)r.book.imported=unique([...(r.book.imported||[]),...restored]);
        }
        idx.needs=idx.needs.filter(hash=>!offered.has(hash));
      }
      if(!b.rooms.length)return idx;
      const incoming=[],batches=[];
      for(const r of b.rooms){
        check(!r.position&&!r.picks.length&&!Object.keys(r.edits).length,'packet');
        if(scope.blocked.has(r.id))continue;
        // Earlier 0.7.2 packets did not carry the reading marker.
        if(r.book.imported===undefined)r.book.imported=r.book.entries.filter(e=>e.state==='active').map(e=>e.request.id);
        let batch=batches.find(batch=>!batch.has(r.id));
        if(!batch){batch=new Map();batches.push(batch)}
        batch.set(r.id,r);
      }
      for(const batch of batches){
        const source=sourceData([...batch.values()]);
        // Keep this merge strictly additive. Current rules are rebuilt from
        // shared piece IDs, not expanded via freshly allocated d numbers.
        const plan=await Archive.plan(data,source);
        incoming.push(...(await index(source,state.account)).rooms.values());
        for(const next of plan.updates){
          changed.add(next.id);
          const i=data.rooms.findIndex(x=>x.id===next.id);
          if(i<0)data.rooms.push(next);else data.rooms[i]=next;
        }
      }
      idx=await index(data,state.account);
      const held=new Map(state.held.map(h=>[h.hash,h]));
      for(const info of incoming)for(const x of info.entries)if(!idx.inventory.has(x.hash)){
        held.set(x.hash,{hash:x.hash,room:slice(info,[x])});
      }
      state.held=[...held.values()].filter(h=>!idx.inventory.has(h.hash));
      return idx;
    }
    async function run(local,previous,touched,account,operation,arg){
      check(RoomOwner.valid(account),'account');
      const profiles={...previous?.profiles};
      if(previous){
        check(previous.format===format&&RoomOwner.valid(previous.account)&&device(previous.device),'account');
        const active={...previous};delete active.profiles;
        profiles[active.account]=active;
      }
      const initial=!profiles[account],state=initial?blank(account):copy(profiles[account]);
      delete profiles[account];
      check(state.format===format&&state.account===account&&device(state.device),'account');
      const {data,scope}=await select(local,state,operation,arg,Object.keys(profiles).length>0);
      let idx=await index(data,account);
      const apply=operation==='receive'||operation==='resolve'||operation==='verify';
      const stamp=r=>json([r.book.revision,r.book.imported,r.picks,r.edits]);
      const before=apply?new Map(data.rooms.map(r=>[r.id,stamp(r)])):null,config=json(data.settings[prefs]);
      const changed=new Set(),fields=project(data,idx,scope);
      if(operation==='verify'&&arg.status==='confirmed')before.delete(arg.room);
      capture(state,fields,idx,touched,initial);
      if(operation==='receive')idx=await receive(data,state,arg,idx,changed,scope);
      else if(operation==='resolve'){
        const c=visible(state,idx,scope).cells[arg.key];
        check(c&&eq(c.clock,arg.clock)&&c.heads.some(h=>eq(h.value,arg.value)),'changed');
        write(state,arg.key,arg.value);
        changed.add(keyParts(arg.key)[1]);
      }else check(operation==='status'||operation==='send'||operation==='verify','operation');
      if(changed.size){
        const blocked=new Set((state.pending||[]).filter(k=>!changed.has(keyParts(k)[1])));
        applyFields(data,idx,state,blocked,changed,scope);
        state.pending=[...blocked].sort();
        await Archive.validate({rooms:data.rooms.filter(r=>changed.has(r.id)),settings:data.settings});
      }
      const view=visible(state,idx,scope);
      const oldShadow=state.shadow;
      shadow(view,changed.size?project(data,idx,scope):fields);
      state.shadow=view.shadow;
      for(const [key,v] of Object.entries(oldShadow))if(!view.cells[key])state.shadow[key]=v;
      if(Object.keys(profiles).length)state.profiles=profiles;
      check(new TextEncoder().encode(json(state)).length<=Archive.limit,'size');
      const updates=apply?data.rooms.filter(r=>before.get(r.id)!==stamp(r)):[];
      for(const r of updates){
        r.book.revision++;
        if(operation!=='verify')r.edits.version=(r.edits.version||0)+1;
      }
      const changes=config===json(data.settings[prefs])?[]:[[prefs,data.settings[prefs]]];
      const conflicts=[];
      for(const [key,c] of Object.entries(view.cells))if(unique(c.heads.map(h=>json(h.value))).length>1)
        conflicts.push({key,clock:c.clock,values:c.heads.map(h=>h.value)});
      const existing=new Set(scope.reports.map(r=>r.id));
      for(const {r} of idx.rooms.values())if(!existing.has(r.id))
        scope.reports.push({id:r.id,status:'matched',source:'received',diaries:Archive.summary(sourceData([r])).diaries});
      const ownership={rooms:scope.reports,common:scope.common&&idx.rooms.size>0,
        deferredRooms:scope.blocked.size,deferredDiaries:0,unreadable:0};
      for(const r of scope.reports)if(scope.blocked.has(r.id)){
        if(r.diaries==null)ownership.unreadable++;else ownership.deferredDiaries+=r.diaries;
      }
      const result={manifest:await known(idx,view),conflicts,held:view.held.map(x=>x.hash),ownership,
        pending:(state.pending||[]).filter(key=>!scope.blocked.has(keyParts(key)[1]))};
      if(operation==='send')result.packet=await send(idx,view,arg,scope);
      for(const r of updates){
        const i=local.rooms.findIndex(x=>x.id===r.id);
        if(i<0)local.rooms.push(r);else local.rooms[i]=r;
      }
      return {state,updates,changes,result};
    }
    return {run,join,blank,validateCell};
  })();



  const host = document.createElement('div');
  host.style.cssText = 'all:initial;position:fixed;right:10px;top:14%;z-index:2147483646';
  const root = host.attachShadow({mode:'closed'});
  root.innerHTML = `
    <style>
      *{box-sizing:border-box} [hidden]{display:none!important}
      :host{color-scheme:light} section,button,textarea{font:14px/1.5 system-ui,sans-serif;color:#203539}
      section{display:flex;flex-direction:column;gap:9px;width:min(430px,95vw,100vw - 20px);
        max-height:80vh;max-height:80dvh;padding:14px;border:1px solid #d1deda;border-radius:17px;
        background:#f8faf9;box-shadow:0 8px 36px #102d3333;overflow:auto;overscroll-behavior:contain}
      header,nav{display:flex;align-items:center;gap:5px;flex-wrap:wrap}
      b{flex:1} button{cursor:pointer;border:0;border-radius:9px;padding:9px 11px;background:#e4eeeb}
      button:hover{filter:brightness(.95)} button:disabled{cursor:default;opacity:.48}
      #open,#start{background:#095e54;color:white;font-weight:bold}
      #open{box-shadow:0 3px 12px #102d3330} #stop{color:#9e342a;background:#ffeae3}
      #storage{white-space:pre-line;font-size:13px;padding:6px 9px;border-radius:8px;background:#e4eeeb}
      #storage.error{color:#933826;background:#ffeae3}
      #info,#status,#warn{white-space:pre-line;overflow-wrap:anywhere}
      #status{font-weight:650;color:#085e54} #warn{color:#964615;font-size:13px}
      #list{overflow:auto;overscroll-behavior:contain;min-height:75px;user-select:text}
      article{background:white;padding:12px;border-radius:12px;border:1px solid #dce5e3;margin:0 0 8px}
      article.user{background:#e3f3ed} small{color:#416961;font-weight:bold}
      pre{font:15px/1.7 system-ui,sans-serif;white-space:pre-wrap;overflow-wrap:anywhere;margin:6px 0 0}
      textarea{width:100%;min-height:85px} nav button{flex:1;padding:9px 5px}
      #config{flex:none} summary{cursor:pointer;font-weight:bold;padding:4px}
      textarea{display:block;min-height:56px;resize:vertical;font-size:16px}
      #totals,strong:not(.prose strong){display:block;color:#08665a;overflow-wrap:anywhere;margin:4px 0}
      [aria-pressed=true]{background:#174942;color:white}
      .pair{padding:10px 0;border-bottom:2px solid #bbd4ce}
      .pair button{margin-bottom:6px} article{overflow-wrap:anywhere}
      section>*{flex-shrink:0} #list{flex-shrink:1}
      @media(max-height:720px){section{gap:4px;padding:8px} #list{min-height:40vh}}
      #open{display:flex;gap:7px;align-items:center;color:#fff;background:#514e9a;padding:11px 15px;border-radius:22px;box-shadow:0 3px 14px #24246132}
      #open svg,#reader svg{width:19px;height:19px;flex:none}
      #reader{--ink:#23314c;--muted:#667796;--rule:#e6ebf5;--violet:#5748ac;--font:17px;
        position:fixed;inset:0;margin:auto;padding:0;border:none;width:min(1000px,96vw);height:min(736px,94vh);height:min(736px,94dvh);
        max-width:none;max-height:none;background:#fff;color:var(--ink);border-radius:20px;overflow:hidden;
        font:14px/1.5 "Pretendard","Apple SD Gothic Neo","Malgun Gothic",system-ui,sans-serif;
        text-align:left;box-shadow:0 16px 72px #1e2d5933;overscroll-behavior:contain;color-scheme:light}
      #reader[open]{display:flex;flex-direction:column}
      #reader::backdrop{background:linear-gradient(122deg,#dfeafaeb,#efebfbea);backdrop-filter:blur(6px)}
      #reader :is(button,summary){font:inherit;color:inherit;cursor:pointer}
      #reader button{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:40px;
        padding:9px 11px;border-radius:10px;background:none;transition:background .15s;letter-spacing:-.15px}
      #reader button:hover:enabled{filter:none;background:#edf3ff}
      #reader button:disabled{opacity:.35;cursor:default}
      #reader :focus-visible{outline:2px solid #7165c6;outline-offset:-2px}
      #reader .rBar,#reader .rTools,#reader .rFoot,#reader .rMeta,#reader .rCount{display:flex;align-items:center}
      #reader .rBar,#reader .rCount,#reader .rFoot,#reader .rMeta{justify-content:space-between}
      #reader .rBar{border-bottom:1px solid var(--rule);padding:0 17px;height:66px;flex:none;position:relative}
      #reader .rTools{gap:6px}
      #rBrand{font-size:18px;font-weight:700;letter-spacing:-.8px}
      #reader #rSync,#reader #rAction{color:#295e9b;background:#e5f1ff;font-weight:650;padding:9px 15px}
      #reader #rSync:hover,#reader #rAction:hover{background:#d6eaff}
      #reader #rSync.stop{color:#a74032;background:#fff0eb}
      #reader #rSize{font:bold 19px Georgia,serif}
      #reader #rSize[aria-expanded=true],#reader #rMenu[aria-expanded=true]{background:#f1f1fc;color:var(--violet)}
      #rPopover{position:absolute;top:calc(100% - 4px);right:58px;z-index:2;background:white;border:1px solid var(--rule);border-radius:14px;box-shadow:0 8px 30px #25355a26;padding:8px;display:flex;gap:8px;align-items:center}
      #rValue{min-width:54px;text-align:center;font-variant-numeric:tabular-nums}
      #reader #rNotice{padding:8px 20px;background:#fff5e7;color:#90461c;overflow-wrap:anywhere;flex:none}
      #rMain{display:flex;min-height:0;flex:1}
      #rSide{width:298px;background:#fafbff;border-right:1px solid var(--rule);display:flex;flex-direction:column;flex:none}
      #reader .rCount{color:#596c8e;font-size:13px;padding:20px 23px 13px}
      #reader .rCount span:last-child{color:var(--violet);font-weight:650}
      #rEntries,#rPage{overflow:auto;min-height:0;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:#c9d3e8 transparent;overflow-anchor:none}

      #listTools{display:flex;gap:6px;padding:0 14px 12px}
      #reader #listTools select,#reader #listTitle{min-width:0;border:1px solid var(--rule);border-radius:9px;padding:8px;background:white;color:#273861;font:inherit;font-size:14px}
      #listAuthor,#listTitle{flex:1}
      #reader #listInfo{margin:6px 0 10px;color:#30605b;font-size:13px;line-height:1.7}
      #listInfo summary{cursor:pointer}
      #listInfo section{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0}
      #reader #listInfo button{background:#edf4f4;color:#20564f;padding:7px;border-radius:7px}
      #reader :is(#listTools,#listAuthor,#listInfo)[hidden]{display:none!important}
      #rEntries{padding:0 11px 14px;flex:1}
      #reader #rEntries button{display:block;width:100%;text-align:left;padding:14px;margin-bottom:5px;border-radius:12px}
      #rEntries span{display:block;overflow-wrap:anywhere}
      #reader #rEntries [aria-current=true]{background:#eeedff;color:#4e4299}
      #reader #rEntries [aria-current=true] .rKicker{color:#6154ae;font-weight:bold}
      #reader .rKicker{font-size:12.5px;color:var(--muted)}
      #reader .rTitle{margin:5px 0;color:inherit;font-size:15px;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      #reader .rExcerpt{color:#586988;line-height:1.65;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
      #rPane{flex:1;min-width:0;display:flex;flex-direction:column}
      #rPage{flex:1;user-select:text;-webkit-user-select:text;touch-action:pan-y pinch-zoom}
      #rPaper{max-width:650px;padding:36px 44px 62px;margin:auto;overflow-wrap:anywhere}
      #reader .rMeta{font-size:13px;color:var(--muted);gap:10px;flex-wrap:wrap}
      #rTag{color:var(--violet);font-weight:650}
      #rHeading{font-size:25px;line-height:1.47;letter-spacing:-.9px;margin:12px 0 10px}
      #rRequest{font-size:13px;color:#667693;margin:0 0 24px}
      #reader #rRequest summary{padding:3px 0;width:fit-content}
      #rOriginal{background:#f4f6fc;border-radius:10px;padding:12px 15px;margin-top:8px;font-size:15px;color:#374968}
      #rOriginal,#rText{white-space:pre-wrap;overflow-wrap:anywhere;tab-size:4;word-break:normal}
      #rRequest{margin-bottom:7px}
      #rCheck{margin-bottom:22px;color:#445978;font-size:14px;overflow-wrap:anywhere}
      #rCheck summary{color:#4e4b98;font-weight:650;padding:7px 0}
      #rCheck summary.review{color:#995311}
      #rCheck[open]{background:#f4f6fc;border-radius:12px;padding:7px 13px}
      #rCheck .joinCard{border-top:1px solid #d4ddee;margin-top:8px;padding:12px 0 4px}
      .linkOriginal,.linkIds,.seam{white-space:pre-wrap;overflow-wrap:anywhere;padding:9px 11px;user-select:text}
      .linkOriginal{background:#fff;color:#23314c;font-size:var(--font);line-height:1.85}
      .linkIds{font:12px/1.5 monospace}
      .seam{background:white;color:#293a56;margin-top:7px;border-left:3px solid #b7b9e8}
      .seamReason{font-weight:650;color:#36547f;margin:6px 0}
      .joinCard small{display:block;margin:9px 0 4px}
      .seam.after{background:#e0f5ed;border-color:#308577;color:#154538;margin-bottom:8px}
      .seam+.seam{margin-top:2px;border-color:#86c7ba}
      #reader .rFlag{color:#894914;font-size:12px;font-weight:bold;margin-top:4px}
      @media(max-width:420px){#reader .rFoot button{gap:0;padding:5px}#rPosition{font-size:12px}}
      #reader #rFind{font-size:13px;padding:6px;color:var(--violet)}
      #rModes{display:flex;flex-wrap:wrap;gap:4px;padding:4px;background:#eff3fa;border-radius:13px}
      #rModes[hidden]{display:none}
      #reader #rModes button{flex:1 1 auto;min-height:38px;padding:6px 9px;font-size:13px;border-radius:10px;color:#53617c}
      #reader #rModes button[aria-pressed=true]{background:#245e56;color:white;font-weight:700}
      #rDecision{margin:10px 0 24px;color:#496561;font-size:13px;line-height:1.6}
      #rText mark{background:#d9f4e5;color:#17453c}
      #rText{font-size:var(--font);line-height:1.95;color:#253148;letter-spacing:-.2px}
      #reader .rFoot{flex:none;padding:7px 17px;border-top:1px solid var(--rule);color:#405878}
      #rPosition{color:var(--muted);font-size:13px;font-variant-numeric:tabular-nums}
      #rEmpty{margin:auto;max-width:400px;padding:24px;text-align:center;overflow:auto;max-height:100%}
      #reader #rEmpty svg{width:40px;height:40px;color:#7065bd}
      #rEmpty h2{font-size:21px;margin:14px 0 6px}
      #rEmpty p{color:var(--muted);line-height:1.75;margin:0 0 22px}
      #rProgress{height:2px;background:#e9edfa;flex:none}
      #rFill{height:100%;width:0;background:#988ce1}
      #reader.fold #rSide{display:none}
      @media(max-width:700px){
        #reader{width:100vw;height:100vh;height:100dvh;border-radius:0;padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom)}
        #reader .rBar{height:57px;padding:0 8px}
        #reader .rTools{gap:1px}
        #reader .rTools button{padding:8px;min-width:38px}
        #reader #rSync{padding:8px 10px}
        #rBrand{font-size:16px}
        #rSide{width:100%;border:none}
        #reader:not(.fold) #rPane{display:none}
        #rPaper{padding:25px 21px 44px}
        #rHeading{font-size:22px}
        #reader .rFoot{padding:5px 8px}
        #reader .rTools .rWide{display:none}
        #rPopover{right:12px}
      }
      @media(max-width:370px){#reader .rTools button{padding:6px;min-width:34px} #rSync svg{display:none}}
      #rStructure{container-type:inline-size;color:#243750;font:14px/1.55 system-ui,sans-serif}
      #rStructure :is(.vstats,.vtools,.vnav,.vtabs){display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:7px}
      #rStructure .vstats{gap:16px;color:#526987;font-size:12px}
      #rStructure .vstats b{font-size:16px;color:#245e56}
      #rStructure :is(input,select){flex:1 1 130px;min-width:0;max-width:100%;margin:0;border:1px solid #cfd9e9;border-radius:9px;font:inherit;color:#23385b;background:#fff;padding:7px 9px;height:38px}
      #rStructure input{width:auto}
      #rStructure button{margin:0;font-size:13px;min-height:33px;padding:6px 10px;background:#edf2fa;color:#33486c;white-space:normal}
      #rStructure button:hover:enabled{background:#e4ecfa}
      #rStructure button[aria-pressed=true]{background:#245e56;color:white}
      #rStructure .vcount{font-variant-numeric:tabular-nums;color:#465774;font-size:12px}
      #rStructure .vhint,#rStructure .vcoord{font-size:12px;color:#576984;margin-bottom:8px}
      #rStructure .vpanes{display:grid;grid-template-columns:minmax(0,1.4fr) minmax(285px,1fr);gap:10px}
      #rStructure :is(.vrows,.vinfo){height:clamp(330px,53dvh,700px);overflow:auto;position:relative;scrollbar-width:thin;background:#fafbfe;border:1px solid #dfe6f1;border-radius:13px;overflow-anchor:none}
      #rStructure .vinfo{padding:14px}
      #rStructure .vrow{display:grid;grid-template-columns:38px minmax(0,1fr);align-items:start;gap:4px;width:100%;padding:7px 8px 7px 0;background:white;border-radius:0;border-bottom:1px solid #e8edf5;color:#243750;text-align:left}
      #rStructure .vrow.on{background:#f0f0ff;box-shadow:inset 4px 0 #7666c2}
      #rStructure .vnum{text-align:right;padding-right:5px;color:#6a7991;font:12px/1.95 monospace}
      #rStructure .hit .vnum,#rStructure .on .vnum{font-weight:bold;color:#6139b2}
      #rStructure .vraw,#rStructure .vsnip,#rStructure .vscene{display:block;white-space:pre-wrap;word-break:normal;overflow-wrap:anywhere;font:14px/1.7 ui-monospace,Consolas,monospace;tab-size:4;letter-spacing:0}
      #rStructure .vscene,#rStructure .vart{white-space:pre;overflow:auto;max-width:100%;margin:0}
      #rStructure .vscene{background:white;border:1px solid #e3e6f0;padding:8px;max-height:260px}
      #rStructure .vtag{display:inline-block;border-radius:6px;margin:4px 4px 0 0;padding:1px 6px;font-size:11px}
      #rStructure .blue{background:#e5efff;color:#255480}
      #rStructure .mint,#rStructure .s0{background:#ccefe3;color:#12493d}
      #rStructure .purple,#rStructure .s1{background:#e1ddff;color:#48338a}
      #rStructure .maybe{background:#fff6df;color:#845416;border:1px dashed #cf9a4f}
      #rStructure .under{text-decoration:underline 2px #6955ca;text-underline-offset:3px}
      #rStructure .chosen,#rStructure .vc:hover{background:#ffdf8d;color:#482d08}
      #rStructure .vsmall{font-size:12px;padding:4px 7px;min-height:29px;margin:1px 3px}
      #rStructure .vnote{font-weight:600;color:#356a63}
      #rStructure details{margin:7px 0 13px;font-size:13px}
      #rStructure summary{color:#50528a;font-weight:600;padding:4px 0}
      #rStructure .vsnip{padding:7px;background:#fff;border-radius:8px}
      #rStructure .vside{padding:9px;border-radius:9px;margin-top:6px}
      #rStructure .vpart{display:block;white-space:pre-wrap;background:transparent;min-height:27px;padding:4px 0;text-align:left;color:inherit;max-width:100%;overflow-wrap:anywhere}
      #rStructure h4{font-size:13px;margin:15px 0 4px;color:#596c8e}
      #rStructure .vcard{padding:8px;background:white;border:1px solid #e3e8f3;border-radius:10px;margin:5px 0}
      #rStructure .vwhy{font-size:13px;line-height:1.65;margin:5px 0;color:#495d78}
      @container (max-width:640px){
        #rStructure .vpanes{grid-template-columns:minmax(0,1fr)}
        #rStructure .vrows{height:32dvh;min-height:175px}
        #rStructure .vinfo{height:37dvh;min-height:210px}
        #rStructure input{flex-basis:100%;font-size:16px}
        #rStructure .vstats{gap:9px}
        #rStructure .vnav{gap:4px}
      }
      .dSplit{font:14px/1.6 system-ui,sans-serif;color:#243750}
      .dHead,.dTabs{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
      .dHead{justify-content:space-between;margin:4px 0 10px;color:#49637c}
      .dHead strong{font-size:18px;color:#195e53}
      .dWarn{background:#fff5dc;color:#73460f;padding:10px 14px;border-radius:10px;margin:8px 0}
      .dGrid{display:grid;grid-template-columns:minmax(150px,23%) minmax(0,1fr);gap:14px}
      .dRail{overflow:auto;max-height:53dvh}
      #reader .dSplit button{font-size:13px;color:#3d5476;background:#eff3fa}
      #reader .dSplit button[aria-pressed=true]{background:#245e56;color:white}
      #reader .dSplit .dPiece{display:block;text-align:left;width:100%;margin:0 0 6px;padding:12px}
      .dPiece span{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;margin-top:5px;opacity:.9}
      .dFacts{margin:10px 0;color:#445978;max-height:22dvh;overflow:auto}
      .dFacts small{display:block;font-size:12px;line-height:1.65}
      .dFacts summary{font-weight:600;color:#445599}
      .dArticle{padding:16px 22px;border:1px solid #dce6ee;border-radius:14px;max-height:clamp(300px,53dvh,760px);overflow:auto;overflow-anchor:none}
      .dProse{white-space:pre-wrap;overflow-wrap:anywhere;tab-size:4;font-size:var(--font);line-height:1.92;color:#23344b}
      .dEdge{font-size:12px;color:#28645e;text-align:center;margin:12px 0;background:#edf6f3;border-radius:14px}
      .dOrigin{margin:12px 0 6px;font-size:13px;color:#455e87;font-weight:bold}
      .dChosen{background:#b6edda;color:#153e38}
      .dOther{background:#e6e2ff;color:#403670;cursor:pointer}
      .dOmit{background:#f3f4f8;color:#637189}
      .dOutside{background:#f4f6fa;font-size:14px;padding:12px;border-radius:9px}
      @container (max-width:680px){
        .dGrid{display:block}.dRail{display:flex;gap:6px;margin-bottom:8px}
        #reader .dSplit .dPiece{flex:0 0 135px;padding:8px}
        .dPiece span{display:none}
        #reader .dTabs button{font-size:12px;padding:7px}
        .dArticle{padding:12px}
      }

#reader #castOpen{color:#345c59;background:#edf7f4;font-weight:650}
@media(max-width:410px){#reader #rBrand{display:none}#reader .rTools button{padding:6px;min-width:32px}}
#castPanel{color-scheme:light;margin:auto;padding:0;border:0;border-radius:18px;width:min(605px,96vw);max-width:none;max-height:92vh;max-height:92dvh;background:white;color:#223552;box-shadow:0 12px 55px #17274438;font:14px/1.6 system-ui,sans-serif;overflow-wrap:anywhere;text-align:left}
#castPanel[open]{display:flex;flex-direction:column}
#castPanel::backdrop{background:#16284966}
#castPanel .castBar{display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap}
#castPanel>.castBar{padding:12px 18px;border-bottom:1px solid #e6ebf5;font-size:18px}
#castPanel button{font:600 14px system-ui;color:#245b54;background:#e8f4f2;border-radius:10px;min-height:40px;padding:8px 12px}
#castPanel button:disabled{opacity:.45}
#castPanel #castFill{background:#23665b;color:#fff}
#castPanel .castScroll{padding:16px 18px;overflow:auto;overscroll-behavior:contain}
#castPanel p,#castPanel small,#castId{display:block;margin:5px 0 10px;color:#566781;font-size:13px}
#castPanel details{margin:7px 0;padding:10px 12px;border:1px solid #dfe7ef;border-radius:10px;background:white}
#castPanel summary{color:#254e63;font-weight:650;cursor:pointer}
#castPanel pre{font:13px/1.6 system-ui;white-space:pre-wrap;overflow-wrap:anywhere;max-height:35vh;overflow:auto;background:#f3f7fc;padding:10px}
#castPanel h3{font-size:16px;margin:18px 0 6px}
#castPanel .castAlert{color:#924218;background:#fff4e5;border-radius:8px;padding:7px}
#castStatus{color:#23665b;margin-top:10px}
#castResults b{display:block;margin-top:8px}


#reader #rEmpty{width:min(100%,490px);max-width:none;padding:16px}
#reader #rHelp{margin-bottom:10px}
#firstSetup{text-align:left;color:#42546b;font-size:14px}
#firstList,#firstOther{display:flex;flex-wrap:wrap;gap:7px;max-height:23vh;overflow:auto;padding:5px 0}
#firstSetup label{display:flex;align-items:center;gap:6px;padding:8px 11px;border-radius:12px;background:#eff3fa;overflow-wrap:anywhere;cursor:pointer}
#firstSetup label:has(:checked){background:#def3eb;color:#20594e}
#firstSetup input{width:17px;height:17px;accent-color:#256254;flex:none}
#firstSetup textarea{min-height:52px;width:100%;font-size:16px;display:block;margin:5px 0 10px}
#firstSetup #firstStop{font-size:12px;padding:5px;min-height:30px}
#firstSetup #firstError{color:#a13222}
#firstSetup small{font-weight:400;color:#536684}
#reader #rAction{min-width:130px}
#reader #castOpen[data-busy]{background:#e9edff;color:#52489a}

#reader .byline{margin-top:10px;border-radius:11px;padding:8px 12px;background:#eff2f7;color:#42546b;overflow-wrap:anywhere;max-height:34dvh;overflow:auto}
#reader .byline.suggested{background:#e5f4ec;color:#205849}
#reader .byline.review{background:#fff2dc;color:#864911}
#reader .byline summary{font-weight:700}
#reader .byline small,#reader .byTag{display:block;margin-top:5px;color:#485c77;font-size:12px;white-space:pre-wrap;overflow-wrap:anywhere}
#reader .byline p{margin:4px 0;font-size:14px}
#castPanel #byPersona{width:100%;margin:6px 0;border:1px solid #b4c8db;border-radius:8px;padding:9px;font:16px system-ui}
#reader .dPiece[aria-pressed=true] .byTag{color:#effff8}
    </style>
    <button id="open" title="모아봄 일기장 열기"></button>
    <section id="dock" hidden aria-label="모아봄 수집 관리">
      <header><b id="title"></b><button id="read">분석으로</button><button id="close">접기</button></header>
      <header><button id="start">수집 시작</button><button id="stop">중단</button><button id="copy">진단 복사</button></header>
      <div id="storage" role="status"></div><button id="retry" hidden>저장 다시 시도</button>
      <div id="status" role="status"></div><div id="info"></div><div id="warn" hidden></div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin:8px 0">
        <button id="detailCopy">상세 진단 복사</button>
        <button id="detailFile">JSON 저장</button>
      </div>
      <div style="font-size:12px">현재 방의 저장 기록 전체 · 이름 후보와 단축어 포함 · 본문과 개인 제목 제외</div>
      <div id="privateOptions" hidden style="padding:10px;background:#fff5dc;color:#633d15">
        <b>개인 검증용 JSON</b>
        <p id="privateScope"></p>
        <label><input id="privateRaw" type="checkbox"> 요청·응답 원문, 정리본, 일기 본문과 개인 제목 포함</label>
        <p>선택하면 민감한 내용이 파일에 저장됩니다. 공개 게시물에 첨부하지 마세요.</p>
        <button id="privateSave">이 기기에 저장</button> <button id="privateCancel">취소</button>
      </div>
      <details><summary>최초 사용 테스트</summary><p>현재 방에서 임시로 실행합니다. 수집을 누를 때만 대화를 읽습니다.</p><button id="trialApp">프로그램 처음 사용</button><button id="trialRoom">채팅방 처음 사용</button><div id="trialState" role="status"></div></details>
      <div id="detailStatus" role="status"></div>

      <textarea hidden readonly aria-label="진단 내용"></textarea>
      <details id="config"><summary>단축어 설정</summary>
        한 줄에 하나씩 입력하세요. 줄을 지우면 삭제됩니다.
        <label>모든 방 공통<textarea id="common" rows="2" placeholder="/일기"></textarea></label>
        <label>이 방 전용<textarea id="local" rows="2" placeholder="/다이어리"></textarea></label>
        <button id="save">저장 후 재분석</button> <span id="saved"></span>
      </details>
      <input type="file" id="archiveFile" hidden accept=".json,application/json" aria-label="모아봄 백업 파일">
      <button id="transferOpen" title="직접 저장한 모아봄 이전 파일만 선택하세요">이전 설정 가져오기</button><input hidden id="transferFile" type="file" accept=".json,application/json" aria-label="모아봄 이전 파일"><div role="status" id="transferNote"></div>
      <b id="totals"></b>
      <header><button id="library">저장 일기</button><button id="all">전체 대화</button><button id="pairs">일기 요청</button><button id="missing">미연결</button><button id="hints">미감지 후보</button></header>
      <nav hidden><button id="first">맨 처음</button><button id="prev">이전</button>
        <button id="next">다음</button><button id="last">최신</button></nav>
      <small id="range"></small><div id="list" hidden></div><details hidden id="editIssues"></details>
    </section>
    <dialog id="castPanel" aria-labelledby="castTitle">
 <div class="castBar"><strong id="castTitle">인물 후보</strong><button id="castClose">닫기</button></div>
 <div class="castScroll">
 <div id="castId"></div>
 <p>작품 설명과 제작자 글은 작품별로, 가이드는 이 방에만 저장합니다. 댓글은 첫 목록과 답글 최대 10묶음에서 제작자 배지를 확인합니다.</p>
 <div class="castBar"><button id="castFill">미수집 항목 조회</button><button id="castAll">전체 갱신</button></div>
 <div id="castStatus" role="status"></div>
 <div id="byObserved"></div>
 <details><summary>내 페르소나 이름·별칭 제외</summary>
 <p>쉼표로 구분해 입력하세요. 이 탭의 현재 방에서만 적용합니다. 자동으로 확인한 사용자 이름도 제외됩니다.</p>
 <input id="byPersona" aria-label="사용자 이름과 별칭" autocomplete="off"><button id="byApply">제외 적용</button></details>
 <div id="castResults"></div>
 </div>
</dialog>

    <style>#reader.normal{width:min(1190px,96vw);height:min(950px,94dvh);border-radius:23px;padding:0} .trialBar{background:#493992;color:white;padding:6px 10px;display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:13px}.trialBar b{flex:1}.trialBar button{padding:5px 8px;background:white;border-radius:8px}#reader.normal>:not(#shelf,.trialBar),#reader:not(.normal)>#shelf{display:none!important}#shelf{width:100%;min-width:0;min-height:0;flex:1} @media(max-width:855px){#reader.normal{width:100vw;height:100dvh;border-radius:0;padding-top:env(safe-area-inset-top)}}</style>
    <style>#reader #rManage[aria-expanded=true]{color:#50429f;background:#efedff}
#rMain{position:relative}
#reader #dock{order:3;flex:0 0 clamp(330px,26vw,420px);min-width:0;min-height:0;height:100%;max-height:none;border:0;border-left:1px solid var(--rule);border-radius:0;box-shadow:none;padding:0 14px 16px;overflow:auto;overscroll-behavior:contain;overflow-wrap:anywhere;background:#f7f9fd}
#dock>*{flex:none;min-width:0}
#dock>header:first-child{position:sticky;top:0;z-index:1;background:#f7f9fd;border-bottom:1px solid var(--rule);padding:10px 0}
#reader #dock button{font-size:13px;background:#e8eef9;color:#364971;min-height:34px;padding:7px 10px}
#reader #dock button:is(#start,#close){background:#305c59;color:white}
#reader #dock button:hover:enabled{filter:brightness(.94)}
#reader #dock #list{overflow:visible;max-height:none}
#reader #dock #title{font-size:13px}
#reader.managed #rSide{width:clamp(224px,20vw,290px)}

@media(max-width:960px){
 #reader #dock{position:absolute;z-index:3;right:0;top:0;bottom:0;width:min(410px,100%);box-shadow:-7px 0 20px #24345a20}
 #reader.managed #rSide{width:100%}
}
@media(min-width:701px) and (max-width:960px){#reader.managed #rSide{width:236px}}
/* Common developer header. Only the document beneath the tabs scrolls. */
#reader:not(.normal){width:min(1480px,98vw);height:min(960px,95dvh)}
#rPane{min-height:0;container-type:inline-size;--gutter:clamp(12px,2cqi,24px)}
#rHead,#rModes,#rPaper{width:100%;max-width:none;margin:0;overflow-wrap:anywhere}
#rHead{padding:12px var(--gutter) 5px;max-height:30%;overflow:auto;flex:none;scrollbar-width:thin}
#rHead .rMeta{font-size:12px}
#rHead #rHeading{font-size:20px;margin:3px 0 2px}
#rHead :is(#listInfo,#rRequest,#rCheck){font-size:13px;margin:0;display:inline-block;max-width:100%;vertical-align:top}
#rHead :is(#listInfo,#rRequest,#rCheck)[open]{display:block;margin-bottom:4px}
#rHead :is(#listInfo,#rRequest,#rCheck) summary{padding:4px 15px 4px 0}
#rHead #listInfo section{width:100%;max-height:none;display:flex;flex-direction:row;padding:6px;overflow:visible}
#rHead #listTitle{width:100%;flex:1 1 120px}
#rModes{margin:3px var(--gutter) 0;width:auto;flex:none;display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr)}
#reader #rModes button{font-weight:600;padding:5px 3px;line-height:1.35;word-break:keep-all;overflow-wrap:anywhere;min-width:0}
#rPaper{padding:10px var(--gutter) 24px}
#rText,#rDecision{margin:8px auto 18px;max-width:680px}
#rText{padding-bottom:24px}
#rStructure .dProse{max-width:680px;margin-inline:auto}
#rStructure .dContent{min-width:0}
#reader.exploring #rDecision{max-width:none;margin:0 0 8px}
#reader.exploring #rPage{touch-action:auto}
#reader.proofing #rPaper{display:flex;flex-direction:column;height:100%;min-height:320px;padding-block:9px}
#reader.proofing #rDecision{display:none}
#reader.proofing #rStructure{flex:1;min-height:0}
#reader #rNotice{max-height:12dvh;overflow:auto}
#reader .rTools{min-width:0}
#reader .rBar{z-index:2}
#reader .rFoot button{white-space:nowrap}
#rSource{font-variant-numeric:tabular-nums}
@container (max-width:790px){
 #rModes{grid-auto-flow:row;grid-template-columns:repeat(3,minmax(0,1fr))}
 #rHead #rHeading{font-size:17px}
 #rHead :is(#listInfo,#rRequest,#rCheck) summary{padding-block:2px;font-size:12px}
 #rHead{padding-block:6px 2px}
 #reader #rModes button{min-height:32px;font-size:12px}
}
@container (max-width:410px){
 #reader .rFoot{padding:4px}
 #reader .rFoot button{font-size:12px;padding:4px;gap:1px}
 #reader #rPosition{font-size:11px;text-align:center}
 #reader #rFind{max-width:67px}
}
@media(max-width:700px){
 #reader:not(.normal){width:100vw;height:100dvh}
 #reader .rBar{padding-inline:5px}
 #reader #toShelf{font-size:12px;padding:3px}
 #reader #rNotice{padding:5px 11px;font-size:12px}
}
@media(max-width:490px){
 #reader #rBrand{display:none}
 #reader .rTools button{min-width:30px;font-size:12px;padding:4px;gap:2px}
 #reader #rSize{font-size:16px}
 #reader #rSync{padding:5px}
}
@media(max-height:550px){
 #reader:not(.normal) .rBar{height:43px}
 #reader #rHead{max-height:22%}
 #reader .rFoot{padding-block:1px}
 #reader #rModes button{min-height:26px;padding-block:2px}
}
.proof{height:100%;display:flex;flex-direction:column;gap:8px;min-width:0;font-size:13px}
.proof .pBar,.proof .pTabs,.proof .pHead,.proof .pCaption,.proof .pRanges{display:flex;align-items:center;gap:5px;flex-wrap:wrap}
.proof .pBar,.proof .pCaption{justify-content:space-between}
#rStructure .proof button{min-width:0;border-radius:8px;font-weight:600}
#rStructure .pTabs button:disabled{opacity:1}
#rStructure .pSync[aria-pressed=true]{background:#e4f5ef;color:#1e6255}
#rStructure .pSync:before{content:"";border:1px solid currentColor;border-radius:50%;width:7px;height:7px}
#rStructure .pSync[aria-pressed=true]:before{background:currentColor}
.pGrid{flex:1;display:flex;gap:10px;min-height:0}
.pPane{flex:1 1 0;min-width:0;display:flex;flex-direction:column;border:1px solid #d9e2ef;border-radius:12px;background:#fff}
.pHead{padding:7px 10px;border-bottom:1px solid #e0e7f2;color:#284660;background:#f5f8fc;border-radius:11px 11px 0 0;min-height:47px;font-weight:700}
.pHead span,.pCaption span{flex:1;min-width:0}
.pHead small{font-size:12px;color:#566987;font-weight:500}
.pHead small.limited{color:#995319;font-weight:700}
#rStructure .pHead select{height:31px;flex:0 1 114px;font-size:12px;padding:3px 4px}
.pScroll{position:relative;flex:1;min-height:0;overflow:auto;scrollbar-width:thin;overflow-anchor:none;overscroll-behavior:contain;border-radius:0 0 11px 11px;padding-block:12px;scrollbar-gutter:stable}
.pScroll:after{content:"";display:block;height:var(--tail,0px)}
.pScroll:has(.prose){background:var(--paper);color:var(--ink);padding-inline:12px}
.pScroll .prose{max-width:100%;margin:auto;display:flow-root;cursor:text}
.pScroll [data-at]{cursor:text;user-select:text;-webkit-user-select:text}
.pRows{min-width:0;max-width:840px;margin:auto}
.pRow{display:grid;grid-template-columns:3em minmax(0,1fr);padding:6px 7px 6px 0;gap:5px;min-height:35px;border-bottom:1px solid #edf0f6;align-items:start}
.pNum{font:12px/22px Consolas,monospace;color:#72809a;text-align:right;padding-right:5px;user-select:none;cursor:pointer}
.pRaw{white-space:break-spaces;overflow-wrap:anywhere;font:14px/1.65 Consolas,monospace;tab-size:4}
.pRaw mark{background:#ffdf92;color:#352a21}
.pTags{display:flex;gap:4px;flex-wrap:wrap}
.pTags span{border-radius:6px;font-size:12px;padding:2px 6px;background:#eef2fa;color:#4c6582}
.pTags .formatTag{background:#dcf4ed;color:#166152}
.pTags .pictureTag{background:#ebe6ff;color:#5a469a}
.proof .pSelected{background-color:#7865cb20;outline:2px solid #8775da;outline-offset:-2px}
.proof .night .pSelected{background-color:#b3aaff26;outline-color:#c0b7ff}
.pSelected .pNum{color:#56439d;font-weight:700}
.pInfo{color:#405878;background:#f5f7fc;border-radius:10px;padding:6px 10px;max-height:35%;overflow:auto;scrollbar-width:thin;overscroll-behavior:contain;overflow-anchor:none}
.pCaption{font-weight:600}
.pDetails{margin-top:4px;font-size:12px;line-height:1.65}
.pRanges{margin-top:4px}
#rStructure .pInfo button{font-size:12px;padding:4px 8px;min-height:28px;overflow-wrap:anywhere;background:#e5eaf7;color:#414f85}
#rStructure .pInfo button:hover{background:#dbdff8}
@container (max-width:789px){
 .proof .pBar{gap:3px}
 .proof .pTabs{gap:3px;flex:1}
 #rStructure .proof .pBar button{padding:4px 6px;font-size:12px}
 .proof .pHead{min-height:37px;padding:4px 8px}
 .proof .pCaption{font-size:12px}
 .proof .pScroll:has(.prose){padding-inline:8px}
}
@container (max-width:360px){
 #rStructure .proof .pBar button{font-size:11px;padding-inline:3px}
 .pHead small{font-size:11px}
 #rStructure .pHead select{flex-basis:95px}
}


</style>
    <dialog id="reader" aria-labelledby="rBrand">
      <div id="shelf"></div><div class="rBar">
        <div class="rTools"><button id="rMenu" title="목록 열기 또는 닫기" aria-label="응답 목록" aria-controls="rSide"></button><span id="rBrand">모아봄</span></div>
        <div class="rTools">
          <button id="castOpen" aria-label="인물 후보 확인">인물</button><button id="rSync"><span id="rSyncLabel">수집</span></button>
          <button id="rSize" title="글자 크기" aria-label="글자 크기" aria-expanded="false" aria-controls="rPopover">Aa</button>
          <button id="toShelf" hidden>일반 화면</button><button id="rManage" title="단축어 설정과 수집 관리" aria-label="수집 관리"><span class="rWide">관리</span></button>
          <button id="rExit" title="채팅으로 돌아가기" aria-label="일기장 닫기"></button>
        </div>
        <div id="rPopover" hidden>
          <button id="rLess" aria-label="글자 작게">−</button><span id="rValue" aria-live="polite"></span>
          <button id="rMore" aria-label="글자 크게">＋</button><button id="rDefault">기본</button>
        </div>
      </div>
      <div id="rNotice" role="status" hidden></div>
      <div id="rMain">
        <aside id="rSide" aria-label="저장된 목록"><div class="rCount"><span id="listLabel">저장된 응답</span><span id="rCount"></span></div>
<div id="listTools" hidden><select id="listMode" aria-label="목록 단위"><option value="pieces">일기별</option><option value="responses">응답별</option></select><select id="listAuthor" aria-label="작성자 선택"></select></div><div id="rEntries"></div></aside>
        <div id="rPane">
          <div id="rHead">
              <div class="rMeta"><span id="rTag"></span><span id="rSource"></span></div>
              <h1 id="rHeading"></h1>
<details id="listInfo" hidden><summary id="listSummary"></summary><div id="listTrace"></div>
<section><input id="listTitle" aria-label="사용자 제목" maxlength="100" placeholder="사용자 제목"><button id="listSave">저장</button><button id="listReset">기본 제목</button></section><span id="listNotice" role="status"></span></details>
              <details id="rRequest"><summary id="rSummary">요청 원문</summary><div id="rOriginal"></div></details>
              <details id="rCheck"></details>
          </div>
          <div id="rModes" role="group" aria-label="본문 표시 방식"></div>
          <div id="rPage" tabindex="0" aria-labelledby="rHeading">
            <div id="rPaper">
              <div id="rDecision" role="status"></div>
              <div id="rStructure" hidden aria-label="응답 구조 분석"></div>
              <div id="rText" dir="auto"></div>
            </div>
          </div>
          <div id="rProgress"><div id="rFill"></div></div>
          <div class="rFoot"><button id="rPrev">이전</button><span id="rPosition" aria-live="polite"></span><button id="rFind" title="다음 연결 또는 확인 필요 항목">연결 찾기</button><button id="rNext">다음</button></div>
        </div>
        <div id="rEmpty"><h2 id="rEmptyTitle"></h2><p id="rHelp"></p><div id="firstSetup" hidden>
<small id="firstProgress" role="status"></small> <button id="firstStop">탐색 중단</button>
<div id="firstList"></div><details id="firstMore" hidden><summary id="firstToggle"></summary><div id="firstOther"></div></details>
<div>직접 추가 · 한 줄에 하나씩</div><textarea id="firstExtra" aria-label="직접 추가" rows="2" placeholder="/일기"></textarea>
<div id="firstError" role="alert"></div></div><button id="rAction"></button></div>
      </div>
    </dialog>`;
  const el = selector => root.querySelector(selector);
  const btn = name => el('#'+name);
  const panel = el('section'), list = btn('list'), box = el('textarea');
  let active = '', run = null, offset = 0;
  const size = 12;
  let view='all', keys=[];
  const storageKey='crackHistory.commands.v1';
  const gmKey='crackHistory.preferences.v1';
  let session;
  // IDB serializes all writers. A durable GM undo record precedes the first
  // GM change. The commit token is written in the same transaction as the rooms.
  const Vault=(()=>{
    const stores={rooms:'book',choices:'picks',analysis:'catalog',edits:'edits',reading:'position'};
    const names=[...Object.keys(stores),'authors'];
    const journal='crackHistory.restore.pending.v1',epoch='crackHistory.restore.epoch.v1',marker='@moabom.restore.v1';
    const {check}=Archive;
    const replica='@moabom.exchange.v1',intent='@moabom.intent.v1/';
    // Only activated installations need intent markers. Save in the same
    // transaction, including edits that change back before the next session.
    function note(tx,id,prior,next){
      const store=tx.objectStore('authors'),enabled=store.getKey(replica);
      enabled.onsuccess=()=>{
        if(!enabled.result)return;
        const req=store.get(intent+id);
        req.onsuccess=()=>{
          const marks=req.result||{};
          let dirty=false;
          for(const [key,v] of Object.entries(next)){
            if(!/^d[1-9]\d*$/.test(key))continue;
            for(const f of ['title','author','favorite','excluded']){
              if(v[f]===prior[key]?.[f]&&(f!=='author'||!!v.authorCleared===!!prior[key]?.authorCleared))continue;
              const fields=marks[key]??=[];
              if(!fields.includes(f)){fields.push(f);dirty=true}
            }
          }
          if(dirty)store.put(marks,intent+id);
        };
      };
    }
    let generation,disabled=false;
    const get=k=>GM_getValue(k,null);
    const put=(k,v)=>{
      if(v==null)GM_deleteValue(k);else GM_setValue(k,v);
      check(get(k)===v,'write');
    };
    function current(){
      if(trial)return;
      if(disabled||get(journal)!=null||generation!==get(epoch))throw Error('stale');
    }
    function save(k,v){current();GM_setValue(k,v)}
    function readSettings(){
      current();
      check(typeof GM_listValues==='function'&&typeof GM_deleteValue==='function','permission');
      const keys=GM_listValues();
      check(Array.isArray(keys)&&keys.includes(gmKey)&&new Set(keys).size===keys.length,'storage');
      const settings={};
      for(const k of keys.sort()){
        if(!k.startsWith('crackHistory.')||k===epoch||k===journal)continue;
        check(Archive.allowed.test(k),'storage');
        const raw=get(k);
        check(typeof raw==='string','storage');
        settings[k]=JSON.parse(raw);
      }
      return settings;
    }
    async function transaction(mode,work){
      const db=await openLibrary();
      try{
        return await new Promise((resolve,reject)=>{
          const tx=db.transaction(names,mode),ops=[];
          let result,failure;
          tx.oncomplete=()=>resolve(result);
          tx.onabort=()=>reject(failure||tx.error||Error('archive-write'));
          const store=k=>tx.objectStore(k);
          if(mode==='readwrite'&&work===undo){
            const req=store('authors').get(marker);
            req.onsuccess=()=>finish(()=>undo(req.result));return;
          }
          for(const k of names)ops.push([k,store(k).getAllKeys(),store(k).getAll()]);
          function finish(f){
            try{result=f()}catch(e){failure=e;tx.abort()}
          }
          ops.at(-1)[2].onsuccess=()=>finish(()=>{
            const map=new Map(),meta={state:null,touched:{}};
            for(const [name,keys,values] of ops){
              keys.result.forEach((id,i)=>{
                if(name==='authors'){
                  if(id===replica)meta.state=values.result[i];
                  else if(typeof id==='string'&&id.startsWith(intent)&&Archive.roomId(id.slice(intent.length)))meta.touched[id.slice(intent.length)]=values.result[i];
                  else check(id===marker&&typeof values.result[i]==='string','storage');
                  return;
                }
                check(Archive.roomId(id),'storage');
                if(!map.has(id))map.set(id,{id,picks:[],edits:{}});
                map.get(id)[stores[name]]=values.result[i];
              });
            }
            const rooms=[...map.values()];
            check(rooms.every(r=>r.book),'storage');
            const settings=readSettings();
            return work({rooms,settings},store,meta);
          });
        });
      }finally{db.close()}
    }
    function undo(committed){
      const raw=get(journal);if(raw==null)return;
      const {token,changes}=JSON.parse(raw);
      check(typeof token==='string'&&Array.isArray(changes),'recover');
      // Refuse to overwrite a third value from a different installation.
      for(const [key,old,next] of changes){
        check((Archive.allowed.test(key)||key===epoch)&&typeof next==='string'&&(old==null||typeof old==='string'),'recover');
        const now=get(key);check(now===old||now===next,'recover');
      }
      for(const [key,old,next] of changes){
        const value=committed===token?next:old;
        if(get(key)!==value)put(key,value);
      }
      put(journal,null);
    }
    async function recover(){
      try{
        await transaction('readwrite',undo);
        generation=get(epoch);disabled=false;
      }catch{disabled=true;throw Error('archive-recover')}
    }
    function boot(ready){
      if(trial)return ready();
      try{
        generation=get(epoch);
        if(get(journal)==null)return ready();
        recover().then(ready,()=>{disabled=true;ready()});
      }catch{disabled=true;ready()}
    }
    function available(s){
      check(!trial,'trial');
      check(!disabled,'recover');
      current();
      check(s&&s===session&&s.id===room()&&!s.testing&&!s.loading&&!s.writing&&!s.savingBook&&!run?.busy&&!s.stale,'busy');
      check(s.settingsOK&&s.loaded,'storage');
    }
    async function snapshot(s,exchange=false){
      available(s);
      const {raw,meta}=await transaction('readonly',(data,store,meta)=>({raw:JSON.stringify(data),meta}));
      check(raw.length<=Archive.limit,'size');
      const data=JSON.parse(raw);
      // A pre-index library can be projected for export without updating IDB.
      for(const r of data.rooms)if(!r.catalog){
        const p=data.settings[gmKey],list=commands([...p.common,...(p.rooms[r.id]||[])].join('\n')).sort((a,b)=>b.length-a.length);
        try{
          const indexed=await indexBook({id:r.id,book:r.book,edits:r.edits},r.book,list,r.position);
          r.catalog=indexed.catalog;r.edits=indexed.edits;r.position=indexed.position;
        }catch(e){if(!exchange)throw e}
      }
      available(s);
      return {raw,data,meta};
    }
    async function prepare(s,file){
      available(s);
      check(file&&Number.isFinite(file.size)&&file.size<=Archive.limit,'size');
      const checked=await Archive.decode(await file.text()),{body}=checked;
      const {raw,data}=await snapshot(s);
      const plan=await Archive.plan(data,body.data,checked);
      const changes=Object.entries(plan.settings).filter(([k,v])=>JSON.stringify(data.settings[k])!==JSON.stringify(v));
      return {s,raw,updates:plan.updates,changes,stats:plan.stats,verified:plan.verified,summary:body.summary,date:body.createdAt};
    }
    async function apply(plan,stillHere){
      const {s,raw,updates,changes}=plan;
      available(s);
      const token=Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-');
      let started=false;
      try{
        await transaction('readwrite',(data,store,meta)=>{
          available(s);
          check(stillHere()&&JSON.stringify(data)===raw,'changed');
          if(plan.replica){
            check(JSON.stringify(meta)===plan.baseline,'changed');
            const authors=store('authors');
            if(JSON.stringify(meta.state)!==JSON.stringify(plan.replica))authors.put(plan.replica,replica);
            for(const id of plan.consumed)authors.delete(intent+id);
          }
          if(!updates.length&&!changes.length)return;
          const writes=changes.map(([k,v])=>[k,get(k),JSON.stringify(v)]);
          writes.push([epoch,generation,token]);
          started=true;
          put(journal,JSON.stringify({token,changes:writes}));
          for(const [k,old,next] of writes){
            check(get(k)===old,'changed');
            put(k,next);
          }
          for(const r of updates)for(const [k,field] of Object.entries(stores)){
            if(r[field]!==undefined)store(k).put(r[field],r.id);
          }
          for(const [key,,next] of writes)check(get(key)===next,'changed');
          store('authors').put(token,marker);
        });
      }catch(err){
        if(started)await recover();
        throw err;
      }
      if(started){
        // Read the token under the very same store lock before clearing the undo log.
        await recover();
      }
      return started;
    }
    // The future transport supplies a verified account binding. No global API,
    // message listener, service endpoint, or automatic enrollment.
    async function exchange(account,operation,arg){
      const s=session;
      available(s);
      if(s.positionSave)await s.positionSave;
      const {raw,data,meta}=await snapshot(s,true);
      const baseline=JSON.stringify(meta);
      const {state,updates,changes,result}=await Exchange.run(data,meta.state,meta.touched,account,operation,arg);
      const consumed=result.ownership.rooms.filter(r=>r.status==='matched'&&meta.touched[r.id]).map(r=>r.id);
      const changed=await apply({s,raw,updates,changes,replica:state,baseline,consumed},()=>session===s);
      if(changed&&s===session){
        s.restored=true;s.dirty=false;
        reset();await session.ready;
      }
      return {...result,changed};
    }
    return {save,current,boot,apply,prepare,snapshot,available,note,exchange,get blocked(){return disabled}};
  })();


  // Legacy settings are copied only on explicit import. The diary DB is never opened here.
  function migrationPlan(data){
    const allowed=/^crackHistory\.(?:preferences\.v1|titles\.v1\.[a-f\d]{24}|cast\.v1\.[a-z\d]+\.(?:info|main|sub|[a-f\d]{24}\.guide))$/i;
    const record=v=>v&&typeof v==='object'&&!Array.isArray(v);
    const list=v=>Array.isArray(v)&&v.every(t=>typeof t==='string');
    const validSettings=v=>record(v)&&v.schema===1&&list(v.common)&&record(v.rooms)&&
      Object.entries(v.rooms).every(([id,a])=>/^[a-f\d]{24}$/i.test(id)&&list(a))&&
      (v.preferences==null||record(v.preferences)&&(v.preferences.fontSize==null||Number.isFinite(v.preferences.fontSize)));
    const plan=new Map(),seen=new Set();
    if(data?.format!=='moabom-transfer-1'||!Array.isArray(data.items))throw Error();
    for(const row of data.items){
      if(!Array.isArray(row)||row.length!==2)throw Error();
      const [k,raw]=row;
      if(typeof k!=='string'||!allowed.test(k)||seen.has(k)||typeof raw!=='string')throw Error();
      seen.add(k);
      const incoming=JSON.parse(raw),prior=GM_getValue(k,null);
      if(!record(incoming))throw Error();
      const old=prior==null?null:JSON.parse(prior);
      let value=raw;
      if(k===gmKey){
        if(!validSettings(incoming)||prior!=null&&!validSettings(old))throw Error();
        if(old){
          const union=(a,b)=>[...new Set([...a,...b])];
          const rooms={...old.rooms};
          for(const [id,keys] of Object.entries(incoming.rooms))rooms[id]=union(rooms[id]||[],keys);
          value=JSON.stringify({...old,common:union(old.common,incoming.common),rooms,
            preferences:{...incoming.preferences,...old.preferences}});
        }
      }else if(k.startsWith('crackHistory.titles.')){
        if(!Object.entries(incoming).every(([id,t])=>id.startsWith('[')&&typeof t==='string')||prior!=null&&!record(old))throw Error();
        value=JSON.stringify({...incoming,...old});
      }else{
        if(!list(incoming.blocks)||!Number.isFinite(incoming.time)||!['ok','partial','failed'].includes(incoming.state))throw Error();
        if(prior!=null&&(!record(old)||old.state==='ok'||old.blocks?.length||incoming.state!=='ok'))continue;
      }
      if(prior!==value)plan.set(k,{prior,value});
    }
    if(!seen.has(gmKey))throw Error();
    return plan;
  }
  btn('transferOpen').onclick=()=>btn('transferFile').click();
  btn('transferFile').onchange=async function(){
    const note=btn('transferNote'),file=this.files?.[0];
    this.value='';
    if(!file)return;
    let saved=0;
    try{
      const plan=migrationPlan(JSON.parse(await file.text()));
      if(!plan.size){note.textContent='이미 반영됐거나 추가할 설정이 없습니다.';return}
      if(run?.busy||session?.writing){note.textContent='작업이 끝난 뒤 다시 선택하세요.';return}
      if(!confirm('이전 설정 '+plan.size+'묶음을 추가할까요? 현재 제목과 설정을 우선합니다. 완료 후 새로고침하세요.'))return;
      for(const [k,{prior,value}] of plan){
        if(GM_getValue(k,null)!==prior)throw Error();
        Vault.save(k,value);
        if(GM_getValue(k,null)!==value)throw Error();
        saved++;
      }
      note.textContent='이전 완료 · '+saved+'묶음. 지금 페이지를 새로고침하세요.';
    }catch{note.textContent='이전 중단 · 반영 확인 '+saved+'묶음. 파일과 저장 공간을 확인한 뒤 다시 시도하세요.'}
  };

  function settings(save=false) {
    const note=btn('saved');
    note.textContent='';
    try {
      let raw=GM_getValue(gmKey,'');
      if(!raw) {
        const legacy=JSON.parse(localStorage.getItem(storageKey)||'{}');
        const migrated={schema:1,common:[],rooms:{},preferences:{}};
        for(const [key,value] of Object.entries(legacy)) {
          if(!Array.isArray(value)) continue;
          const list=value.filter(x=>typeof x==='string');
          if(key==='common') migrated.common=list;
          else if(/^[a-f\d]{24}$/i.test(key)) migrated.rooms[key]=list;
        }
        raw=JSON.stringify(migrated);
        Vault.save(gmKey,raw);
      }
      const config=JSON.parse(raw);
      if(config.schema!==1 || !Array.isArray(config.common) || !config.rooms) throw Error();
      if(save) {
        const prior=[config.common,config.rooms[active]||[]];
        // A second open editor may be looking at an older list. Apply only
        // the additions and removals made relative to the lists shown here.
        function reconcile(input,i){
          const shown=session.commandBase?.[i],now=prior[i];
          if(!shown||!reader.open&&panel.hidden||JSON.stringify(shown)===JSON.stringify(now))return input;
          return [...new Set([...input.filter(x=>!shown.includes(x)||now.includes(x)),
            ...now.filter(x=>!shown.includes(x))])];
        }
        config.common=reconcile(commands(btn('common').value),0);
        config.rooms[active]=reconcile(commands(btn('local').value),1);
        // An explicit shortcut removal must survive a later import of an older file.
        for(const [i,k] of ['common',active].entries()){
          const next=i?config.rooms[k]:config.common;
          const removed=[...new Set([...(config.removed?.[k]||[]),...prior[i]])].filter(x=>!next.includes(x));
          if(removed.length)(config.removed??={})[k]=removed;
          else if(config.removed)delete config.removed[k];
        }
        const encoded=JSON.stringify(config);
        Vault.save(gmKey,encoded);
        if(GM_getValue(gmKey,'')!==encoded) throw Error();
      }
      session.commandBase=[config.common,config.rooms[active]||[]];
      session.removedCommands=new Set([...(config.removed?.common||[]),...(config.removed?.[active]||[])].map(slashName));
      btn('common').value=config.common.join('\n');
      btn('local').value=(config.rooms[active]||[]).join('\n');
      session.settingsOK=true;
      session.fontSize=config.preferences?.fontSize;
      if(save) note.textContent='저장 완료';
    } catch {
      session.settingsOK=false;
      note.textContent='설정 저장소 오류 · 이번 탭에만 적용';
    }
    keys=commands(btn('common').value+'\n'+btn('local').value).sort((a,b)=>b.length-a.length);
  }
  function storageError(e) {
    if(e?.name==='QuotaExceededError') return '저장 공간 부족';
    if(e?.message==='analysis')return '일기 분리 오류로 저장을 보류했습니다.';
    if(e?.message==='stale') return '다른 탭에서 갱신됨 · 새로고침해 주세요';
    if(e?.message==='blocked') return '다른 크랙 탭을 닫고 새로고침해 주세요';
    if(e?.message==='schema') return '저장 형식 확인 필요';
    return '브라우저 저장소 권한과 여유 공간을 확인하세요';
  }
  function filterSaved(s) {
    s.visible=[];
    s.checks=[];
    s.excluded=0;
    s.deleted=0;
    s.unlinked=0;
    s.importedCommands=importedCommands(s);
    for(const e of s.book?.entries||[]) {
      if(e.state==='deleted') {s.deleted++;continue;}
      if(!s.importedCommands.has(e.request.id)&&!e.inputs.some(f=>detect(f.text,keys,f.shortcut))){s.excluded++;continue}
      if(e.response) s.visible.push(e);
      else {
        s.unlinked++;
        if(e.link?.provisional && e.firstOptions?.length) s.checks.push({...e,response:e.firstOptions[0]});
      }
    }
    s.visible.sort((a,b)=>a.request.number-b.request.number);
  }
  function canRefresh(s){
    return !!(keys.length||s.importedCommands?.size);
  }
  function savedUnits(s){
    return [...s.visible,...(s.checks||[])].sort((a,b)=>a.request.number-b.request.number)
      .flatMap(e=>readingUnits(e,undefined,s.importedCommands?.get(e.request.id)));
  }
  // 표시 단위와 원본 데이터를 분리한다. 이후 한 응답에서 여러 항목을 반환할 수 있다.
  function readingUnits(entry,override,fallback) {
    const {request,response}=entry;
    const hit=entry.inputs.map(f=>detect(f.text,keys,f.shortcut)).find(Boolean);
    const key=typeof override==='string'?override:hit?.key||(typeof fallback==='string'&&fallback)||'요청';
    const prompt=request.text.replace(token,' ').replace(/\s+/g,' ').trim();
    const short=prompt.startsWith(slashName(key)) ? prompt.slice(slashName(key).length).replace(/^[\s:：]+/,'') : prompt;
    const label=short && short.length<=64 ? short : key.replace(/^\//,'')+' · 요청 #'+request.number;
    const link=entry.link;
    const data=readingData(entry,key);
    const flag=link && summarizeLink(link)!=='단일 응답'?summarizeLink(link):'';
    return [{id:request.id,sourceId:response.id,source:entry,key,label,flag,
      ...data,preview:(data.analysis.body??data.body).slice(0,260).replace(/\s+/g,' ').trim()}];
  }
  const reader=btn('reader'),page=btn('rPage'),entries=btn('rEntries');
  const narrow=window.matchMedia?.('(max-width:700px)')||{matches:false};
  const icons={
    rMenu:'M3 4h18v16H3z M10 4v16',rSync:'M20 10a8 8 0 1 0 0 5 M20 4v6h-6',
    rManage:'M4 7h5m4 0h7M4 17h9m4 0h3 M9 4v6h4V4z M13 14v6h4v-6z',
    rExit:'M6 6l12 12M18 6 6 18',rPrev:'m15 5-7 7 7 7',rNext:'m9 5 7 7-7 7',
    rEmpty:'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14'
  };
  for(const [k,path] of Object.entries(icons)){
    btn(k).insertAdjacentHTML(k==='rNext'?'beforeend':'afterbegin','<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+path+'"/></svg>');
  }
  const launchText=line(btn('open'),'span','일기장');
  btn('open').prepend(btn('rEmpty').firstElementChild.cloneNode(true));
  function sizeReader(value,write=false){
    const n=Math.max(14,Math.min(26,Number(value)|| (narrow.matches?16:17)));
    session.fontSize=n;
    reader.style.setProperty('--font',n+'px');
    btn('rValue').textContent=n+' px';
    btn('rLess').disabled=n<=14;
    btn('rMore').disabled=n>=26;
    if(write) try {
      const config=JSON.parse(GM_getValue(gmKey,''));
      if(config.schema!==1) throw Error();
      config.preferences={...config.preferences,fontSize:value?n:null};
      Vault.save(gmKey,JSON.stringify(config));
    } catch {session.readError='글자 크기를 저장하지 못했습니다.';readerStatus();}
  }
  function popover(open){
    btn('rPopover').hidden=!open;
    btn('rSize').setAttribute('aria-expanded',String(open));
  }
  function fold(folded){
    const old=session?.position?.fraction;
    reader.classList.toggle('fold',folded);
    btn('rMenu').setAttribute('aria-expanded',String(!folded));
    if(page.clientHeight&&!v5Visible()&&old!=null) page.scrollTop=old*Math.max(0,page.scrollHeight-page.clientHeight);
    if(!folded) revealRow();
  }
  function revealRow(){
    const row=entries.querySelector('[aria-current=true]');
    if(!row || !entries.clientHeight) return;
    const diff=row.getBoundingClientRect().top-entries.getBoundingClientRect().top;
    if(diff<0 || diff+row.offsetHeight>entries.clientHeight)
      entries.scrollTop+=diff-(entries.clientHeight-row.offsetHeight)/2;
  }
  function ratio(){
    const max=page.scrollHeight-page.clientHeight;
    return max>0 ? Math.min(1,Math.max(0,page.scrollTop/max)) : 0;
  }
  function remember(s){
    clearTimeout(s.timer);
    if(s.restored||s.testing||!s.dirty || !s.position || !s.loaded || (s.resume?.uid&&!s.readyList)) return;
    s.dirty=false;
    const position={...(s.resume||s.position)};
    const revision=s.book?.revision;
    if(trial){trial.store.position=position;return}
    s.positionSave=openLibrary().then(db=>new Promise((resolve,reject)=>{
      try{
        const tx=db.transaction(['rooms','reading'],'readwrite');
        tx.oncomplete=()=>{s.positionFailed=false;resolve()};
        tx.onabort=()=>reject(tx.error);
        const req=tx.objectStore('rooms').get(s.id);
        req.onsuccess=()=>{
          try{Vault.current();if(!s.restored&&req.result?.revision===revision)tx.objectStore('reading').put(position,s.id)}
          catch{tx.abort()}
        };
      } finally {db.close();}
    })).catch(()=>{s.positionFailed=true;positionFailure(s)});
  }
  function positionFailure(s){
    if(s!==session) return;
    s.readError='읽던 위치를 저장하지 못했습니다.';
    readerStatus();
  }
  function track(){
    const s=session,item=s.units?.[s.index];
    if(s.testing||docking||shelf.normal()||shelf.inspecting()||v5Visible() || !reader.open || !item || !page.clientHeight) return;
    const fraction=ratio();
    btn('rFill').style.width=(100*fraction)+'%';
    s.position={id:item.id,sourceId:item.sourceId,uid:item.uid,fraction,anchor:anchorAt(item)};
    s.dirty=true;
    clearTimeout(s.timer);
    s.timer=setTimeout(()=>remember(s),400);
  }
  function proofLabel(edge) {
    const names={parent:'메시지 참조',parentTurn:'부모 턴',continuationOf:'이어쓰기 참조'};
    const reasons=edge.proof.map(k=>names[k]||k);
    if(!reasons.length) reasons.push('직접 참조 없음');
    if(edge.sameGroup) reasons.push('같은 묶음');
    if(edge.sameTurn) reasons.push('같은 턴');
    if(edge.repeat) reasons.push('반복 문구');
    if(edge.displayLabel) reasons.push('INFO·TEXT');
    return reasons.join(' · ');
  }
  function inspectPart(parent,p,label) {
    const details=line(parent,'details','');
    line(details,'summary',label+' #'+p.number+' · 원문과 ID');
    const info={id:p.id,turn:p.turn,branch:p.branch,group:p.group,
      ...Object.fromEntries(['parentMessageId','replyToMessageId','parentTurnId','continuationOf']
        .filter(k=>p.raw?.[k]!=null).map(k=>[k,p.raw[k]]))};
    line(details,'div',Object.entries(info).filter(([,v])=>v!==''&&v!=null)
      .map(([k,v])=>k+'  '+v).join('\n')).className='linkIds';
    line(details,'div',p.text).className='linkOriginal';
    return details;
  }
  function seamLabel(s) {
    const why={'repeated-prefix':'반복 문구 제거','existing-break':'기존 줄바꿈 유지',
      'existing-space':'기존 공백 유지',decoration:'꾸밈선 보존',structure:'문서 구조 보존',
      code:'코드 영역 보존',paragraph:'문단 구분',punctuation:'문장 부호 붙임',
      word:'이어 붙임',space:'한 칸 띄움','possible-label':'표기 여부 불명확',
      'possible-repeat':'반복 여부 불명확',unclear:'띄어쓰기 불명확'};
    return (s.label?s.label+' 표기 제외 · ':'')+(why[s.reason]||s.reason)+(s.review?' · 확인 필요':'');
  }
  function paintParts(node,link,view,marks) {
    node.replaceChildren();
    let offset=0;
    for(const [i,p] of link.parts.entries()){
      const range=view?.spans[i];
      const sep=range?view.text.slice(offset,range.start):i?'\n':'';
      if(sep) node.append(document.createTextNode(sep));
      const value=range?view.text.slice(range.start,range.end):p.text;
      const span=line(node,'span',value);
      marks.set(p.id,span);
      if(range) offset=range.end;
    }
  }


  const authorKinds={shared:'공통 비교 표제',title:'제목·표제',author:'작성자 표기',signature:'서명',description:'소유·작성 설명',
    request:'요청',speaker:'대화 화자',status:'상태창'};
  const authorReasons={
    bylineFirst:'일기 안의 명시된 작성자 표기를 우선했습니다. 요청의 다른 표기는 같은 인물로 등록하지 않았습니다.',
    codeFirst:'표제의 성명과 콜사인을 우선했습니다. 요청의 별칭과 콜사인의 관계는 확인되지 않았습니다.',
    spellingPending:'요청과 일기에 쓰인 언어가 다릅니다. 같은 인물인지 확인해 주세요.',
    timeline:'공통 표제와 단일 인물 요청이 일치해 두 시점에 같은 작성자를 제안합니다.',
    unitOverTypo:'개별 일기의 이름을 우선했어요. 다른 편이나 작품 자료에도 같은 이름이 있습니다.',
    outerTitle:'바깥 표제를 우선했어요. 안쪽 별칭은 미확인입니다.',
    noEvidence:'이 편에서 작성자를 뒷받침할 표기를 찾지 못했습니다.',
    requestScope:'요청 대상이 여럿이거나 이 편과의 대응이 불분명합니다. 순서로 배정하지 않았습니다.',
    requestOnly:'요청에서만 이름을 찾았습니다. 본문의 작성자를 확인해 주세요.',
    ambiguousOrPersona:'동명이인·별칭 충돌 또는 사용자 이름과 겹치는 표기가 있습니다.',
    conflict:'일기 안의 작성자 근거가 서로 다릅니다.',
    possibleTypo:'요청 이름과 일기 표기가 한 글자 다릅니다. 오타 가능성이 있어 별칭으로 합치지 않았습니다.',
    requestConflict:'요청 대상과 일기에 명시된 이름이 다릅니다.',
    requestSetMismatch:'일기의 이름이 요청한 인물 목록에 없습니다.',
    joint:'한 편 안에 여러 작성자가 함께 표시되어 있습니다.',
    direct:'개별 일기의 표기에서 작성자 후보를 찾았습니다.'
  };
  const writerSource={directory:'인물 관리',personal:'직접 지정',auto:'자동 판별',same:'같은 조건',alias:'별명 연결',hold:'적용 보류'};
  function authorDecision(state,e){
    return state?.byId?.get(AuthorAdapter.diaryId(e));
  }
  function authorLabel(state,d){
    const result=d&&state?.cards?.find(c=>c.piece&&AuthorAdapter.diaryId(c.piece)===d.id)?.classification;
    if(result&&result.source!=='auto')return writerSource[result.source]+' · '+result.group;
    if(state?.failed)return '판별 보류';
    if(!d)return state?.byId?'판별 자료 없음':'분석 중…';
    return (d.state==='suggested'?'제안':d.state==='review'?'확인 필요':'미분류')+
      (d.names.length?' · '+d.names.join(' · '):'');
  }
  function paintAuthors(state,e,node){
    if(!node)return;
    const open=node.open;
    node.replaceChildren();
    const d=authorDecision(state,e);
    node.className='byline '+(d?.state||'unknown');
    line(node,'summary','작성자 '+authorLabel(state,d));
    node.open=open;
    if(!d)return;
    line(node,'div','자동 판정 · '+authorLabel({},d));
    if(state.scope)line(node,'small',state.scope);
    const blocked=d.identityNote==='blocked';
    line(node,'p',blocked?'동일 인물 연결 보류 · 동명이인, 별칭 충돌 또는 인물 구분 근거를 확인하세요.':
      d.reason==='identitySupported'?'일기와 요청의 다른 이름을 이 방의 근거로 연결했습니다.':authorReasons[d.reason]||d.reason);
    const status=session.authors?.identityStatus;
    if(status==='fallback'||status==='skipped')line(node,'small',status==='fallback'?'동일 인물 분석 오류로 기존 판정을 표시합니다.':'방 정보가 불확실해 동일 인물 분석을 생략했습니다.');
    const reasons=d.identity?.reasons||(Array.isArray(d.identityNote)?d.identityNote:[]);
    if(reasons.length){
      const labels={profileBilingual:'작품 한영 병기',headingBilingual:'표제 한영 병기',dialogueBilingual:'대화 한영 병기',castCodePair:'명단 코드명 병기',matchingCode:'코드명 일치',castAlias:'명단 별칭',castCode:'작품 코드명',castForm:'명단 이름',short:'축약형',uniqueInitial:'고유 이니셜',omittedMiddle:'중간 이름 생략',middle:'중간 이름',middleVariant:'중간 이름 변형',castMiddle:'명단 중간 이름',castShort:'명단 약칭',roomShort:'방 안의 약칭',callsign:'콜사인',profileCode:'작품 콜사인',headingCode:'표제 콜사인',headingLabel:'표제 병기',dialogueLabel:'대화 병기',profileLabel:'작품 병기',scopedCode:'방 안의 코드명',aliasChain:'별칭 연결',uniqueProfileGiven:'작품 내 고유 이름',shortAndFull:'약칭과 전체 이름',repeatedPhonetic:'반복된 발음 대응',sharedPart:'일부 이름 일치',parallelAlias:'별칭 병기',possibleTypo:'오타 가능성',shortForm:'약칭 가능성',phonetic:'발음 유사',repeat:'반복 등장',singleRequest:'단일 요청',noEvidence:'추가 근거 없음',separateCast:'서로 다른 명단 인물',separateActors:'별도 인물 표기',persona:'사용자 페르소나',ambiguous:'모호한 이름',multipleOwners:'여러 인물과 일치',castCollision:'명단 충돌',groupConflict:'이름 그룹 충돌',different:'다른 인물',noLink:'연결 근거 없음'};
      line(node,'div',(d.identityChanged?'동일 인물 연결 → '+d.names.join(', '):'동일 인물 연결 보류')+' · '+reasons.map(r=>labels[r]||r).join(' / '));
    }
    if(d.evidence.some(v=>v.choices.some(c=>c.via==='pairedTitles')))line(node,'small','이 방의 반복 요청과 표제에 따른 추정입니다. 별칭으로 저장하지 않습니다.');
    const card=session.authors?.cards?.find(c=>c.piece&&AuthorAdapter.diaryId(c.piece)===d.id);
    const prior=state.changes?.get(card?.uid);
    if(prior)line(node,'small','갱신 전 · '+authorLabel({},prior));
    const check=d.callCheck||d.evidence.flatMap(v=>v.choices).find(c=>c.ownerReason||c.reason==='persona');
    if(check){
      const why=check.ownerReason||check.reason;
      const message={sameProfile:'여러 표기가 같은 작품 인물로 확인됨',multipleOwners:'같은 호출명에 여러 인물 표기',
        headingCode:'표제의 호출명과 성명이 일치',persona:'사용자 이름과 겹침',ambiguous:'작품 명단 또는 별칭이 모호함',
        separateActors:'같은 대화에서 서로 다른 인물로 등장',separateCast:'작품 명단에서 별개 인물',unmatched:'호출명 소유자를 확인하지 못함'};
      line(node,'small','이름 연결 · '+(message[why]||why));
    }
    if(card?.classification){const v=card.classification;line(node,'div','최종 · '+v.group+' · '+writerSource[v.source]+(v.rule?' #'+v.rule:'')+(v.hold?' · '+v.hold:''))}
    if(card?.list)line(node,'small','목록 분류 · '+card.classification.group+' / '+card.list.title+' · '+d.state+' / '+d.reason);
    if(d.callSign)line(node,'div','표제 콜사인 · '+d.callSign);
    if(d.check)line(node,'div','오타 의심 표기 · '+d.check);
    if(d.unverifiedLabel)line(node,'div','이 편의 미확인 표기 · '+d.unverifiedLabel+' (별칭으로 저장하지 않음)');
    if(run&&run!==session.authorRun)line(node,'small','최근 조회는 아직 반영되지 않았습니다. 마지막 저장본 기준입니다.');
    for(const v of d.evidence){
      const via={omittedMiddle:'작품 성명에서 중간 이름 생략',pairedTitles:'반복된 요청·영문 표제 추정',roomShort:'이 방의 전체 이름',quotedNick:'별명 병기',short:'축약·이니셜',middle:'가운데 이름',explicitAlias:'명시된 병기',callsign:'코드명',castShort:'작품 명단의 약칭'};
      const names=v.choices.map(c=>c.reason==='persona'?c.raw+' (사용자)':c.reason?c.raw+' (검토 필요)':
        c.name!==c.raw?c.raw+' → '+c.name+' ('+(via[c.via]||'명단 대조')+')':c.name);
      line(node,'div',authorKinds[v.kind]+(v.origin==='rawUnit'?' · 정리 전 원문':'')+' · '+names.join(', '));
    }
    for(const c of d.context)if(c.sources.length)
      line(node,'small',c.name+' · '+c.sources.map(k=>authorKinds[k]).join(' / ')+'에서도 등장');
    line(node,'small',state.scope+' · 작품 표기 '+state.castCount+'개'+(state.persona.length?' · 사용자 표기 제외 '+state.persona.length+'개':''));
    line(node,'small','요청 #'+e.origin.requestNumber+' · '+e.origin.requestText);
    const input=state.inputById.get(d.id);
    const info=line(node,'details','');
    line(info,'summary','판별 입력 확인 · 이 방 '+state.entries.length+'편 / 작품 자료 '+state.sourceCount+'건');
    if(input.fence)line(info,'small','연결된 표제 · '+input.fence);
    if(!input.rawUnit)line(info,'small','원문 위치 미확인 · 정리된 입력만 사용');
    info.ontoggle=()=>{
      if(!info.open||info.dataset.loaded)return;
      info.dataset.loaded='1';
      const trace=DiaryAuthors.trace({'편별 원문':{text:input.rawUnit},'분리 및 표제':{text:e.body,fence:input.fence},'정리 본문':{text:input.text},'판별 입력':input});
      for(const t of trace)line(info,'small',t.stage+' · '+t.chars+'자 / 표제 '+t.labels+'행 / 근거 '+Object.values(t.evidenceByType).reduce((a,b)=>a+b,0)+'건');
    };
  }
  function showObserved(){
    const target=btn('byObserved'),s=session.authors;
    target.replaceChildren();
    if(!s?.byId){line(target,'p',s?.failed?'작성자 분석 보류':'일기와 대화 자료를 준비 중입니다.');return}
    const list=line(target,'details','');
    line(list,'summary','대화·일기에서 관측한 표기 '+s.candidates.length+'개');
    line(list,'p',s.scope+' · 아래 숫자는 서로 다른 근거 수입니다. 화자·상태창만으로 작성자를 정하지 않습니다.');
    for(const c of s.candidates)
      line(list,'div',c.name+(c.canonical?' → '+c.canonical:'')+' · '+c.sources.map(k=>authorKinds[k]).join(', ')+' · '+c.count+'건'+(c.review?' · 확인 필요':''));
    line(list,'p','제외한 사용자 표기 · '+(s.persona.join(' / ')||'없음'));
  }
  function repaintAuthors(){
    const s=session.authors;
    if(btn('castPanel').open)showObserved();
    const holder=btn('rStructure').querySelector('.dSplit');
    if(holder?.updateAuthor)holder.updateAuthor(s);
  }
  // Compare by persistent piece ID. The previous automatic decision is used
  // only to explain changes, never as an input to a new judgement.
  function authorSnapshot(a){
    if(!a?.byId||a.failed)return null;
    const byUid=new Map();
    for(const c of a.cards)if(c.uid&&c.piece){
      const d=authorDecision(a,c.piece);
      if(d)byUid.set(c.uid,{state:d.state,names:d.names,reason:d.reason});
    }
    return byUid;
  }
  function authorChanges(a,previous){
    const changes=new Map();
    if(previous)for(const c of a.cards)if(c.uid&&c.piece){
      const was=previous.get(c.uid),now=authorDecision(a,c.piece);
      if(was&&now&&(was.state!==now.state||JSON.stringify(was.names)!==JSON.stringify(now.names)))
        changes.set(c.uid,was);
    }
    return changes;
  }
  function analyzeAuthors(s){
    if(session!==s||!s.authors?.ctx)return;
    const a=s.authors;
    try{
      const result=analyzeRoomAuthors(s.id,a.entries,a.ctx,s.cast,s.extraPersona,s.castSources);
      Object.assign(a,result,{byId:new Map(result.decisions.map(d=>[d.id,d])),failed:false});
      if(s.comparison?.book===s.book&&s.book){
        a.changes=authorChanges(a,s.comparison.previous);
        if(s.notice?.startsWith(s.comparison.notice))
          s.notice=s.comparison.notice+(a.changes.size?' · 작성자 제안 변경 '+a.changes.size+'편':'');
      }
    }catch{a.failed=true;a.byId=null}
    commitList(s);
    repaintAuthors();
  }
  function scheduleAuthors(s){
    if(s!==session||!s.units||s.loading)return;
    // Read only a successfully committed history. A failed refresh never mixes with the old book.
    const history=s.authorRun;
    const current=s.authors;
    if(current?.units===s.units&&current.history===history)return;
    const state=s.authors={units:s.units,history,entries:[],cards:[],origins:new Map()};
    let cursor=0;
    const localKeys=keys.slice();
    function step(){
      if(session!==s||s.authors!==state||room()!==s.id)return;
      const start=Date.now();
      try{
        while(cursor<state.units.length){
          const item=state.units[cursor++];
          const cached=restored(item,s.catalog?.groups[responseKey(item.source)]);
          const split=cached?.split||DiarySplit.inspect(item,DiaryV5Bridge.observe(item));
          const cards=cached?.cards||BookList.prepare(item,split);
          if(!cached)for(const c of cards)c.uid=s.catalog?.groups[responseKey(item.source)]?.rows.find(r=>r.legacy===c.uid)?.uid;
          state.origins.set(item,cached?'stored':'reader');
          state.cards.push(...cards);
          state.entries.push(...AuthorAdapter.units(item,split,localKeys));
          if(Date.now()-start>12&&cursor<state.units.length){setTimeout(step,12);return}
        }
        state.inputById=new Map(state.entries.map(e=>[e.id,e]));
        state.ctx=AuthorEvidence.restore(s.book,localKeys);
        const coverage=state.ctx.coverage;
        state.scope=state.ctx.mixed?'계정 정보 혼재 · 대화 근거 제외':!coverage?
          '저장된 일기와 요청 기준 · 갱신하면 대화 반영':
          (history?.d?.partial?'최근 조회 구간 대화 반영 · ':history?'현재 방 대화 반영 · ':'저장된 일기와 대화 근거 · ')+
          coverage.range.join('~')+'번 · 근거 '+coverage.observations+'건'+(coverage.complete?'':' · 일부 구간');
        analyzeAuthors(s);
      }catch{state.failed=true;repaintAuthors();btn("listLabel").textContent="분리 보류 · 응답별 표시";shelf.changed()}
    }
    setTimeout(step,25);
  }
  btn('byApply').onclick=()=>{
    if(!session||session.id!==room())return;
    session.extraPersona=commands(btn('byPersona').value.replace(/[,，]/g,'\n'));
    analyzeAuthors(session);
  };


  function showSplit(root,item,comparison){
    const result=DiarySplit.inspect(item,comparison);
    const {entries,excluded,notes}=result;
    const source=item.source,parts=source.link?.parts?.length?source.link.parts:[source.response];
    const el=(p,tag,cl,t='')=>{const n=line(p,tag,t);n.className=cl;return n};
    const action=(p,label,fn,cl='')=>{
      const n=el(p,'button',cl,label);n.type='button';n.onclick=fn;return n;
    };
    root.replaceChildren();
    if(!entries.length){
      el(root,'p','dWarn',result.state==='unclassified'?'일기 본문을 확인하지 못해 분리를 보류했습니다.':'원문 위치를 확인하지 못해 분리를 보류했습니다.');
      el(root,'div','dProse',item.original);return;
    }
    const wrap=el(root,'div','dSplit');
    const head=el(wrap,'div','dHead');
    el(head,'strong','',entries.length+'편'+(notes.length?' · 확인 필요':''));
    el(head,'span','','요청 #'+source.request.number+'  /  응답 '+parts.map(p=>'#'+p.number).join(' · '));
    if(notes.length)el(wrap,'div','dWarn',notes.join(' '));
    const layout=el(wrap,'div','dGrid'),rail=el(layout,'div','dRail');
    const content=el(layout,'div','dContent');
    const tools=el(content,'div','dTabs'),authorBox=el(content,'details','byline'),facts=el(content,'div','dFacts');
    const article=el(content,'div','dArticle');article.tabIndex=0;
    const press=(b,on)=>b.setAttribute('aria-pressed',String(on));
    const range=(r)=>'#'+r.number+' ['+r.start+', '+r.end+')';
    const label=e=>e.order+'편 · '+e.firstLine+'–'+e.lastLine+'행';
    const significant=excluded.filter(r=>parts[r.index].text.slice(r.start,r.end).trim());
    let current=(item.piece?.order||1)-1,mode='entry';
    const buttons=entries.map((e,i)=>{
      const b=action(rail,'',()=>{current=i;if(mode==='outside')mode='entry';render()},'dPiece');
      el(b,'b','',label(e));
      el(b,'span','',e.body.trim().replace(/\s+/gu,' ').slice(0,65));
      return b;
    });
    const tags=buttons.map(b=>el(b,'small','byTag'));
    wrap.updateAuthor=state=>{
      tags.forEach((node,i)=>node.textContent=authorLabel(state,authorDecision(state,entries[i])));
      paintAuthors(state,entries[current],authorBox);
    };
    const tabs=['한 편 읽기','원문 대조','제외 구간 '+significant.length].map((title,i)=>{
      const name=['entry','compare','outside'][i];
      const b=action(tools,title,()=>{mode=name;render()});
      return [b,name];
    });
    function render(){
      const e=entries[current];
      wrap.updateAuthor(session.authors);
      buttons.forEach((b,i)=>press(b,i===current));
      tabs.forEach(([b,name])=>press(b,name===mode));
      facts.replaceChildren();article.replaceChildren();
      if(item.piece&&item.piece.order!==e.order){
        el(facts,'div','dWarn',e.order+'편을 대조 중입니다. 제목과 읽던 위치는 목록에서 선택한 '+item.piece.order+'편 기준입니다.');
      }
      const details=el(facts,'details','');
      el(details,'summary','',label(e)+' · 분리 근거와 원문 위치');
      el(details,'p','',e.why.join(' · '));
      const origin=el(details,'details','');
      el(origin,'summary','','요청 #'+e.origin.requestNumber+' → 응답 '+e.origin.parts.map(p=>'#'+p.number).join(' · ')+(e.origin.method?' · '+e.origin.method:''));
      el(origin,'div','dProse',e.origin.requestText);
      if(e.labels.length)el(details,'p','','문서 표지 · '+e.labels.join(' / '));
      el(details,'small','','분석 입력 ['+e.start+', '+e.end+') · 원문 '+e.sources.map(range).join(' / '));
      el(details,'small','','행은 분석 입력의 1번부터, 글자 위치는 UTF-16 기준으로 0부터 세며 끝 위치는 포함하지 않습니다.');
      let target;
      if(mode==='entry'){
        if(entries.length>1)el(article,'div','dEdge',e.order+'편 시작');
        el(article,'div','dProse',e.body);
        el(article,'div','dEdge',e.order+'편 끝');
      }else if(mode==='compare'){
        el(facts,'small','','초록은 선택한 편, 보라는 다른 편, 회색은 제외 구간입니다. 다른 편을 누르면 그 위치로 이동합니다.');
        for(const [i,p] of parts.entries()){
          el(article,'div','dOrigin','응답 원문 #'+p.number);
          const raw=el(article,'div','dProse dRaw');
          let cursor=0;
          for(const [j,x] of entries.entries()){
            const spans=x.sources.filter(r=>r.index===i);
            for(const r of spans){
              if(cursor<r.start)el(raw,'span','dOmit',p.text.slice(cursor,r.start));
              const mark=el(raw,'mark',current===j?'dChosen':'dOther',p.text.slice(r.start,r.end));
              mark.title=x.order+'편 · '+range(r);
              if(j===current)target??=mark;
              else mark.onclick=()=>{current=j;render()};
              cursor=r.end;
            }
          }
          if(cursor<p.text.length)el(raw,'span','dOmit',p.text.slice(cursor));
        }
      }else{
        el(article,'p','',significant.length?'본문 판별과 이음새 정리, 편별 분리에서 남겨 둔 원문입니다. 공백만 있는 구간은 원문 대조에서 확인하세요.':'공백 이외에 제외된 글이 없습니다.');
        if(result.removed.length)el(article,'p','dOrigin','추가 제외 사유 · '+result.removed.join(' / '));
        for(const r of significant){
          el(article,'div','dOrigin',range(r));
          el(article,'div','dProse dOutside',parts[r.index].text.slice(r.start,r.end));
        }
      }
      article.scrollTop=target?Math.max(0,target.getBoundingClientRect().top-article.getBoundingClientRect().top+article.scrollTop-42):0;
    }
    render();
  }

  // View state belongs to this developer session, never to the reading bookmark.
  let proofState;
  function showProof(host,item,view){
    if(!item.piece){
      host.textContent='목록 단위를 일기별로 바꾼 뒤 분리된 일기를 선택해 주세요.';
      return;
    }
    const data=DiaryTypeset.examine(item,view),body=item.piece.body;
    const ui=MoabomUI02,settings=shelf.readStyle();
    const state=proofState??={linked:true,shown:[true,true,true],width:0,active:0,places:new WeakMap()};
    let place=state.places.get(item.piece);
    if(!place){
      place={active:state.active,anchors:[],selected:-1};
      state.places.set(item.piece,place);
    }
    // Keep the chosen pane when paging through previously visited diaries on mobile.
    if(host.clientWidth<790)place.active=state.active;
    const names=['원문','구조 분석','조판 결과'];
    host.replaceChildren();
    const block=(parent,cls,text='')=>{
      const node=line(parent,'div',text);
      node.className=cls;
      return node;
    };
    function button(parent,label,fn){
      const b=line(parent,'button',label);
      b.type='button';b.onclick=fn;
      return b;
    }
    const pressed=(b,on)=>b.setAttribute('aria-pressed',String(on));
    const box=block(host,'proof'),bar=block(box,'pBar'),tabs=block(bar,'pTabs');
    const visibility=names.map((name,i)=>button(tabs,name,()=>{
      if(compact)place.active=i;
      else{
        if(state.shown[i]&&state.shown.filter(Boolean).length===1)return;
        state.shown[i]=!state.shown[i];
        if(!state.shown[place.active])place.active=state.shown.indexOf(true);
      }
      layout();
    }));
    const sync=button(bar,'',()=>{
      state.linked=!state.linked;
      updateSync();
      if(state.linked)align(place.active);
    });
    sync.className='pSync';
    function updateSync(){
      pressed(sync,state.linked);
      sync.textContent='스크롤 연결 '+(state.linked?'켬':'끔');
    }
    updateSync();
    const grid=block(box,'pGrid');
    const panes=names.map((name,i)=>{
      const node=block(grid,'pPane'),head=block(node,'pHead');
      line(head,'span',name);
      if(i===0)line(head,'small',data.length+'행');
      if(i===1)line(head,'small','개별 일기 · V5');
      const scroller=block(node,'pScroll');
      scroller.tabIndex=0;
      scroller.setAttribute('role','region');scroller.setAttribute('aria-label',name);
      const content=block(scroller,i===2?'prose':'pRows');
      return {node,head,scroller,content,nodes:[],expected:null};
    });
    const [original,analysis,result]=panes;
    const width=line(result.head,'select','');
    width.setAttribute('aria-label','조판 본문 너비');
    for(const [n,label] of [[0,'자동 맞춤'],[600,'PC 600px'],[350,'모바일 350px'],[280,'좁게 280px']])
      line(width,'option',label).value=n;
    width.value=state.width;
    width.onchange=()=>{state.width=+width.value;layout()};
    const actual=line(result.head,'small','');
    const indices=new Map(),colors=new Set(['장면','그림 조각','장면 문구','관계 기호','그림','그림 옆 글','부분 그림','카오모지','테두리','표 후보','장식 구역']);
    function numbered(pane,i,x){
      const row=block(pane.content,'pRow');
      row.dataset.at=x;
      const num=line(row,'span',String(i+1));
      num.className='pNum';
      pane.nodes.push(row);
      return row;
    }
    for(const [i,{r,local}] of data.entries()){
      indices.set(r.x,i);
      block(numbered(original,i,r.x),'pRaw',r.t);
      const tags=block(numbered(analysis,i,r.x),'pTags');
      for(const k of local.k.length?local.k:['일반 문자열']){
        const tag=line(tags,'span',k);
        tag.className=colors.has(k)?'pictureTag':/목록|마크다운|강조|체크|인용|코드|블록/.test(k)?'formatTag':'';
      }
    }
    // Use the actual reader renderer, preferences, shared CSS and width fitter.
    result.content.innerHTML=DiaryTypeset.render(item,body,'',ui.esc);
    result.nodes=Array.from(result.content.querySelectorAll('[data-at]')).sort((a,b)=>a.dataset.at-b.dataset.at);
    const peers=new Map();
    for(const node of result.nodes){
      const x=+node.dataset.at;
      if(!peers.has(x))peers.set(x,[]);
      peers.get(x).push(node);
    }
    ui.apply(result.scroller,settings);
    const info=block(box,'pInfo'),caption=block(info,'pCaption');
    const summary=line(caption,'span',''),clear=button(caption,'선택 해제',()=>choose(-1));
    const details=block(info,'pDetails');
    let compact=false,frame=0,stopped=false,down,selected=[],marked;
    function visible(p){return !p.node.hidden&&p.scroller.clientHeight>0}
    // Each list is sorted by piece offsets. Removed rows use the nearest
    // surviving line. Pixel interpolation is local to a single line.
    function locate(p,at){
      const a=p.nodes;
      let lo=0,hi=a.length;
      while(lo<hi){const m=(lo+hi)>>1;if(+a[m].dataset.at<at)lo=m+1;else hi=m}
      if(lo===a.length||lo&&at-a[lo-1].dataset.at<a[lo].dataset.at-at)lo--;
      return a[lo];
    }
    const top=node=>ui.rowTop(node,node.closest('.pScroll'))-12;
    function read(p){
      const y=p.scroller.scrollTop,a=p===result?ui.visual(p.content):p.nodes;
      let lo=0,hi=a.length;
      while(lo<hi){const m=(lo+hi)>>1;if(top(a[m])<=y+0.5)lo=m+1;else hi=m}
      const node=a[Math.max(0,lo-1)];
      const height=(p===result&&node.closest('.figure,.rGrid,.rScene,.passage')?node.offsetHeight:a[lo]?top(a[lo])-top(node):node.offsetHeight)||1;
      return {at:+node.dataset.at,from:node.dataset.from,part:Math.min(1,Math.max(0,(y-top(node))/height))};
    }
    function write(p,anchor){
      const exact=p===result&&anchor.from!=null&&peers.get(anchor.at)?.find(n=>n.dataset.from===anchor.from);
      const node=exact||locate(p,anchor.at),el=p.scroller;
      const height=node.nextElementSibling&&!node.closest('.figure,.rGrid,.rScene,.passage')?top(node.nextElementSibling)-top(node):node.offsetHeight;
      const inset=anchor.context?Math.min(90,el.clientHeight*.22):0;
      const y=Math.max(0,top(node)+(anchor.at===+node.dataset.at?anchor.part*height:0)-inset);
      // Permit alignment of a short column with the last rows of a tall one.
      if(y>el.scrollHeight-el.clientHeight){
        el.style.setProperty('--tail',Math.max(0,Math.ceil(y+el.clientHeight-p.content.offsetHeight-12))+'px');
      }
      el.scrollTop=y;
      p.expected=el.scrollTop;
    }
    function align(i){
      const anchor=place.anchors[i]||{at:0,part:0};
      for(const [j,p] of panes.entries())if(i!==j){
        place.anchors[j]=anchor;
        if(visible(p))write(p,anchor);
      }
    }
    function layout(){
      if(stopped||!box.clientWidth)return;
      compact=box.clientWidth<790;
      if(!compact&&!state.shown[place.active])place.active=state.shown.indexOf(true);
      tabs.setAttribute('aria-label',compact?'비교 영역 선택':'비교 영역 표시');
      for(const [i,p] of panes.entries()){
        const show=compact?place.active===i:state.shown[i];
        p.node.hidden=!show;
        pressed(visibility[i],show);
        visibility[i].disabled=!compact&&show&&state.shown.filter(Boolean).length===1;
      }
      result.content.style.width=state.width?state.width+'px':'100%';
      if(visible(result)){
        ui.fit(result.scroller);
        metrics();
        const used=result.content.clientWidth;
        actual.textContent='실제 '+used+'px';
        actual.classList.toggle('limited',!!state.width&&used<state.width);
      }
      const shared=place.anchors[place.active]||{at:0,part:0};
      for(const [i,p] of panes.entries())if(visible(p)){
        p.scroller.style.removeProperty('--tail');
        const anchor=state.linked?shared:place.anchors[i]||{at:0,part:0};
        place.anchors[i]=anchor;write(p,anchor);
      }
    }
    function reflow(){
      if(!frame&&!stopped)frame=requestAnimationFrame(()=>{frame=0;layout()});
    }
    function scroll(i){
      const p=panes[i];
      if(stopped||!visible(p)||p.expected===p.scroller.scrollTop)return;
      p.expected=p.scroller.scrollTop;
      place.active=i;
      place.anchors[i]=read(p);
      if(state.linked)align(i);
    }
    function focusRange(i,a){
      const node=original.nodes[i].lastElementChild,t=data[i].r.t;
      if(marked)marked.textContent=data[place.selected].r.t;
      node.replaceChildren(document.createTextNode(t.slice(0,a.p)));
      line(node,'mark',t.slice(a.p,a.e));
      node.append(document.createTextNode(t.slice(a.e)));
      marked=node;
    }
    const span=(a,b)=>'['+a+', '+b+')';
    function metrics(){
      const el=details.querySelector('.pMeasure');
      if(!el||!visible(result)||place.selected<0)return;
      const peersHere=peers.get(data[place.selected].r.x)||[];
      const row=peersHere[0],grid=row?.closest('.rGrid'),fig=row?.closest('.figure');
      const info=['본문 폭 '+result.content.clientWidth+'px'];
      if(!row){el.textContent=info[0]+' · 독립 표시 행 없음';return}
      if(grid){
        const cells=grid.querySelector('.gBand:not(.gHead)')?.querySelectorAll('.gCell');
        if(cells?.length>=2)info.push(cells[0].offsetTop===cells[1].offsetTop?'열 나란히':'항목별 세로 배치');
      }
      if(fig)info.push(!fig.firstElementChild.nextElementSibling?'독립 그림':fig.classList.contains('side')?'좌우 배치':'상하 배치');
      const stage=row.closest('.rScene');
      if(stage){
        const type=({pair:'비교',route:'방향 연결',equation:'연산',landscape:'풍경',diagram:'도식',chain:'관계도',fork:'합류 도식',wired:'연결된 상자'})[stage.dataset.layout]||'장면';
        info.push(type+' · '+(stage.classList.contains('stacked')?'세로 배치':stage.matches('.diagram')?'원형 배치':stage.matches('.fork')?'연결부 원형 유지':'가로 배치'));
      }
      const base=parseFloat(getComputedStyle(result.content).fontSize);
      let small=false,over=false;
      for(const node of peersHere){
        const size=parseFloat(getComputedStyle(node).fontSize);
        const label=node.closest('.ink')?'그림':node.closest('.legend')?'설명':'표시';
        const text=label+' '+size.toFixed(1)+'px ('+Math.round(100*size/base)+'%)';
        if(!info.includes(text))info.push(text);
        small||=size<=10&&/\S/.test(node.textContent);
        over||=node.scrollWidth>node.clientWidth+1&&node.clientWidth>0;
      }
      if(small)info.push('축소 주의 · 10px 이하');
      if(over)info.push('너비 초과 확인');
      el.textContent=info.join(' · ');
    }
    function decisions(i,r){
      block(details,'pMeasure','조판 결과를 열면 실측값을 표시합니다.');
      metrics();
      const f=r.fenceInfo;
      if(f)block(details,'pMap',f.source+' 코드 경계 '+span(f.start,f.end)+' · '+f.state+' · '+
        (f.paired?'닫힘':'닫힘 미확인')+' · '+f.why);
      const steps=[];
      if(r.sceneLayout){
        block(details,'pMap','장면 구성 · '+r.sceneLayout.why);
        for(const a of r.sceneLayout.parts||[])if(a.e>a.p){
          const role=({ink:'그림',label:'문구',rail:'테두리',stem:'세로선',sign:'관계 기호',arrow:'화살표',wire:'연결선'})[a.role]||'기호';
          steps.push({...a,label:'장면 '+(a.group==null?'':a.group+' · ')+role});
        }
      }
      const add=(a,label)=>{if(a.e>a.p)steps.push({...a,label})};
      if(r.begin&&!r.flow&&!r.grid&&!r.sectionTitle)add({p:0,e:r.begin},'행 머리 변환');
      for(const g of r.guards||[])add(g,'보호 · '+g.why);
      const cells=r.grid?r.grid.parts:r.flow?[r.flow.content]:r.titleCell?[r.titleCell]:[r];
      for(const c of cells){
        if(!c)continue;
        const x=c.p||0;
        if(c!==r&&c.begin)add({p:x,e:x+c.begin},'셀 머리 변환');
        for(const a of c.events||[]){
          const label=({'<s>':'취소선','<em>':'기울임','<strong>':'굵게','<code>':'인라인 코드'})[a.html]||
            (a.html?.startsWith('</')?'서식 끝':'서식 기호');
          add({p:x+a.p,e:x+a.e},label);
        }
      }
      if(!steps.length)return;
      const box=block(details,'pRanges');
      line(box,'span','서식 처리');
      for(const a of steps)button(box,a.label+' '+span(a.p,a.e),()=>{
        focusRange(i,a);
        if(!r.sceneLayout)return;
        const target=peers.get(r.x)?.find(n=>+n.dataset.from===r.x+a.p);
        if(target&&visible(result)){
          const anchor={at:r.x,from:target.dataset.from,part:0,context:true};
          place.anchors[2]=anchor;write(result,anchor);
        }
      });
    }
    function explain(i){
      const {r,local,links,source,applied}=data[i];
      const target=locate(result,r.x),near=indices.get(+target.dataset.at);
      summary.textContent=(i+1)+'행 · '+applied.join(' · ')+(near!==i?' → 가까운 '+(near+1)+'행':'');
      const row=block(details,'pMap','개별 본문 '+span(r.x,r.x+r.t.length)+'  ·  정리된 응답 '+(source.i+1)+'행 '+span(r.source,r.source+r.t.length));
      for(const seg of DiaryV5Bridge.resolve(view.map,r.source,r.source+r.t.length)){
        if(seg.type==='source')line(row,'span','  ·  원문 #'+item.piece.origin.parts[seg.part].number+' '+span(seg.sourceStart,seg.sourceEnd));
      }
      if(r.flow){
        const f=r.flow;
        const ranges=block(details,'pRanges');
        line(ranges,'span',f.type==='box'?'테두리 '+span(0,r.t.length):f.linked?'번호로 위치 연결':'그림 묶음');
        for(const [label,a] of [['그림',f.ink],[f.type==='box'?'내부 글':'옆 글',f.content]]){
          if(a)button(ranges,label+' '+span(a.p,a.e),()=>focusRange(i,a));
        }

      }else if(r.grid||r.prose){
        const ranges=block(details,'pRanges');
        for(const a of (r.grid||r.prose).parts){
          if(a.e<=a.p)continue;
          const label=a.label||(a.bridge?'연결':(a.column+1)+'열');
          button(ranges,label+' '+span(a.p,a.e),()=>{
            focusRange(i,a);
            const target=peers.get(r.x)?.find(n=>+n.dataset.from===r.x+a.p);
            if(target&&visible(result)){
              const anchor={at:r.x,from:target.dataset.from,part:0,context:true};
              place.anchors[2]=anchor;write(result,anchor);
            }
          });
        }

      }else if(r.hold&&!r.divider)block(details,'pMap','재구성 보류 · '+r.hold);
      decisions(i,r);
      const outside=source.a.filter(a=>['코드 경계','인용','블록 내부'].includes(a.k));
      if(outside.length)block(details,'pMap','응답 V5 · '+outside.map(a=>a.k+' '+span(a.p,a.e)+' '+a.why).join(' / '));
      const ranges=block(details,'pRanges');
      line(ranges,'span','행 안쪽 · UTF-16 [시작, 끝)');
      for(const a of local.a){
        const b=button(ranges,a.k+' '+span(a.p,a.e),()=>focusRange(i,a));
        b.title=a.why;
      }
      for(const rel of links){
        const group=block(details,'pRanges');
        line(group,'span',rel.k+' · '+rel.why);
        for(const [side,parts] of [['A',rel.A],['B',rel.B]])for(const a of parts){
          button(group,side+' '+(a.i+1)+'행 '+span(a.p,a.e),()=>{
            if(a.i!==i)choose(a.i);
            focusRange(a.i,a);
          });
        }
      }
      details.scrollTop=0;
    }
    function choose(i,move=true,from){
      if(marked){marked.textContent=data[place.selected].r.t;marked=null}
      for(const n of selected)n.classList.remove('pSelected');
      selected=[];
      place.selected=i;clear.hidden=i<0;details.hidden=i<0;
      details.replaceChildren();
      if(i<0){
        summary.textContent='행을 눌러 원문 위치와 적용 서식을 확인하세요.';
        return;
      }
      const at=data[i].r.x;
      selected=[original.nodes[i],analysis.nodes[i],...(peers.get(at)||[locate(result,at)])];
      for(const n of selected)n.classList.add('pSelected');
      explain(i);
      if(move){
        const anchor={at,from,part:0,context:true};
        for(const [j,p] of panes.entries()){
          place.anchors[j]=anchor;
          if(visible(p))write(p,anchor);
        }
      }
    }
    for(const [i,p] of panes.entries()){
      const el=p.scroller;
      el.onscroll=()=>scroll(i);
      el.onpointerdown=e=>{down=[e.clientX,e.clientY]};
      el.onclick=e=>{
        const row=e.target.closest('[data-at]');
        if(!row||!p.content.contains(row)||e.detail&&down&&Math.hypot(e.clientX-down[0],e.clientY-down[1])>6)return;
        if(root.getSelection?.()?.toString()||!window.getSelection()?.isCollapsed)return;
        place.active=i;
        choose(indices.get(+row.dataset.at),true,row.dataset.from);
      };
      el.onkeydown=e=>{
        if(!['ArrowUp','ArrowDown','Enter'].includes(e.key))return;
        e.preventDefault();place.active=i;
        const n=place.selected<0?indices.get(read(p).at):place.selected+(e.key==='ArrowUp'?-1:e.key==='ArrowDown'?1:0);
        choose(Math.min(data.length-1,Math.max(0,n)));
      };
    }
    choose(place.selected,false);
    layout();
    const observer=window.ResizeObserver&&new ResizeObserver(reflow);
    observer?.observe(box);
    document.fonts?.addEventListener?.('loadingdone',reflow);
    window.addEventListener('resize',reflow);
    return ()=>{
      stopped=true;
      state.active=place.active;
      observer?.disconnect();
      if(frame)cancelAnimationFrame(frame);
      document.fonts?.removeEventListener?.('loadingdone',reflow);
      window.removeEventListener('resize',reflow);
    };
  }


  let v5Slot=null;
  function v5Visible(){return !btn('rStructure').hidden;}
  function clearV5(){
    v5Slot?.dispose?.();
    reader.classList.remove('proofing');
    v5Slot=null;
    const root=btn('rStructure');
    root.replaceChildren();root.hidden=true;
    reader.classList.remove('exploring');
    btn('rText').hidden=false;
  }
  function switchV5(item,mode,note){
    const root=btn('rStructure');
    if(!['structure','split','proof'].includes(mode)){
      if(v5Visible()){
        const pos=v5Slot?.pos||0;
        clearV5();
        queueMicrotask(()=>{if(!v5Visible()&&session.units?.[session.index]===item) page.scrollTop=pos;});
      }
      return false;
    }
    const pos=v5Slot?.item===item?v5Slot.pos:v5Visible()?0:page.scrollTop;
    btn('rText').hidden=true;
    v5Slot?.dispose?.();
    reader.classList.add('exploring');
    reader.classList.toggle('proofing',mode==='proof');
    page.scrollTop=0;root.hidden=false;
    root.textContent='선택한 응답의 구조를 분석하고 있습니다…';
    note.textContent='V5 · 행 번호로 전체를, 글자로 세부 범위를 확인하세요.';
    let rendered=false;
    if(mode==='split')note.textContent='원문은 그대로 유지됩니다. 편별 내용과 경계를 확인하세요.';
    if(mode==='proof')note.textContent='원문과 V5 판정, 독서 화면을 비교합니다.';
    v5Slot={item,pos,mode,render(comparison){
      if(rendered)return;
      rendered=true;
      try{
        if(comparison.status==='ok'&&mode==='proof'){
          this.dispose=showProof(root,item,comparison);
          return;
        }
        if(comparison.status==='ok'&&comparison.result.rows.length) return mode==='split'?showSplit(root,item,comparison):drawV5(root,item,comparison);
        root.textContent=({skip:'첫 응답 미확정 또는 본문 분석 실패로 구조 분석을 보류했습니다.',limit:'65,536 UTF-16 단위를 초과해 분석하지 않았습니다. 응답 원문에서 전체 글을 볼 수 있습니다.',error:'분석 또는 원문 위치 확인에 실패했습니다.'})[comparison.status]||'분석할 행이 없습니다.';
      }catch{root.textContent='구조를 표시할 수 없습니다. 응답 원문을 확인하세요.';}
    }};
    queueV5(item);
    return true;
  }
  // Optional layer providers receive the same item and source intervals, never mutate stored results.
  const v5Layers=[
    ({item,ranges})=>DiarySplit.inspect(item,DiaryV5Bridge.observe(item)).entries.filter(e=>e.sources.some(x=>ranges.some(y=>y.type==="source"&&y.part===x.index&&x.start<y.sourceEnd&&x.end>y.sourceStart))).map(e=>({name:"분리 "+e.order+"편",value:""})),
    ({item,ranges})=>(item.analysis.sections||[]).flatMap((s,i)=>
      s.sources.some(x=>ranges.some(y=>y.type==='source'&&y.part===x.index&&x.start<y.sourceEnd&&x.end>y.sourceStart))
      ?[{name:'본문 '+(i+1),value:s.labels.map(l=>l.label).join(' · ')}]:[])
  ];
  function drawV5(root,item,{result:out,map,prepared}){
    out=DiaryTypeset.describe(out);
    // Adapted from Diary-Explorer-v5, presentation helpers only.
const layers={'문자와 재료':['이모지','점자·블록','전각 문자열','전각 기호','장식 영문','결합 문자열','간격 문자'],'기호와 문자열':['카오모지','문자 이모티콘','괄호쌍','따옴표쌍','체크','별점','화살표','장식열','강조 기호','숫자 서식','항목명','번호 표지','구분자'],'영역과 구조':['독립 괄호행','그림','테두리','구분선','표 후보','목록','인용','도식','코드 경계','숨김 표기','이미지 문법','마크다운','일반 문자열'],'배치와 관계':['좌우 배치','왼쪽 구간','오른쪽 구간','다중 열','대응 후보','여러 줄 괄호','연속 문단','양끝 장식','구분선 사이','블록 내부'],'행 특징':['복수 문자 체계','빈 줄'],'검토 상태':['검토']}
Object.assign(layers,{'부분과 소속':['칸','항목과 값','인명 후보','그림 옆 글','나란한 틀'],'연결 단서':['이어짐 후보','대응 보류']})
layers['장면과 요소']=['장면','그림 조각','장면 표정','장면 이모지','장면 문구','장면 글','관계 기호','장면 테두리','장면 선','정렬 공백'];
layers['서식 판별']=['가림 표기','결합 취소선','서식 취소선','인라인 코드','물결 무늬'];
layers['영역 연결']=['부분 그림','여러 줄 인용','장식 구역','작성자 후보'];const kinds=Object.values(layers).flat(),layer=k=>Object.keys(layers).find(l=>layers[l].includes(k))
const defs={
'이모지':'emoji-regex가 찾은 그림문자. 얼굴을 기호로 조합한 카오모지와 별도로 기록합니다.',
'점자·블록':'점자 문자나 채움 블록이 2개 이상 이어진 범위입니다. 무엇을 그렸는지 판정하지 않습니다.',
'전각 문자열':'전각 영문·숫자 한 글자 이상입니다. 일반 영문 사이에 공백을 둔 표기는 간격 문자입니다.',
'전각 기호':'｜, ：처럼 전각 문장부호 범위에 속하는 문자입니다. 구분자와 겹칠 수 있습니다.',
'장식 영문':'수학용 문자 영역에 있는 장식 글자입니다. 그리스 문자 등도 포함될 수 있습니다.',
'결합 문자열':'글자와 결합 부호의 조합이 반복됩니다. 글리치 표현이나 일반 악센트가 모두 가능합니다.',
'간격 문자':'일반 영문 대문자 4개 이상이 공백·탭으로 나뉜 표기입니다.',
'카오모지':'괄호 안의 눈·입 기호나 동작 기호로 추정한 표정입니다. 그림의 일부일 수도 있습니다.',
'문자 이모티콘':'독립된 XD, :-) 또는 ㅠㅠ 같은 문자 조합입니다.',
'괄호쌍':'같은 행에서 열고 닫힌 소괄호·대괄호 등의 범위입니다. 내부 구조와 겹칩니다.',
'따옴표쌍':'한 줄에서 열고 닫힌 인용부호입니다. 실제 대사 여부는 미확정입니다.',
'체크':'행 앞쪽의 칸 또는 체크 기호입니다. 완료 여부를 뜻하지 않습니다.',
'별점':'별이 두 개 이상 연달아 놓인 형태입니다. 장식일 수도 있습니다.',
'화살표':'방향 기호 또는 말풍선 앞의 꺾쇠입니다.',
'장식열':'연속되거나 반복되는 장식 기호입니다.',
'강조 기호':'텍스트를 감싼 단일·이중 별표, 밑줄, 취소선 등입니다. 실제 서술인지는 미확정입니다.',
'숫자 서식':'숫자 사이에 점, 빗금, 콜론 등이 있는 날짜·시각 형태입니다.',
'항목명':'짧은 이름 뒤에 콜론이 붙은 행 앞쪽 형태입니다.',
'번호 표지':'장식이나 여는 괄호 뒤까지 살펴 숫자와 점 또는 닫는 괄호를 찾습니다.',
'구분자':'세로선·콜론·띄어 쓴 빗금이나 대시 등입니다. 그림과 주소, 숫자 범위 등은 일부 제외합니다.',
'독립 괄호행':'기존 독립 라벨입니다. 1~60자의 내용이 대괄호나 【】로 감싸진 독립 행입니다.',
'그림':'기호 밀집도와 이웃 행의 예상 열을 이용한 문자 그림 후보입니다.',
'테두리':'모서리 또는 수직 괘선입니다. 실제로 틀이 닫혔는지는 확정하지 않습니다.',
'구분선':'선처럼 반복되는 기호가 5개 이상인 구간입니다.',
'표 후보':'이웃한 행에서 세로선과 글자가 든 칸의 수가 반복됩니다.',
'목록':'행 앞에 글머리표나 번호가 놓입니다. 목록 전체 범위는 별도 검토가 필요합니다.',
'인용':'행 앞의 > 표지입니다. 문서 전체를 감싼 표시일 수 있습니다.',
'도식':'화살표가 반복되거나 세로선 아래에 방향 표시가 이어집니다.',
'코드 경계':'마크다운 코드 블록의 시작·종료 행입니다.',
'숨김 표기':'[//]와 #, 괄호가 조합된 형식입니다. 원문에서는 삭제하지 않습니다.',
'이미지 문법':'마크다운 이미지 링크입니다. 이미지를 외부에서 불러오지 않습니다.',
'마크다운':'마크다운 분석기가 감지한 제목·목록·인용 등의 시작 행입니다.',
'일반 문자열':'기본적인 문자 정보 외에 추가 구조를 확정하지 못한 행입니다. 서술 여부는 미정입니다.',
'좌우 배치':'왼쪽 구역과 오른쪽 구역이 분리된 행 전체입니다.',
'왼쪽 구간':'기호·그림 또는 테두리가 놓인 왼쪽 범위입니다.',
'오른쪽 구간':'간격 또는 연결 기호 뒤의 범위입니다. 설명인지 자동 확정하지 않습니다.',
'다중 열':'물결 기호와 좌우의 기호 덩어리가 여러 행에 걸쳐 반복됩니다. 다른 배열은 놓칠 수 있습니다.',
'대응 후보':'괄호, 빗금 또는 인접한 문자권 전환에서 연결한 구간입니다. 의미가 같은지 검사하지 않았습니다.',
'여러 줄 괄호':'한글로 이어지는 괄호의 시작부터 끝까지 같은 구역에서 최대 30행을 탐색합니다.',
'연속 문단':'괄호 안의 여러 행 또는 앞선 문장에서 이어지는 행을 대소문자·길이·문장부호로 추정합니다.',
'양끝 장식':'문장 양쪽의 장식 기호 일부가 겹칩니다.',
'구분선 사이':'구분선 두 개 사이에 단독으로 배치된 행입니다.',
'블록 내부':'마크다운 코드 경계 안의 원문입니다. 안쪽 기호도 별도로 분석합니다.',
'복수 문자 체계':'한글·라틴·키릴 등 둘 이상의 문자 체계가 함께 등장합니다. 이모지와 숫자는 제외합니다.',
'빈 줄':'공백만 있거나 비어 있는 행입니다.',
'검토':'닫힘 누락, 고립된 그림, 복잡한 대응 등 자동 판정이 불확실한 사례입니다. 오류 확정이 아닙니다.'}


Object.assign(defs,{'여러 줄 괄호':'한글 괄호가 다음 행들에서 닫히는 단서를 최대 여덟 행까지 찾습니다.','칸':'열 경계 사이에 놓인 하나의 행 조각입니다. 같은 열에서 여러 행을 연결할 수 있습니다.','항목과 값':'콜론 앞의 표기와 뒤의 내용을 구분합니다. 화자는 미정입니다.','인명 후보':'별점 앞의 어절, 간격 표기와 소유격, 서명 등의 단서입니다. 언급 인물과 작성자를 구분하지 않습니다.','그림 옆 글':'기호 배열과 같은 행에 있는 문구입니다. 그림과 원래 간격을 유지합니다.','나란한 틀':'하나의 행에 따로 닫힌 상단선이 여러 개 있습니다.','이어짐 후보':'반복된 조각이나 코드 경계를 가로지르는 괄호가 있습니다. 원문은 그대로 둡니다.','대응 보류':'표제와 경고가 구분되거나 괄호가 끊겨 연결 근거가 약합니다.','대응 후보':'같은 영역의 외국 문자와 한글 사이에 대응 가능성이 있습니다. 실제 의미는 미확정입니다.','표 후보':'분기된 상단선이나 반복되는 칸 구분 기호로 추정한 표입니다.','그림':'기호 위치와 이웃 행, 공백으로 추정한 그림 영역입니다.','연속 문단':'대응 후보 중 같은 쪽의 여러 행입니다.','다중 열':'그림 안의 기호 덩어리가 가로로 떨어져 있습니다.'})
Object.assign(defs,{'장면':'그림과 문구, 연결 기호가 함께 놓인 범위입니다. 개별 요소를 선택해 소속과 근거를 확인하세요.',
'정렬 공백':'그림 안쪽, 들여쓰기, 열과 설명 사이의 공백을 구분합니다. 실제 너비는 글꼴에 따라 달라집니다.',
'그림 조각':'표시 열과 이웃 행의 정렬을 기준으로 묶은 범위입니다.',
'관계 기호':'구성 요소 사이의 연산, 비교, 방향을 나타내는 기호입니다.'});
const tone=k=>['체크','괄호쌍','목록'].includes(k)?'mint':['카오모지','그림','좌우 배치','화살표','테두리'].includes(k)?'purple':'blue'
function tagName(k,r){
 if(k!=='대응 후보')return k
 let n=out.rels.filter(g=>g.k===k&&g.i<=r.i&&g.j>=r.i&&[...g.A,...g.B].some(a=>a.i===r.i)).length
 return k+(n>1?' × '+n:'')
}
function groupName(g){
 let ids=a=>[...new Set(a.map(x=>x.i+1))]
 let rows=a=>{let s=ids(a);return s.length>1?s[0]+'–'+s.at(-1):s[0]}
 return g.k+(g.zone?' · '+g.zone:'')+' '+rows(g.A)+(g.k.startsWith('대응')?' ↔ '+rows(g.B):'')
}
function side(i,c){if(!active)return '';let test=a=>a.i===i&&a.p<c.e&&c.p<a.e;return active.B.some(test)?' s1':active.A.some(test)?' s0':''}

    const parts=item.source.link?.parts?.length?item.source.link.parts:[item.source.response];
    const rows=out.rows.map(r=>({...r,t:prepared.slice(r.x,r.x+r.length)}));
    const el=(parent,t,cls='',value='')=>{const n=line(parent,t,value);n.className=cls;return n;};
    const button=(p,name,fn,cls='')=>{const b=el(p,'button',cls,name);b.type='button';b.onclick=fn;return b;};
    const press=(b,yes)=>b.setAttribute('aria-pressed',String(yes));
    const choices=(p,name)=>{const n=el(p,'select');n.setAttribute('aria-label',name);n.add(new Option(name,''));return n;};
    const interval=(a,b)=>'['+a+', '+b+')';
    const allKeys=[...new Set([...kinds,...out.tags])].filter(k=>out.tags.includes(k));
    const relIndex=new Map();
    for(const g of out.rels)for(const i of new Set([...g.A,...g.B].map(r=>r.i))){
      if(!relIndex.has(i))relIndex.set(i,[]);
      relIndex.get(i).push(g);
    }
    let selected=0,cell=null,active=null,focus=null,hits=[],spaces=false,labels=true,first=0;
    const size=60;
    root.replaceChildren();
    const stats=el(root,'div','vstats');
    for(const [k,n] of [['행',rows.length],['태그 종류',out.tags.length],['관계',out.rels.length],['묶음',out.groups.length],['장면',out.scenes.length]]){
      const x=el(stats,'span','');el(x,'b','',String(n));x.append(' '+k);
    }
    const tools=el(root,'div','vtools');
    const search=el(tools,'input','vquery');search.type='search';search.placeholder='현재 응답에서 찾기';search.setAttribute('aria-label',search.placeholder);
    const filter=choices(tools,'전체 태그');
    for(const k of allKeys) filter.add(new Option(k+' · '+rows.filter(r=>r.k.includes(k)).length+'행',k));
    const jump=choices(tools,'묶음 이동');
    out.groups.forEach((g,j)=>jump.add(new Option(g.k+'  '+(g.i+1)+'–'+(g.j+1)+'행',String(j))));
    jump.disabled=!out.groups.length;
    const nav=el(root,'div','vnav');
    const prev=button(nav,'‹',()=>move(-1)),counter=el(nav,'span','vcount'),next=button(nav,'›',()=>move(1));
    prev.setAttribute('aria-label','이전 일치 행');next.setAttribute('aria-label','다음 일치 행');
    const tagToggle=button(nav,'태그',()=>{labels=!labels;press(tagToggle,labels);paintAll()});
    const spaceToggle=button(nav,'공백',()=>{spaces=!spaces;press(spaceToggle,spaces);paintAll()});
    press(tagToggle,true);press(spaceToggle,false);
    button(nav,'초기화',()=>{filter.value=search.value=jump.value='';apply()});
    const hint=el(root,'div','vhint');
    const panes=el(root,'div','vpanes'),list=el(panes,'div','vrows'),info=el(panes,'div','vinfo');
    list.tabIndex=info.tabIndex=0;
    list.setAttribute('aria-label','분석 행');info.setAttribute('aria-label','선택 범위와 근거');
    const nodes=new Map();
    function repaintRelations(prev){
      const changed=new Set([selected]);
      for(const g of [prev,active])if(g)for(const x of [...g.A,...g.B])changed.add(x.i);
      for(const n of changed)paint(n);
    }
    function paint(i){
      const b=nodes.get(i);if(!b)return;
      const r=rows[i];
      const oldX=b.querySelector('.vraw')?.scrollLeft||0;
      b.replaceChildren();b.classList.toggle('on',selected===i);
      b.classList.toggle('hit',hits.includes(i)&&!!(search.value||filter.value));
      const num=el(b,'span','vnum',String(i+1));
      const cellBox=el(b,'span','vcontent');
      const raw=el(cellBox,'span','vraw'+(r.k.some(k=>['그림','칸','표 후보','테두리','다중 열'].includes(k))?' vart':''));
      const marks=r.a.filter(a=>a.k===filter.value);
      r.cells??=DiaryStructureV5.cells(r.t);
      const frag=document.createDocumentFragment();
      for(const [j,c] of r.cells.entries()){
        const text=spaces?(c.v===' '?'·':c.v==='\t'?'⇥':c.v):c.v;
        const under=marks.some(a=>a.p<c.e&&a.e>c.p)||focus&&i===selected&&focus.p<c.e&&focus.e>c.p;
        const x=el(frag,'span',('vc'+side(i,c)+(under?' under':'')+(i===selected&&c===cell?' chosen':'')),text);
        x.dataset.c=j;
      }
      raw.append(frag);if(spaces&&r.breakLength)raw.append('↵');
      if(!r.t&&!raw.textContent)raw.textContent='​';
      if(labels)for(const k of r.k){
        if(['블록 내부','왼쪽 구간','오른쪽 구간','좌우 배치','복수 문자 체계','일반 문자열','연속 문단'].includes(k)&&k!==filter.value)continue;
        const tag=el(cellBox,'span','vtag '+(r.a.some(a=>a.k===k&&a.q)?'maybe':tone(k)),tagName(k,r));
        tag.title=defs[k]||k;
      }
      raw.scrollLeft=oldX;
      num.title='행 전체 보기';
    }
    function paintAll(){for(const i of nodes.keys())paint(i)}
    function build(){
      list.replaceChildren();nodes.clear();
      if(first)button(list,'↑ 앞 60행',()=>pick(first-1,null,true));
      for(let i=first;i<Math.min(first+size,rows.length);i++){
        const r=rows[i],b=button(list,'',e=>pick(i,r.cells[Number(e.target.dataset.c)]||null,false),'vrow');
        nodes.set(i,b);
      }
      if(first+size<rows.length)button(list,'다음 행 보기 ↓',()=>pick(first+size,null,true));
      paintAll();
    }
    const go=i=>{const b=nodes.get(i);list.scrollTop=b.offsetTop-list.clientHeight*.22};
    function move(d){
      if(!hits.length)return;
      const i=d>0?hits.find(n=>n>selected)??hits[0]:hits.filter(n=>n<selected).at(-1)??hits.at(-1);
      pick(i,null,true);
    }
    function apply(){
      const q=search.value.trim().toLowerCase(),k=filter.value;
      hits=rows.filter(r=>(!k||r.k.includes(k))&&r.t.toLowerCase().includes(q)).map(r=>r.i);
      hint.textContent=hits.length?(defs[k]||'점선은 후보입니다. 두 색은 선택한 관계의 양쪽 범위입니다.'):'일치하는 행이 없습니다. 전체 행은 그대로 표시합니다.';
      prev.disabled=next.disabled=!hits.length;
      pick(hits[0]??selected,null,true);
      paintAll();
    }
    search.oninput=filter.onchange=apply;
    search.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();move(e.shiftKey?-1:1)}};
    jump.onchange=()=>{if(jump.value!==''){const g=out.groups[+jump.value];pick(g.i,null,true,g);jump.value=''}};

    function rangeFor({i,p,e}){
      return DiaryV5Bridge.resolve(map,rows[i].x+p,rows[i].x+e);
    }
    function sources(parent,ranges){
      const notes=v5Layers.flatMap(fn=>fn({item,ranges}));
      if(notes.length)el(parent,'div','vnote',notes.map(x=>[x.name,x.value].filter(Boolean).join(' · ')).join(' / '));
      if(notes.length>1)el(parent,'small','','여러 본문에 걸친 범위입니다. 자동으로 합치지 않습니다.');
      const d=el(parent,'details','vsource');
      el(d,'summary','','원문 위치 · '+ranges.length+'구간');
      d.ontoggle=()=>{
        if(!d.open||d.children.length>1)return;
        for(const r of ranges){
          const p=parts[r.part];
          if(r.type!=='source'){el(d,'div','',r.type==='insert'?'정리 중 삽입된 공백·개행':'조각 사이 구분 문자');continue}
          el(d,'b','','#'+p.number+' · '+interval(r.sourceStart,r.sourceEnd));
          const snippet=el(d,'div','vsnip');
          snippet.append(p.text.slice(Math.max(0,r.sourceStart-26),r.sourceStart));
          el(snippet,'mark','',p.text.slice(r.sourceStart,r.sourceEnd));
          snippet.append(p.text.slice(r.sourceEnd,r.sourceEnd+26));
        }
      };
    }
    function pick(i,c=null,scroll=false,group=null){
      const r=rows[i];if(!r)return;
      const prior=active,oldRow=selected;
      selected=i;cell=c;focus=null;
      const belongs=x=>!c||x.p<c.e&&c.p<x.e;
      const relations=(relIndex.get(i)||[]).filter(g=>[...g.A,...g.B].some(a=>a.i===i&&belongs(a)));
      const rank=g=>g.k===filter.value||layers['장면과 요소'].includes(filter.value)&&g.k.startsWith('장면')?-2:g.k==='대응 후보'?-1:0;
      relations.sort((a,b)=>rank(a)-rank(b));
      const preferred=group&&relations.find(g=>g.i===group.i&&g.j===group.j&&group.k.startsWith(g.k));
      active=preferred||relations[0]||null;
      if(!nodes.has(i)){first=Math.floor(i/size)*size;build()}else {
        repaintRelations(prior);if(oldRow!==i)paint(oldRow);
      }
      if(scroll)go(i);
      counter.textContent=(hits.indexOf(i)+1)+' / '+hits.length;
      info.replaceChildren();
      el(info,'strong','', (i+1)+'행'+(c?' · '+c.k:' 전체'));
      if(c)button(info,'행 전체',()=>pick(i),'vsmall');
      const from=r.x+(c?.p??0),to=r.x+(c?.e??r.length);
      el(info,'div','vcoord','분석 입력 '+interval(from,to)+' · UTF-16');
      if(c)el(info,'div','vsnip',c.v+'  '+[...c.v].map(x=>'U+'+x.codePointAt(0).toString(16).toUpperCase().padStart(4,'0')).join(' ')+' · 열 '+c.x+' · 폭 '+c.w);
      sources(info,DiaryV5Bridge.resolve(map,from,to));
      if(relations.length){
        const tabs=el(info,'div','vtabs'),box=el(info,'div','vrelation');
        function choose(g){
          active=g;
          [...tabs.children].forEach((b,j)=>press(b,relations[j]===g));
          box.replaceChildren();
          const {A,B,k,why}=g;
          el(box,'div','vwhy',why);
          const names=k==='장면 연결'?['출발','도착']:k.startsWith('장면')?['형태 보존','함께 놓인 글과 기호']:k.startsWith('대응')?['원문 쪽','한글 쪽']:k.includes('그림')?['그림','옆 글']:k==='항목과 값'?['앞 표기','내용']:k==='인명 후보'?['인명 범위','안쪽 인용']:k==='이어짐 후보'?['끊긴 곳','뒤쪽 단서']:['영역 A','영역 B'];
          if(k.startsWith('장면')||['그림','부분 그림','표 후보','나란한 틀','테두리','장식 구역'].includes(k)){
            const scene=el(box,'pre','vscene');
            for(const row of rows.slice(g.i,g.j+1)){
              const cells=row.cells||DiaryStructureV5.cells(row.t);
              let run='',color='';
              for(const ch of cells){
                const next=side(row.i,ch);
                if(next!==color){if(run)el(scene,'span',color,run);color=next;run=''}
                run+=ch.v;
              }
              el(scene,'span',color,run);scene.append('\n');
            }
          }
          if(k.includes('그림')&&A.length){
            const art=el(box,'details','');
            el(art,'summary','','그림만 보기');
            const bars=new Map();
            for(const a of A){
              const row=rows[a.i],cells=row.cells??=DiaryStructureV5.cells(row.t);
              const col=cells.find(c=>c.p===a.p)?.x??0;
              const last=cells.at(-1);
              const stop=cells.find(c=>c.p===a.e)?.x??(last?last.x+last.w:col);
              const bar=bars.get(a.i)||{end:0,t:''};
              bar.t+=' '.repeat(Math.max(0,col-bar.end))+row.t.slice(a.p,a.e);
              bar.end=stop;bars.set(a.i,bar);
            }
            el(art,'pre','vscene',Array.from(bars.values(),x=>x.t).join('\n'));
          }
          for(const [idx,list] of [A,B].entries())if(list.length){
            const zone=el(box,'div','vside s'+idx);
            el(zone,'b','',names[idx]+' · '+new Set(list.map(x=>x.i)).size+'행');
            for(const x of list)button(zone,'#'+(x.i+1)+'  '+rows[x.i].t.slice(x.p,x.e),()=>{
              pick(x.i,null,true);
              [...info.querySelectorAll('.vtabs button')].find(b=>b.rel===g)?.click();
            },'vpart');
          }
          sources(box,[...A,...B].flatMap(rangeFor));
        }
        for(const g of relations){
          const b=button(tabs,groupName(g),()=>{const prev=active;choose(g);repaintRelations(prev)});
          b.rel=g;
        }
        choose(active);
      }
      let last;
      for(const a of r.a.filter(belongs).sort((a,b)=>kinds.indexOf(a.k)-kinds.indexOf(b.k))){
        const name=layer(a.k)||'기타';
        if(last!==name)el(info,'h4','',last=name);
        const card=el(info,'div','vcard');
        const b=button(card,a.k+(a.q&&!a.k.includes('후보')?' · 후보':'')+'  '+interval(a.p,a.e),()=>{
          focus=focus===a?null:a;
          info.querySelector('.vfocus')?.remove();
          if(focus){
            const detail=el(card,'div','vfocus');
            el(detail,'div','vsnip',r.t.slice(a.p,a.e));
            sources(detail,rangeFor({...a,i}));
          }
          for(const b of info.querySelectorAll('.vcard button'))press(b,b===card.firstChild&&!!focus);
          paint(i);
        },a.q?'maybe':tone(a.k));
        b.title=defs[a.k]||a.k;
        el(card,'div','vwhy',a.why||defs[a.k]||'');
      }
      if(!r.a.some(belongs))el(info,'p','','이 위치에 구조 태그가 없습니다.');
      const glyphs=el(info,'details','vglyph');
      el(glyphs,'summary','','글자 선택 · '+r.cells.length+'개');
      glyphs.ontoggle=()=>{
        if(!glyphs.open||glyphs.children.length>1)return;
        for(const ch of r.cells)button(glyphs,ch.v===' '?'·':ch.v==='\t'?'⇥':ch.v,()=>pick(i,ch),'vsmall');
      };
      info.scrollTop=0;
    }
    apply();
  }


  function bodyControls(item,marks){
    const bar=btn('rModes'),note=btn('rDecision'),text=btn('rText');
    const {source,analysis:a,original,projection}=item;
    const {link,response}=source;
    bar.replaceChildren();
    const diary=a.kind==='diary';
    const label=diary?(a.changed?(a.mode==='inferred'?'표제로 시작점 추정':'일기 본문'):'전체 응답 유지')+(a.count>1?' · 본문 후보 '+a.count+'개':'')+
      (a.review?' · 범위 확인 필요':''):
      ({status:'상태 정보로 판별',qa:'문답으로 판별',pending:'첫 응답 미확정',error:'본문 분석 실패'}[a.kind]||'본문 판별 보류')+' · 응답 전체 표시';
    const choices=[];
    function add(mode,title){
      const b=line(bar,'button',title);
      b.onclick=()=>select(mode);
      choices.push({mode,b,title});
    }
    if(diary) add('body','일기 본문');
    if(item.piece&&item.piece.body!==a.body)add('whole','응답 본문');
    if(diary) add('compare','범위 비교');
    if(projection?.applied) add('clean','이음새 정리본');
    add('split','일기 분리');
    add('structure','구조 분석');
    add('proof','조판 확인');
    add('raw','응답 원문');
    bar.hidden=choices.length<2;
    function select(mode){
      for(const c of choices) c.b.setAttribute('aria-pressed',String(c.mode===mode));
      const name=choices.find(c=>c.mode===mode)?.title;
      btn('rSource').textContent=name+'  #'+response.number;
      note.textContent=mode==='compare'?'원문에서 초록색은 본문에 남긴 부분입니다. 표시가 없는 부분은 독서용 본문에서 제외했습니다.':label;
      const oldToggle=btn('rCheck').querySelector('.originalToggle');
      if(oldToggle) oldToggle.textContent=mode==='raw'?'정리본으로 보기':'원문으로 보기';
      marks.clear();
      if(switchV5(item,mode,note)) return;
      if(mode==='body') text.textContent=item.piece?.body??a.body;
      else if(mode==='whole')text.textContent=a.body;
      else if(mode==='compare'){
        text.replaceChildren();
        const parts=link?.parts?.length?link.parts:[response];
        let idx=0;
        for(const [i,p] of parts.entries()){
          if(i) text.append(document.createTextNode('\n'));
          let cursor=0;
          while(a.sources[idx]?.index===i){
            const r=a.sources[idx++];
            text.append(document.createTextNode(p.text.slice(cursor,r.start)));
            line(text,'mark',p.text.slice(r.start,r.end));
            cursor=r.end;
          }
          text.append(document.createTextNode(p.text.slice(cursor)));
        }
      } else if(!link?.provisional && link?.parts?.length>1) paintParts(text,link,mode==='raw'?null:projection,marks);
      else text.textContent=original;
    }
    select(v5Visible()?v5Slot?.mode||'structure':diary?'body':projection?.applied?'clean':'raw');
    return select;
  }
  function showLink(item) {
    const {link,firstOptions=[],method}=item.source;
    const box=btn('rCheck'),text=btn('rText');
    box.replaceChildren();
    const marks=new Map();
    const select=bodyControls(item,marks);
    const view=item.projection;
    const title=view?(view.applied?' · 이음새 정리':'')+(view.review?' · 이음새 확인 필요':''):'';
    const summary=line(box,'summary',summarizeLink(link)+title+' · 연결 확인');
    box.open=false;
    if(!link) {line(box,'div','이전 저장본입니다. 갱신하면 후속 응답을 확인합니다.');return;}
    if(link.path) line(box,'div',pathText(link.path)+(link.provisional?'':' · 갱신 후 관리 → 일기 요청에서 직접 선택 가능'));
    const reviewed=link.provisional;
    summary.className=view?.review||reviewed||link.uncertain||link.earlier.length?'review':'';
    const parts=[...link.parts,...link.candidates];
    const byId=new Map(parts.map(p=>[p.id,p]));
    if(!reviewed && link.parts.length>1) {
      if(view?.applied){
        const toggle=line(box,'button','원문으로 보기');
        toggle.className='originalToggle';
        toggle.onclick=()=>select(toggle.textContent==='원문으로 보기'?'raw':'clean');
      } else if(view?.reason) line(box,'div','연결 정보 확인 필요 · 원문 유지');
    }
    line(box,'div',reviewed?'첫 응답이 미확정입니다. 아래 본문은 첫 후보만 표시합니다. 관리 → 미연결에서 시작 응답을 선택하세요.':
      '첫 응답 · '+method+' / 확인된 후속 '+Math.max(0,link.parts.length-1)+'개 / 후보 '+link.candidates.length+'개');
    line(box,'div','탐색 종료 · '+stopText(link));
    if(link.candidates.length) line(box,'div','후속 후보는 본문에 포함되지 않았습니다. 아래에서 후보 원문을 펼쳐 보세요.');
    if(link.stoppedAt) line(box,'div','보류 ID '+link.stoppedAt.id+' · '+link.stoppedAt.proof.join(', ')).className='linkIds';
    if(link.earlier.length) line(box,'div','선택된 시작점 앞에도 응답이 있습니다. 앞 조각이 빠졌는지 확인하세요.');
    for(const p of link.earlier) inspectPart(box,p,'앞 응답 · 미포함');
    if(link.parts[0]) inspectPart(box,link.parts[0],reviewed?'첫 후보':'첫 응답');
    for(const edge of link.edges) {
      const a=byId.get(edge.from), b=byId.get(edge.to);
      const card=line(box,'div','');
      card.className='joinCard';
      const linked=edge.confirmed&&!reviewed;
      line(card,'b','#'+a.number+' → #'+b.number+' · '+(linked?'연결됨':'확인 필요'));
      line(card,'div',proofLabel(edge));
      const seam=linked && view?.seams.find(s=>s.from===a.id && s.to===b.id);
      if(seam) {
        line(card,'div',seamLabel(seam)).className='seamReason';
        line(card,'small','정리 전 · 원문 두 조각');
      }
      line(card,'div',a.text.slice(-100)).className='seam';
      line(card,'div',b.text.slice(0,100)).className='seam';
      if(seam){
        line(card,'small','정리 후 · 독서 화면');
        line(card,'div',view.text.slice(Math.max(0,seam.at-100),seam.at+seam.sep.length+100)).className='seam after';
        const range=view.spans.find(p=>p.id===b.id);
        line(card,'small','원문 #'+b.number+' · 앞 '+Array.from(b.text.slice(0,range.sourceStart)).length+'자 제외 · '+(seam.sep===' '?'공백 1칸':seam.sep?'줄바꿈':'바로 연결'));
      }
      if(linked) line(card,'button','본문 이음새로 이동').onclick=()=>{
        box.open=false;
        if(v5Visible()||!marks.has(b.id)) select(view?.applied?'clean':'raw');
        const mark=marks.get(b.id);
        page.scrollTop+=mark.getBoundingClientRect().top-page.getBoundingClientRect().top-page.clientHeight*.35;
        mark.animate?.([{backgroundColor:'#fff0ac'},{backgroundColor:'transparent'}],{duration:2400});
      };
      inspectPart(card,b,linked?'연결 조각':'미포함 후보');
    }
    if(reviewed) for(const p of firstOptions) if(!byId.has(p.id)) inspectPart(box,p,'다른 첫 응답 후보');
  }
  btn('rFind').onclick=()=>{
    const s=session,n=s.units.length;
    for(let i=1;i<=n;i++) {
      const index=(s.index+i)%n;
      if(!s.units[index].flag||i<n&&s.units[index].id===s.units[s.index].id) continue;
      if(narrow.matches) fold(true);
      pick(index);
      btn('rCheck').open=true;
      return;
    }
  };
  const titleKey=s=>'crackHistory.titles.v1.'+s.id;
  function titlesFor(s){
    const map=JSON.parse(GM_getValue(titleKey(s),'{}'));
    if(!map||typeof map!=='object'||Array.isArray(map))throw Error();
    return map;
  }
  function dateLabel(d){
    return d?.value?.replace(/^--/,'')||(d?.state==='held'?'날짜 보류':'');
  }
  function heading(item,reset){
    btn('rHeading').textContent=item.list?.title||item.label;
    const info=btn('listInfo');
    info.hidden=!item.list;
    if(reset)info.open=false;
    if(!item.list)return;
    const {date:d,preview:p,authorName}=item.list;
    const sources={text:'본문',signature:'서명',title:'표제',fence:'블록 라벨'};
    const reasons={shortYear:'연도 불명',conflict:'날짜 충돌',order:'숫자 순서 불명',invalid:'범위 오류',masked:'미상 문자',season:'계절',custom:'별도 달력',relative:'상대 날짜',uncertain:'불확실'};
    btn('listSummary').textContent=[dateLabel(d),item.classification.state==='suggested'?'작성자 제안 · '+authorName:authorName,'목록 정보와 제목 편집'].filter(Boolean).join('　');
    btn('listTrace').textContent=item.meta.error?'목록 정보 분석 실패 · 본문 유지':[
      d.raw?'날짜 표기 '+d.raw+' · '+sources[d.source]+' '+d.line+'행':'날짜 표기 없음',
      reasons[d.reason],d.via==='status'?'상태·제외 구간에서 연도 보완':'',
      d.notes?.includes('statusDiffers')?'상태 날짜와 다름':'',
      p.text?'미리보기 · '+({body:'본문',translation:'번역',checklist:'목록'}[p.kind]||'발췌')+' '+p.lines.join(', ')+'행':'미리보기 없음'
    ].filter(Boolean).join(' / ');
    if(reset){
      btn('listTitle').value=session.titles?.[item.uid]||'';
      btn('listSave').disabled=btn('listReset').disabled=!item.uid||!!session.stale;
      btn('listNotice').textContent=session.titleError?'저장된 제목을 읽지 못했습니다.':'';
    }
  }

  btn('listSave').onclick=()=>saveTitle(btn('listTitle').value.trim());
  btn('listReset').onclick=()=>saveTitle('');
  btn('listTitle').onkeydown=e=>{e.stopPropagation();if(e.key==='Enter'&&!e.isComposing)btn('listSave').click()};
  btn('listMode').onchange=()=>{
    const s=session;
    s.byResponse=btn('listMode').value==='responses';
    if(s.byResponse)s.returnPiece=s.units[s.index]?.uid;
    applyFilter(s,true);
  };
  btn('listAuthor').onchange=()=>{session.filter=btn('listAuthor').value;applyFilter(session,true)};
  function commitList(s){
    if(s!==session||!s.authors?.cards||s.authors.units!==s.responses||!s.responses.length)return;
    if(!s.titles)try{s.titles=titlesFor(s)}catch{s.titles={};s.titleError=true}
    BookList.assign(s.authors.cards,s.authors.byId,s.titles,s.edits);
    const names=new Map();
    for(const c of s.authors.cards)if(c.list&&!s.edits?.[c.uid]?.excluded)names.set(c.list.authorName,1+(names.get(c.list.authorName)||0));
    const select=btn('listAuthor');
    select.replaceChildren();
    line(select,'option','전체 인물').value='';
    for(const [name,n] of names)line(select,'option',name+' ('+n+')').value=name;
    if(!names.has(s.filter))s.filter='';
    select.value=s.filter;
    btn('listTools').hidden=false;
    btn('listMode').value=s.byResponse?'responses':'pieces';
    applyFilter(s,false);
    shelf.changed();
  }
  function applyFilter(s,manual){
    const prev=s.units[s.index],position=s.resume||s.position;
    s.resume=null;
    const first=!s.readyList;
    s.readyList=true;
    btn('listAuthor').hidden=!!s.byResponse;
    s.units=s.byResponse?s.responses:s.authors.cards.filter(c=>!s.edits?.[c.uid]?.excluded&&(!s.filter||c.list?.authorName===s.filter));
    const target=(first&&position?.uid&&s.units.find(c=>c.uid===position.uid))||
      (!s.byResponse&&s.returnPiece&&s.units.find(c=>c.uid===s.returnPiece&&c.id===prev?.id))||
      s.units.find(c=>c===prev)||s.units.find(c=>c.id===prev?.id)||s.units[0];
    if(!s.byResponse)s.returnPiece=null;
    drawRows(s);
    if(!target)return;
    const i=s.units.indexOf(target);
    if(prev===target&&!manual){
      entries.children[i].setAttribute('aria-current','true');
      s.index=i;
      heading(target,false);
      navigation(s,target);
      revealRow();
      return;
    }
    const old=btn('rModes').querySelector('[aria-pressed=true]')?.textContent;
    pick(i,first&&position?.uid===target.uid&&position?.id===target.id?position.fraction:0);
    if(first&&position?.seek&&position.uid===target.uid)seekParagraph(target,position.anchor);
    if(first&&v5Visible()&&v5Slot?.item===target)v5Slot.render(DiaryV5Bridge.observe(target));
    if(first&&old&&old!=='일기 본문'&&!v5Visible())
      Array.from(btn('rModes').children).find(b=>b.textContent===old)?.click();
  }
  function navigation(s,item){
    const i=s.index;
    btn('rTag').textContent=item.piece?'응답 #'+item.source.response.number+' · '+item.piece.order+' / '+item.pieceCount+'편':'응답 '+(i+1)+'  ·  '+item.key;
    btn('rPrev').disabled=i===0;
    btn('rNext').disabled=i===s.units.length-1;
    btn('rPosition').textContent=(i+1)+' / '+s.units.length+(s.readyList&&!s.byResponse?' 항목':' 응답');
  }

  function pick(index,restore=0){
    const s=session,item=s.units?.[index];
    if(!item) return;
    entries.children[s.index]?.removeAttribute('aria-current');
    if(!s.readyList&&s.units[s.index]?.id!==item.id&&s.resume?.id!==item.id)s.resume=null;
    s.index=index;
    entries.children[index].setAttribute('aria-current','true');
    const {request,response}=item.source;
    btn('rTag').textContent='응답 '+(index+1)+'  ·  '+item.key;
    btn('rSource').textContent=(item.projection?.applied?'독서용 정리본':'응답 원문')+'  #'+response.number;
    heading(item,true);
    btn('rHead').scrollTop=0;
    btn('rSummary').textContent='요청 원문  #'+request.number;
    btn('rOriginal').textContent=request.text || item.source.inputs[0]?.text || '텍스트 없음';
    btn('rRequest').open=false;
    showLink(item);
    navigation(s,item);
    page.scrollTop=v5Visible()?0:Math.round(Math.max(0,page.scrollHeight-page.clientHeight)*restore);
    if(shelf.normal())return;
    if(shelf.inspecting()||v5Slot?.mode==='proof'){
      revealRow();queueV5(item);return;
    }
    s.position={id:item.id,sourceId:item.sourceId,uid:item.uid,fraction:restore};
    s.dirty=true;
    track();
    revealRow();
    queueV5(item);
  }
  function refreshReader(){
    if(!reader.open) return;
    const s=session;
    readerStatus();
    if(s.drawn===s.visible) return;
    s.drawn=s.visible;
    s.units=savedUnits(s);
    s.responses=s.units;
    s.readyList=false;
    s.resume=s.position;
    btn('listTools').hidden=true;
    scheduleAuthors(s);
    drawRows(s);
    if(!s.units.length)return;
    const pos=s.position;
    const target=s.units.findIndex(u=>u.id===pos?.id);
    const index=target<0?Math.min(s.index||0,s.units.length-1):target;
    pick(index,target>=0 && pos.sourceId===s.units[index].sourceId?pos.fraction:0);
  }
  function drawRows(s){
    const flagged=new Set(s.units.filter(u=>u.flag).map(u=>u.id)).size;
    btn('rFind').hidden=!flagged;
    btn('rFind').textContent='연결 찾기 '+flagged;
    const n=s.units.length;
    btn('rPane').hidden=btn('rSide').hidden=!n;
    btn('rMenu').disabled=!n;
    btn('rEmpty').hidden=!!n;
    btn('rCount').textContent=n+'건'+(s.checks?.length?' · 미확정 '+s.checks.length:'');
    const byPiece=s.readyList&&!s.byResponse;
    btn('listLabel').textContent=byPiece?'개별 일기':s.readyList?'저장된 응답':'일기 분석 중';
    if(byPiece){
      const pending=s.units.filter(c=>!c.list).length;
      btn('rCount').textContent=(n-pending)+'편'+(pending?' · 보류 '+pending:'');
    }
    entries.replaceChildren();
    if(!n) {
      clearV5();
      btn('rCheck').replaceChildren(); btn('rModes').replaceChildren(); btn('rDecision').textContent='';
      btn('rText').textContent=btn('rOriginal').textContent=btn('rHeading').textContent='';
      return;
    }
    s.units.forEach((item,i)=>{
      const row=line(entries,'button','');
      const title=item.list?.title||item.label;
      const top=item.list?[dateLabel(item.list.date),'#'+item.source.response.number+(item.pieceCount>1?' · '+item.piece.order+'/'+item.pieceCount:'')].filter(Boolean).join('　'):
        item.unresolved?'분리 보류 · #'+item.source.response.number:'응답 '+(i+1)+'  ·  '+item.key;
      row.setAttribute('aria-label',title+' · '+top);
      line(row,'span',top).className='rKicker';
      line(row,'span',title).className='rTitle';
      if(item.list?.classification.state==='review'&&s.titles?.[item.uid])line(row,'span',item.classification.group).className='rFlag';
      if(item.flag) line(row,'span',item.flag).className='rFlag';
      if(item.preview)line(row,'span',item.preview).className='rExcerpt';
      row.onclick=()=>{
        if(narrow.matches) fold(true);
        s.resume=null; if(i!==s.index||v5Visible()){if(item.list&&v5Slot?.mode!=='proof')clearV5();pick(i)}
        if(narrow.matches) page.focus({preventScroll:true});
      };
    });
  }
  function readerStatus(){
    const s=session,busy=!!run?.busy,waiting=s.loading||s.writing;
    const action=busy?'중단':s.book?'갱신':'수집';
    btn('rSyncLabel').textContent=action;
    btn('rSync').classList.toggle('stop',busy);
    btn('rSync').disabled=!!waiting;
    const notice=s.error || s.readError || (!s.settingsOK?'설정 저장소를 확인해 주세요.':
      busy?'수집 중 · '+run.d.uniqueRows+'개 조회':s.writing?'저장 중…':
      run && !run.d.complete?'미완료 · '+run.d.status:
      s.notice||'');
    btn('rNotice').textContent=notice;
    shelf.changed();
    btn('rNotice').hidden=!notice;
    btn('rEmptyTitle').textContent=s.loading?'일기장을 여는 중입니다':busy?'대화를 확인하고 있습니다':
      !canRefresh(s)?'일기 단축어를 등록하세요':s.book?'표시할 응답이 없습니다':'첫 일기를 불러오세요';
    btn('rHelp').textContent=!canRefresh(s)?'이 방에서 일기를 요청할 때 사용하는 단축어를 설정해 주세요.':
      s.unlinked?'연결하지 못한 요청이 있습니다. 관리에서 수집 결과를 확인하세요.':
      s.book?'단축어 설정을 확인하거나 갱신해서 새 기록을 찾아보세요.':'이 방에서 등록한 단축어를 찾아 응답 원문을 모아 드립니다.';
    btn('rAction').textContent=busy?'중단':!canRefresh(s)?'단축어 설정':s.unlinked||s.error?'수집 관리':action;
    btn('rAction').disabled=!!waiting;
    fillFirst(s);
  }
  function closeReader(){
    if(trial)return trial.finish(false);
    dock(false,false);
    shelf.leave();
    if(v5Slot?.mode==='proof')clearV5();
    proofState=null;
    clearTimeout(pendingV5);
    remember(session);
    popover(false);
    if(reader.open) {
      if(reader.close) reader.close();
      else reader.removeAttribute('open');
    }
    btn('open').hidden=false;
  }

  // First visit: keep the history in memory until the user chooses commands.
  function suggestions(m){
    const found=new Set();
    if(m.role!=='user')return found;
    for(const f of inputs(m.raw)){
      const s=clean(f.text.replace(/<\/?(?:p|div|span|strong|br)\b[^>]*>/gi,' ').replace(/&nbsp;/gi,' ').replace(/&#(?:47|x2f);/gi,'/'));
      const offer=value=>{
        const name=slashName(value);
        if(name.length>1&&name.length<=100&&!/[\r\n]/.test(name)&&detect(f.text,[name],f.shortcut))found.add(name);
      };
      for(const hit of s.matchAll(token))offer(hit[2]);
      if(f.shortcut)offer(s);
      for(const hit of s.replace(token,' ').matchAll(/(?:^|[\s([{,!:;?。])[*_]*\/ *([^\s:!?,;)\]}。/<>*]{1,99})/gu))
        offer(hit[1].replace(/[._]+$/,''));
    }
    return found;
  }
  function fillFirst(s){
    const first=!s.book&&!run&&!s.loading;
    btn('firstSetup').hidden=!first;
    if(!first)return;
    btn('rEmptyTitle').textContent='이 방의 일기 단축어';
    btn('rHelp').textContent='사용할 단축어를 고르거나 직접 입력하세요. 수집하면 이 방에 저장됩니다.';
    btn('rAction').textContent='수집';
    if(!s.startup){
      s.startup={counts:new Map(),controls:new Map(),scanned:0};
      btn('firstMore').open=false;
      btn('firstExtra').value='';
      btn('firstList').replaceChildren();btn('firstOther').replaceChildren();
      btn('firstProgress').textContent=trial?'테스트 중 · 수집을 눌러야 대화를 읽습니다.':'대화에서 단축어를 찾고 있습니다…';
      btn('firstError').textContent='';
      for(const k of keys)addFirst(s,slashName(k),true);
    }
    for(const [name,c] of s.startup.controls)if(c.fixed&&!keys.some(k=>slashName(k)===name)){
      c.fixed=false;c.input.disabled=false;c.input.checked=false;
    }
    for(const k of keys)addFirst(s,slashName(k),true);
  }
  function addFirst(s,name,fixed=false){
    const {controls,counts}=s.startup;
    let c=controls.get(name);
    if(!c){
      const main=fixed||/일기|다이어리|일지|diar(?:y|ies)|journal/i.test(name);
      const label=line(btn(main?'firstList':'firstOther'),'label','');
      const input=line(label,'input','');input.type='checkbox';input.value=name;
      const title=line(label,'span',name);
      c={input,title,label};controls.set(name,c);
    }
    if(fixed){
      c.input.checked=c.input.disabled=c.fixed=true;
      if(c.label.parentElement!==btn('firstList'))btn('firstList').append(c.label);
    }
    c.title.textContent=name+(counts.has(name)?' · '+counts.get(name)+'회':'')+(c.fixed?' · 등록됨':'');
    const n=btn('firstOther').childElementCount;
    btn('firstMore').hidden=!n;
    btn('firstToggle').textContent='다른 단축어 후보 '+n+'개';
  }
  function discover(s){
    const state=s.startup;
    if(!state||state.scan||run||s.book)return;
    const scan=state.scan=newRun(s.id);
    collect(scan,()=>{
      if(session!==s||room()!==s.id||state.scan!==scan)return;
      if(run===scan)return collected(scan);
      if(run)return;
      while(state.scanned<scan.rows.length){
        for(const name of suggestions(scan.rows[state.scanned++])){
          state.counts.set(name,(state.counts.get(name)||0)+1);addFirst(s,name);
        }
      }
      const count=state.counts.size;
      btn('firstProgress').textContent=scan.busy?'탐색 중 · '+state.scanned+'개 메시지':
        scan.d.complete?(count?'탐색 완료 · 후보 '+count+'개':'발견한 단축어가 없습니다. 직접 입력해 주세요.'):
        '탐색 미완료 · '+scan.d.status+' · 수집 시 다시 시도합니다.';
      btn('firstStop').hidden=!scan.busy;
      shelf.progress();
    });
  }
  function firstOpen(){
    const s=session;
    if(!reader.open||s.loading||s.id!==room())return;
    fillFirst(s);
    if(trial||s.firstTimer)return;
    s.firstTimer=setTimeout(()=>{
      s.firstTimer=null;
      if(s!==session||!reader.open||room()!==s.id)return;
      if(shelf.archiving())return;
      if(!s.castStarted){
        s.castStarted=true;
        try{closeCast.background()}catch{}
      }
      discover(s);
    },120);
  }
  function firstCollect(){
    const s=session;
    if(s.loading||s.writing||s.id!==room())return;
    if(run?.busy)return btn('stop').click();
    if(!s.book&&!run&&s.startup){
      const picks=[...s.startup.controls.values()].filter(c=>c.input.checked&&!c.fixed).map(c=>c.input.value);
      const extra=commands(btn('firstExtra').value).map(slashName).filter(k=>k.length>1);
      const fresh=[...new Set([...picks,...extra])].filter(k=>!keys.some(x=>slashName(x)===k));
      if(!keys.length&&!fresh.length){
        btn('firstError').textContent='한 가지 이상 선택하거나 입력하세요.';
        btn('firstExtra').focus();return;
      }
      if(fresh.length){
        btn('local').value+='\n'+fresh.join('\n');
        settings(true);
      }
      return btn('start').click();
    }
    if(!canRefresh(s))return manage(true);
    s.recent=true;
    try{btn('start').click()}finally{s.recent=false}
  }
  btn('firstStop').onclick=()=>session.startup?.scan?.ac.abort();
  function collected(current){
    if(run!==current||active!==room())return;
    if(!current.busy){
      if(session.startup?.scan===current)session.startup.scan=null;
      current.completedAt=Date.now();
      current.choices=new Map();
      for(const [q,a] of session.picks){
        if(current.seen.has(q)&&current.seen.has(a))current.choices.set(current.seen.get(q),current.seen.get(a));
      }
    }
    render();
  }


  function showReader(){
    if(!active || active!==room()) return reset();
    // Use cached profiles for the first list. Network refresh remains deferred.
    if(!trial&&session.castStamp==null)closeCast.prime();
    panel.hidden=true;
    btn('open').hidden=true;
    if(!reader.open) {
      if(reader.showModal) reader.showModal();
      else reader.setAttribute('open','');
    }
    if(!session.drawn || narrow.matches) fold(narrow.matches);
    sizeReader(session.fontSize);
    refreshReader();
    firstOpen();
    revealRow();
    // Opening an already drawn list can bypass pick().
    const selected=session.units?.[session.index];
    if(selected&&!shelf.normal()) queueV5(selected);
    page.focus({preventScroll:true});
  }
  // Keep the original management controls and all of their listeners in the dialog.
  btn('rMain').prepend(panel);
  btn('rManage').setAttribute('aria-controls','dock');
  btn('rManage').setAttribute('aria-expanded','false');
  let docking=false,dockFrame=0,autoFold=false;
  function dock(open,focus=true){
    if(open===!panel.hidden)return;
    const scrolls=[page,entries,...btn('rStructure').querySelectorAll('*')].filter(n=>n===page||n===entries||n.scrollTop||n.scrollLeft)
      .map(n=>[n,n.scrollTop,n.scrollLeft]);
    docking=true;
    if(open){
      autoFold=window.innerWidth<=1230&&!reader.classList.contains('fold')&&!!session.units?.length;
      if(autoFold)reader.classList.add('fold');
    }else if(autoFold){reader.classList.remove('fold');autoFold=false}
    reader.classList.toggle('managed',open);panel.hidden=!open;
    btn('rManage').setAttribute('aria-expanded',String(open));
    btn('rMenu').setAttribute('aria-expanded',String(!reader.classList.contains('fold')));
    if(focus)btn(open?'close':'rManage').focus({preventScroll:true});
    for(const [node,y,x] of scrolls){node.scrollTop=y;node.scrollLeft=x}
    clearTimeout(dockFrame);dockFrame=setTimeout(()=>{docking=false},60);
  }
  function manage(config=false){
    if(!reader.open)showReader();
    dock(config||panel.hidden);
    if(config){btn('config').open=true;btn('common').focus()}
  }
  // A modal backdrop reports the dialog itself as the pointer target.
  let press=null;
  function outside(e){
    const r=reader.getBoundingClientRect();
    return e.target===reader&&(e.clientX<r.left||e.clientX>=r.right||e.clientY<r.top||e.clientY>=r.bottom);
  }
  reader.addEventListener('pointerdown',e=>{
    press=e.isPrimary!==false&&e.button===0&&outside(e)?{id:e.pointerId,x:e.clientX,y:e.clientY}:null;
  },true);
  reader.addEventListener('pointermove',e=>{
    if(press&&(!outside(e)||Math.hypot(e.clientX-press.x,e.clientY-press.y)>10))press=null;
  },true);
  reader.addEventListener('pointercancel',()=>{press=null},true);
  reader.addEventListener('pointerup',e=>{
    if(!press||press.id!==e.pointerId||!outside(e)||Math.hypot(e.clientX-press.x,e.clientY-press.y)>10)press=null;
    else press.up=true;
  },true);
  reader.addEventListener('click',e=>{
    const valid=press?.up&&outside(e);press=null;
    if(!valid)return;
    e.preventDefault();e.stopImmediatePropagation();
    if(shelf.normal())shelf.outside();
    else closeReader();
  },true);


  btn('rMenu').onclick=()=>fold(!reader.classList.contains('fold'));
  btn('rManage').onclick=()=>manage();
  btn('rExit').onclick=closeReader;
  btn('rSync').onclick=firstCollect;
  btn('rAction').onclick=()=>!run?.busy && session.book && canRefresh(session) && (session.error||session.unlinked)?manage():firstCollect();
  btn('rPrev').onclick=()=>pick(session.index-1);
  btn('rNext').onclick=()=>pick(session.index+1);
  btn('rSize').onclick=()=>popover(btn('rPopover').hidden);
  for(const [name,step] of [['rLess',-1],['rMore',1],['rDefault',0]]) btn(name).onclick=()=>{
    const before=page.clientHeight?ratio():session.position?.fraction||0;
    sizeReader(step?session.fontSize+step:null,true);
    page.scrollTop=before*(page.scrollHeight-page.clientHeight);
    if(session.units?.length) track();
  };
  page.addEventListener('scroll',track,{passive:true});
  reader.addEventListener('click',e=>{
    if(!btn('rPopover').contains(e.target) && e.target!==btn('rSize')) popover(false);
  });
  reader.addEventListener('cancel',e=>{
    if(shelf.normal()){e.preventDefault();shelf.escape();return}
    if(!panel.hidden){e.preventDefault();dock(false);return}
    e.preventDefault();
    if(!btn('rPopover').hidden) popover(false);
    else if(narrow.matches && !reader.classList.contains('fold')) fold(true);
    else closeReader();
  });
  reader.addEventListener('keydown',e=>{
    if(shelf.normal()||panel.contains(e.target)){e.stopPropagation();return}
    e.stopPropagation();
    if(e.ctrlKey||e.altKey||e.metaKey||e.shiftKey||!page.clientHeight||!btn('rPopover').hidden) return;
    if(e.target.closest('input,select,textarea'))return;
    if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
      e.preventDefault();
      pick(session.index+(e.key==='ArrowRight'?1:-1));
    }
  });
  let foldedBeforeMobile=false;
  narrow.addEventListener?.('change',()=>{
    if(narrow.matches)foldedBeforeMobile=reader.classList.contains('fold')&&!autoFold;
    fold(narrow.matches||foldedBeforeMobile);
  });
  page.addEventListener('keydown',e=>{if(e.key===' ' && e.target===page) e.stopPropagation();});
  function savedStatus() {
    const s=session,b=s.book;
    btn('library').textContent='저장 일기 '+s.visible.length;
    btn('start').textContent=b?'전체 갱신':run?'다시 수집':'수집 시작';
    btn('start').disabled=!!run?.busy || s.loading || !!s.writing;
    const lines=[];
    showIssues(s);
    if(b) {
      if(b.partial)lines.push('최근 갱신 · 마지막 전체 확인 '+new Date(b.fullAt).toLocaleString('ko-KR'));
      lines.push('마지막 정상 수집 완료 · '+new Date(b.completedAt).toLocaleString('ko-KR'));
      lines.push('일기 '+s.visible.length+' · 설정 제외 '+s.excluded+' · 요청 삭제·경로 이탈 등 미확인 '+s.deleted+' · 미연결 '+s.unlinked);
    } else if(!s.error) lines.push(s.loading?'저장 기록 확인 중…':'아직 정상 저장한 기록이 없습니다.');
    if(!s.settingsOK && active) lines.push('단축어 설정 오류 · 저장 보류');
    if(s.error) lines.push(s.error);
    else if(s.writing) lines.push('저장 중…');
    else if(s.notice) lines.push(s.notice);
    const d=b?.continuation;
    if(d) lines.push('저장 전체 · 후속 연결 '+d.linked+'건 · 후보 '+d.candidates+'조각 · 첫 응답 미확정 '+d.uncertainStart+'건');
    else if(b) lines.push('후속 조각 미판정 · 갱신 필요');
    if(b?.diary)lines.push('저장 전체 · 요청 '+b.diary.requests+'건 · 연결 '+b.diary.linked+'건 · 미연결 '+b.diary.unlinked+'건');
    const q=b?.lastQuery;
    if(q)lines.push('마지막 저장 시 조회 · '+(q.scope==='recent'?'최근 ':'전체 ')+q.uniqueRows+'개 · 후속 연결 '+q.continuation.linked+'건');
    else if(b?.legacyRange)lines.push('이전 버전 · 최근 조회 범위 기록 없음');
    const p=b?.livePath;
    if(p?.multiple) lines.push('복수 후보 '+p.multiple+'건 · 경로 선택 '+p.selected+' · 직접 선택 '+p.manual+' · 보류 '+p.unresolved);
    btn('storage').textContent=lines.join('\n');
    btn('storage').className=s.error?'error':'';
    btn('retry').hidden=!(s.error && !s.loading && !s.writing && s.loaded && eligible(run) && !s.stale);
    btn('copy').disabled=!run && !b?.continuation;
    btn('library').disabled=!b;
    refreshReader();
    for(const name of ['all','pairs','missing','hints']) btn(name).disabled=!run || run.busy;
  }
  function loadRoom(s) {
    s.loading=true;
    s.ready=library(s.id).then(async({book,picks,position,catalog,edits})=>{
      if(position) s.position=position;
      if(!Array.isArray(picks) || book?.entries.some(e=>!Array.isArray(e.inputs) || !e.request?.id))
        throw new Error('schema');
      if(book&&!book.diary){
        const counts=savedCounts(book.entries);
        book.diary=counts.diary;
        if(book.partial)Object.assign(book,counts);
        if(book.partial&&!book.lastQuery)book.legacyRange=true;
      }
      s.book=book;
      s.picks=picks;
      if(session!==s)return;
      installIndex(s,{catalog,edits,position});
      if(book&&catalog?.format===INDEX_FORMAT){
        try{
          const legacy=titlesFor(s),missing={};
          for(const group of Object.values(catalog.groups))for(const r of group.rows){
            if(legacy[r.legacy]&&!edits[r.uid])missing[r.uid]={title:legacy[r.legacy]};
          }
          if(Object.keys(missing).length){
            const result=await library(s.id,stored=>{
              verifyRevision(s,stored);
              return {edits:{...edits,...missing,version:(edits.version||0)+1}};
            });
            installIndex(s,result);
          }
        }catch(err){s.error='이전 제목 확인 실패 · '+storageError(err)}
      }else if(book){
        try{
          const updated=await indexBook(s,book,keys.slice(),position);
          const result=await library(s.id,stored=>{
            verifyRevision(s,stored);
            return {catalog:updated.catalog,edits:updated.edits,position:updated.position};
          });
          installIndex(s,result);
        }catch(err){
          s.error='개별 일기 저장 실패 · 기존 자료 유지 · '+storageError(err);
          s.stale=true;
        }
      }
      if(session!==s)return;

      filterSaved(s);
      s.loaded=true;
      if(book && !run) {view='library';showRows(0);}
    }).catch(e=>{
      s.loaded=false;
      s.book=null;
      s.visible=[];
      s.picks=[];
      s.error='불러오기 실패 · '+storageError(e);
    }).finally(()=>{
      s.loading=false;
      if(session===s){savedStatus();firstOpen()}
    });
  }
  function persist() {
    const s=session,current=run;
    if(!current || current.busy || !current.d.complete || !s.loaded || s.stale) return;
    if(current.d.partial&&current.baseline?.revision!==s.book?.revision&&current!==s.authorRun)return;
    if(!eligible(current) || !s.settingsOK || (!current.rows.length&&s.book?.count)) {
      current.d.storage='withheld';
      s.notice='자동 저장 보류 · '+(current.d.cursorPresent?'종료 위치 불일치':
        !current.d.uniqueRows?'화면과 달리 빈 응답':'기록과 설정 경고를 확인하세요');
      savedStatus();
      return;
    }
    if(current.d.partial&&s.book?.commands!==JSON.stringify(keys)){
      s.notice='설정 변경 · 전체 갱신으로 과거 기록을 확인하세요.';savedStatus();return;
    }
    const commands=keys.slice();
    const snap=buildBook(current);s.savingBook=true;
    snap.lastQuery=querySummary(current);
    const choices=[...(current.choices||[])].map(([q,a])=>[q.id,a?.id||null]);
    s.writing++;
    s.error='';
    savedStatus();
    // 같은 탭의 빠른 재분석은 순서대로 커밋한다. 이전 탭의 결과로 새 버전을 덮지 않는다.
    s.queue=s.queue.then(async()=>{
      if(s.stale) return;
      try {
        if(session!==s||s.id!==room())return;
        const merged=new Map(s.picks);
        for(const [q,a] of choices){if(a)merged.set(q,a);else merged.delete(q)}
        const next=reconcileBook(s.book,snap,current,merged);
        next.commands=JSON.stringify(commands);
        next.authorEvidence=AuthorEvidence.capture(s.book,next,current,commands);
        RoomOwner.capture(s.book,next,current.rows);
        const indexed=await indexBook(s,next,commands,s.resume||s.position);
        next.changes=recordChanges(s,next,indexed);
        const result=await library(s.id,stored=>{
          verifyRevision(s,stored);
          return {book:next,picks:[...merged],catalog:indexed.catalog,edits:indexed.edits,position:indexed.position};
        });
        const previous=readerInSync(s)?authorSnapshot(s.authors):null;
        s.book=result.book;
        installIndex(s,result);
        s.authorRun=current;
        s.picks=result.picks;
        const d=s.book.delta,stats=indexed.stats;
        s.notice=(current.d.partial?'최근 갱신':'전체 확인')+' 저장 완료 · 새 일기 '+stats.added+'편 · 변경 '+stats.changed+'편 · 전체 '+stats.total+'편'+
          (indexed.reset?' · 읽던 문단을 찾지 못해 처음으로 이동했습니다.':'')+
          (s.catalog.issues.length?' · 관리에서 이전 편집 정보 확인':'');
        s.comparison=previous?{book:s.book,previous,notice:s.notice}:null;

        s.error='';
        current.d.storage='saved';
        if(session===s) {
          filterSaved(s);
          if(view==='library') showRows(offset);
        }
      } catch(e) {
        s.stale=e?.message==='stale';
        s.error='저장 실패 · 기존 저장본 유지 · '+storageError(e);
        current.d.storage='failed';
      } finally {
        s.writing--;s.savingBook=false;
        if(s===session) savedStatus();
      }
    });
  }
  btn('retry').onclick=persist;
  function updateAnalysis() {
    if(run && !run.busy) analyze(run,keys,null,session.importedCommands);
    const s=run?.d.diary;
    btn('totals').textContent=!canRefresh(session) ? '단축어 설정에서 사용할 명령을 등록하세요.' :
      !s ? '등록 단축어 '+keys.length+'개 · 수집 후 자동 분석' :
      (run.d.partial?'최근 조회 구간 · ':run.d.complete?'':'미완료 구간 · ')+'요청 '+s.requests+' · 연결 '+s.linked+' · 미연결 '+s.unlinked;
    btn('copy').textContent='진단 복사';
    box.hidden=true;
    box.value='';
  }
  const items=()=>view==='library'?session.visible:view==='all'?run?.rows||[]:view==='hints'?run?.unmatched||[]:view==='pairs'?run?.results||[]:
    (run?.results||[]).filter(u=>u.reason);
  function line(parent,tag,text) {
    const node=document.createElement(tag);
    node.textContent=text;
    parent.append(node);
    return node;
  }
  function message(parent,m) {
    const card=document.createElement('article');
    card.className=m.role;
    line(card,'small','#'+m.number+'  '+({user:'사용자',ai:'AI',other:'기타·미확인'})[m.role]
      +'  ·  '+(Number.isFinite(m.time) ? new Date(m.time).toLocaleString('ko-KR') : '시간 미확인'));
    line(card,'pre',m.text || '〔텍스트 없음〕');
    const u=view==='library'?null:run.users.get(m);
    if(u?.hit) {
      line(card,'strong',u.hit.key+' · '+u.hit.path);
      if(u.hit.text!==m.text) line(card,'pre',u.hit.text);
    }
    if (u || m.complex || !m.text) {
      const details=document.createElement('details');
      line(details,'summary',u?'단축어 진단 · 입력 필드':'본문 데이터 보기');
      details.ontoggle=()=>{
        if(!details.open || details.children.length>1) return;
        if(u) {
          line(details,'small','이 화면에서만 원문 표시 · 진단 복사에서 제외');
          for(const f of u.fields) {
            line(details,'strong',f.path);
            line(details,'pre',f.text);
          }
          line(details,'small','필드 목록 · '+Object.keys(m.raw).join(', ')+' / metadata · '+Object.keys(m.raw.metadata||{}).join(', '));
        }
        if(m.complex || !m.text) line(details,'pre',JSON.stringify([m.raw.content,m.raw.message,m.raw.text,m.raw.parts],null,2));
      };
      card.append(details);
    }
    parent.append(card);
  }
  function showRows(start) {
    btn('all').textContent=run?.d.partial?'최근 대화':'전체 대화';
    const data=items(), n=run?.busy && view!=='library'?0:data.length;
    for(const name of ['library','all','pairs','missing','hints']) btn(name).setAttribute('aria-pressed',String(view===name));
    offset=Math.max(0,Math.min(start,Math.max(0,n-1)));
    const end=Math.min(n,offset+size);
    list.hidden=el('nav').hidden=!n;
    btn('first').disabled=btn('prev').disabled=!offset;
    btn('last').disabled=btn('next').disabled=end===n;
    btn('range').textContent=n ? (offset+1)+'–'+end+' / '+n+' · 과거 → 최신' :
      view==='library' ? '저장된 일기가 없습니다. 단축어를 확인하고 갱신해 주세요.' :
      run?.busy ? '완료하거나 중단하면 과거순으로 표시합니다.' :
      run && view!=='all' ? (view==='pairs'?'감지한 요청이 없습니다.':view==='hints'?'미감지 후보가 없습니다.':'미연결 요청이 없습니다.') : '';
    list.replaceChildren();
    for(let i=offset;i<end;i++) {
      if(view==='library') {
        const item=data[i], pair=line(list,'div','');
        pair.className='pair';
        message(pair,item.request);
        line(pair,'strong','↳ '+item.method);
        message(pair,item.response);
        continue;
      }
      if(view==='all') { message(list,data[n-1-i]); continue; }
      const u=data[i], pair=line(list,'div','');
      pair.className='pair';
      const go=line(pair,'button','#'+u.m.number+' 주변 대화 보기');
      go.onclick=()=>{
        view='all';
        showRows(Math.max(0,u.m.number-2-(run.offset||0)));
      };
      message(pair,u.m);
      if(view==='hints') {
        line(pair,'small','슬래시 또는 단축어 필드가 있지만 등록어와 일치하지 않습니다.');
        continue;
      }
      line(pair,'strong',u.reason?'미연결 · '+u.reason:'↳ '+u.pair.method);
      if(u.pair) message(pair,u.pair.a);
      if(u.link) line(pair,'small',summarizeLink(u.link)+' · '+stopText(u.link));
      if(u.path) line(pair,'small',pathText(u.path));
      if(!u.block && u.options.length>1) {
        const choose=a=>{
          if(!run || run.busy || active!==room()) return;
          run.choices??=new Map();
          if(a) run.choices.set(u.m,a);
          else run.choices.set(u.m,null);
          updateAnalysis();
          persist();
          showRows(offset);
        };
        if(u.pair?.method==='직접 선택') line(pair,'button','선택 해제').onclick=()=>choose(null);
        else {
          line(pair,'small','후보를 확인하세요. 정상 저장 시 선택한 응답도 기억합니다.');
          for(const {a} of u.options) {
            const option=line(pair,'details','');
            line(option,'summary','후보 #'+a.number+' · '+a.text.slice(0,42));
            message(option,a);
            const pick=line(option,'button','이 응답 연결');
            pick.disabled=!!a.pending || !a.text.trim();
            pick.onclick=()=>choose(a);
          }
        }
      }
    }
    list.scrollTop=0;
  }
  for(const name of ['library','all','pairs','missing','hints']) btn(name).onclick=()=>{
    view=name;
    showRows(0);
  };
  btn('save').onclick=()=>{
    if(!active || active!==room()) return reset();
    settings(true);
    filterSaved(session);
    updateAnalysis();
    persist();
    view=run && !run.busy?'pairs':'library';
    if(!run?.d.complete) session.notice='저장된 요청만 필터링 · 새 단축어 검색은 전체 갱신 필요';
    savedStatus();
    showRows(0);
    if(btn('saved').textContent==='저장 완료') btn('config').open=false;
  };
  function render() {
    const d = run?.d, busy = !!run?.busy;
    btn('title').textContent = '모아봄 · 방 …'+active.slice(-6);
    savedStatus();
    btn('copy').disabled = !run && !session.book?.continuation;
    btn('stop').disabled = !busy;
    launchText.textContent = busy ? '수집 중 '+d.uniqueRows+'개' : '일기장';
    btn('status').textContent = d ? (busy || d.complete ? '' : '미완료 · ')+d.status : '';
    btn('info').textContent = !d ? '' :
      d.pages+'묶음 · '+d.uniqueRows+'개 · 중복 제외 '+d.duplicates+'개\n사용자 '+d.user+' · AI '+d.ai+' · 기타 '+d.other+
      '\n'+(d.matched ? '시작 화면과 일치 '+d.matched+'개 · 그 이전 '+d.older+'개' : '시작 화면 ID 비교 불가');
    const flags = {noId:'ID 없음',conflicts:'중복 내용 차이',timeUnknown:'시간 없음',ties:'동일 시각',reversedTime:'시간 역전',empty:'빈 본문',complex:'복합 본문',pending:'생성 중·오류'};
    const warnings = d ? Object.keys(flags).filter(k => d[k]).map(k => flags[k]+' '+d[k]) : [];
    if (d && !busy && !d.complete) warnings.push(session.book?'저장 일기 유지 · 이번 조회는 미저장':'이번 조회는 미저장');
    btn('warn').hidden = !warnings.length;
    btn('warn').textContent = warnings.join(' · ');
    if(busy && run.rows.length) return;
    updateAnalysis();
    if(!busy && run?.d.complete) {
      view=canRefresh(session)?'pairs':'all';
      persist();
    } else if(session.book) view='library';
    if(!busy || view!=='library') showRows(0);
  }
  const closeCast=(()=>{
/* Moabom cast candidates 0.1.2 | local, no storage or network.
   Pass ONE work at a time. Each source is a separate text block.
   Results are candidates, never automatic diary credits. */
function extractCast(sources) {
  const norm = s => s.normalize('NFKC').trim().replace(/\s+/g,' ');
  const key = s => norm(s).toLowerCase();
  const korean = /^[가-힣]{1,10}(?: [가-힣]{1,10}){0,3}$/;
  const latin = /^[A-Z][A-Za-z'’.-]*(?: [A-Za-z'’.-]+){0,5}$/;
  const jp = /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}々ー ]+$/u;
  const people = [], byName = new Map();
  for (const [index,source] of sources.entries()) {
    const lines=source.text.split(/\r\n?|\n/).map(norm);
    const affiliated=/^([가-힣 ]{2,25})\s*\/\s*([^/]{1,30}?)\s*소속$/;
    const roster=new Set(lines.filter(l=>affiliated.test(l)).map(l=>l.match(affiliated)[1].trim())).size>=2;
    const roleHeader=/^(?:[➣▶•◆]\s*)?〘[^〘〙]{1,32}〙$/u;
    const hierarchy=lines.filter(l=>roleHeader.test(l)).length>=2;
    let group=false,cast=false,ended=false;
    lines.forEach((line,i)=>{
      if(!line||ended)return;
      if(/^(?:이 스토리와 비슷해요|사용자 랭킹|추천작)$/.test(line)){ended=true;return;}
      const next=lines.slice(i+1,i+5).filter(Boolean).join(' ');
      const profile=/^(?:[·▪⇢-]\s*)?(?:기본|외형|성격|\d{1,3}\s*세|\d{4}[./-]|\d{2}[./]|\d{2,3}\s*cm|.{0,15}대 (?:중|초|후)반|\?{2,})/.test(next);
      function add(name,alt,rule,review=false,nicks=[]){
        name=norm(name);
        if(!korean.test(name)||/^(?:이름|나이|성별|가족|친구|성격|직업|외형|배경|상태창|세계관|플레이 가이드|주인공|등장인물|캐릭터|사용자|제작자|시작 설정|소속|본명|특징|국적|취미|관계|설명)$/.test(name))return;
        const aliases=[alt,...nicks].filter(Boolean).map(norm).filter(a=>a!==name&&(latin.test(a)||jp.test(a)||korean.test(a)));
        const id=key(name);
        if(!byName.has(id)){const p={name,aliases:[],evidence:[],review:true};people.push(p);byName.set(id,p);}
        const p=byName.get(id);
        p.review=p.review&&(review||name.length===1);
        for(const a of aliases)if(!p.aliases.includes(a))p.aliases.push(a);
        p.evidence.push({source:source.id??index,line:i+1,rule,aliases});
      }
      if(/^(?:[■#👥\s]*)(?:등장인물|캐릭터|인물 소개|NPC)\s*[:：]?$/.test(line)){cast=true;group=false;return;}
      if(/^(?:가족|친구|동료|주변인물|지인)(?:\s*\(.*\))?$/.test(line)){group=true;return;}
      if(/^(?:시리즈|업데이트 정보|추천작|이 스토리와 비슷해요|시작\s*설정|프롬에 없는|세계관|주의사항)/.test(line)){group=cast=false;return;}
      let m;
      if((m=line.match(/^(?:\p{Extended_Pictographic}\uFE0F?\s*)?([가-힣 ]{1,32}?)\s*\/\s*\d{1,3}\s*(?:세|살)\s*\/\s*\d{2,3}(?:\.\d+)?\s*cm(?:\s*\/.*)?$/iu))){
        add(m[1],null,'nameAgeHeight',true);return;
      }
      if(hierarchy && roleHeader.test(line)){
        const offset=lines.slice(i+1,i+4).findIndex(x=>x.replace(/[\u3164\u1160\u200b]/gu,'').trim());
        if(offset>=0){
          const person=lines[i+1+offset];
          if(/^[가-힣]{1,8}(?: [가-힣]{1,8}){1,3}$/.test(person)&&!/(?:소개|설명|설정|안내|정보|상황|조직|가문|시작|세계관|배경|없음)$/.test(person)){
            add(person,null,'roleHeader',true);
            const p=byName.get(key(person));
            if(p)p.evidence.at(-1).line=i+2+offset;
          }
        }
        return;
      }
      if(roster&&(m=line.match(affiliated))){
        add(m[1],null,'affiliation',true);return;
      }
      if((m=line.match(/^[■◆◇]\s*([가-힣 ]+?)\s*\(코드명\s*:\s*([^()]{1,40})\)$/))){
        add(m[1],null,'codeLabel',true);
        const record=byName.get(key(m[1]));
        if(record)record.evidence.at(-1).code=m[2].trim();
        return;
      }
      if((m=line.match(/^(?:[―—-]\s*)?([A-Za-z ]+) ["❝“]([A-Za-z]+)["❞”] ([A-Za-z'-]+) ([가-힣]+) ["❝“]([가-힣]+)["❞”] ([가-힣]+)$/))){
        add(m[4]+' '+m[6],m[1]+' '+m[3],'bilingualNickname',false,[m[2],m[5]]);return;
      }
      if((m=line.match(/^‹\s*([^›]+?)\s*›(.*)$/))){
        const nick=m[1].match(/["❝“]([가-힣]+)["❞”]/);
        add(m[1].replace(/["❝“][가-힣]+["❞”]/,''),null,'bracket',!!m[2]||!profile,nick?[nick[1]]:[]);return;
      }
      const label=/^(?:[-•▪]\s*)?(?:이름|성명|본명)\s*[:|]\s*/;
      const marked=label.test(line), plain=line.replace(label,'');
      if((m=plain.match(/^([가-힣 ]+),\s*(.{1,60})$/))&&(jp.test(m[2])||latin.test(m[2]))&&(marked||profile)){
        add(m[1],m[2],'paired');return;
      }
      if((m=plain.match(/^(?:[◆◇■]\s*)?([가-힣 ]+?)\s*\(([^()]{1,65})\)$/))){
        const alt=latin.test(m[2])||jp.test(m[2])?m[2]:null;
        if(marked||profile||(/^[◆◇]/.test(line)&&alt)|| (alt&&m[1].includes(' ')&&/\d+세/.test(next)))
          add(m[1],alt,'parentheses',!marked&&!profile&&!alt);
        return;
      }
      if(marked){add(plain,null,'label');return;}
      if((m=line.match(/^[■◆◇]\s*([가-힣 ]+?)\s*:\s*(\d{1,3})세/))){
        add(m[1],null,'age',!cast);
        const rec=byName.get(key(m[1])),parts=line.split('/').map(norm);
        if(rec&&parts.length>=4&&latin.test(parts.at(-1)))rec.evidence.at(-1).codeHint=parts.at(-1);
        return;
      }
      const fields=line.split('|').map(norm);
      if(fields.length>=2){
        if(group&&fields.length>=3&&fields[1]&&fields[2])add(fields[0],null,'relation',true);
        else if(fields.length===2&&latin.test(fields[1])&&(profile||/^▪\s*[A-Z0-9_]{2,12}\s+▪\s*(?:\d+대|\?{2,})/.test(next)))add(fields[0],fields[1],'parallel',true);
      }
    });
  }
  // A common last name or abbreviated spelling is never sufficient to join profiles.
  const owners=new Map();
  for(const p of people){
    const spellings=[p.name,...p.aliases];
    p.hints=[...new Set(spellings.flatMap(s=>s.split(' ')).filter(w=>w.length>1&&!spellings.includes(w)&&!(/^[a-z]/.test(w))))];
    for(const s of [...spellings,...p.hints]){
      const k=key(s);if(!owners.has(k))owners.set(k,new Set());owners.get(k).add(p.name);
    }
    const variants=new Set(p.evidence.map(e=>e.aliases[0]).filter(Boolean));
    if(variants.size>1){p.review=true;p.conflict=true;p.aliases=[];p.hints=[];}
  }
  const ambiguous=[];
  for(const [token,set] of owners)if(set.size>1)ambiguous.push({token,names:[...set]});
  for(const p of people){
    p.hints=p.hints.filter(h=>owners.get(key(h)).size===1);
    if([p.name,...p.aliases].some(s=>owners.get(key(s)).size>1))p.review=true;
  }
  // Suggestions only. A short name plus a matching call sign is evidence, not identity.
  const links=[];
  for(const full of people){
    const short=byName.get(key(full.name.split(' ')[0]));
    if(!short||short===full||full.conflict||short.conflict)continue;
    const codes=full.evidence.filter(e=>e.code).map(e=>key(e.code));
    const same=short.evidence.some(e=>e.codeHint&&codes.includes(key(e.codeHint)));
    if(same){
      links.push({short:short.name,full:full.name,reason:'matchingCode',review:true});
      short.review=full.review=true;
    }
  }
  // Keep the original spellings intact. Group only unambiguous code matches for display.
  const codesOf=p=>new Set(p.evidence.map(e=>e.code||e.codeHint).filter(Boolean).map(key));
  const codeOwners=new Map(), firstCounts=new Map();
  for(const p of people){
    for(const code of codesOf(p))codeOwners.set(code,(codeOwners.get(code)||0)+1);
    const first=key(p.name.split(' ')[0]);
    firstCounts.set(first,(firstCounts.get(first)||0)+1);
  }
  const grouped=new Map();
  for(const link of links){
    const short=byName.get(key(link.short)), full=byName.get(key(link.full));
    const codes=codesOf(short);
    link.grouped=firstCounts.get(key(short.name))===2 && codes.size===1 &&
      codesOf(full).size===1 && codeOwners.get([...codes][0])===2;
    if(link.grouped)grouped.set(short.name,full.name);
  }
  const groups=people.filter(p=>!grouped.has(p.name)).map(p=>{
    const short=p.name.split(' ')[0];
    const members=grouped.get(short)===p.name?[p.name,short]:[p.name];
    return {name:p.name,members,review:p.review||members.length>1};
  });
  return {people,ambiguous,links,groups};
}

  // Probe 0.1.1 DOM adapter. Only interact with a matching work and creator-badged rows.
  const all=(root,selector)=>Array.from(root.querySelectorAll(selector));
  const text=e=>{
    const s=String(e?.innerText??e?.textContent??'').trim();
    return /^(null|undefined)$/i.test(s)?'':s;
  };
  const find=(root,selector,label)=>all(root,selector).find(e=>text(e)===label&&e.getBoundingClientRect().width);
  const labels={info:'상세 설명',main:'제작자 댓글',sub:'제작자 답글',guide:'이 방의 플레이 가이드'};
  function locationKey(){
    const m=location.pathname.match(/^\/stories\/([a-z0-9]+)\/episodes\/([a-z0-9]+)\/?$/i);
    return m&&m[2]===room()&&active===room()?{story:m[1],episode:m[2],path:m[0]}:null;
  }
  function rows(panel){
    return all(panel,'[aria-label="댓글 옵션 더보기"]').flatMap(menu=>{
      const bar=menu.parentElement,box=bar?.parentElement,head=box?.firstElementChild;
      if(!head||head===bar)return [];
      const author=all(head,'span').some(s=>!s.children.length&&text(s)==='제작자');
      const replies=bar.querySelector('button[aria-label^="답글"]');
      const body=author?Array.from(box.children).filter(e=>e!==head&&e!==bar).map(text).join('\n').trim():'';
      return [{box,author,replies,body}];
    });
  }
  const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  async function collect(job,keys,progress){
    const result={},path='/detail/'+job.story;
    const valid=()=>current===job&&location.pathname===job.path&&room()===job.episode;
    const guard=()=>{if(!valid())throw Error('중단')};
    async function wait(fn,limit=4500){
      const end=Date.now()+limit;
      do{guard();const v=fn();if(v)return v;await pause(180)}while(Date.now()<end);
      throw Error('표시 시간 초과');
    }
    const put=(k,blocks,note='',state='ok')=>{result[k]={blocks:blocks.filter(Boolean),note,state,time:Date.now()}};
    const failPart=(k,e)=>put(k,[],e.message||'읽기 실패','failed');
    const link=()=>all(document,'a[aria-label="작품 상세로 이동"]').find(a=>a.origin===location.origin&&a.pathname===path);
    const guide=()=>all(document,'[role=dialog]').find(d=>find(d,'h1,h2,h3,[role=heading]','플레이 가이드'));
    try{
      progress('작품 주소 확인 중');
      const href=(await wait(link)).href;
      if(keys.includes('guide')){
        progress('현재 방 가이드 확인 중');
        let clicked=false;
        try{
          if(!guide()){
            if(job.automatic&&!reader.open)throw Error('일기장 닫힘 · 수동 조회 가능');
            if(document.querySelector('[role=dialog]'))throw Error('다른 창이 열려 있음');
            const b=find(document,'button,[role="button"]','플레이 가이드');
            if(!b)throw Error('버튼 없음 · 채팅 사이드 패널을 열고 다시 시도');
            clicked=true;b.click();
          }
          const content=await wait(()=>{
            const s=text(guide()).replace(/^플레이 가이드\s*/,'').replace(/\s*확인$/,'').trim();
            return /^(null|undefined)$/i.test(s)?'':s;
          },3500);
          put('guide',[content]);
        }catch(e){failPart('guide',e)}
        finally{
          const g=clicked&&valid()&&guide();
          if(g)(g.querySelector('button[aria-label="닫기"]')||find(g,'button','확인'))?.click();
        }
      }
      guard();
      if(keys.every(k=>result[k]))return result;
      progress('작품 상세 화면 읽는 중');
      const f=job.frame=document.createElement('iframe');
      f.title='작품 자료 조회';f.tabIndex=-1;f.setAttribute('aria-hidden','true');
      f.style.cssText='position:fixed;left:0;top:0;width:1240px;height:850px;opacity:0;pointer-events:none;z-index:-1';
      f.src=href;document.body.append(f);
      const d=await wait(()=>{const doc=f.contentDocument;return doc&&doc.location.pathname===path&&find(doc,'[role=tab]','정보')&&doc},16000);
      async function open(label){
        const tab=()=>find(d,'[role=tab]',label);
        const selected=()=>{
          const t=tab();
          if(t?.getAttribute('aria-selected')!=='true')return null;
          const p=d.getElementById(t.getAttribute('aria-controls'));
          return p&&!p.hidden&&p;
        };
        for(let attempt=0;attempt<3;attempt++){
          const t=await wait(tab);
          if(!selected()){
            const view=d.defaultView;
            for(const type of ['mousedown','mouseup']){
              t.dispatchEvent(new view.MouseEvent(type,{view,bubbles:true,cancelable:true,button:0,buttons:type==='mousedown'?1:0}));
            }
            if(!selected()&&t.isConnected)t.click();
          }
          try{return await wait(selected,1800)}catch{guard()}
        }
        throw Error(label+' 탭 전환 실패');
      }
      if(keys.includes('info')){
        try{
          const panel=await open('정보');
          const desc=()=>find(panel,'p','상세 설명')?.nextElementSibling;
          try{put('info',[await wait(()=>text(desc()),5000)])}
          catch(e){if(desc()?.querySelector('img'))put('info',[],'이미지만 표시됨');else throw e}
        }catch(e){failPart('info',e)}
      }
      if(!keys.some(k=>k==='main'||k==='sub'))return result;
      progress('댓글 첫 목록 확인 중');
      const panel=await open('댓글');
      const list=await wait(()=>{
        const r=rows(panel).filter(x=>x.replies);
        if(r.length)return r;
        if(/댓글이 없습니다|아직 댓글이 없|첫 댓글을 작성/.test(text(panel))&&!rows(panel).length)return [];
      },10000);
      const posts=list.filter(x=>x.author);
      const scope=list.length?'첫 목록 '+list.length+'건':'댓글 없음';
      if(keys.includes('main'))put('main',posts.map(x=>x.body),scope,posts.some(x=>!x.body)?'partial':'ok');
      if(!keys.includes('sub'))return result;
      const blocks=[];
      let expanded=0,partial=false,limitReached=false;
      for(const row of list.sort((a,b)=>Number(b.author)-Number(a.author))){
        guard();
        const b=row.replies;
        const count=b.getAttribute('aria-label')?.replaceAll(',','').match(/\d+/)?.[0];
        if(!count){partial=true;continue}
        if(+count===0)continue;
        if(expanded>=10){partial=true;limitReached=true;break}
        const thread=row.box.parentElement?.parentElement;
        if(!b.isConnected||!thread||all(thread,'button[aria-label^="답글"]').length!==1){partial=true;continue}
        progress('답글 확인 중 · '+(++expanded)+' / 최대 10묶음');
        if(b.getAttribute('aria-expanded')!=='true')b.click();
        try{
          const children=await wait(()=>{const r=rows(thread).filter(x=>!x.replies);return r.length&&r},3500);
          if(children.length<+count||children.some(x=>x.author&&!x.body))partial=true;
          for(const r of children)if(r.author&&r.body)blocks.push(r.body);
        }catch{partial=true}
      }
      put('sub',blocks,expanded+'묶음 확인'+(limitReached?' · 조회 상한 도달':partial?' · 일부 미확인':''),partial?'partial':'ok');
      result.sub.limitReached=limitReached;
    }catch(e){for(const k of keys)if(!result[k])failPart(k,e)}
    finally{job.frame?.remove();job.frame=null}
    guard();
    return result;
  }


  const dialog=btn('castPanel'),out=btn('castResults'),status=btn('castStatus');
  let current=null,storageWarning=false;
  const names=Object.keys(labels);
  const rules={nameAgeHeight:'이름·나이·키',roleHeader:'직책 아래 이름',affiliation:'소속 명단',codeLabel:'코드명 표기',bilingualNickname:'두 언어로 병기한 별칭',bracket:'꺾쇠 표제',paired:'다른 문자 병기',parentheses:'괄호 병기',label:'이름 항목',age:'나이 포함 프로필',relation:'관계 목록',parallel:'나란히 적은 이름'};
  const key=(job,k)=>'crackHistory.cast.v1.'+job.story+'.'+(k==='guide'?job.episode+'.':'')+k;

  // Successful blocks and a deliberately bounded sample have no automatic expiry.
  const retryDelays=[30,120,720,1440].map(minutes=>minutes*60000);
  function automaticAfter(v){
    if(!v)return 0;
    if(v.state==='ok'||v.state==='partial'&&(v.limitReached||
      (v.limitReached===undefined&&/^10묶음 확인/.test(v.note))))return Infinity;
    const n=Number.isSafeInteger(v.failures)?Math.max(1,v.failures):1;
    return v.time+retryDelays[Math.min(n,retryDelays.length)-1];
  }
  function nextCast(old,v){
    const retry=automaticAfter(v)!==Infinity;
    const failures=retry?Math.min(4,(Number.isSafeInteger(old?.failures)?old.failures:0)+1):0;
    if(old?.blocks.length&&v.state!=='ok'){
      const fresh=new Set(v.blocks);
      const kept=old.blocks.filter(b=>!fresh.has(b));
      if(kept.length)v={...v,blocks:[...v.blocks,...kept],previous:old.previous||old.time};
    }
    return {...v,failures};
  }


  function read(job,k){
    try{
      const data=JSON.parse(GM_getValue(key(job,k),'null'));
      if(data==null)return null;
      if(!Array.isArray(data.blocks)||!data.blocks.every(b=>typeof b==='string'&&b.trim()&&!/^(null|undefined)$/i.test(b.trim()))||
         !['ok','partial','failed'].includes(data.state)||!Number.isFinite(data.time))throw Error();
      return data;
    }catch{storageWarning=true;return null}
  }
  function save(job,k,v){
    const old=read(job,k);
    v=nextCast(old,v);
    job.data[k]=v;
    try{
      const raw=JSON.stringify(v);
      Vault.save(key(job,k),raw);
      if(GM_getValue(key(job,k),'')!==raw)storageWarning=true;
    }catch{storageWarning=true}
  }
  function publish(job){
    if(!job||job.episode!==session.id||job.path!==locationKey()?.path)return;
    const blocks=names.flatMap(k=>(job.data[k]?.blocks||[]).map((text,i)=>({id:k+'-'+i,text})));
    const stamp=JSON.stringify(blocks);
    if(session.castStamp===stamp)return;
    try{session.cast=extractCast(blocks)}catch{session.cast=null}
    session.castSources=blocks;
    session.castStamp=stamp;
    analyzeAuthors(session);
  }
  function draw(job){
    publish(job);
    showObserved();
    out.replaceChildren();
    const note=(parent,t)=>line(parent,'p',t).className='castAlert';
    if(storageWarning)note(out,'일부 저장 자료를 읽거나 저장하지 못했습니다. 현재 결과는 닫으면 사라질 수 있습니다.');
    const parts=[],sources=new Map();
    for(const k of names){
      const v=job.data[k],d=line(out,'details','');
      const label=v?({ok:v.blocks.length?'성공':'표시 글 없음',failed:'실패',partial:'일부 확인'})[v.state]:'미수집';
      line(d,'summary',labels[k]+' · '+label+(v?.previous?' · 이전 자료 사용':v?.blocks.length?' '+v.blocks.length+'건':''));
      if(!v)continue;
      line(d,'small',new Date(v.time).toLocaleString('ko-KR')+'  '+v.note);
      if(v.previous)note(d,'이전 자료 포함 · '+new Date(v.previous).toLocaleString('ko-KR'));
      if(v.state!=='ok'){
        const due=automaticAfter(v);
        line(d,'small',due===Infinity?'조회 범위 확인 완료 · 추가 자동 조회 없음':due>Date.now()?'다음 자동 조회 가능 시각 · '+new Date(due).toLocaleString('ko-KR'):'다음 방문 시 자동 재시도');
        d.open=due!==Infinity;
      }
      v.blocks.forEach((body,i)=>{
        const id=k+'-'+i,title=labels[k]+' '+(i+1);
        parts.push({id,text:body});
        sources.set(id,{title,lines:body.split(/\r\n?|\n/)});
        line(d,'b',title);line(d,'pre',body);
      });
    }
    const {people,links,groups,ambiguous}=extractCast(parts);
    line(out,'h3','인물 후보 '+groups.length+'그룹 · '+people.length+'개 표기');
    line(out,'p',people.length?'검토용 후보입니다. 같은 이름의 근거는 함께 표시하며 일기 작성자는 지정하지 않습니다.':'현재 읽은 글에서 후보를 찾지 못했습니다. 이미지나 자유 서술은 인식하지 못할 수 있습니다.');
    for(const a of ambiguous)note(out,'공통 표기 ‘'+a.token+'’ · '+a.names.join(' / '));
    for(const l of links)line(out,'p','동일 인물 후보 · '+l.short+' ↔ '+l.full+' · 첫 이름과 코드명 일치'+(l.grouped?' · 함께 표시':' · 별도 유지'));
    const byName=new Map(people.map(p=>[p.name,p]));
    for(const g of groups){
      const d=line(out,'details','');
      const members=g.members.map(n=>byName.get(n));
      const collision=members.some(p=>p.conflict||ambiguous.some(a=>a.names.includes(p.name)));
      line(d,'summary',g.members.join(' / ')+(collision?' · 충돌 검토':g.review?' · 확인 필요':''));
      for(const p of members){
        line(d,'b',p.name);
        if(p.conflict)note(d,'같은 이름에 서로 다른 별칭이 있습니다. 동명이인 가능성을 확인하세요.');
        if(p.aliases.length)line(d,'div','별칭 · '+p.aliases.join(' / '));
        if(p.hints.length)line(d,'div','부분 이름 · '+p.hints.join(' / '));
        for(const e of p.evidence){
          const src=sources.get(e.source);
          line(d,'small',src.title+' · '+e.line+'행 · '+(rules[e.rule]||e.rule)+
            (e.code||e.codeHint?' · 코드명 '+(e.code||e.codeHint):'')+(e.aliases.length?' · '+e.aliases.join(' / '):''));
          line(d,'pre',src.lines[e.line-1]);
        }
      }
    }
  }
  function buttons(job){
    btn('castFill').disabled=job.busy||names.every(k=>job.data[k]?.state==='ok');
    btn('castAll').textContent=job.busy?'중단':'전체 갱신';
  }
  function stop(){
    if(!current)return;
    idle();current.frame?.remove();
    current=null;
  }
  function close(keepAuto=false){
    if(!(keepAuto&&current?.automatic&&current.busy&&locationKey()?.path===current.path&&dialog.open))stop();
    if(dialog.open){if(dialog.close)dialog.close();else dialog.removeAttribute('open')}
    out.replaceChildren();status.textContent=btn('castId').textContent='';
  }
  close.check=()=>{if(current&&locationKey()?.path!==current.path)close()};
  function show(){
    const loc=locationKey();
    if(!loc){status.textContent='작품 주소를 확인할 수 없습니다.';btn('castFill').disabled=btn('castAll').disabled=true;return}
    const job=current={...loc,data:{}};
    storageWarning=false;
    btn('castAll').disabled=false;
    btn('castId').textContent='작품 '+job.story+' · 방 '+job.episode;
    for(const k of names)job.data[k]=read(job,k);
    buttons(job);draw(job);
  }
  async function update(all,auto=false){
    const job=current;
    if(!job||job.path!==locationKey()?.path)return close();
    if(job.busy){stop();show();status.textContent='중단했습니다. 저장된 자료를 유지합니다.';return}
    const keys=names.filter(k=>all||(auto?automaticAfter(job.data[k])<=Date.now():job.data[k]?.state!=='ok'));
    if(!keys.length)return;
    job.busy=true;buttons(job);
    try{
      const results=await collect(job,keys,msg=>{if(current===job)status.textContent=msg});
      if(current!==job||job.path!==locationKey()?.path)return;
      for(const k of keys)if(results[k])save(job,k,results[k]);
      status.textContent=keys.some(k=>results[k]?.state!=='ok')?'일부 항목을 확인하지 못했습니다. 아래 사유를 확인하세요.':'조회 완료 · 화면에 표시된 범위 기준';
      publish(job);
      if(dialog.open)draw(job);
    }catch{if(current===job)status.textContent='조회 또는 분석을 완료하지 못했습니다.'}
    finally{if(current===job){job.busy=false;buttons(job);close.check()}}
  }
  btn('castOpen').onclick=()=>{
    if(dialog.showModal)dialog.showModal();else dialog.setAttribute('open','');
    dialog.querySelector('.castScroll').scrollTop=0;
    try{
      if(current?.busy){
        btn('castId').textContent='작품 '+current.story+' · 방 '+current.episode;
        btn('castAll').disabled=false;
        buttons(current);draw(current);
      }else{status.textContent='';show()}
    }catch{status.textContent='인물 정보 표시 실패'}
  };
  btn('castClose').onclick=()=>close(true);
  btn('castFill').onclick=()=>update(false);
  btn('castAll').onclick=()=>update(true);
  dialog.oncancel=e=>{e.preventDefault();close(true)};
  dialog.onkeydown=e=>e.stopPropagation();
  close.prime=()=>{
    const where=locationKey();
    if(!where||current)return;
    const job={...where,data:{}};
    for(const k of names)job.data[k]=read(job,k);
    publish(job);
  };
  close.background=()=>{
    if(current||dialog.open||!locationKey())return;
    const job=current={...locationKey(),data:{},automatic:true};
    storageWarning=false;
    for(const k of names)job.data[k]=read(job,k);
    publish(job);
    if(names.every(k=>automaticAfter(job.data[k])>Date.now())){current=null;return}
    btn('castOpen').setAttribute('data-busy','');
    btn('castOpen').title='인물 정보 조회 중';
    update(false,true).catch(()=>{}).finally(()=>{
      if(current!==job)return;
      idle();
      if(!dialog.open)current=null;
    });
  };
  function idle(){
    btn('castOpen').removeAttribute('data-busy');btn('castOpen').title='인물 후보 확인';
  }
  return close;


  })();
  function reset() {
    shelf.leave(true);
    clearTimeout(session?.firstTimer);
    session?.startup?.scan?.ac.abort();
    btn('firstStop').hidden=false;
    btn('firstMore').hidden=true;
    btn('firstExtra').value='';
    btn('firstList').replaceChildren();btn('firstOther').replaceChildren();
    closeCast();
    btn('byPersona').value='';btn('byObserved').replaceChildren();
    if(session) closeReader();
    entries.replaceChildren();
    btn('rCheck').replaceChildren(); btn('rModes').replaceChildren(); btn('rDecision').textContent='';
    clearV5();
    proofState=null;
    btn('listTitle').value='';
    btn('listTrace').textContent=btn('listSummary').textContent='';
    btn('listAuthor').replaceChildren();
    btn('listTools').hidden=btn('listInfo').hidden=true;
    for(const name of ['rTag','rText','rOriginal','rHeading','rSource','rSummary','rPosition','rCount']) btn(name).textContent='';
    resetDiagnostics();
    run?.ac.abort();
    active = room();
    session={id:active,queue:Promise.resolve(),writing:0,visible:[],picks:[]};
    if(active && 'indexedDB' in window) loadRoom(session);
    else if(active) session.error='IndexedDB 사용 불가 · 이번 탭에서만 열람 가능';
    view='all';
    btn('config').open=false;
    btn('common').value=btn('local').value='';
    if(active) settings(); else keys=[];
    run = null;
    host.style.display = active ? 'block' : 'none';
    panel.hidden = true;
    btn('open').hidden = false;
    btn('copy').textContent = '진단 복사';
    box.hidden = true;
    box.value = '';
    render();
  }
  btn('open').onclick = ()=>{shelf.enter();showReader();shelf.draw()};
  btn('read').onclick=()=>reader.open?dock(false):showReader();
  btn('close').onclick=()=>dock(false);
  btn('first').onclick = () => showRows(0);
  btn('last').onclick = () => showRows(Math.floor((items().length-1)/size)*size);
  btn('prev').onclick = () => showRows(offset-size);
  btn('next').onclick = () => showRows(offset+size);
  btn('stop').onclick = () => run?.ac.abort();
  btn('start').onclick = () => {
    if (active !== room() || !active) return reset();
    if (run?.busy || session.loading || session.writing) return;
    box.hidden = true;
    box.value = '';
    btn('copy').textContent = '진단 복사';
    const keepReading=session.book && view==='library';
    view=session.book?'library':'all';
    session.notice='';
    const draft=session.startup?.scan;
    const reused=!run&&draft&&!draft.ac.signal.aborted&&(draft.busy||draft.d.complete);
    const current = run = reused?draft:newRun(active);
    if(session.recent&&session.book?.commands===JSON.stringify(keys))current.baseline=session.book;
    if(session.startup&&!reused)session.startup.scan=null;
    btn('firstSetup').hidden=true;
    if(!keepReading && session.book) showRows(0);
    if(reused){collected(current);return}
    render();
    collect(current,()=>collected(current));
  };
  // Build reports from UI objects, never from session credentials or raw server objects.
  const ref=(type,id)=>id==null||id===''?null:type+'-'+fingerprint(String(id));
  const subset=(o,fields)=>Object.fromEntries(fields.split(' ').filter(k=>o?.[k]!==undefined).map(k=>[k,o[k]]));
  function coordinatesOf(text,token,base){
    if(!token||!text)return null;
    const start=text.indexOf(token);
    if(start<0||text.indexOf(token,start+1)>=0)return null;
    return {base,start,end:start+token.length,via:'uniqueLiteral'};
  }
  function structureReport(view,raw){
    if(view.status!=='ok')return {status:view.status||'unavailable',reason:({skip:'provisionalOrBodyPendingOrError',limit:'over65536',error:'analysisOrCoordinates'})[view.status]};
    const {result,prepared,map}=view;
    const explain=x=>raw?x:x?.replace(/^공백 제외 후보 .+$/,'공백 제외 후보');
    const rows=result.rows.map(({i,x,length,breakLength,k,a})=>({i,x,length,breakLength,k,
      a:a.map(v=>({...subset(v,'p e k q'),why:explain(v.why)}))}));
    const part=p=>subset(p,'i p e zone');
    const groups=result.groups.map(g=>({...subset(g,'i j k'),note:explain(g.note)}));
    const rels=result.rels.map(r=>({...subset(r,'i j k zone'),why:explain(r.why),A:r.A.map(part),B:r.B.map(part)}));
    return {status:'ok',version:result.version,preparedLength:prepared.length,prepared:raw?prepared:undefined,
      map:map.runs.map(r=>subset(r,'start end type part sourceStart sourceEnd')),
      counts:tally(rows.flatMap(r=>r.a.map(a=>a.k))),groupCounts:tally(groups.map(g=>g.k)),
      relationCounts:tally(rels.map(r=>r.k)),tags:result.tags,rows,groups,rels,scenes:result.scenes};
  }
  function nameLabel(value,raw){
    if(typeof value!=='string')return null;
    return raw||(/^[\p{L}\p{M}\p{N} .’'_-]{1,48}$/u.test(value)&&!/[a-f0-9]{24}/i.test(value))?value:ref('label',value);
  }
  // Diagnostics group matching observations by source, without copying dialogue.
  function authorSources(messages){
    const index=new Map();
    const key=v=>String(v).normalize('NFKC').toLowerCase().replace(/\s/g,'');
    for(const r of messages){
      function add(value,type){
        const k=key(value);
        if(!index.has(k))index.set(k,new Map());
        const group=index.get(k);
        if(!group.has(type))group.set(type,new Set());
        group.get(type).add(r.number);
      }
      for(const name of r.persona||[])add(name,'persona');
      for(const name of r.asks||[])add(name,'request');
      for(const [name,type] of r.observed||[])add(name,type);
      for(const name of r.actors||[])add(name,'actor');
      for(const kind of ['aliases','spellings','labels'])
        for(const [left,right] of r[kind]||[]){add(left,kind);add(right,kind)}
    }
    return value=>[...(index.get(key(value))||[])].map(([type,all])=>({type,count:all.size,numbers:[...all].slice(0,5)}));
  }
  function authorReport(d,base,piece,item,raw,ctx,uid){
    if(!d)return {status:'notAnalyzed'};
    const name=v=>nameLabel(v,raw);
    const brief=o=>o?{state:o.state,reason:o.reason,names:o.names.map(name)}:null;
    const votes=d.evidence.map(v=>{
      const direct=v.kind!=='request';
      const span=direct?coordinatesOf(piece.body,v.raw,'piece.body'):coordinatesOf(item.source.request.text,v.raw,'request.text');
      return {kind:v.kind,origin:v.origin||null,names:v.names.map(name),span,
        evidenceText:raw?v.raw:undefined,
        choices:v.choices.map(c=>({input:name(c.raw),name:name(c.name),...subset(c,'known via reason ownerReason ownerCount'),
          observations:ctx.lookup(c.raw)}))};
    });
    const code=d.callSign||d.pendingCode?.raw;
    return {status:'analyzed',before:brief(base),after:brief(d),evidence:votes,
      beforeRefresh:brief(ctx.changes?.get(uid)),callCheck:d.callCheck||null,
      callObservations:code?ctx.lookup(code):[],
      candidates:[...new Set(votes.flatMap(v=>v.choices.map(c=>c.name||c.input)).filter(Boolean))],
      conflict:d.identityNote==='blocked'||/conflict/i.test(d.reason)||d.identity?.state==='conflict',
      identity:{changed:!!d.identityChanged,note:d.identityNote||null,relation:d.identity?{
        state:d.identity.state,name:name(d.identity.name),reasons:d.identity.reasons}:null},
      callSign:name(d.callSign),unverified:name(d.unverifiedLabel),check:name(d.check),
      context:d.context?.map(c=>({name:name(c.name),sources:c.sources}))};
  }
  function listReport(c,edit,raw){
    const l=c.list;
    if(!l)return {status:edit?.excluded?'excluded':'unavailable'};
    const {date,preview,ordinal}=l;
    const group=l.authorName,autotitle=group+'의 일기 '+String(ordinal).padStart(2,'0');
    const label=x=>raw?x:nameLabel(x,false);
    const custom=!!edit?.title||l.title!==autotitle;
    return {status:c.meta.error?'error':'ready',author:label(group),groupId:ref('group',group),ordinal,
      classification:c.classification?.state,manualAuthor:!!edit?.author,
      automaticTitle:label(autotitle),customTitle:custom,titleLength:l.title.length,
      title:custom&&!raw?undefined:label(l.title),
      date:{...subset(date,'value state reason year month day source line via calendar notes'),
        candidates:date.candidates?.map(z=>({...subset(z,'source role line start end year month day yy reason'),text:raw?z.raw:undefined}))},
      preview:{...subset(preview,'lines usedV5 kind truncated'),length:preview.text?.length||0,text:raw?preview.text:undefined}};
  }
  function messageReport(m,raw){
    if(!m)return null;
    const r=m.raw||{};
    return {id:ref('message',m.id),number:m.number,branch:ref('branch',m.branch??r.branchId),
      turn:ref('turn',m.turn??r.turnId),parentTurn:ref('turn',r.parentTurnId),
      parent:ref('message',r.parentMessageId??r.replyToMessageId),continues:ref('message',r.continuationOf),
      regenerationFlag:r.regenerated===undefined?null:!!r.regenerated,length:m.text?.length??0,text:raw?m.text:undefined};
  }
  function requestReport(e,commands,change,raw){
    const {request,response,link}=e;
    const field=e.inputs.find(f=>detect(f.text,commands,f.shortcut)),hit=field&&detect(field.text,commands,field.shortcut);
    const parts=link?.parts?.length?link.parts:response?[response]:[];
    const path=link?.path||e.path;
    return {request:messageReport(request,raw),state:e.state==='deleted'?'absentOrOffPath':e.state,
      lastChange:change??null,match:hit?{command:hit.key,field:field.path,format:hit.kind,inline:hit.inline}:null,
      response:link?.provisional?null:messageReport(response,raw&&parts[0]?.id!==response?.id),method:e.method,reason:e.reason,
      path:path?subset(path,'status reason options choice route at next detail'):null,
      options:e.firstOptions?.map(p=>messageReport(p,false)),
      continuation:{status:link?.status||'unavailable',reason:link?.reason,provisional:!!link?.provisional,
        uncertain:!!link?.uncertain,linked:!link?.provisional&&!!response&&parts.length>1,parts:parts.map(p=>messageReport(p,raw)),
        candidates:link?.candidates.map(p=>messageReport(p,false)),earlier:link?.earlier?.map(p=>p.number),
        edges:link?.edges.map(edge=>({from:ref('message',edge.from),to:ref('message',edge.to),
          ...subset(edge,'proof confirmed sameTurn sameGroup displayLabel repeat')}))}};
  }
  function pieceReport(card,item,ctx){
    const {s,raw,byId,before,book}=ctx,p=card.piece,uid=card.uid,id=AuthorAdapter.diaryId(p);
    const edit=s.edits?.[uid],r=s.catalog?.groups[responseKey(item.source)]?.rows.find(r=>r.uid===uid);
    const matching=r&&r.hash===fingerprint(p.body);
    const change=book.changes&&matching?(ctx.added.has(uid)?'new':ctx.changed.has(uid)?'changed':'retained'):'unknown';
    const parents=r?.parents||[];
    const inherited=parents.length?['title','author','favorite','excluded'].filter(k=>edit?.[k]!=null&&
      parents.some(id=>s.edits?.[id]?.[k]===edit[k])):[];
    return {uid:uid?(/^d\d+$/.test(uid)?uid:ref('piece',uid)):null,order:p.order,length:p.body.length,body:raw?p.body:undefined,
      range:subset(p,'start end firstLine lastLine spans why'),
      sources:p.sources.map(x=>({...subset(x,'index number start end offset'),id:ref('message',x.messageId)})),
      stored:!!matching,change,parents,reshape:parents.length>1?'merge':parents.length?'split':null,
      matchingParentFields:inherited,previousRanges:r?.previous?.length||0,
      edit:edit?{hasTitle:!!edit.title,hasAuthor:!!edit.author,
        favorite:!!edit.favorite,excluded:!!edit.excluded}:null,
      author:authorReport(byId?.get(id),before.get(id),p,item,raw,ctx,uid),
      applied:card.classification?{...subset(card.classification,'source state rule person hold'),author:nameLabel(card.classification.group,raw)}:null,
      list:listReport(card,edit,raw)};
  }
  function responseReport(item,ctx){
    const {s,raw,book,commands}=ctx,e=item.source,a=item.analysis;
    const view=DiaryV5Bridge.observe(item),split=DiarySplit.inspect(item,view);
    const cards=ctx.cards.get(item)||[],pieces=cards.filter(c=>c.piece);
    const same=pieces.length===split.entries.length&&pieces.every((c,i)=>c.piece.body===split.entries[i].body&&
      JSON.stringify(c.piece.spans)===JSON.stringify(split.entries[i].spans));
    const change=book.changes?(ctx.requestChanges.get(e.request.number)||'retained'):null;
    return {...requestReport(e,commands,change,raw),scope:e.link?.provisional?'provisional':'reader',source:ctx.origins.get(item)||'unavailable',
      checked:book.lastQuery?(!book.partial||e.request.number>=book.lastQuery.replacedFrom):null,
      reading:{...subset(a,'mode kind review changed count'),originalLength:item.original.length,cleanLength:item.body.length,
        bodyLength:a.body?.length??null,clean:raw?item.body:undefined,body:raw?a.body:undefined,
        sources:a.sources?.map(v=>subset(v,'index start end offset number')),
        spans:item.projection?.spans?.map((z,index)=>({index,...subset(z,'start end sourceStart sourceEnd')})),
        seams:item.projection?.seams?.map(z=>subset(z,'reason review skip sep label at'))},
      split:{state:split.state,notes:split.notes,removedReasons:split.removed,excluded:split.excluded,
        count:pieces.length,matchesApplied:same,inspectedCount:split.entries.length},
      structure:structureReport(view,raw),pieces:pieces.map(c=>pieceReport(c,item,ctx))};
  }

  let diagnosticTask=null,offer=null;
  function resetDiagnostics(){
    diagnosticTask=null;offer=null;
    btn('privateRaw').checked=false;
    btn('privateOptions').hidden=true;
    btn('detailStatus').textContent='';
    btn('privateScope').textContent='';
    for(const id of ['detailCopy','detailFile','privateSave'])btn(id).disabled=false;
  }
  function readerInSync(s){
    return s.drawn===s.visible&&s.authors?.units===s.responses&&s.authors?.byId&&!s.authors.failed;
  }
  async function diagnosticPayload(s,raw,task){
    const book=s.book,commands=keys.slice(),current=run,visible=s.visible,edits=s.edits,
      stamp=s.castStamp,extra=s.extraPersona,activeAuthors=s.authors?.byId;
    function verify(){
      if(diagnosticTask!==task||s!==session||room()!==s.id||s.book!==book||s.visible!==visible||
        edits!==s.edits||current!==run||s.writing||s.castStamp!==stamp||s.extraPersona!==extra||
        activeAuthors!==s.authors?.byId||JSON.stringify(keys)!==JSON.stringify(commands))throw Error('changed');
    }
    let last=Date.now();
    async function checkpoint(i,n){
      if(Date.now()-last<18)return;
      btn('detailStatus').textContent='진단 준비 중 · '+i+' / '+n;
      await new Promise(r=>setTimeout(r,0));last=Date.now();verify();
    }
    verify();
    const live=!!readerInSync(s),origins=new Map(),entries=[],cards=new Map();
    const units=live?s.responses:savedUnits(s);
    let analysis=live?s.authors:null;
    const evidence=live?analysis.ctx:AuthorEvidence.restore(book,commands);
    if(live){
      for(const c of analysis.cards){
        const item=c.responseUnit;
        if(!cards.has(item))cards.set(item,[]);
        cards.get(item).push(c);
        origins.set(item,analysis.origins?.get(item)||'reader');
      }
    }else{
      for(const [i,item] of units.entries()){
        await checkpoint(i,units.length);
        const cached=restored(item,s.catalog?.groups[responseKey(item.source)]);
        const split=cached?.split||DiarySplit.inspect(item,DiaryV5Bridge.observe(item));
        const list=cached?.cards||BookList.prepare(item,split);
        if(!cached)for(const c of list)c.uid=s.catalog?.groups[responseKey(item.source)]?.rows.find(r=>r.legacy===c.uid)?.uid;
        cards.set(item,list);origins.set(item,cached?'stored':'diagnostic');
        entries.push(...AuthorAdapter.units(item,split,commands));
      }
      analysis=analyzeRoomAuthors(s.id,entries,evidence,s.cast,s.extraPersona,s.castSources);
      analysis.byId=new Map(analysis.decisions.map(d=>[d.id,d]));
      BookList.assign([...cards.values()].flat(),analysis.byId,s.titles||{},edits);
    }
    const ctx={s,raw,commands,book,cards,origins,byId:analysis.byId,
      lookup:authorSources(evidence.messages),changes:analysis.changes,
      before:new Map((analysis.beforeIdentity||[]).map(d=>[d.id,d])),
      requestChanges:new Map(book.changes?.requests||[]),added:new Set(book.changes?.added),changed:new Set(book.changes?.changed)};
    const data={...basicDiagnostic(s,current),kind:'moabom-diagnostics',room:ref('room',s.id),includeOriginal:raw,
      people:(edits?.directory?.groups||[]).map(g=>({id:g.id,label:nameLabel(g.label,raw),names:g.names.map(n=>nameLabel(n,raw)),deleted:g.deleted})),
      writerRules:(edits?.authorRules||[]).map(r=>({id:r.id,type:r.type,from:nameLabel(r.from,raw),to:nameLabel(r.to,raw),person:r.person,existing:r.ids.length,future:r.until==null})),
      rules:{build:'0.7.2',index:INDEX_FORMAT,structure:'5.1',identity:'0.1.2'},
      scope:{requests:'current room, stored requests; not all chat messages',authors:live?'reader':'diagnostic',
        context:s.authorRun?.d.partial?'recent':s.authorRun?'full':evidence.source,
        authorEvidence:evidence.coverage||null,changedSuggestions:analysis.changes?.size??null,
        temporaryPersonaCount:s.extraPersona?.length||0,
        structure:'V5 cache or on demand',identity:analysis.identityStatus,castCount:analysis.castCount,sourceCount:analysis.sourceCount,
        filterIgnored:true,coordinates:'UTF-16 [start,end), zero-based; row i zero-based; firstLine, lastLine and message number one-based'},
      settings:{commands,readable:s.settingsOK,changedSinceSave:book.commands!=null&&book.commands!==JSON.stringify(commands)},
      readingPosition:positionReport(s.resume||s.position),positionReset:book.changes?.positionReset??null,issues:s.catalog?.issues||[],
      limits:['No independent time extraction or numeric author score','Literal evidence offsets only when unique',
        'Exclusion reasons are per response, not per span','No deletion proof from absence or regeneration proof from ID change',
        'Inactive records and alternatives omitted except provisional reader copy','Names and command labels may identify people'],
      responses:[],otherRequests:[],errors:[]};
    const ids=new Set();
    for(const [i,item] of units.entries()){
      await checkpoint(i,units.length);
      ids.add(item.id);
      try{data.responses.push(responseReport(item,ctx))}
      catch{data.errors.push({number:item.source.request.number,reason:'responseReportFailed'})}
    }
    for(const e of book.entries)if(!ids.has(e.request.id)){
      const match=s.importedCommands?.has(e.request.id)||e.inputs.some(f=>detect(f.text,commands,f.shortcut));
      const scope=e.state==='deleted'?'absentOrOffPath':!match?'excluded':'unlinked';
      const rows=s.catalog?.groups[responseKey(e)]?.rows||[];
      data.otherRequests.push({...requestReport(e,commands,e.state==='active'?ctx.requestChanges.get(e.request.number):null,raw&&scope==='unlinked'),scope,
        savedPieces:rows.map(r=>({uid:r.uid,hasEdit:!!s.edits?.[r.uid]}))});
    }
    const pieces=data.responses.flatMap(r=>r.pieces);
    const included=new Set(pieces.map(p=>p.uid));
    data.outsideReport=Object.entries(s.catalog?.groups||{}).flatMap(([key,g])=>{
      const rows=g.rows.filter(r=>!included.has(r.uid));
      if(!rows.length)return [];
      const [request,response]=JSON.parse(key);
      return [{request:ref('message',request),response:ref('message',response),
        pieces:rows.map(r=>({uid:r.uid,hasEdit:!!s.edits?.[r.uid]}))}];
    });
    data.summary={reported:data.responses.length,others:data.otherRequests.length,failed:data.errors.length,
      pieces:pieces.length,authors:tally(pieces.map(p=>p.author.after?.state||'unavailable')),
      structure:tally(data.responses.map(r=>r.structure.status))};
    verify();
    return data;
  }
  function positionReport(position){
    if(!position)return null;
    const uid=position.uid;
    return {...subset(position,'fraction seek'),uid:uid&&/^d\d+$/.test(uid)?uid:ref('piece',uid)};
  }
  function canReport(s){
    return s?.book&&s.id===room()&&s.loaded&&!s.loading&&!s.writing&&!run?.busy;
  }
  async function runDiagnostic(file,raw){
    const s=session,out=btn('detailStatus');
    if(diagnosticTask)return;
    if(!canReport(s)){out.textContent='저장 또는 갱신을 마친 뒤 다시 시도하세요.';return}
    const task=diagnosticTask={};
    for(const id of ['detailCopy','detailFile','privateSave'])btn(id).disabled=true;
    box.hidden=true;box.value='';
    try{
      const data=await diagnosticPayload(s,raw,task);
      if(diagnosticTask!==task||room()!==s.id)return;
      const json=JSON.stringify(data);
      const note=' · '+data.summary.pieces+'편'+(data.errors.length?' · 오류 '+data.errors.length+'건':'');
      if(file){
        const url=URL.createObjectURL(new Blob([json],{type:'application/json;charset=utf-8'}));
        try{
          const a=document.createElement('a');
          a.href=url;a.download='Moabom-'+(raw?'PRIVATE-':'')+'diagnostics-'+Date.now()+'.json';
          root.append(a);try{a.click()}finally{a.remove()}
          out.textContent='파일 저장 요청 · '+(raw?'원문 포함':'원문 제외')+note;
        }finally{setTimeout(()=>URL.revokeObjectURL(url),60000)}
      }else{
        try{
          await navigator.clipboard.writeText(json);
          if(diagnosticTask===task)out.textContent='상세 진단 복사 완료'+note;
        }catch{
          if(diagnosticTask!==task||s!==session||room()!==s.id)return;
          out.textContent='복사 제한 · JSON 저장을 이용하거나 아래 내용을 복사하세요.';
          box.value=json;box.hidden=false;box.select();
        }
      }
    }catch(err){
      if(diagnosticTask===task)out.textContent=err.message==='changed'?'분석 결과가 변경됐습니다. 잠시 후 다시 시도하세요.':'진단 생성 실패 · 저장 데이터는 변경되지 않았습니다.';
    }finally{
      if(diagnosticTask===task){
        diagnosticTask=null;
        for(const id of ['detailCopy','detailFile','privateSave'])btn(id).disabled=false;
      }
    }
  }
  btn('detailCopy').onclick=()=>runDiagnostic(false,false);
  btn('detailFile').onclick=()=>{
    const s=session;
    if(!canReport(s)){btn('detailStatus').textContent='저장 또는 갱신을 마친 뒤 다시 시도하세요.';return}
    offer={book:s.book,visible:s.visible};
    btn('privateScope').textContent='현재 방 전체 · 연결 응답 '+s.visible.length+'건 · 미연결 요청 '+s.unlinked+'건(화면의 미확정 후보 포함) · 필터 무관. 제외·미발견 기록의 원문은 포함하지 않습니다.';
    btn('privateOptions').hidden=false;btn('privateRaw').checked=false;
  };
  btn('privateCancel').onclick=()=>{offer=null;btn('privateOptions').hidden=true;btn('privateRaw').checked=false};
  btn('privateSave').onclick=()=>{
    const raw=btn('privateRaw').checked,scope=offer;
    btn('privateCancel').click();
    if(!scope||scope.book!==session.book||scope.visible!==session.visible){
      btn('detailStatus').textContent='저장 범위가 변경되었습니다. JSON 저장을 다시 선택하세요.';return;
    }
    if(raw&&!window.confirm('현재 방의 일기 요청과 응답 원문, 본문, 개인 제목을 포함한 개인 검증 파일을 이 기기에 저장할까요?'))return;
    runDiagnostic(true,raw);
  };

  btn('copy').onclick = async () => {
    const current = run, origin=session;
    if (!current && !origin.book?.continuation) return;
    const report = JSON.stringify(basicDiagnostic(origin,current),null,2);
    try {
      await navigator.clipboard.writeText(report);
      if (current === run && origin===session) btn('copy').textContent = '복사됨';
    } catch {
      if (current !== run || origin!==session) return;
      box.value = report;
      box.hidden = false;
      box.select();
      btn('copy').textContent = '직접 복사';
    }
  };
/* Moabom UI 02 · include inside the userscript closure. No runtime imports. */
const MoabomUI02 = (() => {
const paths={x:'M6 6l12 12M6 18L18 6',book:'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6',list:'M4 6h1m4 0h12M4 12h1m4 0h12M4 18h1m4 0h12',star:'M12 2l3.2 6.5 7.1 1-5.2 5 1.3 7L12 18l-6.4 3.5 1.3-7-5.2-5 7.1-1Z',prev:'M15 5l-7 7 7 7',next:'M9 5l7 7-7 7',fold:'M3 4h18v16H3zM9 4v16',refresh:'M20 10a8 8 0 1 0-1 7M20 4v6h-6',set:'M4 6h5m4 0h7M4 12h10m4 0h2M4 18h2m4 0h10M13 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0M18 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0M10 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0',person:'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21a8 7 0 0 1 16 0',info:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 11v6m0-10v.5',box:'M3 4h18v5H3zM5 9v11h14V9M10 13h4',more:'M5 12h.1M12 12h.1M19 12h.1',back:'M4 12h16M11 5l-7 7 7 7',phone:'M6 2h12v20H6zM11 18h2',pc:'M2 4h20v13H2zM12 17v4m-5 0h10'}
function icon(k){return '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="'+(k=='more'?3.5:1.7)+'" stroke-linejoin="round" stroke-linecap="round"><path d="'+paths[k]+'"/></svg>'}
function btn(a,t,k='',c='',only=false,off=false){return '<button type="button" data-a="'+a+'" class="'+c+'" '+(off?'disabled':'')+(only?' aria-label="'+t+'" title="'+t+'"':'')+'>'+(k?icon(k):'')+(only?'':t)+'</button>'}
const logo='<svg class=brand viewBox="0 0 36 36"><rect width="36" height="36" rx="11" fill="#7964d5"/><path d="M6 12q8 0 11 5v11Q13 24 6 24" fill="white"/><path d="M30 12q-8 0-11 5v11q4-4 11-4" fill="#cbeaff"/><path d="M18 14Q17 6 25 6Q25 12 18 14" fill="white"/></svg>'
const art='<svg class=sky aria-hidden=true viewBox="0 0 340 160" preserveAspectRatio="none"><defs><linearGradient id="air" x2="0" y2="1"><stop stop-color="#dcd9ff" stop-opacity="0"/><stop offset=".55" stop-color="#e2deff"/><stop offset="1" stop-color="#bbe0ff" stop-opacity="0"/></linearGradient></defs><path fill="url(#air)" d="M0 0H340V160H0z"/><circle cx="237" cy="60" r="22" fill="#fff"/><path fill="#bfbcec" opacity=".7" d="M0 93L80 59 138 89 195 66 260 101 305 70 340 83V116H0"/><path fill="#9cafdd" opacity=".7" d="M0 72Q84 60 184 111L280 90 340 58V116H0"/><path fill="#807ec2" d="M340 82Q315 87 290 102L214 117H340M0 75L178 115H0"/><path stroke="#9993da" d="M199 125h87m-56 6h23m15-10h71m-186 14h30m-96-12h84m109 16h32"/><path fill="none" stroke="#6460a2" stroke-width="1.6" d="M139 49q6-2 10 4 3-8 10-8m11-10q4 0 6 3 3-5 7-5"/></svg>'

const defaults={size:18,lh:4,gap:4,pad:4,font:0,paper:0}
const paints=['#ffffff','#f2efff','#eaf5ff','#242639'],paintNames=['흰색','라벤더','하늘','밤'],fonts=['sans-serif','Batang, "바탕", serif']
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
function render(model){
  const {rows, current, query='', author='', starred=false, narrow:small=false,
    reading=false, folded=false, settings=false, version='', room=''}=model;
  const q=query.trim(), who=author, fav=starred, narrow=()=>small;
  const id=rows.findIndex(r=>r.uid===current);
  const records=rows.map(r=>[r.author||'미분류',r.date||'',r.title||r.baseTitle,r.body||'',!!r.star,esc(r.status||'')]);
  const style={...defaults,...model.style};
  const authorCounts=new Map();
  for(const row of rows)if(!row.deletedAuthor){const name=row.filterName||row.author||'미분류';authorCounts.set(name,1+(authorCounts.get(name)||0))}
  if(who&&!authorCounts.has(who))authorCounts.set(who,0);
  const title=i=>records[i][2], base=i=>rows[i].baseTitle||title(i);
  const visible=new Set(model.visible??rows.map(r=>r.uid));
  const hits=()=>rows.flatMap((r,i)=>visible.has(r.uid)?[i]:[]);
  const A=false,view='list';
  function hl(value){
    if(!q)return esc(value);
    const pattern=new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'giu');
    let html='',end=0;
    for(const match of value.matchAll(pattern)){
      html+=esc(value.slice(end,match.index))+'<mark>'+esc(match[0])+'</mark>';
      end=match.index+match[0].length;
    }
    return html+esc(value.slice(end));
  }
function bar(){return '<nav>'+btn('read','읽기','book')+btn('list','목록','list',!settings?'accent':'')+btn('settings','설정','set',settings?'accent':'')+'</nav>'}
function star(i){
 const active=records[i][4];
 return btn('s'+i,esc(title(i))+' 즐겨찾기 '+(active?'해제':'등록'),'star',active?'bookmark star':'bookmark',true)
   .replace('<button','<button aria-pressed="'+active+'"');
}
function items(){
 return hits().map(i=>{
   const r=rows[i],d=records[i],p=(r.excerpt||r.preview||'').replaceAll('\n',' ');
   const j=p.toLowerCase().indexOf(q.toLowerCase());
   const meta=[r.custom?hl(d[0]):'',hl(d[1]),d[5]].filter(Boolean).join(' · ');
   return '<div class="entry '+(id===i?'chosen':'')+'"><button data-a="d'+i+'" aria-current="'+(id===i)+'">'+
     (meta?'<span class=meta>'+meta+'</span>':'')+
     '<span class=entryTitle><b>'+hl(title(i))+'</b>'+(r.resume?'<span class=tag>읽던 일기</span>':'')+'</span>'+
     '<span class=excerpt>'+hl(j>8?'… '+p.slice(j-8):p)+'</span></button>'+star(i)+'</div>';
 }).join('')||'<div class=empty>조건에 맞는 일기가 없어요.<br>'+btn('clear','조건 초기화','','active')+'</div>';
}
function side(){return '<aside><div class=tools><div class=row><h2 class=grow>'+(A?(view=='find'?'검색':'서재'):'일기 목록')+' <small>'+hits().length+(hits().length===rows.length?'':' / '+rows.length)+'편</small></h2>'+(A&&view=='list'?btn('find','검색','search','',true):'')+btn('recordPick','선택')+btn('refresh','새 일기 갱신','refresh','',true)+'</div>'+(!A||view=='find'?'<div class="field row">'+icon('search')+'<input type=search value="'+esc(query)+'" aria-label="일기 검색" placeholder="인물, 제목, 날짜, 본문 검색"></div>':'')+'<div class=row><select aria-label="인물 선택" id=who><option value="">전체 인물</option>'+[...authorCounts].map(([n,count])=>'<option value="'+esc(n)+'" '+(who==n?'selected':'')+'>'+esc(n)+' ('+count+')</option>').join('')+'</select><div class=grow></div>'+btn('fav','즐겨찾기','star',fav?'active star':'muted')+'</div></div><div class="items scroll">'+items()+'</div>'+bar()+'</aside>'}
function prose(row,text){
  try{return DiaryTypeset.render(row.card,text,q,esc)}
  catch{return text.split('\n\n').map(p=>'<p>'+hl(p)+'</p>').join('')}
}
function reader(){
let d=records[id],list=hits(),n=list.indexOf(id),prev=list.filter(i=>i<id).pop(),next=list.find(i=>i>id),solo=reading&&(narrow()||folded),back=q?'검색 결과':(A?'서재':'목록')
return '<section><div class="top row">'+(solo?btn('return',back,'back'):btn('fold','목록 접기','fold','',true))+'<span>'+(q?'검색 ':'')+(n<0?'목록 밖':(n+1)+' / '+list.length)+'</span><div class=row>'+(solo?btn('settings','설정','set','',true):'')+btn('more','일기 더보기','more','',true)+(solo?btn('close','닫기','x','',true):'')+'</div></div><article tabindex=0 aria-label="일기 본문"><div class=page><div class=hero>'+art+'<div class=kicker>DIARY &nbsp; / &nbsp; '+String(rows[id].ordinal??id+1).padStart(2,'0')+'</div><h1>'+hl(title(id))+star(id)+'</h1><small><button type=button class=writerLink data-a=writer title="작성자 수정">'+hl(d[0])+'</button>'+(d[5]?' · '+d[5]:'')+(d[1]?'　·　'+hl(d[1]):'')+'</small>'+(q&&base(id)!==title(id)&&base(id).toLowerCase().includes(q.toLowerCase())?'<div>'+hl(base(id))+'</div>':'')+'</div><div class=prose>'+prose(rows[id],d[3])+'</div></div></article><footer>'+btn('prev',q?'이전 결과':'이전','prev','',false,prev==null)+'<button data-a=aa aria-label="읽기 설정" title="읽기 설정"><i>가</i>가</button>'+btn('next',(q?'다음 결과':'다음')+icon('next'),'','',false,next==null)+'</footer></section>'}


function prefs(){
return '<div class=control>배경색<div>'+paints.map((p,i)=>'<button class=swatch aria-label="'+paintNames[i]+'" title="'+paintNames[i]+'" data-a="set:paper:'+i+'" aria-pressed="'+(style.paper==i)+'" style="background:'+p+(i==3?';color:white':'')+'">'+(style.paper==i?'✓':'')+'</button>').join('')+'</div></div><div class=control>글꼴<div class=fonts>'+['고딕','명조'].map((t,i)=>'<button style="font-family:'+esc(fonts[i])+'" data-a="set:font:'+i+'" aria-pressed="'+(style.font==i)+'">'+t+'</button>').join('')+'</div></div>'+['글자 크기','줄 간격','문단 간격','좌우 여백'].map((t,i)=>{
let k=['size','lh','gap','pad'][i],v=style[k]
return '<div class=control>'+t+'<div class=step>'+btn('set:'+k+':'+(v-1),t+' 줄이기','','',true,v<=(i?1:14)).replace('></button>','>−</button>')+'<output aria-live=polite>'+v+(i?'<small>단계</small>':'')+'</output>'+btn('set:'+k+':'+(v+1),t+' 늘리기','','',true,v>=(i?7:30)).replace('></button>','>＋</button>')+'</div></div>'}).join('')+'<div class=act>'+btn('default','읽기 설정 초기화','refresh','muted')+'</div>'}

  const more=[['writer','작성자 수정','person'],['rename','제목 수정','book'],['raw','원문 보기','list'],['copy','본문 복사','fold'],['details','기록 정보','info'],['exclude','목록에서 제외','']].map(([a,t,k])=>btn(a,t,k,'option '+(a=='exclude'?'danger':''))).join('');
  const solo=reading&&(small||folded);
  const header='<header>'+logo+'<strong>모아봄</strong><small>'+esc(version)+'</small><span class=grow>'+esc(room)+'</span>'+btn('close','모아봄 닫기','x','',true)+'</header>';
  const panel=(label,content)=>'<div class="panel" role="dialog" aria-modal="true" aria-label="'+label+'"><div class=row><h3 class=grow>'+label+'</h3>'+btn('dismiss','패널 닫기','x','',true)+'</div>'+content+'</div>';
  return {
    header, navigation:bar(), list:side(), reader:id<0||model.skipReader?'':reader(),
    preferences:prefs(), readingPanel:'<div class="veil prefs">'+panel('읽기 설정',prefs())+'</div>',
    morePanel:'<div class=veil>'+panel('일기 더보기',more)+'</div>',
    solo, ids:rows.map(r=>r.uid)
  };
}
// Measure unwrapped glyphs together, then apply one real font size per scene.
// At the legibility floor break-spaces can still wrap very wide rows.
// A figure has two reading orders. Keep source lookup independent of
// visual order, and rebuild vertical offsets only after a layout change.
const visualOrders=new WeakMap();
function rowTop(el,viewport){
  if(el.offsetParent===viewport)return el.offsetTop;
  return el.getBoundingClientRect().top-viewport.getBoundingClientRect().top+viewport.scrollTop-viewport.clientTop;
}
function visual(prose){
  if(!prose)return [];
  if(visualOrders.has(prose))return visualOrders.get(prose);
  const nodes=Array.from(prose.querySelectorAll('[data-at],p'));
  if(prose.querySelector('.figure.side,.rScene,.rGrid,.passage')){
    const y=new Map(nodes.map(el=>[el,el.getBoundingClientRect().top]));
    nodes.sort((a,b)=>y.get(a)-y.get(b));
  }
  visualOrders.set(prose,nodes);
  return nodes;
}
function fit(app){
  for(const p of app.querySelectorAll('.prose'))visualOrders.delete(p);
  // Read widths at the preferred size, then write layout decisions together.
  // A line never scales independently within a drawing.
  // Restore preferred scale before each measurement. Read every intrinsic
  // width before mutating any layout to avoid one reflow per scene.
  const scenes=Array.from(app.querySelectorAll('.prose .rScene'));
  for(const box of scenes){
    box.classList.remove('stacked');box.classList.add('probing');
    for(const g of box.querySelectorAll('.sceneGlyph'))g.style.removeProperty('font-size');
  }
  const sceneSizes=scenes.map(box=>{
    const line=box.querySelector('.scenePair')||box;
    const parts=Array.from(line.children);
    const glyphs=Array.from(box.querySelectorAll('.sceneGlyph'));
    const cs=getComputedStyle(line),em=parseFloat(cs.fontSize);
    const room=line.clientWidth;
    const gap=parseFloat(cs.columnGap)||0;
    const sign=line.querySelector('.sceneBridge .arrow')||line.querySelector('.sceneBridge .sign');
    const across=sign?.offsetWidth||0;
    const need=parts.reduce((w,t)=>w+t.offsetWidth,0)+Math.max(0,parts.length-1)*gap;
    const widths=glyphs.map(g=>[g,g.offsetWidth,parseFloat(getComputedStyle(g).fontSize)]);
    const stack=box.classList.contains('fork')?room<em*28:
      line===box?need>room-2:room<em*18||Math.min(need,em*26)>room-2;
    return {box,room,stack,across,widths};
  });
  for(const {box,room,stack,across,widths} of sceneSizes){
    box.classList.remove('probing');
    if(!room)continue;
    box.classList.toggle('stacked',stack);
    if(across)box.style.setProperty('--across',across+'px');
    for(const [g,width,em] of widths)if(width>room-2)g.style.fontSize=em*(room-4)/width+'px';
  }
  for(let pass=0;pass<3;pass++){
    const changes=[];
    for(const {room,widths} of sceneSizes)if(room)for(const [g] of widths){
      const w=g.offsetWidth;
      if(w>room)changes.push([g,parseFloat(getComputedStyle(g).fontSize)*(room-4)/w]);
    }
    if(!changes.length)break;
    for(const [g,size] of changes)g.style.fontSize=size+'px';
  }
  const figures=Array.from(app.querySelectorAll('.prose .figure'));
  for(const g of figures){
    g.classList.remove('side');
    const ink=g.firstElementChild;
    ink.style.removeProperty('font-size');ink.classList.add('probe');
  }
  const measures=figures.map(g=>{
    const ink=g.firstElementChild,w=g.clientWidth,natural=ink.getBoundingClientRect().width;
    const size=parseFloat(getComputedStyle(ink).fontSize),em=parseFloat(getComputedStyle(g).fontSize);
    return {ink,g,w,natural,size,side:!!ink.nextElementSibling&&!g.classList.contains('captioned')&&natural+(g.classList.contains('linked')?13:17)*em<=w};
  });
  for(const {ink,g,w,natural,size,side} of measures){
    ink.classList.remove('probe');
    if(!w)continue;
    g.classList.toggle('side',side);
    if(natural>w)ink.style.fontSize=(size*(w-2)/natural)+'px';
  }
  // Device font fallback and rounded glyph advances can overshoot.
  for(let n=0;n<3;n++){
    const retry=[];
    for(const {ink,w} of measures)if(w&&ink.scrollWidth>w)
      retry.push([ink,parseFloat(getComputedStyle(ink).fontSize)*(w-3)/ink.scrollWidth]);
    if(!retry.length)break;
    for(const [ink,size] of retry)ink.style.fontSize=size+'px';
  }
  // Keep the first arrow next to its target. Numbered references also
  // work when subsequent labels wrap or the notes move below the picture.
  for(const {g,ink,side} of measures)if(side&&g.classList.contains('linked')){
    const ref=ink.querySelector('[data-ref]');
    if(ref&&ink.nextElementSibling.firstElementChild.hasAttribute('data-ref'))
      g.style.setProperty('--lead',Math.max(0,ref.offsetTop-ink.offsetTop)+'px');
  }
  const lines=Array.from(app.querySelectorAll('.prose .art,.prose .fixed'));
  if(!lines.length)return;
  try{
    for(const el of lines){el.style.removeProperty('font-size');el.classList.add('measuring')}
    const groups=[];
    for(const el of lines){
      if(!el.clientWidth)continue;
      let g=groups.at(-1);
      if(!g||g.lines.at(-1)!==el.previousElementSibling||el.classList.contains('spaced')||
        g.lines[0].classList.contains('fixed')!==el.classList.contains('fixed')){
        g={size:parseFloat(getComputedStyle(el).fontSize),ratio:1,lines:[]};groups.push(g);
      }
      g.lines.push(el);
      if(el.scrollWidth>el.clientWidth)g.ratio=Math.min(g.ratio,(el.clientWidth-3)/el.scrollWidth);
    }
    for(const g of groups)if(g.ratio<1)for(const el of g.lines)
      el.style.fontSize=Math.max(6,Math.floor(g.size*g.ratio*10)/10)+'px';
    // scrollWidth can exclude the trailing code padding with overflowing
    // text. Measure the actual glyph run against the inner width too.
    const range=document.createRange();
    const gutter=el=>/[│┃║|┘└╝╚]$/.test(el.textContent.trimEnd());
    function correction(el){
      if(el.classList.contains('fixed')||gutter(el)){
        range.selectNodeContents(el);
        const width=range.getBoundingClientRect().width,style=getComputedStyle(el);
        const space=el.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight);
        if(width>space-1)return Math.max(.5,(space-3)/width);
      }
      return el.scrollWidth>el.clientWidth?(el.clientWidth-2)/el.scrollWidth:1;
    }
    for(let pass=0;pass<3;pass++){
      const changes=[];
      for(const g of groups){
        const ratio=g.lines.reduce((min,el)=>Math.min(min,correction(el)),1);
        if(ratio<1)changes.push([g,Math.max(6,parseFloat(getComputedStyle(g.lines[0]).fontSize)*ratio)]);
      }
      if(!changes.length)break;
      for(const [g,size] of changes)for(const el of g.lines)el.style.fontSize=size+'px';
    }
  }finally{for(const el of lines)el.classList.remove('measuring')}
}

function apply(app,options={},small=app.clientWidth<=820){
  const style={...defaults,...options},narrow=()=>small;
  let p=app.style;app.classList.toggle('night',style.paper==3)
for(let [k,v] of Object.entries({font:fonts[style.font],size:style.size+'px',paper:paints[style.paper],ink:style.paper==3?'#edeefa':'#25253a',lh:(1.3+style.lh*.13),gap:((style.gap-1)*.32)+'em',pad:((narrow()?4:10)+style.pad*(narrow()?4:6))+'px'}))p.setProperty('--'+k,v)
app.querySelectorAll('.page').forEach(x=>x.style.setProperty('--pad',p.getPropertyValue('--pad')))
fit(app)
}

function menus(section,on){
  const a=section.querySelector('article');
  const end=a.scrollTop+a.clientHeight>=a.scrollHeight-4;
  on=on||end;
  section.classList.toggle('quiet',!on);
  section.classList.toggle('bottom',end);
  section.querySelector('.top').inert=!on;
  section.querySelector('footer').inert=!on&&!end;
}
return Object.freeze({render,apply,fit,visual,rowTop,menus,esc,btn,defaults:Object.freeze(defaults)});
})();

  // Normal reader shares the library, committed cards and editing queue with the inspector.
  const shelf=(()=>{
    const ui=MoabomUI02,{esc,btn:B}=ui,host=btn('shelf'),shadow=host.attachShadow({mode:'closed'});
    const css=document.createElement('style'),app=document.createElement('div');
    css.textContent="/* Dedicated user-view ShadowRoot only */\n\n*{box-sizing:border-box}\n:host{display:flex;align-items:center;flex-direction:column;justify-content:center;min-height:0;height:100%;color:#24263c;font:15px/1.55 \"Pretendard\",\"Malgun Gothic\",sans-serif;--l:#efedff;--line:#eaeaf3}\nbutton,input,select{font:inherit;color:inherit}\nbutton,select{cursor:pointer}\nbutton{border:none;background:none;border-radius:10px;min-height:42px;min-width:42px;display:inline-flex;justify-content:center;align-items:center;gap:6px;padding:0 10px;flex-shrink:0;font-weight:600}\nbutton:hover:not(:disabled){background:#8673db16;color:var(--v)}\nbutton:disabled{opacity:.32;cursor:default}\nbutton:focus-visible,select:focus-visible{outline:2px solid #987cf4}\nsvg{width:21px;height:21px;flex:none;vertical-align:middle}\nsmall,.muted{font-size:13px;font-weight:400;color:var(--m)}\n.row,header,footer,nav{display:flex;align-items:center;gap:8px}\n.grow{flex:1;min-width:0}\n\n#app{background:white;width:min(1190px,100%);flex:1;min-height:0;max-height:950px;border-radius:23px;box-shadow:0 22px 70px #31365721;position:relative;overflow:hidden;display:flex;flex-direction:column;container-type:inline-size}\n\nheader{height:64px;flex:none;padding:0 19px 0 24px;border-bottom:1px solid var(--line)}\nheader strong{font-size:20px;letter-spacing:-1px}\nheader small{font-size:11px}\nheader span{margin-left:14px;color:#60657a;font-size:14px}\n.brand{width:32px;height:32px}\nmain,aside,section{display:flex;min-height:0;min-width:0;flex:1}\naside,section{flex-direction:column}\naside{background:#fbfbff;flex:0 0 332px;border-right:1px solid var(--line)}\n.tools{padding:20px 20px 12px}\nh2,h3,p{margin:0}\nh2{font-size:21px;letter-spacing:-.7px}\n.tools select,select{max-width:64%;padding:7px 10px;border-radius:10px;border:1px solid #dedfec;background:white;font-size:14px}\n.tools button{padding:0 7px}\n.tools .row+.row{margin-top:9px}\n.active,.star,.accent{color:var(--v)}\n.active{background:var(--l)}\n.star svg{fill:currentColor}\n.field{background:white;padding:0 12px;border:1px solid #dedfec;border-radius:12px;margin:9px 0}\n.field:focus-within{border-color:var(--v)}\ninput[type=search]{border:0;outline:none;width:100%;background:none;height:43px;font-size:16px}\n.scroll,article{overflow:auto;min-height:0;flex:1;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:#c4c4df88 transparent}\n.items{padding:0 10px 15px}\n.entry{display:flex;align-items:flex-start;border-radius:14px;margin:3px 0;padding:4px 3px 4px 0}\n.entry:hover{background:#f3f3fa}\n.chosen,.chosen:hover{background:linear-gradient(110deg,#ece9ff,#e7f0ff)}\n.entry>button:first-child{display:block;text-align:left;flex:1;min-width:0;padding:10px 0 10px 14px}\n.entry b,.excerpt,.meta{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}\n.meta{font-size:12px;color:#686e84;font-weight:400}\n.excerpt{font-size:13px;color:#62667b;margin-top:4px;font-weight:400}\n.entry b{margin:4px 0;font-size:15px;letter-spacing:-.4px}\n.entry svg{width:18px}\n.entry button+button:not(.star){color:#878ba0}\n.chosen b{color:#5141a2}\n.tag{color:var(--v);font-weight:600;margin-right:6px}\n\nnav,footer{height:64px;flex:none;background:white;justify-content:space-around;border-top:1px solid var(--line);padding-bottom:env(safe-area-inset-bottom)}\nnav button{flex:1;flex-direction:column;font-size:12px;gap:2px;color:var(--m);height:100%}\nnav button.accent{font-weight:700}\nsection{position:relative;background:var(--paper,white);color:var(--ink,#28283c)}\narticle{padding:60px 0 80px;overflow-wrap:anywhere;outline-offset:-3px;position:relative}\n.top,footer{position:absolute;left:0;right:0;padding-inline:16px;z-index:2;transition:opacity .18s,transform .2s;background:var(--paper,white);color:inherit}\n.top{top:0;height:56px;justify-content:space-between;font-size:14px}\n.top span{font-size:13px;font-variant-numeric:tabular-nums;position:absolute;left:50%;transform:translateX(-50%)}\nfooter{bottom:0;justify-content:space-between;font-size:14px;border-color:#9993bc30}\nfooter button:nth-child(2){font: bold 21px Georgia}\n.quiet :is(footer,.top){opacity:0;pointer-events:none;transform:translateY(100%)}\n.quiet .top{transform:translateY(-100%)}\n.solo header{display:none}\n.solo aside{display:none}\n.solo .top{padding-right:10px}\n\n.page{max-width:668px;padding:0 var(--pad);margin:auto}\n.hero{position:relative;padding:35px 0 30px;margin-bottom:25px;isolation:isolate}\n.sky{position:absolute;width:60%;height:100%;right:0;top:0;z-index:-1;mask-image:linear-gradient(90deg,transparent,#000 70%);opacity:.85}\n.hero h1{font:700 clamp(24px,3cqw,32px)/1.4 \"Batang\",serif;letter-spacing:-1px;margin:9px 0 12px;max-width:85%;word-break:keep-all}\n.hero button{padding:0;vertical-align:middle}\n.hero small{color:inherit;opacity:.73}\n.kicker{font:bold 11px Georgia;letter-spacing:2.5px;color:#8576cc}\n\n.prose p{margin-bottom:var(--gap)}\n.end{margin:35px 0;width:100%;background:var(--l);color:#594aa4;min-height:55px;white-space:normal}\n.end span{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}\nmark{background:#ffe499;color:#392e36;border-radius:3px}\n.empty{text-align:center;padding:50px 12px;color:#676b84}\n.empty button{margin-top:10px}\n\n.settings{width:min(660px,100%);margin:auto;padding:25px 24px}\n.settings h2{margin:0 0 20px}\n.option{width:100%;text-align:left;justify-content:start;gap:16px;padding:14px 10px}\n.option small{display:block;margin-top:3px}\n.option svg:first-child{color:var(--v)}\n.settings nav{max-width:560px}\n.veil{position:absolute;inset:0;background:#18133133;z-index:5;display:flex;align-items:end;justify-content:center}\n.panel{background:white;color:#26253a;width:min(100%,520px);max-height:62%;overflow:auto;border-radius:22px 22px 0 0;padding:14px 24px 24px;box-shadow:0 -6px 30px #27265014;animation:up .2s ease-out}\n@keyframes up{from{transform:translateY(30px);opacity:1}\n}\nlabel.row{margin:13px 0;min-height:36px;font-size:14px}\ninput[type=range]{accent-color:var(--v);min-width:0;margin:0 12px}\noutput{min-width:46px;text-align:right}\n#toast{position:absolute;bottom:78px;left:50%;transform:translateX(-50%);padding:10px 16px;background:#302c48;color:white;border-radius:12px;z-index:8;font-size:13px;width:max-content;max-width:93%;pointer-events:none}\n#toast:empty{display:none}\n.primary{background:var(--v);color:white;padding:0 22px}\n\n@container(max-width:820px){aside{flex:1;border:0}\n.tools{padding:10px 17px}\n.page{--pad:20px}\n.top,footer{padding-inline:6px}\n.hero{padding:22px 0 18px;margin-bottom:17px}\n.sky{width:58%;opacity:.62}\nheader{padding:0 10px 0 16px;height:54px}\nheader span{font-size:12px;margin-left:5px}\n.settings{padding:16px}\n.entry{margin:0}\n.panel{padding:10px 17px 18px}\n.top button{font-size:13px}\n.top{gap:0}\n.hero h1{max-width:100%}\n.top span{font-size:12px}\n}\n\n@media(max-width:650px){:host{padding:0}\n#app{border-radius:0;max-height:none}\nnav,footer{height:calc(58px + env(safe-area-inset-bottom))}\n}\n\n@media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}\n}\n\n.night .sky{opacity:.17}\n.night section .star,.night section .kicker{color:#cfc3ff}\n.night section button:hover{color:#cfc3ff}\n.hero h1{overflow-wrap:anywhere}\n.sky{border-radius:15px}\n.entry .meta{font-size:12px}\n@container(max-width:420px){.sky{opacity:.34}\n.hero h1{font-size:23px}\n.top span{left:51%}\n.top button{padding:0 5px}\n.tools select{max-width:52%}\n}\n\n:host{--v:#6048bc;--m:#636980}\n\n.tools{padding:14px 18px 10px}\n.tools .row+.row{margin-top:7px}\n\n.tools h2 small{font-weight:600;color:var(--v);margin-left:4px}\nnav .accent{background:#f4f2ff;border-radius:14px}\nnav{padding:5px 9px calc(5px + env(safe-area-inset-bottom));gap:4px}\n\n.entry .meta{color:#64677e}\n.entry .tag{color:#6045b1}\n.entry b{font-size:15px}\n.entry{margin:1px 0}\n.entry>button:first-child{padding-block:9px}\n\nsection{overflow:hidden}\n.top .row{gap:0}\n.top button,footer button,.panel button,.entry button{min-height:44px;min-width:44px}\n\narticle{overflow-anchor:none;scroll-padding-block:65px 78px}\n\n.hero h1{font-family:Batang,\"바탕\",serif;max-width:96%;font-size:clamp(23px,2.5cqw,30px)}\n\n.sky{mask-image:linear-gradient(90deg,transparent,#000 85%);width:54%;opacity:.68}\n\n.top>span{white-space:nowrap}\n.quiet.bottom footer{opacity:1;transform:none;pointer-events:auto}\n\nfooter button:nth-child(2){font:700 21px sans-serif;gap:1px;align-items:baseline;padding-top:10px}\nfooter button:nth-child(2) i{font:600 14px sans-serif}\nfooter button:last-child svg{order:2}\n\n.panel{overscroll-behavior:contain;padding:0 18px 16px;max-height:78%;overflow-wrap:anywhere}\n\n.panel>.row:first-child{position:sticky;top:0;background:white;z-index:1;padding:9px 0}\n\n.panel .option{padding:10px;gap:11px}\n.panel .option svg{width:18px}\n\n.veil{background:#22213c30}\n.veil.prefs{background:#22213c0b}\n.prefs .panel{max-height:59%}\n\n.control{display:flex;align-items:center;justify-content:space-between;gap:5px;margin:6px 0;font-size:14px;font-weight:600}\n\n.control>div{display:flex;gap:5px;align-items:center}\n.control button{min-width:44px;padding:0 9px;background:#f4f5fa;border-radius:11px}\n.control button[aria-pressed=true]{box-shadow:inset 0 0 0 2px var(--v);color:var(--v)}\n\n.step{width:150px;justify-content:space-between}\n.step button{font:22px sans-serif}\n.step output{min-width:36px;text-align:center;font-variant-numeric:tabular-nums}\n.panel .step button:disabled{opacity:.45}\n\n.control button.swatch{box-shadow:inset 0 0 0 1px #20214222;font-size:17px}\n.swatch[aria-pressed=true]{outline:2px solid var(--v);outline-offset:-2px}\n\n.control .fonts button{min-width:72px}\n.danger{color:#ac3d57}\n.panel p{margin:8px 0 14px}\n.panel input,.panel select,.panel textarea,.setup input{width:100%;max-width:100%;font:16px/1.6 inherit;font-size:16px;padding:10px;border:1px solid #d4d4e4;border-radius:10px;margin:5px 0 10px}\n\n.panel textarea{height:28vh}\n.paper{white-space:pre-wrap;line-height:1.85;font-size:16px}\n.act{display:flex;gap:4px;justify-content:flex-end;flex-wrap:wrap}\n.settings .sampletext{margin-bottom:18px;overflow-wrap:anywhere}\n\n.notes{padding:12px;background:var(--l);color:#5542a6;border-radius:14px;font-size:14px;margin:8px 0}\n.setup{margin:auto;width:min(100%,480px);padding:20px;overflow:auto;max-height:100%}\n.setup h2{margin-bottom:10px}\n.setup label{display:flex;align-items:center;gap:10px;padding-block:10px}\n.setup input[type=checkbox]{width:19px;margin:0;height:19px;accent-color:var(--v)}\n.setup .primary{width:100%}\n.setup .field input{border:0;width:100%;min-width:0;margin:0;padding-inline:0}\n.setup .field{padding-right:2px}\n.setup button:disabled{color:#fff}\n\n.settings .option{overflow-wrap:anywhere}\n.panel .primary:hover,.primary:hover:not(:disabled){background:#4e389f;color:white}\n.night mark{background:#ffdf80;color:#211b2b}\n\n@container(min-width:821px){.veil.prefs{align-items:stretch;justify-content:flex-start;top:64px}\n.prefs .panel{width:332px;max-height:100%;border-radius:0;border-right:1px solid var(--line);box-shadow:4px 0 25px #2626420e}\n.solo .veil.prefs{top:0}\n.solo:has(.prefs) main{margin-left:332px}\n.veil:not(.prefs){align-items:center}\n.veil:not(.prefs) .panel{border-radius:20px;max-width:430px}\n.hero{padding:27px 0 24px;margin-bottom:20px}\n}\n\n@container(max-width:820px){.page{--pad:20px}\n.top>span{left:45%}\n.top{padding:0 6px}\n.top button{min-width:40px;padding:0 4px}\n.panel{padding-bottom:calc(14px + env(safe-area-inset-bottom))}\n.control{margin-block:4px}\nheader span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}\n.hero{padding:16px 0 14px}\n.hero h1{margin:8px 0}\n.tools{padding:8px 14px}\n.settings{padding:15px}\n.field{margin:5px 0}\n.entry>button:first-child{padding-block:7px}\n.panel{padding-inline:15px}\n}\n\n@container(max-width:360px){.top>span{font-size:11px;left:42%}\n.top button{min-width:36px;gap:1px}\n.top button:first-child{font-size:12px}\n.top .row{gap:0}\n.top svg{width:18px}\n.control{font-size:13px}\n.settings{padding:11px}\n.panel{padding-inline:11px}\n.control>div{gap:4px}\n.top{padding-inline:3px}\nfooter button{padding:0 6px;gap:3px}\n}\n\n@media(max-width:650px){}\n\n.prose p,.hero h1,.hero small{overflow-wrap:anywhere;word-break:normal}\n.prose p{word-break:keep-all}\n.settings h2.row{margin-bottom:12px}\n.notes{line-height:1.5}\n.panel:focus{outline:none}\n.settings .sampletext{word-break:normal}\n.panel input{font-family:inherit}\n.top button[data-a=more]{letter-spacing:0}\nfooter{height:calc(64px + env(safe-area-inset-bottom))}\narticle{padding-bottom:calc(82px + env(safe-area-inset-bottom))}\n\n[hidden]{display:none!important}\n:host{width:100%;min-width:0;letter-spacing:normal;text-align:left;white-space:normal}\ninput,textarea,select{min-width:0;max-width:100%;font:inherit;color:inherit}\nheader span,.meta{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}\nheader strong{white-space:nowrap}\n.prose p{white-space:pre-wrap;overflow-wrap:anywhere;user-select:text}\n\n.tools{flex:none}\n.settings,.panel,.notice,.empty{overflow-wrap:anywhere}\n.settings textarea,.panel textarea,.setup textarea{width:100%;min-height:84px;margin:8px 0 14px;border:1px solid #d7d5e7;border-radius:12px;padding:10px;font-size:16px;resize:vertical}\n.settings label,.intro label{display:block;margin-top:12px;font-weight:600}\n.settings h3{margin:16px 0 6px}\n.settings p,.panel p,.notice{line-height:1.65;white-space:pre-wrap}\n.settings p{margin:12px 0;color:#595d76}\n.settings .sample{background:var(--paper);color:var(--ink);font:var(--size)/var(--lh) var(--font);padding:14px min(10%,var(--pad));border-radius:12px;border:1px solid var(--line);margin:14px 0}\n.sample p{margin:0 0 var(--gap);color:inherit}\n.settings .option{border-bottom:1px solid var(--line);min-height:56px}\n.option:not(:disabled):after{content:'›';margin-left:auto;color:var(--m);font-size:18px}\n.wrap{display:flex;align-items:center;gap:7px;flex-wrap:wrap}\n.notice{padding:8px 16px;background:#f3f1ff;color:#514496;font-size:13px;max-height:24%;overflow:auto;flex:none}\n.notice button{min-height:32px}\n.intro{max-width:530px;margin:4vh auto 0;padding:10px 22px 40px}\n.intro h2{font-size:25px;margin:12px 0}\n.intro p{margin:8px 0 16px;color:#62657b}\n.intro .choice{display:inline-flex;align-items:center;gap:6px;background:#f3f1ff;border-radius:12px;padding:10px;color:#5646a9;margin:5px 5px 5px 0;overflow-wrap:anywhere;max-width:100%}\n.choice input{width:18px;height:18px;accent-color:var(--v);flex:none}\n.intro details{margin:10px 0}\nsummary{cursor:pointer}\n.intro .primary{width:100%;margin:12px 0}\n.hint{font-size:13px;color:var(--m);margin:10px 0}\n.panel pre{white-space:pre-wrap;overflow-wrap:anywhere;font-family:inherit;line-height:1.75;user-select:text}\narticle:focus:not(:focus-visible){outline:none}\n#app header button{flex-shrink:0}\n@container(max-width:380px){header{gap:4px;padding:0 6px}header span{margin-left:2px}.tools h2{font-size:18px}.tools h2 small{margin-left:0}}\nnav{padding-bottom:env(safe-area-inset-bottom);flex:none}\nnav button{min-width:0}\n#toast{overflow-wrap:anywhere;text-align:center}\n.entryTitle{display:flex;align-items:center;gap:6px;margin:4px 0;min-width:0}\n.entry .entryTitle b{min-width:0;margin:0;font-size:16px;font-weight:700}\n.entry .tag{margin:0;flex:none;white-space:nowrap;font-size:12px;line-height:20px;font-weight:700;background:#e9e5ff;color:#5237a8;padding:0 7px;border-radius:7px}\n.chosen .tag{background:#fff}\n.entry .excerpt{font-size:14px;line-height:1.5;white-space:normal;overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;max-height:3em}\n.bookmark{width:44px;height:44px;min-width:44px;padding:0}\n.control button[aria-disabled=true]{opacity:.45;cursor:default}\n.step output{font-variant-numeric:tabular-nums;white-space:nowrap}\n.control .swatch{width:44px;height:44px;line-height:1}\n.settings .sample{height:140px;overflow:auto;contain:layout;overflow-anchor:none}\n.prefs .panel,.settings{overflow-anchor:none}\n#app.solo:has(.prefs) .top{z-index:6;pointer-events:none}\n#app.solo:has(.prefs) .top [data-a=close]{pointer-events:auto}\n@container(max-width:420px){.top .row{gap:0}.top button{padding:0 4px}.top span{left:43%}.top button:first-child{font-size:12px}.top svg{width:17px}.top{padding-inline:2px}.tools select{max-width:55%}}\n@media(max-height:480px){.tools{padding-block:2px}.tools .field{margin:1px}.tools button,.tools input[type=search]{min-height:34px;height:34px}header{height:40px}aside{overflow:auto}.items{min-height:90px}.prefs .panel{max-height:85%}}\n\n"+ ".intro textarea{display:block;width:100%;border:1px solid #c6c3e1;border-radius:12px;padding:9px;font-size:16px;margin:8px 0}\n.writer select{background:white;font-size:14px}\n.writer input[type=checkbox]{height:19px;padding:0}\n.entry>button:hover:not(:disabled),.entry>button:focus-visible{background:transparent}\n.entry:not(.chosen):is(:hover,:focus-within){background:#f0effa}\n.entry>button:focus-visible{outline:2px solid var(--v);outline-offset:-2px}\n.hero .writerLink{font:inherit;color:inherit;text-decoration:underline;text-underline-offset:4px;padding:4px 0;min-height:32px;overflow-wrap:anywhere}\n.writer{display:grid;gap:12px;overflow-wrap:anywhere}\n.writer strong,.writer small{display:block}\n.writer small{color:#655c81;font-size:13px}\n.writer label,.writer summary,.relation summary{display:block;padding:9px 0;cursor:pointer;font-weight:600}\n.writer summary::before,.relation summary::before{content:\"▸ \";color:#6550b6}\n.writer details[open]>summary::before,.relation[open]>summary::before{content:\"▾ \"}\n.writer input[type=checkbox]{width:18px;margin-right:6px;vertical-align:middle;accent-color:#5946ba}\n#writerName{width:100%;height:44px;margin-top:6px;padding:10px;border:1px solid #bbb6d8;border-radius:10px}\n.writer .question,#writerScope:not(:empty),.relation{background:#f3f2fc;padding:12px;border-radius:14px;margin-bottom:6px}\n.writer .question div,.writerActions{display:flex;gap:8px;padding-top:10px}\n.writerActions{position:sticky;bottom:0;background:white;justify-content:flex-end}\n.writerActions button{flex:1}\n#names button,.relation button{border:1px solid #dedbf2;border-radius:14px;margin:2px;display:inline-flex;gap:6px;background:white;max-width:100%}\n#names .picked{border-color:#6043cb;background:#eeeaff}\n#writerNotice{color:#983a33}\n#writerScope p,.relation p{margin:4px 0;font-size:14px}\n#names{max-height:26vh;overflow:auto}\n\n"+ ".people,.welcome,.impact,#peopleDialog{overflow-wrap:anywhere}\n.people p,.people small{color:#595579}\n.personTools,.personActions,.undo{display:flex;align-items:center;gap:6px;flex-wrap:wrap}\n.personTools{position:sticky;top:0;background:#fff;padding:10px 0;z-index:1}\n.personTools input{flex:1;min-width:110px;padding:10px;border-radius:12px;border:1px solid #d4d1e5;color:#25243f;background:white}\n.people summary,#writerScope summary{cursor:pointer;font-weight:600;padding:10px 2px}\n.person{padding:14px;display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:4px 10px;border-bottom:1px solid var(--line)}\n.person small{grid-column:1}\n.personActions{grid-column:2;grid-row:1/4}\n.person label{margin:0;cursor:pointer}\n.person input,.people input[type=checkbox]{width:18px;height:18px;vertical-align:middle;accent-color:#5a45bf;margin-right:9px}\n.person:has(:checked){background:#eeeaff;border-radius:13px}\n.person button,.people .relation button,#peopleDialog button:not(.primary),.welcome button:not(.primary),.undo button{background:#f1effa;color:#503aa4;padding:7px 12px;border-radius:11px;min-height:39px}\n.person button[data-a^=peopleDelete]{color:#894451;background:transparent}\n.welcome,.undo,.impact,#checkKeys{border-radius:14px;background:#f2efff;color:#453586;padding:12px;margin:8px 0;font-size:14px}\n.welcome{margin:6px 14px;max-height:30%;overflow:auto;flex:none}\n.welcome p{margin:4px 0 8px}\n.welcome button,.people button,#peopleDialog button{margin:2px}\n.people .primary,.welcome .primary{background:#5744ba;color:white;border-radius:11px;padding:9px 12px}\n#peopleDialog label{display:block;font-weight:600;margin:12px 0}\n#peopleDialog textarea,#peopleDialog input{display:block;margin-top:6px;line-height:1.55}\n.personActions small{font-weight:600}\n#peopleEmpty[hidden]{display:none}\n@container(max-width:610px){.person{padding:12px 0;display:flex;align-items:flex-start;flex-direction:column}.personActions{gap:2px}.person button{font-size:13px;padding:7px 9px}.personTools{top:-2px}.person label{padding-block:7px}}\n\n";app.id='app';shadow.append(css,app);
    css.textContent+="\n.recordPane{display:flex;flex-direction:column;width:min(100%,720px);margin:0 auto;min-height:0;flex:1}\n.recordHead{padding:8px 12px}.recordHead h2{margin:0;font-size:19px}\n.recordHead small,.recordLine small,.scope{color:#655f94;font-size:13px}\n.scope{padding:4px 10px;overflow-wrap:anywhere;max-height:68px;overflow:auto}\n.recordBar,.recordLine,.recordLine label,.recordNotice{display:flex;align-items:center;gap:12px}\n.recordBar{padding:6px 12px;background:#f3f1ff;font-size:14px;gap:6px}\n.recordBar button,.recordLine button{flex:none}\n.recordRows{flex:1;min-height:0;overflow:auto;padding:0 12px 95px}\n.recordLine{border-bottom:1px solid #e7e5f3;padding:2px 8px;overflow-wrap:anywhere}\n.recordLine label{flex:1;cursor:pointer;min-width:0;padding:13px 2px;margin:0}\n.recordLine label>span{min-width:0}.recordLine input[type=checkbox]{accent-color:#5943bf;width:20px;height:20px;flex:none;margin:0}\n.recordLine b{display:block;margin:4px 0;font-size:16px}\n.recordLine .excerpt{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;color:#646583;font-size:14px;line-height:1.55}\n.recordLine:has(:checked){background:#f3f1ff;border-radius:12px}\n.recordNotice{position:absolute;bottom:82px;left:50%;transform:translateX(-50%);width:max-content;max-width:94%;box-shadow:0 5px 16px #20185422;color:white;background:#332d57;border-radius:15px;z-index:9;font-size:14px;padding:10px 14px;pointer-events:none}\n.recordNotice button{color:#fff;background:#554b88;flex:none;pointer-events:auto}\n.recordIssue{padding:12px 0;overflow-wrap:anywhere;border-bottom:1px solid #eceaf6}\n@media(max-width:360px){.recordBar button{padding-inline:7px}.recordBar{font-size:13px}}\n\n";
    const bodyCSS=`\n.prose{font-size:var(--size);line-height:var(--lh);font-family:var(--font);letter-spacing:-.015em;word-break:keep-all}
.prose{padding-bottom:2em;--rule:color-mix(in srgb,currentColor 23%,transparent);--tint:color-mix(in srgb,currentColor 6%,transparent);user-select:text;overflow-wrap:anywhere}
.prose [data-at]{white-space:break-spaces;tab-size:4;min-width:0;max-width:100%}
.prose .spaced{margin-top:var(--gap)}
.prose .heading{font-weight:700;line-height:1.5;margin-bottom:.36em}
.prose :not(.heading)+.heading{margin-top:max(.7em,var(--gap))}
.prose .h1{font-size:1.32em}
.prose .h2{font-size:1.2em}
.prose .h3{font-size:1.09em}
.prose .quoted{border-inline-start:.16em solid color-mix(in srgb,#9280d8 58%,transparent);padding-inline-start:.75em;margin-inline-start:calc((var(--depth) - 1)*.55em)}
.prose :not(.quoted)+.quoted:not(.spaced),.prose .quoted+:not(.quoted,.spaced){margin-top:.32em}
.prose hr{border:0;border-top:1px solid var(--rule);width:56%;margin:1.25em auto}
.prose .item{display:grid;grid-template-columns:fit-content(35%) minmax(0,1fr);gap:.42em;padding-inline-start:calc(var(--indent)*.36em)}
.prose .item>span{min-width:0}
.prose .quoted.item{padding-inline-start:calc(.75em + var(--indent)*.36em)}
.prose .item .marker{min-width:1em;text-align:center;font-family:sans-serif;font-variant-numeric:tabular-nums}
.prose code,.prose .code,.prose .art,.prose .picture{font-family:Consolas,"Courier New",monospace;letter-spacing:0;word-break:normal;overflow-wrap:anywhere}
.prose code,.prose .code{background:var(--tint);font-size:.9em}
.prose code{border-radius:.24em}
.prose .code{padding-inline:.68em;line-height:1.55;min-height:1.55em}
.prose :not(.code)+.code,.prose .code:first-child{padding-top:.48em;border-radius:.5em .5em 0 0}
.prose .code:not(:has(+.code)){padding-bottom:.48em;border-radius:0 0 .5em .5em}
.prose .art{font-size:.94em;line-height:1.25}
.prose [data-at].measuring{white-space:pre}
.prose .inkRun{display:inline-block;max-width:100%;white-space:normal;overflow-wrap:anywhere;word-break:break-all;text-wrap:balance;letter-spacing:0;vertical-align:bottom}
.prose .endPair{white-space:nowrap}
.prose .notice .words:not(.item),.prose .noticeLine[data-at]{white-space:normal}
.prose .notice .words:not(.item){text-wrap:pretty}
.prose .notice .boxTitle{font-weight:700;text-wrap:balance}
.prose .frame .noticeText+.noticeText{margin-top:.32em}
.prose .frame .capRail{display:flex;align-items:center;gap:.5em;line-height:1.4;justify-content:center}
.prose .capRail span{flex:1;border-top:var(--stroke);opacity:.65}
.prose .codeNotice{font-family:Consolas,monospace;line-height:1.58;letter-spacing:0}
.prose .figure:not(.side):not(.linked){align-items:center}
.prose .figure:not(.side)>.legend{line-height:var(--lh)}
.prose .sectionTitle,.prose .heading{text-wrap:balance}
.prose .frame{--stroke:1px solid;color:inherit;border-inline:var(--stroke);border-color:color-mix(in srgb,currentColor 62%,transparent);background:var(--tint);min-width:0}
.prose .frame.double{--stroke:4px double}
.prose .frame.heavy{--stroke:3px solid}
.prose .frame.round,.prose .frame.round .rail{border-radius:.48em}
.prose .rail{border-top:var(--stroke);border-color:color-mix(in srgb,currentColor 62%,transparent);margin-block:.45em}
.prose .rail:first-child{margin-top:0}
.prose .rail:last-child{margin-bottom:0}
.prose .frame .words{padding-inline:.72em;min-height:1lh}
.prose .words.centered{text-align:center}
.prose .words.item .marker{white-space:break-spaces}
.prose .figure{display:flex;flex-direction:column;align-items:flex-start;gap:.52em;min-width:0}
.prose .rScene{display:flex;align-items:center;justify-content:center;gap:.75em;min-width:0;text-align:center;margin-block:1.05em;letter-spacing:normal}
.prose .rScene:is(.wired,.chain){display:block}
.prose .scenePair{display:flex;align-items:center;justify-content:center;gap:.55em}
.prose .sceneUnit{min-width:0;display:flex;flex-direction:column;align-items:center;gap:.5em;max-width:100%}
.prose .sceneGlyph{font:normal .94em/1.25 Consolas,"Courier New",monospace;letter-spacing:0;width:max-content;text-align:left}
.prose .sceneStroke[data-at],.prose .sceneSign[data-at]{white-space:pre}
.prose .sceneBridge{flex:none;font-weight:700;line-height:1.3;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:.15em}
.prose .sceneSign.arrow,.prose .wired .sceneSign,.prose .chain .sceneSign{font:normal .94em/1.15 Consolas,monospace}
.prose .sceneLabel{line-height:1.55;overflow-wrap:anywhere;text-wrap:balance}
.prose .sceneNotes{max-width:min(100%,18em)}
.prose .sceneLabel+.sceneLabel{margin-top:.18em}
.prose .rScene.stacked:not(.landscape),.prose .rScene.stacked .scenePair{flex-direction:column}
.prose .rScene.stacked .sceneUnit{max-width:100%}
.prose .route.stacked .sceneBridge,.prose .wired.stacked .sceneBridge,.prose .chain.stacked .sceneBridge{flex-direction:row;min-height:var(--across)}
.prose .route.stacked .sceneSign.arrow,.prose .wired.stacked .sceneSign.sign,.prose .chain.stacked .sceneBridge .sceneSign{transform:rotate(90deg)}
.prose .rScene.landscape{align-items:flex-start;column-gap:.7em;row-gap:1em}
.prose .landscape.stacked{flex-wrap:wrap}
.prose .landscape .sceneUnit{flex:none}
.prose .landscape .sceneNotes{max-width:min(100%,9em)}
.prose .wired{padding:.72em;border:1px solid currentColor;border-radius:.4em}
.prose .wired .sceneHeading{font-weight:700;margin-bottom:.76em}
.prose .wired .sceneUnit{border:1px solid currentColor;padding:.34em .46em}
.prose .wired .scenePair{gap:0}
.prose .wired .sceneBridge{position:relative}
.prose .wired .sceneBridge .sceneLabel{position:absolute;top:100%;font-size:.92em;font-weight:400}
.prose .wired.stacked .sceneBridge{width:100%}
.prose .wired.stacked .sceneBridge .sceneLabel{top:50%;left:calc(50% + 1em);width:max-content;max-width:calc(50% - 1.1em);transform:translateY(-50%)}
.prose .sceneStem{display:flex;gap:.45em;align-items:center;justify-content:center}
.prose .sceneStep,.prose .chain .sceneUnit{background:var(--tint);border-radius:.46em;padding:.32em .6em}
.prose .chain .sceneStep{width:fit-content;margin-inline:auto}
.prose .chain .scenePair{margin-block:.36em}
.prose .chain .sceneSign.stem{line-height:1.15}
.prose .rScene.probing .sceneUnit{flex:none}
.prose .rScene.probing .sceneGlyph{font-size:.94em}
.prose .rScene.probing .sceneUnit{width:max-content;max-width:none}
.prose .rScene.fork{display:block}
.prose .chain:not(.stacked):has(.scenePair) :is(.sceneStem,.sceneStep){width:calc(50% - 1.6em);margin-inline:0 auto}
.prose .chain:not(.stacked) .scenePair~:is(.sceneStem,.sceneStep){margin-inline:auto 0}
.prose .chain:not(.stacked) .scenePair .sceneUnit{flex:1}
.prose .chain .sceneStem{display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);gap:.3em;text-align:left}
.prose .chain .sceneStem .sceneSign{grid-column:2}
.prose .chain.stacked .sceneStem{display:flex;flex-direction:column;gap:0;text-align:center}

.prose .sceneFork{display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1.2fr) auto minmax(0,1fr);align-items:center;gap:.24em}
.prose .sceneFork .sceneSign{font:normal .85em/1 Consolas,monospace}
.prose .fork.stacked .sceneFork{grid-template-columns:minmax(0,1fr) auto auto minmax(0,1fr)}
.prose .fork.stacked .sceneFork>:nth-child(3){grid-row:1;grid-column:1/-1}
.prose .fork .sceneUnit:last-child .sceneNotes{max-width:100%}
.prose .figure.side{flex-direction:row;gap:1em}
.prose .figure.side.reverse{flex-direction:row-reverse}
.prose .legend{flex:1;min-width:0;width:100%}
.prose .ink{font:.94em/1.25 Consolas,"Courier New",monospace;letter-spacing:0;word-break:normal;max-width:100%;min-width:0;flex:none;width:max-content;font-variant-ligatures:none}
.prose .ink .stroke{white-space:pre;line-height:1.25;min-height:1.25em}
.prose .ink.probe{max-width:none}
.prose .figure [data-ref]::before{content:attr(data-ref);display:inline-block;text-align:center;width:1.42em;border-radius:50%;font:700 .78em/1.42 sans-serif;color:inherit;background:color-mix(in srgb,#9382ee 28%,transparent);vertical-align:middle}
.prose .ink .stroke[data-ref]::before{float:right;margin-left:.4em}
.prose .linked .ink .stroke{padding-right:1.8em}
.prose .linked .ink .stroke[data-ref]{padding-right:0}
.prose .legend [data-ref]::before{margin-right:.44em}
.prose .literal{font-family:Consolas,monospace;letter-spacing:0}
.prose{--quiet:color-mix(in srgb,currentColor 80%,#7b79a6)}
.prose .figure{margin-block:.75em}
.prose .figure.captioned{align-items:center;text-align:center;gap:.56em;margin-block:max(1.1em,var(--gap))}
.prose .captioned .ink{text-align:left}
.prose .captioned .legend{font-size:.92em;color:var(--quiet);max-width:29em;line-height:1.64;text-wrap:balance}
.prose .captioned .words{white-space:normal}
.prose .figure.linked.side .legend{padding-block-start:var(--lead,0px)}
.prose .figure.linked .words[data-ref]:not(:first-child){margin-block-start:.28em}
.prose .figure.linked .ink .stroke[data-ref]::before,.prose .figure.linked .legend [data-ref]::before{background:color-mix(in srgb,#9382ee 23%,transparent)}
.prose .figure.diagram{align-items:center}
.prose .frame{margin-block:.85em;display:flow-root}
.prose .frame .figure{margin:.65em .72em}
.prose .boxTitle .spacedWord{display:inline-block;max-width:100%;vertical-align:bottom;word-spacing:-.09em;white-space:normal;overflow-wrap:anywhere;text-wrap:balance}
.prose .frame .boxTitle{font-weight:700;line-height:1.55;letter-spacing:.01em;text-wrap:balance}
.prose .frame .boxTitle+.words:not(:empty){margin-top:.42em}
.prose .frame .words.item+.words.item{margin-top:.24em}
.prose .infoKey{font-weight:700;letter-spacing:.01em}
.prose .openFrame{padding-inline:.72em}
.prose .openFrame .rail{margin-inline:-.72em;max-width:none}
.prose .openFrame>[data-at]:not(.rail){white-space:normal}
.prose .ornament{margin-block:max(1em,var(--gap));height:.25em;border-top:1px solid var(--rule);width:100%}
.prose .ornament.double{border-top:3px double color-mix(in srgb,currentColor 40%,transparent)}
.prose .sectionTitle{font-size:1.08em;font-weight:700;line-height:1.5;text-wrap:balance}
.prose .ornament+.sectionTitle,.prose .sectionTitle+.sectionTitle{text-align:center}
.prose .sectionTitle.subhead{font-size:1em;color:var(--quiet);font-weight:500;margin-top:.35em}
.prose .sectionTitle+.ornament{margin-top:.62em}
.prose .ornament:has(+.sectionTitle){margin-bottom:.62em}
.prose .sectionTitle.spaced{margin-block-start:max(var(--gap),1.1em)}
.prose .sectionTitle.mast{font-size:1.23em;letter-spacing:-.025em}
.prose .afterword::before{content:"";display:block;width:3em;border-top:1px solid var(--rule);margin-top:1.1em}
.prose .figure .words:not(.item),.prose .frame .words:not(.item){overflow-wrap:anywhere}
.prose .words.item{--indent:0}
.prose .phraseLine,.prose .gPart{scroll-margin-block:1em}
.prose .rGrid{container:reading-grid / inline-size;min-width:0;border-inline:1px solid var(--rule);--edge:1px solid var(--rule);--cols-layout:1fr;--key:block;--vertical:var(--edge);--horizontal:0}
.prose .gDouble{border-inline:3px double var(--rule);--edge:3px double var(--rule)}
.prose .gHeavy{border-inline-width:2px;--edge:2px solid var(--rule)}
.prose .gBand{display:grid;grid-template-columns:var(--cols-layout);word-break:normal;overflow-wrap:anywhere}
.prose .gRule,.prose .gBand+.gBand{border-top:var(--edge)}
.prose .gCell{min-width:0;padding:.56em .75em}
.prose .gCell+.gCell{border-block-start:var(--vertical);border-inline-start:var(--horizontal)}
.prose .gCell[data-label]::before{content:attr(data-label);display:var(--key);font-size:.86em;font-weight:700;color:color-mix(in srgb,currentColor 78%,#8378ca);margin-bottom:.18em}
.prose .gHead{background:var(--tint);font-weight:700;text-align:center}
.prose .gTwo .gHead{grid-template-columns:repeat(2,minmax(0,1fr))}
.prose .gTwo .gHead .gCell+.gCell{border-block-start:none;border-inline-start:var(--edge)}
.prose .gBand.gVersus{grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);align-items:center}
.prose .gBridge{font-size:.8em}
.prose .gPart[data-at]{white-space:normal}
.prose .gPart.gNew:not(:first-child,.item)::before{content:"";display:block}
.prose .gPart.gSecond{color:color-mix(in srgb,currentColor 86%,#8378ca)}
.prose .gPart.gSecond.gNew::before{margin-top:.32em}
.prose .gPart.item{--indent:0}
.prose .gNotice .gBand{grid-template-columns:2.1em minmax(0,1fr);--vertical:0;--horizontal:var(--edge)}
.prose .gNotice .gCell:first-child{background:var(--tint);font-weight:bold;text-align:center}
.prose .gNotice .gCell:last-child .gPart:first-child{font-weight:700}
.prose .gParallel .gBand+.gBand{border-top:var(--vertical)}
.prose .gParallel .gBand:not(.gHead) .gCell{padding-block:.32em}
@container reading-grid (min-width:18em){
  .prose .gValues .gBand{--cols-layout:repeat(var(--cols),minmax(0,1fr));--key:none;--vertical:0;--horizontal:var(--edge);text-align:center;font-variant-numeric:tabular-nums}
  .prose .gValues .gCell{padding:.4em .15em}
}
@container reading-grid (min-width:25em){
  .prose .gTwo .gBand{--cols-layout:repeat(2,minmax(0,1fr));--key:none;--vertical:0;--horizontal:var(--edge)}
}
@container reading-grid (min-width:30em){
  .prose .gThree .gBand{--cols-layout:minmax(0,1fr) minmax(0,.9fr) minmax(0,2fr);--key:none;--vertical:0;--horizontal:var(--edge)}
}
@container reading-grid (min-width:44em){
  .prose .gMany .gBand{--cols-layout:repeat(var(--cols),minmax(0,1fr));--key:none;--vertical:0;--horizontal:var(--edge)}
}
.prose .passage{min-width:0;overflow-wrap:anywhere}
.prose .partQuote{padding-inline-start:.78em;border-inline-start:.16em solid color-mix(in srgb,#9280d8 64%,transparent)}
.prose .phrase{min-width:0}
.prose .phrase .phraseLine{white-space:normal}
.prose .otherScript{color:color-mix(in srgb,currentColor 87%,#7b79a6);letter-spacing:0;word-break:normal}
.prose .koEcho{word-break:keep-all}
.prose .otherScript+.koEcho{margin-top:.35em}
.prose .echoAside{color:color-mix(in srgb,currentColor 88%,#7b79a6)}
.prose .phrase.hanging{padding-inline-start:min(32%,var(--gutter))}
.prose .bullet{display:inline-block;width:var(--gutter);max-width:47%;margin-inline-start:max(-47%,calc(-1 * var(--gutter)));padding-inline-end:.36em;text-align:center;font-family:system-ui,sans-serif;font-variant-numeric:tabular-nums;vertical-align:top}
.prose .keyName{font-weight:700;letter-spacing:0}
.prose .stateTrack{display:inline-block;max-width:100%;font:normal min(.88em,calc(90cqi / var(--ticks)))/1.3 Consolas,"Courier New",monospace;letter-spacing:0;color:color-mix(in srgb,currentColor 63%,#7762b5);vertical-align:middle}
.prose .statusLine{container-type:inline-size}
.prose .stateLabel{display:block}
.prose .enumerated+.enumerated:not(.spaced){margin-block-start:.4em}
.prose .heading{text-wrap:balance}
.prose .heading+.line,.prose .heading+.passage{margin-block-start:.34em}
.prose p{white-space:break-spaces}
`;
    css.textContent+=bodyCSS+'.settings .archiveCard{display:block;min-width:0;padding:1em 0;border-top:1px solid var(--line);overflow-wrap:anywhere;word-break:keep-all}.settings .archiveCard h3{margin:0 0 .45em}.settings .archiveCard p{line-height:1.65;margin:.55em 0 .8em}.settings .archiveCard .primary,.settings .archiveCard .option{min-height:44px;max-width:100%;white-space:normal}.settings .archiveCard .option{color:#503aa4;background:#f1effa;border:0;justify-content:center;padding:9px 14px;width:auto}.settings .archiveCard .option:after{display:none}.settings .archiveHint,.settings .archiveOld{font-size:.92em;opacity:.84}.settings .archiveNote:not(:empty){padding:.8em;border-radius:.6em;background:color-mix(in srgb,currentColor 8%,transparent);line-height:1.65;overflow-wrap:anywhere;margin-bottom:.8em}.settings .archiveOld summary{cursor:pointer;padding:12px 0}';
    const shared=document.createElement('style');shared.textContent=bodyCSS;root.append(shared);
    const get=sel=>app.querySelector(sel),normal=()=>reader.classList.contains('normal');
    const names=['읽기 설정','인물 관리','수집 설정','기록 관리','백업 및 복원','문제 해결','프로그램 정보'];
    const version='0.7.2',option=(key,text,icon='')=>B(key,text,icon,'option');
    const small=()=> (app.clientWidth||reader.clientWidth||window.innerWidth)<=820;
    let st,queued=false,timer,taps=0,unlocked=false,watch,toastTimer;
    const prefs=()=>{try{return JSON.parse(GM_getValue(gmKey,'{}')).preferences||{}}catch{return {}}};
    function savePrefs(change){
      try{
        const data=JSON.parse(GM_getValue(gmKey,''));
        if(data.schema!==1)throw Error();
        data.preferences={...data.preferences,...change};
        const text=JSON.stringify(data);Vault.save(gmKey,text);
        if(GM_getValue(gmKey,'')!==text)throw Error();
      }catch{toast('설정을 저장할 수 없어 이번에만 적용합니다.')}
    }
    function styleOf(input){
      const out={...ui.defaults};
      for(const k of Object.keys(out)){
        const [lo,hi]=({size:[14,30],paper:[0,3],font:[0,1]})[k]||[1,7];
        if(Number.isInteger(input?.[k]))out[k]=Math.min(hi,Math.max(lo,input[k]));
      }
      return out;
    }
    function toast(text){
      let el=get('#toast');
      if(!el){el=document.createElement('div');el.id='toast';el.setAttribute('role','status');app.append(el)}
      el.textContent=text;clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.remove(),3400);
    }
    function setMode(on){
      reader.classList.toggle('normal',on);reader.setAttribute('aria-label',on?'모아봄':'모아봄 개발자 화면');
      reader.removeAttribute('aria-labelledby');btn('toShelf').hidden=!unlocked;
      if(on){dock(false,false);clearTimeout(pendingV5)}
      btn('castId').hidden=on;
    }
    function enter(){
      const p=prefs(),roomPrefs=p.shelves?.[session.id]||{};
      st={s:session,query:'',author:typeof roomPrefs.author==='string'?roomPrefs.author:'',starred:false,
        reading:!!roomPrefs.reading,folded:!!roomPrefs.folded,current:null,rows:[],visible:[],style:styleOf(p.reading||{size:p.fontSize}),
        listY:0,reveal:true,places:new Map(),fresh:!p.welcomed,sub:-1,settings:false,small:small()};
      setMode(true);taps=0;
    }
    function saveView(){
      if(!st||st.s!==session||!session.id||session.restored)return;
      const {author,reading,folded}=st;
      savePrefs({welcomed:true,shelves:{...prefs().shelves,[session.id]:{author,reading,folded}}});
    }
    function checkpoint(){
      if(normal()&&st&&!session.restored){capture();flushPosition();saveView()}
    }
    function leave(reset=false){
      checkpoint();
      if(reset){unlocked=false;st=null;taps=0}
      setMode(false);reader.style.removeProperty('height');reader.style.removeProperty('top');
      reader.style.removeProperty('bottom');app.replaceChildren();clearTimeout(timer);
    }
    function changePosition(row,pos){
      if(!row||!session.readyList||session.id!==room())return;
      const s=session,c=row.card;
      s.position={id:c.id,sourceId:c.sourceId,uid:row.uid,...pos};s.dirty=true;
      clearTimeout(s.timer);s.timer=setTimeout(()=>remember(s),400);
    }
    function flushPosition(){
      if(!timer)return;
      clearTimeout(timer);timer=null;
      const row=current(),pos=st.places.get(st.current);
      if(row&&pos&&get('article')?.dataset.uid===row.uid)changePosition(row,pos);
    }
    const settledTop=new WeakMap();
    // A raw line is stable across theme, query and list-width changes. Keep
    // paragraph hashes compatible with 0.5.x and the split/merge reconciler.
    function measure(a){
      settledTop.set(a,a.scrollTop);
      const max=Math.max(0,a.scrollHeight-a.clientHeight),y=a.scrollTop,ps=ui.visual(a.querySelector('.prose'));
      let lo=0,hi=ps.length;
      while(lo<hi){const i=(lo+hi)>>1;if(ui.rowTop(ps[i],a)<=y+65)lo=i+1;else hi=i}
      const p=ps[lo-1],at=p?.dataset.at,body=current()?.body;
      const line=at!=null&&body!=null?body.slice(+at).split(/[\r\n]/,1)[0]:p?.textContent;
      return {fraction:max?Math.max(0,Math.min(1,y/max)):0,para:lo-1,
        at:at==null?undefined:+at,from:p?.dataset.from,within:p?(y+65-ui.rowTop(p,a))/Math.max(1,p.offsetHeight):0,
        anchor:line?fingerprint(line.trim()):undefined};
    }
    function capture(){
      if(st.pick&&get('.recordRows'))st.pick.y=get('.recordRows').scrollTop;
      const list=get('.items'),a=get('article');
      if(list)st.listY=list.scrollTop;
      if(a&&a.clientHeight&&st.current&&a.dataset.uid===st.current){
        st.places.set(st.current,measure(a));flushPosition();
      }
    }
    function restore(a,pos){
      if(!a||!pos)return;
      const ps=ui.visual(a.querySelector('.prose')),body=current()?.body;
      let p=ps[pos.para],within=pos.within||0;
      if(body&&ps[0]?.hasAttribute('data-at')){
        let at=pos.at;
        if(pos.seek&&pos.anchor)at=paragraphs(body).find(x=>x.key===pos.anchor)?.start;
        if(at==null&&pos.para>=0&&!pos.seek){
          // The old paragraph could contain several soft line breaks.
          const parts=body.split('\n\n'),part=parts[pos.para];
          if(part!=null){
            const count=part.split('\n').length,index=Math.min(count-1,Math.floor(within*count));
            at=parts.slice(0,pos.para).reduce((n,s)=>n+s.length+2,0)+part.split('\n').slice(0,index).reduce((n,s)=>n+s.length+1,0);
            within=within*count-index;
          }
        }
        if(at!=null){
          const same=ps.filter(el=>+el.dataset.at===at);
          p=same.find(el=>el.dataset.from===pos.from)||same[0]||ps.find(el=>+el.dataset.at>at);
        }
      }else if(pos.seek&&pos.anchor)p=Array.from(ps).find(x=>paragraphs(x.textContent).some(r=>r.key===pos.anchor));
      a.scrollTop=p?ui.rowTop(p,a)-65+within*p.offsetHeight:(pos.fraction||0)*Math.max(0,a.scrollHeight-a.clientHeight);
      settledTop.set(a,a.scrollTop);
    }

    function fromCards(hidden=false){
      const s=session,cards=s.authors?.cards;
      if(!s.readyList||s.authors?.units!==s.responses)return [];
      const directory=BookList.directory(s.edits);
      return cards.filter(c=>c.uid&&c.piece&&(hidden?c.hiddenList:c.list)&&!!s.edits?.[c.uid]?.excluded===hidden).map(c=>{
        const l=hidden?c.hiddenList:c.list,person=directory.get(BookList.norm(l.authorName));
        return {filterName:person?.label||l.authorName,deletedAuthor:!!person?.deleted,otherNames:person?.names||[],uid:c.uid,card:c,author:l.authorName,baseTitle:l.authorName+'의 일기 '+String(l.ordinal).padStart(2,'0'),
          title:l.title,custom:!!s.titles?.[c.uid],date:dateLabel(l.date),preview:l.preview.text,
          star:s.pendingStars?.get(c.uid)?.value??!!s.edits?.[c.uid]?.favorite,
          ordinal:l.ordinal,body:c.piece.body,resume:c.uid===s.position?.uid};
      });
    }
    function filterRows(){
      const q=st.query.trim().toLowerCase();
      st.visible=st.rows.filter(r=>{
        r.excerpt='';
        if(st.author&&r.filterName!==st.author||st.starred&&!r.star)return false;
        if(!q)return true;
        const i=r.body.toLowerCase().indexOf(q);
        if(i>=0)r.excerpt=r.body.slice(Math.max(0,i-12),i+q.length+90);
        return i>=0||[r.author,r.title,r.baseTitle,r.date,...r.otherNames].some(x=>x.toLowerCase().includes(q));
      }).map(r=>r.uid);
    }
    function model(){
      filterRows();
      return ui.render({...st,narrow:st.small,version,room:document.title.trim()||'현재 채팅방',skipReader:st.settings||st.small&&!st.reading});
    }
    function current(){return st.rows.find(r=>r.uid===st.current)}
    function panel(title,content){
      return '<div class="veil"><div class="panel" role="dialog" aria-modal="true" aria-label="'+esc(title)+'"><div class=row><h3 class=grow>'+esc(title)+'</h3>'+B('dismiss','닫기','x','',true)+'</div>'+content+'</div></div>';
    }
    function overlay(html){
      capture();st.focus=shadow.activeElement?.dataset.a;
      for(const el of st.suspended||[])el.inert=false;
      get('.veil')?.remove();
      app.insertAdjacentHTML('beforeend',html);
      st.suspended=[];
      const prefs=get('.prefs'),exit=prefs&&get('[data-a=close]');
      if(prefs){
        prefs.querySelector('.panel').removeAttribute('aria-modal');
        ui.menus(get('section'),true);
      }
      function isolate(parent){
        for(const el of parent.children){
          if(el===exit||el.matches('.veil,#toast'))continue;
          if(exit&&el.contains(exit)){isolate(el);continue}
          if(!el.inert){el.inert=true;st.suspended.push(el)}
        }
      }
      isolate(app);
      const a=get('article');restore(a,st.places.get(st.current));
      (get('.panel input')||get('.panel button'))?.focus({preventScroll:true});
    }
    function safeToLeave(){
      if(st.archiving)return false;
      const dirty=['#mainName','#otherNames','#rename','#writerName','#globalKeys','#roomKeys','#manual'].some(sel=>{
        const field=get(sel);return field&&field.value!==field.defaultValue;
      });
      return !dirty||window.confirm('저장하지 않은 입력이 있습니다. 저장하지 않고 닫을까요?');
    }
    function escape(){
      if(get('.veil'))return dismiss();
      if(st.settings){if(safeToLeave())back();return}
      if(safeToLeave())closeReader();
    }
    function outside(){
      if(get('.veil'))return dismiss();
      if(safeToLeave())closeReader();
    }
    function dismiss(saved=false){
      if(!saved&&(get('#rename')||get('#writerName')||get('#peopleDialog'))&&!safeToLeave())return;
      capture();get('.veil')?.remove();
      for(const el of st.suspended||[])el.inert=false;
      st.suspended=[];
      restore(get('article'),st.places.get(st.current));
      if(st.pending){st.pending=false;draw()}
      if(st.focus)get('[data-a="'+st.focus+'"]')?.focus({preventScroll:true});
    }
    function intro(){
      return '<div class=scroll><div class=intro><div class=row><small class=grow>모아봄 · 시작하기</small>'+B('skip','안내 건너뛰기')+'</div><h2>'+(st.fresh?'모아봄에 오신 걸 환영해요':'이 방의 일기를 모아 볼까요?')+'</h2><p>일기를 요청할 때 쓴 단축어를 골라 주세요. 여러 개 골라도 돼요.</p>'+
        '<div id=scan class=hint role=status></div>'+(trial?B('trialScan','대화 수집 및 단축어 탐색','refresh'):'')+B('haltScan','탐색 중단')+
        '<div id=suggest></div><details id=others><summary>다른 단축어 보기</summary><div></div></details><label>목록에 없다면 직접 입력하세요<textarea id=manual rows=2 placeholder="/일기처럼 한 줄에 하나씩"></textarea></label>'+
        '<p id=checkKeys></p>'+B('collect','이 방에서 일기 찾기','','primary')+(trial?'':B('menu4','백업 파일에서 시작하기','box','option'))+
        '<small>'+(trial?'테스트 결과는 종료할 때 사라져요.':'찾은 일기는 이 브라우저에 저장해요. 단축어는 설정에서 바꿀 수 있어요.')+'</small></div></div>';
    }
    function selectionNote(){
      const note=get('#checkKeys');if(!note)return;
      const chosen=Array.from(session.startup?.controls?.values()||[]).filter(x=>x.input.checked).map(x=>x.input.value);
      const names=[...new Set([...chosen,...commands(get('#manual').value)].map(slashName).filter(x=>x.length>1))];
      note.textContent=names.length?'선택한 단축어 · '+names.join('  '):'단축어를 한 개 이상 선택하거나 입력해 주세요.';
      get('[data-a=collect]').disabled=!names.length;
    }


    function progress(){
      if(!normal()||!get('#scan'))return;
      const state=session.startup;
      get('#scan').textContent=btn('firstError').textContent||btn('firstProgress').textContent;
      if(trial)get('[data-a=trialScan]').hidden=!!state?.scan;
      get('[data-a=haltScan]').hidden=!state?.scan?.busy;
      const controls=state?.controls||new Map();
      for(const [name,c] of controls){
        let l=c.shelf;
        if(!l||!app.contains(l)){
          l=c.shelf=document.createElement('label');l.className='choice';
          const input=document.createElement('input');input.type='checkbox';
          input.onchange=()=>{c.input.checked=input.checked;selectionNote()};
          l.append(input,document.createElement('span'));
          get(c.label.parentElement===btn('firstList')?'#suggest':'#others div').append(l);
        }
        l.firstChild.checked=c.input.checked;l.firstChild.disabled=c.input.disabled;l.lastChild.textContent=c.title.textContent;
      }
      selectionNote();get('#others').hidden=!get('#others div').children.length;
    }
    // Selection snapshots use diary IDs, never the visible number or a DOM index.
    function recordIssues(){
      const rows=new Map([...st.rows,...st.hiddenRows].map(r=>[r.uid,r]));
      const items=(session.catalog?.issues||[]).map(issue=>{
        const targets=(issue.targets||[]).map(uid=>rows.get(uid)).filter(Boolean);
        const fields=issue.fields||[];
        const prev=issue.ids.map(id=>{
          const e=session.edits[id]||{};
          return [e.title,e.author,e.favorite?'즐겨찾기':'',e.excluded?'목록 제외':'일반 목록'].filter(Boolean).map(esc).join(' · ');
        });
        const label=targets.map(r=>[r.title,r.date].filter(Boolean).join(' · ')).join(', ');
        return '<div class=recordIssue><b>'+esc(label||'현재 목록에 없는 일기')+'</b>'+
          (issue.kind==='uncertain'?'<p>같은 일기인지 알 수 없어 이전 편집 내용을 따로 보관했어요.</p>':'')+
          (fields.includes('excluded')?'<p>합치기 전 목록 표시 여부가 달라서 일반 목록에 두었어요.</p>':'')+
          (fields.includes('title')?'<p>제목이 달라 직접 쓴 제목을 적용하지 않았어요.</p>':'')+
          (fields.includes('author')?'<p>작성자가 일치하는지 확인할 수 없어 직접 지정을 보류한 편이 있어요.</p>':'')+
          '<small>이전 기록</small><div>'+prev.join('<br>')+'</div></div>';
      });
      return items.length?'<details class=relation><summary>이전 편집 정보 확인 · '+items.length+'건</summary>'+items.join('')+'</details>':'';
    }
    function finishPick(){
      st.pick=null;draw();
    }
    function recordPanel(){
      const p=st.pick,hidden=p.hidden,rows=p.rows;
      const selected=p.ids.size;
      const heading=hidden?'제외한 일기':'일기 선택';
      const scope=hidden?'이 방에서 직접 제외한 일기예요. 복원하면 원래 순서로 돌아가요.':
        [st.author,st.starred?'즐겨찾기':'',st.query.trim()?'검색 “'+st.query.trim()+'”':''].filter(Boolean).join(' · ')||'이 방의 모든 일기';
      return '<div class=recordPane><div class=recordHead><div class=row>'+B('recordEnd','뒤로','back','',true)+
        '<h2 class=grow>'+heading+' <small>'+rows.length+'편</small></h2>'+B('recordEnd',hidden?'닫기':'취소')+'</div>'+
        '<div class=scope>'+esc(scope)+'</div></div>'+
        (rows.length?'<div class=recordBar>'+B('recordAll',selected===rows.length?'선택 해제':'전체 선택')+
        '<span class=grow aria-live=polite id=recordCount>'+selected+'편 선택</span>'+
        B('recordApply',hidden?'복원':'목록에서 제외','','primary',false,!selected)+'</div>':'')+
        '<div class="recordRows scroll">'+(rows.map((r,i)=>{
          const title=hidden&&!r.custom?r.author+'의 일기':r.title;
          return '<div class=recordLine><label><input type=checkbox data-record="'+i+'" '+(p.ids.has(r.uid)?'checked':'')+'>'+
            '<span><small>'+esc([r.author,r.date,hidden?'응답 '+r.card.source.response.number+' · '+r.card.piece.order+'편':null,r.star?'★ 즐겨찾기':''].filter(Boolean).join(' · '))+'</small>'+
            '<b>'+esc(title)+'</b><span class=excerpt>'+esc(r.excerpt||r.preview||r.body.slice(0,100))+'</span></span></label>'+
            (hidden?B('recordOne'+i,'복원'):'')+'</div>';
        }).join('')||'<div class=empty>제외한 일기가 없어요.<br>'+B('recordList','일기 목록으로')+'</div>')+'</div></div>';
    }
    function updatePick(){
      const p=st.pick,n=p.ids.size;
      get('#recordCount').textContent=n+'편 선택';
      get('[data-a=recordAll]').textContent=n===p.rows.length?'선택 해제':'전체 선택';
      get('[data-a=recordApply]').disabled=!n;
    }
    function markRecord(input){
      const p=st.pick,uid=p?.rows[+input.dataset.record]?.uid;
      if(!uid)return;
      if(input.checked)p.ids.add(uid);else p.ids.delete(uid);
      updatePick();
    }
    function showRecordNotice(){
      const n=st.recordNotice;if(!n||n.until<Date.now()||get('.veil'))return;
      const canUndo=n.undo&&n.book===session.book;
      app.insertAdjacentHTML('beforeend','<div class=recordNotice role=status>'+esc(n.text)+(canUndo?B('recordUndo','실행 취소'):'')+'</div>');
    }
    function recordNotice(text,undo){
      const state=st,n=state.recordNotice={text,undo,book:session.book,until:Date.now()+(undo?11000:5000)};
      setTimeout(()=>{
        if(st===state&&st.recordNotice===n){st.recordNotice=null;get('.recordNotice')?.remove()}
      },n.until-Date.now());
    }
    function recordAction(a){
      if(a==='recordList'){st.settings=st.reading=st.folded=false;return finishPick()}
      if(a==='recordEnd')return finishPick();
      if(a==='recordBin'||a==='recordPick'){
        const hidden=a==='recordBin',visible=new Set(st.visible);
        const rows=hidden?fromCards(true):st.rows.filter(r=>visible.has(r.uid));
        if(!hidden&&!rows.length)return toast('선택할 일기가 없어요.');
        if(session.loading||(!session.readyList&&session.responses?.length)||run?.busy||session.writing)return toast('목록 준비와 저장을 마친 뒤 다시 시도해 주세요.');
        st.recordNotice=null;
        st.pick={hidden,rows,ids:new Set(),book:session.book,edits:session.edits};
        return draw();
      }
      if(a==='recordAll'){
        const p=st.pick,all=p.ids.size===p.rows.length;p.ids.clear();
        for(const box of app.querySelectorAll('[data-record]')){
          box.checked=!all;if(!all)p.ids.add(p.rows[+box.dataset.record].uid);
        }
        return updatePick();
      }
      if(a==='recordUndo'){
        const n=st.recordNotice;
        if(n?.undo&&n.book===session.book&&n.until>=Date.now())saveRecords(n.undo.ids,false,n.undo);
        return;
      }
      if(a==='recordConfirm'){
        const task=st.task;
        if(!task||task.book!==session.book||task.edits!==session.edits)return toast('목록이 바뀌었어요. 다시 선택해 주세요.');
        return saveRecords(task.ids,task.hide);
      }
      const p=st.pick;
      if(p&&(p.book!==session.book||p.edits!==session.edits))return toast('목록이 바뀌었어요. 닫고 다시 선택해 주세요.');
      const single=a==='exclude',one=a.startsWith('recordOne');
      const ids=single?[st.current]:one?[p.rows[+a.slice(9)].uid]:[...p.ids];
      if(!ids.length)return;
      const hide=!p?.hidden;
      if(one)return saveRecords(ids,false);
      st.task={ids,hide,book:session.book,edits:session.edits};
      overlay(panel(hide?'목록에서 제외할까요?':'목록에 복원할까요?',
        '<p>'+esc(single?current().title:'선택한 일기 '+ids.length+'편 · 현재 목록 '+p.rows.length+'편 중')+'</p>'+
        '<p>'+(hide?'크랙 대화와 일기에 쓴 제목, 작성자, 즐겨찾기는 그대로예요. 설정 → 기록 관리에서 복원할 수 있어요.':'원래 순서로 돌아가요. 검색어나 필터에 따라 보이지 않을 수 있어요.')+
        '</p><p id=writerNotice role=status></p><div class=wrap>'+B('dismiss','취소')+B('recordConfirm',ids.length+'편 '+(hide?'제외':'복원'),'','primary')+'</div>'));
    }
    function saveRecords(ids,hide,undo){
      const state=st,s=session,selected=new Set(ids);
      const pool=new Set(fromCards(!hide).map(r=>r.uid));
      if(!ids.length||ids.some(id=>!pool.has(id)))return toast('목록이 바뀌었어요. 다시 선택해 주세요.');
      capture();
      const before={ids,current:st.current,reading:st.reading,folded:st.folded,listY:st.listY,
        pos:st.places.get(st.current),query:st.query,author:st.author,starred:st.starred};
      const order=st.rows.map(r=>r.uid),at=order.indexOf(st.current);
      // One revision-checked IndexedDB write for the entire operation.
      saveWriter(edits=>{
        for(const id of selected)edits[id]={...edits[id],excluded:hide};
      },()=>{
        if(st!==state||!normal()||!reader.open)return;
        s.notice='';st.rows=fromCards();st.hiddenRows=fromCards(true);
        if(undo){
          st.noMatch=false;
          Object.assign(st,{current:undo.current,reading:undo.reading,folded:undo.folded,listY:undo.listY,
            query:undo.query,author:undo.author,starred:undo.starred});
          if(undo.pos)st.places.set(undo.current,undo.pos);
          if(current())changePosition(current(),undo.pos||{fraction:0});
        }else if(hide&&selected.has(st.current)){
          filterRows();
          const visible=new Set(st.visible);
          const next=order.slice(at+1).find(id=>visible.has(id))||order.slice(0,at).reverse().find(id=>visible.has(id));
          st.current=next||st.rows[0]?.uid;
          if(!next){st.noMatch=true;st.reading=st.folded=false}
          else {st.reveal=true;changePosition(current(),st.places.get(next)||{fraction:0})}
        }
        if(st.pick?.hidden&&!undo){
          st.pick={hidden:true,rows:st.hiddenRows,ids:new Set(),book:s.book,edits:s.edits,y:st.pick.y};
        }else st.pick=null;
        st.task=null;st.welcome=false;
        recordNotice(undo?'목록에서 제외한 작업을 취소했어요.':hide?'일기 '+ids.length+'편을 목록에서 제외했어요.':
          '일기 '+ids.length+'편을 복원했어요.'+(st.query||st.author||st.starred?' 필터에 따라 보이지 않을 수 있어요.':''),hide?before:null);
      },'',true);
    }


    function archiveNotice(n){
      const notes=[];
      if(n.held)notes.push('원문·분리 차이 '+n.held+'건');
      if(n.peopleHeld)notes.push('인물·규칙 보류 '+n.peopleHeld+'건');
      if(n.linksHeld)notes.push('연결·읽기 위치 보류 '+n.linksHeld+'건');
      if(n.conflicts)notes.push('기존 값 유지 '+n.conflicts+'건');
      const added=n.ruleTargets?'기존 방의 작성자 규칙에 대상 '+n.ruleTargets+'건 추가. ':'';
      return added+(notes.length?notes.join(', ')+'. 적용하지 못한 내용은 원본 파일에 남아요.':'');
    }
    function archivePage(){
      const plan=st.restore;
      const note='<div class="archiveNote" role="status" aria-live="polite">'+esc(st.backupNote||'')+'</div>';
      if(trial)return '<p>시험 화면에서는 실제 보관함의 백업 및 복원을 사용할 수 없어요.</p>';
      if(Vault.blocked)return '<p role="alert">중단된 복원을 확인하지 못했어요. 다른 탭을 닫고 저장 공간과 권한을 확인한 뒤 새로고침하세요. 저장 데이터를 지우지 마세요.</p>';
      if(st.archiving)return note;
      if(plan){
        const x=plan.summary,n=plan.stats;
        return '<section class="archiveCard"><h3>복원 전 확인</h3><p>'+esc(new Date(plan.date).toLocaleString('ko-KR'))+'에 만든 백업</p>'+
          '<p>채팅방 '+x.rooms+'개 · 응답 '+x.responses+'개 · 일기 '+x.diaries+'편 (목록 제외 '+x.hidden+'편 포함)<br>공통 단축어 '+x.common+'개 · 방별 단축어 '+x.local+'개</p>'+
          '<p><strong>새 방 '+n.newRooms+'개 · 일기 추가 '+n.added+'편</strong><br>중복 '+n.duplicates+'편 · 보류 '+n.heldDiaries+'편<br>단축어 추가 '+n.shortcuts+'개</p>'+
          '<p>이 기기의 수정 내용과 읽던 위치를 우선해요. 해제한 단축어에 해당하는 일기와 제외한 일기는 목록에 보이지 않을 수 있어요.</p>'+
          (archiveNotice(n)?'<p class="archiveNote">'+archiveNotice(n)+'</p>':'')+
          '<p>'+(plan.verified?'저장된 계정 단서가 일치해요.':'저장 자료만으로 계정을 모두 확인할 수 없어요.')+' 현재 크랙 계정에서 직접 만든 파일인지 확인하세요.</p>'+
          '<div class="wrap">'+B('archiveCancel','취소')+B('archiveApply','확인하고 복원','','primary')+'</div></section>';
      }
      return note+'<section class="archiveCard"><h3>데이터 백업</h3><p>모든 채팅방에 저장한 일기와 편집 내용, 단축어와 읽기 설정을 한 파일로 내려받아요.</p>'+
        B('archiveSave','백업 파일 다운로드','','primary')+
        '<p class="archiveHint">일기 원문과 인물 정보가 암호화 없이 들어갑니다. 개인 공간에 보관하고 다른 사람과 공유하지 마세요.</p></section>'+
        '<section class="archiveCard"><h3>데이터 복원</h3><p>이 기기의 기록을 유지하고 백업에만 있는 내용을 추가해요. 파일을 확인한 뒤 복원할 수 있어요.</p>'+
        B('archivePick','백업 파일 불러오기','','option')+
        '<p class="archiveHint">직접 만든 모아봄 백업 JSON 파일만 선택하세요. 최대 64MiB까지 열 수 있어요.</p></section>'+
        '<details class="archiveOld"><summary>이전 시험본을 사용하셨나요?</summary>'+option('migrate','이전 설정 가져오기','box')+'<p role=status id=migration></p></details>';
    }
    function archiveError(err){
      const msg={
        'archive-format':'모아봄 전체 백업 파일이 아니에요. 시험본 파일은 이전 설정 가져오기를 이용하세요.',
        'archive-version':'지원하지 않는 백업 버전이에요. 프로그램 버전을 확인하세요.',
        'archive-size':'파일 크기나 데이터 범위가 처리 한도를 넘었어요. 파일은 최대 64MiB입니다.',
        'archive-invalid':'백업 데이터나 이 기기의 저장 항목이 올바르지 않아요.',
        'archive-checksum':'파일 내용이 달라졌거나 일부가 누락됐어요. 원본 백업을 확인하세요.',
        'archive-range':'일기 원문과 분리 범위가 맞지 않아요.',
        'archive-permission':'전체 설정을 읽고 복구할 권한이 필요해요. 사용자 스크립트의 권한을 확인하세요.',
        'archive-storage':'일부 저장 영역을 읽을 수 없거나 지원하지 않는 자료가 있어요.',
        'archive-account':'다른 계정의 자료가 섞일 수 있어 중단했어요. 한 계정의 자료만 사용할 수 있어요.',
        'archive-busy':'수집과 저장을 마친 뒤 다시 시도하세요.',
        'archive-changed':'확인 중에 자료가 달라졌어요. 파일을 다시 선택하세요.',
        'archive-write':'저장하지 못했어요. 권한과 저장 공간을 확인하세요.',
        'archive-recover':'중단된 복원 확인이 필요해요. 다른 탭을 닫고 여유 공간을 확보한 뒤 새로고침하세요.',
        stale:'다른 탭에서 복원했어요. 새로고침 후 다시 시도하세요.'
      };
      if(err?.name==='SyntaxError')return '올바른 JSON 형식이 아니에요. 파일을 확인하세요.';
      return msg[err?.message]||storageError(err);
    }
    const picker=btn('archiveFile');
    let picking;
    picker.onchange=()=>{
      const file=picker.files?.[0];picker.value='';
      if(file&&picking===st&&st?.settings&&st.sub===4)archiveAction('readFile',file);
      picking=null;
    };
    async function archiveAction(action,file){
      if(trial||st.archiving||!st.settings||st.sub!==4)return;
      if(action==='archivePick'){picking=st;picker.click();return}
      const state=st,s=session,plan=st.restore;
      const here=()=>session===s&&st===state&&reader.open&&st.settings&&st.sub===4&&room()===s.id;
      st.restore=null;st.backupNote='';
      if(action==='archiveCancel')return draw();
      const applying=action==='archiveApply',saving=action==='archiveSave';
      st.archiving=true;
      st.backupNote=saving?'모든 채팅방과 설정을 확인하고 있어요…':applying?'저장 중입니다. 이 탭을 열어 두세요.':'파일과 현재 자료를 비교하고 있어요…';
      draw();
      try{
        await new Promise(resolve=>setTimeout(resolve,20));
        if(!here())return;
        Vault.available(s);
        if(!applying){
          if(saving&&s.dirty)remember(s);
          if(s.positionSave)await s.positionSave;
          if(s.positionFailed)throw Error('archive-storage');
        }
        if(saving){
          const {data}=await Vault.snapshot(s);
          const text=await Archive.encode(data);
          if(!here())return;
          const link=document.createElement('a');
          link.href=URL.createObjectURL(new Blob([text],{type:'application/json;charset=utf-8'}));
          link.download='Moabom-backup-'+new Date().toISOString().replace(/[:.]/g,'-')+'.json';
          root.append(link);
          try{link.click()}finally{link.remove();setTimeout(()=>URL.revokeObjectURL(link.href),60000)}
          const totals=Archive.summary(data);
          st.backupNote='채팅방 '+totals.rooms+'개 · 일기 '+totals.diaries+'편 다운로드를 요청했어요. 다운로드 폴더에서 파일을 확인하세요.';
        }else if(applying&&plan){
          const changed=await Vault.apply(plan,here);
          if(!changed){state.backupNote='추가할 자료가 없어 기존 상태를 유지했어요. '+archiveNotice(plan.stats);return}
          s.restored=true;s.dirty=false;
          if(session!==s)return;
          const reopen=here();
          reset();
          if(reopen){
            const next=session;
            await next.ready;
            if(session!==next||room()!==next.id)return;
            btn('open').click();
            st.settings=true;st.sub=4;
            const n=plan.stats;
            st.backupNote='복원 완료 · 일기 '+n.added+'편 추가, 중복 '+n.duplicates+'편, 보류 '+n.heldDiaries+'편. 단축어 '+n.shortcuts+'개 추가. '+archiveNotice(n)+' 다른 탭은 새로고침하세요.';
            draw();
          }
        }else if(file)state.restore=await Vault.prepare(s,file);
      }catch(err){
        state.backupNote=(saving?'백업 중단 · ':applying?'복원 중단 · ':'파일 확인 중단 · ')+archiveError(err);
      }finally{
        state.archiving=false;
        if(here())draw();
      }
    }


    function config(v){
      let html='',i=st.sub;
      if(i<0)html=names.map((n,i)=>option('menu'+i,n,['book','person','refresh','list','box','info','info'][i])).join('');
      if(i===4)html=archivePage();
      if(i===0)html='<div class=sample><p>오늘의 한 페이지</p>나만의 속도로 읽어 보세요.</div>'+v.preferences;
      if(i===1)html=peoplePanel();
      if(i===2)html='<p>한 줄에 하나씩 입력하세요. 새로 등록한 단축어로 과거 대화까지 찾으려면 전체 갱신하세요.</p><label>모든 방 공통<textarea id=globalKeys>'+esc(btn('common').value)+'</textarea></label><label>이 방 전용<textarea id=roomKeys>'+esc(btn('local').value)+'</textarea></label>'+B('saveKeys','단축어 저장','','primary')+option('refresh','일반 갱신','refresh')+option('full','전체 갱신','refresh');
      if(i===3)html=option('recordBin','제외한 일기 · '+st.hiddenRows.length+'편','list')+'<h3>일반 목록 '+st.rows.length+'편</h3><p>'+esc(session.book?'마지막 수집 '+new Date(session.book.completedAt).toLocaleString('ko-KR'):'아직 수집하지 않았습니다.')+'</p>'+option('full','전체 갱신','refresh')+option('guide','수집 안내 다시 보기','book')+(current()?option('rename','현재 일기 제목 수정','book'):'')+recordIssues();
      if(i===5)html='<p>수집과 저장 상태를 확인할 수 있습니다. 상세 진단에는 단축어와 인물 후보가 포함됩니다. 개인 자료를 공개하지 마세요.</p>'+option('simple','진단 복사','info')+option('detail','상세 진단 복사','list')+option('file','진단 JSON 저장','box')+'<p role=status id=result></p>';
      if(i===6)html='<h3>모아봄 · Moabom</h3><p>지금 이 방의 일기를 모아 읽는 개인용 프로그램입니다.</p>'+option('version','버전 '+version,'info')+(unlocked?devActions():'');
      return '<div class=scroll><div class=settings><h2 class=row>'+B('back','뒤로','back','',true)+(names[i]||'설정')+'</h2>'+html+'</div></div>'+v.navigation;
    }
    function devActions(){return option('dev','개발자 화면 열기','set')+option('lock','개발자 모드 해제')}

    function stage(s){
      if(s.loading)return '저장한 일기를 불러오고 있어요.';
      if(run?.busy)return '일기를 찾고 있어요 · 메시지 '+run.d.uniqueRows+'개 확인';
      if(s.savingBook)return '찾은 일기를 이 브라우저에 저장하고 있어요.';
      if(s.responses?.length&&!s.readyList&&s.authors?.failed)return '목록을 만들지 못했어요. 저장한 기록은 남아 있어요.';
      if(s.responses?.length&&!s.readyList)return '저장한 일기로 목록을 정리하고 있어요.';
      return '';
    }
    function status(){
      const el=get('.notice');if(!el)return;
      const s=session,failed=run&&!run.busy&&(!run.d.complete||['failed','withheld'].includes(run.d.storage));
      const pending=stage(s),problem=s.authors?.failed&&!s.readyList;
      let msg=pending||s.error||s.readError||(!s.settingsOK?'설정을 저장하지 못했어요.':'');
      if(!msg&&failed)msg=run.d.status.includes('중단')?'일기 찾기를 중단했어요.':'대화를 끝까지 확인하지 못했어요.';
      if(!msg&&!st.pick&&!st.reading&&!st.settings&&s.readyList&&s.notice&&st.rows.length){
        msg=s.notice.replace(/^(최근 갱신|전체 확인) 저장 완료 · /,'');
      }
      if(msg&&msg.startsWith('새 일기 ')&&st.hiddenRows?.length)msg+=' · 제외한 '+st.hiddenRows.length+'편 포함';
      if(!msg&&s.book?.changes?.positionReset)msg='읽던 문단을 찾지 못해 처음으로 이동했어요.';
      const retry=failed&&!s.writing&&!s.stale&&s.loaded;
      const action=problem?B('retryList','목록 다시 열기')+B('helpList','문제 해결'):
        run?.busy?B('stop','수집 중단'):retry?B('retry',s.error&&eligible(run)?'저장 다시 시도':'다시 찾기'):'';
      const html=esc(msg)+action;
      if(el.dataset.message!==html){el.innerHTML=html;el.dataset.message=html}
      el.hidden=!msg;
      const refresh=get('[data-a=refresh]');
      if(refresh)refresh.disabled=!!(s.loading||s.writing||run?.busy);
    }


    function draw(jump=false,keepPlace=false){
      if(!normal()||!reader.open||st.s!==session)return;
      if(get('.veil')){st.pending=true;return}
      if(!keepPlace)capture();
      const s=session;
      const searchFocus=shadow.activeElement?.type==='search'?shadow.activeElement:null;
      if(searchFocus&&st.composing){st.waitingForInput=true;return}
      st.small=small();
      if(st.ready!==s.responses&&s.readyList){
        st.ready=s.responses;st.recordNotice=null;
        if(s.position?.uid){
          st.current=s.position.uid;
          st.places.set(st.current,s.position);
        }
      }
      st.rows=fromCards();st.hiddenRows=fromCards(true);
      if(st.rows.length&&!current()){
        if(st.current){st.reading=st.folded=false;st.listY=0}
        st.current=st.rows[0].uid;
      }
      if(!st.rows.length&&s.readyList)st.reading=st.folded=false;
      if(st.rows.length&&!st.rows.some(r=>r.filterName===st.author&&!r.deletedAuthor)&&!st.hiddenRows.some(r=>r.filterName===st.author&&!r.deletedAuthor))st.author='';
      const v=model(),first=!s.book&&!run&&!s.loading&&!s.error&&!st.skip;
      let body;
      if(st.noMatch&&st.visible.length){st.noMatch=false;st.current=st.visible[0];return draw()}
      if(st.pick)body=recordPanel();
      else if(st.settings)body=config(v);
      else if(!st.rows.length&&st.hiddenRows.length)body='<div class=scroll><div class=empty><h2>모든 일기를 목록에서 제외했어요.</h2><p>이 방의 일기 '+st.hiddenRows.length+'편을 다시 볼 수 있어요.</p>'+B('recordBin','제외한 일기 보기','','primary')+B('refresh','새 일기 갱신','refresh')+'</div></div>'+v.navigation;
      else if(first)body=intro();
      else if(!st.rows.length){
        const waiting=stage(s)||s.error||run&&!run.d.complete;
        body='<div class=scroll><div class=empty>'+(waiting?'':'<h2>'+(s.book?'표시할 일기가 없어요':'첫 일기를 모아 보세요')+'</h2><p>일기를 요청할 때 쓴 단축어를 확인해 주세요.</p>'+
          B('refresh',s.book?'다시 찾기':'일기 찾기','refresh','primary')+B('commands','단축어 확인'))+'</div></div>'+v.navigation;

      }else body='<main>'+(v.solo?'':v.list)+(st.noMatch&&!st.visible.length&&!v.solo?'<section class=empty>조건에 맞는 일기가 없어요.</section>':v.reader)+'</main>';
      const solo=!st.pick&&v.solo&&!st.settings&&!!st.rows.length;
      app.classList.toggle('solo',solo);
      app.innerHTML=(solo?'':v.header)+'<div role=status class=notice hidden></div>'+body;
      if(!st.pick&&st.welcome&&!st.settings&&st.rows.length)get('aside .tools')?.insertAdjacentHTML('afterend',welcome());
      showRecordNotice();
      const manual=get('#manual');if(manual)manual.value=btn('firstExtra').value;
      if(!st.pick&&unlocked&&!solo)get('header')?.insertAdjacentHTML('beforeend',B('dev','개발자'));
      if((!st.rows.length||st.noMatch)&&get('nav [data-a=read]'))get('nav [data-a=read]').disabled=true;
      status();progress();ui.apply(app,st.style,st.small);
      if(searchFocus&&get('input[type=search]')){
        const field=get('input[type=search]');
        field.focus({preventScroll:true});field.setSelectionRange(searchFocus.selectionStart,searchFocus.selectionEnd);
      }
      const list=get('.items');
      if(list){
        list.scrollTop=st.listY;
        if(st.reveal){
          const row=get('.chosen');
          if(row&&row.scrollIntoView)row.scrollIntoView({block:'nearest'});
          st.reveal=false;
        }
      }
      if(st.pick)get('.recordRows').scrollTop=st.pick.y||0;
      bindPage(jump);
    }
    function changed(){
      if(!normal()||queued)return;
      queued=true;
      queueMicrotask(()=>{
        queued=false;if(!normal()||!reader.open)return;
        status();progress();
        if(get('.veil')){st.pending=true;return}
        if(st.settings&&!st.pick){if(st.sub===3)return draw();st.rows=fromCards();st.hiddenRows=fromCards(true);if(st.sub===1&&!st.selected&&!get('#personSearch')?.value&&st.peopleStamp!==session.castStamp)draw();return}
        if(get('#manual')&&!run&&!session.book&&!session.error)return;
        if(run?.busy&&get('main'))return;
        draw();
      });
    }
    function bindPage(jump){
      const a=get('article'),r=current();if(!a||!r)return;
      a.dataset.uid=r.uid;
      const section=get('section');
      let on=true,down=null,drag=false,last=0;
      function menus(show){ui.menus(section,show);on=!section.classList.contains('quiet')}
      restore(a,st.places.get(r.uid));
      if(jump&&st.query.trim()){
        const first=a.querySelector('.prose mark')||a.querySelector('mark');
        const group=first?.closest('.figure,.rGrid,.rScene');
        const hit=group?Array.from(group.querySelectorAll('mark')).sort((x,y)=>{
          const pos=n=>Number(n.closest('[data-from]')?.dataset.from??n.closest('[data-at]')?.dataset.at);
          return pos(x)-pos(y);
        })[0]:first;
        a.scrollTop=hit?hit.getBoundingClientRect().top-a.getBoundingClientRect().top+a.scrollTop-90:0;
      }
      if(a.clientHeight)st.places.set(r.uid,measure(a));
      last=a.scrollTop;menus(true);
      a.onpointerdown=e=>{down=[e.clientX,e.clientY];drag=false};
      a.onpointermove=e=>{if(down&&Math.hypot(e.clientX-down[0],e.clientY-down[1])>10)drag=true};
      a.onpointercancel=()=>{drag=true};
      a.onclick=e=>{
        if(drag||e.target.closest('button,a,input')||!window.getSelection()?.isCollapsed||shadow.getSelection?.()?.toString())return;
        menus(!on);
      };
      section.onfocusin=e=>{if(e.target.closest('button'))menus(true)};
      a.onscroll=()=>{
        if(!app.contains(a)||!normal()||get('.veil'))return;
        if(a.scrollTop>last+10){menus(false);last=a.scrollTop}
        else {if(a.scrollTop<last)last=a.scrollTop;menus(on)}
        clearTimeout(timer);
        timer=setTimeout(()=>{
          timer=null;
          if(!app.contains(a)||!normal())return;
          const pos=measure(a);st.places.set(r.uid,pos);changePosition(r,pos);
          if(!st.reading&&pos.fraction>0)st.reading=true;
        },120);
      };
    }
    function search(){
      const aside=get('aside');if(!aside)return;
      if(st.noMatch){st.listY=0;return draw()}
      const v=model(),tmp=document.createElement('template');
      tmp.innerHTML=v.list;
      for(const sel of ['.items','.tools h2'])get(sel).replaceWith(tmp.content.querySelector(sel));
      get('[data-a=fav]').className=tmp.content.querySelector('[data-a=fav]').className;
      get('#who').value=st.author;
      st.listY=0;
      if(get('section')){
        capture();get('section').outerHTML=v.reader;ui.apply(app,st.style,st.small);bindPage(false);
      }
    }
    function openRow(uid){
      if(!uid)return;
      capture();st.welcome=false;st.reading=true;st.current=uid;st.settings=false;
      if(st.query.trim())st.places.delete(uid);
      const r=current();changePosition(r,st.places.get(uid)||{fraction:0});
      st.reveal=!st.small&&!st.folded;
      draw(true);
      if(st.small||st.folded)get('article')?.focus({preventScroll:true});
    }
    function back(){
      if(st.restore){st.restore=null;return draw()}
      if(get('.veil'))return dismiss();
      if(st.pick)return finishPick();
      if(st.settings){if(st.sub>=0)st.sub=-1;else st.settings=false}
      else if(st.reading&&(st.folded||st.small))st.reading=st.folded=false;
      else return closeReader();
      draw();
    }
    function developer(){
      if(!unlocked)return;
      capture();saveView();
      st.devStart=st.current;st.returnSettings=st.settings&&st.sub!==6;
      st.saved=session.position;
      st.inspecting=true;
      setMode(false);reader.style.removeProperty('height');reader.style.removeProperty('top');reader.style.removeProperty('bottom');
      const s=session;
      if(s.readyList){
        s.filter='';s.byResponse=false;commitList(s);
        const i=s.units.findIndex(c=>c.uid===st.current);
        if(i>=0)pick(i,st.places.get(st.current)?.fraction||0);
      }
      if(narrow.matches)fold(true);
      btn('toShelf').focus();
    }
    btn('toShelf').onclick=()=>{
      if(!unlocked||!st||st.s!==session)return;
      st.inspecting=false;
      const c=session.units?.[session.index],compared=!!proofState||v5Slot?.mode==='proof';
      if(v5Slot?.mode==='proof')clearV5();
      proofState=null;
      if(!compared&&c?.uid&&c.uid!==st.devStart){
        st.current=c.uid;st.reveal=true;
      }else if(c?.uid&&st.saved?.uid===c.uid)session.position=st.saved;
      st.settings=st.returnSettings;st.sub=-1;
      setMode(true);layout();draw();
    };
    // Only names and reversible relationships are recorded, not copies of diaries.
    function peopleData(){
      const edits=session.edits||{},norm=BookList.norm,idx=BookList.directory(edits);
      const list=[],seen=new Map(),pending=[[],[],[]];
      const blocked=new Set([...(session.authors?.persona||[]),...(session.authors?.ctx?.persona||[]),...(session.extraPersona||[])].map(norm));
      function include(name){
        if(!name||typeof name!=='string'||!norm(name))return;
        const g=idx.get(norm(name)),key=g?'id:'+g.id:'auto:'+name;
        if(!seen.has(key)){
          const entry={label:name,names:[name],...g,rows:[],aliases:[],index:list.length};
          seen.set(key,entry);list.push(entry);
        }
        return seen.get(key);
      }
      for(const [i,row] of st.rows.entries()){
        const d=row.card.classification,f=row.card.writer;
        if(d.state==='suggested'){
          const person=include(row.author);if(person)person.rows.push(row);
        }else{
          if(f.condition&&f.single&&!blocked.has(norm(f.single)))include(f.single);
          const conflict=d.source==='hold'||f.auto.reason==='conflict'||/conflict|ambiguous|typo|pending/i.test(f.auto.reason)||f.auto.names.length>1;
          pending[conflict?1:d.names.length?0:2].push({row,i});
        }
      }
      for(const row of st.hiddenRows||[])if(row.card.classification.state==='suggested')include(row.author);
      for(const g of edits.directory?.groups||[])include(g.label);
      for(const p of edits.writerPeople||[])include(p.name);
      for(const r of edits.authorRules||[]){
        const p=include(r.to);
        if(r.type==='alias'&&p&&!p.aliases.includes(r.from))p.aliases.push(r.from);
      }
      for(const p of session.cast?.people||[])if(!blocked.has(norm(p.name)))include(p.name);
      const visible=list.filter(p=>!p.deleted),pairs=[],excluded=new Set(edits.directory?.apart||[]);
      // Offer only visible pairs with cast evidence or a complete name token in common.
      const byName=new Map(visible.map(p=>[norm(p.label),p]));
      const offered=new Set();
      function suggest(a,b,why){
        if(!a||!b||a===b||!a.rows.length&&!b.rows.length)return;
        const key=JSON.stringify([a.label,b.label].map(norm).sort());
        if(offered.has(key)||excluded.has(key))return;
        offered.add(key);pairs.push({a,b,key,why});
      }
      for(const p of session.cast?.people||[])if(Array.isArray(p.aliases)){
        for(const n of p.aliases)if(typeof n==='string')suggest(byName.get(norm(p.name)),byName.get(norm(n)),'작품의 다른 이름');
      }
      for(const p of visible){
        const parts=norm(p.label).split(' ');
        for(let i=1;i<parts.length;i++){
          const name=parts.slice(0,i).join(' ');
          if(name.length>=2)suggest(p,byName.get(name),'이름 일부가 같아요');
        }
      }
      return {list,visible,pairs,pending,idx,stamp:session.authors?.byId,edits:session.edits};
    }
    function welcome(){
      const d=peopleData(),authors=d.visible.filter(p=>p.rows.length),count=d.pending.flat().length;
      if(authors.length<2&&!count&&!d.pairs.length)return '';
      return '<div class=welcome><b>이 방에서 발견한 작성자</b><p>'+
        esc(authors.slice(0,3).map(p=>p.label+' '+p.rows.length+'편').join(' · '))+
        (authors.length>3?' 외 '+(authors.length-3)+'명':'')+(count?' · 확인할 일기 '+count+'편':'')+'</p>'+
        B('peopleOpen','인물 정리','person','primary')+B('peopleLater','바로 읽기')+'</div>';
    }
    function peoplePanel(){
      st.peopleStamp=session.castStamp;
      const d=st.directoryView=peopleData(),{list,visible,pairs,pending}=d;
      const removed=list.filter(p=>p.deleted);
      const selected=st.selected||[],choosing=!!st.selected;
      const card=p=>{
        const aliases=p.names.filter(n=>n!==p.label);
        return '<div class=person data-person="'+p.index+'">'+
          (choosing?'<label><input type=checkbox data-select="'+p.index+'" '+(selected.includes(p.label)?'checked':'')+'>'+esc(p.label)+'</label>':
            '<b>'+esc(p.label)+'</b>')+
          (aliases.length?'<small>'+esc(aliases.join(' · '))+'</small>':'')+
          (p.aliases.length?'<small>이전 연결 · '+esc(p.aliases.join(', '))+'</small>':'')+
          '<div class=personActions>'+(p.deleted?B('peopleRestore'+p.index,'복원'):choosing?'<small>'+p.rows.length+'편</small>':
            (p.rows.length?B('peopleRead'+p.index,'일기 '+p.rows.length+'편 보기'):'')+
            B('peopleEdit'+p.index,'이름 편집')+B('peopleDelete'+p.index,'삭제'))+'</div></div>';
      };
      const sections=pending.map((rows,k)=>!rows.length?'':'<details class=relation><summary>'+
        ['작성자 후보를 확인해 주세요','작성자 단서가 서로 달라요','작성자를 선택해 주세요'][k]+' · '+rows.length+'편</summary>'+
        rows.map(({row,i})=>B('peopleReview'+i,esc([row.date,row.title].filter(Boolean).join(' · '))+' 〉','','option')).join('')+'</details>').join('');
      const suggestions=pairs.length?'<details class=relation><summary>같은 인물로 보이는 이름 · '+pairs.length+'건</summary>'+
        pairs.map(({a,b,why},i)=>'<p>'+esc(a.label+' · '+b.label)+'<br><small>'+why+'</small></p>'+
          B('peoplePair'+i,'같은 인물로 묶기')+B('peopleApart'+i,'별개로 유지')).join('')+'</details>':'';
      const undo=st.undo&&st.undo.directory===session.edits?.directory;
      return '<div class=people><p>이 방의 이름만 정리해요. 직접 바꾼 일기 제목은 그대로예요.</p>'+
        (st.welcome?B('peopleLater','지금 읽기','book','primary'):'')+
        (undo?'<div class=undo role=status>'+esc(st.undo.text)+B('peopleUndo','실행 취소')+'</div>':'')+
        (!choosing?sections+suggestions:'')+
        '<div class=personTools><input id=personSearch placeholder="이름이나 별명 검색" aria-label="인물 검색">'+
        B('peopleChoose',choosing?'취소':'선택')+'</div>'+
        (choosing?B('peopleMerge','같은 인물로 묶기 ('+selected.length+')','','primary',false,selected.length<2):'')+
        '<p id=peopleEmpty hidden>일치하는 이름이 없어요.</p>'+
        visible.filter(p=>p.rows.length).map(card).join('')+
        '<details id=extraPeople><summary>그 외 인물 ('+visible.filter(p=>!p.rows.length).length+')</summary>'+visible.filter(p=>!p.rows.length).map(card).join('')+'</details>'+
        (removed.length?'<details><summary>삭제한 인물 ('+removed.length+')</summary>'+removed.map(card).join('')+'</details>':'')+
        (!choosing?rulesPanel()+option('cast','작품 인물 정보 보기','person'):'')+'</div>';
    }
    function storeDirectory(next,text,undo=false){
      const prev=session.edits.directory||{groups:[],apart:[]};
      saveWriter(edits=>{edits.directory=next},()=>{
        st.undo=undo?null:{prev,directory:next,text};
        st.selected=null;
        if(get('#peopleDialog'))dismiss(true);
      },text);
    }
    function peoplePopup(title,content,saveLabel,callback){
      overlay(panel(title,'<div id=peopleDialog>'+content+'<p role=status id=writerNotice></p><div class=writerActions>'+
        B('dismiss','취소')+B('peopleConfirm',saveLabel,'','primary')+'</div></div>'));
      const dialog=get('#peopleDialog'),sessionEdits=session.edits,stamp=session.authors?.byId;
      dialog.querySelector('[data-a=peopleConfirm]').onclick=e=>{
        e.stopPropagation();
        if(session.edits!==sessionEdits||stamp!==session.authors?.byId)return get('#writerNotice').textContent='저장 내용이 바뀌었어요. 닫고 다시 확인해 주세요.';
        callback();
      };
    }
    function peopleAction(action){
      const d=st.directoryView,norm=BookList.norm,edits=session.edits||{},dir=edits.directory||{groups:[],apart:[]};
      const i=Number(action.match(/\d+$/)?.[0]),cmd=action.replace(/\d+$/,''),p=d?.list[i];
      if(cmd==='peopleOpen'){st.settings=true;st.sub=1;st.selected=null;return draw()}
      if(cmd==='peopleLater'){st.welcome=false;st.settings=false;st.selected=null;return openRow(st.rows[0]?.uid)}
      if(!d||d.stamp!==session.authors?.byId||d.edits!==session.edits){st.selected=null;return draw()}
      if(cmd==='peopleReview'){
        const uid=d.pending.flat().find(x=>x.i===i)?.row.uid,row=st.rows.find(r=>r.uid===uid);
        return row?writerPanel(row):draw();
      }
      if(cmd==='peopleRead'){
        st.settings=false;st.welcome=false;st.reading=false;st.folded=false;st.query=st.author='';st.starred=false;
        capture();st.author=p.label;
        st.listY=0;st.current=p.rows[0].uid;st.reveal=true;return draw();
      }
      if(cmd==='peopleChoose'){st.selected=st.selected?null:[];return draw()}
      if(cmd==='peopleUndo'&&st.undo?.directory===edits.directory&&st.undo)return storeDirectory(st.undo.prev,'변경을 취소했어요.',true);
      if(cmd==='peopleApart')return storeDirectory({...dir,apart:[...dir.apart,d.pairs[i].key]},'따로 표시할게요.');
      const make=(member,names=member.names,label=member.label)=>({id:member.id||'g'+((edits.version||0)+1),label,names,deleted:!!member.deleted});
      const replace=(members,group)=>({...dir,groups:[...dir.groups.filter(g=>!members.some(m=>m.id===g.id)),group]});
      if(cmd==='peopleDelete'||cmd==='peopleRestore'){
        const del=!p.deleted;
        const commit=()=>storeDirectory(replace([p],{...make(p),deleted:del}),del?'목록에서 삭제했어요.':'인물을 복원했어요.');
        if(!del)return commit();
        return peoplePopup('인물 목록에서 삭제할까요?','<b>'+esc(p.label)+'</b><p>일기 '+p.rows.length+'편과 작성자 표시는 그대로 남아요. 인물 목록과 추천에서만 빠지며 여기에서 복원할 수 있어요.</p>','삭제',commit);
      }
      const merge=cmd==='peopleMerge'||cmd==='peoplePair';
      if(!merge&&cmd!=='peopleEdit')return;
      const members=!merge?[p]:cmd==='peoplePair'?[d.pairs[i].a,d.pairs[i].b]:st.selected.map(name=>d.visible.find(x=>x.label===name));
      if(members.some(x=>!x)||!members.length)return;
      const first=members[0],keys=new Set(members.flatMap(x=>x.names.map(norm)));
      const names=Array.from(new Set(members.flatMap(x=>x.names)));
      const choices=members.map(m=>m.label);
      const fields='<label>대표 이름<input id=mainName maxlength=60 value="'+esc(first.label)+'"></label>'+
        (merge?'<p>선택한 이름 '+members.length+'개</p>'+choices.map((n,i)=>B('peoplePick'+i,esc(n))).join('')+
        '<p>기존 별명도 유지해요. 앞으로 이 이름으로 찾은 일기를 함께 모아요.</p>':
        '<label>별명과 다른 이름 · 한 줄에 하나씩<textarea id=otherNames rows=3>'+esc(names.slice(1).join('\n'))+'</textarea></label><p>이름을 지우면 해당 이름이 분리돼요. 대표 이름을 바꾸면 이전 이름은 별명으로 남아요.</p>')+
        '<div class=impact aria-live=polite></div>';
      let next;
      peoplePopup(merge?'같은 인물로 묶을까요?':'이름 편집',fields,merge?'같은 인물로 묶기':'변경 저장',()=>{
        preview();if(next)storeDirectory(next,merge?'이름을 묶었어요.':'이름을 변경했어요.');
      });
      const main=get('#mainName'),other=get('#otherNames'),area=get('.impact');
      if(other&&names.length>1){
        const split=document.createElement('div');other.closest('label').after(split);
        names.slice(1).forEach(n=>{
          const button=document.createElement('button');button.type='button';button.textContent=n+' 분리';
          button.onclick=()=>{other.value=other.value.split('\n').filter(v=>norm(v)!==norm(n)).join('\n');preview()};
          split.append(button);
        });
      }
      function preview(){
        const clean=n=>n.trim().replace(/\s+/g,' '),label=clean(main.value);
        const values=[label,...(merge?names:[first.label,...other.value.split('\n').map(clean)])];
        const unique=new Map();
        for(const n of values)if(n&&!unique.has(norm(n)))unique.set(norm(n),n);
        next=null;
        const save=get('[data-a=peopleConfirm]');
        save.disabled=true;
        if(/^(미분류|확인 필요)( · |$)/.test(label)){area.textContent='작성자 상태와 다른 이름을 입력해 주세요.';return}
        if(!label||[...unique.values()].some(n=>n.length>60)){area.textContent='이름은 1~60자로 입력해 주세요.';return}
        for(const k of unique.keys())if(!keys.has(k)&&d.list.some(x=>x.names.some(n=>norm(n)===k))){
          area.textContent='이미 있는 이름이에요. 인물 목록에서 두 이름을 선택해 묶거나 삭제한 인물을 복원해 주세요.';return
        }
        const updated=replace(members,make(first,[...unique.values()],label)),draft={...edits,directory:updated};
        const idx=BookList.directory(draft);
        let changed=0,total=0,held=0;
        for(const r of st.rows){
          const result=BookList.resolve(r.card.writer,r.uid,draft,idx);
          if(norm(result.group)===norm(label)||keys.has(norm(r.author)))total++;
          if(result.group!==r.author)changed++;
          if(result.source==='personal'&&keys.has(norm(r.author)))held++;
        }
        area.textContent=label+' · 관련 일기 '+total+'편 · 작성자 표시 변경 '+changed+'편'+(held?' · 직접 지정 '+held+'편은 그대로예요.':'');
        const hiddenChanges=(st.hiddenRows||[]).filter(r=>BookList.resolve(r.card.writer,r.uid,draft,idx).group!==r.author).length;
        if(hiddenChanges)area.textContent+=' · 제외한 일기 '+hiddenChanges+'편에도 반영돼요.';
        const detached=names.filter(n=>!unique.has(norm(n)));
        if(detached.length)area.textContent+=' · 분리할 이름 '+detached.join(', ')+'. 원래 단서를 다시 확인하고 모호한 일기는 확인 목록에 남겨요.';
        next=updated;save.disabled=false;
      }
      main.oninput=preview;if(other)other.oninput=preview;
      get('#peopleDialog').querySelectorAll('[data-a^=peoplePick]').forEach((b,k)=>b.onclick=e=>{e.stopPropagation();main.value=choices[k];preview()});
      preview();
    }


    function rulesPanel(){
      const edits=session.edits||{},rules=edits.authorRules||[];
      if(!rules.length)return '';
      const items=rules.map(r=>{
        const targets=st.rows.filter(x=>x.card.classification.rule===r.id);
        const count=targets.filter(x=>x.card.classification.source!=='hold').length;
        return '<details class=relation><summary>'+esc(r.from)+' → '+esc(r.to)+' · '+count+'편</summary><p>'+
          (r.type==='same'?'같은 판정 조건 · 요청 '+esc(r.ask):'같은 인물 · 별명')+
          ' · 처음 선택 '+r.ids.length+'편 · '+(r.until==null?'새 일기에도 적용':'기존 범위만')+'</p>'+
          targets.map(x=>'<p>'+esc(x.date+' '+x.title)+(x.card.classification.source==='hold'?' · 보류':'')+'</p>').join('')+
          (r.until==null?B('freeze'+r.id,'새 일기에는 적용하지 않기'):'')+B('unlink'+r.id,'연결 해제 및 다시 분류')+'</details>';
      });
      return '<h3>이 방의 작성자 규칙</h3><p>해제하면 다른 규칙과 자동 판정으로 다시 분류합니다. 한 편에 직접 지정한 이름은 유지됩니다.</p>'+
        (items.join('')||'<p>등록된 규칙이 없습니다. 일기에서 작성자 이름을 눌러 추가하세요.</p>');
    }
    function saveWriter(change,onSaved,text='작성자 변경을 저장했습니다.',record=false){
      const s=session;
      if(s.writing||run?.busy||s.stale||!s.catalog)return toast('저장과 갱신을 마친 뒤 다시 시도하세요. 다른 탭에서 변경했다면 새로고침하세요.');
      const edits={...s.edits,version:(s.edits.version||0)+1};
      change(edits);
      s.writing++;
      s.queue=s.queue.then(async()=>{
        try{
          await library(s.id,stored=>{verifyRevision(s,stored);return {edits}});
        }catch(err){
          s.stale=err.message==='stale';s.error=(record?'일기 관리 저장 실패 · ':'작성자 저장 실패 · ')+storageError(err);
          if(s===session){
            const box=get('#writerNotice');if(box)box.textContent=s.error;
            toast(s.error);
          }
          return;
        }finally{s.writing--;if(s===session)savedStatus()}
        installIndex(s,{catalog:s.catalog,edits});
        if(session!==s)return;
        if(record){if(s.error?.startsWith('일기 관리 저장 실패'))s.error='';commitList(s);onSaved?.()}else{onSaved?.();commitList(s)}repaintAuthors();
        if(normal()&&reader.open){
          if(get('#writerNotice'))dismiss(true);
          draw();if(!record&&!get('.undo'))toast(text);
        }
      });
    }
    function writerPanel(row){
      const card=row.card,f=card.writer,s=session,edit=s.edits[row.uid]||{},norm=BookList.norm;
      const blocked=new Set([...(s.authors.persona||[]),...(s.authors.ctx?.persona||[]),...(s.extraPersona||[])].map(norm));
      const candidates=new Map(),idx=BookList.directory(s.edits);
      for(const g of s.edits.directory?.groups||[])if(g.deleted)for(const n of g.names)blocked.add(norm(n));
      function add(name,group,via){
        const g=idx.get(norm(name));if(g)name=g.label;
        if(typeof name!=='string'||!name.trim()||name.length>60||blocked.has(norm(name))||candidates.has(norm(name)))return;
        candidates.set(norm(name),{name,group,via});
      }
      for(const r of s.edits.authorRules||[])if(r.type==='alias'&&blocked.has(norm(r.to)))blocked.add(norm(r.from));
      for(const n of f.auto.names)add(n,0,'자동 후보');
      for(const v of f.valid)add(v.name,0,v.kind==='request'?'요청':'일기 표기');
      for(const x of st.rows)if(x.card.classification.state==='suggested')for(const n of x.card.classification.names)add(n,1,'');
      for(const r of s.edits.authorRules||[]){add(r.to,1,'대표 이름');add(r.from,1,'연결 표기')}
      for(const p of s.edits.directory?.groups||[])add(p.label,1,'대표 이름');
      for(const p of s.edits.writerPeople||[])add(p.name,1,'이전 지정');
      for(const p of s.cast?.people||[])add(p.name,2,p.conflict?'동명 주의':'');
      const choices=[...candidates.values()];
      const quick=f.auto.state==='review'&&f.single&&!f.blocked&&!blocked.has(norm(f.single))&&card.classification.source==='auto';
      const source=writerSource[card.classification.source],restored=BookList.resolve(f,row.uid,{...s.edits,[row.uid]:{}});
      overlay(panel('작성자 수정','<div class=writer><small>'+source+'</small><strong>'+esc(row.author)+'</strong>'+
        (quick?'<div class=question>'+esc(f.single)+'의 일기가 맞나요?<div>'+B('acceptWriter','맞아요','','primary')+B('chooseWriter','다른 인물 선택')+'</div></div>':'')+
        '<div id=writerPick'+(quick?' hidden':'')+'><label>이름 검색 또는 직접 입력<input id=writerName maxlength=60 autocomplete=off placeholder="이름을 입력하세요"></label><div id=names></div></div>'+
        '<div id=writerScope></div><div id=writerNotice role=status></div>'+
        (edit.author?B('resetWriter','직접 지정 해제 → '+esc(restored.group),'','option'):'')+
        '<div class=writerActions>'+B('cancelWriter','취소')+B('saveWriter','이 일기만 변경','','primary',false,true)+'</div></div>'));
      const input=get('#writerName'),area=get('#writerScope'),save=get('[data-a=saveWriter]');
      const stamp=card.writer;
      let type;
      function refresh(mode){
        const q=norm(input.value);
        get('#names').innerHTML=['추천','이 방의 작성자','작품 인물'].map((label,g)=>{
          const options=choices.map(({name,group,via},i)=>group===g&&(norm(name).includes(q)||idx.get(norm(name))?.names.some(n=>norm(n).includes(q)))?
            B('pickWriter'+i,esc(name)+(via?' <small>'+via+'</small>':''),'',q===norm(name)?'picked':''):'').join('');
          if(!options)return '';
          return '<details '+(g<2||q?'open':'')+'><summary>'+label+'</summary>'+options+'</details>';
        }).join('');
        const name=input.value.trim().replace(/\s+/g,' ');save.disabled=!name;
        if(idx.get(norm(name))?.deleted){save.disabled=true;area.textContent='삭제한 이름이에요. 인물 관리에서 먼저 복원해 주세요.';return}
        area.replaceChildren();save.textContent='이 일기만 변경';
        if(!name)return;
        type=norm(name)===norm(f.single)||mode==='same'?'same':'alias';
        area.innerHTML='<strong>'+esc(row.author)+' → '+esc(name)+'</strong><p class=scopeNote>다른 일기는 그대로예요.</p>';
        if(edit.author||!f.single||f.blocked||type==='same'&&!f.condition)return;
        const more=document.createElement('details');more.innerHTML='<summary>다른 일기도 변경하기</summary>';area.append(more);more.open=!!mode;
        if(card.classification.source==='directory'){more.insertAdjacentHTML('beforeend','<p>묶인 이름을 함께 바꾸려면 인물 관리에서 대표 이름을 변경해 주세요.</p>');return}
        if(f.condition&&norm(name)!==norm(f.single)){
          more.insertAdjacentHTML('beforeend','<label>대상 기준 <select id=ruleType><option value=alias>같은 작성자 표기</option><option value=same>같은 요청과 판정 조건만</option></select></label>');
          const select=get('#ruleType');select.value=type;select.onchange=()=>refresh(select.value);
        }
        let r;
        try{r=BookList.makeRule(card,name,type,true,false,s.authors.cards,s.edits,s.catalog.serial)}
        catch(err){more.insertAdjacentHTML('beforeend','<p>여러 편에 함께 적용할 수 없어요. 이 일기만 변경하거나 인물 관리에서 기존 연결을 확인해 주세요.</p>');return}
        const ids=new Set(r.ids);
        more.insertAdjacentHTML('beforeend','<label><input id=batchWriter type=checkbox> 이 방의 '+(type==='same'?'같은 조건':esc(f.single)+' 표기')+' 모두 ('+ids.size+'편)</label>'+
          '<details><summary>대상 일기 확인</summary>'+st.rows.filter(x=>ids.has(x.uid)).map(x=>'<p>'+esc(x.date+' '+x.title)+'</p>').join('')+'</details>'+
          '<label><input id=futureWriter type=checkbox> 앞으로 같은 '+(type==='same'?'조건':'표기')+'에도 적용</label><small>범위를 선택하면 인물 관리에서 해제할 수 있는 규칙으로 저장됩니다.</small>');
      }
      area.addEventListener('change',()=>{
        const all=get('#batchWriter'),future=get('#futureWriter');if(!all)return;
        const count=all.checked?area.querySelectorAll('details details p').length:1;
        save.textContent=count>1?count+'편 변경':future.checked?'변경하고 앞으로도 적용':'이 일기만 변경';
        area.querySelector('.scopeNote').textContent=(count>1?'이 방에서 '+count+'편을 변경해요.':'다른 일기는 그대로예요.')+(future.checked?' 새 일기에도 적용해요.':'');
      });
      const pick=()=>{get('#writerPick').hidden=false;get('.question')?.remove()};
      input.oninput=()=>refresh();
      function submit(){
        const name=input.value.trim().replace(/\s+/g,' ');
        if(!name||name.length>60)return;
        if(card.writer!==stamp||!s.authors.cards.includes(card))return get('#writerNotice').textContent='판정 결과가 바뀌었습니다. 닫고 다시 열어 주세요.';
        const all=get('#batchWriter')?.checked,future=get('#futureWriter')?.checked;
        try{
          saveWriter(edits=>{
            const people=[...(edits.writerPeople||[])];
            let person=people.find(p=>p.name===name);
            if(!person){person={id:'p'+(people.length+1),name};people.push(person)}
            edits.writerPeople=people;
            if(all||future){
              const rule=BookList.makeRule(card,name,type,all,future,s.authors.cards,s.edits,s.catalog.serial);
              rule.id=edits.version;rule.person=person.id;
              if(edits.retiredRules)edits.retiredRules=edits.retiredRules.filter(k=>k!==Archive.ruleKey(rule));
              edits.authorRules=[...(edits.authorRules||[]),rule];
            }else edits[row.uid]={...edit,author:name,person:person.id,authorCleared:false};
          });
        }catch(err){get('#writerNotice').textContent=err.message}
      }
      get('.writer').onclick=e=>{
        const key=e.target.closest('button')?.dataset.a||'';
        if(key==='cancelWriter')dismiss(true);
        if(key==='chooseWriter'){pick();input.focus()}
        if(key==='acceptWriter'||key.startsWith('pickWriter')){
          pick();input.value=key==='acceptWriter'?f.single:choices[+key.slice(10)].name;refresh();
          area.scrollIntoView?.({block:'nearest'});
        }
        if(key==='saveWriter')submit();
        if(key==='resetWriter')saveWriter(edits=>{const next={...edit};delete next.author;delete next.person;next.authorCleared=true;edits[row.uid]=next});
      };
      refresh();
      if(quick)get('[data-a=acceptWriter]').focus({preventScroll:true});
      else get('.panel button').focus({preventScroll:true});
    }


    function edit(uid,patch){
      const s=session;
      if(!uid||s.writing||run?.busy||s.stale||!s.catalog||!s.authors.cards.some(c=>c.uid===uid)){
        toast('갱신을 마치거나 새로고침한 후 다시 시도하세요.');return;
      }
      s.writing++;s.error='';savedStatus();
      s.queue=s.queue.then(async()=>{
        try{
          const edits={...s.edits,[uid]:{...s.edits[uid],...patch},version:(s.edits.version||0)+1};
          await library(s.id,stored=>{verifyRevision(s,stored);return {edits}});
          installIndex(s,{catalog:s.catalog,edits});
          if(s===session){commitList(s);if(get('#rename'))dismiss(true)}
        }catch(e){
          s.stale=e.message==='stale';s.error='편집 저장 실패 · '+storageError(e);
          if(session===s&&normal())toast(s.error);
        }finally{s.writing--;if(session===s)savedStatus()}
      });
    }
    function collect(full=false){
      if(run?.busy||session.writing||session.loading)return;
      st.settings=st.skip=false;st.sub=-1;
      if(!session.book&&!run){
        st.welcome=true;fillFirst(session);firstCollect();progress();
        if(!run){draw();progress()}return;
      }
      if(!canRefresh(session)){st.settings=true;st.sub=2;draw();return}
      if(full)btn('start').click();else firstCollect();
      draw();
    }
    async function diagnostic(a){
      const result=get('#result');
      if(!session.book&&!run){toast('먼저 일기를 수집하세요.');return}
      if(a==='simple'){box.hidden=true;await btn('copy').onclick()}
      if(a==='detail')await runDiagnostic(false,false);
      if(a==='file'){
        if(!canReport(session)){toast('저장 완료 후 다시 시도하세요.');return}
        btn('detailFile').click();
        return overlay(panel('진단 JSON 저장','<p>'+esc(btn('privateScope').textContent)+'</p><label class=row><input type=checkbox id=rawFile style="width:auto">요청과 응답 원문, 일기 본문, 개인 제목 포함</label><p>민감한 내용을 담은 파일은 공개하지 마세요.</p>'+B('download','이 기기에 저장','','primary')));
      }
      if(!app.contains(result))return;
      result.textContent=a==='simple'?btn('copy').textContent:btn('detailStatus').textContent;
      if(!box.hidden)overlay(panel('직접 복사','<p>복사가 제한되었습니다. 직접 선택하거나 JSON 저장을 이용하세요.</p><textarea readonly>'+esc(box.value)+'</textarea>'));
    }

    function tune(action){
      const a=get('article'),pos=a&&measure(a);
      if(action==='default')st.style={...ui.defaults};
      else {const [,key,value]=action.split(':');st.style=styleOf({...st.style,[key]:+value})}
      const prior=prefs(),fields=prior.readingFields||Object.keys(prior.reading||{});
      const readingFields=action==='default'?Object.keys(st.style):[...new Set([...fields,action.split(':')[1]])];
      savePrefs({reading:st.style,readingFields});
      const box=get('.prefs .panel')||get('.settings');
      for(const b of box.querySelectorAll('button[aria-pressed]')){
        const [,key,value]=b.dataset.a.split(':'),on=st.style[key]===+value;
        if(b.getAttribute('aria-pressed')===String(on))continue;
        b.setAttribute('aria-pressed',String(on));
        if(key==='paper')b.textContent=on?'✓':'';
      }
      for(const step of box.querySelectorAll('.step')){
        const [minus,plus]=step.querySelectorAll('button'),key=minus.dataset.a.split(':')[1];
        const value=st.style[key],size=key==='size';
        const out=step.querySelector('output').firstChild;
        if(out.nodeValue!==String(value))out.nodeValue=String(value);
        for(const [button,n,off] of [[minus,value-1,value<=(size?14:1)],[plus,value+1,value>=(size?30:7)]]){
          button.dataset.a='set:'+key+':'+n;
          button.disabled=false;
          button.setAttribute('aria-disabled',String(off));
        }
      }
      ui.apply(app,st.style,st.small);
      if(a){restore(a,pos);st.places.set(st.current,pos)}
    }
    // Update individual fields without invalidating the active article, its selection or scroll.
    function paintStar(uid,on){
      const index=st.rows.findIndex(r=>r.uid===uid);
      if(index<0)return;
      const r=st.rows[index];r.star=on;
      const key='s'+index;
      for(const b of app.querySelectorAll('button[data-a="'+key+'"]')){
        b.classList.toggle('star',on);
        b.setAttribute('aria-pressed',String(on));
        b.title=r.title+' 즐겨찾기 '+(on?'해제':'등록');b.setAttribute('aria-label',b.title);
      }
      if(!st.starred)return;
      const list=get('.items'),y=list?.scrollTop;
      filterRows();
      if(list){
        const node=get('.entry [data-a="d'+index+'"]')?.closest('.entry');
        if(node&&!on&&st.visible.length){
          const focused=node.contains(shadow.activeElement);
          node.remove();
          if(focused)get('[data-a=fav]').focus({preventScroll:true});
        }else if(!st.visible.length||(!node&&st.visible.includes(uid))){
          const tmp=document.createElement('template');
          tmp.innerHTML=ui.render({...st,skipReader:true}).list;
          list.replaceChildren(...tmp.content.querySelector('.items').childNodes);
        }
        list.scrollTop=y;
        get('.tools h2 small').textContent=st.visible.length+(st.visible.length===st.rows.length?'':' / '+st.rows.length)+'편';
      }
      if(get('article')){
        const i=st.visible.indexOf(st.current),cursor=st.rows.indexOf(current());
        get('.top>span').textContent=(st.query.trim()?'검색 ':'')+(i<0?'목록 밖':(i+1)+' / '+st.visible.length);
        const set=new Set(st.visible);
        get('[data-a=prev]').disabled=!st.rows.slice(0,cursor).some(x=>set.has(x.uid));
        get('[data-a=next]').disabled=!st.rows.slice(cursor+1).some(x=>set.has(x.uid));
      }
    }
    function toggleStar(row){
      const s=session,uid=row.uid;
      if(run?.busy||s.stale||!s.catalog||s.writing>(s.starWrites||0))return toast('저장 또는 갱신을 마친 뒤 다시 시도하세요.');
      const value=!row.star;
      s.starWrites=(s.starWrites||0)+1;s.writing++;
      s.pendingStars??=new Map();
      const revision={value};s.pendingStars.set(uid,revision);
      paintStar(uid,value);
      s.queue=s.queue.then(async()=>{
        try{
          const edits={...s.edits,[uid]:{...s.edits[uid],favorite:value},version:(s.edits.version||0)+1};
          await library(s.id,stored=>{verifyRevision(s,stored);return {edits}});
          s.edits=edits;
        }catch(err){
          s.stale=err.message==='stale';
          s.error='즐겨찾기 저장 실패 · '+storageError(err);
          if(s===session&&normal())toast(s.error);
        }finally{
          s.writing--;s.starWrites--;
          if(s.pendingStars.get(uid)===revision){
            s.pendingStars.delete(uid);
            if(s===session&&normal()&&value!==!!s.edits?.[uid]?.favorite)paintStar(uid,!value);
          }
          if(s===session&&!s.starWrites&&!normal())savedStatus();
        }
      });
    }
    async function act(a){
      if(st.archiving)return;
      if(a.startsWith('archive'))return archiveAction(a);
      if(st.restore)st.restore=null;
      const row=current(),c=row?.card;
      if(a==='exclude'||a.startsWith('record'))return recordAction(a);
      if(a.startsWith('people'))return peopleAction(a);
      if(a==='writer'&&c)return writerPanel(row);
      if(a.endsWith('Writer')||a.startsWith('pickWriter'))return;
      if(/^(unlink|freeze)\d+$/.test(a)){
        const unlink=a.startsWith('unlink'),id=+a.slice(6);
        const count=st.rows.filter(r=>r.card.classification.rule===id).length;
        if(!window.confirm(unlink?'연결을 해제하고 '+count+'편을 다시 분류할까요? 직접 지정한 이름은 유지됩니다.':'기존 적용 범위를 유지하고 새 일기에 적용을 중단할까요?'))return;
        return saveWriter(edits=>{
          if(unlink){
            const removed=edits.authorRules.find(r=>r.id===id);
            if(removed)edits.retiredRules=[...new Set([...(edits.retiredRules||[]),Archive.ruleKey(removed)])];
          }
          edits.authorRules=edits.authorRules.flatMap(r=>r.id!==id?[r]:unlink?[]:[{...r,until:session.catalog.serial}]);
        });
      }

      if(/^d\d+$/.test(a))return openRow(st.rows[+a.slice(1)]?.uid);
      if(/^s\d+$/.test(a)){
        const r=st.rows[+a.slice(1)];if(r)toggleStar(r);return;
      }
      if(/^menu\d$/.test(a)){
        if(a==='menu4'){
          if(!safeToLeave())return;
          if(session.dirty)remember(session);
          if(!run&&session.startup?.scan?.busy)session.startup.scan.ac.abort();
          st.settings=true;
        }
        st.selected=null;st.sub=+a.slice(4);return draw();
      }
      if(a.startsWith('set:')||a==='default')return tune(a);
      switch(a){
        case 'close':if(safeToLeave())closeReader();return;
        case 'skip':st.skip=true;saveView();break;
        case 'commands':st.settings=true;st.sub=2;break;
        case 'saveKeys':
          if(session.writing||run?.busy)return toast('갱신 완료 후 다시 시도하세요.');
          btn('common').value=get('#globalKeys').value;btn('local').value=get('#roomKeys').value;
          btn('save').click();
          if(session.settingsOK)for(const field of [get('#globalKeys'),get('#roomKeys')])field.defaultValue=field.value;
          return toast(session.settingsOK?'단축어 저장 완료':btn('saved').textContent);
        case 'collect':case 'refresh':return collect();
        case 'full':return collect(true);
        case 'stop':return btn('stop').click();
        case 'retry':if(session.error&&eligible(run))return persist();return collect(!run?.baseline);
        case 'helpList':st.settings=true;st.sub=5;break;
        case 'retryList':session.authors=null;session.units=session.responses;scheduleAuthors(session);break;
        case 'haltScan':return btn('firstStop').click();
        case 'trialScan':return discover(session);
        case 'cast':if(trial)return toast('테스트에서는 작품 정보를 조회하지 않습니다.');return btn('castOpen').click();
        case 'migrate':return btn('transferOpen').click();
        case 'guide':return overlay(panel('일기 모으기','<p>처음 연 방에서 일기 단축어를 선택하거나 직접 입력하고 수집을 누르세요. 과거 요청을 더 찾으려면 수집 설정에서 단축어를 저장하고 전체 갱신하세요.</p><p>본문 가운데를 누르면 메뉴가 나타납니다. 새 일기는 목록 위 갱신 버튼으로 확인하세요.</p>'));
        case 'simple':case 'detail':case 'file':return diagnostic(a);
        case 'download':{
          const raw=get('#rawFile').checked;dismiss();
          if(!offer||offer.book!==session.book||offer.visible!==session.visible)return toast('저장 범위가 변경되어 다시 선택해 주세요.');
          btn('privateCancel').click();
          if(raw&&!window.confirm('요청과 응답 원문, 일기, 개인 제목을 포함한 파일을 이 기기에 저장할까요?'))return;
          const result=get('#result');await runDiagnostic(true,raw);
          if(result)result.textContent=btn('detailStatus').textContent;return;
        }
        case 'version':if(trial)return;

          if(++taps>=5){unlocked=true;btn('toShelf').hidden=false;draw();toast('개발자 모드 활성화 · 이 방에서만 유지됩니다.')}
          return;
        case 'dev':return developer();
        case 'lock':unlocked=false;taps=0;btn('toShelf').hidden=true;break;
        case 'settings':st.settings=true;st.sub=-1;break;
        case 'back':return back();
        case 'read':case 'fold':st.settings=false;st.reading=st.folded=true;break;
        case 'list':case 'return':st.settings=st.reading=st.folded=false;break;
        case 'fav':st.starred=!st.starred;return search();
        case 'clear':st.starred=false;st.query=st.author=get('input[type=search]').value='';return search();
        case 'next':case 'prev':{
          const forward=a==='next',i=st.rows.indexOf(row);
          const candidates=forward?st.rows.slice(i+1):st.rows.slice(0,i).reverse();
          return openRow(candidates.find(r=>st.visible.includes(r.uid))?.uid);
        }
        case 'more':return overlay(ui.render({rows:[]}).morePanel);
        case 'aa':return overlay(ui.render({rows:[],style:st.style}).readingPanel);
        case 'dismiss':return dismiss();
        case 'rename':return overlay(panel('제목 수정','<label>일기 제목<input id=rename maxlength=160 value="'+esc(row.title)+'"></label><div class=wrap>'+B('auto','기본 제목 복원')+B('saveTitle','저장','','primary')+'</div>'));
        case 'auto':case 'saveTitle':return edit(row.uid,{title:a==='auto'?'':get('#rename').value.trim()});
        case 'copy':
          try{await navigator.clipboard.writeText(row.body);dismiss();toast('본문을 복사했습니다.')}
          catch{overlay(panel('직접 복사','<textarea readonly>'+esc(row.body)+'</textarea>'));get('textarea').select()}return;
        case 'raw':return overlay(panel('응답 원문','<p>이 일기를 포함한 응답 전체입니다.</p><pre>'+esc(c.original)+'</pre>'));
        case 'details':return overlay(panel('기록 정보','<p>'+esc([row.title,row.author,row.date,'작성자별 '+row.ordinal+'번째 일기','응답 안 '+c.piece.order+' / '+c.pieceCount+'편','본문 '+row.body.length+'자'].filter(Boolean).join('\n'))+'</p>'));
      }
      draw();
    }
    app.addEventListener('click',e=>{
      if(!normal()||session!==st.s||room()!==session.id)return;
      const b=e.target.closest('button[data-a]');
      if(b&&!b.disabled&&b.getAttribute('aria-disabled')!=='true'){
        if(['read','list','settings','back','dev','full','refresh'].includes(b.dataset.a)&&!safeToLeave())return;
        act(b.dataset.a);
      }
      else if(e.target.classList.contains('veil'))dismiss();
    });
    app.addEventListener('input',e=>{
      if(e.target.id==='manual'){btn('firstExtra').value=e.target.value;selectionNote()}
      if(e.target.hasAttribute('data-record'))return markRecord(e.target);
      if(e.target.id==='personSearch'){
        const key=BookList.norm(e.target.value);
        for(const el of app.querySelectorAll('[data-person]')){
          const p=st.directoryView.list[+el.dataset.person];
          el.hidden=![...p.names,...p.aliases].some(n=>BookList.norm(n).includes(key));
          if(!el.hidden&&key&&el.closest('details'))el.closest('details').open=true;
        }
        get('#peopleEmpty').hidden=!!app.querySelector('[data-person]:not([hidden])');
      }
      if(e.target.hasAttribute('data-select')){
        const name=st.directoryView.list[+e.target.dataset.select].label;
        if(e.target.checked)st.selected.push(name);else st.selected=st.selected.filter(n=>n!==name);
        const merge=get('[data-a=peopleMerge]');merge.disabled=st.selected.length<2;merge.textContent='같은 인물로 묶기 ('+st.selected.length+')';
      }

      if(e.target.type==='search'&&!e.isComposing){st.query=e.target.value;search()}
    });
    app.addEventListener('compositionstart',e=>{if(e.target.type==='search')st.composing=true});
    app.addEventListener('compositionend',e=>{
      if(e.target.type!=='search'||!normal())return;
      st.composing=false;st.query=e.target.value;search();
      if(st.waitingForInput){st.waitingForInput=false;changed()}
    });
    app.addEventListener('change',e=>{if(e.target.id==='who'){st.author=e.target.value;search()}});
    app.addEventListener('keydown',e=>{
      if(e.isComposing)return;
      if(e.key==='Tab'&&get('section.quiet'))ui.menus(get('section'),true);
      if(e.key==='Enter'&&e.target.id==='rename'){e.preventDefault();act('saveTitle')}
    });
    new MutationObserver(()=>{
      const note=get('#migration');if(note)note.textContent=btn('transferNote').textContent;
    }).observe(btn('transferNote'),{childList:true});
    function layout(){
      if(!normal()||!reader.open)return;
      const vv=window.visualViewport;
      if(vv&&window.innerWidth<=855){
        reader.style.height=vv.height+'px';reader.style.top=vv.offsetTop+'px';reader.style.bottom='auto';
      }else for(const key of ['height','top','bottom'])reader.style.removeProperty(key);
      const narrowNow=small(),width=app.clientWidth,a=get('article');
      const resized=st.width&&st.width!==width;
      // ResizeObserver can run before the scroll event or its 120ms debounce.
      // A newer live offset supersedes the old paragraph, even if it was zero.
      const moved=resized&&a&&settledTop.get(a)!==a.scrollTop;
      if(moved)capture();
      if(st.small!==narrowNow&&!get('.veil')&&!st.settings&&!get('#manual'))draw(false,!!resized&&!moved);
      else {
        ui.apply(app,st.style,narrowNow);
        const pos=st.places.get(st.current);
        if(resized&&!moved&&a&&pos)restore(a,pos);
      }
      st.width=width;
    }
    if(!trial)document.fonts?.addEventListener?.('loadingdone',()=>{
      const a=get('article');
      if(!normal()||!reader.open||!a)return;
      const pos=settledTop.get(a)===a.scrollTop?st.places.get(st.current):measure(a);
      ui.fit(app);restore(a,pos);
    });
    // A layout change can switch the shelf between its folded and wide
    // modes, changing the element being observed. Coalesce these callbacks
    // outside the ResizeObserver delivery loop.
    if(!trial&&window.ResizeObserver){
      let pendingFrame=0;
      watch=new ResizeObserver(()=>{
        if(!pendingFrame)pendingFrame=requestAnimationFrame(()=>{pendingFrame=0;layout()});
      });
      watch.observe(app);
    }
    if(!trial)window.addEventListener('resize',layout);
    if(!trial)window.visualViewport?.addEventListener('resize',layout);
    if(!trial)window.addEventListener('pagehide',checkpoint);
    const readStyle=()=>st?.style||styleOf(prefs().reading||{size:prefs().fontSize});
    const inspecting=()=>st?.s===session&&st.inspecting;
    return {normal,enter,leave,draw,changed,progress,back,escape,outside,readStyle,inspecting,
      archiving:()=>normal()&&st?.settings&&st.sub===4};
  })();

  Vault.boot(()=>{
  reset();
  document.body.append(host);
  });
  function startTrial(mode){
    if(run?.busy||session.writing||session.loading||session.startup?.scan?.busy){
      btn('trialState').textContent='조회와 저장이 끝난 뒤 시작하세요.';return;
    }
    const data=new Map([[gmKey,JSON.stringify({schema:1,common:[],rooms:{},preferences:{welcomed:mode==='room'}})]]);
    if(session.testing)return;
    const parent=session;
    parent.testing=true;
    const sandbox={mode,room:active,release:()=>{parent.testing=false},store:{edits:{},picks:[]},restart:()=>startTrial(mode)};
    try{moabom(sandbox,(k,fallback)=>data.has(k)?data.get(k):fallback,(k,v)=>data.set(k,v))}catch{parent.testing=false;btn('trialState').textContent='테스트를 시작할 수 없습니다.'}
  }
  if(!trial){
    btn('trialApp').onclick=()=>startTrial('app');
    btn('trialRoom').onclick=()=>startTrial('room');
  }else{
    const bar=document.createElement('div');
    bar.className='trialBar';
    bar.innerHTML='<b>테스트 · '+(trial.mode==='app'?'프로그램':'채팅방')+' 처음 사용</b><button>다시 시작</button><button>테스트 종료</button>';
    reader.prepend(bar);
    const finish=restart=>{
      if(trial.done)return;
      trial.done=true;trial.release();
      clearInterval(trial.timer);clearTimeout(session.firstTimer);
      session.startup?.scan?.ac.abort();run?.ac.abort();closeCast();
      window.removeEventListener('pagehide',onLeave);
      if(reader.open){if(reader.close)reader.close();else reader.removeAttribute('open')}
      host.remove();
      if(restart&&room()===trial.room)trial.restart();
    };
    trial.finish=finish;
    bar.children[1].onclick=()=>finish(true);
    bar.children[2].onclick=()=>finish(false);
    trial.timer=setInterval(()=>{if(room()!==trial.room)finish(false)},300);
    const onLeave=()=>finish(false);
    window.addEventListener('pagehide',onLeave,{once:true});
    btn('open').click();
    return;
  }


  setInterval(() => { if(!session)return; if (room() !== active) reset(); else closeCast.check(); },300);
  window.addEventListener('pagehide',()=>{if(!session)return;closeCast();session.startup?.scan?.ac.abort();remember(session);run?.ac.abort();});
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&session) remember(session);});
  window.addEventListener('pageshow',e=>{if(e.persisted&&session) reset();});
})(null,(...args)=>GM_getValue(...args),(...args)=>GM_setValue(...args));
