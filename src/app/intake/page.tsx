import type { Metadata } from "next";
import SalonIntake from "@/components/intake/SalonIntake";

export const metadata: Metadata = {
  title: "بيانات صالونك",
  description: "استبيان البيانات الأولية للصالون قبل اجتماع التشخيص والخطة التسويقية.",
  robots: { index: false, follow: false },
};

export default function IntakePage() {
  return <SalonIntake />;
}
