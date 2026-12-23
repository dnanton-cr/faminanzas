"use strict";

const functions = require("firebase-functions");
const admin = require("firebase-admin");
const { FamilyServiceError, createFamilyService } = require("./family-service");

admin.initializeApp();

const service = createFamilyService({
  db: admin.firestore(),
  auth: admin.auth(),
  timestamp: () => admin.firestore.FieldValue.serverTimestamp()
});

function callable(handler) {
  return functions.https.onCall(async (data, context) => {
    try {
      return await handler(data, context);
    } catch (error) {
      if (error instanceof FamilyServiceError) {
        throw new functions.https.HttpsError(error.code, error.message);
      }
      console.error("Family operation failed", error && error.code ? error.code : "internal");
      throw new functions.https.HttpsError("internal", "No se pudo completar la operación.");
    }
  });
}

exports.createFamily = callable((data, context) => service.createFamily(data, context));
exports.inviteMember = callable((data, context) => service.inviteMember(data, context));
exports.updateMember = callable((data, context) => service.updateMember(data, context));
exports.renameFamily = callable((data, context) => service.renameFamily(data, context));
