import { Tabs } from "../../ui/tabs.tsx";

export function BroadcastTabs() {
  return (
    <Tabs
      label="Broadcasts"
      tabs={[
        { to: "/broadcasts", label: "Emails" },
        { to: "/broadcasts/audiences", label: "Audiences" },
      ]}
    />
  );
}
