import { Link } from "react-router";
import { domainOf } from "../../../../shared/address.ts";
import type { MessageDetail } from "../../../../shared/api.ts";
import { BOUNCE_REASONS, type BounceReason } from "../../../../shared/bounce.ts";
import { useFilters } from "../../lib/filters.ts";
import { CopyButton } from "../../ui/copy.tsx";
import styles from "./bounce-notice.module.css";

const ADVICE: Record<BounceReason, string> = {
  no_domain: "Nothing receives mail there. Look for a typo, or a test address in real data.",
  no_mailbox: "Nobody has this address. Stop sending to it, or your reputation suffers.",
  full: "There was no room for the email. It may work again once they clear some space.",
  refused: "Their server turned it down, usually over a spam or policy rule. Its reply says which.",
  no_answer: "Their server could not be reached for hours, so your provider gave up.",
  unknown: "Their server sent it back without a reason your provider could read.",
};

/** Why it bounced, what to do about it, and the server's own words. */
export function BounceNotice({ message }: { message: MessageDetail }) {
  const { linkTo } = useFilters();
  const reason = message.bounceReason ?? "unknown";
  const domain = domainOf(message.recipient);
  const reply = message.bounceReply;
  return (
    <section className={styles.notice}>
      <h2>{BOUNCE_REASONS[reason]}</h2>
      <p>
        {message.testRecipient
          ? `${domain} is a reserved name that can never receive mail. Something sent a test address real email.`
          : ADVICE[reason]}
      </p>
      {reply && (
        <div className={styles.reply}>
          <code>{reply}</code>
          <CopyButton text={reply} label="Copy the server's reply" />
        </div>
      )}
      <Link to={linkTo("/emails", { status: "bounced", recipient: domain })}>
        Every bounce from {domain}
      </Link>
    </section>
  );
}
