// One cookie per browser. Keep the original expiry when migrating legacy logins.
let initialized;
export function ensureSessions(sql) {
  return initialized ??= (async () => {
    await sql`CREATE TABLE IF NOT EXISTS dayflow_sessions (
      owner uuid NOT NULL REFERENCES dayflow_private(id) ON DELETE CASCADE,
      token_hash text NOT NULL,
      expires_at timestamptz NOT NULL,
      PRIMARY KEY(owner,token_hash)
    )`;
    await sql`CREATE INDEX IF NOT EXISTS dayflow_sessions_expiry ON dayflow_sessions(expires_at)`;
    await sql`WITH legacy AS (
      SELECT id,session_hash,session_until FROM dayflow_private
      WHERE session_hash IS NOT NULL FOR UPDATE
    ), migrated AS (
      INSERT INTO dayflow_sessions(owner,token_hash,expires_at)
      SELECT id,session_hash,session_until FROM legacy WHERE session_until>now()
      ON CONFLICT DO NOTHING
    )
    UPDATE dayflow_private p SET session_hash=NULL,session_until=NULL
    FROM legacy l WHERE p.id=l.id AND p.session_hash=l.session_hash`;
  })().catch(error=>{ initialized=undefined; throw error; });
}

export async function readAccount(sql,owner,tokenHash) {
  if (!owner) return;
  await ensureSessions(sql);
  const [row]=await sql`SELECT p.confirmed, s.owner IS NOT NULL AS authenticated,
    CASE WHEN s.owner IS NOT NULL THEN md5(p.id::text || coalesce(p.data::text,'')) END AS revision,
    CASE WHEN s.owner IS NOT NULL THEN p.data END AS data
    FROM dayflow_private p LEFT JOIN dayflow_sessions s ON s.owner=p.id
      AND p.confirmed AND s.token_hash=${tokenHash} AND s.expires_at>now()
    WHERE p.id=${owner}`;
  return row;
}
