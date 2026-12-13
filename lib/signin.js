import { createHmac, createHash } from 'node:crypto';
import { authenticator } from 'otplib';

export const uuid = /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export function loginHint(owner, expires = Date.now() + 300000) {
  const message = owner + '.' + expires;
  return message + '.' + createHmac('sha256', process.env.LINE_CHANNEL_SECRET)
    .update('dayflow-login:' + message).digest('hex');
}
export function readHint(value) {
  if (!process.env.LINE_CHANNEL_SECRET || typeof value !== 'string') return null;
  const [owner, expires] = value.split('.');
  return uuid.test(owner) && Number(expires) > Date.now() &&
    loginHint(owner, expires) === value ? owner : null;
}

// A bare six-digit TOTP isn't unique across accounts. Only compare pairs
// during device discovery. Never reveal which half matched.
export async function discover(sql, request, previous, current, now) {
  if (typeof previous !== 'string' || !/^\d{6}$/.test(previous) || previous === current) return {};
  const address = request.headers.get('x-vercel-forwarded-for') || request.headers.get('x-forwarded-for') || 'unknown';
  const actor = createHash('sha256').update('signin:' + address.split(',')[0].trim()).digest('hex');
  await sql`CREATE TABLE IF NOT EXISTS df_login_limits(actor text PRIMARY KEY, started timestamptz NOT NULL, tries integer NOT NULL)`;
  const allowed = await sql`INSERT INTO df_login_limits VALUES (${actor},now(),1)
    ON CONFLICT(actor) DO UPDATE SET
      started=CASE WHEN df_login_limits.started<now()-interval '5 minutes' THEN now() ELSE df_login_limits.started END,
      tries=CASE WHEN df_login_limits.started<now()-interval '5 minutes' THEN 1 ELSE df_login_limits.tries+1 END
    WHERE df_login_limits.tries<5 OR df_login_limits.started<now()-interval '5 minutes' RETURNING tries`;
  if (!allowed.length) return { limited:true };
  const rows = await sql`SELECT id,secret,last_step FROM dayflow_private WHERE confirmed`;
  const step = Math.floor(now / 30000);
  const currentOtp = authenticator.clone({epoch:step*30000,window:0});
  const previousOtp = authenticator.clone({epoch:(step-1)*30000,window:0});
  let match;
  for (const row of rows) {
    if (currentOtp.check(current,row.secret) && previousOtp.check(previous,row.secret)) {
      if (match) return {};
      match = row;
    }
  }
  return match && Number(match.last_step) < step-1 ? {id:match.id,step} : {};
}
