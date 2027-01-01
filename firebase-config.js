// ضع هنا إعدادات مشروع Firebase (Project settings > General > Your apps > Web app > Config).
// هذه القيم عامة بطبيعتها، الحماية الحقيقية تكون من Security Rules.
export const firebaseConfig = {
  apiKey: "AIzaSyBOqUP8euS_nIWnklkJabRiHP0MYC-LsLE",
  authDomain: "mohamed-abd-elkader-7694a.firebaseapp.com",
  projectId: "mohamed-abd-elkader-7694a",
  storageBucket: "mohamed-abd-elkader-7694a.firebasestorage.app",
  messagingSenderId: "131332137153",
  appId: "1:131332137153:web:73ebde6363847ee5427440",
  measurementId: "G-X98B8M8K4C"
};
export const isConfigured = () => ["apiKey","authDomain","projectId","appId"].every(k => firebaseConfig[k]);

// صور المنصة: غيّر المسارات فقط لتبديل الشعار والصور.
export const brand = {
  name: "كنوز اللغة العربية للأستاذ محمد عبد القادر",
  logo: "assets/logo.png",
  hero: "assets/hero.jpg",
  // بنرات إضافية جاهزة للاستخدام لاحقًا (بنر عمودي للموبايل):
  banners: ["assets/banner-1.jpg", "assets/banner-2.jpg"]
};

// سيرفر الذكاء الاصطناعي (Cloudflare Worker) — المفتاح بيتخزن هناك مش هنا.
// بعد ما تنشر السيرفر، حط رابطه هنا (من غير / في الآخر). مثال: "https://knouz-ai.xxx.workers.dev"
export const ai = { url: "" };
