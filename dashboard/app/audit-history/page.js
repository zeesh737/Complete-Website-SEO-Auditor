import AuditHistoryDashboard from "./view";

export const metadata = {
  title: "Private Audit History",
  robots: { index: false, follow: false, noarchive: true },
};

export default function AuditHistoryPage() {
  return <AuditHistoryDashboard />;
}
