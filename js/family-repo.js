// family-repo.js — altas y mantenimiento de familias SIN Cloud Functions (plan gratuito Spark).
// El navegador escribe en Firestore y las reglas deciden qué está permitido.
(function (root) {
  const db = () => root.firebase.firestore();
  const now = () => root.firebase.firestore.FieldValue.serverTimestamp();
  const family = id => db().collection("families").doc(id);
  const member = (fid, uid) => family(fid).collection("members").doc(uid);
  const index = (uid, fid) => db().collection("userFamilies").doc(uid).collection("families").doc(fid);
  const invites = () => db().collection("invitaciones");
  const inviteId = (fid, email) => fid + "__" + email;
  const ROLES = ["reader", "editor", "admin"];

  function text(value, label, max) {
    const t = String(value == null ? "" : value).trim();
    if (!t || t.length > max) throw new Error(label + " debe tener entre 1 y " + max + " caracteres.");
    return t;
  }
  function mail(value) {
    const t = String(value || "").trim().toLowerCase();
    if (!/^[^\s@\/]+@[^\s@\/]+\.[^\s@\/]+$/.test(t) || t.length > 254) throw new Error("Ingresa un correo válido.");
    return t;
  }
  function role(value) {
    if (ROLES.indexOf(value) === -1) throw new Error("Rol no válido.");
    return value;
  }

  // Familia nueva: la persona que la crea queda como administradora.
  async function createFamily(user, name) {
    const clean = text(name, "El nombre", 120);
    const ref = db().collection("families").doc();   // id aleatorio de 20 caracteres (las reglas lo exigen)
    const batch = db().batch();
    batch.set(ref, { name: clean, createdBy: user.uid, createdAt: now(), updatedAt: now() });
    batch.set(member(ref.id, user.uid), { uid: user.uid, email: mail(user.email), displayName: String(user.displayName || "").slice(0, 120), role: "admin", active: true, createdAt: now(), updatedAt: now() });
    batch.set(index(user.uid, ref.id), { familyId: ref.id, role: "admin", active: true, updatedAt: now() });
    await batch.commit();
    return { familyId: ref.id, name: clean };
  }

  async function renameFamily(fid, name) {
    const clean = text(name, "El nombre", 120);
    await family(fid).set({ name: clean, updatedAt: now() }, { merge: true });
    return clean;
  }

  // La invitación queda pendiente hasta que la persona entre con Google y la acepte.
  async function invite(admin, fid, familyName, email, newRole) {
    const clean = mail(email);
    await invites().doc(inviteId(fid, clean)).set({ familyId: fid, familyName: String(familyName || fid).slice(0, 120), email: clean, role: role(newRole), invitedBy: admin.uid, invitedByEmail: mail(admin.email), createdAt: now() });
    return clean;
  }
  const cancelInvite = id => invites().doc(id).delete();
  const list = async query => (await query.get()).docs.map(d => Object.assign({ id: d.id }, d.data()));
  const familyInvites = fid => list(invites().where("familyId", "==", fid));
  const myInvites = user => list(invites().where("email", "==", mail(user.email)));

  async function acceptInvite(user, inv) {
    const batch = db().batch();
    batch.set(member(inv.familyId, user.uid), { uid: user.uid, email: mail(user.email), displayName: String(user.displayName || "").slice(0, 120), role: role(inv.role), active: true, invitedBy: inv.invitedBy, createdAt: now(), updatedAt: now() });
    batch.set(index(user.uid, inv.familyId), { familyId: inv.familyId, role: inv.role, active: true, updatedAt: now() });
    batch.delete(invites().doc(inv.id));
    await batch.commit();
  }

  // Un administrador no puede cambiarse a sí mismo: así la familia siempre conserva al menos uno.
  async function updateMember(admin, fid, uid, patch) {
    if (admin.uid === uid) throw new Error("No puedes cambiar tu propio rol ni desactivarte. Pídelo a otro administrador.");
    const next = { role: role(patch.role), active: patch.active === true };
    const batch = db().batch();
    batch.update(member(fid, uid), Object.assign({ updatedAt: now() }, next));
    batch.set(index(uid, fid), Object.assign({ familyId: fid, updatedAt: now() }, next));
    await batch.commit();
  }

  root.FaminanzasFamilyRepo = { createFamily, renameFamily, invite, cancelInvite, familyInvites, myInvites, acceptInvite, updateMember };
})(window);
