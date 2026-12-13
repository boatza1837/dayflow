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
  gate.innerHTML = '<h1>ตารางส่วนตัว</h1><p id="auth-guide"></p><p class="small-label">จำการเข้าสู่ระบบ 180 วันบนเบราว์เซอร์นี้ หากใช้เครื่องร่วมกับคนอื่น ให้กดล็อกตารางส่วนตัวเมื่อใช้เสร็จ</p><div id="qr"></div><form><label class="form-field" id="account-label">รหัสบัญชี Dayflow<input name="accountId" autocomplete="username" placeholder="รหัสที่บันทึกไว้ตอนสร้างบัญชี"></label><label class="form-field">รหัส 6 หลัก<input name="code" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="one-time-code" required></label><p role="alert"></p><button class="btn btn-primary">ยืนยันรหัส</button></form><p><button type="button" class="btn btn-light" id="create-account">สร้างบัญชีใหม่ / ขอ QR ใหม่</button></p><p><a href="/">กลับปฏิทินส่วนรวม</a></p>';
  gate.querySelector('#auth-guide').textContent=setup
    ? 'สแกน QR ครั้งแรกด้วยแอป Authenticator หรือคัดลอกคีย์ด้านล่างเมื่อใช้เครื่องเดียวกัน แล้วใส่รหัสที่แอปแสดง'
    : 'ใส่รหัส 6 หลักจาก Authenticator บัญชีเดิม เครื่องใหม่ให้กรอกรหัสบัญชี Dayflow ด้วย';
  const accountInput = gate.querySelector('[name=accountId]');
  gate.querySelector('#account-label').hidden = Boolean(setup);
  accountInput.required = !setup && !account.enrolled;
  gate.querySelector('#create-account').onclick = async event => {
    const button = event.currentTarget;
    button.disabled = true;
    try { showForm(await privateRequest({action:'enroll'})); }
    catch(error) { gate.querySelector('[role=alert]').textContent = error.message; button.disabled = false; }
  };
  if(setup){
    const img=document.createElement('img'); img.src=setup.qr;img.alt='QR สำหรับตั้งค่า Authenticator';
    const key=document.createElement('code');key.textContent=setup.secret;
    const label = document.createElement('p');
    label.textContent = 'เก็บรหัสบัญชีนี้ไว้สำหรับเข้าเครื่องอื่น';
    const accountId = document.createElement('code');
    accountId.textContent = setup.accountId;
    gate.querySelector('#qr').append(img,key,label,accountId);
  }
  const form=gate.querySelector('form');
  form.onsubmit=async event=>{
    event.preventDefault();const button=form.querySelector('button');button.disabled=true;
    try { await privateRequest({action:'verify',code:form.elements.code.value,setup:Boolean(setup),accountId:accountInput.value.trim()});if(sessionStorage.getItem('df.return')==='line'){sessionStorage.removeItem('df.return');location.replace('/reminders')}else location.reload(); }
    catch(error){form.querySelector('[role=alert]').textContent=error.message;button.disabled=false;}
  };
}
async function start() {
  try {
    account=await privateRequest();
    if (account.signedIn) {
      window.dayflowPrivate={ data:account.data, request:privateRequest };
      const script=document.createElement('script');script.src='/app.js';
      script.onload=()=>{
        workspace.hidden=false;gate.hidden=true;
        const button=document.createElement('button');
        button.className='nav-item';
        button.textContent='ดูรหัสบัญชี Dayflow';
        button.onclick=()=>window.prompt('เก็บรหัสนี้ไว้ใช้คู่กับ Authenticator เมื่อเข้าเครื่องอื่น',account.accountId);
        document.getElementById('lock-private')?.before(button);
      };
      script.onerror=()=>{gate.textContent='โหลดตารางส่วนตัวไม่สำเร็จ กรุณารีเฟรช';};
      document.body.append(script);
    } else showForm();
  } catch(error){gate.textContent=error.message;}
}
start();
