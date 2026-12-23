// Cloudflare D1 ovanpå Nodes inbyggda SQLite, för tester och lokal körning (proxy/local.mjs).
// Bara det som Workern använder: prepare().bind().all()/run()/first() och batch().
import { DatabaseSync } from "node:sqlite";
export function localD1(file = ":memory:") {
  const db = new DatabaseSync(file);
  if (file !== ":memory:") db.exec("PRAGMA journal_mode = WAL");
  // rows_written räknas här som ändrade rader. D1 räknar också indexen (4 för en ny match i stället för 1).
  const stmt = (sql, args = []) => ({
    sql, args,
    bind: (...a) => stmt(sql, a),
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    run: async () => ({ meta: { rows_written: Number(db.prepare(sql).run(...args).changes) } }),
    first: async () => db.prepare(sql).get(...args) ?? null,
  });
  return {
    prepare: sql => stmt(sql), raw: db,
    batch: async list => { const res = []; for (const s of list) res.push(/^\s*SELECT/i.test(s.sql) ? await s.all() : { results: [], ...(await s.run()) }); return res; },
  };
}
