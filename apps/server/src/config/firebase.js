import admin from 'firebase-admin';
import { env } from './env.js';

if (!admin.apps.length) {
  admin.initializeApp({
    projectId: env.FIREBASE_PROJECT_ID || undefined,
    credential:
      env.FIREBASE_CLIENT_EMAIL && env.FIREBASE_PRIVATE_KEY
        ? admin.credential.cert({
            projectId: env.FIREBASE_PROJECT_ID,
            clientEmail: env.FIREBASE_CLIENT_EMAIL,
            privateKey: env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n'),
          })
        : admin.credential.applicationDefault(),
  });
}

export const firebaseAuth = admin.auth();

export async function verifyFirebaseToken(idToken) {
  // true = also reject sessions revoked by the user (password change / logout everywhere).
  return firebaseAuth.verifyIdToken(idToken, true);
}
