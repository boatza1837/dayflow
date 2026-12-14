import { ensureSessions, readAccount } from '../lib/sessions.js';
import { randomUUID, randomBytes, createHash } from 'node:crypto';
import { neon } from '@neondatabase/serverless';
import { authenticator } from 'otplib';
import { discover, readHint, uuid } from '../lib/signin.js';
import QRCode from 'qrcode';

import { waitUntil } from '@vercel/functions';
import { scheduleCalendar } from '../lib/calendar.js';

const SESSION_SECONDS = 180 * 24 * 60 * 60;
const hash = value => createHash('sha256').update(value).digest('hex');
const cookie = (key, value, age) =>
  key + '=' + value + '; Path=/; HttpOnly; SameSite=Strict; Secure; Max-Age=' + age;
const respond = (data, status = 200, cookies = []) => {
  const headers = new Headers({ 'Cache-Control': 'no-store' });
  for (const value of cookies) headers.append('Set-Cookie', value);
  return Response.json(data, { status, headers });
};

async function handler(request) {
  if (!process.env.DATABASE_URL) return respond({ error: 'ยังไม่ได้ตั้งค่าฐานข้อมูล' }, 503);
  return privateApi(request, neon(process.env.DATABASE_URL));
}

export async function privateApi(request, sql) {
  const cookies = Object.fromEntries((request.headers.get('cookie') || '').split(';').map(x => x.trim().split('=')));
  const id = uuid.test(cookies.df_space || '') ? cookies.df_space : null;
  const token = /^[\da-f]{64}$/i.test(cookies.df_session || '') ? hash(cookies.df_session) : '';
  try {
    const account = await readAccount(sql,id,token);
    const signedIn = Boolean(account?.authenticated);
    if (request.method === 'GET') return respond({ enrolled: Boolean(account?.confirmed), signedIn, ...(signedIn ? { data:account.data,revision:account.revision } : {}) });
    if (request.method !== 'POST' || request.headers.get('origin') !== new URL(request.url).origin ||
        !request.headers.get('content-type')?.startsWith('application/json')) return respond({ error: 'คำขอไม่ถูกต้อง' }, 403);
    const raw = await request.text();
    if (Buffer.byteLength(raw) > 250000) return respond({ error: 'ข้อมูลเกินขนาดที่บันทึกได้' }, 413);
    let body;
    try { body = JSON.parse(raw); } catch { return respond({ error: 'ข้อมูลไม่ถูกต้อง' }, 400); }

    if (body?.action === 'enroll') {
      const space = randomUUID();
      const secret = authenticator.generateSecret(20);
      const qr = await QRCode.toDataURL(authenticator.keyuri('Dayflow ' + space.slice(0,8), 'Dayflow', secret));
      await sql`INSERT INTO dayflow_private(id,secret) VALUES (${space},${secret})`;
      return respond({ qr, secret }, 200, [cookie('df_pending', space, 1800)]);
    }
    if (body?.action === 'verify' && typeof body.code === 'string' && /^\d{6}$/.test(body.code)) {
      const pending = body.setup === true;
      const epoch = Date.now();
      const lookup = !pending && body.discover === true;
      let space = pending ? cookies.df_pending : body.hint ? readHint(body.hint) : id;
      let pairStep;
      if (lookup) {
        const result = await discover(sql, request, body.previous, body.code, epoch);
        if (result.limited) return respond({error:'ลองหลายครั้งแล้ว กรุณารอ 5 นาที'},429);
        if (!result.id) return respond({error:'ยืนยันไม่ได้ โปรดใช้รหัสใหม่สองรอบติดกันจากบัญชีเดียวกัน'},401);
        space = result.id;
        pairStep = result.step;
      }
      if (!uuid.test(space || '')) return respond({ error:'ลิงก์หรือ QR หมดอายุ กรุณาเริ่มใหม่' }, 400);
      const [attempt] = await sql`UPDATE dayflow_private SET
        attempts=CASE WHEN window_start < now()-interval '5 minutes' THEN 1 ELSE attempts+1 END,
        window_start=CASE WHEN window_start < now()-interval '5 minutes' THEN now() ELSE window_start END
        WHERE id=${space} AND confirmed=${!pending} AND (attempts<5 OR window_start<now()-interval '5 minutes') RETURNING secret`;
      if (!attempt) return respond({ error: 'ยืนยันไม่ได้ หากลองหลายครั้งให้รอ 5 นาที' }, 429);
      const verifier = authenticator.clone({window: lookup ? 0 : 1, epoch});
      const delta = verifier.checkDelta(body.code, attempt.secret);
      if (delta === null) return respond({ error: 'รหัสไม่ถูกต้องหรือหมดอายุ' }, 401);
      const step = Math.floor(epoch / 30000) + delta;
      const session = randomBytes(32).toString('hex');
      await ensureSessions(sql);
      const rows = await sql`WITH verified AS (
        UPDATE dayflow_private SET confirmed=true, attempts=0,last_step=${step}
        WHERE id=${space} AND secret=${attempt.secret} AND last_step<${lookup ? pairStep-1 : step} RETURNING id
      ), cleanup AS (
        DELETE FROM dayflow_sessions WHERE expires_at<=now()
          OR (owner=${id} AND token_hash=${token} AND EXISTS(SELECT 1 FROM verified))
      )
      INSERT INTO dayflow_sessions(owner,token_hash,expires_at)
      SELECT id,${hash(session)},now()+${SESSION_SECONDS}::integer * interval '1 second'
      FROM verified RETURNING owner`;
      if (!rows.length) return respond({error:'รหัสถูกใช้แล้ว กรุณารอรหัสถัดไป'},401);
      return respond({ ok: true }, 200, [cookie('df_space',space,31536000),cookie('df_session',session,SESSION_SECONDS),cookie('df_pending','',0)]);
    }
    if (!signedIn) return respond({ error: 'กรุณายืนยันรหัสอีกครั้ง' }, 401);
    if (body?.action === 'todoState') {
      const [tables]=await sql`SELECT to_regclass('df_todo_drafts') IS NOT NULL AS ready`;
      const drafts=tables.ready ? await sql`SELECT d.rev,d.titles,d.levels FROM df_todo_drafts d
        JOIN df_links l ON l.owner=d.owner WHERE d.owner=${id} AND d.expires>now()
        AND d.actor=encode(sha256(convert_to(l.uid,'UTF8')),'hex') ORDER BY d.expires DESC LIMIT 10` : [];
      return respond({drafts,data:account.data,revision:account.revision});
    }
    if (body?.action === 'addTodos') {
      const {items,rev}=body;
      if (!Array.isArray(items)||!items.length||items.length>12||items.some(t=>typeof t?.title!=='string'||!t.title.trim()||t.title.length>140||![0,1,2,3].includes(t.level)))
        return respond({error:'ตรวจชื่องานและระดับความสำคัญอีกครั้ง'},400);
      const data=account.data||{tasks:[],events:[],notes:[]};
      const key=t=>t.title.toLowerCase().replace(/\s+/g,'');
      const known=new Set(data.tasks.filter(t=>t.lineTodo&&t.status!=='submitted').map(key));
      const fresh=[];
      for (const item of items) {
        if(known.has(key(item))) continue;
        known.add(key(item));
        fresh.push({id:randomUUID(),title:item.title.trim(),level:item.level,source:'manual',lineTodo:true,
          course:'To-do',due:'',duration:'',description:'',status:'todo',fromWeb:!rev});
      }
      const next=JSON.stringify({...data,tasks:[...fresh,...data.tasks]});
      if(Buffer.byteLength(next)>235000) return respond({error:'พื้นที่ใกล้เต็ม กรุณาจัดการงานเก่าก่อน'},413);
      const before=account.data===null?null:JSON.stringify(account.data);
      let result;
      if(rev){
        if(!uuid.test(rev)) return respond({error:'ไม่พบรายการนี้'},400);
        result=await sql`WITH active AS (
          SELECT d.rev FROM df_todo_drafts d JOIN df_links l ON l.owner=d.owner
          WHERE d.owner=${id} AND d.rev=${rev} AND d.expires>now()
          AND d.actor=encode(sha256(convert_to(l.uid,'UTF8')),'hex') FOR UPDATE OF d
        ), saved AS (
          UPDATE dayflow_private SET data=${next}::jsonb WHERE id=${id} AND EXISTS(SELECT 1 FROM dayflow_sessions WHERE owner=${id} AND token_hash=${token} AND expires_at>now())
          AND data IS NOT DISTINCT FROM ${before}::jsonb AND EXISTS(SELECT 1 FROM active) RETURNING id
        ) DELETE FROM df_todo_drafts WHERE rev=${rev} AND owner IN (SELECT id FROM saved) RETURNING rev`;
      } else {
        result=await sql`UPDATE dayflow_private SET data=${next}::jsonb WHERE id=${id} AND EXISTS(SELECT 1 FROM dayflow_sessions WHERE owner=${id} AND token_hash=${token} AND expires_at>now()) AND data IS NOT DISTINCT FROM ${before}::jsonb RETURNING id`;
      }
      if(result.length){
        const latest=await readAccount(sql,id,token);
        if(latest?.authenticated) return respond({data:latest.data,revision:latest.revision,count:fresh.length});
      }
      return respond({error:'รายการเปลี่ยนแล้ว กดรีเฟรชในแท็บ To-do แล้วลองใหม่'},409);
    }
    if (body?.action === 'lock') {
      await sql`DELETE FROM dayflow_sessions WHERE owner=${id} AND token_hash=${token}`;
      return respond({ok:true},200,[cookie('df_session','',0)]);
    }
    if (body?.action === 'save' && body.data && ['tasks','events','notes'].every(key=>Array.isArray(body.data[key]))) {
      if(body.revision!==undefined && body.revision!==account.revision)
        return respond({error:'มีการแก้ไขจากเครื่องอื่น กรุณารีเฟรชก่อนบันทึกอีกครั้ง'},409);
      // A web tab opened before the latest LINE message must not erase new tasks.
      const ids = new Set(body.data.tasks.map(t=>t.id));
      const missing = (account.data?.tasks || []).filter(t=>t.lineTodo && !ids.has(t.id) && t.id!==body.deletedTask);
      body.data.tasks.unshift(...missing);
      const rows = await sql`UPDATE dayflow_private SET data=${JSON.stringify(body.data)}::jsonb
        WHERE id=${id} AND EXISTS(SELECT 1 FROM dayflow_sessions WHERE owner=${id} AND token_hash=${token} AND expires_at>now())
        AND data IS NOT DISTINCT FROM ${account.data===null?null:JSON.stringify(account.data)}::jsonb
        RETURNING md5(id::text || coalesce(data::text,'')) AS revision`;
      if (rows.length) waitUntil(scheduleCalendar(id).catch(()=>console.error('Private calendar queue failed')));
      return rows.length ? respond({ ok:true,revision:rows[0].revision }) : respond({error:'ข้อมูลเปลี่ยนแล้ว กรุณารีเฟรชและลองอีกครั้ง'},409);
    }
    return respond({ error: 'คำขอไม่ถูกต้อง' }, 400);
  } catch { return respond({ error: 'เปิดพื้นที่ส่วนตัวไม่สำเร็จ กรุณาลองใหม่' }, 503); }
}

export default { fetch: handler };
