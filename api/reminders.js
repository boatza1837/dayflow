import { pinHash } from "../lib/store.js";
import { randomInt } from "node:crypto";
import { neon } from "@neondatabase/serverless";
import { setup, digest, draft, change, ready } from "../lib/store.js";
import { stamp } from "../lib/reminder.js";
const json = (data, status = 200) =>
  Response.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
export async function web(req, sql) {
  const cookies = Object.fromEntries(
    (req.headers.get("cookie") || "")
      .split(";")
      .map((p) => p.trim().split("=")),
  );
  const owner = cookies.df_space;
  if (!/^[a-f0-9-]{36}$/.test(owner) || !cookies.df_session)
    return json({ signedIn: false }, 401);
  const [a] =
    await sql`SELECT data FROM dayflow_private WHERE id=${owner} AND confirmed AND session_hash=${digest(cookies.df_session)} AND session_until>now()`;
  if (!a) return json({ signedIn: false }, 401);
  await setup(sql);
  const [link] = await sql`SELECT uid FROM df_links WHERE owner=${owner}`;
  if (req.method === "GET") {
    const rows =
      await sql`SELECT id,title,at,cycle,rev,state,group_id IS NOT NULL AS grouped FROM df_alerts WHERE owner=${owner} AND state NOT IN ('draft','cancel') AND (at>${Date.now() - 30 * 86400000} OR state='waiting') ORDER BY at`;
    const choices = [
      ...(a.data?.tasks || [])
        .filter((t) => t.status !== "submitted")
        .map((t) => ({ title: t.title, due: t.due })),
      ...(a.data?.events || []).map((e) => ({
        title: e.title,
        due: e.date + "T" + e.time,
      })),
    ].filter((t) => stamp(t.due) > Date.now());
    return json({
      signedIn: true,
      ready: ready(),
      linked: !!link?.uid,
      rows,
      choices,
    });
  }
  if (
    req.method !== "POST" ||
    req.headers.get("origin") !== new URL(req.url).origin ||
    !req.headers.get("content-type")?.startsWith("application/json")
  )
    return json({}, 403);
  const b = await req.json();
  if (b.op === "unlink") {
    await sql.transaction([
      sql`DELETE FROM df_links WHERE owner=${owner}`,
      sql`UPDATE df_alerts SET state='cancel' WHERE owner=${owner} AND state IN ('waiting','draft')`,
    ]);
    return json({});
  }
  if (!ready()) return json({ error: "ยังไม่ได้เชื่อม LINE OA" }, 503);
  if (b.op === "pair" && !link?.uid) {
    const pin = String(randomInt(10000000, 100000000));
    const created = await sql`INSERT INTO df_links(owner,pin,expires) VALUES(${owner},${pinHash(pin)},now()+interval '5 minutes') ON CONFLICT(owner) DO UPDATE SET pin=excluded.pin,expires=excluded.expires WHERE df_links.uid IS NULL RETURNING owner`;
    if (!created.length) return json({error:"บัญชีนี้เชื่อม LINE แล้ว"},409);
    return json({ pin });
  }
  if (!link?.uid) return json({ error: "กรุณาผูกบัญชีก่อน" }, 403);
  let row;
  if (b.op === "add") {
    const r = await draft(sql, owner, null, { ...b, at: stamp(b.time) });
    if (r) row = await change(sql, owner, null, r.id, r.rev, "confirm");
  } else if (["edit", "cancel", "done", "later"].includes(b.op)) {
    const [r] =
      await sql`SELECT group_id FROM df_alerts WHERE id=${b.id} AND owner=${owner}`;
    if (r)
      row = await change(
        sql,
        owner,
        r.group_id,
        b.id,
        b.rev,
        b.op,
        stamp(b.time),
      );
  }
  return row
    ? json({ ok: true })
    : json({ error: "ตรวจเวลาที่เลือก หรือโหลดรายการใหม่หากมีการแก้ไขแล้ว" }, 400);
}
export default {
  async fetch(req) {
    try {
      return await web(req, neon(process.env.DATABASE_URL));
    } catch {
      return json({ error: "ระบบเตือนไม่พร้อม กรุณาลองอีกครั้ง" }, 503);
    }
  },
};
