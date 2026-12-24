import { ButtonLink } from "../ui/button.tsx";
import { PageHeader } from "../ui/page-header.tsx";
import { Empty } from "../ui/states.tsx";

export function NotFound() {
  return (
    <>
      <PageHeader title="Not found" />
      <Empty
        title="There is no page here"
        action={<ButtonLink to="/">Go to the overview</ButtonLink>}
      >
        The address may be mistyped.
      </Empty>
    </>
  );
}
