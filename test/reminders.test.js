import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { parse, stamp, local, nextTime } from "../lib/reminder.js";
import { setup, digest, deliver, change } from "../lib/store.js";
import { webhook, respond } from "../api/line.js";
import { runCalendar } from "../lib/calendar.js";
import { web } from "../api/reminders.js";
test("Thai clock, rollovers and recurrence", () => {
  const now = stamp("2026-12-31T23:55");
  assert.equal(
    local(parse("เตือนส่ง Lab พรุ่งนี้ 16:00", now).at),
    "2027-01-01T16:00",
  );
  assert.equal(parse("ทุกวัน 2 ทุ่ม เตือนอ่านหนังสือ", now).title, "อ่านหนังสือ");
  assert.equal(
    local(parse("ทุกวันที่ 25 เวลา 09:00 จ่ายค่าหอ", now).at),
    "2027-01-25T09:00",
  );
  assert.equal(parse("เตือนวันนี้ 26:00", now), undefined);
  assert.equal(
    local(nextTime(stamp("2027-01-31T20:00"), "monthly", 31, now)),
    "2027-02-28T20:00",
  );
  assert.equal(
    local(nextTime(stamp("2027-02-28T20:00"), "monthly", 31, now)),
    "2027-03-31T20:00",
  );
});
test("session, pair, signed webhook, isolation, queue and retries", async (t) => {
  process.env.LINE_CHANNEL_SECRET = "test";
  process.env.LINE_CHANNEL_ACCESS_TOKEN = "test";
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(await readFile("schema.sql", "utf8"));
  const sql = (s, ...args) =>
    db
      .query(
        s.reduce((a, x, i) => a + "$" + i + x),
        args,
      )
      .then((r) => r.rows);
  sql.transaction = (qs) => Promise.all(qs);
  await setup(sql);
  const owner = randomUUID();
  await sql`INSERT INTO dayflow_private(id,secret,confirmed,session_hash,session_until) VALUES(${owner},'x',true,${digest("test")},now()+interval '1 hour')`;
  const headers = {
    origin: "https://localhost",
    "content-type": "application/json",
    cookie: "df_space=" + owner + "; df_session=test",
  };
  const call = async (body) =>
    (
      await web(
        new Request("https://localhost/api/reminders", {
          headers,
          ...(body ? { method: "POST", body: JSON.stringify(body) } : {}),
        }),
        sql,
      )
    ).json();
  const first = await call({ op: "pair" });
  const event = (text) => ({
    type: "message",
    webhookEventId: randomUUID(),
    replyToken: "abc",
    timestamp: Date.now(),
    source: { type: "user", userId: "U" },
    message: { type: "text", text },
  });
  assert.match(first.pin,/^[0-9]{8}$/);
  await respond(sql,{...event(first.pin), source:{type:"group",userId:"U",groupId:"G"}});
  assert.equal((await call()).linked,false);
  await sql`UPDATE df_links SET expires=now()-interval '1 minute'`;
  await respond(sql,event(first.pin));
  assert.equal((await call()).linked,false);
  const {pin}=await call({op:"pair"});
  for(let n=0;n<6;n++) await respond(sql,{...event("00000000"),source:{type:"user",userId:"other"}});
  await respond(sql,{...event(pin),source:{type:"user",userId:"other"}});
  assert.equal((await call()).linked,false);
  const body = JSON.stringify({ events: [event(pin)] });
  const send = (sig) =>
    new Request("https://localhost/api/line", {
      method: "POST",
      headers: { "x-line-signature": sig },
      body,
    });
  const synced=[];
  let replies = 0;
  const sig = createHmac("sha256", "test").update(body).digest("base64");
  assert.equal((await webhook(send("bad"), () => sql)).status, 401);
  for (let i = 0; i < 2; i++)
    await webhook(
      send(sig),
      () => sql,
      async () => replies++,
      async id=>synced.push(id),
    );
  assert.equal(replies, 1);
  assert.deepEqual(synced,[owner]);
  assert.equal((await call()).linked, true);
  const [bound]=await sql`SELECT owner,uid,pin,expires FROM df_links`;
  assert.deepEqual(bound,{owner,uid:"U",pin:null,expires:null});
  const [card] = await respond(sql, event("เตือนส่ง Lab พรุ่งนี้ 16:00"));
  const action = card.contents.footer.contents[0].action;
  const jobs = [],
    queue = async (id, rev, at) => jobs.push({ id, rev, at });
  const confirm = { ...event(""), type: "postback", postback: action };
  const group = { type: "group", userId: "U", groupId: "G" };
  await respond(sql, { ...confirm, source: group }, queue);
  assert.equal(jobs.length, 0);
  await respond(sql, confirm, queue);
  await respond(sql, confirm, queue);
  assert.equal(jobs.length, 1);
  const summary = async (source) =>
    JSON.stringify(await respond(sql, { ...event("พรุ่งนี้มีอะไรบ้าง"), source }));
  assert.match(await summary(confirm.source), /ส่ง Lab/);
  assert.doesNotMatch(await summary(group), /ส่ง Lab/);
  const r = (await call()).rows[0];
  await change(sql, owner, null, r.id, r.rev, "later", null, queue);
  const pushes = [];
  const push = async (...args) => pushes.push(args);
  await deliver(sql, jobs[0], queue, push);
  assert.equal(pushes.length, 0);
  await sql`UPDATE df_alerts SET at=${Date.now() - 500} WHERE id=${r.id}`;
  await deliver(sql, jobs[1], queue, push);
  await deliver(sql, jobs[1], queue, push);
  assert.equal(pushes.length, 1);
  assert.equal(pushes[0][1].to, "U");
  assert.equal((await call()).rows[0].state, "sent");
  const [g] = await respond(sql, {
    ...event("เตือนกลุ่มทุกวัน 20:00 ประชุม"),
    source: group,
  });
  await respond(
    sql,
    {
      ...confirm,
      source: group,
      postback: g.contents.footer.contents[0].action,
    },
    queue,
  );
  const job = jobs[2];
  await sql`UPDATE df_alerts SET at=${Date.now() - 500} WHERE id=${job.id}`;
  await deliver(sql, job, queue, push);
  assert.equal(pushes[1][1].to, "G");
  assert.equal(jobs.length, 4);
  const now=stamp('2027-01-10T08:00');
  const shared=randomUUID(), imported=randomUUID();
  for (const [id,title] of [[shared,'กลุ่มเรียน'],[imported,'สำเนา']])
    await sql`INSERT INTO dayflow_items(id,title,course,kind,date,time,details,author_key)
    VALUES(${id},${title},'CP','task','2027-01-10','09:00','','a')`;
  const data={tasks:[
    {id:'a',title:'ส่วนตัวหนึ่ง',due:'2027-01-10T09:00'},
    {id:'b',title:'ส่งแล้ว',status:'submitted',due:'2027-01-10T09:00'},
    {id:'c',title:'สำเนาของฉัน',sharedId:imported,due:'2027-01-10T09:00'}
  ],events:[{id:'d',title:'นัดต่อไป',date:'2027-01-10',time:'10:00'}]};
  await sql`UPDATE dayflow_private SET data=${JSON.stringify(data)}::jsonb WHERE id=${owner}`;
  const wakes=[],direct=[];
  const run=at=>runCalendar(sql,owner,async (...args)=>wakes.push(args),async (...args)=>direct.push(args),at);
  await run(now);
  await run(now);
  assert.equal(direct.length,1);
  assert.equal(direct[0][1].to,'U');
  assert.match(direct[0][2],/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-8[a-f0-9]{3}-[a-f0-9]{12}$/);
  const alert=direct[0][1].messages[0].altText;
  assert.match(alert,/ส่วนรวม · กลุ่มเรียน/);
  assert.match(alert,/ส่วนตัว · ส่วนตัวหนึ่ง/);
  assert.match(alert,/ส่วนตัว · สำเนาของฉัน/);
  assert.doesNotMatch(alert,/ส่งแล้ว|ส่วนรวม · สำเนา|นัดต่อไป/);
  assert.deepEqual(wakes,[[owner,3600]]);
  await run(now+3600000);
  assert.equal(direct.length,2);
  assert.match(direct[1][1].messages[0].altText,/นัดต่อไป/);
  await call({ op: "unlink" });
  await run(now);
  assert.equal(direct.length,2);
  assert.equal((await call()).linked, false);
  assert.equal((await call()).rows.length, 1);
});
