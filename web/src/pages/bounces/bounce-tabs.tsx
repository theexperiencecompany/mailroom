import { useFilters } from "../../lib/filters.ts";
import { Tabs } from "../../ui/tabs.tsx";

export function BounceTabs() {
  const { linkTo } = useFilters();
  return (
    <Tabs
      label="Bounces"
      tabs={[
        { to: linkTo("/bounces"), label: "Bounced emails" },
        { to: linkTo("/bounces/suppressed"), label: "Suppressed addresses" },
      ]}
    />
  );
}
