import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID
};

// Custom domain fix for Production
//if (typeof window !== 'undefined' && window.location.hostname === 'altrmed.in') {
//  firebaseConfig.authDomain = 'altrmed.in';
//}

const app = initializeApp(firebaseConfig);

// Logic for the Specific Database ID
// This ensures that even if the cloud environment fails to load the variable, 
// your app won't default to '(default)' and crash.
const databaseId = import.meta.env.VITE_FIREBASE_DATABASE_ID || 'ai-studio-376945e3-07c2-4c0e-8a20-5b48c63cd90f';

// Initialize Services
export const db = getFirestore(app, databaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

// Debugging log to confirm the connection in the browser console
console.log("AltrMed v2 - Database Connection:", databaseId);

export default app;