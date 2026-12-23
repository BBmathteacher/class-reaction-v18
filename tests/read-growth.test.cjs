// Reads of the teacher's screen with a year of lessons, on an in-memory copy of the Firestore calls the page uses. Nothing is sent anywhere; all data is invented.
//   node tests/read-growth.test.cjs [other index.html to compare the shown history with]      needs playwright; PW_CHANNEL=chrome uses an installed Chrome
const {chromium} = require('playwright'), fs = require('fs'), path = require('path'), assert = require('assert/strict');
const LESSONS = 140, PUPILS = 40, HOME = path.join(__dirname, '../index.html');
const mock = `
const S=window.__db=window.__db||new Map(),R=window.__reads={docs:0,max:0,asked:new Set()};const subs=new Set();
const clone=v=>v===undefined?v:JSON.parse(JSON.stringify(v));
const snapDoc=p=>({id:p.split('/').pop(),ref:{path:p,id:p.split('/').pop()},exists:()=>S.has(p),data:()=>clone(S.get(p))});
const inCol=c=>[...S.keys()].filter(k=>k.startsWith(c+'/')&&k.split('/').length===c.split('/').length+1).sort();
const cmp=(a,b)=>a<b?-1:a>b?1:0;
function run(q){const path=q.path||q.col;let ks=inCol(path);const cs=q.cs||[];let order=null;
for(const c of cs){if(c.w){const [f,op,v]=c.w;ks=ks.filter(k=>{const x=S.get(k)[f];return x!==undefined&&(op==='=='?x===v:op==='>='?x>=v:op==='<'?x<v:(()=>{throw Error(op)})())})}if(c.o)order=c.o}
if(order){const [f,d]=order;ks=ks.filter(k=>S.get(k)[f]!==undefined).sort((a,b)=>(d==='desc'?-1:1)*(cmp(S.get(a)[f],S.get(b)[f])||cmp(a,b)))}
for(const c of cs){if(c.a)ks=ks.slice(ks.indexOf(c.a.ref.path)+1)}for(const c of cs)if(c.l)ks=ks.slice(0,c.l);
return{docs:ks.map(snapDoc),size:ks.length}}
const bill=n=>{R.docs+=Math.max(1,n);R.max=Math.max(R.max,n)};
const later=()=>setTimeout(()=>subs.forEach(f=>f()),0);
export const getFirestore=()=>({}),doc=(b,...p)=>{const x=[b.path||b.col||'',...p].filter(Boolean).join('/');return{path:x,id:x.split('/').pop()}},collection=(b,...p)=>({col:[b.path||'',...p].filter(Boolean).join('/')});
export const query=(c,...cs)=>({col:c.col,cs}),where=(...w)=>({w}),orderBy=(...o)=>({o}),limit=l=>({l}),startAfter=a=>({a});
export const getDoc=async r=>{R.asked.add('get '+r.path);bill(1);return snapDoc(r.path)},getDocs=async q=>{R.asked.add('list '+q.col+((q.cs||[]).some(c=>c.w)?' '+JSON.stringify(q.cs.map(c=>c.w?.slice(0,2))):''));const s=run(q);bill(s.size);return s};
export const setDoc=async(r,v,o)=>{S.set(r.path,{...(o?.merge?S.get(r.path):{}),...clone(v)});later()},updateDoc=async(r,v)=>{S.set(r.path,{...S.get(r.path),...clone(v)});later()},deleteDoc=async r=>{S.delete(r.path);later()};
export const writeBatch=()=>{const a=[];return{set:(...x)=>a.push(()=>setDoc(...x)),update:(...x)=>a.push(()=>updateDoc(...x)),delete:(...x)=>a.push(()=>deleteDoc(...x)),commit:async()=>{for(const f of a)await f()}}};
export const runTransaction=async(d,f)=>f({get:getDoc,set:setDoc,update:updateDoc,delete:deleteDoc});
export const onSnapshot=(r,f)=>{let last;const go=()=>{const s=r.path?snapDoc(r.path):run(r),k=JSON.stringify(r.path?S.get(r.path):s.docs.map(d=>[d.id,d.data()]));if(k===last)return;last=k;f(s)};subs.add(go);setTimeout(go,0);return()=>subs.delete(go)};`;
const auth = `export const getAuth=()=>({}),onAuthStateChanged=(a,f)=>setTimeout(()=>f({uid:'t1',isAnonymous:false,emailVerified:true,email:'t@example.invalid',getIdToken:async()=>''}),0);
export const signInAnonymously=0,signInWithEmailAndPassword=0,signOut=0,createUserWithEmailAndPassword=0,sendEmailVerification=0,sendPasswordResetEmail=0;`;
function year() {
  const db = {'teachers/t1': {enabled: true}, 'groups/ABCDEF': {name: '合成 1組', ownerUid: 't1', enabled: true, epoch: 'e', active: true, phase: 0, poll: '', session: 's139', problem: 9, problemName: '問題 9', postDone: false, lessonTitle: '授業139'}, 'codes/ABCDEF': {name: '合成 1組', enabled: true, epoch: 'e', ownerUid: 't1'}, 'groups/ABCDEF/polls/__seating': {seating: {}}};
  for (let m = 0; m < PUPILS; m++) db['groups/ABCDEF/members/m' + m] = {number: String(1001 + m), name: 'P' + m, approved: true, epoch: 'e'};
  for (let l = 0; l < LESSONS; l++) {
    const at = new Date(Date.UTC(2026, 3, 6) + l * 1.6 * 864e5), base = 'groups/ABCDEF/polls/', lessonDate = at.toLocaleDateString('sv-SE', {timeZone: 'Asia/Tokyo'});
    db[base + 'attendance_s' + l] = {session: 's' + l, attendanceRecord: true, absentIds: ['m3'], people: [], lessonDate, lessonTitle: '授業' + l, date: new Date(+at + 9e5).toISOString()};
    for (let p = 1; p <= 3; p++) for (const phase of [1, 3]) {
      const id = base + `p${l}-${p}-${phase}`; db[id] = {session: 's' + l, problem: p, problemName: '問題 ' + p, lessonTitle: '授業' + l, lessonDate, phase, epoch: 'e', seatSnapshot: null, date: new Date(+at + p * 6e4 + phase * 1e4).toISOString()};
      for (let m = 0; m < PUPILS; m++) db[id + '/answers/m' + m] = {answer: m < (l * 5 + p * 3 + phase) % 40 ? 0 : 1 + m % 2, problem: p, phase, session: 's' + l, epoch: 'e'};
    }
  }
  return db;
}
(async () => {
  const browser = await chromium.launch({channel: process.env.PW_CHANNEL || undefined}), data = year();
  async function open(file, mode, ready) {
    const page = await browser.newPage({timezoneId: 'Asia/Tokyo', locale: 'ja-JP'}), errors = []; page.on('pageerror', e => errors.push(e.message)); page.on('dialog', d => d.accept(d.type() === 'prompt' ? '新しい名前' : undefined));
    await page.route('**/*', r => { const u = r.request().url(); const js = body => r.fulfill({contentType: 'text/javascript', body});
      if (u === 'https://app.test/') return r.fulfill({contentType: 'text/html; charset=utf-8', body: fs.readFileSync(file)});
      if (u.endsWith('firebase-app.js')) return js('export const initializeApp=()=>({})'); if (u.endsWith('firebase-auth.js')) return js(auth); if (u.endsWith('firebase-firestore.js')) return js(mock);
      return u.startsWith('data:') ? r.continue() : r.abort(); });
    await page.addInitScript(d => { window.__db = new Map(Object.entries(d)); }, data);
    await page.goto('https://app.test/'); await page.locator(`[data-act=${mode}]`).click(); await page.locator('[data-act="open:ABCDEF"]').first().click(); await page.locator(`[data-act="${ready}"]`).first().waitFor();
    const act = async a => { await page.evaluate(() => { __reads.docs = 0; __reads.max = 0; }); await page.locator(`[data-act="${a}"]`).first().evaluate(b => b.click()); await page.waitForTimeout(500); assert.equal(await page.locator('#error').textContent(), ''); return page.evaluate(() => __reads.docs); };
    return {page, act, errors, shown: () => page.evaluate(() => [...document.querySelectorAll('.historypair')].map(e => e.innerText).join('\n')), tabs: () => page.locator('.histentry b').allInnerTexts()};
  }
  const t = await open(HOME, 'teachmode', 'phase:1'), cost = {};
  cost['問題演習を始める'] = await t.act('phase:1'); assert.ok(cost['問題演習を始める'] < 20);
  assert.equal(await t.page.evaluate(() => [...__db.values()].filter(v => v.date && v.session === 's139' && v.problem === 9 && v.phase === 1).length), 1);
  await t.act('phase:0'); await t.act('phase:1'); assert.equal(await t.page.evaluate(() => [...__db.values()].filter(v => v.date && v.session === 's139' && v.problem === 9 && v.phase === 1).length), 1, 'the same poll is opened again');
  await t.act('phase:0'); cost['問題名の変更'] = await t.act('problemrename'); assert.ok(cost['問題名の変更'] < 20);
  const a = await open(HOME, 'reflectmode', 'history');
  cost['出欠一覧'] = await a.act('attendanceLoad'); assert.ok(cost['出欠一覧'] <= LESSONS + 5);
  cost['授業履歴を開く'] = await a.act('history'); assert.ok(cost['授業履歴を開く'] < 350); const first = await a.shown(); assert.deepEqual((await a.tabs()).slice(0, 2), ['授業139', '授業138']); assert.match(first, /回答 39人/);
  cost['前の授業を1つ開く'] = await a.act('histselect:1'); assert.ok(cost['前の授業を1つ開く'] < 260); const second = await a.shown(); assert.notEqual(second, first); assert.equal(await a.act('histselect:0'), 0, 'an opened lesson is kept');
  // every lesson can be reached
  const seen = new Set(await a.tabs()); for (let i = 0; i < 40; i++) { await a.act('histnext'); for (const t of await a.tabs()) seen.add(t); } assert.equal(seen.size, LESSONS); assert.match(await a.page.locator('.historypager').innerText(), /全140件/);
  // a day long ago, directly
  const b = await open(HOME, 'reflectmode', 'history'); await b.act('history'); const day = data['groups/ABCDEF/polls/attendance_s5'].lessonDate; await b.page.fill('#histDate', day); await b.page.waitForTimeout(400);
  assert.ok((await b.tabs()).includes('授業5')); await b.page.locator('.histentry button', {hasText: '授業5'}).first().click(); await b.page.waitForTimeout(400); const old = await b.shown(); assert.match(old, /回答 39人/);
  await b.act('histclear'); assert.deepEqual((await b.tabs()).slice(0, 2), ['授業139', '授業138']); assert.ok(!(await b.page.evaluate(() => [...document.querySelectorAll('.histentry b')].some(e => e.innerText === '授業5'))));
  // rename and delete reach the whole lesson, and only that one
  await b.act('histtitle'); assert.equal(await b.page.evaluate(() => [...__db.values()].filter(v => v.lessonTitle === '新しい名前' && v.phase && v.session).length >= 6), true);
  const before = await b.page.evaluate(() => __db.size); await b.act('histdelete:1'); assert.equal(before - await b.page.evaluate(() => __db.size), 7 + 6 * PUPILS);
  assert.deepEqual([...t.errors, ...a.errors, ...b.errors], []);
  if (process.argv[2]) {   // the version before: the same lesson must look the same
    const u = await open(process.argv[2], 'teachmode', 'phase:1'), c = {'問題演習を始める': await u.act('phase:1')}; await u.act('phase:0'); c['問題名の変更'] = await u.act('problemrename');
    const o = await open(process.argv[2], 'reflectmode', 'history'); c['出欠一覧'] = await o.act('attendanceLoad'); c['授業履歴を開く'] = await o.act('history');
    assert.equal(await o.shown(), first); c['前の授業を1つ開く'] = await o.act('histselect:1'); assert.equal(await o.shown(), second); console.log('以前', JSON.stringify(c));
  }
  console.log('今回', JSON.stringify(cost)); console.log('PASS'); await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
