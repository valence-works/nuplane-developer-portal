// The dashboard owns these tables. This reader is pinned to the provider image.
const { Database, OPEN_READONLY } = require('@louislam/sqlite3')
function reportError(error) {
  if (error.code === 'SQLITE_CANTOPEN' ||
      (error.code === 'SQLITE_ERROR' && /no such (table|column):/.test(error.message))) {
    console.log(JSON.stringify({ uninitialized: true }))
  } else process.exitCode = 1
}

const db = new Database('/app/data/kuma.db', OPEN_READONLY, error => {
  if (error) {
    reportError(error)
    return
  }
  db.configure('busyTimeout', 1500)
  db.all(`SELECT id, name, description, type, url, method, interval, maxretries, maxredirects,
  accepted_statuscodes_json AS codes, active, auth_method AS auth, CASE WHEN trim(COALESCE(headers,'')) <> '' THEN 1 ELSE 0 END AS hasHeaders,
  CASE WHEN trim(COALESCE(body,'')) <> '' THEN 1 ELSE 0 END AS hasBody,
  COALESCE(upside_down,0) AS upsideDown, proxy_id AS proxyId,
  parent, (SELECT count(*) FROM monitor_notification WHERE monitor_id=monitor.id) AS notifications,
  (SELECT CASE WHEN status=1 THEN 'Up' WHEN status=0 THEN 'Down' ELSE 'Unknown' END
   FROM heartbeat WHERE monitor_id=monitor.id ORDER BY id DESC LIMIT 1) AS state,
  (SELECT strftime('%Y-%m-%dT%H:%M:%fZ',time) FROM heartbeat
   WHERE monitor_id=monitor.id ORDER BY id DESC LIMIT 1) AS observedAt
  FROM monitor ORDER BY id LIMIT 2`, (queryError, rows) => {
    if (queryError) reportError(queryError)
    else console.log(JSON.stringify({ rows }))
    db.close()
  })
})
