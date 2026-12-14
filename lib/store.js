import { send } from "@vercel/queue";
import { createHmac, createHash, randomUUID } from "node:crypto";
import { local, card, nextTime, cycles } from "./reminder.js";
export const digest = (s) => createHash("sha256").update(s).digest("hex");
export const ready = () =>
  !!(process.env.LINE_CHANNEL_SECRET && process.env.LINE_CHANNEL_ACCESS_TOKEN);
export const pinHash = pin => createHmac("sha256",process.env.LINE_CHANNEL_SECRET).update("pair:"+pin).digest("hex");
let init;
export function setup(sql) {
  return (init ??= sql
    .transaction([
      sql`CREATE TABLE IF NOT EXISTS df_links(owner uuid PRIMARY KEY REFERENCES dayflow_private(id), uid text UNIQUE, pin text UNIQUE, expires timestamptz)`,
      sql`CREATE TABLE IF NOT EXISTS df_todo_drafts(
        rev uuid PRIMARY KEY, owner uuid NOT NULL REFERENCES df_links(owner) ON DELETE CASCADE,
        actor text NOT NULL, titles jsonb NOT NULL, levels jsonb,
        expires timestamptz NOT NULL DEFAULT now()+interval '24 hours')`,
      sql`CREATE TABLE IF NOT EXISTS df_alerts(id uuid PRIMARY KEY, owner uuid REFERENCES dayflow_private(id),group_id text,title text NOT NULL,at bigint NOT NULL,cycle text NOT NULL, anchor int,rev uuid NOT NULL,state text NOT NULL,created timestamptz default now())`,
      sql`CREATE INDEX IF NOT EXISTS df_alert_owner ON df_alerts(owner,at)`,
      sql`CREATE INDEX IF NOT EXISTS df_alert_group ON df_alerts(group_id,at)`,
      sql`CREATE TABLE IF NOT EXISTS df_pair_limits(actor text PRIMARY KEY, started timestamptz NOT NULL, tries int NOT NULL)`,
      sql`CREATE TABLE IF NOT EXISTS df_wakes(owner uuid REFERENCES df_links(owner) ON DELETE CASCADE,slot bigint,PRIMARY KEY(owner,slot))`,
      sql`CREATE TABLE IF NOT EXISTS df_calendar_sent(owner uuid REFERENCES df_links(owner) ON DELETE CASCADE,key text,deadline bigint,PRIMARY KEY(owner,key))`,
      sql`CREATE TABLE IF NOT EXISTS df_hooks(event text PRIMARY KEY,created timestamptz default now())`,
    ])
    .catch((e) => {
      init = null;
      throw e;
    }));
}
export async function line(endpoint, body, key) {
  const res = await fetch("https://api.line.me/v2/bot/message/" + endpoint, {
    method: "POST",
    headers: {
      Authorization: "Bearer " + process.env.LINE_CHANNEL_ACCESS_TOKEN,
      "Content-Type": "application/json",
      ...(key ? { "X-Line-Retry-Key": key } : {}),
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(8000),
  });
  if (
    !res.ok &&
    !(
      key &&
      res.status === 409 &&
      res.headers.has("x-line-accepted-request-id")
    )
  )
    throw Error("LINE HTTP " + res.status);
}
export async function enqueue(id, rev, at) {
  const delaySeconds = Math.max(
    1,
    Math.min(432000, Math.ceil((at - Date.now()) / 1000)),
  );
  await send(
    "dayflow-reminders",
    { id, rev },
    { delaySeconds, retentionSeconds: 604800 },
  );
}
export async function draft(sql, owner, group, data) {
  if (
    !data ||
    typeof data.title !== "string" ||
    !data.title.trim() ||
    data.title.length > 120 ||
    !Number.isSafeInteger(data.at) ||
    data.at <= Date.now() ||
    data.at >= 4102444800000 ||
    !Object.hasOwn(cycles, data.cycle)
  )
    return;
  const [row] =
    await sql`INSERT INTO df_alerts(id,owner,group_id,title,at,cycle,anchor,rev,state)
 SELECT ${randomUUID()},${owner},${group},${data.title.trim()},${data.at},${data.cycle},${+local(data.at).slice(8, 10)},${randomUUID()},'draft'
 WHERE (SELECT count(*) FROM df_alerts WHERE owner=${owner} AND created>now()-interval '1 hour')<60 RETURNING *`;
  return row;
}
export async function change(
  sql,
  owner,
  group,
  id,
  rev,
  op,
  time,
  queue = enqueue,
) {
  const [r] =
    await sql`SELECT * FROM df_alerts WHERE owner=${owner} AND id=${id} AND rev=${rev} AND group_id IS NOT DISTINCT FROM ${group} AND state IN ('draft','waiting','sent','failed')`;
  if (!r) return;
  const stop = ["done", "cancel"].includes(op);
  if (
    (!stop && !["confirm", "later", "edit"].includes(op)) ||
    (op === "confirm" && r.state !== "draft")
  )
    return;
  const at =
    op === "later" ? Date.now() + 600000 : op === "edit" ? time : +r.at;
  if (
    !stop &&
    (!Number.isSafeInteger(at) || at <= Date.now() || at >= 4102444800000)
  )
    return;
  const state = stop
    ? op
    : r.state === "draft" && op === "edit"
      ? "draft"
      : "waiting";
  const version = randomUUID();
  if (state === "waiting") await queue(id, version, at);
  const [row] =
    await sql`UPDATE df_alerts SET state=${state},rev=${version},at=${at},anchor=${+local(at).slice(8, 10)} WHERE id=${id} AND rev=${rev} RETURNING *`;
  return row;
}
export async function deliver(sql, { id, rev }, queue = enqueue, push = line) {
  const [r] =
    await sql`SELECT a.*,l.uid FROM df_alerts a JOIN df_links l USING(owner) WHERE id=${id} AND rev=${rev} AND state='waiting' AND l.uid IS NOT NULL`;
  if (!r) return;
  const now = Date.now();
  if (+r.at > now) return queue(id, rev, +r.at);
  if (now - r.at > 86400000) {
    await sql`UPDATE df_alerts SET state='failed' WHERE id=${id} AND rev=${rev}`;
    return;
  }
  const next = nextTime(+r.at, r.cycle, r.anchor, now);
  // Keep a stable action version for recurring cards across push retries.
  const version = next
    ? digest(rev)
        .slice(0, 32)
        .replace(/(.{8})(.{4})(.{4})(.{4})(.{12})/, "$1-$2-$3-$4-$5")
    : rev;
  if (next) await queue(id, version, next);
  const message = card({ ...r, rev: version }, "ถึงเวลาแล้ว");
  if (next) {
    message.contents.footer.contents.splice(1, 1);
    message.contents.body.contents.push({
      type: "text",
      size: "xs",
      color: "#557647",
      text: "ปุ่มด้านล่างใช้กับรอบถัดไป",
    });
  }
  try {
    await push("push", { to: r.group_id || r.uid, messages: [message] }, rev);
  } catch (error) {
    if (!/^LINE HTTP (400|403|404)$/.test(error.message)) throw error;
    await sql`UPDATE df_alerts SET state='failed' WHERE id=${id} AND rev=${rev}`;
    return;
  }
  await sql`UPDATE df_alerts SET state=${next ? "waiting" : "sent"}, at=${next || +r.at},rev=${version} WHERE id=${id} AND rev=${rev} AND state='waiting'`;
}
