import { todoMessage } from '../lib/todos.js';
import { publicMessage, normalizeDate } from '../lib/public-message.js';
import { loginHint } from '../lib/signin.js';
import { neon } from "@neondatabase/serverless";
import { createHmac, timingSafeEqual } from "node:crypto";
import { pinHash, digest, setup, draft, change, line, ready } from "../lib/store.js";
import { local, parse, stamp, card, flex, openWeb } from "../lib/reminder.js";
import { scheduleCalendar, calendarRows } from "../lib/calendar.js";
const notice = (t) => flex("แจ้งเตือน", t, [], [openWeb]);
const help = () =>
  flex(
    "เริ่มต้น",
    "ให้เตือนเรื่องอะไรดี",
    [
      "เตือนส่ง Lab พรุ่งนี้ 16:00",
      "ทุกวัน 2 ทุ่ม เตือนอ่านหนังสือ",
      "ทุกวันที่ 25 เวลา 09:00 จ่ายค่าหอ",
      "พรุ่งนี้มีอะไรบ้าง",
      "เพิ่มส่วนตัว Todo อ่านอังกฤษ อ่าน Python",
      "เตือนพรุ่งนี้ 10:00 สอบ LAB ลงตารางสาธารณะ",
    ],
    [openWeb],
  );
export async function respond(sql, e, queue, sync = scheduleCalendar) {
  const { userId: uid, groupId: group = null, type } = e.source;
  if (!uid || !["user", "group"].includes(type) || (type === "group" && !group))
    return [];
  const text = (e.message?.text || "").trim().replace(/^@\S+\s+/, "");
  if (e.type === "follow")
    return [notice("เปิด Dayflow แล้วขอรหัสเชื่อมในหน้าตั้งเตือน LINE")];
  if (e.type !== "postback" && e.message?.type !== "text") return [];
  if (
    group &&
    !(
      e.postback ||
      /^(เตือน|ตั้งเตือน|วันนี้|พรุ่งนี้|ทุกวัน|ทุกเดือน|ทุกสัปดาห์|อีก|ช่วยเหลือ|จันทร์|อังคาร|พุธ|พฤหัสบดี|ศุกร์|เสาร์|อาทิตย์)/.test(
        text,
      )
    )
  )
    return [];
  const [link] = await sql`SELECT owner FROM df_links WHERE uid=${uid}`;
  const pair = text.match(/^(?:เชื่อม\s*)?([0-9]{8})$/);
  if (!group && pair && link) return [notice("LINE นี้เชื่อมบัญชีอยู่แล้ว หากต้องการเปลี่ยน ให้ยกเลิกการเชื่อมต่อบนเว็บก่อน")];
  if (!group && pair && !link) {
    const attempts = await sql`INSERT INTO df_pair_limits(actor,started,tries)
      VALUES (${digest(uid)},now(),1) ON CONFLICT(actor) DO UPDATE SET
      tries=CASE WHEN df_pair_limits.started<now()-interval '5 minutes' THEN 1 ELSE df_pair_limits.tries+1 END,
      started=CASE WHEN df_pair_limits.started<now()-interval '5 minutes' THEN now() ELSE df_pair_limits.started END
      WHERE df_pair_limits.tries<5 OR df_pair_limits.started<now()-interval '5 minutes'
      RETURNING tries`;
    if (!attempts.length) return [notice("ลองหลายครั้งแล้ว กรุณารอ 5 นาทีแล้วขอรหัสใหม่")];
    const rows =
      await sql`UPDATE df_links SET uid=${uid},pin=null,expires=null WHERE pin=${pinHash(pair[1])} AND expires>now() AND uid IS NULL RETURNING owner`;
    if(rows.length) {
      try { await sync(rows[0].owner); }
      catch {
        await sql`UPDATE df_links SET uid=null WHERE owner=${rows[0].owner} AND uid=${uid}`;
        return [notice("ตั้งคิวเตือนไม่สำเร็จ กรุณาขอรหัสเชื่อมใหม่")];
      }
    }
    return rows.length
      ? [notice("เชื่อมแล้ว จะเตือนงานส่วนรวมและส่วนตัวในแชตนี้ล่วงหน้า 1 ชั่วโมง"), help()]
      : [notice("รหัสหมดอายุหรือไม่ถูกต้อง ขอใหม่บนเว็บได้เลย")];
  }
  const owner = link?.owner;
  if (e.postback?.data?.startsWith("todo:") && group) return [];
  if (!group && (!e.postback || e.postback.data.startsWith("todo:"))) {
    const todo = await todoMessage(sql,owner,uid,text,e.postback?.data);
    if (todo) return [todo];
  }
  if (!group && text === "เข้าสู่ระบบ") {
    if (!owner) return [notice("เชื่อม LINE ใน Dayflow ก่อน หรือเปิดหน้าตารางส่วนตัวแล้วใช้ Authenticator")];
    const uri = "https://dayflow-blue.vercel.app/personal#login=" + loginHint(owner);
    return [flex("ส่วนตัว", "เปิดตารางส่วนตัว", ["กรอกรหัส Authenticator 6 หลักบนเว็บ", "ลิงก์ใช้ได้ 5 นาที อย่าส่งต่อหรือส่งรหัสในแชต"],
      [{...openWeb, action:{type:"uri",label:"เข้าสู่ระบบ",uri}}])];
  }
  if (owner) {
    const reply = await publicMessage(sql, owner, group, text, e, sync);
    if (reply) return [reply];
  }
  if (e.postback && owner) {
    const [op, id, rev] = e.postback.data.split(":");
    if (![id, rev].every((x) => /^[a-f0-9-]{36}$/.test(x))) return [];
    const r = await change(
      sql,
      owner,
      group,
      id,
      rev,
      op,
      stamp(e.postback.params?.datetime),
      queue,
    );
    if (!r) return [notice("ตรวจเวลาและใช้การ์ดล่าสุดของคุณเท่านั้น")];
    if (["cancel", "done"].includes(op))
      return [notice(op === "done" ? "จบการเตือนแล้ว" : "ยกเลิกแล้ว")];
    return [
      card(
        r,
        r.state === "draft" ? "ตรวจสอบเวลา" : "ตั้งเตือนแล้ว",
        r.state === "draft",
      ),
    ];
  }
  if (
    (owner || group) &&
    /^(วันนี้|พรุ่งนี้).*(อะไร|มีบ้าง|ตาราง|งานบ้าง)|^(วันนี้|พรุ่งนี้)$/.test(text)
  ) {
    const day = text.startsWith("วันนี้") ? "วันนี้" : "พรุ่งนี้";
    const start = stamp(
      local(Date.now() + (day === "วันนี้" ? 0 : 86400000)).slice(0, 10) +
        "T00:00",
    );
    const rows =
      await sql`SELECT title,at FROM df_alerts WHERE group_id IS NOT DISTINCT FROM ${group} AND (group_id IS NOT NULL OR owner=${owner || null}) AND state IN ('waiting','sent','done') AND at>=${start} AND at<${start + 86400000} ORDER BY at LIMIT 11`;
    if (!group && owner) {
      const agenda=await calendarRows(sql,owner,start,start+86400000);
      for(const item of agenda?.rows || [])rows.push({at:item.at,title:item.scope+" · "+item.title});
      rows.sort((a,b)=>a.at-b.at);
    }
    const lines = rows
      .slice(0, 10)
      .map((r) => local(+r.at).slice(11) + "  ·  " + r.title);
    if (rows.length > 10) lines.push("ยังมีรายการอื่นอีก");
    return [
      flex(
        group ? "กลุ่มนี้" : "ส่วนตัว",
        day + (rows.length ? " · ตารางเตือน" : "ยังไม่มีรายการเตือน"),
        lines,
        [openWeb],
      ),
    ];
  }
  if (
    group &&
    /ส่วนตัว/.test(text) &&
    !/(ทั้งส่วนตัวและกลุ่ม|ทั้งกลุ่มและส่วนตัว)/.test(text)
  )
    return [notice("กรุณาตั้งเตือนส่วนตัวในแชตตรงกับ Dayflow")];
  if (!owner) return [notice("เชื่อมบัญชีในแชตส่วนตัวก่อนตั้งเตือน")];
  const both = group && /ทั้งส่วนตัวและกลุ่ม|ทั้งกลุ่มและส่วนตัว/.test(text);
  const normalized = normalizeDate(text, e.timestamp);
  if (!normalized) return [notice("วันกับวันที่ไม่ตรงกัน กรุณาตรวจวันที่แล้วระบุเวลาอีกครั้ง")];
  const data = parse(
    normalized.replace(/ทั้งส่วนตัวและกลุ่ม|ทั้งกลุ่มและส่วนตัว/, "").replace(/^ตั้งเตือน/, "เตือน"),
    e.timestamp,
  );
  if (!data) return [help()];
  const r = await draft(sql, owner, group, data);
  if (!r) return [notice("ตรวจเวลาและความยาวชื่อ หรือรอสักครู่แล้วลองใหม่")];
  const messages = [card(r, "ตรวจสอบก่อนตั้ง", true)];
  if (both) {
    const p = await draft(sql, owner, null, data);
    if (!p) return [...messages, notice("สร้างร่างส่วนตัวไม่สำเร็จ")];
    await line(
      "push",
      { to: uid, messages: [card(p, "ยืนยันส่วนตัว", true)] },
      p.rev,
    );
    messages.push(notice("ตรวจการ์ดส่วนตัวอีกใบในแชต Dayflow"));
  }
  return messages;
}
export async function webhook(req, connect, reply = line, sync = scheduleCalendar) {
  if (req.method !== "POST" || !ready())
    return new Response(null, { status: 403 });
  const bytes = Buffer.from(await req.arrayBuffer());
  const signature = Buffer.from(
    req.headers.get("x-line-signature") || "",
    "base64",
  );
  const expected = createHmac("sha256", process.env.LINE_CHANNEL_SECRET)
    .update(bytes)
    .digest();
  if (
    signature.length !== expected.length ||
    !timingSafeEqual(signature, expected)
  )
    return new Response(null, { status: 401 });
  const { events } = JSON.parse(bytes);
  if (!events.length) return Response.json({});
  const sql = connect();
  await setup(sql);
  for (const e of events) {
    if (!e.replyToken || !e.webhookEventId || e.mode === "standby") continue;
    const key = e.webhookEventId;
    const inserted =
      await sql`INSERT INTO df_hooks(event) VALUES(${key}) ON CONFLICT DO NOTHING RETURNING event`;
    if (!inserted.length) continue;
    let messages;
    try {
      messages = await respond(sql, e, undefined, sync);
    } catch (err) {
      await sql`DELETE FROM df_hooks WHERE event=${key}`;
      throw err;
    }
    if (messages.length)
      await reply("reply", { replyToken: e.replyToken, messages });
  }
  return Response.json({});
}
export default {
  fetch: (req) => webhook(req, () => neon(process.env.DATABASE_URL)),
};
