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
    const [account] = id ? await sql`SELECT confirmed, session_hash, session_until, data FROM dayflow_private WHERE id=${id}` : [];
    const signedIn = Boolean(account?.session_hash && token === account.session_hash && new Date(account.session_until) > new Date());
    if (request.method === 'GET') return respond({ enrolled: Boolean(account?.confirmed), signedIn, ...(signedIn ? { data:account.data } : {}) });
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
      const rows = await sql`UPDATE dayflow_private SET confirmed=true, attempts=0,
        last_step=${step}, session_hash=${hash(session)}, session_until=now() + ${SESSION_SECONDS}::integer * interval '1 second'
        WHERE id=${space} AND secret=${attempt.secret} AND last_step<${lookup ? pairStep-1 : step} RETURNING id`;
      if (!rows.length) return respond({error:'รหัสถูกใช้แล้ว กรุณารอรหัสถัดไป'},401);
      return respond({ ok: true }, 200, [cookie('df_space',space,31536000),cookie('df_session',session,SESSION_SECONDS),cookie('df_pending','',0)]);
    }
    if (!signedIn) return respond({ error: 'กรุณายืนยันรหัสอีกครั้ง' }, 401);
    if (body?.action === 'lock') {
      await sql`UPDATE dayflow_private SET session_hash=NULL,session_until=NULL WHERE id=${id} AND session_hash=${token}`;
      return respond({ok:true},200,[cookie('df_session','',0)]);
    }
    if (body?.action === 'save' && body.data && ['tasks','events','notes'].every(key=>Array.isArray(body.data[key]))) {
      // A web tab opened before the latest LINE message must not erase new tasks.
      const ids = new Set(body.data.tasks.map(t=>t.id));
      const missing = (account.data?.tasks || []).filter(t=>t.lineTodo && !ids.has(t.id) && t.id!==body.deletedTask);
      body.data.tasks.unshift(...missing);
      const rows = await sql`UPDATE dayflow_private SET data=${JSON.stringify(body.data)}::jsonb
        WHERE id=${id} AND session_hash=${token} AND session_until>now()
        AND data IS NOT DISTINCT FROM ${account.data===null?null:JSON.stringify(account.data)}::jsonb RETURNING id`;
      if (rows.length) waitUntil(scheduleCalendar(id).catch(()=>console.error('Private calendar queue failed')));
      return rows.length ? respond({ ok:true }) : respond({error:'ข้อมูลเปลี่ยนแล้ว กรุณารีเฟรชและลองอีกครั้ง'},409);
    }
    return respond({ error: 'คำขอไม่ถูกต้อง' }, 400);
  } catch { return respond({ error: 'เปิดพื้นที่ส่วนตัวไม่สำเร็จ กรุณาลองใหม่' }, 503); }
}

export default { fetch: handler };
