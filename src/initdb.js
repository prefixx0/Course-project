require("dotenv").config();
const fs = require("fs");
const path = require("path");
const { pool, query } = require("./db");
const { hashPassword } = require("./auth");
const { logger } = require("./logger");

async function main() {
  const schemaPath = path.join(process.cwd(), "sql", "schema.sql");
  const sql = fs.readFileSync(schemaPath, "utf-8");

  logger.info("Applying schema.sql ...");
  await query(sql);

  logger.info("Seeding roles ...");
  await query(`insert into roles(name) values
    ('ROLE_ADMIN'),
    ('ROLE_MANAGER'),
    ('ROLE_CREDIT_SPECIALIST')
    on conflict (name) do nothing;`);

  const adminRole = await query(`select id from roles where name='ROLE_ADMIN'`);
  const roleId = adminRole.rows[0].id;

  const existing = await query(`select id from app_users where username='admin'`);
  if (existing.rowCount === 0) {
    const hash = await hashPassword("admin123");
    await query(`insert into app_users(username, password_hash, role_id) values($1,$2,$3)`, ["admin", hash, roleId]);
    logger.info("Created default admin: admin / admin123");
  } else {
    logger.info("Admin already exists");
  }

  await pool.end();
}

main().catch(async (e) => {
  console.error(e);
  try { await pool.end(); } catch {}
  process.exit(1);
});
