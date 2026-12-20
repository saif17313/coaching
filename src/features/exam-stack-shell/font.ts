import { Hind_Siliguri } from "next/font/google";

/** The reference's Bangla UI font, only on the exam-stack pages. */
export const hindSiliguri = Hind_Siliguri({
  subsets: ["bengali", "latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
  variable: "--font-hind-siliguri",
});
