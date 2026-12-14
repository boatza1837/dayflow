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
test('private linked auto-add, duplicate suppression and stale web save',async t=>{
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
  assert.match((await send())[0].altText,/เพิ่มแล้ว 4/);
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
  await send('ToDo A, B');
  assert.equal((await read()).notes[0].title,'note');
  assert.equal((await read()).tasks.length,5);
  assert.equal((await sql`SELECT * FROM dayflow_items`).length,0);
});
