const byId = id => document.getElementById(id);
const thaiDate = date => new Date(date + 'T12:00:00+07:00').toLocaleDateString('th-TH', {timeZone:'Asia/Bangkok',day:'numeric',month:'short',year:'numeric'});
const current = new Date().toLocaleDateString('en-CA', {timeZone:'Asia/Bangkok'});
const params = new URLSearchParams(location.search);
const validDay = /^20\d\d-\d\d-\d\d$/;
let selected = validDay.test(params.get('date')) ? params.get('date') : current;
let month = selected.slice(0,7), items = [], pendingId, requestNumber = 0;
const kinds = { task:'งานส่ง', exam:'สอบ', event:'อีเวนต์' };

function node(tag, text, className) {
  const element = document.createElement(tag);
  if (text) element.textContent = text;
  if (className) element.className = className;
  return element;
}
function render() {
  const [year, number] = month.split('-').map(Number);
  const first = new Date(year, number-1,1);
  byId('month').textContent = first.toLocaleDateString('th-TH',{month:'long',year:'numeric'});
  const grid = byId('grid');
  grid.replaceChildren(...['จ','อ','พ','พฤ','ศ','ส','อา'].map(day=>node('span',day,'calendar-dayname')));
  for(let i=0;i<(first.getDay()+6)%7;i++) grid.append(node('span','','calendar-cell blank'));
  for(let day=1;day<=new Date(year,number,0).getDate();day++) {
    const key = month+'-'+String(day).padStart(2,'0');
    const cell = node('button','','calendar-cell'+(key===selected?' selected':'')+(key===current?' today':''));
    cell.append(node('span',day,'date'));
    const matches = items.filter(item=>item.date===key);
    for(const item of matches.slice(0,2)) cell.append(node('span',item.title,'calendar-chip '+item.kind));
    if(matches.length>2) cell.append(node('span','+'+(matches.length-2),'small-label'));
    cell.onclick = () => { selected=key; byId('all').checked=false; render(); };
    grid.append(cell);
  }
  const all = byId('all').checked;
  byId('list-title').textContent = all ? 'รายการในเดือนนี้' : thaiDate(selected);
  const list = byId('items');
  list.replaceChildren();
  for(const item of items.filter(item=>all || item.date===selected)) {
    const row = node('article','','task-row');
    const content = node('div','','task-main');
    content.append(node('strong',item.title),node('p',kinds[item.kind]+' · '+item.course+' · '+thaiDate(item.date)+' '+item.time+' น.','small-label'));
    if(item.details) content.append(node('p',item.details));
    const copy = node('a','เพิ่มเข้าตารางฉัน','btn btn-light');
    copy.href='/personal';
    copy.onclick=()=>sessionStorage.setItem('dayflow.import',JSON.stringify(item));
    row.append(content,copy);list.append(row);
  }
  if (!list.children.length) list.append(node('div','ยังไม่มีรายการ','empty'));
}
async function load() {
  const n = ++requestNumber;
  try {
    const response = await fetch('/api/dayflow?month='+month);
    const result = await response.json().catch(() => { throw Error('เซิร์ฟเวอร์ตอบกลับผิดรูปแบบ (HTTP ' + response.status + ')'); });
    if (n!==requestNumber) return;
    if(!response.ok) throw Error(result.error);
    items=result.items;render();if(month===current.slice(0,7))window.showPublicDay?.(items);
    if(result.truncated) byId('items').append(node('div','แสดง 500 รายการแรกของเดือนนี้','empty'));
  } catch(error) {
    if(n===requestNumber&&month===current.slice(0,7)) byId('agenda').textContent='โหลดตารางไม่สำเร็จ';if(n===requestNumber) byId('items').replaceChildren(node('div',error.message || 'โหลดปฏิทินไม่สำเร็จ','empty'));
  }
}
function move(delta) {
  const [y,m]=month.split('-').map(Number), d=new Date(Date.UTC(y,m-1+delta,1));
  month=d.toISOString().slice(0,7);selected=month+'-01';items=[];render();load();
}
byId('previous').onclick=()=>move(-1);
byId('next').onclick=()=>move(1);
byId('all').onchange=render;
byId('copy').onclick=async()=>{
  const link=location.origin+'/';
  try { await navigator.clipboard.writeText(link); byId('copy').textContent='คัดลอกแล้ว'; }
  catch { window.prompt('คัดลอกลิงก์ปฏิทินส่วนรวม',link); }
};
const form=byId('entry'), editor=byId('editor');
function edit(draft) {
  pendingId=crypto.randomUUID();form.reset();byId('form-error').textContent='';
  for(const [key,value] of Object.entries({date:selected,time:'23:59',...draft})) {
    if(form.elements.namedItem(key)) form.elements.namedItem(key).value=value;
  }
  editor.showModal();
}
byId('add').onclick=()=>edit({});window.addToday=()=>edit({date:current});
byId('close').onclick=()=>editor.close();
form.onsubmit=async event=>{
  event.preventDefault();const button=form.querySelector('[type=submit]');button.disabled=true;
  const data=Object.fromEntries(new FormData(form));
  try {
    const response=await fetch('/api/dayflow',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...data,id:pendingId})});
    const result=await response.json().catch(() => { throw Error('เซิร์ฟเวอร์ตอบกลับผิดรูปแบบ (HTTP ' + response.status + ')'); });
    if(!response.ok) throw Error(result.error);
    sessionStorage.removeItem('dayflow.draft');
    selected=data.date;month=selected.slice(0,7);editor.close();await load();
  } catch(error){byId('form-error').textContent=error.message;} finally {button.disabled=false;}
};
render();load();
const draft=sessionStorage.getItem('dayflow.draft');
if(draft){try{edit(JSON.parse(draft));}catch{sessionStorage.removeItem('dayflow.draft');}}
setInterval(()=>{if(!document.hidden&&!editor.open)load();},30000);

if(month!==current.slice(0,7))fetch('/api/dayflow?month='+current.slice(0,7)).then(r=>r.json()).then(data=>window.showPublicDay(data.items)).catch(()=>byId('agenda').textContent='โหลดตารางไม่สำเร็จ');
