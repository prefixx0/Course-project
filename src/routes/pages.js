const express = require("express");
const { query } = require("../db");
const { requireAuth } = require("../middleware/auth");
const { requireRoles } = require("../middleware/rbac");
const { auditLog } = require("../audit");
const { hashPassword } = require("../auth");

const router = express.Router();

function msgFromQuery(req) {
  const t = req.query?.t;
  const text = req.query?.m;
  if (!t || !text) return null;
  if (t !== "ok" && t !== "err") return null;
  return { type: t, text };
}

router.get("/", (req, res) => {
  res.render("login", { title: "Вход", error: null, user: null });
});

router.get("/dashboard", requireAuth, (req, res) => {
  res.render("dashboard", { title: "Панель", user: req.user });
});


/* CLIENTS */
router.get("/clients_page", requireAuth, requireRoles("ROLE_ADMIN", "ROLE_MANAGER"), async (req, res) => {
  const { rows } = await query(
    `select id, last_name, first_name, middle_name, phone, email
     from clients order by id desc limit 200`
  );
  const table = rows.map(r => [r.id, `${r.last_name} ${r.first_name} ${r.middle_name || ""}`.trim(), r.phone || "", r.email || ""]);

  const form = {
    action: "/clients_page",
    submitText: "Создать клиента",
    fields: [
      { name: "last_name", label: "Фамилия", required: true, width: "w3", placeholder: "Иванов" },
      { name: "first_name", label: "Имя", required: true, width: "w3", placeholder: "Иван" },
      { name: "middle_name", label: "Отчество", required: false, width: "w3", placeholder: "Иванович" },
      { name: "birth_date", label: "Дата рождения", type: "date", required: false, width: "w3" },
      { name: "phone", label: "Телефон", required: false, width: "w3", placeholder: "+79990000000" },
      { name: "email", label: "Email", type: "email", required: false, width: "w3", placeholder: "ivanov@mail.ru" },
      { name: "passport_series", label: "Паспорт серия", required: false, width: "w3", placeholder: "1234" },
      { name: "passport_number", label: "Паспорт номер", required: false, width: "w3", placeholder: "567890" }
    ]
  };

  res.render("list", {
    title: "Клиенты",
    subtitle: "Карточки клиентов и контактные данные.",
    user: req.user,
    headers: ["ID", "ФИО", "Телефон", "Email"],
    rows: table,
    form,
    message: msgFromQuery(req)
  });
});

router.post("/clients_page", requireAuth, requireRoles("ROLE_ADMIN", "ROLE_MANAGER"), async (req, res) => {
  const p = req.body;
  if (!p.last_name || !p.first_name) {
    return res.redirect("/clients_page?t=err&m=" + encodeURIComponent("Фамилия и имя обязательны"));
  }

  const ins = await query(
    `insert into clients(last_name, first_name, middle_name, birth_date, phone, email, passport_series, passport_number)
     values($1,$2,$3,$4,$5,$6,$7,$8)
     returning id, last_name`,
    [p.last_name, p.first_name, p.middle_name || null, p.birth_date || null, p.phone || null, p.email || null, p.passport_series || null, p.passport_number || null]
  );

  await auditLog({
    userId: req.user.id,
    action: "CREATE",
    entity: "CLIENT",
    entityId: String(ins.rows[0].id),
    details: `Created client ${ins.rows[0].last_name}`
  });

  res.redirect("/clients_page?t=ok&m=" + encodeURIComponent("Клиент создан"));
});

/* ACCOUNTS */
router.get("/accounts_page", requireAuth, requireRoles("ROLE_ADMIN", "ROLE_MANAGER"), async (req, res) => {
  const clients = await query(`select id, last_name, first_name, middle_name from clients order by id desc limit 500`);
  const clientOpts = clients.rows.map(c => ({ value: c.id, label: `${c.last_name} ${c.first_name} ${c.middle_name || ""}`.trim() }));

  const { rows } = await query(
    `select a.id, a.account_number, a.currency, a.balance, a.status, a.account_type,
            c.last_name, c.first_name, c.middle_name
     from accounts a join clients c on c.id=a.client_id
     order by a.id desc limit 200`
  );
  const table = rows.map(r => [r.id, r.account_number, r.currency, r.balance, r.status, `${r.last_name} ${r.first_name} ${r.middle_name || ""}`.trim()]);

  const form = {
    action: "/accounts_page",
    submitText: "Открыть счет",
    fields: [
      { name: "client_id", label: "Клиент", type: "select", required: true, width: "w6", options: clientOpts.length ? clientOpts : [{ value: "", label: "Сначала создайте клиента" }] },
      { name: "account_number", label: "Номер счета", required: true, width: "w3", placeholder: "40817810..." },
      { name: "currency", label: "Валюта", type: "select", required: true, width: "w3", options: [{ value: "RUB", label: "RUB" }, { value: "USD", label: "USD" }, { value: "EUR", label: "EUR" }] },
      { name: "account_type", label: "Тип", type: "select", required: true, width: "w3", options: [{ value: "CURRENT", label: "CURRENT" }, { value: "DEPOSIT", label: "DEPOSIT" }] }
    ]
  };

  res.render("list", {
    title: "Счета",
    subtitle: "Открытие счетов клиентам и просмотр балансов.",
    user: req.user,
    headers: ["ID", "Номер", "Валюта", "Баланс", "Статус", "Клиент"],
    rows: table,
    form,
    message: msgFromQuery(req)
  });
});

router.post("/accounts_page", requireAuth, requireRoles("ROLE_ADMIN", "ROLE_MANAGER"), async (req, res) => {
  const p = req.body;
  if (!p.client_id || !p.account_number) {
    return res.redirect("/accounts_page?t=err&m=" + encodeURIComponent("Укажите клиента и номер счета"));
  }

  try {
    const ins = await query(
      `insert into accounts(client_id, account_number, currency, account_type)
       values($1,$2,$3,$4) returning id, account_number`,
      [Number(p.client_id), p.account_number, p.currency || "RUB", p.account_type || "CURRENT"]
    );

    await auditLog({
      userId: req.user.id,
      action: "CREATE",
      entity: "ACCOUNT",
      entityId: String(ins.rows[0].id),
      details: `Created account ${ins.rows[0].account_number}`
    });

    res.redirect("/accounts_page?t=ok&m=" + encodeURIComponent("Счет открыт"));
  } catch {
    res.redirect("/accounts_page?t=err&m=" + encodeURIComponent("Ошибка: возможно, номер счета уже существует"));
  }
});

/*CREDIT PRODUCTS*/
router.get("/credit_products_page", requireAuth, requireRoles("ROLE_ADMIN", "ROLE_CREDIT_SPECIALIST"), async (req, res) => {
  const { rows } = await query(
    `select id, name, annual_rate, min_amount, max_amount, min_term_months, max_term_months, is_active
     from credit_products order by id desc limit 200`
  );
  const table = rows.map(r => [r.id, r.name, r.annual_rate, `${r.min_term_months}-${r.max_term_months}`, `${r.min_amount}-${r.max_amount}`, r.is_active ? "да" : "нет"]);

  const form = {
    action: "/credit_products_page",
    submitText: "Создать продукт",
    fields: [
      { name: "name", label: "Название", required: true, width: "w6", placeholder: "Кредит наличными" },
      { name: "annual_rate", label: "Ставка % годовых", required: true, width: "w3", placeholder: "18.5" },
      { name: "is_active", label: "Активен", type: "select", required: true, width: "w3", options: [{ value: "true", label: "да" }, { value: "false", label: "нет" }] },
      { name: "min_amount", label: "Мин. сумма", required: true, width: "w3", placeholder: "10000" },
      { name: "max_amount", label: "Макс. сумма", required: true, width: "w3", placeholder: "500000" },
      { name: "min_term_months", label: "Мин. срок (мес)", required: true, width: "w3", placeholder: "6" },
      { name: "max_term_months", label: "Макс. срок (мес)", required: true, width: "w3", placeholder: "60" }
    ]
  };

  res.render("list", {
    title: "Кредитные продукты",
    subtitle: "Условия кредитования (лимиты, ставка и срок).",
    user: req.user,
    headers: ["ID", "Название", "Ставка %", "Срок (мес)", "Сумма", "Активен"],
    rows: table,
    form,
    message: msgFromQuery(req)
  });
});

router.post("/credit_products_page", requireAuth, requireRoles("ROLE_ADMIN", "ROLE_CREDIT_SPECIALIST"), async (req, res) => {
  const p = req.body;
  if (!p.name) return res.redirect("/credit_products_page?t=err&m=" + encodeURIComponent("Название обязательно"));

  const ins = await query(
    `insert into credit_products(name, min_amount, max_amount, annual_rate, min_term_months, max_term_months, is_active)
     values($1,$2,$3,$4,$5,$6,$7) returning id, name`,
    [p.name, p.min_amount, p.max_amount, p.annual_rate, p.min_term_months, p.max_term_months, p.is_active === "true"]
  );

  await auditLog({
    userId: req.user.id,
    action: "CREATE",
    entity: "CREDIT_PRODUCT",
    entityId: String(ins.rows[0].id),
    details: `Created product ${ins.rows[0].name}`
  });

  res.redirect("/credit_products_page?t=ok&m=" + encodeURIComponent("Продукт создан"));
});

/*  LOANS  */
router.get("/loans_page", requireAuth, requireRoles("ROLE_ADMIN", "ROLE_CREDIT_SPECIALIST"), async (req, res) => {
  const clients = await query(`select id, last_name, first_name, middle_name from clients order by id desc limit 500`);
  const products = await query(`select id, name from credit_products where is_active=true order by id desc limit 500`);
  const accounts = await query(`select id, account_number from accounts order by id desc limit 500`);

  const clientOpts = clients.rows.map(c => ({ value: c.id, label: `${c.last_name} ${c.first_name} ${c.middle_name || ""}`.trim() }));
  const productOpts = products.rows.map(p => ({ value: p.id, label: p.name }));
  const accountOpts = [{ value: "", label: "(не выбран)" }].concat(accounts.rows.map(a => ({ value: a.id, label: `${a.id} • ${a.account_number}` })));

  const { rows } = await query(
    `select id, client_id, product_id, principal, annual_rate, term_months, outstanding_principal, status, issued_at
     from loans order by id desc limit 200`
  );
  const table = rows.map(r => [r.id, r.client_id, r.product_id, r.principal, r.annual_rate, r.term_months, r.outstanding_principal, r.status, r.issued_at]);

  const form = {
    action: "/loans_page",
    submitText: "Выдать кредит",
    fields: [
      { name: "client_id", label: "Клиент", type: "select", required: true, width: "w6", options: clientOpts.length ? clientOpts : [{ value: "", label: "Сначала создайте клиента" }] },
      { name: "product_id", label: "Продукт", type: "select", required: true, width: "w6", options: productOpts.length ? productOpts : [{ value: "", label: "Сначала создайте продукт" }] },
      { name: "principal", label: "Сумма", required: true, width: "w3", placeholder: "100000" },
      { name: "term_months", label: "Срок (мес)", required: true, width: "w3", placeholder: "24" },
      { name: "issued_at", label: "Дата выдачи", type: "date", required: true, width: "w3" },
      { name: "linked_account_id", label: "Счет списания (опц.)", type: "select", required: false, width: "w3", options: accountOpts }
    ]
  };

  res.render("list", {
    title: "Кредиты",
    subtitle: "Выдача кредитов клиентам и контроль статусов/остатков.",
    user: req.user,
    headers: ["ID", "ClientID", "ProductID", "Сумма", "Ставка%", "Срок", "Остаток", "Статус", "Дата"],
    rows: table,
    form,
    message: msgFromQuery(req)
  });
});

router.post("/loans_page", requireAuth, requireRoles("ROLE_ADMIN", "ROLE_CREDIT_SPECIALIST"), async (req, res) => {
  const p = req.body;
  const prod = await query(`select annual_rate from credit_products where id=$1`, [p.product_id]);
  if (prod.rowCount === 0) return res.redirect("/loans_page?t=err&m=" + encodeURIComponent("Кредитный продукт не найден"));

  const annualRate = prod.rows[0].annual_rate;

  const ins = await query(
    `insert into loans(client_id, product_id, principal, annual_rate, term_months, issued_at, outstanding_principal, linked_account_id)
     values($1,$2,$3,$4,$5,$6,$3,$7) returning id`,
    [p.client_id, p.product_id, p.principal, annualRate, p.term_months, p.issued_at, p.linked_account_id || null]
  );

  await auditLog({
    userId: req.user.id,
    action: "CREATE",
    entity: "LOAN",
    entityId: String(ins.rows[0].id),
    details: `Issued loan principal=${p.principal}`
  });

  res.redirect("/loans_page?t=ok&m=" + encodeURIComponent("Кредит выдан"));
});

/* OPERATIONS */
async function getAccount(id) {
  const r = await query(`select * from accounts where id=$1`, [id]);
  return r.rowCount ? r.rows[0] : null;
}

router.get("/operations_page", requireAuth, requireRoles("ROLE_ADMIN", "ROLE_MANAGER", "ROLE_CREDIT_SPECIALIST"), async (req, res) => {
  const accounts = await query(`select id, account_number from accounts order by id desc limit 500`);
  const accOpts = accounts.rows.map(a => ({ value: a.id, label: `${a.id} • ${a.account_number}` }));

  const { rows } = await query(
    `select id, operation_type, from_account_id, to_account_id, amount, status, created_at, description
     from operations order by id desc limit 100`
  );
  const table = rows.map(r => [r.id, r.operation_type, r.from_account_id || "", r.to_account_id || "", r.amount, r.status, new Date(r.created_at).toLocaleString(), (r.description || "").slice(0, 60)]);

  const form = {
    action: "/operations_page",
    submitText: "Провести операцию",
    hint: "TRANSFER требует оба счета. WITHDRAWAL — только источник. DEPOSIT — только получатель.",
    fields: [
      { name: "operation_type", label: "Тип", type: "select", required: true, width: "w3", options: [
        { value: "DEPOSIT", label: "DEPOSIT (пополнение)" },
        { value: "WITHDRAWAL", label: "WITHDRAWAL (снятие)" },
        { value: "TRANSFER", label: "TRANSFER (перевод)" }
      ]},
      { name: "from_account_id", label: "Счет-источник", type: "select", required: false, width: "w3", options: [{ value: "", label: "(не выбран)" }].concat(accOpts) },
      { name: "to_account_id", label: "Счет-получатель", type: "select", required: false, width: "w3", options: [{ value: "", label: "(не выбран)" }].concat(accOpts) },
      { name: "amount", label: "Сумма", required: true, width: "w3", placeholder: "1000" },
      { name: "description", label: "Описание", type: "textarea", required: false, width: "w12", placeholder: "Комментарий к операции" }
    ]
  };

  res.render("list", {
    title: "Операции",
    subtitle: "Регистрация проводок и автоматическое обновление балансов.",
    user: req.user,
    headers: ["ID", "Тип", "Источник", "Получатель", "Сумма", "Статус", "Дата", "Описание"],
    rows: table,
    form,
    message: msgFromQuery(req)
  });
});

router.post("/operations_page", requireAuth, requireRoles("ROLE_ADMIN", "ROLE_MANAGER", "ROLE_CREDIT_SPECIALIST"), async (req, res) => {
  const p = req.body;
  const opType = p.operation_type;
  const amount = Number(p.amount);
  let status = "POSTED";

  if (!opType || !amount || amount <= 0) {
    return res.redirect("/operations_page?t=err&m=" + encodeURIComponent("Укажите корректный тип и сумму"));
  }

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
        } catch {
          await query("rollback");
          status = "REJECTED";
        }
      }
    }
  } else {
    status = "REJECTED";
  }

  const ins = await query(
    `insert into operations(operation_type, from_account_id, to_account_id, amount, status, created_by, description)
     values($1,$2,$3,$4,$5,$6,$7) returning id`,
    [opType, p.from_account_id || null, p.to_account_id || null, amount, status, req.user.id, p.description || null]
  );

  await auditLog({
    userId: req.user.id,
    action: "OPERATION",
    entity: "OPERATION",
    entityId: String(ins.rows[0].id),
    details: `${opType} amount=${amount} status=${status}`
  });

  const m = status === "POSTED" ? "Операция проведена" : "Операция отклонена";
  const t = status === "POSTED" ? "ok" : "err";
  res.redirect("/operations_page?t=" + t + "&m=" + encodeURIComponent(m));
});

/*  USERS (ADMIN)  */
router.get("/users_page", requireAuth, requireRoles("ROLE_ADMIN"), async (req, res) => {
  const roles = await query(`select id, name from roles order by id`);
  const roleOpts = roles.rows.map(r => ({ value: r.id, label: r.name }));

  const { rows } = await query(
    `select u.id, u.username, r.name as role, u.is_active, u.created_at
     from app_users u join roles r on r.id=u.role_id
     order by u.id desc limit 200`
  );
  const table = rows.map(r => [r.id, r.username, r.role, r.is_active ? "да" : "нет", new Date(r.created_at).toLocaleString()]);

  const form = {
    action: "/users_page",
    submitText: "Создать пользователя",
    fields: [
      { name: "username", label: "Логин", required: true, width: "w4", placeholder: "manager1" },
      { name: "password", label: "Пароль", required: true, width: "w4", placeholder: "qwerty123" },
      { name: "role_id", label: "Роль", type: "select", required: true, width: "w4", options: roleOpts }
    ]
  };

  res.render("list", {
    title: "Пользователи системы",
    subtitle: "Управление учетными записями и ролями доступа.",
    user: req.user,
    headers: ["ID", "Логин", "Роль", "Активен", "Создан"],
    rows: table,
    form,
    message: msgFromQuery(req)
  });
});

router.post("/users_page", requireAuth, requireRoles("ROLE_ADMIN"), async (req, res) => {
  const p = req.body;
  if (!p.username || !p.password || !p.role_id) {
    return res.redirect("/users_page?t=err&m=" + encodeURIComponent("Заполните логин/пароль/роль"));
  }
  try {
    const hash = await hashPassword(p.password);
    const ins = await query(`insert into app_users(username, password_hash, role_id) values($1,$2,$3) returning id`, [p.username, hash, Number(p.role_id)]);

    await auditLog({
      userId: req.user.id,
      action: "CREATE",
      entity: "APP_USER",
      entityId: String(ins.rows[0].id),
      details: `Created user ${p.username}`
    });

    res.redirect("/users_page?t=ok&m=" + encodeURIComponent("Пользователь создан"));
  } catch {
    res.redirect("/users_page?t=err&m=" + encodeURIComponent("Ошибка: возможно, логин уже существует"));
  }
});

/*  AUDIT  */
router.get("/audit_page", requireAuth, requireRoles("ROLE_ADMIN"), async (req, res) => {
  const { rows } = await query(
    `select id, event_time, user_id, action, entity, entity_id, details
     from audit_log order by id desc limit 200`
  );
  const table = rows.map(r => [r.id, new Date(r.event_time).toLocaleString(), r.user_id || "", r.action, r.entity || "", r.entity_id || "", (r.details || "").slice(0, 80)]);

  res.render("list", {
    title: "Аудит-лог",
    subtitle: "Журнал действий пользователей системы.",
    user: req.user,
    headers: ["ID", "Время", "UserID", "Действие", "Сущность", "EntityID", "Детали"],
    rows: table,
    form: null,
    message: msgFromQuery(req)
  });
});


router.post("/users_page/:id/delete", async (req, res) => {
  try {
    if (!req.user || req.user.role !== "ROLE_ADMIN") {
      return res.redirect("/users_page?msg=err:Нет прав");
    }

    const id = Number(req.params.id);

    if (Number(req.user.id) === id) {
      return res.redirect("/users_page?msg=err:Нельзя удалить текущего пользователя");
    }

    await query("UPDATE users_page SET is_active=false WHERE id=$1", [id]);


    return res.redirect("/users_page?msg=ok:Пользователь удалён");
  } catch (e) {
    console.error("DELETE USER ERROR:", e);
    return res.redirect("/users_page?msg=err:Ошибка удаления");
  }
});


module.exports = router;
