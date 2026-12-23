// The screen now asks Firestore for part of `polls` where it used to ask for all of it. The production rules are not in this repository, so
// this checks the property itself on the Firestore emulator: under every rule set that lets the previous screen work, the new requests are
// accepted too and return the same records; whoever could not read before still cannot. All data is invented; production is never contacted.
//   npm i --no-save firebase@11 @firebase/rules-unit-testing@4 && npx firebase-tools@14 emulators:exec --only firestore --project demo-cr 'node tests/rules-compat.test.cjs'
const {initializeTestEnvironment} = require('@firebase/rules-unit-testing'), assert = require('assert/strict'), fs = require('fs'), path = require('path');
const {collection, doc, getDocs, query, where, orderBy, limit, startAfter, setDoc} = require('firebase/firestore');
const page = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
for (const s of ["query(col('polls'),where('session','==',session))", "query(col('polls'),where('attendanceRecord','==',true))", "query(col('polls'),orderBy('date','desc'),...(histCursor?[startAfter(histCursor)]:[]),limit(HIST_PAGE))",
  "query(col('polls'),where('lessonDate','==',day))", "query(col('polls'),where('date','>=',from.toISOString()),where('date','<',to.toISOString()))", "query(collection(gr,'polls'),where('session','==',session))"]) assert.ok(page.includes(s), 'the page asks differently now: ' + s);
const wrap = polls => `rules_version='2'; service cloud.firestore { match /databases/{d}/documents {
  function teacher(){ return request.auth!=null && get(/databases/$(d)/documents/teachers/$(request.auth.uid)).data.enabled==true; }
  function owner(g){ return request.auth!=null && get(/databases/$(d)/documents/groups/$(g)).data.ownerUid==request.auth.uid; }
  function member(g){ return request.auth!=null && exists(/databases/$(d)/documents/groups/$(g)/members/$(request.auth.uid)); }
  match /groups/{g}/polls/{p} { ${polls} } } }`;
const RULES = {
  'signed in': 'allow read: if request.auth!=null;', 'teachers': 'allow read: if teacher();', 'owner': 'allow read: if owner(g);', 'teacher and owner': 'allow read: if teacher() && owner(g);',
  'pupils get one, owner lists': 'allow get: if member(g) || owner(g); allow list: if owner(g);', 'pupils see the open epoch, owner sees all': "allow read: if owner(g) || (member(g) && resource.data.epoch=='e2');",
  // these stop the previous screen as well, so production cannot be like this while the app works
  'at most 100 at a time': 'allow read: if owner(g) && request.query.limit<=100;', 'only by epoch': "allow read: if resource.data.epoch=='e2';", 'closed': 'allow read: if false;'};
const recs = {__seating: {seating: {}}};
for (let l = 0; l < 30; l++) { const day = new Date(Date.UTC(2026, 3, 6 + l * 3, 1)), lessonDate = day.toISOString().slice(0, 10), epoch = l < 15 ? 'e1' : 'e2';
  recs['attendance_s' + l] = {session: 's' + l, attendanceRecord: true, absentIds: [], lessonDate, date: day.toISOString(), epoch};
  for (let p = 1; p <= 4; p++) recs[`p${l}-${p}`] = {session: 's' + l, problem: p, phase: 1, lessonDate, date: new Date(+day + p * 6e4).toISOString(), epoch}; }
const ids = s => s.docs.map(d => d.id).sort(), pick = (all, f) => all.docs.filter(d => f(d.data())).map(d => d.id).sort(), tryIt = async f => { try { return await f(); } catch (e) { if (e.code !== 'permission-denied') throw e; return null; } };
(async () => {
  let ok = 0, both = 0;
  for (const [name, r] of Object.entries(RULES)) {
    const env = await initializeTestEnvironment({projectId: 'demo-cr', firestore: {rules: wrap(r)}}); await env.clearFirestore();
    await env.withSecurityRulesDisabled(async c => { const db = c.firestore(); await setDoc(doc(db, 'teachers/t1'), {enabled: true}); await setDoc(doc(db, 'teachers/t2'), {enabled: true}); await setDoc(doc(db, 'groups/G'), {ownerUid: 't1'}); await setDoc(doc(db, 'groups/G/members/m1'), {number: '1001'});
      await Promise.all(Object.entries(recs).map(([k, v]) => setDoc(doc(db, 'groups/G/polls/' + k), v))); });
    for (const who of ['t1', 't2', 'm1', null]) {
      const db = (who ? env.authenticatedContext(who) : env.unauthenticatedContext()).firestore(), polls = collection(db, 'groups/G/polls'), all = await tryIt(() => getDocs(polls)), from = '2026-05-06T00:00:00.000Z', to = '2026-05-07T00:00:00.000Z';
      const asks = {session: [query(polls, where('session', '==', 's7')), d => d.session === 's7'], attendance: [query(polls, where('attendanceRecord', '==', true)), d => d.attendanceRecord], lessonDate: [query(polls, where('lessonDate', '==', '2026-05-06')), d => d.lessonDate === '2026-05-06'], day: [query(polls, where('date', '>=', from), where('date', '<', to)), d => d.date >= from && d.date < to]};
      for (const [k, [q, f]] of Object.entries(asks)) { const got = await tryIt(() => getDocs(q)); if (all) { assert.ok(got, `${name}/${who}/${k}: refused`); assert.deepEqual(ids(got), pick(all, f)); assert.ok(got.size || !all.size); ok++; } else if (!got) both++; }
      if (all) { const seen = []; let cur = null; for (;;) { const s = await getDocs(query(polls, orderBy('date', 'desc'), ...(cur ? [startAfter(cur)] : []), limit(60))); seen.push(...s.docs.map(d => d.id)); cur = s.docs.at(-1) || cur; if (s.size < 60) break; } assert.deepEqual([...seen].sort(), pick(all, d => d.date)); assert.equal(new Set(seen).size, 150); ok++; }
    }
    await env.cleanup();
  }
  assert.ok(ok >= 40 && both >= 40); console.log(`PASS ${ok} requests accepted with the same records, ${both} refused as before, ${Object.keys(RULES).length} rule sets`); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
