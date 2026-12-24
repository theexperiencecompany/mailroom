import { expect, test } from "vitest";
import { bounceReason } from "../shared/bounce.ts";

// Server replies as providers pass them on. Addresses and ids are made up.
test.each([
  ["550 5.4.4 Invalid domain", "no_domain"],
  [
    "554 4.4.7 Message expired: unable to deliver in 840 minutes.<452-4.2.2 The recipient's inbox is out of storage space. 452 4.2.2 OverQuotaTemp - gsmtp>",
    "full",
  ],
  [
    "550 4.4.7 Message expired: unable to deliver in 840 minutes.<421 4.4.1 Unable to connect to remote host>",
    "no_answer",
  ],
  ["452 4.2.2 Try again later", "full"],
  ["550 5.1.1 User unknown", "no_mailbox"],
  ["550-5.1.1 The email account that you tried to reach does not exist.", "no_mailbox"],
  ["550 5.7.1 Message rejected as spam", "refused"],
  ["554 delivery error: this user has blocked you", "refused"],
  ["", "unknown"],
])("%s", (reply, reason) => expect(bounceReason(reply)).toBe(reason));
