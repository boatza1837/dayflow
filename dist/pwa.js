let installPrompt, statusMessage;
const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.platform==='MacIntel' && navigator.maxTouchPoints>1);
const installed=()=>matchMedia('(display-mode: standalone)').matches || navigator.standalone;
const buttons=()=>[...document.querySelectorAll('[data-push]')];
const say=message=>{
  statusMessage=message;
  const output=document.querySelector('[data-pwa-status]');
  if(output) output.textContent=message;
};
let registration;
if ('serviceWorker' in navigator) registration=navigator.serviceWorker.register('/sw.js').catch(()=>null);
let config;
if(registration) config=fetch('/api/dayflow?mode=push').then(r=>r.ok?r.json():null).catch(()=>null);
window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();installPrompt=event;});
window.addEventListener('appinstalled',()=>say('ติดตั้ง Dayflow แล้ว'));
async function send(subscription, disable=false) {
  const response=await fetch('/api/dayflow?mode=push',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...subscription.toJSON(),disable})});
  if(!response.ok) throw Error('บันทึกการตั้งค่าแจ้งเตือนไม่สำเร็จ');
}
registration?.then(async reg=>{
  if(reg && await reg.pushManager?.getSubscription()) buttons().forEach(button=>button.textContent='ปิดแจ้งเตือน');
}).catch(()=>{});
document.addEventListener('click',async event=>{
  const button=event.target.closest('button');
  if(!button)return;
  if(button.matches('[data-install]')){
    if(installed())return say('กำลังใช้งานแอปที่ติดตั้งแล้ว');
    if(installPrompt){await installPrompt.prompt();installPrompt=null;return;}
    return say(isIOS?'เปิดใน Safari แล้วกด แชร์ → เพิ่มไปยังหน้าจอโฮม จากนั้นเปิด Dayflow จากไอคอน':'เปิดเมนูของเบราว์เซอร์ แล้วเลือก ติดตั้งแอป หรือ เพิ่มไปยังหน้าจอหลัก');
  }
  if(!button.matches('[data-push]'))return;
  if(isIOS&&!installed())return say('เพิ่ม Dayflow ลงหน้าจอโฮม แล้วเปิดจากไอคอนเพื่อเปิดแจ้งเตือน');
  if(!registration || !('Notification' in window) || !('PushManager' in window))return say('เบราว์เซอร์นี้ไม่รองรับ Push Notification');
  button.disabled=true;
  try {
    // Ask in the original click handler so iOS still sees a user gesture.
    const permission=Notification.permission==='default'?await Notification.requestPermission():Notification.permission;
    if(permission!=='granted')return say('ยังไม่ได้อนุญาตแจ้งเตือน ตรวจสิทธิ์ในตั้งค่าของเบราว์เซอร์');
    const registered=await registration;
    if(!registered)throw Error('เตรียมระบบแจ้งเตือนไม่สำเร็จ');
    const reg=await navigator.serviceWorker.ready;
    let subscription=await reg.pushManager.getSubscription();
    if(subscription && button.textContent==='ปิดแจ้งเตือน'){
      await send(subscription,true);await subscription.unsubscribe();
      buttons().forEach(b=>b.textContent='เปิดแจ้งเตือน');return say('ปิดแจ้งเตือนบนอุปกรณ์นี้แล้ว');
    }
    const {publicKey}=(await config)||{};
    if(!publicKey)throw Error('ระบบส่งแจ้งเตือนยังไม่ได้ตั้งค่าบนเซิร์ฟเวอร์');
    const key=Uint8Array.from(atob(publicKey.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
    subscription ||= await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});
    await send(subscription);
    buttons().forEach(b=>b.textContent='ปิดแจ้งเตือน');say('จะเตือนเมื่อมีรายการใหม่ในปฏิทินส่วนรวม');
  } catch(error){say(error.message);} finally{button.disabled=false;}
});
