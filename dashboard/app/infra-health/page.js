import InfraHealthDashboard from "./view";

export const metadata = {
  title: "Private Infrastructure Health",
  robots: { index: false, follow: false, noarchive: true },
};

export default function InfraHealthPage() {
  return <InfraHealthDashboard />;
}
