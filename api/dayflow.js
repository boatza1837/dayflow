import { createHash, randomUUID } from 'node:crypto';
import { neon } from '@neondatabase/serverless';
import { scheduleCalendar } from '../lib/calendar.js';
import { waitUntil } from '@vercel/functions';
import webpush from 'web-push';

const reply = (data, status = 200) => Response.json(data, {
  status, headers: { 'Cache-Control': 'no-store' },
});
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const datePattern = /^20\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const providers = new Set(['fcm.googleapis.com', 'updates.push.services.mozilla.com', 'web.push.apple.com']);
function validEndpoint(value) {
  try {
    const url = new URL(value);
    return value.length <= 2048 && url.protocol === 'https:' && !url.port &&
      !url.username && !url.password && !url.hash &&
      (providers.has(url.hostname) || url.hostname.endsWith('.push.apple.com') ||
       url.hostname.endsWith('.notify.windows.com'));
  } catch { return false; }
}

async function notify(sql, item, origin) {
  const options = {
    TTL: 3600,
    timeout: 6000,
    vapidDetails: {
      subject: origin,
      publicKey: process.env.VAPID_PUBLIC_KEY,
      privateKey: process.env.VAPID_PRIVATE_KEY,
    },
  };
  if (!options.vapidDetails.publicKey || !options.vapidDetails.privateKey) return;
  const payload = JSON.stringify({
    title: 'Dayflow · รายการใหม่ในส่วนรวม',
    body: item.title + ' · ' + item.course,
    url: '/shared?date=' + item.date,
    tag: item.id,
  });
  let cursor = '';
  for (;;) {
    const rows = await sql`SELECT endpoint, subscription FROM dayflow_push
      WHERE endpoint > ${cursor} ORDER BY endpoint LIMIT 50`;
    if (!rows.length) break;
    await Promise.allSettled(rows.map(async ({ endpoint, subscription }) => {
      try {
        const request = webpush.generateRequestDetails(subscription, payload, options);
        const result = await fetch(endpoint, {
          method: 'POST', headers: request.headers, body: request.body,
          redirect: 'error', signal: AbortSignal.timeout(6000),
        });
        if ([404, 410].includes(result.status)) {
          await sql`DELETE FROM dayflow_push WHERE endpoint = ${endpoint}
            AND subscription = ${JSON.stringify(subscription)}::jsonb`;
        }
      } catch { /* A failed delivery does not undo the shared entry. */ }
    }));
    cursor = rows.at(-1).endpoint;
  }
}

async function handler(request) {
  const url = new URL(request.url);
  const mode = url.searchParams.get('mode');
  if (request.method === 'GET' && mode === 'push') {
    return reply({ publicKey: process.env.VAPID_PRIVATE_KEY && process.env.DATABASE_URL
      ? process.env.VAPID_PUBLIC_KEY || null : null });
  }
  if (!process.env.DATABASE_URL) return reply({ error: 'ยังไม่ได้เชื่อมฐานข้อมูลส่วนรวม' }, 503);
  const sql = neon(process.env.DATABASE_URL);
  try {
    if (request.method === 'GET') {
      const month = url.searchParams.get('month');
      if (!/^20\d\d-(0[1-9]|1[0-2])$/.test(month)) return reply({ error: 'เดือนที่เลือกไม่ถูกต้อง' }, 400);
      const first = month + '-01';
      const items = await sql`SELECT id,title,course,kind,date::text,time,details FROM dayflow_items
        WHERE date >= ${first}::date AND date < ${first}::date + interval '1 month'
        ORDER BY date,time,created_at LIMIT 501`;
      return reply({ items: items.slice(0, 500), truncated: items.length > 500 });
    }
    if (request.method !== 'POST') return reply({ error: 'ไม่รองรับคำขอนี้' }, 405);
    if (request.headers.get('origin') !== url.origin ||
        !request.headers.get('content-type')?.startsWith('application/json')) {
      return reply({ error: 'กรุณาทำรายการจากหน้า Dayflow' }, 403);
    }
    const raw = await request.text();
    if (Buffer.byteLength(raw) > 10000) return reply({ error: 'ข้อมูลยาวเกินไป' }, 413);
    let body;
    try { body = JSON.parse(raw); } catch { return reply({ error: 'ข้อมูลไม่ถูกต้อง' }, 400); }
    if (!body || typeof body !== 'object') return reply({ error: 'ข้อมูลไม่ถูกต้อง' }, 400);
    if (mode === 'push') {
      const { endpoint, keys } = body;
      if (typeof endpoint !== 'string' || !validEndpoint(endpoint) ||
          !/^[\w-]{87}$/.test(keys?.p256dh) || !/^[\w-]{22}$/.test(keys?.auth)) {
        return reply({ error: 'ข้อมูลแจ้งเตือนไม่ถูกต้อง' }, 400);
      }
      const subscription = JSON.stringify({ endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth } });
      if (body.disable === true) {
        await sql`DELETE FROM dayflow_push WHERE endpoint = ${endpoint} AND subscription = ${subscription}::jsonb`;
      } else {
        await sql`INSERT INTO dayflow_push VALUES (${endpoint}, ${subscription}::jsonb)
          ON CONFLICT(endpoint) DO NOTHING`;
      }
      return reply({ ok: true });
    }
    const { date, time, kind } = body;
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    const course = typeof body.course === 'string' ? body.course.trim() : '';
    const details = typeof body.details === 'string' ? body.details.trim() : '';
    if (!title || !course || title.length > 140 || course.length > 80 || details.length > 2000 ||
        !['task','exam','event'].includes(kind) || !datePattern.test(date) ||
        !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
      return reply({ error: 'ตรวจชื่อ วิชา วันที่ และเวลาอีกครั้ง' }, 400);
    }
    const parsed = new Date(date + 'T00:00:00Z');
    if (!Number.isFinite(+parsed) || parsed.toISOString().slice(0,10) !== date) {
      return reply({ error: 'วันที่ไม่ถูกต้อง' }, 400);
    }
    const author = createHash('sha256').update((request.headers.get('x-real-ip') || 'unknown') + date.slice(0,4)).digest('hex');
    const id = typeof body.id === 'string' && uuid.test(body.id) ? body.id : randomUUID();
    const inserted = await sql`INSERT INTO dayflow_items (id,title,course,kind,date,time,details,author_key)
      SELECT ${id},${title},${course},${kind},${date},${time},${details},${author}
      WHERE (SELECT count(*) FROM dayflow_items WHERE author_key = ${author}
        AND created_at > now() - interval '10 minutes') < 10
      ON CONFLICT (id) DO NOTHING RETURNING id`;
    if (!inserted.length) {
      const existing = await sql`SELECT id FROM dayflow_items WHERE id = ${id} AND author_key = ${author}`;
      return existing.length ? reply({ id }) : reply({ error: 'เพิ่มรายการถี่เกินไป กรุณารอสักครู่' }, 429);
    }
    waitUntil(scheduleCalendar(null).catch(()=>console.error('Shared calendar queue failed')));
    waitUntil(notify(sql, { id, title, course, date }, url.origin).catch(() => {}));
    return reply({ id }, 201);
  } catch (error) {
    console.error('Dayflow request failed', error.code || error.name);
    return reply({ error: 'เชื่อมต่อส่วนรวมไม่สำเร็จ กรุณาลองอีกครั้ง' }, 503);
  }
}

export default { fetch: handler };
