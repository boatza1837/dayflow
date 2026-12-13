import { send } from '@vercel/queue';
import { ready, setup, digest, line } from './store.js';
import { stamp, local, when, flex, openWeb } from './reminder.js';

const lead = 3600000;
const day = lead * 24;
const list = value => Array.isArray(value) ? value : [];

// Imported entries replace their public copy, including when already submitted.
export function combine(data, shared) {
  const entries = new Map();
  const add = (key, title, due, scope) => {
    const at = stamp(due);
    if (at && typeof title === 'string' && title.trim())
      entries.set(key, {key, at, scope, title:title.trim().slice(0,140)});
  };
  for (const row of shared) add('s:'+row.id,row.title,row.date+'T'+row.time,'ส่วนรวม');
  for (const row of [...list(data?.tasks),...list(data?.events)]) {
    if (!row?.id) continue;
    const key = row.sharedId ? 's:'+row.sharedId : 'p:'+row.id;
    entries.delete(key);
    if (row.status !== 'submitted')
      add(key,row.title,row.due || row.date+'T'+row.time,'ส่วนตัว');
  }
  return [...entries.values()].sort((a,b)=>a.at-b.at || a.key.localeCompare(b.key));
}

export async function calendarRows(sql,owner,from,to) {
  const [account] = await sql`SELECT p.data,l.uid FROM df_links l JOIN dayflow_private p ON p.id=l.owner WHERE owner=${owner} AND l.uid IS NOT NULL`;
  if (!account) return;
  const shared = await sql`SELECT id,title,date::text,time FROM dayflow_items WHERE date BETWEEN ${local(from).slice(0,10)}::date AND ${local(to).slice(0,10)}::date`;
  return {uid:account.uid,rows:combine(account.data,shared).filter(r=>r.at>=from && r.at<to)};
}

// Queue payloads never carry task titles or LINE identifiers.
export async function scheduleCalendar(owner,delaySeconds=1) {
  if(!ready()) return;
  await send('dayflow-reminders',{calendar:true,owner},{delaySeconds,retentionSeconds:604800});
}

export async function runCalendar(sql,owner,queue=scheduleCalendar,push=line,now=Date.now()){
  await setup(sql);
  if(!owner){
    const links=await sql`SELECT owner FROM df_links WHERE uid IS NOT NULL`;
    for(let i=0;i<links.length;i+=20)
      await Promise.all(links.slice(i,i+20).map(row=>queue(row.owner)));
    return;
  }
  const account=await calendarRows(sql,owner,now,now+6*day);
  if(!account)return;
  const {uid,rows}=account;
  const upcoming=rows.find(r=>r.at>now+lead);
  const next=Math.min(now+5*day,upcoming ? upcoming.at-lead : Infinity);
  // Coalesce wake-ups across concurrent saves and new shared entries.
  const slot=Math.floor(next/60000);
  const wake=await sql`INSERT INTO df_wakes(owner,slot) SELECT ${owner},${slot} WHERE NOT EXISTS (SELECT 1 FROM df_wakes WHERE owner=${owner} AND slot>${Math.floor(now/60000)} AND slot<=${slot}) ON CONFLICT DO NOTHING RETURNING slot`;
  if(wake.length){
    try { await queue(owner,Math.max(1,Math.ceil((next-now)/1000))); }
    catch(error){await sql`DELETE FROM df_wakes WHERE owner=${owner} AND slot=${slot}`; throw error;}
  }
  await sql`DELETE FROM df_wakes WHERE owner=${owner} AND slot<${Math.floor(now/60000)}`;
  const due=rows.filter(r=>r.at<=now+lead);
  if(!due.length)return;
  const sent=await sql`SELECT key FROM df_calendar_sent WHERE owner=${owner} AND deadline>=${now}`;
  const known=new Set(sent.map(r=>r.key));
  const groups=new Map();
  for(const r of due){
    const key=digest(JSON.stringify([owner,r.key,r.at]));
    if(known.has(key))continue;
    if(!groups.has(r.at))groups.set(r.at,[]);
    groups.get(r.at).push({...r,key});
  }
  for(const [at,group] of groups){
    for(let i=0;i<group.length;i+=6){
      const batch=group.slice(i,i+6);
      const keys=batch.map(r=>r.key);
      const retry=digest(keys.join(',')).slice(0,32).replace(/(.{8})(.{4}).(.{3}).(.{3})(.{12})/,'$1-$2-4$3-8$4-$5');
      const message=flex('ใกล้ถึงเวลา',when(at)+' น.',batch.map(r=>r.scope+' · '+r.title),[openWeb]);
      const active=await sql`SELECT owner FROM df_links WHERE owner=${owner} AND uid=${uid}`;
      if(!active.length)return;
      await push('push',{to:uid,messages:[message]},retry);
      await sql`INSERT INTO df_calendar_sent(owner,key,deadline) SELECT ${owner},value,${at} FROM jsonb_array_elements_text(${JSON.stringify(keys)}::jsonb) ON CONFLICT DO NOTHING`;
    }
  }
  await sql`DELETE FROM df_calendar_sent WHERE owner=${owner} AND deadline<${now-day}`;
}
