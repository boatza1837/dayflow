const gate = document.getElementById('private-gate');
const workspace = document.getElementById('private-workspace');
let account;
async function privateRequest(body) {
  const response = await fetch('/api/private', body ? {
    method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body),
  } : {});
  const data = await response.json().catch(() => { throw Error('เซิร์ฟเวอร์ตอบกลับผิดรูปแบบ (HTTP ' + response.status + ')'); });
  if (!response.ok) throw Error(data.error);
  return data;
}
function showForm(setup) {
  gate.innerHTML = '<h1>ตารางส่วนตัว</h1><p id="auth-guide"></p><div id="qr"></div><form><label class="form-field">รหัส 6 หลัก<input name="code" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="one-time-code" required></label><p role="alert"></p><button class="btn btn-primary">ยืนยันรหัส</button></form><p><a href="/">กลับปฏิทินส่วนรวม</a></p>';
  gate.querySelector('#auth-guide').textContent=setup
    ? 'สแกน QR ครั้งแรกด้วยแอป Authenticator หรือคัดลอกคีย์ด้านล่างเมื่อใช้เครื่องเดียวกัน แล้วใส่รหัสที่แอปแสดง'
    : 'ใส่รหัส Dayflow จากแอป Authenticator รหัสจะเปลี่ยนทุก 30 วินาที';
  if(setup){
    const img=document.createElement('img'); img.src=setup.qr;img.alt='QR สำหรับตั้งค่า Authenticator';
    const key=document.createElement('code');key.textContent=setup.secret;
    gate.querySelector('#qr').append(img,key);
  }
  const form=gate.querySelector('form');
  form.onsubmit=async event=>{
    event.preventDefault();const button=form.querySelector('button');button.disabled=true;
    try { await privateRequest({action:'verify',code:form.elements.code.value});location.reload(); }
    catch(error){form.querySelector('[role=alert]').textContent=error.message;button.disabled=false;}
  };
}
async function start() {
  try {
    account=await privateRequest();
    if (account.signedIn) {
      window.dayflowPrivate={ data:account.data, request:privateRequest };
      const script=document.createElement('script');script.src='/app.js';
      script.onload=()=>{workspace.hidden=false;gate.hidden=true;};
      script.onerror=()=>{gate.textContent='โหลดตารางส่วนตัวไม่สำเร็จ กรุณารีเฟรช';};
      document.body.append(script);
    } else if (account.enrolled) showForm();
    else {
      gate.innerHTML='<h1>ตั้งค่าตารางส่วนตัว</h1><p>ตั้งค่า Authenticator ครั้งแรกเพื่อป้องกันข้อมูลของคุณ พื้นที่นี้ผูกกับเบราว์เซอร์นี้ หากล้างคุกกี้หรือเปลี่ยนเครื่องจะเข้าพื้นที่เดิมไม่ได้</p><button class="btn btn-primary">สร้าง QR สำหรับ Authenticator</button><p role="alert"></p><a href="/">กลับปฏิทินส่วนรวม</a>';
      gate.querySelector('button').onclick=async event=>{
        event.target.disabled=true;
        try { showForm(await privateRequest({action:'enroll'})); }
        catch(error){gate.querySelector('[role=alert]').textContent=error.message;event.target.disabled=false;}
      };
    }
  } catch(error){gate.textContent=error.message;}
}
start();
