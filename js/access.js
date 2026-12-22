// Reglas de acceso compartidas por la maqueta y los módulos de datos reales.
// Los roles guardados en Firestore son reader, editor y admin. También se aceptan
// alias heredados en español e inglés para no romper membresías migradas.
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.FaminanzasAccess = api;
})(typeof self !== "undefined" ? self : this, function () {
  const ROLES = ["reader", "editor", "admin"];

  function normalizeRole(role) {
    const value = String(role || "").trim().toLowerCase();
    if (value === "reader" || value === "lector" || value === "read") return "reader";
    if (value === "editor" || value === "edit") return "editor";
    if (value === "admin" || value === "administrador" || value === "administrator") return "admin";
    if (value === "demo" || value === "maqueta") return "demo";
    return null;
  }

  function isDemo(user) {
    return !user || user.isDemo === true || normalizeRole(user.role) === "demo";
  }

  function role(user) {
    return isDemo(user) ? "demo" : normalizeRole(user && user.role);
  }

  // Conserva el rol tal como está en Firestore. canWrite debe coincidir con
  // las reglas compatibles, que solo aceptan el valor exacto "admin".
  function storedRole(user) {
    return String(user && (user.storedRole || user.role) || "").trim().toLowerCase();
  }

  function activeMember(user) {
    return !!user && !isDemo(user) && user.active !== false && ROLES.indexOf(role(user)) !== -1;
  }

  function canRead(user) {
    return activeMember(user);
  }

  function canWrite(user) {
    return activeMember(user) && storedRole(user) === "admin";
  }

  function canAdmin(user) {
    return activeMember(user) && role(user) === "admin";
  }

  function roleLabel(user) {
    const current = role(user);
    if (current === "demo") return "Maqueta";
    if (current === "reader") return "Lector";
    if (current === "editor") return "Editor";
    if (current === "admin") return "Administrador";
    return "Sin rol";
  }

  return { ROLES, normalizeRole, isDemo, role, storedRole, canRead, canWrite, canAdmin, roleLabel };
});
