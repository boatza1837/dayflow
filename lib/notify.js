import webpush from 'web-push';
export async function notify(sql, item, origin) {
  const options = {
    TTL: 3600,
    timeout: 6000,
    vapidDetails: {
      subject: origin,
      publicKey: process.env.VAPID_PUBLIC_KEY,
      privateKey: process.env.VAPID_PRIVATE_KEY,
    },
  };
  if (!options.vapidDetails.publicKey || !options.vapidDetails.privateKey) return;
  const payload = JSON.stringify({
    title: 'Dayflow · รายการใหม่ในส่วนรวม',
    body: item.title + ' · ' + item.course,
    url: '/shared?date=' + item.date,
    tag: item.id,
  });
  let cursor = '';
  for (;;) {
    const rows = await sql`SELECT endpoint, subscription FROM dayflow_push
      WHERE endpoint > ${cursor} ORDER BY endpoint LIMIT 50`;
    if (!rows.length) break;
    await Promise.allSettled(rows.map(async ({ endpoint, subscription }) => {
      try {
        const request = webpush.generateRequestDetails(subscription, payload, options);
        const result = await fetch(endpoint, {
          method: 'POST', headers: request.headers, body: request.body,
          redirect: 'error', signal: AbortSignal.timeout(6000),
        });
        if ([404, 410].includes(result.status)) {
          await sql`DELETE FROM dayflow_push WHERE endpoint = ${endpoint}
            AND subscription = ${JSON.stringify(subscription)}::jsonb`;
        }
      } catch { /* A failed delivery does not undo the shared entry. */ }
    }));
    cursor = rows.at(-1).endpoint;
  }
}

