import { readFile } from "node:fs/promises";
import pg from "pg";

// Some existing shops were initialized with db push. Only install the
// additive mail migration, without applying unrelated pending migrations.
if (process.env.VERCEL_ENV === "production") {
  const db = new pg.Client({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false },
    connectionTimeoutMillis: 12000,
  });
  await db.connect();
  try {
    await db.query("BEGIN");
    await db.query("SET LOCAL lock_timeout = '10s'");
    await db.query("SELECT pg_advisory_xact_lock(63187612)");
    const { rows } = await db.query(`SELECT to_regclass('public."OrderEmail"') AS existing`);
    if (!rows[0].existing) {
      const file = new URL("../prisma/migrations/20261030090000_order_email_history/migration.sql", import.meta.url);
      await db.query(await readFile(file, "utf8"));
    }
    await db.query('SELECT "id", "requestKey", "orderId", "from", "to", "subject", "html", "status", "sentAt" FROM "OrderEmail" LIMIT 0');
    await db.query("COMMIT");
  } finally {
    await db.end();
  }
}
