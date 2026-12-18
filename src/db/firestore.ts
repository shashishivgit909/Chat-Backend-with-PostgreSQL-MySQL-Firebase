import {
  applicationDefault,
  cert,
  getApps,
  initializeApp,
  type App,
} from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import type { EnvConfig } from '../config/env';

export function initFirestore(env: EnvConfig): Firestore {
  const existingApp = getApps()[0];
  let app: App;

  if (existingApp) {
    app = existingApp;
  } else if (env.FIRESTORE_EMULATOR_HOST) {
    app = initializeApp({
      projectId: env.FIREBASE_PROJECT_ID ?? 'demo-chat-app',
    });
  } else if (
    env.FIREBASE_PROJECT_ID &&
    env.FIREBASE_CLIENT_EMAIL &&
    env.FIREBASE_PRIVATE_KEY
  ) {
    app = initializeApp({
      credential: cert({
        projectId: env.FIREBASE_PROJECT_ID,
        clientEmail: env.FIREBASE_CLIENT_EMAIL,
        privateKey: env.FIREBASE_PRIVATE_KEY,
      }),
      projectId: env.FIREBASE_PROJECT_ID,
    });
  } else {
    app = initializeApp({
      credential: applicationDefault(),
      ...(env.FIREBASE_PROJECT_ID ? { projectId: env.FIREBASE_PROJECT_ID } : {}),
    });
  }

  const firestore = getFirestore(app);
  firestore.settings({ ignoreUndefinedProperties: true });
  return firestore;
}

