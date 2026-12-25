import { Megaphone } from "lucide-react";
import { useNavigate, useParams } from "react-router";
import type { BroadcastView } from "../../../../shared/broadcasts.ts";
import { ApiError, useApi } from "../../lib/api.ts";
import { useKeys } from "../../lib/keys.ts";
import { ButtonLink } from "../../ui/button.tsx";
import { Empty, Failure, Skeleton } from "../../ui/states.tsx";
import { DraftEditor } from "./draft-editor.tsx";
import { SentBroadcast } from "./sent-broadcast.tsx";

const HALF_MINUTE = 30_000;

/** One broadcast: a page to write it on until it is sent, and a page to watch it on after. */
export function BroadcastPage() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const { data, error, refetch } = useApi<BroadcastView>(`/broadcasts/${id}`, {
    every: HALF_MINUTE,
  });
  useKeys({ Escape: () => navigate("/broadcasts") });
  if (data?.id === id) {
    return data.status === "draft" ? (
      <DraftEditor key={id} broadcast={data} />
    ) : (
      <SentBroadcast broadcast={data} />
    );
  }
  if (error instanceof ApiError && error.kind === "missing") {
    return (
      <Empty
        title="This broadcast is not here"
        icon={Megaphone}
        action={<ButtonLink to="/broadcasts">See your broadcasts</ButtonLink>}
      >
        It was deleted, or the link is from another copy of Mailroom.
      </Empty>
    );
  }
  if (error) return <Failure error={error} retry={refetch} />;
  return (
    <div aria-busy="true">
      <Skeleton width="100%" height={520} radius={22} />
    </div>
  );
}
