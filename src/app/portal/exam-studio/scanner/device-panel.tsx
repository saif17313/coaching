"use client";

import React, { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Clock, Loader2, QrCode, Smartphone, Trash2 } from "lucide-react";
import toast from "react-hot-toast";
import { createPairingCodeAction, revokeDeviceAction } from "@/app/actions/omr";
import { QrSvg } from "@/components/omr/qr-svg";
import { pairingQrText } from "@/lib/omr/pairing-qr";
import { bnNum } from "@/lib/results/insights";
import { Btn, Card, ConfirmDialog, EmptyState, Notice } from "@/features/question-sets/components/ui";
import { OMR_CENTRE_CODE } from "@/lib/omr/centre-code";

export interface DeviceRow {
  id: string;
  name: string;
  lastSeenAt: string | null;
  createdAt: string;
}

export function DevicePanel({ devices }: { devices: DeviceRow[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [code, setCode] = useState<{ code: string; expiresAt: string } | null>(null);
  const siteUrl = typeof window !== "undefined" ? window.location.origin : "";
  const [now, setNow] = useState(() => Date.now());
  // Phones already paired when the code was made; a new one in the list means the scan worked.
  const [knownIds, setKnownIds] = useState<Set<string> | null>(null);
  const [removing, setRemoving] = useState<DeviceRow | null>(null);

  const expired = code ? new Date(code.expiresAt).getTime() <= now : false;
  const fresh = code && knownIds ? devices.find((d) => !knownIds.has(d.id)) : undefined;
  const waiting = Boolean(code && !expired && !fresh);

  // While a code is showing, check every few seconds whether the phone has paired.
  useEffect(() => {
    if (!waiting) return;
    const tick = setInterval(() => setNow(Date.now()), 1000);
    const poll = setInterval(() => router.refresh(), 4000);
    return () => {
      clearInterval(tick);
      clearInterval(poll);
    };
  }, [waiting, router]);

  const freshName = fresh?.name;
  useEffect(() => {
    if (freshName) toast.success(`"${freshName}" জোড়া লেগেছে।`);
  }, [freshName]);

  const secondsLeft = code ? Math.max(0, Math.round((new Date(code.expiresAt).getTime() - now) / 1000)) : 0;
  const timeLeft = `${bnNum(Math.floor(secondsLeft / 60))}:${bnNum(String(secondsLeft % 60).padStart(2, "0"))}`;

  const makeCode = () =>
    start(async () => {
      const res = await createPairingCodeAction();
      if (!res.success || !res.data) {
        toast.error(res.success ? "কোড বানানো গেল না। আবার চেষ্টা করুন।" : res.message);
        return;
      }
      setKnownIds(new Set(devices.map((d) => d.id)));
      setNow(Date.now());
      setCode(res.data);
    });

  const revoke = (d: DeviceRow) =>
    start(async () => {
      const res = await revokeDeviceAction(d.id);
      if (!res.success) toast.error(res.message);
      else {
        toast.success("ফোনটা সরানো হয়েছে।");
        setRemoving(null);
        router.refresh();
      }
    });

  return (
    <Card className="space-y-4 p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-text">
            <Smartphone className="h-5 w-5 text-primary" aria-hidden /> স্ক্যানার ফোন
          </h2>
          <p className="mt-0.5 text-sm text-muted">যত খুশি ফোন জোড়া লাগানো যায়। প্রতিটা ফোন আলাদা কোড দিয়ে লাগে।</p>
        </div>
        <Btn variant="primary" icon={QrCode} busy={pending && !removing} onClick={makeCode}>
          ফোন জোড়া লাগান
        </Btn>
      </div>

      {fresh && (
        <Notice tone="success" icon={CheckCircle2}>
          &quot;{fresh.name}&quot; জোড়া লেগেছে, এখন পরীক্ষা নামাতে পারবে।
        </Notice>
      )}

      {code && waiting && (
        <div className="flex flex-wrap items-center gap-5 rounded-xl border border-primary/30 bg-primary-soft p-4">
          <div className="overflow-hidden rounded-xl">
            <QrSvg text={pairingQrText(siteUrl, code.code)} label="ফোন জোড়া লাগানোর QR কোড" />
          </div>
          <div className="min-w-[220px] flex-1 space-y-2 text-[15px] leading-relaxed text-text">
            <p className="text-base font-bold">OMR অ্যাপ দিয়ে এটা স্ক্যান করুন</p>
            <p>
              অ্যাপে &quot;Shifat&apos;s Tale&quot; ট্যাব খুলে জোড়া লাগানোর বোতাম চাপুন, তারপর &quot;Scan QR&quot;। সাইট আর কোড ফোন
              নিজেই বসিয়ে নেবে।
            </p>
            <p className="flex items-center gap-2 text-sm text-muted" aria-live="polite">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> ফোনের অপেক্ষায় · একবারই কাজ করবে, আর {timeLeft} বাকি
            </p>
            <details className="text-sm text-muted">
              <summary className="flex min-h-11 cursor-pointer items-center font-semibold text-text">হাতে লিখে দিতে চাইলে</summary>
              <p className="mt-1">
                কোচিংয়ের কোড: <span className="font-mono font-bold text-text">{OMR_CENTRE_CODE}</span>{" "}
                <span className="text-muted">(পুরো সাইটের বদলে এটা লিখলেই হবে)</span>
              </p>
              <p className="mt-1">
                সাইট: <span className="font-mono font-bold text-text">{siteUrl}</span>
              </p>
              <p className="mt-1">
                কোড: <span className="font-mono text-2xl font-bold tracking-widest text-primary">{code.code}</span>
              </p>
            </details>
          </div>
        </div>
      )}

      {code && expired && !fresh && (
        <Notice
          tone="warning"
          icon={Clock}
          action={
            <Btn onClick={makeCode} busy={pending && !removing}>
              নতুন কোড
            </Btn>
          }
        >
          এই কোডের সময় শেষ। ফোন লাগাতে নতুন কোড বানান।
        </Notice>
      )}

      {devices.length === 0 ? (
        <EmptyState icon={Smartphone} title="এখনো কোনো ফোন জোড়া লাগেনি">
          ওপরের বোতাম চাপলে একটা QR কোড আসবে, অ্যাপ দিয়ে সেটা স্ক্যান করলেই হবে।
        </EmptyState>
      ) : (
        <ul className="divide-y divide-line rounded-xl border border-line">
          {devices.map((d) => (
            <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <p className="truncate text-base font-semibold text-text">{d.name}</p>
                <p className="text-sm text-muted">
                  লাগানো হয়েছে {when(d.createdAt, false)}
                  {d.lastSeenAt ? ` · শেষ দেখা ${when(d.lastSeenAt, true)}` : " · এখনো কিছু পাঠায়নি"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRemoving(d)}
                disabled={pending}
                className="inline-flex min-h-12 items-center gap-1.5 rounded-xl px-3 text-[15px] font-semibold text-danger transition-colors duration-150 ease-out hover:bg-danger-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-danger disabled:opacity-60"
              >
                <Trash2 className="h-4 w-4" aria-hidden /> সরিয়ে দিন
              </button>
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={!!removing}
        title={removing ? `"${removing.name}" সরিয়ে দেবেন?` : ""}
        confirm="সরিয়ে দিন"
        danger
        busy={pending}
        onCancel={() => setRemoving(null)}
        onConfirm={() => removing && revoke(removing)}
      >
        আবার জোড়া না লাগানো পর্যন্ত এই ফোন পরীক্ষা নামাতে বা স্ক্যান পাঠাতে পারবে না।
      </ConfirmDialog>
    </Card>
  );
}

function when(iso: string, withTime: boolean): string {
  return new Date(iso).toLocaleString("bn-BD", {
    timeZone: "Asia/Dhaka",
    day: "numeric",
    month: "short",
    ...(withTime ? { hour: "numeric", minute: "2-digit" } : { year: "numeric" }),
  });
}
