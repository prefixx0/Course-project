const { verifyToken } = require("../auth");

function requireAuth(req, res, next) {
  const token = req.cookies?.access_token;
  if (!token) return res.redirect("/");

  try {
    const payload = verifyToken(token);
    req.user = payload; // { id, username, role }
    return next();
  } catch (e) {
    res.clearCookie("access_token");
    return res.redirect("/");
  }
}

module.exports = { requireAuth };
