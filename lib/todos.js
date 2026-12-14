import { randomUUID } from 'node:crypto';
import { createHash } from 'node:crypto';
import { flex } from './reminder.js';

const prefix = /^(?:ช่วย)?(?:เพิ่ม|ใส่|ลง|สร้าง|จด)?\s*(?:งาน)?\s*(?:ส่วนตัว)?\s*(?:to[ -]?do(?:\s*list)?|ทูดู(?:ลิสต์)?|รายการที่ต้องทำ|ลิสต์งาน)\s*(?:ส่วนตัว)?\s*[:：-]?\s*/i;
const key = s=>s.toLowerCase().replace(/\s+/g,'');
const colors = ['#B33636','#B45408','#806409','#23734A'];
const view = {type:'button',style:'primary',color:'#315F42',action:{type:'uri',label:'ดูงานส่วนตัว',uri:'https://dayflow-blue.vercel.app/personal#todos'}};

export function splitTodos(text) {
  if (!prefix.test(text)) return null;
  if (/สาธารณะ|ส่วนรวม|เข้ากลุ่ม/.test(text)) return [];
  const body=text.replace(prefix,'').replace(/(?:ไล่สี|ไล่ลำดับ|เรียงสี|จัดสี|เรียงตามความสำคัญ|เรียงตามที่พิมพ์|จัดลำดับความสำคัญ|เรียงลำดับตามที่).*$/s,'')
    .replace(/(?:^|\s)\d+[.)]\s*/g,'\n').trim();
  const parts=body.split(/[\n,，;|•]+|\s+(?:แล้วก็|จากนั้น|ต่อด้วย)\s*|\s+(?=อ่าน|ทบทวน|ทำ(?:การบ้าน|แบบ|โจทย์|งาน|แลบ|แล็บ|\s)|ดูคลิป|ฝึก|ส่งงาน|เขียน|เตรียม|ซื้อ|ซัก|เก็บห้อง)/);
  const unique=new Map();
  for (const raw of parts) {
    const title=raw.replace(/(?:เอา|ให้|จัด)?ไว้(?:ลำดับ)?(?:หลังสุด|ท้ายสุด|สุดท้าย|ท้าย|แรก|ก่อน)|ทำก่อนสุด/g,'')
      .replace(/^\s*[-*]\s*/,'').replace(/^อ่าน\s*and\s+do\s+/i,'อ่านและทำ ')
      .replace(/\bpython\b/gi,'Python').replace(/\boop\b/gi,'OOP')
      .replace(/(อ่าน|ทำ|ทบทวน)(?=[a-z])/gi,'$1 ').replace(/\s+/g,' ').trim();
    if(!title) continue;
    const order=/หลังสุด|ท้ายสุด|สุดท้าย|ไว้ท้าย/.test(raw)?1:/ไว้ก่อน|ไว้แรก|ทำก่อนสุด/.test(raw)?-1:0;
    unique.set(key(title),{title,order});
  }
  return [...unique.values()].sort((a,b)=>a.order-b.order).map(x=>x.title);
}

const names = ['สูงสุด','สูง','ปานกลาง','ต่ำสุด'];
function summary(tasks, heading) {
  tasks = [...tasks].sort((a,b)=>a.level-b.level);
  const card=flex('TO-DO · ส่วนตัว',heading,[],[view]);
  const body=card.contents.body.contents;
  for(const t of tasks.slice(0,12)) {
    body.push({type:'box',layout:'horizontal',spacing:'md',contents:[
      {type:'text',text:names[t.level] || names[3],color:colors[t.level]||colors[3],weight:'bold',flex:0},
      {type:'text',text:t.title,color:'#26362A',flex:1,wrap:true}
    ]});
  }
  if(tasks.length>12) body.push({type:'text',text:'อีก '+(tasks.length-12)+' งานใน Dayflow',size:'sm'});
  body.push({type:'text',text:'เรียงจากสำคัญมากไปน้อย · ส่วนตัวเท่านั้น',size:'xs',color:'#64705F',wrap:true});
  return card;
}

function question({rev,titles,levels}) {
  const button=(label,op,color)=>({
    type:'button',height:'sm',style:color?'primary':'link',color:color||'#536458',
    action:{type:'postback',label,data:'todo:'+op+':'+rev}
  });
  const cancel=button('ยกเลิกลิสต์นี้','cancel');
  if (!levels) return flex('TO-DO · ส่วนตัว · '+titles.length+' งาน','แยกความสำคัญไหม?',
    [...titles.map((t,i)=>(i+1)+'. '+t),'ถ้าไม่แยก ทุกงานจะอยู่ระดับต่ำสุด'],
    [button('แยกทีละงาน','start','#315F42'),button('ไม่แยก · บันทึกเลย','low'),cancel]);
  const i=levels.length;
  return flex('ความสำคัญ · งานที่ '+(i+1)+' จาก '+titles.length,titles[i],
    [i+1===titles.length?'เลือกแล้วบันทึกทั้งลิสต์':'เลือกความสำคัญของงานนี้'],
    [...names.map((label,n)=>button(label,n,colors[n])),cancel]);
}

const expired=()=>flex('TO-DO · ส่วนตัว','การ์ดนี้ใช้แล้วหรือหมดอายุ',['ใช้การ์ดล่าสุด หรือพิมพ์ Todo เพื่อดูงานที่บันทึกแล้ว'],[view]);

async function answer(sql,owner,uid,actor,post) {
  const match=/^todo:(start|low|cancel|[0-3]):([a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})$/.exec(post);
  if(!match) return expired();
  const [,op,rev]=match;
  const [draft]=await sql`SELECT * FROM df_todo_drafts WHERE owner=${owner} AND actor=${actor}
    AND rev=${rev} AND expires>now()`;
  if(!draft) return expired();
  if(op==='cancel') {
    const rows=await sql`DELETE FROM df_todo_drafts WHERE rev=${rev} AND owner=${owner} RETURNING rev`;
    return rows.length?flex('TO-DO · ส่วนตัว','ยกเลิกแล้ว',['ไม่ได้เพิ่มงานจากลิสต์นี้']):expired();
  }
  if((draft.levels===null)!==['start','low'].includes(op)) return expired();
  const levels=op==='low'?draft.titles.map(()=>3):op==='start'?[]:[...draft.levels,Number(op)];
  if(levels.length<draft.titles.length){
    const [next]=await sql`UPDATE df_todo_drafts SET levels=${JSON.stringify(levels)}::jsonb,rev=${randomUUID()}
      WHERE rev=${rev} AND owner=${owner} AND expires>now() RETURNING *`;
    return next?question(next):expired();
  }
  for(let attempt=0;attempt<4;attempt++){
    const [row]=await sql`SELECT data FROM dayflow_private p JOIN df_links l ON p.id=l.owner WHERE p.id=${owner} AND l.uid=${uid}`;
    if(!row) return expired();
    const data=row.data||{tasks:[],events:[],notes:[]};
    const pending=data.tasks.filter(t=>t.lineTodo&&t.status!=='submitted');
    const items=draft.titles.map((title,i)=>({
      id:randomUUID(),title,level:levels[i],lineTodo:true,course:'To-do',source:'manual',
      due:'',duration:'',description:'',status:'todo'
    })).filter(t=>!pending.some(old=>key(old.title)===key(t.title))).sort((a,b)=>a.level-b.level);
    if(!items.length) {
      await sql`DELETE FROM df_todo_drafts WHERE rev=${rev} AND owner=${owner}`;
      return summary(pending,'มีงานเหล่านี้แล้ว');
    }
    items.forEach((t,i)=>{t.rank=i+1});
    const next=JSON.stringify({...data,tasks:[...items,...data.tasks]});
    if(Buffer.byteLength(next)>235000) return flex('ยังไม่ได้เพิ่ม','พื้นที่ใกล้เต็ม กรุณาจัดการงานเก่าบนเว็บ');
    // Lock the draft before writing so two taps cannot both commit the list.
    const saved=await sql`WITH active AS (
      SELECT rev FROM df_todo_drafts WHERE rev=${rev} AND owner=${owner} AND actor=${actor} AND expires>now() FOR UPDATE
    ), saved AS (
      UPDATE dayflow_private SET data=${next}::jsonb WHERE id=${owner}
        AND data IS NOT DISTINCT FROM ${row.data===null?null:JSON.stringify(row.data)}::jsonb
        AND EXISTS(SELECT 1 FROM df_links WHERE owner=${owner} AND uid=${uid})
        AND EXISTS(SELECT 1 FROM active) RETURNING id
    ) DELETE FROM df_todo_drafts WHERE rev=${rev} AND owner IN (SELECT id FROM saved) RETURNING rev`;
    if(saved.length) return summary(items,'เพิ่มแล้ว '+items.length+' งาน'+(items.length<draft.titles.length?' · ข้ามงานซ้ำ':''));
  }
  return flex('ยังไม่ได้เพิ่ม','ข้อมูลเปลี่ยนระหว่างบันทึก กรุณาลองอีกครั้ง');
}

export async function todoMessage(sql,owner,uid,text,post) {
  const titles=splitTodos(text);
  if(!titles&&!post) return;
  if(!owner) return flex('ส่วนตัว','เชื่อมบัญชีก่อนเพิ่มงาน',[],[{...view,action:{type:'uri',uri:'https://dayflow-blue.vercel.app/reminders',label:'เชื่อม LINE'}}]);
  const actor=createHash('sha256').update(uid).digest('hex');
  if(post) return answer(sql,owner,uid,actor,post);
  if(/สาธารณะ|ส่วนรวม|เข้ากลุ่ม/.test(text)) return flex('ยังไม่ได้เพิ่ม','To-do ใช้สำหรับงานส่วนตัวเท่านั้น');
  if(titles.length>12||titles.some(t=>t.length>140)) return flex('ยังไม่ได้เพิ่ม','เพิ่มได้ครั้งละ 12 งาน ชื่อละไม่เกิน 140 ตัวอักษร');
  const [row]=await sql`SELECT data FROM dayflow_private p JOIN df_links l ON p.id=l.owner WHERE p.id=${owner} AND l.uid=${uid}`;
  if(!row) return expired();
  const pending=(row.data?.tasks||[]).filter(t=>t.lineTodo&&t.status!=='submitted');
  if(!titles.length) return summary(pending,pending.length?'เหลือ '+pending.length+' งาน':'ยังไม่มีงานในลิสต์');
  const fresh=titles.filter(title=>!pending.some(old=>key(old.title)===key(title)));
  if(!fresh.length) return summary(pending,'มีงานเหล่านี้แล้ว');
  await sql`DELETE FROM df_todo_drafts WHERE expires<=now()`;
  const [draft]=await sql`INSERT INTO df_todo_drafts(rev,owner,actor,titles)
    VALUES(${randomUUID()},${owner},${actor},${JSON.stringify(fresh)}::jsonb) RETURNING *`;
  return question(draft);
}
