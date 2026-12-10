self.addEventListener('push',event=>{
  let data={};
  try { data=event.data.json(); } catch {}
  event.waitUntil(self.registration.showNotification(data.title || 'Dayflow',{
    body:data.body || 'มีรายการใหม่ในปฏิทินส่วนรวม', icon:'/icon-192.png',
    tag:data.tag, data:{url:data.url},
  }));
});
self.addEventListener('notificationclick',event=>{
  event.notification.close();
  const path=event.notification.data?.url;
  const url=new URL(typeof path==='string'&&path.startsWith('/shared?')?path:'/',self.location.origin);
  event.waitUntil(self.clients.openWindow(url.href));
});
