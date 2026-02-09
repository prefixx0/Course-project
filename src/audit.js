const { query } = require("./db");

async function auditLog({ userId = null, action, entity = null, entityId = null, details = null }) {
  await query(
    `insert into audit_log(user_id, action, entity, entity_id, details)
     values($1,$2,$3,$4,$5)`,
    [userId, action, entity, entityId, details]
  );
}

module.exports = { auditLog };
