import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { respond } from '../api/line.js';
import { setup } from '../lib/store.js';
import { stamp } from '../lib/reminder.js';
import { normalizeDate } from '../lib/public-message.js';

test('Thai exam, time prompt, private confirmation and single public insert',async t=>{
  const db = new PGlite();
  t.after(()=>db.close());
  await db.exec(await readFile('schema.sql','utf8'));
  const sql=(s,...args)=>db.query(s.reduce((a,x,i)=>a+'$'+i+x),args).then(r=>r.rows);
  sql.transaction=qs=>Promise.all(qs);
  await setup(sql);
  for(const uid of ['one','two']){
    const id=randomUUID();
    await sql`INSERT INTO dayflow_private(id,secret) VALUES(${id},'test')`;
    await sql`INSERT INTO df_links(owner,uid) VALUES(${id},${uid})`;
  }
  const timestamp=stamp('2026-12-13T22:28');
  t.mock.method(Date,'now',()=>timestamp);
  let calls=0;
  const send=async(message,uid='one')=>(await respond(sql,{
    timestamp,source:{type:'user',userId:uid},
    ...(typeof message==='string'?{type:'message',message:{type:'text',text:message}}:{type:'postback',postback:message})
  },undefined,async owner=>{assert.equal(owner,null);calls++}))[0];
  const command='เตือน ศุกร์ที่ 18 สอบ LAB OOP ลงตารางสาธารณะ';
  assert.equal(normalizeDate('ศุกร์ที่ 19',timestamp),null);
  assert.equal(normalizeDate('วันศุกร์ที่ 1',stamp('2026-12-31T22:00')),'2027-01-01');
  const pending=await send(command);
  assert.match(pending.altText,/สอบ LAB OOP.*18.*เริ่มกี่โมง/);
  const pick=pending.contents.footer.contents[0].action;
  assert.equal(pick.mode,'time');
  const timed=await send('08:30');
  assert.match(timed.altText,/08:30/);
  const publish=timed.contents.footer.contents[0].action;
  await send(publish,'two');
  await send({...pick,params:{time:'09:00'}});
  assert.equal((await sql`SELECT * FROM dayflow_items`).length,0);
  assert.match((await send(publish)).altText,/ลงส่วนรวมแล้ว/);
  await send(publish);
  const next=await send(command);
  const edited=await send({...next.contents.footer.contents[0].action,params:{time:'09:15'}});
  assert.match(edited.altText,/09:15/);
  await send('ยกเลิก');
  await send(edited.contents.footer.contents[0].action);
  const again=await send(command+' 08:30');
  await send(again.contents.footer.contents[0].action);
  assert.deepEqual(await sql`SELECT title,kind,date::text,time,course FROM dayflow_items`,[
    {title:'สอบ LAB OOP',kind:'exam',date:'2026-12-18',time:'08:30',course:'OOP'}
  ]);
  assert.equal(calls,1);
});
