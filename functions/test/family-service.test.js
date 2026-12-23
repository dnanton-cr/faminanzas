"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createFamilyService } = require("../family-service");

function clone(value) {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}

function createDatabase(seed) {
  const documents = new Map(Object.entries(seed || {}).map(([path, value]) => [path, clone(value)]));
  let generated = 0;

  function snapshot(path) {
    const exists = documents.has(path);
    return {
      id: path.split("/").pop(),
      exists,
      data: () => exists ? clone(documents.get(path)) : undefined
    };
  }

  function documentRef(path) {
    return {
      id: path.split("/").pop(),
      path,
      collection: name => collectionRef(`${path}/${name}`),
      get: async () => snapshot(path)
    };
  }

  function collectionRef(path) {
    return {
      doc: id => documentRef(`${path}/${id || `generated-${++generated}`}`),
      get: async () => {
        const prefix = `${path}/`;
        const docs = [...documents.keys()]
          .filter(key => key.startsWith(prefix) && key.slice(prefix.length).split("/").length === 1)
          .map(key => snapshot(key));
        return { docs, empty: docs.length === 0 };
      }
    };
  }

  const db = {
    collection: name => collectionRef(name),
    batch: () => {
      const operations = [];
      return {
        set: (ref, data, options) => operations.push(() => {
          const current = options && options.merge ? documents.get(ref.path) || {} : {};
          documents.set(ref.path, Object.assign(clone(current), clone(data)));
        }),
        update: (ref, data) => operations.push(() => {
          if (!documents.has(ref.path)) throw new Error(`Missing ${ref.path}`);
          documents.set(ref.path, Object.assign(clone(documents.get(ref.path)), clone(data)));
        }),
        commit: async () => operations.forEach(operation => operation())
      };
    }
  };
  return { db, documents };
}

function context(uid = "admin-1", email = "admin@example.com", verified = true) {
  return { auth: { uid, token: { email, email_verified: verified } } };
}

function authWith(users) {
  return {
    getUserByEmail: async email => {
      const user = users.find(item => item.email.toLowerCase() === email.toLowerCase());
      if (!user) {
        const error = new Error("Not found");
        error.code = "auth/user-not-found";
        throw error;
      }
      return user;
    }
  };
}

function serviceFor(database, users = []) {
  return createFamilyService({
    db: database.db,
    auth: authWith(users),
    timestamp: () => "server-timestamp"
  });
}

const adminMember = { role: "admin", active: true, email: "admin@example.com" };

test("creates a family with an administrator and a membership index", async () => {
  const database = createDatabase();
  const service = serviceFor(database);
  const result = await service.createFamily({ name: "  Familia Nueva  " }, context());
  assert.equal(result.name, "Familia Nueva");
  assert.equal(database.documents.get(`families/${result.familyId}`).name, "Familia Nueva");
  assert.equal(database.documents.get(`families/${result.familyId}/members/admin-1`).role, "admin");
  assert.equal(database.documents.get(`families/${result.familyId}/members/admin-1`).active, true);
  assert.equal(database.documents.get(`userFamilies/admin-1/families/${result.familyId}`).familyId, result.familyId);
});

test("rejects family creation without a verified email", async () => {
  const database = createDatabase();
  const service = serviceFor(database);
  await assert.rejects(
    service.createFamily({ name: "Familia" }, context("user-1", "user@example.com", false)),
    error => error.code === "permission-denied"
  );
  assert.equal(database.documents.size, 0);
});

test("invites an existing verified user by email", async () => {
  const database = createDatabase({
    "families/f1": { name: "Familia Uno" },
    "families/f1/members/admin-1": adminMember
  });
  const service = serviceFor(database, [{
    uid: "user-2",
    email: "persona@example.com",
    emailVerified: true,
    displayName: "Persona"
  }]);
  const result = await service.inviteMember({ familyId: "f1", email: "PERSONA@example.com", role: "editor" }, context());
  assert.equal(result.memberId, "user-2");
  assert.equal(database.documents.get("families/f1/members/user-2").role, "editor");
  assert.equal(database.documents.get("userFamilies/user-2/families/f1").role, "editor");
  await assert.rejects(
    service.inviteMember({ familyId: "f1", email: "persona@example.com" }, context()),
    error => error.code === "already-exists"
  );
});

test("rejects invitations for unknown or unverified accounts", async () => {
  const database = createDatabase({
    "families/f1": { name: "Familia Uno" },
    "families/f1/members/admin-1": adminMember
  });
  const service = serviceFor(database, [{ uid: "user-2", email: "pending@example.com", emailVerified: false }]);
  await assert.rejects(
    service.inviteMember({ familyId: "f1", email: "unknown@example.com" }, context()),
    error => error.code === "not-found"
  );
  await assert.rejects(
    service.inviteMember({ familyId: "f1", email: "pending@example.com" }, context()),
    error => error.code === "failed-precondition"
  );
});

test("updates roles and active state in both membership records", async () => {
  const database = createDatabase({
    "families/f1": { name: "Familia Uno" },
    "families/f1/members/admin-1": adminMember,
    "families/f1/members/admin-2": { role: "admin", active: true },
    "families/f1/members/user-2": { role: "reader", active: true },
    "userFamilies/user-2/families/f1": { familyId: "f1", role: "reader", active: true }
  });
  const service = serviceFor(database);
  const result = await service.updateMember({ familyId: "f1", memberId: "user-2", role: "editor", active: false }, context());
  assert.deepEqual(result, { familyId: "f1", memberId: "user-2", role: "editor", active: false });
  assert.equal(database.documents.get("families/f1/members/user-2").role, "editor");
  assert.equal(database.documents.get("families/f1/members/user-2").active, false);
  assert.equal(database.documents.get("userFamilies/user-2/families/f1").active, false);
});

test("prevents removing the last active administrator", async () => {
  const database = createDatabase({
    "families/f1": { name: "Familia Uno" },
    "families/f1/members/admin-1": adminMember
  });
  const service = serviceFor(database);
  await assert.rejects(
    service.updateMember({ familyId: "f1", memberId: "admin-1", active: false }, context()),
    error => error.code === "failed-precondition"
  );
  await assert.rejects(
    service.updateMember({ familyId: "f1", memberId: "admin-1", role: "reader" }, context()),
    error => error.code === "failed-precondition"
  );
});

test("rejects invalid payloads and non-administrator invitations", async () => {
  const database = createDatabase({
    "families/f1": { name: "Familia Uno" },
    "families/f1/members/admin-1": adminMember,
    "families/f1/members/user-2": { role: "editor", active: true }
  });
  const service = serviceFor(database, [{ uid: "user-3", email: "three@example.com", emailVerified: true }]);
  await assert.rejects(
    service.createFamily({ name: 42 }, context()),
    error => error.code === "invalid-argument"
  );
  await assert.rejects(
    service.inviteMember({ familyId: "f1", email: "three@example.com" }, context("user-2", "editor@example.com")),
    error => error.code === "permission-denied"
  );
});

test("renames a family only for an active administrator", async () => {
  const database = createDatabase({
    "families/f1": { name: "Nombre anterior" },
    "families/f1/members/admin-1": adminMember,
    "families/f1/members/user-2": { role: "editor", active: true }
  });
  const service = serviceFor(database);
  await assert.rejects(
    service.renameFamily({ familyId: "f1", name: "No autorizado" }, context("user-2", "editor@example.com")),
    error => error.code === "permission-denied"
  );
  const result = await service.renameFamily({ familyId: "f1", name: "Nombre nuevo" }, context());
  assert.equal(result.name, "Nombre nuevo");
  assert.equal(database.documents.get("families/f1").name, "Nombre nuevo");
});
