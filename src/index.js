require("dotenv").config();
const express = require("express");
const cookieParser = require("cookie-parser");
const path = require("path");
const { query } = require("./db");
const { verifyPassword, signToken } = require("./auth");
const { auditLog } = require("./audit");
const { logger } = require("./logger");
const pages = require("./routes/pages");
const api = require("./routes/api");

const app = express();

app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "..", "views"));

app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(cookieParser());

app.use((req, _res, next) => {
  logger.info(`${req.method} ${req.path}`);
  next();
});

app.post("/login", async (req, res) => {
  const { username, password } = req.body;
  const u = await query(
    `select u.id, u.username, u.password_hash, r.name as role
     from app_users u join roles r on r.id=u.role_id
     where u.username=$1 and u.is_active=true`,
    [username]
  );

  if (u.rowCount === 0) return res.status(401).render("login", { title: "Вход", error: "Неверный логин или пароль", user: null });

  const user = u.rows[0];
  const ok = await verifyPassword(password, user.password_hash);
  if (!ok) return res.status(401).render("login", { title: "Вход", error: "Неверный логин или пароль", user: null });

  const token = signToken({ id: user.id, username: user.username, role: user.role }, "1h");
  res.cookie("access_token", token, { httpOnly: true, sameSite: "lax" });

  await auditLog({ userId: user.id, action: "LOGIN", entity: "APP_USER", entityId: String(user.id), details: "Successful login" });
  res.redirect("/dashboard");
});

app.get("/logout", async (req, res) => {
  res.clearCookie("access_token");
  res.redirect("/");
});

app.use("/", pages);
app.use("/api", api);

app.use((err, _req, res, _next) => {
  logger.info(`ERROR: ${err?.message || err}`);
  res.status(500).send("Server error");
});

const port = Number(process.env.PORT || 3000);
app.listen(port, () => logger.info(`Server started: http://127.0.0.1:${port}`));
