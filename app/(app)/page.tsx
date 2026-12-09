import { PhoneDashboard, TabletDashboard, VerticalDashboard, WideDashboard } from "@/components/dashboard/layouts";
import { initFormat } from "@/lib/format";
import { TodaySpotlight } from "@/components/onboarding";
import { SetupNotice } from "@/components/setup-notice";
import { requireSession } from "@/lib/auth";
import { loadDashboard } from "@/lib/dashboard";
import { SetupError } from "@/lib/supabase";

export default async function DashboardPage() {
  await initFormat();
  await requireSession();

  let data;
  try {
    data = await loadDashboard();
  } catch (err) {
    if (err instanceof SetupError) return <SetupNotice message={err.message} />;
    throw err;
  }

  return (
    <>
      <div className="lay-phone"><PhoneDashboard data={data} /></div>
      <div className="lay-tablet"><TabletDashboard data={data} /></div>
      <div className="lay-wide"><WideDashboard data={data} /></div>
      <div className="lay-vertical"><VerticalDashboard data={data} /></div>
      <TodaySpotlight />
    </>
  );
}
