"use client";

import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import { scrollElementIntoContainer } from "@inboxzero/mail-ui/MailboxSurface";
import { ChevronRightIcon } from "lucide-react";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type Ref,
} from "react";
import { Button } from "@/components/ui/button";
import { LoadingMiniSpinner } from "@/components/Loading";
import { cn } from "@/utils";
import { formatDateGroupLabel } from "@/utils/date";
import { getThreadTimestamp } from "@/utils/threads/sort";
import { isThreadUnread } from "./read-state";
import {
  DEFAULT_COLLAPSED_SECTIONS,
  SMART_INBOX_SECTION_ORDER,
  type SmartInboxSectionId,
  type SmartInboxSections,
} from "./smart-inbox";
import { getListThreadKey, type ListThread } from "./types";

const SECTION_LABELS: Record<SmartInboxSectionId, MessageDescriptor> = {
  people: msg`People`,
  notifications: msg`Notifications`,
  newsletters: msg`Newsletters`,
};

export type SmartInboxRowInput = {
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
};

type Entry =
  | { kind: "section"; id: SmartInboxSectionId }
  | { kind: "date"; label: string }
  | { kind: "thread"; thread: ListThread; index: number };

export function SmartInboxList({
  sections,
  renderRow,
  focusedIndex,
  isSelected,
  selectedCount,
  selectionEnabled,
  onOpenThread,
  onToggleSelect,
  onSelectRangeTo,
  showLoadMore,
  isLoadingMore,
  onLoadMore,
  listKey,
  onScrolledChange,
  emptyMessage = <Trans>No emails in this view</Trans>,
}: {
  sections: SmartInboxSections;
  renderRow: (input: SmartInboxRowInput) => ReactNode;
  focusedIndex: number;
  isSelected: (key: string) => boolean;
  selectedCount: number;
  selectionEnabled: boolean;
  onOpenThread: (index: number) => void;
  onToggleSelect: (index: number) => void;
  onSelectRangeTo: (index: number) => void;
  showLoadMore: boolean;
  isLoadingMore: boolean;
  onLoadMore: () => void;
  listKey: string;
  onScrolledChange?: (scrolled: boolean) => void;
  emptyMessage?: ReactNode;
}) {
  const { i18n } = useLingui();
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const focusedRowRef = useRef<HTMLDivElement | null>(null);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const scrolledRef = useRef(false);
  const onScrolledChangeRef = useRef(onScrolledChange);
  onScrolledChangeRef.current = onScrolledChange;
  const onLoadMoreRef = useRef(onLoadMore);
  onLoadMoreRef.current = onLoadMore;

  const [collapsed, setCollapsed] = useState<ReadonlySet<SmartInboxSectionId>>(
    () => DEFAULT_COLLAPSED_SECTIONS,
  );

  const todayLabel = i18n._(msg`Today`);
  const dateHeaderClassName = cn(
    "pt-4 pr-5 pb-1.5 font-normal text-muted-foreground text-sm",
    selectionEnabled ? "pl-[3.25rem]" : "pl-8",
  );

  // Flatten the sections (People first) into headers, date rows, and threads so
  // every thread keeps one global index matching the array the shell lists.
  const entries = useMemo<Entry[]>(() => {
    const result: Entry[] = [];
    let index = 0;
    for (const id of SMART_INBOX_SECTION_ORDER) {
      const threads = sections[id];
      if (threads.length === 0) continue;
      result.push({ kind: "section", id });
      // Collapsed threads stay in the shell's array, so their positions count
      // toward the indices of the sections that follow.
      if (collapsed.has(id)) {
        index += threads.length;
        continue;
      }
      let lastGroupLabel: string | null = null;
      for (const thread of threads) {
        const timestamp = getThreadTimestamp(thread);
        const groupLabel = timestamp
          ? formatDateGroupLabel(new Date(timestamp), i18n, new Date())
          : null;
        if (
          groupLabel &&
          groupLabel !== todayLabel &&
          groupLabel !== lastGroupLabel
        ) {
          result.push({ kind: "date", label: groupLabel });
        }
        result.push({ kind: "thread", thread, index });
        lastGroupLabel = groupLabel;
        index += 1;
      }
    }
    return result;
  }, [sections, collapsed, i18n, todayLabel]);

  const totalCount = useMemo(
    () =>
      SMART_INBOX_SECTION_ORDER.reduce(
        (sum, id) => sum + sections[id].length,
        0,
      ),
    [sections],
  );

  const toggleSection = (id: SmartInboxSectionId) =>
    setCollapsed((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  // Load more as the sentinel scrolls into view, as the flat list does.
  useEffect(() => {
    if (!showLoadMore || !scrollRef.current || totalCount === 0) return;
    const sentinel = sentinelRef.current;
    if (!sentinel) return;
    const observer = new IntersectionObserver(
      (observed) => {
        if (observed.some((entry) => entry.isIntersecting)) {
          onLoadMoreRef.current();
        }
      },
      { root: scrollRef.current, rootMargin: "400px 0px" },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [scrollRef, showLoadMore, totalCount, listKey]);

  // Keep the focused row in view as J/K move through the reordered list.
  useEffect(() => {
    if (focusedIndex < 0 || !focusedRowRef.current || !scrollRef.current) return;
    scrollElementIntoContainer(scrollRef.current, focusedRowRef.current);
  }, [focusedIndex, entries]);

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <div
        ref={scrollRef}
        className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden"
        onScroll={(event) => {
          const scrolled = event.currentTarget.scrollTop > 0;
          if (scrolled === scrolledRef.current) return;
          scrolledRef.current = scrolled;
          onScrolledChangeRef.current?.(scrolled);
        }}
      >
        {entries.length === 0 && !showLoadMore ? (
          <div className="px-6 py-12 text-center text-muted-foreground text-sm">
            {emptyMessage}
          </div>
        ) : (
          <>
            <div
              aria-label={i18n._(msg`Conversations`)}
              aria-multiselectable={selectionEnabled || undefined}
              role="listbox"
            >
              {entries.map((entry, position) => {
                if (entry.kind === "section") {
                  const threads = sections[entry.id];
                  const unread = threads.filter((thread) =>
                    isThreadUnread(thread.messages),
                  ).length;
                  return (
                    <SectionHeader
                      key={`section-${entry.id}`}
                      name={i18n._(SECTION_LABELS[entry.id])}
                      count={threads.length}
                      unread={unread}
                      collapsed={collapsed.has(entry.id)}
                      onToggle={() => toggleSection(entry.id)}
                    />
                  );
                }
                if (entry.kind === "date") {
                  return (
                    <div
                      aria-hidden
                      className={dateHeaderClassName}
                      key={`date-${position}`}
                    >
                      {entry.label}
                    </div>
                  );
                }
                return (
                  <div key={getListThreadKey(entry.thread)}>
                    {renderRow({
                      thread: entry.thread,
                      index: entry.index,
                      isFocused: entry.index === focusedIndex,
                      isSelected:
                        selectionEnabled &&
                        isSelected(getListThreadKey(entry.thread)),
                      hasAnySelection: selectionEnabled && selectedCount > 0,
                      selectionEnabled,
                      rowRef:
                        entry.index === focusedIndex
                          ? focusedRowRef
                          : undefined,
                      onOpen: () => onOpenThread(entry.index),
                      onToggleSelect: () => onToggleSelect(entry.index),
                      onSelectRangeTo: () => onSelectRangeTo(entry.index),
                    })}
                  </div>
                );
              })}
            </div>
            {showLoadMore ? (
              <div ref={sentinelRef} className="flex justify-center px-4 py-5">
                {isLoadingMore ? (
                  <div
                    aria-live="polite"
                    className="flex items-center gap-2 text-muted-foreground text-xs"
                    role="status"
                  >
                    <LoadingMiniSpinner />
                    <Trans>Loading more</Trans>
                  </div>
                ) : (
                  <Button onClick={onLoadMore} size="sm" variant="outline">
                    <Trans>Load more</Trans>
                  </Button>
                )}
              </div>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}

function SectionHeader({
  name,
  count,
  unread,
  collapsed,
  onToggle,
}: {
  name: string;
  count: number;
  unread: number;
  collapsed: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={!collapsed}
      className="flex w-full items-center gap-1.5 border-border/40 border-b bg-muted/30 px-2.5 py-2 text-left text-sm hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <ChevronRightIcon
        aria-hidden
        className={cn(
          "size-3.5 shrink-0 text-muted-foreground transition-transform",
          !collapsed && "rotate-90",
        )}
      />
      <span className="font-semibold">{name}</span>
      {unread > 0 ? (
        <span className="rounded-full bg-primary/10 px-1.5 py-px font-medium text-primary text-xs tabular-nums">
          {unread}
        </span>
      ) : (
        <span className="text-muted-foreground text-xs tabular-nums">
          {count}
        </span>
      )}
    </button>
  );
}
