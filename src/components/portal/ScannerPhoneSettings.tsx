'use client';
import Link from 'next/link';

/**
 * Settings → scanner phone (owner, 2026-12-26): pairing the OMR Scanner app is a one-time setup,
 * so it lives here and not in the exam menu. The pairing page itself is unchanged.
 */
export function ScannerPhoneSettings(){
 return <section className="portal-panel" aria-labelledby="scanner-phone-h" lang="bn">
  <h3 id="scanner-phone-h">স্ক্যানার ফোন · OMR Scanner app</h3>
  <p className="studio-hint">যে ফোন দিয়ে খাতা স্ক্যান হবে, সেটা একবার জোড়া লাগালেই হয়। জোড়া লাগানো ফোন, না মেলা স্ক্যান আর ফোন সরানো সব এই পাতায়।</p>
  <Link href="/portal/exam-studio/scanner" className="portal-secondary" style={{display:'inline-flex',textDecoration:'none'}}>স্ক্যানার ফোন খুলুন →</Link>
 </section>;
}
