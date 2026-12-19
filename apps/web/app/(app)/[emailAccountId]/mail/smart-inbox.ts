import { getEmailThreadLabels } from "@/components/EmailMessageCellLabels";
import { SystemType } from "@/generated/prisma/enums";
import type { EmailLabels } from "@/providers/email-label-types";
import { getRuleLabel } from "@/utils/rule/consts";
import type { ListThread } from "./types";

export type SmartInboxSectionId = "people" | "notifications" | "newsletters";

/** The order sections render in, People first as in Spark. */
export const SMART_INBOX_SECTION_ORDER: SmartInboxSectionId[] = [
  "people",
  "notifications",
  "newsletters",
];

/** Sections that start folded, showing only their header until opened. */
export const DEFAULT_COLLAPSED_SECTIONS: ReadonlySet<SmartInboxSectionId> =
  new Set(["notifications", "newsletters"]);

export type SmartInboxSections = Record<SmartInboxSectionId, ListThread[]>;

// The labels Inbox Zero's own rules apply; matched case-insensitively so the
// bucket works whatever the provider labels look like.
const NEWSLETTER_LABEL_NAMES = new Set(
  [SystemType.NEWSLETTER, SystemType.MARKETING, SystemType.COLD_EMAIL].map(
    (type) => getRuleLabel(type).toLowerCase(),
  ),
);

const NOTIFICATION_LABEL_NAMES = new Set(
  [
    SystemType.NOTIFICATION,
    SystemType.RECEIPT,
    SystemType.CALENDAR,
    SystemType.OTP,
  ].map((type) => getRuleLabel(type).toLowerCase()),
);

/** Files a thread into a Spark-style bucket; everything else is People. */
export function classifySmartInboxThread(
  thread: ListThread,
  userLabels: EmailLabels,
): SmartInboxSectionId {
  const names = getEmailThreadLabels({
    messages: thread.messages,
    userLabels,
  }).map((label) => label.name.toLowerCase());

  if (names.some((name) => NEWSLETTER_LABEL_NAMES.has(name)))
    return "newsletters";
  if (names.some((name) => NOTIFICATION_LABEL_NAMES.has(name)))
    return "notifications";
  return "people";
}

export function partitionSmartInboxThreads(
  threads: ListThread[],
  userLabels: EmailLabels,
): SmartInboxSections {
  const sections: SmartInboxSections = {
    people: [],
    notifications: [],
    newsletters: [],
  };
  for (const thread of threads) {
    sections[classifySmartInboxThread(thread, userLabels)].push(thread);
  }
  return sections;
}

/** The inbox order the sections render in, matching SMART_INBOX_SECTION_ORDER. */
export function flattenSmartInboxSections(
  sections: SmartInboxSections,
): ListThread[] {
  return SMART_INBOX_SECTION_ORDER.flatMap((id) => sections[id]);
}
