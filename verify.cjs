// Run from the repository root with Node.js. No network or user records.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const files=['CHANGELOG.md','LICENSES.txt','Moabom.update.json','Moabom.user.js','Moabom.version.json','README.md','export.js','verify.cjs'];
function inventory(dir=''){
 return fs.readdirSync(path.join(__dirname,dir),{withFileTypes:true}).flatMap(d=>{
   if(!dir&&d.name==='.git')return [];
   const p=dir+d.name;
   assert.ok(!d.isSymbolicLink(),p);
   return d.isDirectory()?inventory(p+'/'):[p];
 });
}
assert.deepEqual(inventory().sort(),files);
const read=f=>fs.readFileSync(path.join(__dirname,f),'utf8');
for(const f of files){
 let s=read(f);
 if(f==='Moabom.user.js'){
  const icon=s.match(/class=collectMark [^>]*src="(data:image\/png;base64,([A-Za-z0-9+/=]+))"/);
  assert(icon);
  assert.equal(require('node:crypto').createHash('sha256').update(Buffer.from(icon[2],'base64')).digest('base64'),'LmZbAmnKTgSRDdLFiBwz/uCjfeJh35NUkOBwkQPSE2c=');
  s=s.replace(icon[1],'');
 }
 assert.ok(!/(?:[a-f0-9]{24}|[a-z]:[\\/]Users[\\/]|\/Users\/|\/home\/|github_pat_[a-z0-9_]{12,}|gh[pousr]_[a-z0-9]{16,}|Bearer\s+[\w.-]{12,}|-----BEGIN [\w ]+PRIVATE KEY-----|data:image\/\w+;base64,|[\w-]{15,}\.[\w-]{20,}\.[\w-]{15,})/i.test(s),f);
 if(f.endsWith('.js'))new Function(s);
}
const js=read('Moabom.user.js');
assert.doesNotMatch(js,/btn\('open'\)|#open\b|id="open"/);
assert.equal(js.match(/shelf\.enter\(\)/g).length,1);
assert(js.includes("outer.id='moabom-launch-host'")&&js.includes("outer.attachShadow({mode:'open'})"));
assert(js.includes("b.id='moabom-launch';b.type='button'")&&js.includes("b.setAttribute('aria-label','모아봄 열기')"));
const header=js.split('// ==/UserScript==')[0];
const field=k=>{
 const lines=header.split('\n').filter(l=>l.startsWith('// @'+k+' '));
 assert.equal(lines.length,1,k);
 return lines[0].slice(k.length+4).trim();
};
assert.equal(field('name'),'모아봄');
assert.equal(field('namespace'),'local.crack.history');
assert.equal(field('match'),'https://crack.wrtn.ai/*');
const version='0.9.1',manager=field('version');
assert.equal(manager,'0.9.0.15');
assert(js.includes("version:'"+version+"',channel:'시험판',candidate:'RC3',build:'T12'"));
assert.ok(read('CHANGELOG.md').startsWith('# 변경 기록\n\n## '+manager+' 공개 베타'));
assert(!js.includes('#app .single{')&&js.includes('#app .rcAnswers .answerRow'));
assert(js.includes("get(':scope > [role=status].notice')"));
// Neither reading surface should install separate artwork controls.
assert.doesNotMatch(js,/\b(?:connectZoom|openZoom|activeZoom|zoomTargets|zoomOpen|sceneZoom|zPan|zBar|zHint)\b|data-z=|원형 확대/);
assert.match(js,/touch-action:\s*pan-y pinch-zoom/);
const url='https://raw.githubusercontent.com/moamoa281226-star/Moabom/main/Moabom.user.js';
for(const k of ['downloadURL','updateURL'])assert.equal(field(k),url);
const releaseText=read('Moabom.version.json');
const releaseInfo=JSON.parse(releaseText);
assert.deepEqual(releaseInfo,{schema:1,version:manager});
assert.match(releaseInfo.version,/^(?:0|[1-9]\d{0,5})(?:\.(?:0|[1-9]\d{0,5})){2,3}$/);
assert.equal(releaseText.trim(),JSON.stringify(releaseInfo));
assert.deepEqual([...js.matchAll(/const running='([^']+)';/g)].map(x=>x[1]),[manager]);
assert.deepEqual([...js.matchAll(/const endpoint='([^']+)';/g)].map(x=>x[1]),[url.replace('Moabom.user.js','Moabom.update.json')]);
assert.ok(read('README.md').includes('('+url+')'));
const updateInfo=JSON.parse(read('Moabom.update.json'));
assert.deepEqual(updateInfo,{schema:2,version:manager,summary:updateInfo.summary});
assert(Buffer.byteLength(read('Moabom.update.json'))<=2048);
const summaryOf=Function(js.slice(js.indexOf('    function summaryOf(data)'),js.indexOf('    async function query(){',js.indexOf('    function summaryOf(data)')))+';return summaryOf')();
assert(summaryOf(updateInfo)&&summaryOf(updateInfo)===updateInfo.summary);
assert(!summaryOf({summary:'<a>bad</a>'})&&!summaryOf({summary:'x'.repeat(97)}));
assert(!js.includes('releaseIntro')&&!js.includes('homeSummary')&&!js.includes("put('seen',true)"));

for(const key of ['CrackHistory.library','crackHistory.preferences.v1','crackHistory.titles.v1.','crackHistory.cast.v1.'])assert.ok(js.includes(key));
const api=Function(js.slice(js.indexOf("  'use strict';"),js.indexOf('  const host ='))+';return {DiaryAuthors,DiaryList,analyzeRoomAuthors,RoomIdentity,AuthorAdapter,AuthorEvidence,BookList,reconnect,tryWindow,checkpoint,savedCounts,DiaryTypeset,DiaryV5Bridge,DiarySplit,diaryReading}')();
const record={state:'active',request:{number:1},method:'대화 경로',response:{number:2},
 link:{path:{status:'selected',reason:'route'},parts:[{number:2},{number:3}],candidates:[],earlier:[],edges:[]}};
const totals=api.savedCounts([record,{...record,state:'deleted'},{...record,state:'excluded'},{state:'active',request:{number:5}}]);
assert.equal(totals.continuation.linked,1);
assert.equal(totals.livePath.selected,1);
assert.equal(totals.diary.requests,2);
assert.equal(totals.diary.unlinked,1);
const [a,b]=api.DiaryAuthors.analyze({entries:[{text:'가람의 일기',count:1},{request:'/일기 하늘',text:'일기',count:1}]}).decisions;
assert.equal(a.state,'suggested');assert.equal(b.state,'review');
const rows=api.DiaryList.list(['[2035.05.01]\n오늘은 맑았다.','오늘은 흐렸다.'].map(text=>({text,authorName:'가람'})));
assert.equal(rows[0].date.value,'2035-05-01');
assert.equal(rows[1].title,'가람의 일기 02');
const ctx={messages:[],persona:[]};
const cards=['Laura Hill','로라 힐',''].map((name,order)=>{
 const piece={order,requestId:'q'+order,responseId:'r'+order};
 return {piece,uid:api.AuthorAdapter.diaryId(piece),meta:{},name};
});
const entries=cards.map(({uid,name,piece})=>({id:uid,requestId:piece.requestId,count:1,
 request:name?'/일기':'/일기 하늘',text:(name?name+'의 ':'')+'일기\n오늘은 맑았다.'}));
const cast={people:[{name:'로라 힐'}]};
const original=JSON.stringify(entries);
const run=()=>api.analyzeRoomAuthors('one',entries,ctx,cast,[],['로라 힐 (Laura Hill)']);
const result=run();
assert.equal(result.identityStatus,'applied');
assert.deepEqual(result,run());
assert.equal(JSON.stringify(entries),original);
assert.deepEqual(result.decisions.map(d=>d.state),['suggested','suggested','review']);
assert.equal(result.decisions[2].reason,'requestOnly');
const byId=new Map(result.decisions.map(d=>[d.id,d]));
api.BookList.assign(cards,byId,{[cards[0].uid]:'내 제목'});
assert.equal(cards.filter(c=>c.list.authorName==='로라 힐').length,2);
assert.equal(cards[0].list.title,'내 제목');
assert.equal(cards[1].list.title,'로라 힐의 일기 02');
assert.match(cards[2].list.authorName,/확인 필요/);
// Reassign the same card objects to catch stale titles after exclusion.
{
 const first=cards[0].uid,titles={[first]:'내 제목'};
 const hidden={[first]:{title:'내 제목',favorite:true,excluded:true}};
 api.BookList.assign(cards,byId,titles,hidden);
 assert.equal(cards[0].list,null);
 assert.equal(cards[0].hiddenList.title,'내 제목');
 assert.equal(cards[0].hiddenList.ordinal,1);
 assert.equal(cards[1].list.ordinal,2);
 api.BookList.assign(cards,byId,titles,{});
 assert.equal(cards[0].hiddenList,null);
 assert.equal(cards[0].list.title,'내 제목');
 assert.equal(cards[1].list.ordinal,2);
 assert.equal(hidden[first].favorite,true);
}
// Room-local overrides must not change the input decisions or other rooms.
{
 const {facts,makeRule,resolve}=api.BookList;
 const named=(name,kind='title')=>({kind,choices:[{raw:name,name}]});
 const automatic=facts({names:['구름'],state:'suggested',evidence:[named('구름')]});
 const item={uid:'d1',writer:automatic},next={uid:'d2',writer:automatic};
 const rule=makeRule(item,'하늘','alias',false,true,[item,next],{},2);
 const edits={authorRules:[rule]};
 assert.equal(resolve(automatic,'d1',edits).group,'하늘');
 assert.equal(resolve(automatic,'d2',edits).group,'구름');
 assert.equal(resolve(automatic,'d3',edits).group,'하늘');
 assert.equal(resolve(automatic,'d3',{}).group,'구름');
 assert.equal(resolve(automatic,'d3',{...edits,d3:{author:'달빛'}}).group,'달빛');
 const group={id:'g1',label:'별빛',names:['별빛','구름']};
 const room={directory:{groups:[group],apart:[]}};
 assert.equal(resolve(automatic,'d1',room).group,'별빛');
 assert.equal(resolve(automatic,'d1',{...room,d1:{author:'달빛'}}).group,'달빛');
 assert.equal(resolve(automatic,'d1',{}).group,'구름');
 group.deleted=true;
 assert.equal(resolve(automatic,'d1',room).group,'별빛');
 const clash=facts({names:['구름'],state:'review',reason:'conflict',evidence:[named('구름'),named('별빛','signature')]});
 assert.equal(resolve(clash,'d3',edits).source,'hold');
 assert.equal(resolve(clash,'d3',room).state,'review');
 const target={uid:'d4',writer:facts({names:['하늘'],state:'suggested',evidence:[named('하늘')]})};
 assert.throws(()=>makeRule(target,'구름','alias',true,true,[target],edits,4),/순환/);
 assert.throws(()=>makeRule(item,'별빛','alias',true,true,[item],edits,4));
 const request=facts({names:['구름'],state:'review',reason:'requestOnly',evidence:[named('구름','request')]});
 const first={uid:'d1',writer:request};
 const same=makeRule(first,'구름','same',true,true,[first],{},1);
 assert.equal(resolve(request,'d3',{authorRules:[same]}).state,'suggested');
 assert.equal(resolve(request,'d3',{authorRules:[same,rule]}).group,'하늘');
 const other=facts({names:['별빛'],state:'review',reason:'requestConflict',evidence:[named('구름','request'),named('별빛')]});
 assert.equal(resolve(other,'d3',{authorRules:[same]}).source,'hold');
 assert.equal(resolve(facts({state:'unknown',evidence:[]}),'d3',edits).state,'unknown');
}
assert.equal(api.analyzeRoomAuthors('two',entries,ctx).decisions[0].names[0],'Laura Hill');
assert.equal(api.analyzeRoomAuthors('one',entries,{...ctx,mixed:true}).identityStatus,'skipped');
const compare=(people,persona=[])=>api.RoomIdentity.build({roomId:'one',people,persona}).compare('Cloud','가람').state;
const people=[{name:'가람',aliases:['Cloud']}];
assert.equal(compare(people),'same');
assert.equal(compare(people,['Cloud']),'conflict');
assert.equal(compare([...people,{name:'하늘',aliases:['Cloud']}]),'conflict');
{
  const store=api.AuthorEvidence,commands=['/일기'];
  const owner='알렉스 스톤',people=[{name:owner,aliases:['Alex Stone']}];
  const sources=['이름: 알렉스 스톤 (Alex Stone)'];
  const diaries=['FLIGHT LOG : ALEX STONE (CALLSIGN: FALCON)',"FALCON'S FLIGHT LOG"]
    .map((text,i)=>({id:'diary'+i,text,request:'/일기',count:1}));
  const row=(number,text,raw={},role='ai')=>({number,id:'row'+number,text,raw,role});
  const user=row(1,'일반 대화 원문',{userId:'account-a'},'user');
  function save(rows,previous,cut){
    const book={id:'sample',count:rows[0].number,commands:JSON.stringify(commands)};
    const run={rows,offset:rows.at(-1).number-1,cut,d:{partial:!!cut}};
    book.authorEvidence=store.capture(previous,book,run,commands);
    return JSON.parse(JSON.stringify(book));
  }
  function judge(ctx){
    const r=api.analyzeRoomAuthors('sample',diaries,ctx,{people},[],sources);
    assert.equal(r.identityStatus,'applied');
    return r.decisions[1];
  }
  const read=b=>judge(store.restore(b,commands));
  const short=row(2,'알렉스 (콜사인: Falcon)');
  const conflict=row(2,'Max Ray (콜사인: Falcon)');
  const a=save([short,user]),b=save([conflict,user]);
  assert.deepEqual(read(a).names,[owner]);
  assert.equal(read(a).callCheck.reason,'sameProfile');
  assert.equal(read(b).state,'review');
  for(const x of [short,conflict,row(2,'이름: 알렉스 스톤 (Alex Stone)'),
      row(2,'PILOT: MAX "FALCON" RAY'),row(2,'[Falcon] "예시"'),
      row(2,'대화',{characters:['Alex Stone','Falcon']}),
      row(2,'사례',{personaName:'Falcon'},'user')]){
    const rows=[x,user];
    assert.deepEqual(read(save(rows)),judge(api.AuthorAdapter.context({rows},commands)));
  }
  assert.equal(JSON.stringify(a).includes('일반 대화 원문'),false);
  assert.equal(JSON.stringify(a).includes('account-a'),false);
  const later=[row(6,'맑음'),row(5,'흐림')];
  const c=save(later,b,5),again=save(later,c,5);
  assert.deepEqual(read(c),read(b));
  assert.deepEqual(again,c);
  assert.equal(c.authorEvidence.start,1);
  assert.equal(save(later,null,5).authorEvidence.start,5);
  assert.equal(read(save([row(2,'정정됨'),user])).state,'suggested');
  for(const field of ['regenerated','isDeleted','quoted','isError'])
    assert.equal(read(save([{...conflict,raw:{[field]:true}},user])).state,'suggested');
  const other=row(3,'별개 계정',{userId:'account-b'},'user');
  assert.equal(store.compatible(b,[other],1),false);
  assert.equal(store.compatible(b,[conflict],1),false);
  assert.equal(store.restore(save([other,conflict,user]),commands).mixed,true);
  assert.equal(store.restore({...b,id:'other'},commands).messages.length,0);
  assert.equal(store.restore({id:'legacy'},commands).source,'savedOnly');
}
const left='맑은아침함께숲을걸었다',right='저녁에는고양이를만났다';
const seed={title:'숲길',author:'가람',favorite:true,excluded:true};
const edits={d1:{...seed}},issues=[];
let seq=1;
const make=(legacy,text,hint='가람')=>({legacy,text,hint});
const split=[make('a',left),make('b',right,'누리')];
const apply=(a,b)=>api.reconnect(a,b,edits,()=>'d'+(++seq),issues);
apply([{...make('old',left+right),uid:'d1'}],split);
assert.deepEqual(edits.d2,seed);
assert.deepEqual(edits.d3,{excluded:true,favorite:true});
Object.assign(edits.d3,{title:'고양이',author:'누리',excluded:false});
const merged=[make('c',left+right)];
apply(split,merged);
assert.deepEqual(edits.d4,{favorite:true});
assert.deepEqual(issues[0].fields,['author']);
assert.deepEqual(issues[1].fields,['title','author','excluded']);
assert.equal(edits.d3.title,'고양이');
assert.deepEqual(edits.d1,seed);
for(const excluded of [true,false]){
 const e={a:{excluded,title:'산책'},b:{excluded,author:'새봄',favorite:true}},held=[];
 api.reconnect([{...make('a',left),uid:'a'},{...make('b',right),uid:'b'}],[make('c',left+right)],e,()=>'c',held);
 assert.deepEqual(e.c,{excluded,title:'산책',author:'새봄',favorite:true});
 assert.equal(held.length,0);
}
const ambiguous=[make('d',left),make('e',left)];
apply([split[0]],ambiguous);
assert.ok(ambiguous.every(x=>!edits[x.uid]));
assert.equal(issues.at(-1).kind,'uncertain');
const tail=Array.from({length:120},(_,i)=>({id:String(i),role:i%2?'user':'ai',raw:{content:String(i)}}));
const baseline={count:400,trail:api.checkpoint(tail),rounds:0,fullAt:Date.now(),entries:[]};
const check=(opts={},rows=tail)=>api.tryWindow({rows,baseline:{...baseline,...opts},d:{}});
assert.equal(check(),true);
assert.equal(check({rounds:5}),false);
assert.equal(check({fullAt:0}),false);
assert.equal(check({livePath:{multiple:1}}),false);
assert.equal(check({},[{id:'added',raw:{parentMessageId:'outside'}},...tail]),false);
function branchCheck(previous,recent,extra={}){
  const row=(branch,i)=>({id:'new'+i,branch,raw:{branchId:branch,...extra}});
  const overlap=tail.map((m,i)=>({...m,branch:previous[i],raw:{...m.raw,branchId:previous[i]}}));
  return check({trail:api.checkpoint(overlap)},[...recent.map(row),...overlap]);
}
assert.equal(branchCheck([], [null,undefined]),true);
assert.equal(branchCheck([], ['A','A']),true);
assert.equal(branchCheck([], ['A','B']),false);
assert.equal(branchCheck([], ['A',null,'B']),false);
assert.equal(branchCheck(['A'], ['A','A']),true);
assert.equal(branchCheck(['A'], ['B','B']),false);
assert.equal(branchCheck([null,'A'], ['B']),false);
assert.equal(branchCheck(['A','B'], ['A']),false);
assert.equal(branchCheck([], [0,0]),true);
assert.equal(branchCheck([], [0,1]),false);
assert.equal(branchCheck([], [{}]),false);
for(const extra of [{regenerated:true},{isDeleted:true},{deletedAt:1},{isActive:false}])
  assert.equal(branchCheck(['A'],['A'],extra),false);
tail[25].raw.content='수정';
assert.equal(check(),false);
// Exercise the shipped view with plain, synthetic text and a filtered second entry.
const viewStart=js.indexOf('const MoabomUI02 =');
const viewEnd=js.indexOf('  const shelf=(()=>',viewStart);
assert.ok(viewStart>0&&viewEnd>viewStart);
const ui=Function('DiaryTypeset',js.slice(viewStart,viewEnd)+';return MoabomUI02')(api.DiaryTypeset);
const sample=ui.render({rows:['one','two'].map(uid=>({uid,baseTitle:'글 '+uid,body:'<img> [가] [가]'})),
 current:'two',visible:['two'],query:'[가]',narrow:true,reading:true,version});
assert.equal(sample.solo,true);
assert.deepEqual(sample.ids,['one','two']);
assert.ok(sample.list.includes('data-a="d1"')&&!sample.list.includes('data-a="d0"'));
assert.equal(sample.reader.split('<mark>').length,3);
assert.ok(!sample.reader.includes('<img>'));
assert.ok(!sample.header.includes(version));assert.ok(sample.reader.indexOf('class=endNav')>sample.reader.indexOf('class=prose'));
assert.ok(!/호숫가의 여름|location\.reload\(|document\.onclick\s*=/.test(js.slice(viewStart)));
const row={uid:'x',author:'가람',baseTitle:'가람의 일기 01',date:'2035-01-01',resume:true};
const list=r=>ui.render({current:'x',rows:[r],version}).list;
assert.ok(list(row).includes('<span class=meta>2035-01-01</span>'));
assert.ok(list(row).includes('class=entryTitle><b>가람의 일기 01</b><span class=tag>읽던 일기'));
assert.ok(list({...row,custom:true,title:'봄'}).includes('가람 · 2035-01-01'));
// The same rendering path handles indexed pieces and an unindexed test body.
const typeset=(text,q='',card)=>api.DiaryTypeset.render(card,text,q,ui.esc);
const md=typeset('# 🌿 **기록**\n## 오늘\n> **굵고 *기운* 글**\n- [x] ~~산책~~\n- [ ] 물\n1. 다음\n* 마지막\n---\n***강조***\n\x60<x>\x60');
for(const token of ['aria-level="1"','aria-level="2"','🌿 <strong>기록</strong>','quoted','<strong>굵고 <em>기운</em> 글</strong>',
  '☑','☐','<s>산책</s>','>1.</span>','•','<hr','<strong><em>강조</em></strong>','<code>&lt;x&gt;</code>'])
  assert.ok(md.includes(token),token);
assert.ok(!md.includes('<input'));
const wrap=typeset('> ### 기록\r\n> 첫 줄\r\n>\r\n>> 속 인용\r\n> 끝');
assert.equal(wrap.split('quoted').length,2);
assert.ok(wrap.includes('>속 인용</div>'));
assert.ok(typeset('처음\n> **중간**\n끝').includes('quoted'));
assert.ok(!typeset('한 줄\n\n\n\n\n다음').includes('<div></div>'));
assert.equal(typeset('한 줄\n\n\n\n\n다음').split('spaced').length,2);
const art=typeset('    /\\_/\\\n   ( *.* )\n    > ^ <\n\n\x60(*_*)\x60  **설명**\n| x | ~~값~~ |\n(>_<) 안녕 Hello 👩‍💻');
for(const token of ['    /\\_/\\','   ( *.* )','    &gt; ^ &lt;','\x60(*_*)\x60','<strong>설명</strong>','| x | ~~값~~ |','(&gt;_&lt;) 안녕 Hello 👩‍💻'])
  assert.ok(art.replace(/<span class="picture">|<\/span>/g,'').includes(token),token);
assert.ok(typeset('**앞** 🌙 **검색** 끝','검색').includes('<strong><mark>검색</mark></strong>'));
assert.ok(typeset('**글**','**').includes('<mark>**</mark>'));
assert.ok(typeset('글 **둘** 뒤','글 **둘** 뒤').includes('<mark>둘</mark>'));
assert.ok(!typeset('<img src=x>\n<script>텍스트</script>').includes('<script>'));
// Reflow keeps source offsets, including gaps that are hidden during normal reading.
const frame=['╔══════╗','║ **비가** 내렸다. ║','╠══════╣','║   - [x] ~~기록~~ ║','║     ║','║     저녁 거리 ║','╚══════╝'].join('\r\n');
const framed=typeset(frame);
const cardBox='╔══════╗\n║ 피드 🌊          21:10 ║\n╠════╣\n║ 1/2 사진 설명 · Walk ║\n║ 2/2 사진 설명 · Sea   ║\n║   └ 답글  봄이야 ║\n╚════════╝';
const faceLines=['      .---.','     /     \\   "PLEASE WAIT."','    | () () |  (잠시 기다려 주세요.)','     \\  ^  /','      |||||'].join('\n');
const sheetBlock=(cols,n)=>{
 const sep='+'+'---+'.repeat(cols);
 return [sep,...Array.from({length:n},(_,i)=>'|'+Array.from({length:cols},(_,j)=>' 값'+i+j+' '.repeat(i+1)+'|').join('')),sep].join('\n');
};
const grids090=[sheetBlock(6,7),sheetBlock(6,3),sheetBlock(5,3)].join('\n탭 설명\n');
const asText=s=>'~~~text\n'+s+'\n~~~';
assert(typeset(asText(cardBox),'답글').includes('<mark>답글</mark>'));
assert(typeset(asText(cardBox)).includes('frame double'));
assert.equal(typeset(asText(grids090)).match(/gScroll/g).length,3);
assert(typeset(asText(grids090),'값25').includes('<mark>값25</mark>'));
for(const side of ['17 29','작은 안내문']){
 const html=typeset(faceLines+'  '+side,side);
 assert(html.includes('class="readerLegend"')&&html.includes('| () () |')&&html.includes('|||||</div>')&&html.includes('<mark>'+side+'</mark>'));
}
for(const t of [faceLines,'~~~PC\n'+faceLines+'\n~~~']){
 const html=typeset('앞 문장\n'+t+'\n뒤 문장','기다려');
 assert(html.includes('class="readerLegend"')&&html.includes('| () () |')&&html.includes('<mark>기다려</mark>'));
}
for(const s of ['frame double','<strong>비가</strong>','  ☑','<s>기록</s>','class="words"></div>','>    저녁 거리</div>'])
 assert.ok(framed.includes(s),s);
assert.equal(framed.match(/class="rail"/g).length,3);
assert.ok(typeset(frame,'═').includes('<mark>═</mark>'));
assert.ok(typeset(frame,'저녁').includes('<mark>저녁</mark>'));
for(const body of [
 frame.replace('내렸다. ║','내렸다.'),frame.replace('저녁 거리','서쪽 │ 동쪽'),
 frame.replace('저녁 거리','┌───┐'),frame.replace('저녁 거리','서쪽 → 동쪽'),
 '기록\n\x60\x60\x60js\n'+frame+'\n\x60\x60\x60\n끝'
])assert.ok(!typeset(body).includes('frame double'));
const side=['(\\_/)    **토끼 한 마리**','(•_•)    들판 위를 뛰어간다.','/ >🥕    당근도 한 개.'].join('\n');
const contacts=['    (\\_/)       🟢 Sky','    ( •_•)      🟠 River','    / >📱       17 29'].join('\n');
for(const tag of ['PC','/기록','text','']){
 const page=typeset('~~~'+tag+'\n'+contacts+'\n~~~','River');
 assert(page.includes('readerLegend')&&page.includes('<mark>River</mark>')&&page.includes('17 29'));
}
const nested=['      .---.','     /     \\   <-- [ Test warning ]','    ( () () )      "Hello!" (╯°□°）╯︵ ☎','     \\  ^  /','      |||||'].join('\n');
for(const figure of [nested,nested.replace('   <--','\t←'),nested.replace('() ()','◉  ◉')]){
  for(const page of [figure,'~~~PC\n'+figure+'\n~~~','기록\n~~~text\n'+figure+'\n~~~']){
    const h=typeset(page,'Hello');
    assert.equal(h.match(/class="stroke"/g)?.length,5);
    assert.equal(h.match(/class="words"/g)?.length,2);
    assert(h.includes('<mark>Hello</mark>')&&h.includes('╯︵')&&h.indexOf('readerLegend')<h.indexOf('☎'));
  }
}
assert(!typeset('앞\n~~~js\n'+nested+'\n~~~\n뒤').includes('readerLegend'));

const gestures=typeset('  ( ◣_◢)و━･~   <-- 산책 중\n  ( ◜o◝ )     <-- 집에 도착');
assert(gestures.includes('figure linked')&&gestures.includes('readerLegend'));
assert(!typeset('앞\n~~~js\n'+contacts+'\n~~~\n뒤').includes('readerLegend'));
const paired=typeset(side,'토끼');
assert.equal(paired.match(/class="stroke"/g).length,3);
assert.ok(paired.includes('<strong><mark>토끼</mark> 한 마리</strong>'));
assert.ok(paired.includes('data-from="'+side.indexOf('들판')+'"'));
assert.ok(typeset(side,'    ').includes('literal'));
assert.ok(!typeset('P.S. "A long thought today."\n(추신. "오늘은 정말 좋은 하루였다.")').includes('class="figure'));
const arrows=typeset('    /\\_/\\\n   ( o.o )  <-- 얼굴\n    > ^ <   (고양이)\n    /   \\   <-- 다리');
for(const n of [1,2])assert.equal(arrows.split('data-ref="'+n+'"').length,3);
const steam=typeset('\x60   ( (  \x60\n\x60    ) ) \x60\n\x60  ........\x60\n\x60  |      |] \x60 *(향긋한 아침 커피)*');
assert.equal(steam.match(/class="stroke"/g).length,4);
assert.ok(steam.includes('<em>(향긋한 아침 커피)</em>')&&steam.includes('>    ) ) </div>'));
// A single ink mark and its caption stay together even with no V5 drawing relation.
for(const ink of ['╲╱╲╱╲╱','██████']){
 const note=typeset('\x60 '+ink+' \x60 *(연필로 그린 흔적)*');
 assert.ok(note.includes('figure captioned')&&note.includes('> '+ink+' </div>')&&note.includes('<em>(연필로 그린 흔적)</em>'));
}
const comparison=['┌──────┬──────┐','│ 봄 │ 겨울 │','├──────┼──────┤','│ 봄날 │ 겨울날 │','│ 꽃이 핀다 │ 눈 내린다 │','├──────┼──────┤','│ 맑음 │ 흐림 │','└──────┴──────┘'].join('\n');
const table=typeset(comparison);
assert.ok(table.includes('rGrid gTwo')&&table.includes('data-label="겨울"'));
assert.equal(table.match(/class="gBand"/g).length,2);
assert.ok(table.indexOf('꽃이 핀다')<table.indexOf('겨울날')&&table.indexOf('겨울날')<table.indexOf('맑음'));
assert.ok(typeset(comparison,'겨울날').includes('<mark>겨울날</mark>'));
assert.ok(typeset(comparison,'│').includes('<mark>│</mark>'));
assert.ok(!typeset(comparison.replace('눈 내린다','→ 동쪽')).includes('rGrid'));
assert.ok(!typeset(comparison.replace('┴','┼')).includes('rGrid'));
const inject=typeset(comparison.replace('겨울 ','겨울" onload="x '));
assert.ok(!inject.includes(' onload="x')&&inject.includes('&quot;'));
const parallel=typeset('┌────┐   ┌────┐\n│ 바다 │   │ 산길 │\n├────┤   ├────┤\n│ 모래 │   │ 이끼 │\n└────┘   └────┘');
assert.ok(parallel.includes('gParallel'));
const drawingBox=typeset('┌──────┐\n│  /\\_/\\  │\n│ ( o.o )  │\n│  > ^ <  │\n└──────┘');
assert.ok(drawingBox.includes('frame single')&&drawingBox.includes('class="figure'));
const passage='오늘\n\n>> On the road again.\n   We followed the path.\n   (다시 길을 나서 한참 걸었다.)\n\n끝';
const quotePair=typeset(passage);
assert.ok(quotePair.includes('partQuote paired')&&quotePair.includes('koEcho'));
assert.ok(quotePair.includes('data-at="'+passage.indexOf('   (')+'"'));
assert.ok(typeset(passage,'>> On').includes('<mark>&gt;&gt; On</mark>'));
const status=typeset('기온: [■■■□□] 보통');
assert.ok(status.includes('stateTrack')&&status.includes('[■■■□□]'));
assert.ok(typeset('======\n봄날의 기록\n======').includes('sectionTitle'));
assert.ok(typeset('======\n벽에 쓴 메모\n> 인용\n======').includes('quoted'));
function splitText(body){
 const response={id:'r',number:2,text:body},source={request:{id:'q',number:1,text:'/일기'},response,link:{parts:[response]}};
 const item={source,body,analysis:api.diaryReading(source,null,body,'/일기')};
 const split=api.DiarySplit.inspect(item,api.DiaryV5Bridge.observe(item));
 return api.BookList.prepare(item,split)[0];
}
const ticks='\x60'.repeat(3);
for(const [body,code] of [
 [ticks+'text\n# 제목\n**본문**\n'+ticks,false],
 ['시작\n'+ticks+'\n**본문**\n'+ticks+'\n끝',true],
 [ticks+'\x60text\n시작\n'+ticks+'\n**본문**\n'+ticks+'\n끝\n'+ticks+'\x60',true]
]){
 const card=splitText(body),piece=card.piece;
 const html=typeset(piece.body,'',card);
 const source=api.DiaryV5Bridge.observe(card);
 const snapshot=JSON.stringify(piece);
 const inspected=api.DiaryTypeset.examine(card,source);
 assert.equal(JSON.stringify(piece),snapshot);
 for(const {r,local,source:raw,links,applied} of inspected){
   assert.equal(local.x,r.x);
   assert.equal(piece.body.slice(r.x,r.x+r.t.length),r.t);
   assert.equal(source.prepared.slice(r.source,r.source+r.t.length),r.t);
   assert.ok(raw.x<=r.source&&r.source+r.t.length<=raw.x+raw.length);
   assert.ok(links.every(rel=>[...rel.A,...rel.B].some(a=>a.i===local.i)));
   assert.ok(applied[0]);
 }
 const focus=inspected.find(a=>a.r.t==='**본문**');
 assert.ok(focus.applied.includes(code?'코드 블록':'굵게'));
 if(!code)assert.ok(focus.applied.includes('바깥 코드 정리'));
 assert.equal(html.includes('class="code'),code);
 assert.equal(html.includes('<strong>본문</strong>'),!code);
 assert.equal(html.includes('**본문**'),code);
 assert.equal(html.includes(ticks),false);
}
const quoted=splitText('> ### 일기\n> 맑았다.\n>> **기억**\n> 끝');
const mapped=api.DiaryTypeset.examine(quoted,api.DiaryV5Bridge.observe(quoted));
const quote=mapped.find(a=>a.r.t.includes('기억'));
assert.ok(['인용 1단계','굵게','바깥 인용 정리'].every(k=>quote.applied.includes(k)));
const drawing=splitText('그림\n    /\\_/\\\n   ( *.* )\n    > ^ <\n끝');
assert.ok(api.DiaryTypeset.examine(drawing,api.DiaryV5Bridge.observe(drawing))
 .some(a=>a.links.some(rel=>rel.k==='그림')));
const damaged=splitText('앞\n**글**\n끝');
damaged.piece.spans[0].start++;
const fallback=ui.render({rows:[{uid:'x',card:damaged,body:damaged.piece.body}],current:'x'});
assert.ok(fallback.reader.includes('<p>앞\n**글**\n끝</p>'));
// Keep each visible piece addressable without converting strokes to markup.
{
 const T=api.DiaryTypeset;
 const mix=['  . * .',' * ( · ) *    **설명**','  . * .'].join('\r\n');
 const html=typeset(mix);
 assert.ok(!html.includes('class="marker"')&&html.includes('<strong>설명</strong>'));
 const v=T.structure(mix),layers=T.describe(v);
 assert.ok(v.scenes.length&&layers.tags.includes('장면'));
 assert.ok(!v.tags.includes('장면')); // Independent of the split input.
 assert.equal(T.structure(mix),v);
 for(const scene of v.scenes){
   const ids=new Set(scene.parts.map(p=>p.id));
   assert.equal(ids.size,scene.parts.length);
   let end=scene.start;
   for(const p of scene.parts){
     const r=v.rows[p.i];
     assert.ok(p.start>=end&&p.start<p.end&&p.end<=scene.end);
     assert.equal(p.start,r.x+p.p);
     assert.equal(p.end,r.x+p.e);
     assert.ok(p.e<=r.length);
     end=p.end;
   }
   for(const edge of scene.links)assert.ok(ids.has(edge.from)&&ids.has(edge.to));
 }
 const ticks='\x60';
 const framedLines=['========','|| 안내 ||','|| 기록 ||','========'].map(t=>ticks+t+ticks).join('\n')+' *(메모)*';
 const closed=typeset(framedLines);
 assert.equal(closed.match(/class="stroke"/g)?.length,4);
 assert.ok(closed.includes('<em>(메모)</em>')&&!closed.includes(ticks));
 assert.ok(typeset(framedLines,ticks).includes('<mark>'+ticks+'</mark>'));
 const safe=typeset('<s>글</s> <s class=x>원문</s> <script>문구</script>');
 assert.ok(safe.includes('<s>글</s>')&&!safe.includes('<s class=')&&!safe.includes('<script>'));
 assert.ok(typeset('기\u0336록\u0336').includes('<s>기록</s>'));
 assert.ok(typeset('시작\n~~~ ~ ~~~\n**끝**').includes('<strong>끝</strong>'));
 const code=typeset('앞\n~~~js\n<s>내용</s>\n~~~~~~~\n**끝**');
 assert.ok(!code.includes('<s>')&&code.includes('<strong>끝</strong>'));
 assert.ok(typeset('앞\n'+ticks+'<s>글</s>'+ticks+'\n뒤').includes('<code>&lt;s&gt;글&lt;/s&gt;</code>'));
}
{
 const wing='  __|__\n*----O--*   **메모**\n  (날개)';
 const html=typeset(wing);
 assert.ok(html.includes('*----O--*')&&html.includes('<strong>메모</strong>'));
 assert.ok(typeset(wing,'*----O--*').includes('<mark>*----O--*</mark>'));
 const pair='   /|          /|\n*---A--*  VS  *--B---*\n   ~~~        ~~~';
 const result=typeset(pair);
 assert.ok(result.includes('data-layout="pair"'));
 const ranges=[...result.matchAll(/data-from="(\d+)" data-to="(\d+)"/g)];
 const parts=ranges.map(([,p,e])=>pair.slice(+p,+e));
 assert.deepEqual(parts.filter(s=>s.includes('*')||s==='VS'),['*---A--*','VS','*--B---*']);
 assert.equal(parts.slice().sort().join(''),pair.split(/\s+/).filter(Boolean).sort().join(''));
 const note='+------------+\n| 오늘의 기록 |\n| 날씨: 맑음 | 기분: 행복 |\n+------------+';
 assert.ok(typeset(note).includes('frame single readerNotice'));
 assert.ok(!typeset(note.slice(0,-1)).includes('frame single readerNotice'));
 assert.ok(!typeset('앞\n'+ticks+'js\n'+note+'\n'+ticks+'\n끝').includes('frame single readerNotice'));
 const banner='╔════════════════════╗\n║  ★  B L U E   S K Y  ★  ║\n║ 오늘의 하늘은 참 맑다. ║\n╚════════════════════╝';
 assert.ok(typeset(banner).includes('<span class="spacedWord">B L U E</span>   <span class="spacedWord">S K Y</span>'));
 assert.ok(typeset(banner,'S K Y').includes('<mark>S K Y</mark>'));
}
// Offline archive contract. Deliberately reuse the same prose under different
// requests, and number the source and target in opposite orders.
async function checkArchive(){
 const crypto=require('node:crypto').webcrypto;
 const localKeys=['/일기'];
 const {Folio,Archive,indexBook,Exchange,RoomOwner,fingerprint,filterSaved,savedUnits,analyze,buildBook,reconcileBook}=
   Function('crypto','keys',js.slice(js.indexOf("  'use strict';"),js.indexOf('  const host ='))+
   js.slice(js.indexOf('  function filterSaved('),js.indexOf('  const reader=btn('))+
   ';return {Folio,Archive,indexBook,Exchange,RoomOwner,fingerprint,filterSaved,savedUnits,analyze,buildBook,reconcileBook}')(crypto,localKeys);
 const id='b'.repeat(24),key='crackHistory.preferences.v1';
 async function fixture(numbers){
   const entries=numbers.map(n=>{
     const request={id:'q'+n,text:'/일기',number:n*2+1},response={id:'r'+n,text:'새벽의 일기\n산책 🌲  (*_*)',number:n*2+2};
     return {request,response,state:'active',inputs:[{text:request.text}],method:'직접 선택'};
   });
   const book={schema:1,id,revision:1,count:10,entries};
   const state={catalog:{format:1,groups:{},serial:0,issues:[]},edits:{}};
   const {catalog,edits}=await indexBook(state,book,['/일기']);
   assert.equal(catalog.serial,numbers.length);
   return {rooms:[{id,book,catalog,edits,picks:[]}],settings:{[key]:{schema:1,common:['/일기'],rooms:{},preferences:{}}}};
 }
 const a=await fixture([1,2]),b=await fixture([3,1]);
 // A conversation gap must not silently remove a legacy indexed diary.
 {
   const local=await fixture([1,2]),room=local.rooms[0],{book,catalog}=room;
   room.edits.d1={title:'저장 제목',favorite:true,author:'봄'};
   room.edits.d2={excluded:true};
   room.position={uid:'d1',id:'q1',sourceId:'r1',fraction:.4};
   const refresh=(change,picks=new Map(),partial=false)=>{
     const records=structuredClone(book.entries);
     change(records[0]);
     const current={rows:[],cut:1,d:{partial},seen:new Map(['q1','q2','r1','r2','new','tail'].map(k=>[k,{raw:{}}]))};
     const next=reconcileBook({...book,trail:[['q1']]},{records,id,schema:1,count:10},current,picks);
     next.folio=Folio.blank();
     Folio.protect(book,next,current);
     return next;
   };
   const regenerate=e=>e.response.id='new';
   for(const change of [e=>e.request.text+=' 새 요청',e=>e.response.text+=' 교정',regenerate]){
     for(const partial of [false,true]){
       const held=refresh(change,new Map(),partial);
       assert.deepEqual(held.entries,book.entries);
       assert.deepEqual(held.folio.missing,['q1']);
       const indexed=await indexBook(room,held,localKeys,room.position);
       assert.deepEqual(indexed.edits,room.edits);
       assert.deepEqual(indexed.position,room.position);
     }
   }
   assert.equal(refresh(regenerate,new Map([['q1','new']])).entries[0].response.id,'new');
   const longer=refresh(e=>e.link={edges:[],earlier:[],candidates:[],parts:[e.response,{id:'tail',text:'이어진 문장'}]});
   assert.equal(longer.entries[0].link.parts.length,2);
   assert(!longer.folio.missing);
   const next=structuredClone(book);
   next.folio=Folio.blank();
   next.entries[0].state='deleted';
   const second=next.entries[1];
   second.lastResponse=second.response;second.response=null;second.method='';
   const lost=structuredClone(next);
   Folio.protect(book,next,{d:{},seen:new Map([['q2',{}]])});
   assert.deepEqual(next.entries,book.entries);
   assert.deepEqual(next.folio.missing,['q1','q2']);
   const again=structuredClone(next);
   Folio.protect(next,again,{d:{partial:true},cut:7,seen:new Map()});
   assert.deepEqual(again.folio.missing,next.folio.missing);
   const seen=new Map(['q1','r1','q2','r2'].map(k=>[k,{raw:{}}]));
   Folio.protect(next,again,{d:{},seen});
   assert(!again.folio.missing);
   seen.get('r1').raw.isDeleted=true;
   Folio.protect(next,again,{d:{},seen});
   assert.deepEqual(again.folio.missing,['q1']);
   const damaged=structuredClone(lost);
   damaged.entries[0].response.text='다른 글';
   damaged.entries[1].firstOptions=[second.lastResponse];
   Folio.recover({book:damaged,catalog});
   assert.equal(damaged.entries[0].state,'deleted');
   assert.equal(damaged.entries[1].response,null);
   room.book=lost;
   const checked=await Archive.decode(await Archive.encode(local));
   const fresh=await Archive.plan({...local,rooms:[]},checked.body.data,checked);
   const saved=fresh.updates[0];
   assert.deepEqual(saved.book.entries.map(e=>e.response.id),['r1','r2']);
   assert.deepEqual(saved.edits,room.edits);
   assert.deepEqual(saved.position,room.position);
   assert.equal(saved.edits.d2.excluded,true);
   assert.equal(room.book.entries[0].state,'deleted');
   const healthy=await fixture([1]);
   const union=await Archive.plan(healthy,{...local,rooms:[saved]});
   assert.deepEqual(union.updates[0].book.folio.missing,['q2']);
   assert.equal(union.updates[0].book.entries.length,2);
   const merged=await Archive.plan(local,{...local,rooms:[saved]});
   assert.equal(merged.stats.held,0);
   assert.equal(merged.updates[0].book.entries.length,2);
   assert.equal((await Archive.plan({...local,rooms:merged.updates},local)).updates.length,0);
 }
 {
   const {inspect,view,preview,section,labels}=Folio.presentation;
   const body=text=>{const r={parts:[{text}]};return view(r,inspect(r))[0].text};
   const original='[//]: # (주석 (중첩))\n<!-- 숨김 -->\n[AI: 출력 금지]\n```md\n![](https://example.invalid/p.jpg)\n# **호수**\n```';
   const parts=[{text:original},{text:'산책'}];
   assert.equal(preview(view({parts},inspect({parts}))),'호수 산책');
   assert(body(original).includes('**호수**')&&!body(original).includes('숨김'));
   assert.equal(parts[0].text,original);
   for(const literal of ['[//]: # (닫히지 않음','[//]: # (첫째) 더 읽기 (끝)','[상태창]','<!-- 열린 글','출력하지 말라고 말했다.'])
     assert.equal(body(literal),literal);
   const command={name:'/스킵',review:true,rows:[{hint:{target:'general'}}]};
   for(const name of ['세계진행','독립진행','하루진행','스킵','이어서']){
     const vote=text=>({name,rows:[{status:'linked',hint:{review:true},hits:[{name,kind:'direct'}],field:{gaps:['','']},parts:[{text}]}]});
     const panel='~~~현재 상황\n날짜: 2032/02/23\n위치: 호수\n~~~',story='*그는 호수를 보았다.*';
     for(const text of [story,panel+'\n'+story,story+'\n'+panel]){
       assert.equal(section(vote(text)),3);
       assert.equal(section({...vote(text),pref:{on:true}}),0);
       assert.equal(section(vote(text+'\n~~~일기\n오늘의 일기\n~~~')),2);
     }
     assert.equal(section(vote(panel)),2);
     assert.equal(section(vote(story+'\n'+panel.slice(0,-3))),2);
   }
   // An index without a response cannot vote to collapse a shortcut.
   assert.equal(section(command),2);
   assert.equal(section({...command,name:'/이어서'}),2);
   assert.equal(section({...command,name:'회상'}),2);
   assert.equal(section({...command,pref:{on:false}}),0);
   assert.equal(section({...command,name:'회상',review:false}),1);
   const f={index:[],records:['첫','둘'].map(q=>({q,input:'/산책'}))};
   assert.equal(labels(f).get('둘'),'산책 02');
   f.records[0].hidden=true;f.records[0].title='변경';
   f.records.push({q:'셋',input:'/산책'});
   assert.equal(labels(f).get('둘'),'산책 02');
 }
 // General records use original half-open UTF-16 offsets. A quoted comment
 // in a post belongs to the reader, while the outer instruction does not.
 {
   const P=Folio.presentation,cache=P.cache(2),head='[//]: # (출력 금지)\r\n';
   const content='# 게시판\r\n작성자: 별 🌿\r\n<!-- scene: 인용한 글 -->\r\n댓글 2 · 조회 31';
   const parts=[{id:'a',text:head.slice(0,-1)},{id:'b',text:'\n'+content}];
   const r={parts,request:'게시글',q:'q',sign:'s',links:['board']},orig=JSON.stringify(r);
   const hint={q:r.q,status:'linked',hits:[{}],version:'0.8-r2.2a',sign:r.sign,ids:['a','b'],hint:{target:'board'}};
   const type=P.selectType(r,hint),v=cache(r,type);
   assert.equal(type,'board');assert.equal(v.role,'board');
   const displayed=(row,v)=>P.view(row,v).map(p=>p.text).join('');
   assert.equal(displayed(r,v),content);
   for(const kind of ['LITTLE_STEPS','TANGO','BADGE'])for(const suffix of ['','_OUTPUT']){
     const m='[ ](# "'+kind+suffix+' /일기 제목: 자료")',story='*그리고 하루가 지나갔다.*';
     const read=text=>{const row={parts:[{text}]};return displayed(row,P.inspect(row,'general'))};
     assert.equal(read(m+'\r\n'+story+'\n'+m).trim(),story);
     for(const text of [story+'\n> '+m,'~~~\n'+m+'\n~~~',story+'\n'+m+'\n'+story,story+'\n'+m.slice(0,-1)])
       assert(read(text).includes(m.slice(0,-1)));
     for(const name of ['이어서','스킵']){
       const row={hits:[{name,kind:'marker'}],field:{gaps:['','']},status:'linked',parts:[{text:story}]};
       const hint=Folio.classify(row);
       row.parts[0].text+='\n'+m;
       row.hint=Folio.classify(row);
       assert.deepEqual(row.hint,hint);
       assert.equal(P.section({name,rows:[row]}),3);
     }
   }
   assert.deepEqual(v.spans.map(s=>[s.part,s.start,s.end]),[[1,1,content.length+1]]);
   assert.equal(JSON.stringify(r),orig);
   const extra={...r,links:['letter','custom']};
   assert.equal(P.selectType(extra,hint),type);assert.equal(cache(extra,type),v);
   for(const patch of [{status:'partial'},{version:'old'},{sign:'different'},{ids:['b','a']},{hint:{target:'board',review:true}}])
     assert.equal(P.selectType(extra,{...hint,...patch}),'general');
   assert.equal(P.selectType(extra,null),'general');
   assert.equal(cache({...r,diary:{}},type),null);
   const wrong=cache(r,'letter');assert.notEqual(wrong,v);assert.equal(wrong.role,'general');
   assert.equal(displayed(r,wrong),content);
   assert.notEqual(cache({...r,request:'상태창'},'letter'),wrong);
   assert.equal(cache({...r,incomplete:true},type).excluded.length,0);
   const updated={...r,parts:[{id:'a',text:content},{id:'b',text:' 새 글'}]};
   assert.equal(displayed(updated,cache(updated,type)),content+' 새 글');
   assert.equal(P.inspect({...r,parts:[{text:'한'.repeat(8001)}]}).excluded.length,0);
   assert.equal(P.inspect(r,type,['잘못된 구분자']).excluded.length,0);
   assert.equal(P.inspect({...r,parts:[{text:head}]}).excluded.length,0);
   const text='🌿\r\n나',safe=P.inspect({parts:[{text}]});
   assert(P.validate(text,safe));
   for(const ranges of [[[0,1],[1,5]],[[0,3],[3,5]],[[0,4],[3,5]],[[0,4]],[[0,7]],[]])
     assert(!P.validate(text,{...safe,ranges}));
   assert(!P.validate(text,{...safe,version:'old'}));
   const joined={parts:[{text:head.trimEnd()},{text:content}]};
   assert.equal(displayed(joined,P.inspect(joined,type,['\r\n'])),content);
   const panel='~~~상태창\n위치: 숲\n기분: 맑음\n시간: 아침\n~~~\n';
   const log='~~~PC\nOS: Windows\n저장 파일: C:\\maps\\trail.txt\n검색 기록: 길 찾기\n*화면을 보며 기록을 읽었다.*\n번역: "다음 주에 만나자."\n[휴지통] 비어 있음\n';
   const closed=log+'~~~\n',scene='*그는 모니터의 전원을 꺼버렸다.*\n\n',note='[//]: # (출력 금지)\n';
   // A complete quoted lead and an independent record. Do not extend
   // the end of the range to include already excluded control lines.
   const lead=['<!-- control: start -->','“가벼운 산책을 떠나요.”','---','10:00 | 날씨 맑음 | 도보 | 거리',
     '~~~사용자 정보','의상: 모자','위치: 공원','~~~'].join('\n')+'\n';
   const record='~~~\n📱 휴대폰\n알림: 아침 약속\n메모: 숲길 🌲\n[//]: # (안쪽 예시)\n~~~\n추신: 내일 다시 만나자.\n';
   for(const nl of ['\n','\r\n'])for(const image of ['','![](https://example.invalid/scene)\n']){
     const raw=(lead+image+record+note+note).replaceAll('\n',nl),want=record.replaceAll('\n',nl);
     const edges=[0,raw.indexOf(nl)+1,raw.indexOf(want)+2,raw.indexOf('🌲')+1,raw.lastIndexOf('[//]')+2,raw.length];
     const parts=edges.slice(1).map((end,i)=>({id:String(i),text:raw.slice(edges[i],end)}));
     const item={parts,q:'demo',request:'',manualType:'letter'};
     const original=JSON.stringify(item);
     for(const kind of ['phone','general',P.selectType(item)]){
       const body=cache(item,kind),shown=displayed(item,body);
       assert.equal(shown,want);
       assert.equal(cache(item,kind),body);
       assert(!P.info.snippet(item,P.view(item,body)).includes('산책'));
       assert(!P.flow.matches(item,body,'산책').length);
       assert.equal(shown.slice(...P.flow.matches(item,body,'숲길')[0]),'숲길');
       assert(!P.info.analyze(item,kind,body).error);
       assert(displayed(item,cache({...item,ref:item.q,diary:{}},kind)).includes('산책'));
       assert(displayed(item,cache({...item,incomplete:true},kind)).includes('산책'));
       assert(displayed(item,cache({...item,request:'명언과 상태창'},kind)).includes('산책'));
     }
     assert.equal(JSON.stringify(item),original);
     assert.equal(parts.map(p=>p.text).join(''),raw)
   }
   for(const prefix of [lead.replace('---\n',''),lead+'![기록 설명](local)\n',lead+'다른 이야기\n',
     lead.replace('10:00 | 날씨 맑음 | 도보 | 거리','<!-- scene: 날씨 10:00 -->')]){
     const item={parts:[{text:prefix+record}]};
     assert(displayed(item,P.inspect(item,'phone')).includes('산책'))
   }
   for(const kind of ['general','pc','phone','doc','report','letter','chat','sns','board']){
     for(const [source,want] of [
       [panel+closed+note,closed],[closed+scene+note,closed],
       [closed+note+closed,closed+closed],[panel+closed+scene+note,closed],
       [closed+'추신: 길을 잊지 마.\n'+note,closed+'추신: 길을 잊지 마.\n'],
       [panel+log+'\n'+note,log],[log+'\n'+scene+note,log],
       [panel+closed+'![장면](image)\n'+scene+note,closed],
       [panel+closed+panel,closed],[log+'마지막 항목은 아직',log+'마지막 항목은 아직']
     ]){
       const row={parts:[{text:source.slice(0,12)},{text:source.slice(12)}],request:'자료 모음'};
       const d=P.inspect(row,kind);
       assert.equal(displayed(row,d),want);
       assert.equal(row.parts.map(x=>x.text).join(''),source);
       assert(!P.flow.matches(row,d,'출력 금지').length);
       assert(P.flow.matches(row,d,'다음 주').length);
       const status={...row,request:'/상태창'};
       assert.equal(displayed(status,P.inspect(status,kind)),source)
     }
   }
 }
 // Synthetic content only. Check the actual text nodes, including syntax
 // retained for searches, and separately check the reader-visible text.
 {
   const P=Folio.presentation,flow=P.flow;
   for(const type of ['doc','pc','general']){
     const text=['~~~','X:\\samples','├── folder\\subfolder\\'+'abc'.repeat(60)+'.txt','└── backup.zip','~~~'].join('\n');
     const r={parts:[{text}]},v=P.inspect(r,type);
     const plan=flow.plan(text,P.info.analyze(r,type,v));
     assert.equal(plan.groups.filter(g=>g.kind==='file').length,3);
     assert.equal(P.view(r,v).map(x=>x.text).join(''),text);
   }
   const core='~~~보고서\n# 관찰 보고서\n일시: 18:00\n작성자: 파도\n**바다**｜"함께 가자."\n비고: 인용을 보존\n~~~';
   const scene='\n\n*그는 서류를 내려놓고 복도로 걸어 나갔다.*\n\n**바다**｜"갈까?"';
   const readReport=text=>{const row={parts:[{text}]};return P.view(row,P.inspect(row,'report')).map(x=>x.text).join('').trim()};
   assert.equal(readReport(core+scene),core);
   for(const rest of [scene+'\n비고: 대화 예시',scene+'\n'+core,'\n\n**바다**｜"갈까?"','\n\n> 발췌한 대사'])assert.equal(readReport(core+rest),core+rest);
   const pc='~~~PC\n[OS: Test]\n[User: Guest]\n검색 기록: 지도\nFrom: user@example.invalid\nSubject: 바닷가로 떠나는 기차\n│   ├── travel.txt - 여행 안내와 바닷가 노트를 저장합니다.\n~~~\n\n[//]: # (Never show this.)';
   const recent=P.cache();
   for(const split of [pc.length,13,pc.length-8]){
     const r={q:'mail',parts:[pc.slice(0,split),pc.slice(split)].filter(Boolean).map((text,i)=>({text,id:'p'+i}))};
     for(const item of [r,JSON.parse(JSON.stringify(r))]){
       const v=recent(item,'pc'),text=P.view(item,v).map(x=>x.text).join('');
       assert(!text.includes('Never')&&text.includes('기차'));assert.equal(item.parts.map(p=>p.text).join(''),pc);
       for(const type of ['pc','general']){
         const layout=flow.plan(text,P.info.analyze(item,type,v));
         assert(layout.groups.some(g=>g.kind==='file'&&layout.rows[g.i].s.includes('travel.txt')));
         assert(!layout.groups.some(g=>g.kind==='code'))
       }
       item.parts[0].text='바뀐 내용';assert.notEqual(recent(item,'pc'),v)
     }
   }
   for(const k of ['general','chat']){
     const plan=text=>{const row={parts:[{text}]},v=P.inspect(row,k);return flow.plan(text,P.info.analyze(row,k,v)).groups};
     const dialog='~~~text\n[Rain]\nFor me? (나에게?)\n[Sky]\nIf you like it. (좋다면.)\n(한 번 더)\n~~~';
     assert(!plan(dialog).some(g=>g.kind==='code'));
     assert(plan(dialog.replace('~~~text','~~~js')).some(g=>g.kind==='code'));
     assert(plan('~~~\nif (ready) {\n show();\n}\n~~~').some(g=>g.kind==='code'));
   }
   const doc={
     createTextNode:text=>({textContent:text,visible:text}),
     createDocumentFragment:()=>doc.createElement('fragment'),
     createElement(tag){
       const nodes=[],classes=new Set();
       return {tag,ownerDocument:doc,dataset:{},style:{setProperty(){}},setAttribute(){},
         append(...a){nodes.push(...a)},replaceChildren(...a){nodes.splice(0,nodes.length,...a)},
         classList:{add(k){classes.add(k)}},get textContent(){return nodes.map(n=>n.textContent).join('')},
         get visible(){return this.className==='mb-syntax'&&!classes.has('mb-reveal')?'':nodes.map(n=>n.visible).join('')}}
     }
   };
   // Synthetic messages only. Keep the source, not a second copy of the conversation.
   const channel=(text,type='chat')=>{
     const row={q:'test',parts:[{id:'a',text}],bodyType:type};
     const v=P.inspect(row,type),t=P.view(row,v).map(p=>p.text).join('');
     const d=P.info.analyze(row,type,v),plan=flow.plan(t,d);
     const root=doc.createElement('pre');
     assert(!flow.render(root,t,plan,flow.matches(row,v,'산책')).reason);
     assert.equal(root.textContent,t);
     assert.equal(row.parts[0].text,text);
     return {d,plan,t,kinds:plan.groups.map(x=>x.kind),turns:d.nodes.filter(n=>n.kind==='메시지')}
   };
   // A complete roster and the first speaker must agree. These are synthetic.
   const roomText='--- 💬 바닷길 (3) ---\n🟢 산호 (온라인)\n🔴 파도 (2분 전)\n🟢 등대 (활동 중)\n---\n[2031.08.02]\n파도: 산책할까?\n등대: 좋아';
   const members=t=>flow.roster(channel(t).plan);
   const chatPreview=(text,q='')=>{
     const row={parts:[{id:'a',text}],bodyType:'chat'},v=P.inspect(row,'chat');
     const summary=flow.listSnippet(row,v,q,()=>channel(text).plan);
     assert.equal(row.parts[0].text,text);
     return summary;
   };
   assert(chatPreview(roomText).startsWith('파도: 산책할까?'));
   assert(chatPreview(roomText.replace('산책할까?', '잘 지내?')).startsWith('파도: 잘 지내?'));
   assert(chatPreview(roomText,'2분 전').includes('2분 전'));
   assert(chatPreview(roomText.replace('파도:', '노을:')).includes('바닷길'));
   assert.deepEqual(members(roomText),{start:1,end:4,count:3,first:6});
   for(const other of [
     roomText.replace('(3)','(2)').replace('🟢 등대 (활동 중)\n',''),
     roomText.replace('파도:','노을:'),roomText.replace('(온라인)','(번역문)'),
     roomText.replace('🟢 산호','🟢 등대'),roomText.replace('🔴 파도','사진: 파도'),
     roomText.replace('🟢 산호 (온라인)','[시스템] 입장'),roomText.replace('🟢 산호 (온라인)','[사진을 삭제했습니다]'),
     '산호: 이런 모임이 있어.\n'+roomText,'~~~js\n'+roomText+'\n~~~'
   ])assert.equal(members(other),undefined);
   for(const mode of ['pc','general','chat']){
     for(const body of [nested,'~~~PC\n'+nested+'\n~~~']){
       const picture=channel(body,mode).plan;
       assert(picture.groups.some(g=>g.picture&&g.end-g.i===5));
       assert(picture.rows.find(r=>r.side?.note?.includes('Hello')).side.note.endsWith('☎'));
     }
     const d=channel(contacts,mode);
     assert(d.plan.groups.some(g=>g.picture));
     assert.equal(d.plan.rows.filter(r=>r.side).length,3);
   }
   const heading=(text,q)=>{
     const root=doc.createElement('pre'),d=channel(text);
     assert(!flow.render(root,text,d.plan,flow.matches({parts:[{text}]},null,q)).reason);
     assert.equal(root.textContent,text);
     return root.visible
   };
   assert(heading(roomText,'바닷길').startsWith('💬 바닷길 (3)'));
   assert(heading(roomText,'---').startsWith('---'));
   assert(heading(roomText.replace('(3)','(4)'),'바닷길').startsWith('---'));
   const outline='□ 작업 계획\n├ 장소: 도서관\n├ 내용: 산책을 마치면 읽은 책을 제자리에 돌려놓고 다음 독자를 위해 자리를 정리합니다.\n└ 참고: 아래 표';
   assert(channel(outline.replace('작업 계획','준비 사항'),'doc').kinds.includes('record'));
   const sample=channel(outline,'doc');
   assert(!sample.kinds.includes('art'));
   const plan=sample.plan;
   assert.equal(plan.groups.filter(x=>x.kind==='list').length,3);
   const view=doc.createElement('pre');
   assert(!flow.render(view,outline,plan,flow.matches({parts:[{text:outline}]},null,'산책')).reason);
   assert.equal(view.textContent,outline);
   for(const block of ['~~~js\nconst key = "x";\n~~~','├── folder/\n└── file.txt','| 이름 | 수량 |\n|---|---|\n| 열쇠 | 1 |']){
     const src=channel(block,'doc');
     assert(!src.kinds.includes('list'))
   }
   const branch='  ┝ 장소: 도서관\r\n  ┝ 대상: 동아리\r\n  ┕ 비고: 천천히 읽기';
   assert.deepEqual(channel(branch,'doc').kinds,['list','list','list']);
   for(const block of ['📂 root\n'+branch,branch.replace('대상:','대상: a.txt'),branch.replace('  ┕','    ┕'),
     '~~~js\n'+branch+'\n~~~','├── 자료\n│   └── 정리','┌─────────┐\n│ 대상: 모두 │\n└─────────┘'])
     assert(!channel(block,'doc').kinds.includes('list'));
   const chat='~~~\n[여울]\n[사진: 해안 지도]\nWAIT (잠깐)\n산책 가자.\n\n[민들레]\n좋아!\n~~~';
   for(const type of ['general','chat']){
     const x=channel(chat,type);
     assert(!x.kinds.includes('code'));assert.equal(x.turns.length,2);
     assert.equal(x.turns[0].until,5);assert.equal(x.d.media[2].role,'attachment');
     assert.equal(x.d.media[4].turn,x.d.media[1].turn);
     assert(!x.d.media[1].turn.self)
   }
   const several=channel('2026-04-03\n[나]: 바다\n다음 줄\n별: 산책\n오전 9:10 봄｜바람\n[09:20] 여름  꽃\n>**겨울**\n사진: 하늘\n읽음 9:21\n해님이 입장했습니다.');
   assert.equal(several.turns.length,5);
   assert.equal(channel('[푸른 달]: 공지\n[나]: 확인\n[봄]: 네').turns.length,3);
   assert(several.d.media[1].turn.self);
   assert.equal(several.d.media[9].role,'event');
   assert.equal(several.d.media[0].role,'event');
   for(const type of ['chat','pc','doc','report','board','sns','phone','letter','general']){
     const x=channel('~~~js\nconst a = 3;\nfunction text(){return a}\n~~~',type);
     assert.deepEqual(x.kinds,['code']);assert.equal(x.turns.length,0)
   }
   assert(channel('~~~\n[하루]\nHello (안녕)\nconst day = 5;\n[바다]\n산책\n~~~').kinds.includes('code'));
   assert(channel('~~~\n작성자: 봄\n조회 2\n댓글: 바람이 분다;;\n↳ 나무도 흔들린다.\n~~~','board').d.media.some(m=>m?.role==='reply'));
   assert(channel('@sky 3시간 전\n#산책\n좋아요 7','sns').d.media.some(m=>m?.role==='hashtag'));
   assert(channel('부재중 전화: 3건\n연락처: 바다','phone').d.media.every(m=>m.role==='device'));
   assert.equal(channel('~~~\n항목: 하나\n번호: 둘\n항목: 셋\n~~~','general').turns.length,0);
   const anon={q:'r',links:['chat','general'],parts:[{id:'a',text:chat}]};
   assert.equal(P.selectType(anon),'general');assert.equal(P.selectType({...anon,manualType:'chat'}),'chat');
   assert.equal(P.selectType({...anon,manualType:'auto',ruleType:'chat'}),'general');
   assert.equal(P.selectType({...anon,manualType:'doc',ruleType:'chat'}),'doc');
   assert.equal(Folio.types.map(t=>t.label).join('/'),'일기장/휴대폰/내 컴퓨터/톡방/커뮤/문서함/🥵 보고서/편지함/SNS/잡동사니');
   for(const name of ['독립진행','세계진행','이어서','스킵','하루진행','키스신','평판','이어생성방지']){
     const item=(text,extra='')=>{
       const x={status:'linked',hits:[{name,kind:'marker'}],parts:[{text}],field:{gaps:['',extra]}};
       return {...x,hint:Folio.classify(x)}
     };
     const story=item('다음 날이 되었다.'),choice={name,review:true,rows:[story]};
     if(['이어서','스킵'].includes(name)){
       const panel='~~~상태창\n시간: 낮\n위치: 공원\n~~~',text=story.parts[0].text;
       const who='이름: 봄\n의상: 셔츠\n위치: 정원';
       const user='~~~유저정보\n'+who+'\n~~~',bar='【📅 2026/04/01(水) ｜ 🌤️ 맑음 ｜ 턴 7】';
       const profile='~~~유저정보\n‣ 여름 (가수 · 31세/여)\n∥ 의상: 코트\n∥ 위치: 정원\n~~~'.replaceAll('~','\x60');
       const clock='**♻　─│Ⅲ│2036.05.03.토요일 21:15│맑음│31턴**';
       const pieces=[profile,clock,clock+'\n'+profile,clock.replace('31턴','31턴　𐦐')+'\n'+profile,
         panel,panel.replace('상태창','유저정보'),user,user.replace('유저정보','사용자 정보'),
         user.replace('유저정보',''),user.replace('유저정보','[유저 정보]').replace(/\n의상: /,' | 의상: '),
         '~~~\n[유저정보]\n'+who+'\n~~~',bar,'[날짜: 4월 1일] [날씨: 맑음] [턴: 7]',
         '╭─ 날짜: 2026-04-01 │ 날씨: 맑음 │ 턴: 7 ─╮','~~~HUD\n'+bar+'\n~~~'];
       for(const s of [...pieces.flatMap(p=>[p+'\n'+text,text+'\n'+p]),'~~~text\n'+text+'\n~~~']){
         const rows=[item(s)];
         assert.equal(P.section({...choice,rows}),3);
         for(const on of [true,false])assert.equal(P.section({...choice,rows,pref:{on,target:'doc'}}),0);
         assert.equal(P.section({...choice,rows,collected:true}),0);
         assert.equal(rows[0].parts[0].text,s)
       }
       for(const s of [profile,clock,clock+'\n나의 일기\n'+text,profile.replace('정원','정원\n∥ 기록: 계획')+'\n'+text,
         panel,user,bar,panel+'\n'+text+'\n제목: 편지',text+'\n~~~\n일기',text+'\n~~~js\nprint(1)\n~~~',
         text+'\n'+user.slice(0,-3),text+'\n'+user.replace('정원','정원\n메모: 주말 여행'),
         text+'\n'+user.replace('유저정보','보고서'),text+'\n'+user.replace('유저정보','js'),
         text+'\n~~~\n날짜: 4월 1일\n날씨: 맑음\n~~~',text+'\n'+bar+' | 제목: 회의록',
         text+'\n'+bar+'\n[봄]: 답장',text+'\n~~~유저정보\n이름: 봄\n~~~']){
         assert.equal(P.section({...choice,rows:[item(s)]}),2);
         assert.equal(P.section({...choice,rows:[item(bar+'\n'+text),item(s)]}),2)
       }
     }
     const original=JSON.stringify(choice);
     assert.equal(P.section(choice),name==='평판'?2:3);
     for(const row of [item('시간: 낮\n장소: 공원'),item('보고서\n작성자: 별\n제목: 산책'),
       item('저녁이 되었다.','일기 한 편'),{...story,status:'partial'},{...story,alternate:true},{hint:story.hint}]){
       assert.equal(P.section({...choice,rows:[row]}),2);
       assert.equal(P.section({...choice,rows:[story,row]}),2)
     }
     assert.equal(P.section({...choice,pref:{on:false}}),0);
     assert.equal(P.section({...choice,collected:true}),0);
     assert.equal(JSON.stringify(choice),original)
   }
   const f=Folio.blank(),key='id:'+'1'.repeat(24);
   for(let i=0;i<5;i++){
     const q='r'+i,h={id:String(i===1?2:1).repeat(24),name:'대화',kind:'marker'};
     f.index.push({q,hits:i===2?[h,h]:[h],status:'linked',ids:['a'],sign:q});
     f.records.push({...anon,q,sign:q,links:['general','letter'],removed:i===3?['chat']:[],hidden:true,title:'보관',manualType:'phone'})
   }
   const patch=[{key,target:'chat',before:'general',on:true,move:f.records.map(r=>r.q)}];
   const original=JSON.stringify(f);const history=Folio.moveStored(f,patch);
   assert.equal(history.length,2);assert.deepEqual(f.records[0].links,['letter','chat']);
   assert(f.records[0].hidden&&f.records[0].manualType==='phone'&&f.records[0].title==='보관');
   assert.equal(Folio.moveStored(f,patch).length,0);
   Folio.undoStored(f,history);
   assert.deepEqual(f,JSON.parse(original));

   const run=(s,query='')=>{
     const r={q:'x',parts:[].concat(s).map((text,i)=>({id:String(i),text}))};
     const v=P.inspect(r,'general'),text=P.view(r,v).map(x=>x.text).join('');
     const d=P.info.analyze(r,'general',v),layout=flow.plan(text,d);
     const root=doc.createElement('pre'),hits=flow.matches(r,v,query);
     const result=flow.render(root,text,layout,hits);
     assert(!result.reason,result.reason);assert.equal(root.textContent,text);
     return {visible:root.visible,layout,hits,kinds:layout.groups.map(x=>x.kind)}
   };
   const tree=['📂 [ C:\\folder\\long path ]',' ├─ 📄 '+ 'abc_'.repeat(35)+'.txt',
      ' │  번역문을 보존합니다.',' │  └─ [Memo]: 설명을 읽어 주세요.',' └─ 📩 From: Test <test@example.invalid>'].join('\n');
   for(const t of [tree,'~~~PC\n'+tree+'\n~~~','~~~text\n'+tree]){
     const x=run(t,'번역문');
     assert.equal(x.kinds.filter(k=>k==='file').length,5);
     assert.equal(x.hits[0][0],t.indexOf('번역문'));
     assert(!x.kinds.includes('art')&&!x.kinds.includes('code'));
     assert.equal((typeset(t).match(/class="fileWrap/g)||[]).length,5);
   }
   const log='~~~text\n━━━━━━━━━━━━━━\n'+('긴 번역문을 포함한 여행 일기 본문을 읽습니다.\n'.repeat(4));
   const card=splitText(log);
   const rendered=typeset(card.piece.body,'번역문',card);
   assert(!rendered.includes('class="code'));
   assert.equal((rendered.match(/<mark>번역문/g)||[]).length,4);
   assert(typeset('앞\n~~~js\nconst x = 1;\n~~~\n뒤').includes('class="code'));
   const panel='~~~상태창\n위치: 산책로\n기분: 좋음\n소지품: 지도\n~~~\n';
   const screen='~~~PC\n[OS: Spring]\n[User: Guest]\n📂 기록\n- 내용: 산책\n- 장소: 공원\n*';
   const asset='~~~노트\n- 정산: 여행\n- 비용: 오천 원\n결론: 완료\n~~~\n';
   const image='![장면](https://example.invalid/path)\n';
   const body=(text,request='',incomplete=false)=>{
     const row={q:'t',request,incomplete,parts:[{id:'a',text}]};
     const v=P.inspect(row,'general');
     assert.equal(row.parts[0].text,text);
     return P.view(row,v).map(p=>p.text).join('')
   };
   for(const incomplete of [true,false]){
     assert.equal(body(panel+image+screen,'',incomplete),screen);
     assert.equal(body(panel+image+screen,'/상태창',incomplete),panel+image+screen)
   }
   assert.equal(body(asset+asset+panel+image+'*그는 산책로를 걸었다.*'),asset+asset);
   assert.equal(body(panel),panel);
   for(const request of ['/status','/캐릭터 상태','/상태 정보'])
     assert.equal(body(asset+panel,request),asset+panel);
   const mixed=panel.replace('소지품','이 장면의 중요한 근거입니다.\n소지품')+screen;
   assert.equal(body(mixed),mixed);
   assert.equal(body(panel+'별도 자료\n'+screen),panel+'별도 자료\n'+screen);
   assert.equal(body(asset+panel+asset),asset+panel+asset);
   assert.equal(body(asset+panel+'추가 결론: 이 부분도 기록입니다.'),asset+panel+'추가 결론: 이 부분도 기록입니다.');
   const device=run(panel+image+screen);
   assert(!device.visible.includes('~~~')&&!device.visible.includes('PC'));
   assert(device.visible.includes('[OS: Spring]')&&device.visible.endsWith('*'));
   for(const mark of ['**','~~']){
     const line='🍃 오늘 '+mark+'호숫가'+mark+' 산책';
     const result=run(line,'오늘 호숫가 산책');
     assert.equal(result.visible,'🍃 오늘 호숫가 산책');
     assert.equal(result.hits.length,1);assert(result.hits[0].formatted);
     assert.deepEqual([...result.hits[0]],[3,line.length]);
     assert.equal(run('~~~js\n'+line+'\n~~~','오늘 호숫가').hits.length,0);
     assert.equal(run(line,mark+'호숫가').hits.length,1)
   }
   const m=run('# 소식\r\n> 반가워요\n- [x] **산책** ~~어제~~\n이름: 봄');
   assert.deepEqual(m.kinds,['heading','quote','check','field']);
   assert.equal(m.visible,'소식\r\n반가워요\n- [x] 산책 어제\n이름: 봄');
   for(const name of ['Messenger','Instagram','report.pdf','file.log','작업 목록','Unknown']){
     const x=run('~~~'+name+'\n내용\n~~~');
     assert.equal(x.visible.trim(),name+'\n내용');
   }
   assert.equal(run('~~~text\n# 소식\n~~~').visible.trim(),'소식');
   assert(run('~~~text\n불분명\n~~~').visible.includes('text'));
   for(const s of ['~~~js\nconst a="**보존**";\n~~~','~~~앱\n**보존**','~~~\n~~~중첩\n**원형**\n~~~\n~~~']){
     const x=run(s);assert.equal(x.visible,s);assert(x.kinds.includes('code'))
   }
   const grid=run('| 항목 | 내용 |\n|---|---|\n| 가 | 나 |\n| 다 | 라 |');
   assert(grid.layout.groups[0].stack);assert.equal(grid.visible.replace(/\s/g,''),'항목내용가나다라');
   const framed090=run(asText(cardBox),'답글');
   assert(framed090.kinds.includes('box')&&!framed090.visible.includes('text'));
   assert.equal(framed090.hits[0][0],asText(cardBox).indexOf('답글'));
   const sheet090=run(asText(grids090),'값25');
   assert.deepEqual(sheet090.layout.groups.filter(g=>g.ascii).map(g=>[g.cols,g.end-g.i-2]),[[6,7],[6,3],[5,3]]);
   assert.equal(sheet090.hits[0][0],asText(grids090).indexOf('값25'));
   assert(sheet090.visible.includes('탭 설명')&&!sheet090.visible.includes('+---'));
   assert(run(asText(grids090),'+---').visible.includes('+---'));
   for(const art of [faceLines,'~~~PC\n'+faceLines+'\n~~~']){
     const s=cardBox+'\n'+art+'\n일반 / 문장 | 유지\n'+cardBox;
     const page=run(s,'기다려');
     assert.equal(page.kinds.filter(k=>k==='box').length,2);
     assert.equal(page.hits[0][0],s.indexOf('기다려'));
     assert.deepEqual(page.layout.groups.filter(g=>g.kind==='art').map(g=>g.end-g.i),[5]);
   }
   assert(!run(cardBox.replace('1/2','┌───┐')).kinds.includes('box'));
   assert(!run('~~~js\n'+cardBox+'\n~~~').kinds.includes('box'));
   assert(!run(sheetBlock(5,3).replace('값12','값|12')).kinds.includes('table'));
   assert(!run(sheetBlock(5,3).split('\n').slice(0,-1).join('\n')).kinds.includes('table'));
   assert(!run('| A | B |\n|---|---|\n| 하나 | 둘 | 셋 |').kinds.includes('table'));
   assert(run('┌─────┐\n│ 안내 │\n└─────┘').kinds.includes('box'));
   assert(!run('┌─────┐\n│ 그림 │').kinds.includes('box'));
   assert(run(' /\\_/\\   옆 글\n( o.o )  이름').kinds.includes('art'));
   assert.deepEqual(run(['🌿 하','늘\r','\n소식'],'하늘').hits,[[3,5]]);
   const spans=[{part:0,start:0,end:1},{part:0,start:3,end:4}];
   assert.deepEqual(flow.matches({parts:[{text:'가XX나'}]},{spans},'가나'),[]);
   assert.deepEqual(flow.matches({parts:[{text:'İ 가'}]},null,'가'),[[2,3]]);
   const el=doc.createElement('pre');
   assert(flow.render(el,'안전',{groups:[],rows:[]}).reason);assert.equal(el.visible,'안전');
   for(const c of '•▰✦'){
     const line=c.repeat(115),preview=text=>P.preview([{text}]);
     assert.equal(preview(line+'\n일반 문장'),'일반 문장');
     assert(preview(line+' 일반 문장').includes('일반 문장'));
     assert.equal(preview(line+' 95%'),line.slice(0,90));
     assert.equal(preview('~~~\n'+line+'\n~~~\n다음'),line.slice(0,90));
     assert.equal(preview(line),line.slice(0,90))
   }
 }


 // Public fixtures contain only invented records. Never infer a person
 // from a collection, a mention, or a diary identity rule.
 {
   const P=Folio.presentation,I=P.info;
   const check=(type,text,more={})=>{
     const row={q:'q',request:'',bodyType:type,parts:[{id:'a',text}],...more},saved=JSON.stringify(row);
     const body=P.inspect(row,type),d=I.analyze(row,type,body);
     assert(!d.error);assert.equal(JSON.stringify(row),saved);
     const user=P.view(row,body).map(p=>p.text).join('');
     const restored=d.lines.flatMap(l=>l.spans.map(s=>row.parts[s.part].text.slice(s.start,s.end))).join('');
     assert.equal(user,restored);
     assert.equal(d.lines.map(l=>user.slice(l.start,l.next)).join(''),user);
     for(const n of d.nodes)if(n.parent!=null)assert(n.parent<n.id&&d.nodes[n.parent].until>=n.until);
     return {...d,user,auto:I.automatic(row)}
   };
   const header='문서명: 봄 소식\r\n작성일: 2024-02-29\r\n작성자: 누리\r\n오늘은 2023-05-06을 떠올렸다.';
   const doc=check('doc',header);
   assert.equal(doc.auto,'봄 소식');assert.equal(doc.values['기록 날짜'],'2024-02-29');
   assert.equal(doc.values['작성자'],'누리');assert(doc.facts.some(f=>f.role==='언급 날짜'));
   assert.deepEqual(check('doc',header,{links:['phone','custom']}),doc);
   for(const s of ['첫 문장입니다.\n두 번째 줄','제목: 봄\n제목: 가을','제목: 소풍\n제목: 소풍',
     '제목: 별빛\n댓글 1: 소식','제목: 없음\n본문','제목: 봄\n> 제목: 인용','제목: 봄\n~~~md\n닫지 않은 글'])
     assert.equal(check('general',s).auto,'');
   assert.equal(check('doc','작성일: 2025-02-29\n안내').values['기록 날짜'],undefined);
   assert.equal(check('doc','작성일: 2025-02-28\n작성일: 2025-03-01').values['기록 날짜'],undefined);
   assert.equal(check('doc','작성자: 하늘\n작성자: 누리').values['작성자'],undefined);
   const phone=check('phone','📱 가람 PHONE\n검색 기록\n[2026/05/01 08:30] 날씨');
   assert.equal(phone.values['소유자'],'가람');assert.equal(phone.values['기록 날짜'],undefined);
   assert(phone.nodes.some(n=>n.kind==='기기 구역'));
   const conflict=check('phone','📱 가람 PHONE\n📱 하늘 PHONE');
   assert(!conflict.values['소유자']);assert(conflict.reasons.some(r=>r.includes('충돌')));
   assert(!check('phone','가람은 휴대폰을 보았다.').values['소유자']);
   const letter=check('letter','Dear May,\n안녕\n봄 올림\n추신. 좋은 날');
   assert.equal(letter.values['수신인'],'May');assert.equal(letter.values['발신인'],'봄');
   const pc=check('pc','~~~작업 폴더\nC:\\notes\\봄.txt\nFrom: 서울 To: 부산\n~~~');
   assert(!pc.values['발신인']);assert(pc.facts.some(f=>f.value==='봄.txt'));
   assert(pc.user.includes('작업 폴더'));assert(pc.nodes.some(n=>n.kind==='코드 구역'&&n.closed));
   const chat=check('chat','[가람]: 반가워 08:15\n[별]: 안녕 08:16\n읽음');
   assert(!chat.values['작성자']);assert.equal(chat.facts.filter(f=>f.role==='대화 참여자').length,2);
   assert.equal(chat.facts.filter(f=>f.role==='대화 시각').length,2);
   const board=check('board','게시판\n작성자: 누리\n댓글 1: 응\n↳ 답장');
   assert(!board.values['작성자']);assert(board.nodes.find(n=>n.kind==='답글 후보').parent!=null);
   assert(check('sns','@spring 좋아요 2\n📷 바다').nodes.some(n=>n.kind==='피드'));
   assert(check('report','1라운드\n평가: 기록').nodes.some(n=>n.kind==='회차'));
   const a='[//]: # (숨김)\r\n시작 🌿',b=' 이어진 글\r\n| 제목 | 구분 |\n|---|---|\n| 하나 | 둘 |\n╭──╮\n│🐾│\n╰──╯';
   const joined=check('general','',{parts:[{text:a},{text:b}]});
   assert(!joined.user.includes('숨김'));assert.equal(joined.lines[0].spans.length,2);
   assert(joined.nodes.some(n=>n.kind==='표'));assert(joined.user.endsWith('╰──╯'));
   const row={parts:[{text:'앞\n삭제\n뒤'}]},v={spans:[{part:0,start:0,end:2},{part:0,start:5,end:6}],
     excluded:[{part:0,start:2,end:5}],hints:[],why:[]};
   assert.equal(I.analyze(row,'general',v).lines.length,2);
   assert(I.analyze(row,'general',{...v,spans:v.spans.slice().reverse()}).error);
   assert.equal(I.analyze({...row,diary:{}},'general',v),null);
   assert.equal(I.snippet({diary:{preview:'선택된 문장'}},row.parts),'선택된 문장');
   assert.notEqual(I.snippet({diary:{preview:'선택된 문장'},ref:'q'},row.parts),'선택된 문장');
   assert.equal(P.preview([{text:'┌─────────┐\n읽을 부분'}]),'읽을 부분');
   for(const text of ['╭──────────╮','🌙','(=^･ω･^=)','✦✦✦','┌── 제목 ──┐'])
     assert.equal(P.preview([{text}]),text)
 }

 // One physical response can be collected through either storage path.
 {
   const diaries=await fixture([1,2]),general=await fixture([]);
   const f=general.rooms[0].book.folio=Folio.blank();
   f.records=diaries.rooms[0].book.entries.map(({request:q,response:r})=>({
     q:q.id,n:q.number,request:q.text,input:q.text,parts:[{id:r.id,text:r.text}],
     links:['general','letter'],removed:[],hidden:false,sign:'test',title:'일반 '+q.id
   }));
   diaries.rooms[0].edits.d1={title:'일기 제목',favorite:true};
   for(const [local,foreign] of [[diaries,general],[general,diaries]]){
     const checked=await Archive.decode(await Archive.encode(foreign));
     const plan=await Archive.plan(local,checked.body.data,checked);
     assert.equal(plan.stats.shared,2);
     const room=plan.updates[0],book=room.book,folio=book.folio;
     assert.equal(book.entries.length,2);
     assert.equal(folio.records.length,0);
     assert.equal(folio.refs.length,2);
     assert(!folio.refs.some(x=>'parts' in x||'request' in x));
     assert.equal(room.edits.d1.title,'일기 제목');
     assert.equal(folio.refs[0].title,'일반 q1');
     assert.deepEqual(folio.links[0].links,['general','letter']);
     const next={rooms:[room],settings:plan.settings};
     const back=(await Archive.decode(await Archive.encode(next))).body.data;
     assert.deepEqual(Folio.originals(back.rooms[0].book).map(r=>r.parts),f.records.map(r=>r.parts));
     assert.equal((await Archive.plan(back,foreign)).updates.length,0);
     back.rooms[0].book.folio.refs[0].ids[0]='wrong';
     await assert.rejects(Archive.encode(back));
   }
   for(const change of [
     r=>r.parts[0].id='regenerated', r=>r.parts[0].text+=' 수정',
     r=>r.parts.push({id:'extra',text:'이어쓰기'}), r=>r.request+=' 변경'
   ]){
     const other=structuredClone(general);
     change(other.rooms[0].book.folio.records[0]);
     for(const [local,foreign] of [[diaries,other],[other,diaries]]){
       const plan=await Archive.plan(local,foreign);
       assert.equal(plan.stats.held,1);
       assert.equal(plan.stats.shared,1);
       assert.equal(plan.updates[0].book.folio.refs[0].q,'q2');
     }
   }
 }
 {
   const sid='a'.repeat(24),key='id:'+sid,request='(shortcut:'+sid+':편지) 추가',
     field=Folio.parse({text:request,path:'content'},Folio.known);
   assert.equal(Folio.types.length,10);
   assert.equal(field.hits[0].id,sid);
   assert.equal(field.gaps.at(-1),' 추가');
   assert.equal(Folio.parse({text:'"'+request+'"'},Folio.known).hits.length,0);
   assert(!Folio.shareable(key,null)&&!Folio.shareable('typed:편지','owner'));
   const parts=[{id:'m1',text:'첫 줄'},{id:'m2',text:'끝 줄'}];
   const item={q:'q9',n:9,room:id,request,field,hits:field.hits,parts,status:'linked'};
   const hint=Folio.classify(item);
   assert(Folio.classify({...item,status:'partial'}).review);
   assert(Folio.classify({...item,hits:field.hits.concat(field.hits)}).review);
   const index=[{q:item.q,n:item.n,room:id,status:item.status,hits:field.hits,ids:['m1','m2'],options:[],sign:'abc',hint}];
   const scan={index,full:true,live:new Map([[item.q,item]])};
   const common=Folio.shared(),s={common},choice={key,on:true,target:'letter',local:true};
   const once={...choice,once:item.q,sign:index[0].sign};
   const single=Folio.project(s,scan,[once]);
   assert.equal(single.f.rules.length+single.g.rules.length,0);
   assert.deepEqual(single.f.records[0].parts,parts);
   assert.throws(()=>Folio.project(s,scan,[{...once,sign:'different'}]));
   assert.deepEqual(Folio.project(s,scan,[{...once,target:'diary'}]).f.diaries,[[item.q,'/편지']]);
   assert.equal(Folio.project(s,scan,[]).f.records.length,0);
   common.rules.push({key,on:false,target:'general'});
   assert.equal(Folio.project(s,scan).f.records.length,0);
   const f=Folio.project(s,scan,[choice]).f;
   assert.deepEqual(f.records[0].parts,parts);
   assert.deepEqual(f.records[0].links,['letter']);
   const local=await fixture([1]),remote=await fixture([1]);
   local.rooms[0].book.folio=f;
   const g=remote.rooms[0].book.folio=structuredClone(f);
   g.records[0].links.push('general','phone');
   f.records[0].removed.push('phone');
   f.records[0].hidden=true;
   g.records[0].favorite=true;
   const checked=await Archive.decode(await Archive.encode(remote));
   const merged=await Archive.plan(local,checked.body.data,checked);
   const records=merged.updates[0].book.folio.records;
   assert.equal(records.length,1);
   assert.deepEqual(records[0].links,['letter','general']);
   assert(records[0].hidden&&merged.stats.conflicts);
   assert.equal(records[0].favorite,true);
   records[0].favorite=false;
   local.rooms[0]=merged.updates[0];
   assert.equal((await Archive.plan(local,remote)).updates.length,0);
   g.records[0].parts=[];
   await assert.rejects(Archive.encode(remote));
 }
 a.rooms[0].edits.d1={title:'현재',favorite:false};
 b.rooms[0].edits={d1:{title:'새 제목'},d2:{title:'이전',favorite:true,excluded:true}};
 b.rooms[0].position={uid:'d1',id:'q3',sourceId:'r3',fraction:.6};
 b.settings[key].rooms[id]=['/메모'];
 const raw=await Archive.encode(b);
 const {body}=await Archive.decode(raw);
 assert.equal(body.appVersion,version);
 assert.equal(body.minReader,'0.8.0');
 assert.deepEqual(body.data,JSON.parse(JSON.stringify(b)));
 await assert.rejects(Archive.decode(raw.replace('새 제목','다른 제목')),/checksum/);
 await assert.rejects(Archive.decode(raw.replace('"formatVersion":1','"formatVersion":9')),/version/);
 const p=await Archive.plan(a,body.data);
 assert.equal(p.stats.added,1);assert.equal(p.stats.duplicates,1);
 assert.equal(a.rooms[0].book.entries.length,2);
 const room=p.updates[0];
 assert.equal(room.book.entries.length,3);
 assert.equal(room.edits.d3.title,'새 제목');
 assert.deepEqual(room.edits.d1,{title:'현재',favorite:false,excluded:true});
 assert.equal(room.position.uid,'d3');
 assert.deepEqual(p.settings[key].rooms[id],['/메모']);
 const again=await Archive.plan({rooms:p.updates,settings:p.settings},body.data);
 assert.equal(again.updates.length,0);
 Object.values(body.data.rooms[0].catalog.groups)[0].rows[0].piece.spans[0].end=1e6;
 await assert.rejects(Archive.encode(body.data),/range/);

 // Same author change, different local IDs. Exercise the actual rule maker
 // and resolver on both sides of the serialized backup boundary.
 const {facts,makeRule,resolve}=api.BookList;
 const writer=type=>facts({names:['Anne'],state:type==='alias'?'suggested':'review',reason:'requestOnly',
   evidence:[{kind:type==='alias'?'title':'request',choices:[{raw:'Anne',name:'Anne'}]}]});
 async function withRule(numbers,type,selected,to='Ann',future=false){
   const data=await fixture(numbers),room=data.rooms[0];
   const cards=selected.map(n=>({writer:writer(type),uid:'d'+(numbers.indexOf(n)+1)}));
   const rule=makeRule(cards[0],to,type,true,future,cards,{},numbers.length);
   room.edits={version:1,writerPeople:[{id:'p1',name:to}],authorRules:[{...rule,id:1,person:'p1'}]};
   return data;
 }
 async function combine(local,foreign){
   const file=await Archive.decode(await Archive.encode(foreign));
   const plan=await Archive.plan(local,file.body.data);
   return {rooms:plan.updates.length?plan.updates:local.rooms,settings:plan.settings,stats:plan.stats,changed:plan.updates.length>0};
 }
 const dataOf=x=>({rooms:x.rooms,settings:x.settings});
 const show=(x,n,type='alias')=>resolve(writer(type),'d'+n,x.rooms[0].edits);
 const ten=Array.from({length:10},(_,i)=>i+1),five=[15,14,13,12,11];
 for(const type of ['alias','same']){
   const pc=await withRule(ten,type,ten),mobile=await withRule(five,type,five);
   assert.equal(show(mobile,1,type).group,'Ann');
   const merged=await combine(pc,mobile);
   for(let i=1;i<=15;i++)assert.equal(show(merged,i,type).group,'Ann',type+' d'+i+' lost its change');
   assert.equal(show(merged,16,type).source,'auto');
   assert.equal(merged.rooms[0].edits.authorRules.length,1);
   assert.equal(merged.stats.peopleHeld,0);
   assert.equal((await combine(dataOf(merged),mobile)).changed,false);
   const copy=await combine(await fixture([]),dataOf(merged));
   assert.equal(show(copy,15,type).group,'Ann');
   assert.equal((await combine(dataOf(copy),dataOf(merged))).changed,false);

   // Incoming d1 -> local d4, d2 -> d2, d3 -> d3. Leave d5 untouched.
   const partial=await withRule([1,2,3],type,[1,2]);
   const remote=await withRule([4,2,3,5],type,[4,2,3]);
   const joined=await combine(partial,remote);
   assert.deepEqual(joined.rooms[0].edits.authorRules[0].ids.slice().sort(),['d1','d2','d3','d4']);
   assert.equal(show(joined,5,type).source,'auto');
   assert.equal((await combine(dataOf(joined),remote)).changed,false);
   const conflict=await combine(await withRule([1],type,[1],'Annie'),remote);
   assert.equal(show(conflict,1,type).group,'Annie');
   assert.equal(show(conflict,2,type).source,'auto');
   assert.equal(conflict.stats.peopleHeld,1);
   assert.deepEqual(conflict.rooms[0].edits.writerPeople.map(p=>p.name),['Annie']);
   const retired=await fixture([1]);
   retired.rooms[0].edits.retiredRules=[Archive.ruleKey(remote.rooms[0].edits.authorRules[0])];
   const rejected=await combine(retired,remote);
   assert.equal(rejected.stats.peopleHeld,1);
   assert.equal(show(rejected,2,type).source,'auto');
   assert.equal((await combine(dataOf(rejected),remote)).changed,false);

   // The live rule already covered d3 by interval. Importing historical
   // rows must not cover d5, but the next real collection is still covered.
   const live=await withRule([1,2,3],type,[1],'Ann',true);
   live.rooms[0].edits.authorRules[0].after=2;
   const extended=await combine(live,await withRule([4,5],type,[4]));
   assert.deepEqual([1,2,3,4,5,6].map(n=>show(extended,n,type).source),[type,'auto',type,type,'auto',type]);
   assert.equal(extended.stats.peopleHeld,1);
   const frozen=await withRule([1,2,3],type,[1]);
   Object.assign(frozen.rooms[0].edits.authorRules[0],{after:1,until:2});
   const active=await withRule([4,3,5],type,[4],'Ann',true);
   active.rooms[0].edits.authorRules[0].after=1;
   const fixed=await combine(frozen,active);
   assert.deepEqual([1,2,3,4,5,6].map(n=>show(fixed,n,type).source),[type,type,'auto',type,type,'auto']);
   assert.equal(fixed.stats.peopleHeld,1);
   assert.equal((await combine(dataOf(fixed),active)).changed,false);
   const stopped=await withRule([5,4,3],type,[5]);
   Object.assign(stopped.rooms[0].edits.authorRules[0],{after:1,until:2});
   const oldRange=await combine(await fixture([3,4]),stopped);
   assert.deepEqual([1,2,3,4].map(n=>show(oldRange,n,type).source),['auto',type,type,'auto']);
   const direct=await withRule([1,2,3],type,[1]);
   Object.assign(direct.rooms[0].edits,{d2:{author:'Alice'},d3:{authorCleared:true}});
   const protectedRows=await combine(direct,remote);
   assert.equal(show(protectedRows,2,type).group,'Alice');
   assert.equal(show(protectedRows,3,type).source,'auto');
   assert.equal(show(protectedRows,4,type).group,'Ann');
   assert.equal(protectedRows.stats.peopleHeld,1);
 }
 const cross=await combine(await withRule([1],'same',[1],'Annie',true),await withRule([1,2],'alias',[1,2],'Ann',true));
 assert.equal(show(cross,1,'same').group,'Annie');
 assert.equal(show(cross,2,'same').group,'Ann');
 assert.equal(show(cross,3,'same').group,'Annie');
 assert.equal(cross.stats.peopleHeld,1);
 const local=await withRule([1],'alias',[1]);
 const incoming=await withRule([2],'alias',[2]);
 incoming.rooms[0].edits.directory={groups:[{id:'g2',names:['Anne Marie','Ann'],label:'Anne Marie'}],apart:[]};
 const guarded=await combine(local,incoming);
 assert.equal(guarded.stats.peopleHeld,1);
 assert.equal(show(guarded,1).group,'Ann');
 assert.equal(show(guarded,2).group,'Ann');
 // Exercise the production exchange without credentials, browser data or a network.
 const account='1.2.3';
 async function profile(numbers){
   const data=await fixture(numbers),r=data.rooms[0];
   r.book.authorEvidence={version:1,room:id,account,start:1,end:r.book.count,rows:[]};
   if(!numbers.length){data.rooms=[];data.settings[key].common=[]}
   let state;
   return {data,run:async(op='status',arg)=>{
     const result=await Exchange.run(data,state,{},account,op,arg);
     state=result.state;
     return result.result;
   }};
 }
 const send=async(x,y)=>(await x.run('send',(await y.run()).manifest)).packet;
 const push=async(x,y)=>{const packet=await send(x,y);if(packet)return y.run('receive',packet)};
 const pc=await profile([1,2]),phone=await profile([]),tablet=await profile([2,1]);
 pc.data.rooms[0].edits.d1={title:'산책',favorite:true,author:'가람'};
 pc.data.settings[key].preferences.reading={size:24};
 const first=await send(pc,phone);
 await phone.run('receive',first);
 assert.equal(phone.data.rooms[0].book.entries.length,2);
 assert.equal(phone.data.rooms[0].edits.d1.author,'가람');
 assert.equal(phone.data.rooms[0].edits.writerPeople,undefined);
 assert.equal(phone.data.settings[key].preferences.reading,undefined);
 assert.equal(await send(phone,pc),null);
 await push(pc,tablet);
 assert.equal(tablet.data.rooms[0].edits.d2.title,'산책');
 phone.data.rooms[0].edits.d1.favorite=false;
 pc.data.rooms[0].edits.d1.title='공원';
 const delta=await send(phone,pc);
 assert.equal(JSON.parse(delta).rooms.length,0);
 assert.equal(JSON.parse(delta).cells.length,1);
 await pc.run('receive',delta);await push(pc,phone);await phone.run('receive',first);
 assert.deepEqual(phone.data.rooms[0].edits.d1,{favorite:false,title:'공원',author:'가람',authorCleared:false});
 pc.data.rooms[0].edits.d1.title='왼쪽';
 phone.data.rooms[0].edits.d1.title='오른쪽';
 const clash=await push(pc,phone);await push(phone,pc);
 assert.deepEqual(clash.conflicts[0].values.slice().sort(),['오른쪽','왼쪽'].sort());
 assert.equal(phone.data.rooms[0].edits.d1.title,pc.data.rooms[0].edits.d1.title);
 await phone.run('resolve',{...clash.conflicts[0],value:'왼쪽'});await push(phone,pc);
 assert.equal(pc.data.rooms[0].edits.d1.title,'왼쪽');
 assert.equal((await pc.run()).conflicts.length,0);
 assert.equal(await send(phone,pc),null);
 await assert.rejects(phone.run('receive',first.replace('산책','오류')),/checksum/);
 await assert.rejects(phone.run('send',{...(await pc.run()).manifest,account:'2.3.4'}),/peer/);
 // Synthetic legacy rooms, no live identity lookup or access to user files.
 const other='2.3.4',oldId='c'.repeat(24),foreignId='d'.repeat(24);
 async function oldRoom(room,n){
   const r=(await fixture([n])).rooms[0];
   r.book.id=r.id=room;
   return r;
 }
 const onlyOld=await fixture([1]);
 assert.equal((await Exchange.run(onlyOld,null,{},account,'send')).result.packet,null);
 const legacy=await oldRoom(oldId,2),one=await profile([1]);
 legacy.edits.d1={favorite:true,title:'보류 제목'};
 one.data.rooms.push(legacy);
 Object.assign(one.data.settings[key],{common:['/공통'],rooms:{[oldId]:['/이전']},removed:{[oldId]:['/삭제']}});
 const fileData=(await Archive.decode(await Archive.encode(one.data))).body.data;
 let current;
 async function step(op,arg,who=account){
   const out=await Exchange.run(fileData,current,{},who,op,arg);
   current=out.state;
   return out.result;
 }
 const seed=JSON.stringify(fileData),part=await step('send');
 assert.equal(part.ownership.deferredDiaries,1);
 assert.equal(part.ownership.rooms[1].status,'unknown');
 assert.equal(JSON.parse(part.packet).rooms.length,1);
 for(const str of [oldId,'보류 제목','/이전','/삭제','/공통'])assert.ok(!part.packet.includes(str));
 const receiver=await profile([]);
 const partial=await receiver.run('receive',part.packet);
 assert.equal((await step('send',partial.manifest)).packet,null);
 // Common commands are withheld. Only the received request can use its
 // saved command, even when a new request contains the same words.
 await checkImportedReading();
 async function checkImportedReading(){
   localKeys.length=0;
   const received=receiver.data.rooms[0];
   const countVisible=(r,n)=>{
     const s={...r};filterSaved(s);assert.equal(savedUnits(s).length,n);
     return s.importedCommands;
   };
   const keep=countVisible(received,1);
   // Older records with no recognized command use the generic index label.
   // They must not trigger a repair packet back to the original sender.
   const generic=await profile([1]);
   generic.data.settings[key].common=[];
   const archiveRoom=generic.data.rooms[0];
   archiveRoom.book.entries[0].inputs=[{text:'기록'}];
   const genericIndex=await indexBook({catalog:{format:1,groups:{},issues:[],serial:0},edits:{}},archiveRoom.book,[]);
   archiveRoom.catalog=genericIndex.catalog;
   const copy=await profile([]);
   await push(generic,copy);
   assert.equal(await send(copy,generic),null);
   const rows=[1,2].flatMap(i=>[
     {id:'q'+i,role:'user',text:'/일기',raw:{content:'/일기'}},
     {id:'r'+i,role:'ai',text:received.book.entries[0].response.text,raw:{parentMessageId:'q'+i}}
   ]).reverse();
   const run={id,rows,d:{complete:true},seen:new Map(rows.map(v=>[v.id,v])),choices:new Map()};
   analyze(run,[],null,keep);
   assert.deepEqual(run.results.map(u=>u.m.id),['q1']);
   const refreshed=reconcileBook(received.book,buildBook(run),run,new Map());
   assert.equal(refreshed.entries[0].state,'active');
   countVisible({...received,book:refreshed},1);
   countVisible({...received,removedCommands:new Set(['/일기'])},0);
   countVisible({...received,book:{...received.book,entries:received.book.entries.map(e=>({...e,state:'deleted'}))}},0);
   const fileCopy=(await Archive.decode(await Archive.encode(receiver.data))).body.data;
   const existing=await profile([2,1]);
   existing.data.settings[key].common=[];
   existing.data.rooms[0].edits.d2={title:'내 제목',favorite:true};
   const merged=await Archive.plan(existing.data,fileCopy);
   const room=merged.updates[0];
   countVisible(room,1);
   assert.equal(room.catalog.groups['["q1","r1"]'].rows[0].uid,'d2');
   assert.equal(room.edits.d2.title,'내 제목');
   assert.equal((await Archive.plan({rooms:[room],settings:merged.settings},fileCopy)).updates.length,0);
   // The previous build could lose the marker while leaving the source intact.
   const lost=receiver.data.rooms[0].book;
   delete lost.imported;lost.entries[0].state='excluded';
   countVisible(received,0);
   const repair=await step('send',(await receiver.run()).manifest);
   assert.equal(JSON.parse(repair.packet).rooms.length,0);
   assert.equal(JSON.parse(repair.packet).readable.length,1);
   const fixed=await receiver.run('receive',repair.packet);
   countVisible(received,1);
   assert.equal((await step('send',fixed.manifest)).packet,null);
   localKeys.push('/일기');
   countVisible({...received,removedCommands:new Set(['/일기'])},1);
 }
 for(const status of ['retry','unavailable','different']){
   await step('verify',{room:oldId,account,status});
   assert.equal((await step('status')).ownership.rooms[1].status,status);
   assert.equal((await step('send',partial.manifest)).packet,null);
 }
 assert.equal(JSON.stringify(fileData),seed);
 await assert.rejects(step('verify',{room:oldId,account:other,status:'confirmed'}),/account/);
 await step('verify',{room:oldId,account,status:'confirmed'});
 const rest=await step('send',partial.manifest);
 assert.equal(rest.ownership.deferredRooms,0);
 assert.deepEqual(JSON.parse(rest.packet).rooms.map(r=>r.id),[oldId]);
 const full=await receiver.run('receive',rest.packet);
 assert.equal(receiver.data.rooms[1].edits.d1.title,'보류 제목');
 assert.equal((await step('send',full.manifest)).packet,null);
 const reloaded=(await Archive.decode(await Archive.encode(fileData))).body.data;
 assert.equal((await Exchange.run(reloaded,null,{},account,'status')).result.ownership.deferredRooms,0);
 const foreign=await oldRoom(foreignId,3);
 foreign.book.ownership=RoomOwner.binding(foreignId,other);
 fileData.rooms.push(foreign);
 const localOnly=await step('send'),switched=await step('send',null,other);
 assert.equal(localOnly.ownership.rooms[2].status,'different');
 assert.equal(localOnly.packet.includes(foreignId),false);
 assert.deepEqual(JSON.parse(switched.packet).rooms.map(r=>r.id),[foreignId]);
 assert.notEqual(switched.manifest.device,part.manifest.device);
 assert.equal((await step('status')).manifest.device,part.manifest.device);
 assert.equal((await step('send')).packet.includes('/공통'),false);
 foreign.book.authorEvidence={version:1,room:foreignId,account,start:1,end:10,rows:[]};
 assert.equal((await step('status')).ownership.rooms[2].status,'mixed');
 assert.equal((await step('send',null,other)).packet,null);
 const scanned={id,entries:[]},row={id:'q',role:'user',raw:{userId:'synthetic-owner'}};
 RoomOwner.capture(null,scanned,[row]);
 assert.equal(scanned.ownership.account,fingerprint(row.raw.userId));
 assert.ok(!JSON.stringify(scanned).includes(row.raw.userId));
 const recent={id,entries:[]};
 RoomOwner.capture(scanned,recent,[]);
 assert.deepEqual(recent.ownership,scanned.ownership);
 RoomOwner.capture(scanned,recent,[{...row,raw:{userId:'someone-else'}}]);
 assert.equal(RoomOwner.inspect(recent).status,'mixed');
}
// A parenthetical stage direction in a conversation is not a program.
{
 const P=Function(js.slice(js.indexOf("  'use strict';"),js.indexOf('  const host ='))+';return Folio.presentation')();
 for(const type of ['general','chat']){
   const text='~~~\n[Rain]\nHello (안녕)\n[Sky]\n... (잠시 침묵)\n[Rain]\nHello (안녕)\n~~~';
   const row={q:'q',parts:[{id:'a',text}]},v=P.inspect(row,type);
   const plan=P.flow.plan(text,P.info.analyze(row,type,v));
   assert.equal(plan.rows.filter(r=>r.media?.role==='message').length,3);
   assert(!plan.groups.some(g=>g.kind==='code'));
 }
 // An unusual status panel must not suppress the independent end check.
 for(const heading of ['점검','점검 보고서'])for(const bar of ['｜','─'])for(const translated of ['', ' *(잘했어.)*']){
   const doc='~~~\n# '+heading+'\n장소: 공원\n시간: 낮\n평가: 완료\n비고: 인용\n**봄**｜"출발해."\n~~~';
   const pre='~~~상태창\n📅 2030/05/05 | 12:30\n👥 | 공원\n(추가 상태)\n~~~\n\n';
   const post='\n\n*구름은 종이를 접으며 고개를 끄덕였다.*\n\n**봄**'+bar+'\n"Good job."'+translated+'\n\n*둘은 집으로 돌아갔다.*';
   const text=pre+doc+post,row={q:'q',parts:[{id:'a',text}]};
   assert.equal(P.view(row,P.inspect(row,'report')).map(p=>p.text).join('').trim(),doc);
   assert.equal(row.parts[0].text,text);
   for(const tail of ['비고: 기록 끝','> *구름은 고개를 끄덕였다.*',doc]){
     const sample={q:'q',parts:[{id:'a',text:doc+'\n\n'+tail}]};
     assert(P.view(sample,P.inspect(sample,'report')).map(p=>p.text).join('').includes(tail));
   }
 }
 const note='[//]: # (Never describe character actions.)';
 for(const [prefix,keep] of [['~~~\nexample.txt\n~~~',false],['마크다운 문법 예시',true]]){
   const row={q:'q',parts:[{id:'a',text:prefix+'\n\n'+note+'\n\n뒷부분'}]};
   const body=P.view(row,P.inspect(row,'pc')).map(p=>p.text).join('');
   assert.equal(body.includes(note),keep);assert(body.endsWith('뒷부분'));assert(row.parts[0].text.includes(note));
 }
}
// Presentation preferences must be independent of both room IDs and archives.
{
 const start=js.indexOf('const appearance=(()=>{'),end=js.indexOf('// Plans are keyed',start);
 assert(start>0&&end>start);
 const source=js.slice(start,end).replace('entrance(m);','themes.get(key(m)).opening();').replace('return {tile,tint,save,theme,load,start,act,stop,react,bind,paint}',
   'return {theme,load,active,save,quiet,run,themes}');
 const session={},db=new Map(),screen={reduced:false},calls=[];
 const style=Function('session','window','GM_getValue','Vault','RoomOwner','find','const paths={},ctx=()=>null,box={querySelector:find};'+source+';return appearance')(
   session,{matchMedia:()=>({matches:screen.reduced})},(k,d)=>db.get(k)??d,
   {save:(k,v)=>db.set(k,v)},{valid:v=>typeof v==='string'&&/^\d+\.\d+\.\d+$/.test(v)},()=>null);
 style.themes.get('pc').opening=()=>calls.push('pc');
 const visit=(room,owner,group='pc')=>{
   session.id=room;session.folioOwner=owner;
   const m={page:'list',group,entering:true};
   if(style.theme(m)){style.load(m);style.run(m)}
   return m
 };
 const one='1.2.3',two='4.5.6';
 assert.equal(style.themes.size,10);
 for(const group of ['diary','general','doc','letter','chat','board','phone','sns','report','pc']){
   assert(style.theme({page:'list',group}));assert(!style.theme({page:'home',group}));
 }
 assert(style.theme({page:'diary'}));
 for(const group of ['all','custom'])assert(!style.theme(visit('room1',one,group)));
 const a=visit('room1',one);
 assert(style.active(a));assert.equal(a.look.play,'once');
 visit('room2',one);assert.deepEqual(calls,['pc']);
 visit('room2',two);assert.deepEqual(calls,['pc','pc']);
 a.look.mode='plain';style.save(a);
 assert(!style.active(visit('room3',one)));assert(style.active(visit('room3',two)));
 a.look.mode='theme';a.look.play='always';style.save(a);
 visit('room1',one);visit('room2',one);assert.equal(calls.length,2);
 screen.reduced=true;visit('room1',one);assert.equal(calls.length,2);
 screen.reduced=false;a.look.play='never';style.save(a);visit('room1',one);
 assert.equal(calls.length,2);style.run(a,true);assert.equal(calls.length,3);
 a.look.still=true;style.run(a,true);assert.equal(calls.length,3);
 a.look.still=false;a.look.play='once';a.look.skin='cracker';a.look.speed=1.5;style.save(a);
 const otherSkin=visit('room2',one);assert.equal(calls.length,4);assert.equal(otherSkin.look.speed,1);
 assert.equal(visit('room1',one).look.skin,'cracker');assert.equal(calls.length,4);
 assert.equal(visit('room1',two).look.skin,'spring');
 visit('unverified',null);assert.equal(db.size,2);
 for(const key of db.keys())assert(!key.startsWith('crackHistory.'));
}
// The comment builder has no record argument. Exercise migration before
// preferences are initialized, without contacting a site or starting the reader.
{
 const unit=js.slice(js.indexOf('  const Support='),js.indexOf('  function settings(save=false)'));
 assert.equal(js.split('https://m.cafe.daum.net/').length,2);
 assert(!/fetch\(|sendBeacon|XMLHttpRequest|console\./.test(unit));
 assert(unit.includes('target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer"')&&!unit.includes('post.disabled'));
 const run=(store,source=unit)=>Function('Updates','release','window','trial','storageKey','localStorage','GM_listValues','GM_getValue','GM_setValue',
   'const lifetime=new AbortController();'+source.replace('return {version,init,home','return {issues,comment,due,catalog,recent,clearErrors,version,init,home')+';return Support')(
   {running:manager},{version,candidate:'RC3',build:'T12'},{addEventListener(){}},false,'old',{getItem:()=>null},()=>[...store.keys()],(k,d)=>store.get(k)??d,(k,v)=>store.set(k,v));
 const desk=run(new Map());
 assert.equal(desk.version,version);
 desk.issues.forEach((x,i)=>{
   assert(Number.isSafeInteger(x.no)&&x.no>0&&(!i||desk.issues[i-1].no>x.no));
   assert((/^\d+\.\d+\.\d+(?: RC\d+ · T\d+)?$/.test(x.target)&&/^\d{4}-\d{2}-\d{2}$/.test(x.date)));
 });
 assert.equal(desk.comment('read',0,0,0),'[모아봄 0.9.0.15] MB-COL-01\n글 읽기 · 글이 빠졌어요');
 assert.equal(new Set(desk.catalog.map(x=>x[0])).size,desk.catalog.length);
 const owner={},other={};
 for(let n=0;n<12;n++)desk.observe(owner,'MB-ERR-SAVE-01');
 assert.equal(desk.recent().length,8);
 assert(desk.comment('collect',4,0,0,null,owner).includes('MB-ERR-SAVE-01'));
 assert(!desk.comment('collect',4,0,0,null,other).includes('MB-ERR-'));
 desk.resolved(owner);assert.equal(desk.recent().at(-1).retry,'성공');
 assert(!desk.comment('collect',4,0,0,null,owner).includes('MB-ERR-'));
 desk.clearErrors();assert.equal(desk.recent().length,0);
 const simulated=unit.replace(/const issues=\[[\s\S]*?\];/,"const issues=[{no:3,target:'0.9.1 RC3 · T12',date:'2026-01-01'}];");
 for(const previous of ['', '{}']){
   const store=new Map(),app=run(store,simulated);
   app.init(previous);assert.equal(!!app.due(),!!previous);
   assert.equal(store.size,1);
   const history=JSON.parse(store.get('moabom.news.v1'));
   assert.deepEqual(history,{floor:previous?0:3,shown:0});
 }
}
checkArchive().then(()=>console.log('Moabom '+version+' OK',files)).catch(err=>{console.error(err);process.exitCode=1});

assert(!js.includes("btn('castOpen').click()"));
assert(!js.includes("r.key.slice(-6)")&&!js.includes("💌 모아봄 소식지"));
for(const s of ['function candidatePage()', 'function collectionHead(', 'function themeControls(', 'function ruleLabels(', 'function drawer(root,diary)', '이름을 확인할 수 없는 이전 설정', 'id=post href=', "choice('browser'", "choice('place'",'삼성 인터넷'])assert(js.includes(s),s);

assert(js.includes('dialog.night header{background:var(--sheet)}'));
assert.equal(JSON.parse(js.match(/const phrases=(\[[\s\S]+?\]);\s*const progressNumber=/)[1]).length,20);
assert(!js.includes('rotateTip')&&!js.includes('문구 멈춤')&&js.includes('if(changed&&!still)text.animate'));

// Render every phase even if the stored book normally loads before first paint.
{
 const start=js.indexOf('const phrases=['),end=js.indexOf('let tips;',start);
 assert(start>0&&end>start);
 const view=Function('ui','B','esc',js.slice(start,end)+';return loadingView')(ui,ui.btn,ui.esc);
 assert.doesNotMatch(js,/<svg class=brand\b|#7964d5|M6 12q8 0 11 5v11/i);
 assert.equal(js.match(/data:image\/png;base64,/g).length,1);
 assert(js.includes('loadingView(p)')&&js.includes(':progressView())'));
 assert(js.includes('header:has(>.collectMark){min-height:45px}')&&js.includes('header .collectMark{')&&js.includes('#app .collectStack>.collectMark{')&&!js.includes('#app .collectMark{'));
 assert(sample.header.includes(ui.logo)&&ui.logo.includes('class=collectMark'));
 for(const [phase,title] of [['auto','저장한 기록을 여는 중'],['scan','사용한 단축어를 찾고 있어요'],['wait','기록을 모으는 중']]){
  for(const stored of [false,true]){
   const html=view(phase,stored);
   assert.equal(html.split(ui.logo).length,2,phase);
   assert(html.replace(/<\/?span>/g,'').includes('<h2>'+title+'</h2>')&&html.includes('id=live role=status'));
   assert.equal(html.includes('class=collectTips'),phase==='wait'||phase==='scan');
   assert.equal(html.includes('data-a="halt"'),phase!=='auto');
   assert.equal(html.includes('data-a="manual"'),false);
  }
 }
}

// Exercise live updates, not just the progress template.
{
 const start=js.indexOf('const phrases=['),end=js.indexOf('const name=key=>',start);
 assert(start>0&&end>start);
 const job=()=>({ac:new AbortController(),busy:true,d:{pages:7,uniqueRows:420}});
 const scan=job(),run=job(),session={startup:{scan}},m={page:'scan',look:{still:true}};
 const text={textContent:''},halt={},live={},timers=new Set();
 const render=Function('session','ctx','run','reader','layer','find','window','setTimeout','clearTimeout',
   js.slice(start,end)+';return reportProgress')(session,()=>m,run,{open:true},{inert:false},
   sel=>sel.includes('halt')?halt:text,{},(fn,ms)=>{assert.equal(ms,5000);timers.add(fn);return fn},fn=>timers.delete(fn));
 for(const phase of ['scan','lookup','wait']){
   if(phase==='lookup')m.lookup=job();
   if(phase==='wait')m.page='wait';
   const active=m.page==='wait'?run:m.lookup||scan;
   text.textContent='';
   render(m,session,live,active);
   assert(text.textContent&&live.textContent.includes('420')&&!halt.disabled);
   const first=text.textContent;
   render(m,session,live,active);
   assert.equal(timers.size,1);
   const tick=[...timers][0];timers.delete(tick);tick();
   assert.notEqual(first,text.textContent);
   active.ac.abort();render(m,session,live,active);
   assert.equal(timers.size,0);assert(halt.disabled);
 }
 assert(js.includes('openManual')&&js.includes("if(a==='legacyKeys')")&&!js.includes("B('manual',"));
 assert(js.includes('#app aside>.listHome{position:static;')&&js.includes('#app aside:has(>.listHome)>.items.scroll'));
}


