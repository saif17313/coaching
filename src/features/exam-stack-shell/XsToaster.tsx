"use client";

import { Toaster } from "react-hot-toast";

/** Toast messages for the exam-stack screens (the reference shows them at the top centre). */
export function XsToaster() {
  return (
    <Toaster
      position="top-center"
      toastOptions={{
        duration: 4000,
        style: {
          fontFamily: "var(--font-bengali)",
          borderRadius: "14px",
          color: "#22394c",
          boxShadow: "0 6px 20px rgba(20,43,67,0.12)",
        },
        success: { iconTheme: { primary: "#0b796d", secondary: "#fff" } },
      }}
    />
  );
}
