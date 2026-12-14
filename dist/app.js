const icons={home:'<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>',tasks:'<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V2h6v2M9 10l1 1 2-2m2 1h2M9 16l1 1 2-2m2 1h2"/>',calendar:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 11h18m-14 4h2m4 0h2m-8 3h2"/>',note:'<path d="M14 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V10zM14 3v7h7M7 14h9m-9 3h6"/>',link:'<path d="m10 14 4-4m-6 6-1 1a4 4 0 0 1-6-6l4-4a4 4 0 0 1 6 0m2 10a4 4 0 0 0 6 0l4-4a4 4 0 0 0-6-6l-1 1" transform="translate(1 -1) scale(.95)"/>',bell:'<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/>',search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',plus:'<path d="M12 5v14M5 12h14"/>',check:'<path d="m5 12 4 4L19 6"/>',clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',alert:'<path d="m12 3 10 18H2L12 3zM12 9v5m0 3v.1"/>',spark:'<path d="m12 2 3 7 7 3-7 3-3 7-3-7-7-3 7-3z"/>',settings:'<circle cx="12" cy="12" r="3"/><path d="m9 3 6 0 1 3 3 1 2 5-2 5-3 1-1 3H9l-1-3-3-1-2-5 2-5 3-1z"/>',menu:'<path d="M4 6h16M4 12h16M4 18h16"/>',close:'<path d="m6 6 12 12M6 18 18 6"/>',left:'<path d="m14 6-6 6 6 6"/>',right:'<path d="m10 6 6 6-6 6"/>',pin:'<path d="m8 3 8 0-1 6 4 4H5l4-4-1-6zm4 10v8"/>',info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10v.1"/>',book:'<path d="M12 5v16M12 5C8 2 3 3 2 4v15c4-2 7-1 10 2 3-3 6-4 10-2V4c-4-2-7-1-10 1z"/>',refresh:'<path d="M20 7v5h-5M4 17v-5h5M5 8a8 8 0 0 1 14-2l1 6M4 12l1 6a8 8 0 0 0 14-2"/>',trash:'<path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/>'};
const icon=(name)=>`<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${icons[name]||icons.note}</svg>`;
document.querySelectorAll('[data-icon]').forEach(el=>el.innerHTML=icon(el.dataset.icon));
const esc=(v)=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const now=new Date();
const sources={prof:{name:'เว็บอาจารย์',mark:'&lt;/&gt;',description:'รวมงานจากเว็บที่อาจารย์ใช้สอน ไม่พลาดแม้เรียนคนละระบบ'},classroom:{name:'Google Classroom',mark:'▣',description:'งาน มอบหมาย และกำหนดส่ง จากทุกห้องเรียนของคุณ'},reg:{name:'REG KKU',mark:'K',description:'ตารางสอบ วันสำคัญ และข้อมูลรายวิชาจากมหาวิทยาลัย'},manual:{name:'เพิ่มเอง',mark:'+'}};
const seed={tasks:[],notes:[],events:[],settings:{morning:true,deadlines:true,changes:true},read:false,sourceUrls:{}};
let state=window.dayflowPrivate.data||structuredClone(seed);
state={...structuredClone(seed),...state};
const bangkokDay=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Bangkok',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const currentDay=bangkokDay();
let page=location.hash==='#todos'?'tasks':'home',filter=location.hash==='#todos'?'todos':'pending',sourceFilter='all',query='',month=Number(currentDay.slice(5,7))-1,year=Number(currentDay.slice(0,4)),selectedDate=currentDay,weekDate=currentDay;
const app=document.getElementById('app'),modal=document.getElementById('modal');
let revision=window.dayflowPrivate.revision;
let saves=Promise.resolve(), todoDrafts=[];
function save(deletedTask){
  const snapshot=structuredClone(state);
  saves=saves.catch(()=>{}).then(()=>window.dayflowPrivate.request({action:'save',data:snapshot,deletedTask,revision})).then(result=>{revision=result.revision;return result});
  saves.catch(error=>toast('ยังไม่ได้บันทึก: '+error.message));
  return saves;
}
document.getElementById('lock-private').onclick=async ()=>{
  try{await saves.catch(()=>{});await window.dayflowPrivate.request({action:'lock'});location.href='/'}
  catch(error){toast(error.message)}
};
function toast(message){const el=document.getElementById('toast');el.textContent=message;el.classList.add('show');clearTimeout(window.toastTimer);window.toastTimer=setTimeout(()=>el.classList.remove('show'),3200)}
function sourceLogo(s){return `<span class="source-logo ${s}">${sources[s].mark}</span>`}
function dueDate(t){return new Date(t.due+':00+07:00')}
function overdue(t){return Boolean(t.due)&&t.status!=='submitted'&&dueDate(t)<now}
function today(t){return t.due.startsWith(currentDay)&&t.status!=='submitted'}
function dateLabel(s,full=false){return new Date(s.slice(0,10)+'T12:00:00+07:00').toLocaleDateString('th-TH',{day:'numeric',month:'short',...(full?{year:'numeric'}:{})})}
function priority(t){
  const palette=[['#FDE7E5','#A12C24'],['#FFEBD7','#9B4707'],['#FFF4C5','#786007'],['#E1F4E5','#23643D']];
  const [bg,fg]=palette[Number(t.level)]||palette[3];
  return '<span class="pill" style="background:'+bg+';color:'+fg+'">'+(['สูงสุด','สูง','ปานกลาง','ต่ำสุด'][t.level]||'ต่ำสุด')+'</span>';
}
function deadline(t){if(t.lineTodo&&t.status==='submitted')return '<span class="pill green">เสร็จแล้ว</span>';if(!t.due)return t.lineTodo?priority(t):'<span class="pill gray">ไม่กำหนดวัน</span>';if(t.status==='submitted')return '<span class="pill green">'+icon('check')+'ส่งแล้ว</span>';if(overdue(t))return '<span class="pill red">'+icon('alert')+'เลยกำหนด</span>';if(today(t))return '<span class="pill orange">'+icon('clock')+'ส่งวันนี้</span>';return '<span class="pill gray">'+dateLabel(t.due)+'</span>'}
const navItems=[['home','home','ภาพรวม'],['tasks','tasks','งานทั้งหมด'],['calendar','calendar','ปฏิทิน & ตารางสอบ'],['notes','note','โน้ตของฉัน'],['sources','link','แหล่งข้อมูล']];
function renderNav(){document.getElementById('navigation').innerHTML=navItems.map(([id,ic,label])=>`<button class="nav-item ${page===id?'active':''}" data-page="${id}" ${page===id?'aria-current="page"':''}>${icon(ic)}<span>${label}</span>${id==='tasks'?`<span class="nav-count">${state.tasks.filter(t=>t.status!=='submitted').length}</span>`:''}</button>`).join('');document.getElementById('crumb').textContent=navItems.find(n=>n[0]===page)?.[2]||(page==='notifications'?'การแจ้งเตือน':'ค้นหา');document.querySelector('.notification-dot').hidden=state.read}
function heading(title,subtitle,button='task'){return `<div class="page-heading"><div><div class="eyebrow">YOUR PERSONAL STUDY SPACE</div><h1>${title}</h1><p class="subtitle">${subtitle}</p></div>${button?`<button class="btn btn-primary" data-add="${button}">${icon('plus')}${button==='task'?'เพิ่มงาน':button==='note'?'เพิ่มโน้ต':'เพิ่มอีเวนต์'}</button>`:''}</div>`}
function taskRow(t){return `<div class="task-row ${t.status==='submitted'?'completed':''}"><button class="task-check ${t.status==='submitted'?'checked':''}" data-toggle="${t.id}" aria-label="${t.status==='submitted'?'ยกเลิกสถานะส่งแล้ว':'ทำเครื่องหมายว่าส่งแล้ว'}: ${esc(t.title)}" aria-pressed="${t.status==='submitted'}">${t.status==='submitted'?icon('check'):''}</button><div class="task-main"><button class="task-title" data-task="${t.id}">${esc(t.title)}</button><div class="task-meta"><span class="course-tag ${t.course.startsWith('ELF')?'green':t.course.startsWith('MATH')?'orange':''}">${esc(t.course)}</span><span>·</span>${t.lineTodo?(t.fromWeb?'ส่วนตัว':'LINE')+(t.due?priority(t):''):sourceLogo(t.source)+'<span class="source-name">'+sources[t.source].name+'</span>'}${t.status==='doing'?'<span>· กำลังทำ</span>':t.status==='ready'?'<span>· ทำเสร็จ รอส่ง</span>':''}</div></div><div class="task-deadline">${deadline(t)}<small>${!t.due?'ไม่กำหนดวัน':today(t)||overdue(t)?(overdue(t)?dateLabel(t.due)+' · ':'')+t.due.slice(11)+' น.':t.due.slice(11)+' น.'}</small></div></div>`}
function filteredTasks(){return state.tasks.filter(t=>sourceFilter==='all'||t.source===sourceFilter).filter(t=>filter==='all'||filter==='todos'&&t.lineTodo&&t.status!=='submitted'||filter==='pending'&&t.status!=='submitted'||filter==='today'&&today(t)||filter==='overdue'&&overdue(t)||filter==='submitted'&&t.status==='submitted').sort((a,b)=>filter==='todos'?a.level-b.level:a.due&&b.due?dueDate(a)-dueDate(b):Number(!!b.due)-Number(!!a.due))}
function tabs(){return `<div class="tabs" style="overflow-x:auto">${[['pending','ยังไม่ส่ง'],['todos','To-do'],['today','ส่งวันนี้'],['overdue','เลยกำหนด'],['submitted','ส่งแล้ว']].map(([v,l])=>`<button class="tab ${filter===v?'active':''}" data-filter="${v}">${l}</button>`).join('')}</div>${filter==='todos'?todoToolbar():''}`}
function noteCard(n){return `<button class="note-card" data-note="${n.id}"><div class="note-top"><span>${icon('note')} &nbsp;${esc(n.tag)}</span>${icon('pin')}</div><h3>${esc(n.title)}</h3><p>${esc(n.body)}</p></button>`}
function demoStrip(){return `<div class="demo-strip">${icon('info')}<span>ยังไม่ได้เชื่อมต่อเว็บเรียน งานและโน้ตในหน้านี้อยู่ในพื้นที่ส่วนตัว</span></div>`}
function timeline(events){return events.length?events.map(e=>`<button class="timeline-item" data-event="${e.id}" style="width:100%;text-align:left"><span class="timeline-time">${esc(e.time)}</span><div class="timeline-detail"><strong>${esc(e.title)}</strong><small>${esc(e.place)}</small></div></button>`).join(''):'<div class="empty">วันนี้ยังไม่มีอีเวนต์</div>'}
function nextExam(){return state.events.filter(e=>e.kind==='exam'&&e.date>=currentDay).sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time))[0]}
function daysUntil(e){return Math.round((new Date(e.date+'T00:00:00+07:00')-new Date(currentDay+'T00:00:00+07:00'))/86400000)}
function examCard(){const e=nextExam();return `<section class="exam-card"><div class="exam-heading">${icon('book')}สอบครั้งถัดไป <span style="margin-left:auto;font-size:12px">${e?sources[e.source].name:''}</span></div>${e?`<h3>${esc(e.title)}</h3><p>${dateLabel(e.date)} · ${esc(e.time)} – ${esc(e.end)} น.</p><p>${esc(e.place)}</p><div class="exam-bottom"><span class="exam-days">อีก <strong>${daysUntil(e)}</strong> วัน</span><button class="text-btn" data-event="${e.id}">ดูรายละเอียด</button></div>`:'<p>ยังไม่มีตารางสอบที่กำลังจะถึง</p>'}</section>`}
function renderHome(){const pending=state.tasks.filter(t=>t.status!=='submitted'),countToday=state.tasks.filter(today).length,countOverdue=state.tasks.filter(overdue).length;return `${heading('สวัสดี <span class="greeting-sun">☀</span>',new Date(currentDay+'T12:00:00+07:00').toLocaleDateString('th-TH',{weekday:'long',day:'numeric',month:'long',year:'numeric'})+' · ค่อย ๆ ทำไป ทีละอย่าง')}<section class="hero"><div class="hero-content"><div class="hero-kicker"><span></span>A LITTLE CLARITY, EVERY DAY</div><h2>ทุกเรื่องเรียน อยู่ในจังหวะของคุณ</h2><p>${countToday?`วันนี้มี ${countToday} งานรอส่ง`:'ยังไม่มีงานที่ต้องส่งวันนี้'}${countOverdue?` และ ${countOverdue} งานที่เลยกำหนด`:''}<br>เริ่มจากสิ่งสำคัญ แล้วให้วันนี้เบาลงอีกนิด</p><button class="btn btn-lime" data-focus="today">${icon('tasks')}ดูงานที่ต้องโฟกัส</button></div><div class="hero-art" aria-hidden="true"><div class="orbit three"></div><div class="orbit"></div><div class="orbit two"></div><span class="star">✳</span><span class="star small">✦</span><div class="float-card"><div class="art-caption">ONE THING AT A TIME</div><div class="art-title">You’ve got this.</div><div class="art-line"></div><div class="art-line" style="width:60%"></div></div><div class="art-check">${icon('check')}</div></div></section><div class="stats">${[['pending','tasks','งานที่ยังไม่ส่ง',pending.length,'งาน','จากทุกแหล่งข้อมูล',''],['today','clock','ต้องส่งวันนี้',countToday,'งาน','จัดเวลาไว้ให้พร้อม','urgent'],['overdue','alert','เลยกำหนดแล้ว',countOverdue,'งาน','เช็กว่ายังส่งได้หรือไม่','overdue'],['submitted','check','ส่งเรียบร้อย',state.tasks.length-pending.length,'งาน','เก่งมาก ไปต่อกันเลย','done']].map(([f,i,l,n,u,h,c])=>`<button class="stat ${c}" data-focus="${f}"><div class="stat-label">${l}${icon(i)}</div><div class="stat-number">${n}<span>${u}</span></div><div class="stat-note">${h}</div></button>`).join('')}</div><div class="dashboard-columns"><div class="left-column"><div class="section-heading"><h2>งานที่ต้องใส่ใจ <span>ไม่พลาดทุกเดดไลน์</span></h2><button class="text-btn" data-page="tasks">ดูงานทั้งหมด</button></div><section class="panel">${tabs()}${filteredTasks().slice(0,4).map(taskRow).join('')||(filter==='todos'?todoEmpty():'<div class="empty">ไม่มีงานในหมวดนี้ พักหายใจได้เลย 🌿</div>')}${filteredTasks().length>4?'<div class="panel-footer"><button class="text-btn" data-page="tasks" data-keep="yes">ดูงานที่เหลือทั้งหมด</button></div>':''}</section><section class="notes-section"><div class="section-heading"><h2>จดไว้ ไม่ต้องจำ</h2><button class="text-btn" data-add="note">+ เพิ่มโน้ต</button></div><div class="notes-grid">${state.notes.slice(0,2).map(noteCard).join('')||'<button class="note-card" data-add="note">+ เขียนโน้ตแรกของคุณ</button>'}</div></section></div><aside class="right-column"><div class="section-heading"><h2>สัปดาห์นี้</h2><button class="text-btn" data-page="calendar">ดูปฏิทิน</button></div><section class="week-card"><div class="week-header">${new Date(currentDay+'T12:00:00+07:00').toLocaleDateString('th-TH',{month:'long',year:'numeric'})}<span>7 วันข้างหน้า</span></div><div class="week-strip">${Array.from({length:7},(_,i)=>{const day=new Date(currentDay+'T12:00:00+07:00');day.setDate(day.getDate()+i);const key=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Bangkok',year:'numeric',month:'2-digit',day:'2-digit'}).format(day);return `<button class="day ${weekDate===key?'today':''}" data-week="${key}"><span>${day.toLocaleDateString('th-TH',{weekday:'short'})}</span><strong>${day.getDate()}</strong><span class="day-dot" style="${state.events.some(e=>e.date===key)?'':'visibility:hidden'}"></span></button>`}).join('')}</div><div class="timeline"><div class="timeline-heading">${weekDate===currentDay?'ตารางวันนี้':dateLabel(weekDate)}</div>${timeline(state.events.filter(e=>e.date===weekDate))}</div></section>${examCard()}</aside></div>${demoStrip()}`}
function renderTasks(){return `${heading('งานทั้งหมด','ทุกงาน ทุกวิชา จากทุกเว็บเรียน ในมุมเดียว')}<div class="toolbar"><select id="source-filter" class="filter-select" aria-label="กรองตามแหล่งข้อมูล"><option value="all">ทุกแหล่งข้อมูล</option>${Object.entries(sources).map(([k,s])=>`<option value="${k}" ${sourceFilter===k?'selected':''}>${s.name}</option>`).join('')}</select><span class="small-label" style="align-self:center">${filter==='todos'?'เรียงตามความสำคัญ':'เรียงตามกำหนดส่ง'} · ${filteredTasks().length} งาน</span></div><section class="panel">${tabs()}${filteredTasks().map(taskRow).join('')||(filter==='todos'?todoEmpty():'<div class="empty">ยังไม่มีงานในหมวดนี้</div>')}</section>${demoStrip()}`}
function renderNotes(){return `${heading('โน้ตของฉัน','เก็บไอเดีย สรุปบทเรียน และเรื่องเล็ก ๆ ที่ไม่อยากลืม','note')}<div class="all-notes">${state.notes.map(noteCard).join('')||'<div class="empty">เริ่มจดโน้ตแรกของคุณได้เลย</div>'}</div>`}
function renderCalendar(){const days=new Date(year,month+1,0).getDate(),start=(new Date(year,month,1).getDay()+6)%7;let cells=Array(start).fill('<div class="calendar-cell blank"></div>');for(let i=1;i<=days;i++){const d=`${year}-${String(month+1).padStart(2,'0')}-${String(i).padStart(2,'0')}`,ev=state.events.filter(e=>e.date===d),ts=state.tasks.filter(t=>t.due.startsWith(d));cells.push(`<button class="calendar-cell ${d===currentDay?'today':''} ${d===selectedDate?'selected':''}" data-date="${d}" aria-label="${dateLabel(d)} ${ts.length} งาน ${ev.length} อีเวนต์"><span class="date">${i}</span>${ev.slice(0,2).map(e=>`<span class="calendar-chip ${e.kind==='exam'?'exam':''}">${esc(e.title)}</span>`).join('')}${ts.length?`<span class="calendar-chip">${ts.length} งานกำหนดส่ง</span>`:''}</button>`)}while(cells.length%7)cells.push('<div class="calendar-cell blank"></div>');const ev=state.events.filter(e=>e.date===selectedDate),ts=state.tasks.filter(t=>t.due.startsWith(selectedDate));return `${heading('ปฏิทิน & ตารางสอบ','เห็นภาพล่วงหน้า จะได้มีเวลาเตรียมตัว','event')}<div class="section-heading calendar-heading"><div class="calendar-toolbar"><button class="icon-btn" data-month="-1" aria-label="เดือนก่อน">${icon('left')}</button><strong>${new Date(year,month,1).toLocaleDateString('th-TH',{month:'long',year:'numeric'})}</strong><button class="icon-btn" data-month="1" aria-label="เดือนถัดไป">${icon('right')}</button><button class="btn btn-light" data-cal-today>วันนี้</button></div></div><section class="panel"><div class="calendar-grid">${['จันทร์','อังคาร','พุธ','พฤหัส','ศุกร์','เสาร์','อาทิตย์'].map(x=>`<div class="calendar-dayname">${x}</div>`).join('')}${cells.join('')}</div></section><section class="calendar-detail"><div class="section-heading"><h2>${dateLabel(selectedDate,true)}</h2><button class="text-btn" data-add="event">+ เพิ่มอีเวนต์วันนี้</button></div><div class="panel">${ts.map(taskRow).join('')}${ev.length?`<div style="padding:20px">${timeline(ev)}</div>`:''}${!ts.length&&!ev.length?'<div class="empty">วันนี้ว่างอยู่ ยังไม่มีงานหรืออีเวนต์</div>':''}</div></section>${demoStrip()}`}
function renderSources(){return `${heading('แหล่งข้อมูล','เรียนหลายเว็บ แต่ตามงานได้จากที่เดียว',false)}<div class="info-banner">${icon('info')}<span>หน้านี้แสดงตัวอย่างการรวมข้อมูล ยังไม่มีการเข้าสู่ระบบหรือดึงข้อมูลจริง คุณสามารถบันทึก URL ของเว็บไว้เตรียมเชื่อมต่อภายหลังได้</span></div><div class="source-grid">${['classroom','prof','reg'].map(s=>`<section class="source-card">${sourceLogo(s)}<h2>${sources[s].name}</h2><span class="pill gray">ยังไม่เชื่อมต่อ</span><p>${sources[s].description}</p><div class="small-label">${s==='reg'?state.events.filter(e=>e.source===s).length+' อีเวนต์':state.tasks.filter(t=>t.source===s).length+' งาน'}</div><button class="btn btn-light" data-source="${s}">${state.sourceUrls[s]?'ดูการตั้งค่า':'ตั้งค่าแหล่งข้อมูล'}</button></section>`).join('')}</div>`}
function renderNotifications(){const alerts=[];if(state.settings.deadlines){state.tasks.filter(overdue).forEach(t=>alerts.push({title:'มีงานเลยกำหนดที่ยังไม่ส่ง',body:t.title+' · กำหนดส่ง '+dateLabel(t.due),id:t.id,icon:'alert'}));state.tasks.filter(today).forEach(t=>alerts.push({title:'อย่าลืมส่งงานวันนี้',body:t.title+' · ก่อน '+t.due.slice(11)+' น.',id:t.id,icon:'clock'}))}const exam=nextExam();if(state.settings.morning&&exam)alerts.push({title:exam.title+' อีก '+daysUntil(exam)+' วัน',body:dateLabel(exam.date)+' เวลา '+exam.time+' น. · เริ่มแบ่งเวลาอ่านได้แล้ว',event:exam.id,icon:'book'});return `${heading('การแจ้งเตือน','สิ่งสำคัญที่ควรรู้ ก่อนจะกลายเป็นเรื่องด่วน',false)}<div class="info-banner">${icon('info')}<span>ตัวอย่างการเตือนภายในแอป ยังไม่ส่ง Push, LINE หรือแจ้งเตือนเมื่อปิดเว็บ การตั้งค่าด้านล่างมีผลกับตัวอย่างในหน้านี้</span></div><div class="section-heading"><h2>อัปเดตสำหรับคุณ</h2><button class="text-btn" id="read-all">${state.read?'อ่านทั้งหมดแล้ว':'ทำเครื่องหมายว่าอ่านแล้ว'}</button></div><section class="panel">${alerts.map(a=>`<button class="notice-row" style="text-align:left;width:100%" ${a.id?`data-task="${a.id}"`:`data-event="${a.event}"`}><div class="notice-icon">${icon(a.icon)}</div><div><strong>${esc(a.title)}</strong><p>${esc(a.body)}</p><small>แจ้งเตือนในแอป</small></div></button>`).join('')||'<div class="empty">ไม่มีการแจ้งเตือนตามการตั้งค่าปัจจุบัน</div>'}</section><section class="panel settings-box"><div class="section-heading"><h2>เลือกสิ่งที่อยากให้เตือน</h2><span class="pill gray">ตัวอย่าง</span></div>${[['morning','สรุปภาพรวมและสอบที่กำลังจะถึง','แสดงสอบครั้งถัดไปในรายการแจ้งเตือน'],['deadlines','งานใกล้ส่งและงานค้าง','แสดงงานส่งวันนี้และงานที่เลยกำหนด']].map(([k,t,d])=>`<label class="setting-row"><div><strong>${t}</strong><p>${d}</p></div><input type="checkbox" class="switch" data-setting="${k}" ${state.settings[k]?'checked':''} aria-label="${t}"></label>`).join('')}</section>`}
function renderSearch(){const q=query.toLowerCase(),tasks=state.tasks.filter(t=>(t.title+t.course+t.description).toLowerCase().includes(q)),notes=state.notes.filter(n=>(n.title+n.body+n.tag).toLowerCase().includes(q)),events=state.events.filter(e=>(e.title+e.place).toLowerCase().includes(q));return `${heading('ผลการค้นหา','ค้นหาข้ามงาน โน้ต และตารางของคุณ',false)}<p class="search-summary">พบ ${tasks.length+notes.length+events.length} รายการสำหรับ “${esc(query)}”</p><div class="search-results">${tasks.length?`<h3>งาน</h3><section class="panel">${tasks.map(taskRow).join('')}</section>`:''}${notes.length?`<h3>โน้ต</h3><div class="all-notes">${notes.map(noteCard).join('')}</div>`:''}${events.length?`<h3>อีเวนต์</h3><section class="panel" style="padding:20px">${timeline(events)}</section>`:''}${!tasks.length&&!notes.length&&!events.length?'<div class="empty">ไม่พบรายการ ลองค้นหาด้วยชื่อวิชาหรือคำอื่น</div>':''}</div>`}
function render(){renderNav();app.innerHTML=({home:renderHome,tasks:renderTasks,notes:renderNotes,calendar:renderCalendar,sources:renderSources,notifications:renderNotifications,search:renderSearch}[page]||renderHome)()}
function navigate(p){page=p;if(p!=='search'){query='';document.getElementById('search').value=''}closeMenu();render();window.scrollTo({top:0,behavior:'instant'})}
function showModal(title,body){document.getElementById('modal-content').innerHTML=`<div class="modal-header"><h2>${title}</h2><button class="icon-btn" data-close aria-label="ปิด">${icon('close')}</button></div><div class="modal-body">${body}</div>`;modal.showModal()}
const id=()=>crypto.randomUUID();
function taskForm(existing){const t=existing||{title:'',course:'',due:currentDay+'T23:59',status:'todo',description:'',source:'manual',duration:''};showModal(existing?'แก้ไขงาน':'เพิ่มงานใหม่',`<form id="task-form" data-id="${existing?.id||''}"><label class="form-field">ชื่องาน<input name="title" maxlength="140" required value="${esc(t.title)}" placeholder="เช่น Lab 4: Lists & Dictionaries"></label><label class="form-field">วิชา / หมวดหมู่<input name="course" maxlength="60" required value="${esc(t.course)}" placeholder="เช่น CP · Python"></label><label class="form-field">กำหนดส่ง (เวลาไทย)<input name="due" type="datetime-local" ${t.lineTodo?'':'required'} value="${esc(t.due)}"></label><div class="form-grid"><label class="form-field">สถานะ<select name="status">${[['todo','ยังไม่เริ่ม'],['doing','กำลังทำ'],['ready','ทำเสร็จ รอส่ง'],['submitted','ส่งแล้ว']].map(([v,l])=>`<option value="${v}" ${t.status===v?'selected':''}>${l}</option>`).join('')}</select></label><label class="form-field">เวลาที่คาดว่าจะใช้<input name="duration" value="${esc(t.duration)}" maxlength="40" placeholder="เช่น 1 ชั่วโมง"></label></div><label class="form-field">รายละเอียด<textarea name="description" maxlength="5000" placeholder="สิ่งที่ต้องทำ หรือข้อมูลประกอบ">${esc(t.description)}</textarea></label><p>รายการนี้บันทึกใน Dayflow เท่านั้น ไม่ส่งงานไปยังเว็บเรียน</p><div class="modal-actions"><button type="button" class="btn btn-light" data-close>ยกเลิก</button><button type="submit" class="btn btn-primary">บันทึกงาน</button></div></form>`)}
function taskDetail(taskId){const t=state.tasks.find(t=>t.id===taskId);if(!t)return;showModal(esc(t.title),`${deadline(t)}<div class="detail-label">รายวิชา</div><div class="detail-value">${esc(t.course)}</div><div class="detail-label">กำหนดส่ง</div><div class="detail-value">${t.due?dateLabel(t.due,true)+' · '+t.due.slice(11)+' น. (เวลาไทย)':'ยังไม่กำหนดวัน'}</div><div class="detail-label">แหล่งข้อมูล</div><div class="detail-value">${t.lineTodo?(t.fromWeb?'ส่วนตัว':'LINE'):sources[t.source].name}</div><div class="detail-label">รายละเอียด${t.duration?' · ใช้เวลาประมาณ '+esc(t.duration):''}</div><p class="detail-description">${esc(t.description)||'ยังไม่มีรายละเอียด'}</p><label class="form-field">สถานะใน Dayflow<select data-status="${t.id}">${[['todo','ยังไม่เริ่ม'],['doing','กำลังทำ'],['ready','ทำเสร็จแล้ว รอส่ง'],['submitted','ส่งแล้ว']].map(([v,l])=>`<option value="${v}" ${v===t.status?'selected':''}>${l}</option>`).join('')}</select></label><p>การเปลี่ยนสถานะไม่ใช่การส่งงานจริง และไม่เปลี่ยนข้อมูลในเว็บเรียน</p><div class="modal-actions"><button class="btn btn-danger" data-delete-task="${t.id}" aria-label="ลบงาน">${icon('trash')}</button><button class="btn btn-light" data-edit-task="${t.id}">แก้ไขงาน</button><button class="btn btn-primary" data-close>เรียบร้อย</button></div>`)}
function noteForm(noteId){const n=state.notes.find(n=>n.id===noteId)||{title:'',body:'',tag:''};showModal(noteId?'โน้ตของฉัน':'จดอะไรไว้สักหน่อย',`<form id="note-form" data-id="${noteId||''}"><label class="form-field">หัวข้อ<input name="title" maxlength="140" required value="${esc(n.title)}" placeholder="เรื่องที่อยากจำ"></label><label class="form-field">หมวดหมู่ / วิชา<input name="tag" maxlength="60" value="${esc(n.tag)}" placeholder="เช่น ส่วนตัว หรือ CP · Python"></label><label class="form-field">เนื้อหา<textarea name="body" maxlength="15000" style="min-height:180px" placeholder="เขียนได้เต็มที่เลย...">${esc(n.body)}</textarea></label><div class="modal-actions">${noteId?`<button type="button" class="btn btn-danger" data-delete-note="${noteId}">ลบโน้ต</button>`:''}<button type="button" class="btn btn-light" data-close>ยกเลิก</button><button type="submit" class="btn btn-primary">บันทึกโน้ต</button></div></form>`)}
function eventForm(){showModal('เพิ่มอีเวนต์',`<form id="event-form"><label class="form-field">ชื่ออีเวนต์<input name="title" maxlength="140" required placeholder="เช่น นัดทำงานกลุ่ม"></label><label class="form-field">วันที่<input name="date" type="date" required value="${selectedDate}"></label><div class="form-grid"><label class="form-field">เริ่ม (เวลาไทย)<input name="time" type="time" required value="09:00"></label><label class="form-field">สิ้นสุด<input name="end" type="time" required value="10:00"></label></div><label class="form-field">สถานที่<input name="place" maxlength="150" placeholder="เช่น หอสมุด มข."></label><label class="form-field">ประเภท<select name="kind"><option value="event">นัดหมาย / อีเวนต์</option><option value="exam">สอบ</option><option value="class">เรียน</option><option value="focus">เวลาโฟกัส</option></select></label><label class="form-field">บันทึกไปที่<select name="destination"><option value="private">เฉพาะส่วนตัว</option><option value="public">ปฏิทินส่วนรวม (ทุกคนเห็น)</option></select></label><label class="form-field" id="event-public-course" hidden>วิชา / กลุ่ม<input name="course" maxlength="80" placeholder="เช่น CS ปี 1"></label><p id="event-save-error" role="alert"></p><div class="modal-actions"><button type="button" class="btn btn-light" data-close>ยกเลิก</button><button type="submit" class="btn btn-primary">บันทึกอีเวนต์</button></div></form>`);
  const form = document.getElementById('event-form');
  const destination = form.elements.destination;
  const course = form.elements.course;
  const button = form.querySelector('[type=submit]');
  destination.addEventListener('change', () => {
    const isPublic = destination.value === 'public';
    document.getElementById('event-public-course').hidden = !isPublic;
    course.required = isPublic;
    button.textContent = isPublic ? 'เผยแพร่ลงส่วนรวม' : 'บันทึกอีเวนต์';
  });
  form.addEventListener('submit', saveEvent);
}
async function saveEvent(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const {destination, course, ...data} = Object.fromEntries(
    [...new FormData(form)].map(([key,value]) => [key,value.trim()])
  );
  const error = form.querySelector('[role=alert]');
  if (form.dataset.saving) return;
  if (!data.title || data.end <= data.time || (destination === 'public' && !course)) {
    error.textContent = 'กรอกชื่ออีเวนต์ วิชา / กลุ่ม (ถ้าเผยแพร่) และเวลาสิ้นสุดหลังเวลาเริ่ม';
    return;
  }
  error.textContent = '';
  form.dataset.saving = 'true';
  const fields = [...form.elements];
  fields.forEach(field => field.disabled = true);
  form.dataset.eventId ||= id();
  const record = {id:form.dataset.eventId,source:'manual',...data};
  try {
    if (destination === 'public') {
      const response = await fetch('/api/dayflow', {
        method:'POST', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({
          id:record.id, title:data.title, date:data.date, time:data.time, course,
          kind:data.kind === 'exam' ? 'exam' : 'event',
          details:[data.place,'สิ้นสุด '+data.end+' น.'].filter(Boolean).join(' · '),
        }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.id) throw Error(result?.error || 'เผยแพร่ไม่สำเร็จ กรุณาลองใหม่');
      modal.close();
      toast('เผยแพร่ลงปฏิทินส่วนรวมแล้ว');
      return;
    }
    state.events.push(record);
    try { await save(); }
    catch (err) {
      state.events = state.events.filter(item => item.id !== record.id);
      throw err;
    }
    selectedDate = data.date;
    year = Number(data.date.slice(0,4));
    month = Number(data.date.slice(5,7))-1;
    modal.close();
    render();
    toast('บันทึกลงตารางส่วนตัวแล้ว');
  } catch (err) {
    error.textContent = err.message || 'บันทึกไม่สำเร็จ กรุณาลองใหม่';
  } finally {
    delete form.dataset.saving;
    fields.forEach(field => field.disabled = false);
  }
}
function eventDetail(eventId){const e=state.events.find(e=>e.id===eventId);if(!e)return;showModal(esc(e.title),`<span class="pill ${e.kind==='exam'?'orange':'green'}">${e.kind==='exam'?'ตารางสอบ':'อีเวนต์'}</span><div class="detail-label">วันและเวลา</div><div class="detail-value">${dateLabel(e.date,true)}<br>${esc(e.time)} – ${esc(e.end)} น. (เวลาไทย)</div><div class="detail-label">สถานที่</div><div class="detail-value">${esc(e.place)||'ไม่ได้ระบุ'}</div><div class="detail-label">แหล่งข้อมูล</div><div class="detail-value">${sources[e.source].name}</div>${/^e[1-4]$/.test(e.id)?'<p>นี่เป็นข้อมูลตัวอย่าง วันที่ เวลา และห้องเรียนไม่ได้ดึงจาก REG KKU จริง</p>':''}<div class="modal-actions"><button class="btn btn-danger" data-delete-event="${e.id}">ลบอีเวนต์</button><button class="btn btn-primary" data-close>เรียบร้อย</button></div>`)}
function sourceDetail(s){showModal(sources[s].name,`${sourceLogo(s)} <span class="pill gray">ยังไม่เชื่อมต่อ</span><p>${sources[s].description}</p><form id="source-form" data-source="${s}"><label class="form-field">URL ของเว็บ<input name="url" type="url" required value="${esc(state.sourceUrls[s]||'')}" placeholder="https://..."></label><p>บันทึกลิงก์ไว้เท่านั้น ยังไม่เข้าสู่ระบบหรืออ่านข้อมูลจากเว็บ และไม่ต้องกรอกรหัสผ่าน</p><div class="modal-actions"><button type="button" class="btn btn-light" data-close>ปิด</button><button type="submit" class="btn btn-primary">บันทึก URL</button></div></form>`)}
function confirmDelete(kind,recordId){const labels={task:'งาน',note:'โน้ต',event:'อีเวนต์'};showModal('ลบ'+labels[kind]+'นี้?',`<p>รายการจะถูกลบจากต้นแบบในเบราว์เซอร์นี้ ไม่มีผลต่อข้อมูลในเว็บเรียน</p><div class="modal-actions"><button class="btn btn-light" data-close>ยกเลิก</button><button class="btn btn-danger" data-confirm-delete="${kind}" data-id="${recordId}">ยืนยันการลบ</button></div>`)}
function closeMenu(){document.getElementById('sidebar').classList.remove('open');document.getElementById('scrim').classList.remove('show')}
document.addEventListener('click',e=>{const el=e.target.closest('button,a');if(!el)return;const d=el.dataset;if(d.page){if((d.page==='tasks'||d.page==='home')&&page!==d.page&&!d.keep){filter='pending';sourceFilter='all'}navigate(d.page)}else if(d.filter){filter=d.filter;render();if(filter==='todos')refreshTodos()}else if(d.focus){filter=d.focus;sourceFilter='all';navigate('tasks')}else if(d.add){if(d.add==='task')taskForm();else if(d.add==='note')noteForm();else eventForm()}else if(d.task)taskDetail(d.task);else if(d.toggle){const t=state.tasks.find(t=>t.id===d.toggle);t.status=t.status==='submitted'?'todo':'submitted';save();render();toast(t.status==='submitted'?(t.lineTodo?'ทำเสร็จแล้ว':'บันทึกสถานะส่งแล้วใน Dayflow'):'เปลี่ยนกลับเป็นยังไม่ส่งแล้ว')}else if(d.note)noteForm(d.note);else if(d.event)eventDetail(d.event);else if(d.source)sourceDetail(d.source);else if('close'in d)modal.close();else if(d.editTask){modal.close();taskForm(state.tasks.find(t=>t.id===d.editTask))}else if(d.deleteTask)confirmDelete('task',d.deleteTask);else if(d.deleteNote)confirmDelete('note',d.deleteNote);else if(d.deleteEvent)confirmDelete('event',d.deleteEvent);else if(d.confirmDelete){const key={task:'tasks',note:'notes',event:'events'}[d.confirmDelete];state[key]=state[key].filter(r=>r.id!==d.id);save(key==='tasks'?d.id:undefined);modal.close();render();toast('ลบรายการแล้ว')}else if(d.week){weekDate=d.week;render()}else if(d.date){selectedDate=d.date;render()}else if(d.month){month+=Number(d.month);if(month>11){month=0;year++}if(month<0){month=11;year--}render()}else if('calToday'in d){month=Number(currentDay.slice(5,7))-1;year=Number(currentDay.slice(0,4));selectedDate=currentDay;render()}else if(el.id==='read-all'){state.read=true;save();render();toast('ทำเครื่องหมายว่าอ่านทั้งหมดแล้ว')}else if(el.id==='menu-btn'){document.getElementById('sidebar').classList.toggle('open');document.getElementById('scrim').classList.toggle('show')}else if(el.id==='bell-btn'||el.id==='profile-btn')navigate('notifications')});
document.getElementById('scrim').onclick=closeMenu;
document.querySelector('.brand').onclick=(e)=>{e.preventDefault();navigate('home')};
document.getElementById('search').addEventListener('input',e=>{query=e.target.value.trim();page=query?'search':'home';render()});
document.addEventListener('keydown',e=>{if(e.key==='/'&&!['INPUT','TEXTAREA','SELECT'].includes(document.activeElement.tagName)&&!modal.open){e.preventDefault();document.getElementById('search').focus()}if(e.key==='Escape')closeMenu()});
document.addEventListener('change',e=>{if(e.target.id==='source-filter'){sourceFilter=e.target.value;render()}if(e.target.dataset.status){state.tasks.find(t=>t.id===e.target.dataset.status).status=e.target.value;save();render();toast('บันทึกสถานะแล้ว')}if(e.target.dataset.setting){state.settings[e.target.dataset.setting]=e.target.checked;save();render()}});
document.addEventListener('submit',e=>{const form=e.target;if(!['task-form','note-form','source-form'].includes(form.id))return;e.preventDefault();const data=Object.fromEntries(new FormData(form));for(const key of Object.keys(data))data[key]=data[key].trim();if(('title'in data&&!data.title)||(form.id==='task-form'&&!data.course)){toast('กรุณากรอกชื่อและวิชาให้ครบ');return}if(form.id==='task-form'){const existing=state.tasks.find(t=>t.id===form.dataset.id);if(existing)Object.assign(existing,data);else state.tasks.push({id:id(),source:'manual',...data})}else if(form.id==='note-form'){const existing=state.notes.find(n=>n.id===form.dataset.id);data.tag=data.tag||'ส่วนตัว';data.date='8 ธ.ค.';if(existing)Object.assign(existing,data);else state.notes.unshift({id:id(),...data})}else if(form.id==='source-form'){try{const u=new URL(data.url);if(!['http:','https:'].includes(u.protocol))throw Error();state.sourceUrls[form.dataset.source]=u.href}catch{toast('กรุณาใช้ URL ที่ขึ้นต้นด้วย https:// หรือ http://');return}}save();modal.close();render();toast(form.id==='source-form'?'บันทึก URL แล้ว · ยังไม่ได้เชื่อมต่อจริง':'บันทึกเรียบร้อยแล้ว')});
modal.addEventListener('click',e=>{if(e.target===modal){const r=modal.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)modal.close()}});
render();

const originalTaskDetail=taskDetail, originalEventDetail=eventDetail;
function shareButton(draft){
  const button=document.createElement('button');
  button.className='btn btn-light';
  button.textContent='แชร์รายการนี้ขึ้นส่วนรวม';
  button.onclick=()=>{sessionStorage.setItem('dayflow.draft',JSON.stringify(draft));location.href='/'};
  document.querySelector('#modal .modal-body').append(button);
}
taskDetail=function(id){
  originalTaskDetail(id);
  const t=state.tasks.find(item=>item.id===id);
  if(t?.due)shareButton({title:t.title,course:t.course,date:t.due.slice(0,10),time:t.due.slice(11,16),details:t.description,kind:'task'});
};
eventDetail=function(id){
  originalEventDetail(id);
  const e=state.events.find(item=>item.id===id);
  if(e)shareButton({title:e.title,course:e.course||'',date:e.date,time:e.time,details:e.place||'',kind:e.kind==='exam'?'exam':'event'});
};
async function importShared(){
  const raw=sessionStorage.getItem('dayflow.import');
  if(!raw)return;
  try{
    const item=JSON.parse(raw);
    if(![...state.tasks,...state.events].some(record=>record.sharedId===item.id)){
      const base={id:crypto.randomUUID(),title:item.title,course:item.course,source:'manual',sharedId:item.id};
      if(item.kind==='task')state.tasks.push({...base,due:item.date+'T'+item.time,status:'todo',description:item.details,duration:''});
      else state.events.push({...base,date:item.date,time:item.time,end:item.time,kind:item.kind,place:item.details});
    }
    await save();
    sessionStorage.removeItem('dayflow.import');
    selectedDate=item.date;year=Number(item.date.slice(0,4));month=Number(item.date.slice(5,7))-1;
    navigate('calendar');toast('เพิ่มเข้าตารางส่วนตัวแล้ว');
  }catch(error){toast('นำเข้าไม่สำเร็จ: '+error.message)}
}
importShared();

function todoEmpty(){
  return '<div class="empty">ยังไม่มี To-do ที่บันทึกไว้<br>เพิ่มหลายงานได้ในครั้งเดียว หรือเลือกความสำคัญให้ครบใน LINE</div>';
}
function todoToolbar(){
  return `<div style="padding:16px;border-bottom:1px solid var(--line);background:#f7faf5">
    <div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap">
      <button class="btn btn-primary" data-todo-new>＋ เพิ่ม To-do</button>
      <button class="text-btn" data-todo-refresh>รีเฟรชจาก LINE</button>
    </div>
    ${todoDrafts.map((d,i)=>`<button data-resume="${i}" class="btn btn-light" style="display:block;white-space:normal;width:100%;text-align:left;margin-top:12px;overflow-wrap:anywhere">ร่างจาก LINE · ${d.titles.length} งาน · ${esc(d.titles[0])} — เลือกความสำคัญต่อ ›</button>`).join('')}
  </div>`;
}
let refreshId=0;
async function refreshTodos(manual=false){
  const requestId=++refreshId;
  const prior=saves;
  try{
    await prior;
    const result=await window.dayflowPrivate.request({action:'todoState'});
    if(requestId!==refreshId||prior!==saves||filter!=='todos'||modal.open)return;
    revision=result.revision;
    state={...structuredClone(seed),...result.data};
    todoDrafts=result.drafts;
    render();
    if(manual)toast('อัปเดต To-do แล้ว');
  } catch(error){toast(error.message)}
}
function composeTodos(value=''){
  showModal('เพิ่ม To-do ส่วนตัว',`<form id="todo-editor">
    <label class="form-field">หนึ่งงานต่อบรรทัด · สูงสุด 12 งาน<textarea required rows="6" maxlength="1800" placeholder="อ่านหนังสือ&#10;ทำแบบฝึกหัด">${esc(value)}</textarea></label>
    <p class="small-label">เลือกแยกความสำคัญทีละงาน หรือบันทึกทั้งหมดที่ระดับต่ำสุด</p>
    <p role="alert"></p><div class="modal-actions" style="flex-wrap:wrap">
    <button type="button" class="btn btn-light" data-low>ไม่แยก · บันทึกเลย</button>
    <button class="btn btn-primary">แยกทีละงาน</button></div></form>`);
  const form=modal.querySelector('#todo-editor');
  function start(low){
    const titles=form.querySelector('textarea').value.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
    if(!titles.length||titles.length>12||titles.some(s=>s.length>140)){
      form.querySelector('[role=alert]').textContent='กรอก 1–12 งาน ความยาวไม่เกินงานละ 140 ตัวอักษร';return;
    }
    if(low)saveTodos({titles},titles.map(()=>3));
    else chooseTodo({titles},[]);
  }
  form.onsubmit=e=>{e.preventDefault();start(false)};
  form.querySelector('[data-low]').onclick=()=>start(true);
}
function chooseTodo(draft,levels){
  const {titles}=draft;
  if(!levels){
    showModal('แยกความสำคัญไหม?',`<ol>${titles.map(s=>'<li>'+esc(s)+'</li>').join('')}</ol>
    <p>ถ้าไม่แยก ทุกงานจะอยู่ระดับต่ำสุด</p><p role="alert"></p><div class="modal-actions" style="flex-wrap:wrap">
    <button class="btn btn-light" data-low>ไม่แยก · บันทึกเลย</button><button class="btn btn-primary" data-start>แยกทีละงาน</button></div>`);
    modal.querySelector('[data-start]').onclick=()=>chooseTodo(draft,[]);
    modal.querySelector('[data-low]').onclick=()=>saveTodos(draft,titles.map(()=>3));
    return;
  }
  const i=levels.length;
  showModal('งานที่ '+(i+1)+' จาก '+titles.length,`<h3 style="overflow-wrap:anywhere">${esc(titles[i])}</h3>
    <p>${i+1===titles.length?'เลือกระดับเพื่อบันทึกทั้งชุด':'เลือกความสำคัญของงานนี้'}</p>
    <div style="display:grid;gap:10px;margin-top:16px">${[0,1,2,3].map(n=>`<button class="btn btn-light" data-level="${n}">${priority({level:n})}</button>`).join('')}</div>
    <p role="alert"></p><button class="text-btn" data-back>ย้อนกลับ</button>`);
  modal.querySelector('[data-back]').onclick=()=>i?chooseTodo(draft,levels.slice(0,-1)):draft.rev?chooseTodo(draft,null):composeTodos(titles.join('\n'));
  modal.querySelectorAll('[data-level]').forEach(b=>b.onclick=()=>{
    const next=levels.concat(Number(b.dataset.level));
    if(next.length===titles.length)saveTodos(draft,next);
    else chooseTodo(draft,next);
  });
}
async function saveTodos(draft,levels){
  ++refreshId;
  const buttons=modal.querySelectorAll('button');
  buttons.forEach(b=>b.disabled=true);
  const alert=modal.querySelector('[role=alert]');
  try{
    await saves;
    const items=draft.titles.map((title,i)=>({title,level:levels[i]}));
    const result=await window.dayflowPrivate.request({action:'addTodos',items,rev:draft.rev});
    revision=result.revision;
    state={...structuredClone(seed),...result.data};
    todoDrafts=todoDrafts.filter(d=>d.rev!==draft.rev);
    modal.close();
    filter='todos';sourceFilter='all';navigate('tasks');
    toast(result.count?'บันทึกแล้ว '+result.count+' งาน':'มีงานเหล่านี้แล้ว');
    refreshTodos();
  }catch(error){buttons.forEach(b=>b.disabled=false);alert.textContent=error.message}
}
document.addEventListener('click',e=>{
  const button=e.target.closest('button');
  if(!button)return;
  if(button.hasAttribute('data-todo-new'))composeTodos();
  if(button.hasAttribute('data-todo-refresh'))refreshTodos(true);
  const draft=todoDrafts[button.dataset.resume];
  if(draft)chooseTodo(draft,draft.levels);
});
function openTodoLink(){
  const value=new URLSearchParams(location.hash.slice(1)).get('addTodos');
  if(value&&!modal.open){
    history.replaceState(null,'',location.pathname+location.search+'#todos');
    filter='todos';sourceFilter='all';navigate('tasks');
    composeTodos(value.slice(0,1800));
  }else if(filter==='todos')refreshTodos();
}
window.addEventListener('hashchange',openTodoLink);
window.addEventListener('focus',()=>{if(filter==='todos'&&!modal.open)refreshTodos()});
openTodoLink();
