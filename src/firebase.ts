import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { initializeFirestore, persistentLocalCache } from 'firebase/firestore';

// 1. Core Config using secure Environment Variables
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID
};

const app = initializeApp(firebaseConfig);

// 2. Database Selection Logic
// We default to your new Dev DB if the environment variable is missing
const databaseId = import.meta.env.VITE_FIREBASE_DATABASE_ID || 'altrmed-dev-db';

// 3. Initialize Firestore (Using the "Hybrid" approach)
// We use initializeFirestore to enable 'persistentLocalCache' which makes 
// the app feel faster by saving data locally on the user's device.
export const db = initializeFirestore(app, {
  localCache: persistentLocalCache()
}, databaseId);

// 4. Auth Services
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

// Debugging log (Keep this! It's your "Proof of Connection")
console.log("AltrMed v2 - Database Connection:", databaseId);

export default app;