// Run from the repository root with Node.js. No network or user records.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const files=['CHANGELOG.md','LICENSES.txt','Moabom.user.js','README.md','export.js','verify.cjs'];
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
 const s=read(f);
 assert.ok(!/(?:[a-f0-9]{24}|[a-z]:[\\/]Users[\\/]|\/Users\/|\/home\/|github_pat_[a-z0-9_]{12,}|gh[pousr]_[a-z0-9]{16,}|Bearer\s+[\w.-]{12,}|-----BEGIN [\w ]+PRIVATE KEY-----|data:image\/\w+;base64,|[\w-]{15,}\.[\w-]{20,}\.[\w-]{15,})/i.test(s),f);
 if(f.endsWith('.js'))new Function(s);
}
const js=read('Moabom.user.js');
const header=js.split('// ==/UserScript==')[0];
const field=k=>{
 const lines=header.split('\n').filter(l=>l.startsWith('// @'+k+' '));
 assert.equal(lines.length,1,k);
 return lines[0].slice(k.length+4).trim();
};
assert.equal(field('name'),'모아봄');
assert.equal(field('namespace'),'local.crack.history');
assert.equal(field('match'),'https://crack.wrtn.ai/*');
const version=field('version');
assert.match(version,/^\d+\.\d+\.\d+$/);
assert.equal(js.split("version:'"+version+"'").length,3);
assert.ok(read('CHANGELOG.md').includes('## '+version+' '));
const url='https://raw.githubusercontent.com/moamoa281226-star/Moabom/main/Moabom.user.js';
for(const k of ['downloadURL','updateURL'])assert.equal(field(k),url);
assert.ok(read('README.md').includes('('+url+')'));
for(const key of ['CrackHistory.library','crackHistory.preferences.v1','crackHistory.titles.v1.','crackHistory.cast.v1.'])assert.ok(js.includes(key));
const api=Function(js.slice(js.indexOf("  'use strict';"),js.indexOf('  const host ='))+';return {DiaryAuthors,DiaryList,analyzeRoomAuthors,RoomIdentity,AuthorAdapter,BookList}')();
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
assert.equal(api.analyzeRoomAuthors('two',entries,ctx).decisions[0].names[0],'Laura Hill');
assert.equal(api.analyzeRoomAuthors('one',entries,{...ctx,mixed:true}).identityStatus,'skipped');
const compare=(people,persona=[])=>api.RoomIdentity.build({roomId:'one',people,persona}).compare('Cloud','가람').state;
const people=[{name:'가람',aliases:['Cloud']}];
assert.equal(compare(people),'same');
assert.equal(compare(people,['Cloud']),'conflict');
assert.equal(compare([...people,{name:'하늘',aliases:['Cloud']}]),'conflict');
console.log('Moabom '+version+' OK',files);
