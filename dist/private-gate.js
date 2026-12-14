const gate = document.getElementById('private-gate');
const workspace = document.getElementById('private-workspace');
const hint = new URLSearchParams(location.hash.slice(1)).get('login');
if (hint) history.replaceState(null, '', location.pathname + location.search);
let account;
async function privateRequest(body) {
  const response = await fetch('/api/private', body ? {
    method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body),
  } : {});
  const data = await response.json().catch(() => { throw Error('เซิร์ฟเวอร์ตอบกลับผิดรูปแบบ (HTTP ' + response.status + ')'); });
  if (!response.ok) throw Error(data.error);
  return data;
}

function showForm(mode, setup) {
  const discover = mode === 'discover';
  gate.innerHTML = `
    <h1>ตารางส่วนตัว</h1>
    <p id="auth-guide" aria-live="polite"></p>
    <div id="qr"></div>
    <form>
      <label class="form-field">รหัส Authenticator 6 หลัก
        <input name="code" type="text" inputmode="numeric" pattern="[0-9]{6}" maxlength="6"
          autocomplete="one-time-code" placeholder="000000" required
          style="font-size:1.6rem;text-align:center;letter-spacing:.35em;font-variant-numeric:tabular-nums">
      </label>
      <p role="alert"></p>
      <button class="btn btn-primary" type="submit">ยืนยันรหัส</button>
    </form>
    <p class="small-label">ใช้พร้อมกันได้หลายเครื่อง จำการเข้าสู่ระบบ 180 วันต่อเบราว์เซอร์ หากใช้เครื่องร่วมกับคนอื่นให้กดล็อกเฉพาะเครื่องนี้เมื่อใช้เสร็จ</p>
    <p id="line-tip">เชื่อม LINE ไว้แล้ว? พิมพ์ “เข้าสู่ระบบ” ในแชตส่วนตัวกับ <a href="https://line.me/R/ti/p/%40508vqfqz">Dayflow</a> แล้วเปิดลิงก์เพื่อกรอกรหัสครั้งเดียว</p>
    <p><button type="button" class="btn btn-light" id="switch"></button></p>
    <p><button type="button" class="btn btn-light" id="create-account">สร้างบัญชีใหม่ด้วย QR</button></p>
    <p><a href="/">กลับปฏิทินส่วนรวม</a></p>`;
  const guide = gate.querySelector('#auth-guide');
  const form = gate.querySelector('form');
  const button = form.querySelector('button');
  const input = form.elements.code;
  const alert = form.querySelector('[role=alert]');
  const toggle = gate.querySelector('#switch');
  const create = gate.querySelector('#create-account');
  const defaultMode = account.enrolled ? 'known' : 'discover';
  guide.textContent = setup
    ? 'สแกน QR ด้วย Authenticator หรือคัดลอกคีย์ด้านล่าง แล้วกรอกรหัสที่แอปแสดงเพื่อสร้างบัญชีใหม่'
    : discover ? 'กรอกรหัสจาก Authenticator แล้วรอเลขเปลี่ยนอีกหนึ่งรอบเพื่อยืนยันบัญชีบนเครื่องนี้'
    : 'กรอกรหัสปัจจุบันจากแอป Authenticator เพื่อเปิดตารางของคุณ';
  gate.querySelector('#line-tip').hidden = !discover;
  if (discover) button.textContent = 'ถัดไป';
  toggle.textContent = mode === 'known' || mode === 'link' ? 'ใช้บัญชีอื่น' : 'กลับไปเข้าบัญชีเดิม';
  toggle.hidden = discover && !account.enrolled;
  toggle.onclick = () => showForm(mode === 'known' || mode === 'link' ? 'discover' : defaultMode);
  create.hidden = Boolean(setup);
  create.onclick = async () => {
    create.disabled = true;
    try { showForm('setup', await privateRequest({action:'enroll'})); }
    catch(error) { alert.textContent = error.message; create.disabled = false; }
  };
  if (setup) {
    const img = document.createElement('img');
    img.src = setup.qr;
    img.alt = 'QR สำหรับตั้งค่า Authenticator';
    const key = document.createElement('code');
    key.textContent = setup.secret;
    gate.querySelector('#qr').append(img,key);
  }
  let previous;
  form.onsubmit = async event => {
    event.preventDefault();
    if (button.disabled) return;
    const code = input.value;
    alert.textContent = '';
    if (discover && !previous) {
      previous = code;
      guide.textContent = 'รอให้เลขใน Authenticator เปลี่ยน แล้วกรอกรหัสรอบถัดไปของบัญชีเดิม';
      input.value = '';
      input.focus();
      button.textContent = 'ยืนยันรหัส';
      toggle.hidden = false;
      toggle.textContent = 'เริ่มกรอกใหม่';
      toggle.onclick = () => showForm('discover');
      return;
    }
    if (previous === code) {
      alert.textContent = 'รอเลขเปลี่ยนก่อน แล้วกรอกรหัสใหม่';
      input.select();
      return;
    }
    button.disabled = toggle.disabled = create.disabled = true;
    try {
      await privateRequest({action:'verify',code,setup:Boolean(setup),discover,previous,hint:mode==='link'?hint:undefined});
      if (sessionStorage.getItem('df.return') === 'line') {
        sessionStorage.removeItem('df.return');
        location.replace('/reminders');
      } else location.reload();
    } catch(error) {
      if (discover) {
        showForm('discover');
        gate.querySelector('[role=alert]').textContent = error.message;
      } else {
        alert.textContent = error.message;
        input.select();
        button.disabled = toggle.disabled = create.disabled = false;
      }
    }
  };
}
async function start() {
  try {
    account = await privateRequest();
    if (hint || !account.signedIn) return showForm(hint ? 'link' : account.enrolled ? 'known' : 'discover');
    window.dayflowPrivate = { data:account.data, revision:account.revision, request:privateRequest };
    const script = document.createElement('script');
    script.src = '/app.js';
    script.onload = () => { workspace.hidden=false; gate.hidden=true; };
    script.onerror = () => { gate.textContent='โหลดตารางส่วนตัวไม่สำเร็จ กรุณารีเฟรช'; };
    document.body.append(script);
  } catch(error) { gate.textContent=error.message; }
}
start();
