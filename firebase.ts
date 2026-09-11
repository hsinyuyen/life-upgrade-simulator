import { initializeApp } from "firebase/app";
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager } from "firebase/firestore";
import { getAuth } from "firebase/auth";
import { getStorage } from "firebase/storage";

// Your web app's Firebase configuration
const firebaseConfig = {
  apiKey: "AIzaSyDBQ6qNuK3wnD8tM-YincYL_3OIqrGsvIw",
  authDomain: "morph-lister.firebaseapp.com",
  projectId: "morph-lister",
  storageBucket: "morph-lister.firebasestorage.app",
  messagingSenderId: "943807114477",
  appId: "1:943807114477:web:8b3d4588debf90a76330e4"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
// Offline persistence（IndexedDB）：頁面在寫入完成前被關閉時，
// 排隊中的寫入會保留下來，下次開啟自動送出 —— 沒有這個，
// 關頁面的瞬間存檔就直接消失（紀錄遺失的來源之一）。
// multi-tab manager 讓多個分頁共用同一份快取，避免互搶。
export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
});
export const auth = getAuth(app);
export const storage = getStorage(app);
