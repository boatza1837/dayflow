import { handleCallback } from "@vercel/queue";
import { neon } from "@neondatabase/serverless";
import { deliver } from "../lib/store.js";
export default {
  fetch: handleCallback(async (message) => {
    await deliver(neon(process.env.DATABASE_URL), message);
  }),
};
