import type { Metadata } from "next";
import ClientStart from "@/components/offer/ClientStart";

export const metadata: Metadata = {
  title: "ابدأ مع قائمة الطلبات",
  description: "اكتب اسم محلك وجوالك، ونجهّز لك خطة وباقة مناسبة مع المساعد الذكي.",
  robots: { index: false, follow: false },
};

export default function StartPage() {
  return <ClientStart />;
}
