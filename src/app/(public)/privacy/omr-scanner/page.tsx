import type { Metadata } from "next";
import React from "react";
import PrivacyContact from "./PrivacyContact";
import { publicSettings } from "@/server/website/public-site";
import "@/features/exam-stack-styles/exam-stack.generated.css";

// Privacy policy of the "OMR স্ক্যানার" Android app (Google Play package
// com.omrscanner.omr_scanner). Google Play links to this page, so keep the
// address stable and update it whenever the app starts collecting or sending
// something new (see the app repo's CLAUDE.md, "Google Play").
export const metadata: Metadata = {
  title: "OMR স্ক্যানার অ্যাপের প্রাইভেসি পলিসি | Privacy Policy",
  description: "What the OMR স্ক্যানার Android app collects, why, who it is shared with and how to delete it.",
  alternates: { canonical: "/privacy/omr-scanner" },
};

const UPDATED = "১৫ ডিসেম্বর ২০২৬";
const UPDATED_EN = "15 December 2026";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="text-xl font-semibold text-primary">{title}</h2>
      <div className="space-y-3 text-base leading-relaxed">{children}</div>
    </section>
  );
}

export const dynamic = "force-dynamic";

export default async function OmrScannerPrivacyPage() {
  const site = await publicSettings().catch(() => null);
  const contact = { email: site?.settings.contactEmail || null, phone: site?.settings.contactPhone || null };
  const siteName = site?.settings.siteTitle || "Basic Math";
  return (
    <div className="xs-root font-bengali py-16 bg-bg-soft min-h-screen">
      <article className="max-w-3xl mx-auto px-4 sm:px-6 space-y-10 text-text">
        <header className="space-y-2">
          <h1 className="text-3xl font-bold text-primary">OMR স্ক্যানার অ্যাপের প্রাইভেসি পলিসি</h1>
          <p className="text-muted">{siteName} · শেষ বদল: {UPDATED}</p>
          <p>
            এই পলিসি Android অ্যাপ &quot;OMR স্ক্যানার&quot; (Google Play-তে <code>com.omrscanner.omr_scanner</code>)-এর জন্য।
            অ্যাপটা দিয়ে শিক্ষকরা OMR শিট, প্রশ্নপত্র, সৃজনশীলের নম্বরের স্ট্রিপ আর হাতে লেখা নম্বরের স্টিকার স্ক্যান করেন, আর ছাত্ররা নিজের পরীক্ষার
            উত্তরপত্র স্ক্যান করে ফল দেখে। এখানে লেখা আছে অ্যাপ কী তথ্য নেয়, কেন নেয়, কার কাছে যায় আর কীভাবে মোছা যায়।
          </p>
        </header>

        <Section title="১. ক্যামেরা আর ছবি">
          <p>
            খাতা বা শিট স্ক্যান করতে অ্যাপ ক্যামেরা ব্যবহার করে। ছবি থেকে উত্তর, রোল আর নম্বর পড়া হয় পুরোপুরি ফোনের ভেতরেই। স্ক্যানের ছবি কোনো সার্ভারে
            পাঠানো হয় না। হাতে লেখা স্টিকারের ছোট ছবি শুধু ফোনে রাখা হয়, যাতে শিক্ষক পরে মিলিয়ে দেখতে পারেন।
          </p>
        </Section>

        <Section title="২. আপনি নিজে যা পাঠান">
          <ul className="list-disc pl-6 space-y-2">
            <li>
              <strong>শিক্ষকের লগইন বা ফোন জোড়া লাগানো:</strong> প্রশ্নপত্র মোডে শিক্ষক ইমেইল আর পাসওয়ার্ড দিয়ে লগইন করেন। ওয়েবসাইটের সাথে ফোন জোড়া লাগাতে
              একটা কোড আর ফোনের নাম (যেমন মডেলের নাম) পাঠানো হয়। পাসওয়ার্ড অ্যাপে রাখা হয় না।
            </li>
            <li>
              <strong>পরীক্ষার ফল:</strong> স্ক্যান থেকে পাওয়া রোল নম্বর, দাগানো উত্তর আর নম্বর শুধু সেই ওয়েবসাইটে পাঠানো হয় যার সাথে শিক্ষক ফোন জোড়া
              লাগিয়েছেন বা লগইন করেছেন, যাতে ফলাফল সেখানে উঠে যায়।
            </li>
            <li>
              <strong>ছাত্র মোড:</strong> ছাত্র তার ওয়েবসাইটের অ্যাকাউন্টের ইমেইল আর পাসওয়ার্ড দিয়ে লগইন করে। নিজের পরীক্ষার উত্তর ওয়েবসাইটে পাঠানো হয়,
              সেখানেই নম্বর দেওয়া হয়।
            </li>
            <li>
              অফলাইন মোডগুলোর (&quot;OMR শিট&quot; আর &quot;হাতে লেখা নম্বর&quot;) তথ্য ফোনেই থাকে। আপনি নিজে Excel বা PDF শেয়ার না করলে কোথাও যায় না।
            </li>
          </ul>
        </Section>

        <Section title="৩. ব্যবহারের হিসাব আর ক্র্যাশ রিপোর্ট">
          <p>অ্যাপটা ভালো করতে আর বিজ্ঞাপনের ফল মাপতে এই সেবাগুলো ব্যবহার হয়:</p>
          <ul className="list-disc pl-6 space-y-2">
            <li>
              <strong>Google Firebase Analytics:</strong> অ্যাপ কতবার খোলা হলো, কোন মোড ব্যবহার হলো, কয়টা খাতা স্ক্যান হলো এমন হিসাব; সাথে ফোনের মডেল,
              Android ভার্সন, দেশ আর একটা অ্যাপ ইনস্টল আইডি।
            </li>
            <li>
              <strong>Google Firebase Crashlytics:</strong> অ্যাপ বন্ধ হয়ে গেলে বা ভুল হলে তার কারিগরি রিপোর্ট (কোডের কোন জায়গায় ভুল, ফোনের মডেল,
              Android ভার্সন)।
            </li>
            <li>
              <strong>Meta (Facebook) App Events:</strong> অ্যাপ ইনস্টল আর খোলা, আর উপরের মতো কয়েকটা ব্যবহারের হিসাব, যাতে Facebook-এর বিজ্ঞাপন থেকে কতজন
              অ্যাপ নিল তা বোঝা যায়। এর সাথে ফোনের বিজ্ঞাপন আইডি (Advertising ID) আর ফোনের সাধারণ তথ্য যায়।
            </li>
          </ul>
          <p>
            এগুলোর কোনোটায় ছাত্র-শিক্ষকের নাম, রোল, নম্বর, উত্তর, ইমেইল, পাসওয়ার্ড বা স্ক্যানের ছবি পাঠানো হয় না। Google আর Meta তাদের নিজেদের
            প্রাইভেসি পলিসি অনুযায়ী এই তথ্য রাখে। Android-এর সেটিংসে (Privacy বা Google &gt; Ads) বিজ্ঞাপন আইডি মুছে ফেলা বা বদলানো যায়।
          </p>
        </Section>

        <Section title="৪. বিক্রি বা শেয়ার">
          <p>
            আমরা কোনো তথ্য বিক্রি করি না। উপরে লেখা কাজের বাইরে কারো সাথে শেয়ার করি না। আইন মেনে চলতে সরকারি কর্তৃপক্ষ চাইলে দিতে হতে পারে।
          </p>
        </Section>

        <Section title="৫. নিরাপত্তা">
          <p>অ্যাপ শুধু এনক্রিপ্ট করা সংযোগ (HTTPS) দিয়ে ওয়েবসাইটের সাথে কথা বলে। লগইনের টোকেন ফোনে অ্যাপের নিজস্ব জায়গায় থাকে, অন্য অ্যাপ সেটা পড়তে পারে না।</p>
        </Section>

        <Section title="৬. তথ্য রাখা আর মোছা">
          <ul className="list-disc pl-6 space-y-2">
            <li>ফোনে রাখা পরীক্ষা আর স্ক্যান অ্যাপ থেকে মুছে ফেলা যায়। লগআউট বা &quot;জোড়া খুলে ফেলুন&quot; করলে সেই অংশের তথ্য ফোন থেকে মুছে যায়। অ্যাপ আনইনস্টল করলে সব মুছে যায়।</li>
            <li>ওয়েবসাইটে ওঠা ফলাফল বা অ্যাকাউন্ট মুছতে নিচের ঠিকানায় যোগাযোগ করুন। আইন অনুযায়ী রাখতে না হলে অনুরোধ পেয়ে মুছে দেওয়া হয়।</li>
            <li>ব্যবহারের হিসাব আর ক্র্যাশ রিপোর্ট Google আর Meta তাদের নিজেদের নিয়মে সীমিত সময় রাখে, তারপর নিজে থেকে মুছে যায়।</li>
          </ul>
        </Section>

        <Section title="৭. বয়স">
          <p>অ্যাপটা শিক্ষক আর ১৩ বছর বা তার বেশি বয়সের ছাত্রছাত্রীদের জন্য। ১৩ বছরের কম বয়সী শিশুদের জন্য বানানো নয়, আর আমরা জেনেশুনে তাদের তথ্য নিই না।</p>
        </Section>

        <Section title="৮. পলিসি বদলালে">
          <p>অ্যাপ নতুন কিছু তথ্য নিতে শুরু করলে এই পাতা বদলানো হবে আর উপরের তারিখ বদলাবে।</p>
        </Section>

        <Section title="৯. যোগাযোগ">
          <PrivacyContact {...contact} />
        </Section>

        <hr className="border-border" />

        <section lang="en" className="space-y-4 text-base leading-relaxed">
          <h2 className="text-2xl font-bold text-primary">Privacy Policy: OMR স্ক্যানার (English)</h2>
          <p className="text-muted">Last updated: {UPDATED_EN}</p>
          <p>
            This policy covers the Android app &quot;OMR স্ক্যানার&quot; (Google Play package <code>com.omrscanner.omr_scanner</code>), used by teachers to scan
            OMR sheets, question papers, written-exam mark strips and handwritten mark stickers, and by students to scan their own answer sheets.
          </p>
          <ul className="list-disc pl-6 space-y-2">
            <li>
              <strong>Camera and photos:</strong> the camera is used only to scan papers. Photos are processed entirely on the phone and are never uploaded.
              Small crops of handwritten stickers stay on the phone for the teacher to check.
            </li>
            <li>
              <strong>Data you send:</strong> teacher sign-in (email and password, not stored in the app) or a pairing code and device name; scan results
              (roll numbers, marked answers, marks) go only to the website the teacher paired with or signed in to. Student mode sends the student&apos;s
              sign-in and their answers to that website for marking. Offline modes keep everything on the phone.
            </li>
            <li>
              <strong>Analytics and crash reports:</strong> Google Firebase Analytics (app opens, which modes are used, scan counts, device model, OS version,
              country, app instance ID), Google Firebase Crashlytics (technical crash data) and Meta App Events (installs, app opens and the same usage
              counts, with the advertising ID and basic device data, to measure ads). No names, rolls, marks, answers, emails, passwords or photos are sent
              to these services. You can reset or delete the advertising ID in Android settings.
            </li>
            <li>
              <strong>Sharing:</strong> we do not sell data and share it only as described above, or when required by law.
            </li>
            <li>
              <strong>Security:</strong> all network traffic uses HTTPS; sign-in tokens stay in the app&apos;s private storage.
            </li>
            <li>
              <strong>Retention and deletion:</strong> data on the phone can be deleted in the app or by uninstalling it. To delete results or an account on
              the website, contact us below and it is deleted on request unless the law requires us to keep it. Analytics data and crash reports are kept by
              Google and Meta for a limited time under their own rules, then deleted.
            </li>
            <li>
              <strong>Age:</strong> the app is meant for teachers and students aged 13 and over, not for children under 13.
            </li>
            <li>
              <strong>Changes:</strong> this page is updated, with a new date, before the app starts collecting anything new.
            </li>
          </ul>
          <h3 className="text-lg font-semibold text-primary">Contact</h3>
          <PrivacyContact {...contact} />
        </section>
      </article>
    </div>
  );
}
