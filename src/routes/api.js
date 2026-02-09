const express = require("express");
const { query } = require("../db");
const { requireAuth } = require("../middleware/auth");
const { requireRoles } = require("../middleware/rbac");
const { auditLog } = require("../audit");

const router = express.Router();

router.get("/me", requireAuth, (req, res) => {
  res.json(req.user);
});

router.post("/clients", requireAuth, requireRoles("ROLE_ADMIN","ROLE_MANAGER"), async (req, res) => {
  const p = req.body;
  const { rows } = await query(
    `insert into clients(last_name, first_name, middle_name, birth_date, phone, email, passport_series, passport_number)
     values($1,$2,$3,$4,$5,$6,$7,$8) returning *`,
    [p.last_name, p.first_name, p.middle_name || null, p.birth_date || null, p.phone || null, p.email || null, p.passport_series || null, p.passport_number || null]
  );
  await auditLog({ userId: req.user.id, action: "CREATE", entity: "CLIENT", entityId: String(rows[0].id), details: `Created client ${rows[0].last_name}` });
  res.status(201).json(rows[0]);
});

router.get("/clients", requireAuth, requireRoles("ROLE_ADMIN","ROLE_MANAGER"), async (req, res) => {
  const { rows } = await query(`select * from clients order by id desc`);
  res.json(rows);
});

router.post("/accounts", requireAuth, requireRoles("ROLE_ADMIN","ROLE_MANAGER"), async (req, res) => {
  const p = req.body;
  const { rows } = await query(
    `insert into accounts(client_id, account_number, currency, account_type)
     values($1,$2,$3,$4) returning *`,
    [p.client_id, p.account_number, p.currency || "RUB", p.account_type || "CURRENT"]
  );
  await auditLog({ userId: req.user.id, action: "CREATE", entity: "ACCOUNT", entityId: String(rows[0].id), details: `Created account ${rows[0].account_number}` });
  res.status(201).json(rows[0]);
});

router.get("/clients/:clientId/accounts", requireAuth, requireRoles("ROLE_ADMIN","ROLE_MANAGER"), async (req, res) => {
  const clientId = Number(req.params.clientId);
  const { rows } = await query(`select * from accounts where client_id=$1 order by id desc`, [clientId]);
  res.json(rows);
});

router.post("/credit-products", requireAuth, requireRoles("ROLE_ADMIN","ROLE_CREDIT_SPECIALIST"), async (req, res) => {
  const p = req.body;
  const { rows } = await query(
    `insert into credit_products(name, min_amount, max_amount, annual_rate, min_term_months, max_term_months, is_active)
     values($1,$2,$3,$4,$5,$6,$7) returning *`,
    [p.name, p.min_amount, p.max_amount, p.annual_rate, p.min_term_months, p.max_term_months, (p.is_active ?? true)]
  );
  await auditLog({ userId: req.user.id, action: "CREATE", entity: "CREDIT_PRODUCT", entityId: String(rows[0].id), details: `Created product ${rows[0].name}` });
  res.status(201).json(rows[0]);
});

router.get("/credit-products", requireAuth, requireRoles("ROLE_ADMIN","ROLE_CREDIT_SPECIALIST"), async (req, res) => {
  const { rows } = await query(`select * from credit_products order by id desc`);
  res.json(rows);
});

router.post("/loans", requireAuth, requireRoles("ROLE_ADMIN","ROLE_CREDIT_SPECIALIST"), async (req, res) => {
  const p = req.body;
  const prod = await query(`select * from credit_products where id=$1`, [p.product_id]);
  if (prod.rowCount === 0) return res.status(404).json({ detail: "Credit product not found" });

  const annualRate = prod.rows[0].annual_rate;
  const { rows } = await query(
    `insert into loans(client_id, product_id, principal, annual_rate, term_months, issued_at, outstanding_principal, linked_account_id)
     values($1,$2,$3,$4,$5,$6,$3,$7) returning *`,
    [p.client_id, p.product_id, p.principal, annualRate, p.term_months, p.issued_at, p.linked_account_id || null]
  );
  await auditLog({ userId: req.user.id, action: "CREATE", entity: "LOAN", entityId: String(rows[0].id), details: `Issued loan principal=${rows[0].principal}` });
  res.status(201).json(rows[0]);
});

router.get("/loans", requireAuth, requireRoles("ROLE_ADMIN","ROLE_CREDIT_SPECIALIST"), async (req, res) => {
  const { rows } = await query(`select * from loans order by id desc`);
  res.json(rows);
});

async function getAccount(id) {
  const r = await query(`select * from accounts where id=$1`, [id]);
  return r.rowCount ? r.rows[0] : null;
}

router.post("/operations", requireAuth, requireRoles("ROLE_ADMIN","ROLE_MANAGER","ROLE_CREDIT_SPECIALIST"), async (req, res) => {
  const p = req.body;
  const opType = p.operation_type;
  const amount = Number(p.amount);

  let status = "POSTED";

  if (opType === "DEPOSIT") {
    if (!p.to_account_id) status = "REJECTED";
    else {
      const acc = await getAccount(p.to_account_id);
      if (!acc) status = "REJECTED";
      else await query(`update accounts set balance = balance + $1 where id=$2`, [amount, p.to_account_id]);
    }
  } else if (opType === "WITHDRAWAL") {
    if (!p.from_account_id) status = "REJECTED";
    else {
      const acc = await getAccount(p.from_account_id);
      if (!acc || Number(acc.balance) < amount) status = "REJECTED";
      else await query(`update accounts set balance = balance - $1 where id=$2`, [amount, p.from_account_id]);
    }
  } else if (opType === "TRANSFER") {
    if (!p.from_account_id || !p.to_account_id) status = "REJECTED";
    else {
      const src = await getAccount(p.from_account_id);
      const dst = await getAccount(p.to_account_id);
      if (!src || !dst || Number(src.balance) < amount) status = "REJECTED";
      else {
        await query("begin");
        try {
          await query(`update accounts set balance = balance - $1 where id=$2`, [amount, p.from_account_id]);
          await query(`update accounts set balance = balance + $1 where id=$2`, [amount, p.to_account_id]);
          await query("commit");
        } catch (e) {
          await query("rollback");
          status = "REJECTED";
        }
      }
    }
  } else {
    // other types: just accept as POSTED (can be extended)
    status = "POSTED";
  }

  const ins = await query(
    `insert into operations(operation_type, from_account_id, to_account_id, amount, status, created_by, description)
     values($1,$2,$3,$4,$5,$6,$7) returning *`,
    [opType, p.from_account_id || null, p.to_account_id || null, amount, status, req.user.id, p.description || null]
  );

  await auditLog({
    userId: req.user.id,
    action: "OPERATION",
    entity: "OPERATION",
    entityId: String(ins.rows[0].id),
    details: `${opType} amount=${amount} status=${status}`
  });

  res.status(201).json(ins.rows[0]);
});

module.exports = router;
