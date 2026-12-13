import { handleCallback } from "@vercel/queue";
import { neon } from "@neondatabase/serverless";
import { runCalendar } from "../lib/calendar.js";
import { deliver } from "../lib/store.js";
export default {
  fetch: handleCallback(async (message) => {
    const sql=neon(process.env.DATABASE_URL);
    if (message.calendar) return runCalendar(sql,message.owner);
    await deliver(sql, message);
  }),
};
