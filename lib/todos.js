import { randomUUID } from 'node:crypto';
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

function summary(tasks, heading) {
  const card=flex('TO-DO · ส่วนตัว',heading,[],[view]);
  const body=card.contents.body.contents;
  for(const t of tasks.slice(0,12)) {
    body.push({type:'box',layout:'horizontal',spacing:'md',contents:[
      {type:'text',text:String(t.rank).padStart(2,'0'),color:colors[t.level]||colors[3],weight:'bold',flex:0},
      {type:'text',text:t.title,color:'#26362A',flex:1,wrap:true}
    ]});
  }
  if(tasks.length>12) body.push({type:'text',text:'อีก '+(tasks.length-12)+' งานใน Dayflow',size:'sm'});
  body.push({type:'text',text:'เรียงจากสำคัญมากไปน้อย · ส่วนตัวเท่านั้น',size:'xs',color:'#64705F',wrap:true});
  return card;
}

export async function todoMessage(sql,owner,uid,text) {
  const titles=splitTodos(text);
  if(!titles) return;
  if(!owner) return flex('ส่วนตัว','เชื่อมบัญชีก่อนเพิ่มงาน',[],[{...view,action:{type:'uri',uri:'https://dayflow-blue.vercel.app/reminders',label:'เชื่อม LINE'}}]);
  if(/สาธารณะ|ส่วนรวม|เข้ากลุ่ม/.test(text)) return flex('ยังไม่ได้เพิ่ม','To-do ใช้สำหรับงานส่วนตัวเท่านั้น');
  if(titles.length>12||titles.some(t=>t.length>140)) return flex('ยังไม่ได้เพิ่ม','เพิ่มได้ครั้งละ 12 งาน ชื่อละไม่เกิน 140 ตัวอักษร');
  for(let attempt=0;attempt<4;attempt++){
    const [row]=await sql`SELECT data FROM dayflow_private p JOIN df_links l ON p.id=l.owner WHERE p.id=${owner} AND l.uid=${uid}`;
    if(!row) return flex('ส่วนตัว','กรุณาเชื่อมบัญชีอีกครั้ง');
    const data=row.data||{tasks:[],events:[],notes:[]};
    const pending=data.tasks.filter(t=>t.lineTodo&&t.status!=='submitted');
    if(!titles.length) return summary(pending,pending.length?'เหลือ '+pending.length+' งาน':'ยังไม่มีงานในลิสต์');
    const items=titles.map((title,i)=>({
      id:randomUUID(),title,rank:i+1,level:Math.round(i*3/Math.max(1,titles.length-1)),
      lineTodo:true,course:'To-do',source:'manual',due:'',duration:'',description:'',status:'todo'
    })).filter(t=>!pending.some(old=>key(old.title)===key(t.title)));
    if(!items.length) return summary(pending,'มีงานเหล่านี้แล้ว');
    const next=JSON.stringify({...data,tasks:[...items,...data.tasks]});
    if(Buffer.byteLength(next)>235000) return flex('ยังไม่ได้เพิ่ม','พื้นที่ใกล้เต็ม กรุณาจัดการงานเก่าบนเว็บ');
    const saved=await sql`UPDATE dayflow_private SET data=${next}::jsonb WHERE id=${owner}
      AND data IS NOT DISTINCT FROM ${row.data===null?null:JSON.stringify(row.data)}::jsonb
      AND EXISTS(SELECT 1 FROM df_links WHERE owner=${owner} AND uid=${uid}) RETURNING id`;
    if(saved.length) return summary(items,'เพิ่มแล้ว '+items.length+' งาน'+(items.length<titles.length?' · ข้ามงานซ้ำ':''));
  }
  return flex('ยังไม่ได้เพิ่ม','ข้อมูลเปลี่ยนระหว่างบันทึก กรุณาส่งอีกครั้ง');
}
