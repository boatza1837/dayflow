import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { respond } from '../api/line.js';
import { setup,digest } from '../lib/store.js';
import { privateApi } from '../api/private.js';
import { splitTodos } from '../lib/todos.js';
import { combine } from '../lib/calendar.js';

const command='เพิ่มส่วนตัว Todo list อ่านฟิสิกส์ อ่านอิง อ่านand do oop อ่านpython เอาไว้หลังสุด ไล่สีความจำเป็นตามที่เรียงให้';
test('Thai mixed-language todo list and order',()=>{
  assert.deepEqual(splitTodos(command),['อ่านฟิสิกส์','อ่านอิง','อ่านและทำ OOP','อ่าน Python']);
  assert.deepEqual(splitTodos('to-do list ซื้อของ เอาไว้หลังสุด, ทำงาน, อ่านไทย'),['ทำงาน','อ่านไทย','ซื้อของ']);
  assert.deepEqual(splitTodos('เพิ่ม Todo 1. A 2. B 3. C'),['A','B','C']);
  assert.equal(splitTodos('เตือนอ่านหนังสือพรุ่งนี้ 10:00'),null);
});
test('private priority prompts, duplicate suppression and stale web save',async t=>{
  const db=new PGlite();
  t.after(()=>db.close());
  await db.exec(await readFile('schema.sql','utf8'));
  const sql=(s,...args)=>db.query(s.reduce((a,x,i)=>a+'$'+i+x),args).then(r=>r.rows);
  sql.transaction=qs=>Promise.all(qs);
  await setup(sql);
  const id=randomUUID(), session='b'.repeat(64);
  await sql`INSERT INTO dayflow_private(id,secret,confirmed,session_hash,session_until) VALUES(${id},'x',true,${digest(session)},now()+interval '1 day')`;
  await sql`INSERT INTO df_links(owner,uid) VALUES(${id},'alice')`;
  const send=(text=command,source={type:'user',userId:'alice'})=>respond(sql,{type:'message',message:{type:'text',text},source});
  const read=async()=> (await sql`SELECT data FROM dayflow_private WHERE id=${id}`)[0].data;
  await send(command,{type:'user',userId:'bob'});
  await send(command,{type:'group',groupId:'g',userId:'alice'});
  await send('เพิ่ม todo ส่งงาน ลงส่วนรวม');
  assert.equal(await read(),null);
  const tap=async(card,label,userId='alice')=>{
    const action=card.contents.footer.contents.find(x=>x.action.label===label).action;
    return (await respond(sql,{type:'postback',postback:{data:action.data},source:{type:'user',userId}}))[0];
  };
  const prompt=(await send())[0];
  assert.match(prompt.altText,/แยกความสำคัญไหม/);
  await tap(prompt,'ไม่แยก · บันทึกเลย','bob');
  const first=await tap(prompt,'แยกทีละงาน');
  assert.match(first.altText,/งานที่ 1 จาก 4.*อ่านฟิสิกส์/);
  assert.match((await tap(prompt,'ไม่แยก · บันทึกเลย')).altText,/หมดอายุ/);
  const second=await tap(first,'ต่ำสุด');
  assert.match(second.altText,/งานที่ 2 จาก 4.*อ่านอิง/);
  assert.match((await tap(first,'สูง')).altText,/หมดอายุ/);
  const third=await tap(second,'สูงสุด');
  const fourth=await tap(third,'สูง');
  assert.equal(await read(),null);
  assert.match((await tap(fourth,'ปานกลาง')).altText,/เพิ่มแล้ว 4/);
  assert.match((await tap(fourth,'สูงสุด')).altText,/หมดอายุ/);
  assert.deepEqual((await read()).tasks.map(t=>t.title),['อ่านอิง','อ่านและทำ OOP','อ่าน Python','อ่านฟิสิกส์']);
  await send();
  const saved=await read();
  assert.deepEqual(saved.tasks.map(t=>t.level),[0,1,2,3]);
  assert.deepEqual(combine(saved,[]),[]);
  assert.match((await send('todo'))[0].altText,/เหลือ 4/);
  const save=deletedTask=>privateApi(new Request('https://dayflow.test/api/private',{method:'POST',
    headers:{origin:'https://dayflow.test','content-type':'application/json',cookie:'df_space='+id+'; df_session='+session},
    body:JSON.stringify({action:'save',deletedTask,data:{tasks:[],events:[],notes:[{title:'note'}]}})}),sql);
  assert.equal((await save()).status,200);
  assert.equal((await read()).tasks.length,4);
  await save(saved.tasks[1].id);
  assert.equal((await read()).tasks.length,3);
  const cancelled=await tap((await send('Todo A, B'))[0],'แยกทีละงาน');
  await tap(await tap(cancelled,'สูง'),'ยกเลิกลิสต์นี้');
  assert.equal((await read()).tasks.length,3);
  const low=(await send('ToDo A, B'))[0];
  assert.match((await tap(low,'ไม่แยก · บันทึกเลย')).altText,/เพิ่มแล้ว 2/);
  assert.deepEqual((await read()).tasks.slice(0,2).map(t=>t.level),[3,3]);
  assert.match((await tap(low,'ไม่แยก · บันทึกเลย')).altText,/หมดอายุ/);
  assert.equal((await read()).notes[0].title,'note');
  assert.equal((await read()).tasks.length,5);
  const web=async body=>{
    const response=await privateApi(new Request('https://dayflow.test/api/private',{method:'POST',
      headers:{origin:'https://dayflow.test','content-type':'application/json',cookie:'df_space='+id+'; df_session='+session},
      body:JSON.stringify(body)}),sql);
    return response.json();
  };
  const partial=await tap((await send('Todo C, D'))[0],'แยกทีละงาน');
  const last=await tap(partial,'สูง');
  const {drafts}=await web({action:'todoState'});
  assert.deepEqual(drafts[0].levels,[1]);
  const batch={action:'addTodos',rev:drafts[0].rev,items:[{title:'C',level:1},{title:'D',level:2}]};
  assert.equal((await web(batch)).count,2);
  assert.match((await tap(last,'สูง')).altText,/หมดอายุ/);
  assert.equal((await web({action:'todoState'})).drafts.length,0);
  assert.equal((await web({...batch,rev:null})).count,0);
  assert.equal((await web({action:'addTodos',items:[{title:'E',level:3}]})).count,1);
  assert.equal((await read()).tasks.length,8);
  assert.equal((await sql`SELECT * FROM dayflow_items`).length,0);
});
