import { randomUUID } from 'node:crypto';
import { waitUntil } from '@vercel/functions';
import { local, stamp, parse, flex, when } from './reminder.js';
import { digest } from './store.js';
import { notify } from './notify.js';

const weekdays = ['อาทิตย์','จันทร์','อังคาร','พุธ','พฤหัสบดี','ศุกร์','เสาร์'];
const dateWord = /(?:วัน)?(อาทิตย์|จันทร์|อังคาร|พุธ|พฤหัสบดี|ศุกร์|เสาร์)\s*ที่\s*(\d{1,2})(?![\d/])/;
const shared = /(?:ลง|ใส่|เพิ่ม(?:ใน)?|ส่ง(?:ไป)?)(?:ใน)?\s*(?:ตาราง|ปฏิทิน)?\s*(?:สาธารณะ|ส่วนรวม)/;
const timeOnly = /^(?:เวลา\s*)?(\d{1,2})[:.](\d{2})(?:\s*น\.?)?$/;
const origin = 'https://dayflow-blue.vercel.app';

export function normalizeDate(text, now = Date.now()) {
  const match = text.match(dateWord);
  if (!match) return text;
  const today = local(now).slice(0,10);
  const n = Number(match[2]);
  const month = Number(today.slice(5,7)) - 1 + (n < Number(today.slice(8)) ? 1 : 0);
  const date = new Date(Date.UTC(Number(today.slice(0,4)),month,n));
  if (date.getUTCDate() !== n || weekdays[date.getUTCDay()] !== match[1]) return null;
  return text.replace(match[0],date.toISOString().slice(0,10));
}

const info = title => flex('ปฏิทินส่วนรวม', title);
function preview(r) {
  const action = (label, op, options={}) => ({
    type:'button',height:'sm',style:op==='publish'?'primary':'link',color:'#397228',
    action:{label,type:'postback',data:'shared:'+op+':'+r.rev,...options}
  });
  const time = action(r.time?'เปลี่ยนเวลา':'เลือกเวลา','time',{type:'datetimepicker',mode:'time'});
  const cancel = action('ยกเลิก','cancel');
  const date = new Date(r.day).toLocaleDateString('th-TH',{weekday:'long',day:'numeric',month:'long',year:'numeric',timeZone:'Asia/Bangkok'});
  return flex('ร่าง · ปฏิทินส่วนรวม',r.title,[
    date + (r.time?' · '+r.time+' น.':''),
    r.time ? 'ทุกคนจะเห็นรายการนี้เมื่อคุณยืนยัน' : 'เริ่มกี่โมง? เลือกเวลาหรือพิมพ์ตอบ เช่น 08:30',
    'เวลาไทย · ยังไม่เผยแพร่'
  ],r.time?[action('ยืนยันลงส่วนรวม','publish'),time,cancel]:[time,cancel]);
}

export async function publicMessage(sql,owner,group,text,event,sync) {
  const post = event.postback?.data || '';
  const command = shared.test(text);
  const clock = text.match(timeOnly);
  if (!command && !post.startsWith('shared:') && !clock && text!=='ยกเลิก') return;
  if (group) return command ? info('ส่งคำสั่งลงส่วนรวมในแชตส่วนตัวกับ Dayflow') : undefined;
  await sql`CREATE TABLE IF NOT EXISTS df_public_draft (
    owner uuid PRIMARY KEY REFERENCES dayflow_private(id) ON DELETE CASCADE,
    actor text NOT NULL,rev uuid NOT NULL,title text NOT NULL,day text NOT NULL,
    time text,expires timestamptz NOT NULL)`;
  const actor = digest('shared:'+event.source.userId);
  const now = event.timestamp || Date.now();
  const stale = () => info('ร่างหมดอายุหรือใช้ไปแล้ว กรุณาใช้การ์ดล่าสุด');
  if (command) {
    const normalized = normalizeDate(text.replace(shared,'').trim().replace(/^ตั้งเตือน/,'เตือน'),now);
    if (!normalized) return info('วันกับวันที่ไม่ตรงกัน กรุณาตรวจวันอีกครั้ง');
    if (/ส่วนตัว|ทุกวัน|ทุกเดือน|ทุกสัปดาห์|อีก\s*\d+\s*(นาที|ชั่วโมง)/.test(normalized) ||
        !/วันนี้|พรุ่งนี้|มะรืน|20\d\d-\d\d-\d\d|จันทร์|อังคาร|พุธ|พฤหัสบดี|ศุกร์|เสาร์|อาทิตย์/.test(normalized))
      return info('ระบุวันเดียว เช่น เตือนพรุ่งนี้ 10:00 สอบ LAB ลงตารางสาธารณะ');
    const timed = /\d\s*(?:[:.]\d|โมง|ทุ่ม|นาฬิกา)/.test(normalized);
    const item = parse(normalized+(timed?'':' 23:59'),now);
    if (!item || item.cycle!=='once' || item.title.length>140)
      return info('ตรวจชื่อ วัน และเวลาอีกครั้ง เช่น พรุ่งนี้ 09:00 สอบ LAB ลงตารางส่วนรวม');
    const [day,time] = local(item.at).split('T');
    const [r] = await sql`INSERT INTO df_public_draft(owner,actor,rev,title,day,time,expires)
      VALUES(${owner},${actor},${randomUUID()},${item.title},${day},${timed?time:null},now()+interval '15 minutes')
      ON CONFLICT(owner) DO UPDATE SET actor=excluded.actor,rev=excluded.rev,title=excluded.title,
      day=excluded.day,time=excluded.time,expires=excluded.expires RETURNING *`;
    return preview(r);
  }

  const [r] = await sql`SELECT * FROM df_public_draft WHERE owner=${owner} AND actor=${actor} AND expires>now()`;
  if (!r) return post ? stale() : undefined;
  const [,op,rev] = post.split(':');
  if (post && rev!==r.rev) return stale();
  if (op==='cancel' || text==='ยกเลิก') {
    const removed=await sql`DELETE FROM df_public_draft WHERE owner=${owner} AND rev=${r.rev} RETURNING rev`;
    return removed.length ? info('ยกเลิกร่างแล้ว') : stale();
  }
  if (op==='time' || clock) {
    const time = clock ? clock[1].padStart(2,'0')+':'+clock[2] : event.postback.params?.time;
    if (stamp(r.day+'T'+time)<=Date.now()) return info('กรุณาระบุเวลาในอนาคต เช่น 14:30');
    const [updated] = await sql`UPDATE df_public_draft SET time=${time},rev=${randomUUID()}
      WHERE owner=${owner} AND rev=${r.rev} RETURNING *`;
    return updated ? preview(updated) : stale();
  }
  if (op!=='publish'||!r.time||stamp(r.day+'T'+r.time)<=Date.now()) return stale();
  const kind = /สอบ|exam/i.test(r.title)?'exam':/ส่ง|การบ้าน/.test(r.title)?'task':'event';
  const course = r.title.match(/\b[A-Z]{2,20}\d{0,10}\b/g)?.filter(x=>x!=='LAB').pop() || 'ทั่วไป';
  const rows = await sql`WITH draft AS (
    DELETE FROM df_public_draft WHERE owner=${owner} AND rev=${r.rev} AND expires>now() RETURNING *
  ) INSERT INTO dayflow_items(id,title,course,kind,date,time,details,author_key)
    SELECT rev,title,${course},${kind},day::date,time,'',actor FROM draft
    WHERE (SELECT count(*) FROM dayflow_items WHERE author_key=${actor} AND created_at>now()-interval '10 minutes')<10
      AND NOT EXISTS(SELECT 1 FROM dayflow_items WHERE title=${r.title} AND date=${r.day}::date AND time=${r.time})
    ON CONFLICT DO NOTHING RETURNING id`;
  if (!rows.length) return info('ไม่ได้เพิ่มรายการ โปรดตรวจรายการซ้ำหรือรอสักครู่แล้วลองใหม่');
  waitUntil(sync(null).catch(()=>console.error('Shared queue failed')));
  waitUntil(notify(sql,{id:r.rev,title:r.title,course,date:r.day},origin).catch(()=>{}));
  return flex('ลงส่วนรวมแล้ว',r.title,[when(stamp(r.day+'T'+r.time))],[
    {type:'button',action:{type:'uri',label:'เปิดปฏิทิน',uri:origin+'/shared?date='+r.day}}
  ]);
}
