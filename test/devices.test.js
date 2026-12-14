import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {authenticator} from 'otplib';
import {privateApi} from '../api/private.js';
import {web} from '../api/reminders.js';
import {digest} from '../lib/store.js';

test('legacy browser, phone and desktop have independent sessions, lock, expiry and shared data',async t=>{
  const db=new PGlite();
  t.after(()=>db.close());
  await db.exec(await readFile('schema.sql','utf8'));
  const sql=(s,...args)=>db.query(s.reduce((a,x,i)=>a+'$'+i+x),args).then(r=>r.rows);
  sql.transaction=queries=>Promise.all(queries);
  const id=randomUUID(),secret=authenticator.generateSecret(),old='a'.repeat(64);
  await sql`INSERT INTO dayflow_private(id,secret,confirmed,session_hash,session_until)
    VALUES(${id},${secret},true,${digest(old)},now()+interval '1 day')`;
  const request=(session,body,owner=id)=>new Request('https://test.local/api/private',{
    method:body?'POST':'GET',headers:{origin:'https://test.local','content-type':'application/json',
      cookie:'df_space='+owner+'; df_session='+session},body:JSON.stringify(body)});
  const call=(session,body,owner)=>privateApi(request(session,body,owner),sql);
  const read=async token=>(await call(token)).json();
  const login=async code=>{
    const response=await call('',{action:'verify',code});
    assert.equal(response.status,200);
    return response.headers.get('set-cookie').match(/df_session=([a-f0-9]{64})/)[1];
  };
  assert.equal((await read(old)).signedIn,true);
  const first=authenticator.generate(secret);
  const phone=await login(first);
  assert.equal((await call('',{action:'verify',code:first})).status,401);
  const desktop=await login(authenticator.clone({epoch:Date.now()+30000}).generate(secret));
  assert.notEqual(phone,desktop);
  for(const token of [old,phone,desktop]){
    assert.equal((await read(token)).signedIn,true);
    assert.equal((await web(request(token),sql)).status,200);
  }
  const [row]=await sql`SELECT count(*)::int AS n FROM dayflow_sessions WHERE expires_at>now()+interval '179 days'`;
  assert.equal(row.n,2);
  const revision=(await read(desktop)).revision;
  const data={tasks:[],notes:[{title:'one'}],events:[]};
  const saved=await call(phone,{action:'save',data,revision});
  assert.equal(saved.status,200);
  assert.equal((await saved.json()).revision,(await read(desktop)).revision);
  assert.equal((await call(desktop,{action:'save',data:{...data,notes:[]},revision})).status,409);
  assert.deepEqual((await read(desktop)).data,data);
  assert.equal((await call(phone,{action:'lock'})).status,200);
  assert.equal((await read(phone)).signedIn,false);
  assert.equal((await web(request(phone),sql)).status,401);
  assert.equal((await read(old)).signedIn,true);
  assert.equal((await read(desktop)).signedIn,true);
  assert.equal((await web(request(desktop),sql)).status,200);
  assert.equal((await call(desktop,undefined,randomUUID())).status,200);
  assert.equal((await (await call(desktop,undefined,randomUUID())).json()).signedIn,false);
  await sql`UPDATE dayflow_sessions SET expires_at=now()-interval '1 day' WHERE token_hash=${digest(old)}`;
  assert.equal((await read(old)).signedIn,false);
  assert.equal((await read(desktop)).signedIn,true);
});
