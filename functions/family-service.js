"use strict";

const ROLE_ALIASES = {
  reader: "reader",
  lector: "reader",
  read: "reader",
  editor: "editor",
  edit: "editor",
  admin: "admin",
  administrador: "admin",
  administrator: "admin"
};

class FamilyServiceError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "FamilyServiceError";
    this.code = code;
  }
}

function canonicalRole(value) {
  return ROLE_ALIASES[String(value || "").trim().toLowerCase()] || null;
}

function requiredText(value, field, maxLength) {
  if (typeof value !== "string") {
    throw new FamilyServiceError("invalid-argument", `${field} debe ser una cadena de texto.`);
  }
  const result = value.trim();
  if (!result || result.length > maxLength) {
    throw new FamilyServiceError("invalid-argument", `${field} debe tener entre 1 y ${maxLength} caracteres.`);
  }
  return result;
}

function requiredId(value, field) {
  const result = requiredText(value, field, 200);
  if (result.includes("/")) {
    throw new FamilyServiceError("invalid-argument", `${field} no es un identificador válido.`);
  }
  return result;
}

function requiredEmail(value) {
  const result = requiredText(value, "correo", 320).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(result)) {
    throw new FamilyServiceError("invalid-argument", "Ingresa un correo válido.");
  }
  return result;
}

function requiredRole(value, fallback) {
  const role = canonicalRole(value || fallback);
  if (!role) {
    throw new FamilyServiceError("invalid-argument", "El rol debe ser reader, editor o admin.");
  }
  return role;
}

function requiredBoolean(value, field) {
  if (typeof value !== "boolean") {
    throw new FamilyServiceError("invalid-argument", `${field} debe ser verdadero o falso.`);
  }
  return value;
}

function createFamilyService({ db, auth, timestamp }) {
  if (!db || !auth || typeof timestamp !== "function") {
    throw new Error("Family service requires db, auth and timestamp");
  }

  const familyRef = familyId => db.collection("families").doc(familyId);
  const membersRef = familyId => familyRef(familyId).collection("members");
  const memberRef = (familyId, uid) => membersRef(familyId).doc(uid);
  const indexRef = (uid, familyId) => db.collection("userFamilies").doc(uid).collection("families").doc(familyId);

  function authenticatedUser(context) {
    const authData = context && context.auth;
    const token = authData && authData.token;
    if (!authData || !authData.uid) {
      throw new FamilyServiceError("unauthenticated", "Debes iniciar sesión.");
    }
    if (!token || token.email_verified !== true || typeof token.email !== "string" || !token.email) {
      throw new FamilyServiceError("permission-denied", "Debes tener un correo verificado para usar esta función.");
    }
    return { uid: authData.uid, email: requiredEmail(token.email) };
  }

  async function requireFamilyAdmin(familyId, uid) {
    const familySnapshot = await familyRef(familyId).get();
    if (!familySnapshot.exists) {
      throw new FamilyServiceError("not-found", "La familia no existe.");
    }
    const memberSnapshot = await memberRef(familyId, uid).get();
    const member = memberSnapshot.exists ? memberSnapshot.data() : null;
    if (!member || member.active !== true || canonicalRole(member.role) !== "admin") {
      throw new FamilyServiceError("permission-denied", "Solo un administrador activo puede realizar esta acción.");
    }
    return { family: familySnapshot.data() || {}, member };
  }

  async function createFamily(data, context) {
    const user = authenticatedUser(context);
    const name = requiredText(data && data.name, "nombre", 120);
    const ref = db.collection("families").doc();
    const familyId = ref.id;
    const batch = db.batch();
    batch.set(ref, {
      name,
      createdBy: user.uid,
      createdAt: timestamp(),
      updatedAt: timestamp()
    });
    batch.set(memberRef(familyId, user.uid), {
      uid: user.uid,
      email: user.email,
      role: "admin",
      active: true,
      createdAt: timestamp(),
      updatedAt: timestamp()
    });
    batch.set(indexRef(user.uid, familyId), {
      familyId,
      role: "admin",
      active: true,
      createdAt: timestamp(),
      updatedAt: timestamp()
    });
    await batch.commit();
    return { familyId, name };
  }

  async function inviteMember(data, context) {
    const user = authenticatedUser(context);
    const familyId = requiredId(data && data.familyId, "familia");
    const email = requiredEmail(data && data.email);
    const role = requiredRole(data && data.role, "reader");
    const { family } = await requireFamilyAdmin(familyId, user.uid);
    let target;
    try {
      target = await auth.getUserByEmail(email);
    } catch (error) {
      if (error && error.code === "auth/user-not-found") {
        throw new FamilyServiceError("not-found", "No existe una cuenta Firebase con ese correo.");
      }
      throw error;
    }
    if (!target || !target.uid) {
      throw new FamilyServiceError("not-found", "No existe una cuenta Firebase con ese correo.");
    }
    if (target.emailVerified !== true) {
      throw new FamilyServiceError("failed-precondition", "La cuenta de la persona debe tener el correo verificado.");
    }
    const memberId = target.uid;
    const existing = await memberRef(familyId, memberId).get();
    if (existing.exists) {
      throw new FamilyServiceError("already-exists", "La persona ya es integrante de esta familia.");
    }
    const batch = db.batch();
    batch.set(memberRef(familyId, memberId), {
      uid: memberId,
      email: target.email || email,
      displayName: target.displayName || "",
      role,
      active: true,
      invitedBy: user.uid,
      createdAt: timestamp(),
      updatedAt: timestamp()
    });
    batch.set(indexRef(memberId, familyId), {
      familyId,
      role,
      active: true,
      createdAt: timestamp(),
      updatedAt: timestamp()
    });
    await batch.commit();
    return { familyId, familyName: family.name || familyId, memberId, email, role };
  }

  async function updateMember(data, context) {
    const user = authenticatedUser(context);
    const familyId = requiredId(data && data.familyId, "familia");
    const memberId = requiredId(data && (data.memberId || data.uid), "integrante");
    if (!data || (data.role == null && data.active == null)) {
      throw new FamilyServiceError("invalid-argument", "Indica el rol o el estado que deseas cambiar.");
    }
    const nextRole = data.role == null ? null : requiredRole(data.role);
    const nextActive = data.active == null ? null : requiredBoolean(data.active, "estado");
    await requireFamilyAdmin(familyId, user.uid);
    const ref = memberRef(familyId, memberId);
    const snapshot = await ref.get();
    if (!snapshot.exists) {
      throw new FamilyServiceError("not-found", "El integrante no existe en esta familia.");
    }
    const current = snapshot.data() || {};
    const role = nextRole || canonicalRole(current.role) || "reader";
    const active = nextActive == null ? current.active === true : nextActive;
    const removesActiveAdmin = canonicalRole(current.role) === "admin" && current.active === true &&
      (role !== "admin" || active !== true);
    if (removesActiveAdmin) {
      const allMembers = await membersRef(familyId).get();
      const hasOtherAdmin = allMembers.docs.some(doc => {
        if (doc.id === memberId) return false;
        const member = doc.data() || {};
        return member.active === true && canonicalRole(member.role) === "admin";
      });
      if (!hasOtherAdmin) {
        throw new FamilyServiceError("failed-precondition", "La familia debe conservar al menos un administrador activo.");
      }
    }
    const batch = db.batch();
    const memberPatch = { updatedAt: timestamp() };
    if (nextRole) memberPatch.role = nextRole;
    if (nextActive != null) memberPatch.active = nextActive;
    batch.update(ref, memberPatch);
    batch.set(indexRef(memberId, familyId), {
      familyId,
      role,
      active,
      updatedAt: timestamp()
    }, { merge: true });
    await batch.commit();
    return { familyId, memberId, role, active };
  }

  async function renameFamily(data, context) {
    const user = authenticatedUser(context);
    const familyId = requiredId(data && data.familyId, "familia");
    const name = requiredText(data && data.name, "nombre", 120);
    await requireFamilyAdmin(familyId, user.uid);
    const batch = db.batch();
    batch.update(familyRef(familyId), { name, updatedAt: timestamp() });
    await batch.commit();
    return { familyId, name };
  }

  return { createFamily, inviteMember, updateMember, renameFamily };
}

module.exports = {
  FamilyServiceError,
  canonicalRole,
  createFamilyService
};
