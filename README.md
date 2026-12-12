# Dayflow

หน้าแรกเป็นปฏิทินส่วนรวม เปิดดูและเพิ่มรายการโดยไม่ต้องล็อกอิน ลิงก์ `/shared` เปิดหน้าเดียวกัน ส่วน `/personal` ต้องตั้งค่า Authenticator จาก QR ครั้งแรกและยืนยันรหัส 6 หลักก่อนใช้ ระบบล็อกเมื่อครบ 8 ชั่วโมงหรือกดล็อกเอง

## ติดตั้งบน Vercel

1. Import repo นี้ ตั้ง Framework Preset เป็น Other แล้วใช้ Output Directory `dist` ตาม `vercel.json` โดยไม่ต้องใส่ Build Command
2. สร้าง Neon Postgres แล้วรัน `schema.sql` ใน SQL Editor นำ connection string มาใส่เป็น `DATABASE_URL` ใน Vercel
3. รัน `npm install` และ `npx web-push generate-vapid-keys` บนเครื่อง แล้วใส่ค่า `VAPID_PUBLIC_KEY` และ `VAPID_PRIVATE_KEY` ใน Vercel เก็บ private key ไว้ฝั่งเซิร์ฟเวอร์และใช้คู่เดิมเมื่อ deploy ใหม่
4. Deploy หรือ Redeploy หลังตั้งค่า Environment Variables แล้ว เปิด URL ที่ผู้ใช้ทั่วไปเข้าถึงได้
5. ทดสอบเพิ่มรายการจากหน้าส่วนรวม ตั้งค่า QR ในหน้าส่วนตัว และกดนำเข้ารายการจากหน้าแรก ทดสอบ Push โดยเปิดแจ้งเตือนบนอุปกรณ์หนึ่ง แล้วเพิ่มรายการใหม่จากอีกอุปกรณ์

บน iPhone เปิดใน Safari → แชร์ → เพิ่มไปยังหน้าจอโฮม → เปิดจากไอคอน Dayflow → กดเปิดแจ้งเตือน ระบบแจ้งเตือนเฉพาะรายการใหม่ในส่วนรวม

เข้าเครื่องใหม่ด้วยรหัสบัญชีและรหัสล่าสุดจาก Authenticator เก็บรหัสบัญชีไว้ การสร้าง QR ใหม่เป็นการเริ่มบัญชีใหม่

[ตั้งค่า LINE OA และการแจ้งเตือน](docs/line-mvp.md) ที่ /reminders ใช้งานแยกจาก Web Push
