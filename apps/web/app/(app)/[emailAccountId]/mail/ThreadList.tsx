"use client";

import { addDays } from "date-fns/addDays";
import { startOfDay } from "date-fns/startOfDay";
import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
  type Ref,
} from "react";
import { msg } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import { MailboxThreadList } from "@inboxzero/mail-ui/MailboxSurface";
import { ThreadRow } from "@/app/(app)/[emailAccountId]/mail/ThreadRow";
import { SmartInboxList, type SmartInboxRowInput } from "@/app/(app)/[emailAccountId]/mail/SmartInboxList";
import type { SmartInboxSections } from "@/app/(app)/[emailAccountId]/mail/smart-inbox";
import { useAccount } from "@/providers/EmailAccountProvider";
import {
  getReplyDraftThreadKeys,
  subscribeToReplyDrafts,
} from "@/utils/mail-engine/reply-drafts";
import {
  InboxBundleHeader,
  InboxBundleRow,
} from "@/app/(app)/[emailAccountId]/mail/InboxBundleRow";
import type { InboxBundleRow as InboxBundleRowInfo } from "@/app/(app)/[emailAccountId]/mail/inbox-bundles";
import type {
  ListThread,
  MailLayoutMode,
} from "@/app/(app)/[emailAccountId]/mail/types";
import { getListThreadKey } from "@/app/(app)/[emailAccountId]/mail/types";
import { LoadingMiniSpinner } from "@/components/Loading";
import { Button } from "@/components/ui/button";
import type { EmailLabels } from "@/providers/email-label-types";
import { useIsMobile } from "@/hooks/use-mobile";
import { useSentMessageOpensForThreads } from "@/hooks/useSentMessageOpens";
import { cn } from "@/utils";
import { formatDateGroupLabel } from "@/utils/date";
import { getThreadTimestamp } from "@/utils/threads/sort";
import { GmailLabel } from "@/utils/gmail/label";

const NO_LABELS: EmailLabels = {};
const NO_BUNDLES = new Map<string, InboxBundleRowInfo>();

export type ThreadListProps = {
  threads: ListThread[];
  emptyMessage?: ReactNode;
  layout: MailLayoutMode;
  expandedPreview: boolean;
  userEmail: string;
  userLabels: EmailLabels;
  labelsByAccount?: Record<string, EmailLabels>;
  selectionEnabled?: boolean;
  /** The row `J`/`K` sits on. */
  focusedIndex: number;
  isSelected: (threadId: string) => boolean;
  selectedCount: number;
  onOpenThread: (index: number) => void;
  onHoverThread?: (thread: ListThread) => void;
  onToggleSelect: (index: number) => void;
  onSelectRangeTo: (index: number) => void;
  showLoadMore: boolean;
  isLoadingMore: boolean;
  onLoadMore: () => void;
  /** Identity of the current view so prefetch state does not leak across splits. */
  listKey: string;
  showSentOpenStatus?: boolean;
  onScrolledChange?: (scrolled: boolean) => void;
  /** Rows that stand for, or belong to, an inbox bundle, by thread key. */
  rowBundles?: Map<string, InboxBundleRowInfo>;
  onToggleBundle?: (bundleId: string) => void;
  /** Spark-style grouped inbox; `threads` arrive already reordered into sections. */
  smartInbox?: boolean;
  smartInboxSections?: SmartInboxSections | null;
};

export const ThreadList = memo(function ThreadList({
  threads,
  emptyMessage = <Trans>No emails in this view</Trans>,
  layout,
  expandedPreview,
  userEmail,
  userLabels,
  labelsByAccount,
  selectionEnabled = true,
  focusedIndex,
  isSelected,
  selectedCount,
  onOpenThread,
  onHoverThread,
  onToggleSelect,
  onSelectRangeTo,
  showLoadMore,
  isLoadingMore,
  onLoadMore,
  listKey,
  showSentOpenStatus = false,
  onScrolledChange,
  rowBundles = NO_BUNDLES,
  onToggleBundle,
  smartInbox = false,
  smartInboxSections = null,
}: ThreadListProps) {
  const { i18n } = useLingui();
  const isMobile = useIsMobile();
  const { emailAccountId } = useAccount();
  // One subscription for the list: a reply shows as a draft from its first
  // keystroke, not from its first provider save.
  const draftThreadKeys = useSyncExternalStore(
    subscribeToReplyDrafts,
    getReplyDraftThreadKeys,
    () => "",
  );
  const draftThreads = useMemo(
    () => new Set(draftThreadKeys.split("\n")),
    [draftThreadKeys],
  );
  // Collapsing removes the focused header, so a keyboard user's focus moves
  // to the collapsed row once it renders.
  const pendingFocusKeyRef = useRef<string | null>(null);
  useLayoutEffect(() => {
    const key = pendingFocusKeyRef.current;
    if (!key || rowBundles.get(key)?.kind !== "collapsed") return;
    pendingFocusKeyRef.current = null;
    document
      .querySelector<HTMLElement>(
        `[data-mail-thread-key="${CSS.escape(key)}"] [role="option"]`,
      )
      ?.focus();
  }, [rowBundles]);
  const dayStart = useDayStart();
  const sentThreadIds = useMemo(
    () =>
      showSentOpenStatus
        ? threads
            .filter((thread) =>
              thread.messages.at(-1)?.labelIds?.includes(GmailLabel.SENT),
            )
            .map((thread) => thread.id)
        : [],
    [showSentOpenStatus, threads],
  );
  const { data: sentMessageOpens } =
    useSentMessageOpensForThreads(sentThreadIds);
  const groupHeaderClassName = cn(
    "pt-4 pr-5 pb-1.5 font-normal text-muted-foreground text-sm",
    selectionEnabled ? "pl-[3.25rem]" : "pl-8",
  );
  const getGroupLabel = useCallback(
    (thread: ListThread) => {
      // An expanded bundle stays together under its newest thread's day.
      const bundleRow = rowBundles.get(getListThreadKey(thread));
      const timestamp = getThreadTimestamp(
        bundleRow?.bundle.threads[0] ?? thread,
      );
      return timestamp
        ? formatDateGroupLabel(new Date(timestamp), i18n, new Date(dayStart))
        : null;
    },
    [dayStart, i18n, rowBundles],
  );

  const renderThreadRow = useCallback(
    ({
      thread,
      index,
      isFocused,
      isSelected,
      hasAnySelection,
      selectionEnabled,
      rowRef,
      onOpen,
      onToggleSelect,
      onSelectRangeTo,
    }: {
      thread: ListThread;
      index: number;
      isFocused: boolean;
      isSelected: boolean;
      hasAnySelection: boolean;
      selectionEnabled: boolean;
      rowRef?: Ref<HTMLDivElement>;
      onOpen: () => void;
      onToggleSelect: () => void;
      onSelectRangeTo: () => void;
    }) => (
      <ThreadRow
        compact={isMobile}
        expandedPreview={expandedPreview}
        hasAnySelection={hasAnySelection}
        index={index}
        isFocused={isFocused}
        isSelected={isSelected}
        layout={layout}
        onOpen={onOpen}
        onSelectRangeTo={onSelectRangeTo}
        onToggleSelect={onToggleSelect}
        rowRef={rowRef}
        selectionEnabled={selectionEnabled}
        sentMessageOpen={
          showSentOpenStatus
            ? sentMessageOpens?.opens[thread.messages.at(-1)?.id ?? ""]
            : undefined
        }
        hasLocalDraft={draftThreads.has(
          `${"account" in thread ? thread.account.id : emailAccountId}:${thread.id}`,
        )}
        thread={thread}
        userEmail={userEmail}
        userLabels={
          "account" in thread
            ? (labelsByAccount?.[thread.account.id] ?? NO_LABELS)
            : userLabels
        }
      />
    ),
    [
      draftThreads,
      emailAccountId,
      expandedPreview,
      isMobile,
      labelsByAccount,
      layout,
      sentMessageOpens,
      showSentOpenStatus,
      userEmail,
      userLabels,
    ],
  );

  if (smartInbox && smartInboxSections) {
    return (
      <SmartInboxList
        sections={smartInboxSections}
        renderRow={(input: SmartInboxRowInput) => (
          <div
            data-mail-thread-key={getListThreadKey(input.thread)}
            onPointerEnter={() => onHoverThread?.(input.thread)}
          >
            {renderThreadRow(input)}
          </div>
        )}
        focusedIndex={focusedIndex}
        isSelected={isSelected}
        selectedCount={selectedCount}
        selectionEnabled={selectionEnabled}
        onOpenThread={onOpenThread}
        onToggleSelect={onToggleSelect}
        onSelectRangeTo={onSelectRangeTo}
        showLoadMore={showLoadMore}
        isLoadingMore={isLoadingMore}
        onLoadMore={onLoadMore}
        listKey={listKey}
        onScrolledChange={onScrolledChange}
        emptyMessage={emptyMessage}
      />
    );
  }

  return (
    <MailboxThreadList
      emptyMessage={emptyMessage}
      focusedIndex={focusedIndex}
      getGroupLabel={getGroupLabel}
      todayGroupLabel={i18n._(msg`Today`)}
      listLabel={i18n._(msg`Conversations`)}
      getKey={getListThreadKey}
      groupHeaderClassName={groupHeaderClassName}
      isLoadingMore={isLoadingMore}
      isSelected={isSelected}
      items={threads}
      listKey={listKey}
      loadMoreButton={
        <Button onClick={onLoadMore} size="sm" variant="outline">
          <Trans>Load more</Trans>
        </Button>
      }
      loadingMoreIndicator={
        <div className="flex items-center gap-2 text-muted-foreground text-xs">
          <LoadingMiniSpinner />
          <Trans>Loading more</Trans>
        </div>
      }
      onLoadMore={onLoadMore}
      onOpen={onOpenThread}
      onScrolledChange={onScrolledChange}
      onSelectRangeTo={onSelectRangeTo}
      onToggleSelect={onToggleSelect}
      renderItem={(row) => {
        const bundleRow = rowBundles.get(row.rowKey);
        if (bundleRow?.kind === "collapsed") {
          return (
            <div
              data-mail-thread-key={row.rowKey}
              key={row.rowKey}
              onPointerEnter={() => onHoverThread?.(row.item)}
            >
              <InboxBundleRow
                bundle={bundleRow.bundle}
                compact={isMobile}
                expandedPreview={expandedPreview}
                hasAnySelection={row.hasAnySelection}
                index={row.index}
                isFocused={row.isFocused}
                isSelected={row.isSelected}
                layout={layout}
                onOpen={row.onOpen}
                onSelectRangeTo={row.onSelectRangeTo}
                onToggleSelect={row.onToggleSelect}
                rowRef={row.rowRef}
                selectionEnabled={row.selectionEnabled}
                userEmail={userEmail}
                userLabels={userLabels}
                labelsByAccount={labelsByAccount}
              />
            </div>
          );
        }
        return (
          <div
            className={cn(
              bundleRow && "border-primary/40 border-l-2 bg-muted/20",
            )}
            data-mail-thread-key={row.rowKey}
            key={row.rowKey}
            onPointerEnter={() => onHoverThread?.(row.item)}
          >
            {bundleRow?.kind === "member" &&
            bundleRow.isFirst &&
            onToggleBundle ? (
              <InboxBundleHeader
                bundle={bundleRow.bundle}
                onCollapse={(fromKeyboard) => {
                  if (fromKeyboard) pendingFocusKeyRef.current = row.rowKey;
                  onToggleBundle(bundleRow.bundle.id);
                }}
              />
            ) : null}
            {renderThreadRow({
              thread: row.item,
              index: row.index,
              isFocused: row.isFocused,
              isSelected: row.isSelected,
              hasAnySelection: row.hasAnySelection,
              selectionEnabled: row.selectionEnabled,
              rowRef: row.rowRef,
              onOpen: row.onOpen,
              onToggleSelect: row.onToggleSelect,
              onSelectRangeTo: row.onSelectRangeTo,
            })}
          </div>
        );
      }}
      selectedCount={selectedCount}
      selectionEnabled={selectionEnabled}
      showLoadMore={showLoadMore}
    />
  );
});

/** Refreshes idle lists at midnight and when a suspended tab becomes active. */
function useDayStart() {
  const [, setDayStart] = useState(() => startOfDay(new Date()).getTime());
  // Read the clock on every render, even if a background timer has not fired yet.
  const dayStart = startOfDay(new Date()).getTime();

  useEffect(() => {
    const refresh = () => setDayStart(startOfDay(new Date()).getTime());
    const timeout = setTimeout(
      refresh,
      Math.max(0, addDays(new Date(dayStart), 1).getTime() - Date.now()),
    );
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearTimeout(timeout);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [dayStart]);

  return dayStart;
}
