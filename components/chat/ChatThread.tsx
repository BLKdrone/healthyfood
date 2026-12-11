'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Loader2,
  Megaphone,
  MoreVertical,
  Pencil,
  Search,
  Stethoscope,
  X,
  type LucideIcon,
} from 'lucide-react';
import { Mascot, type MascotExpression } from '@/components/mascot/Mascot';
import { formatDateKey } from '@/components/calendar/MealPlannerCalendar';
import { DataLayer } from '@/lib/data-layer';
import type { ChatMessage } from '@/lib/mock-data';
import { useTranslation } from '@/lib/i18n/LanguageContext';

const MAX_LENGTH = 2000;
const PIN_MAX_LENGTH = 500;
/** Messages longer than this fold with "See more" */
const LONG_LINES = 8;
const LONG_CHARS = 400;

export interface ChatMenuLink {
  label: string;
  href: string;
  icon: LucideIcon;
}

interface ChatThreadProps {
  patientId: string;
  doctorId: string;
  /** The signed-in user's id (decides which bubbles are "mine") */
  myId: string;
  /** The other person's name (header + above their messages) */
  otherName: string;
  /** The other person: a doctor (stethoscope icon) or a patient (their mascot) */
  otherAvatar: { kind: 'doctor' } | { kind: 'patient'; mascot: MascotExpression };
  /** Shown when there are no messages yet */
  emptyText: string;
  /** Where the ‹ back button goes */
  backHref: string;
  /** Doctors can set the pinned note */
  canEditPin: boolean;
  /** Extra links in the ⋮ menu */
  menuLinks: ChatMenuLink[];
}

/** Inserts or replaces a message by id, keeping oldest-first order. */
function upsertMessage(list: ChatMessage[], message: ChatMessage): ChatMessage[] {
  const without = list.filter((m) => m.id !== message.id);
  without.push(message);
  return without.sort((a, b) => a.created_at.localeCompare(b.created_at));
}

/** Wraps every match of `query` in a highlight. */
function highlight(text: string, query: string): React.ReactNode {
  if (!query) return text;
  const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // With a capture group, split puts the matches at the odd positions
  return text.split(new RegExp(`(${escaped})`, 'gi')).map((part, i) =>
    i % 2 === 1 ? (
      <mark key={i} className="bg-amber-200 text-stone-900 rounded px-0.5">
        {part}
      </mark>
    ) : (
      part
    )
  );
}

const isLongMessage = (body: string) => body.split('\n').length > LONG_LINES || body.length > LONG_CHARS;

/**
 * Full-window chat in a LINE-like layout (in Plate Pal colors): header with picture,
 * name, search and menu; a pinned note bar; my messages on the right in light green,
 * theirs on the left in grey with their picture; times beside the bubbles, "Read"
 * under mine, date dividers, "See more" for long messages, and a flat input at the
 * bottom. New messages, read receipts and the pinned note update live.
 */
export function ChatThread({
  patientId,
  doctorId,
  myId,
  otherName,
  otherAvatar,
  emptyText,
  backHref,
  canEditPin,
  menuLinks,
}: ChatThreadProps) {
  const { t, language } = useTranslation();
  const locale = language === 'th' ? 'th-TH' : 'en-US';

  const [messages, setMessages] = useState<ChatMessage[] | null>(null);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [sendFailed, setSendFailed] = useState(false);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());

  // Search
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');

  // ⋮ menu
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  // Pinned note
  const [pin, setPin] = useState('');
  const [pinExpanded, setPinExpanded] = useState(false);
  const [editingPin, setEditingPin] = useState(false);
  const [pinDraft, setPinDraft] = useState('');
  const [pinSaving, setPinSaving] = useState(false);
  const [pinFailed, setPinFailed] = useState(false);

  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  // Load the chat + pinned note, mark read, then listen for live changes
  useEffect(() => {
    let cancelled = false;
    Promise.all([DataLayer.getChatMessages(patientId, doctorId), DataLayer.getChatPin(patientId, doctorId)]).then(
      ([list, note]) => {
        if (cancelled) return;
        setMessages(list);
        setPin(note);
        DataLayer.markChatRead(patientId);
      }
    );

    const stop = DataLayer.subscribeToChat(patientId, doctorId, {
      onMessage: (message) => {
        setMessages((prev) => upsertMessage(prev ?? [], message));
        // A new message from the other side while I'm looking: mark it read
        if (message.sender_id !== myId && !message.read_at && document.visibilityState === 'visible') {
          DataLayer.markChatRead(patientId);
        }
      },
      onPin: (note) => setPin(note),
    });

    // Coming back to the tab counts as reading
    const onVisible = () => {
      if (document.visibilityState === 'visible') DataLayer.markChatRead(patientId);
    };
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      cancelled = true;
      stop();
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [patientId, doctorId, myId]);

  // Keep the newest message in view (not while searching)
  const messageCount = messages?.length ?? 0;
  useEffect(() => {
    const el = scrollRef.current;
    if (el && !query) el.scrollTop = el.scrollHeight;
  }, [messageCount, query]);

  // Close the ⋮ menu on Esc or a click outside
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    const onPointer = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onPointer);
    };
  }, [menuOpen]);

  const send = async () => {
    const body = text.trim();
    if (!body || body.length > MAX_LENGTH || sending) return;
    setSending(true);
    setSendFailed(false);
    const sent = await DataLayer.sendChatMessage(patientId, body);
    setSending(false);
    if (sent) {
      setMessages((prev) => upsertMessage(prev ?? [], sent));
      setText('');
      inputRef.current?.focus();
    } else {
      // Keep the text so nothing is lost
      setSendFailed(true);
    }
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    // Thai and other input methods use Enter to pick characters: don't send then
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      send();
    }
  };

  const openSearch = () => {
    setSearchOpen(true);
    setMenuOpen(false);
    setTimeout(() => searchRef.current?.focus(), 0);
  };
  const closeSearch = () => {
    setSearchOpen(false);
    setQuery('');
  };

  const startEditPin = () => {
    setPinDraft(pin);
    setPinFailed(false);
    setEditingPin(true);
    setMenuOpen(false);
  };
  const savePin = async (note: string) => {
    setPinSaving(true);
    setPinFailed(false);
    const ok = await DataLayer.setChatPin(patientId, note.trim());
    setPinSaving(false);
    if (ok) {
      setPin(note.trim());
      setEditingPin(false);
      setPinExpanded(false);
    } else {
      setPinFailed(true);
    }
  };

  const toggleExpanded = (id: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const dayLabel = (iso: string) => {
    const d = new Date(iso);
    const key = formatDateKey(d);
    const today = new Date();
    const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
    if (key === formatDateKey(today)) return t.chat.today;
    if (key === formatDateKey(yesterday)) return t.chat.yesterday;
    return d.toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  };
  const timeLabel = (iso: string) => new Date(iso).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });

  const trimmedQuery = query.trim();
  const visible = useMemo(() => {
    if (!messages) return null;
    if (!trimmedQuery) return messages;
    const q = trimmedQuery.toLowerCase();
    return messages.filter((m) => m.body.toLowerCase().includes(q));
  }, [messages, trimmedQuery]);

  const renderAvatar = (size: 'sm' | 'lg') => {
    const box = size === 'lg' ? 'w-10 h-10' : 'w-8 h-8';
    return otherAvatar.kind === 'doctor' ? (
      <div className={`${box} rounded-full bg-sky-100 border border-sky-200 flex items-center justify-center shrink-0`}>
        <Stethoscope className={size === 'lg' ? 'w-5 h-5 text-sky-700' : 'w-4 h-4 text-sky-700'} />
      </div>
    ) : (
      <div
        className={`${box} rounded-full bg-emerald-50 border border-emerald-200 flex items-center justify-center p-0.5 shrink-0 overflow-hidden`}
      >
        <Mascot expression={otherAvatar.mascot} size="sm" />
      </div>
    );
  };

  /** Bubble body, folded with "See more" when long (never folded while searching). */
  const renderBody = (m: ChatMessage, mine: boolean) => {
    const long = isLongMessage(m.body) && !trimmedQuery;
    const open = expanded.has(m.id);
    return (
      <>
        <p className={`px-3.5 py-2 whitespace-pre-wrap break-words text-sm ${long && !open ? 'line-clamp-8' : ''}`}>
          {highlight(m.body, trimmedQuery)}
        </p>
        {long && (
          <button
            type="button"
            onClick={() => toggleExpanded(m.id)}
            aria-expanded={open}
            className={`w-full flex items-center justify-between gap-2 px-3.5 py-2 border-t text-xs font-semibold cursor-pointer ${mine ? 'border-emerald-200/80 hover:bg-emerald-200/40' : 'border-stone-200 hover:bg-stone-200/50'
              }`}
          >
            {open ? t.chat.seeLess : t.chat.seeMore}
            {open ? <ChevronUp className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
          </button>
        )}
      </>
    );
  };

  const lineCount = text.split('\n').length;
  const tooLong = text.trim().length > MAX_LENGTH;
  const pinIsLong = pin.length > 60 || pin.includes('\n');

  return (
    // Fills the whole content area like LINE. On phones it also covers the bottom bar (‹ goes back).
    <div className="fixed inset-0 lg:left-72 z-50 bg-white flex flex-col">
      {/* Header */}
      <header className="h-16 shrink-0 flex items-center gap-2 sm:gap-3 px-2 sm:px-4 border-b border-stone-200 bg-white">
        <Link
          href={backHref}
          aria-label={t.chat.back}
          className="w-9 h-9 rounded-full hover:bg-stone-100 flex items-center justify-center shrink-0"
        >
          <ChevronLeft className="w-5 h-5 text-stone-700" />
        </Link>

        {searchOpen ? (
          <div className="flex-1 flex items-center gap-2 min-w-0 bg-stone-100 rounded-full px-3 h-10">
            <Search className="w-4 h-4 text-stone-500 shrink-0" />
            <input
              ref={searchRef}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') closeSearch();
              }}
              placeholder={t.chat.searchPlaceholder}
              aria-label={t.chat.searchPlaceholder}
              className="flex-1 min-w-0 bg-transparent outline-none text-sm text-stone-900"
            />
          </div>
        ) : (
          <>
            {renderAvatar('lg')}
            <h1 className="flex-1 min-w-0 text-base sm:text-lg font-black text-stone-900 truncate">{otherName}</h1>
          </>
        )}

        <button
          type="button"
          onClick={searchOpen ? closeSearch : openSearch}
          aria-label={searchOpen ? t.chat.clearSearch : t.chat.search}
          className="w-9 h-9 rounded-full hover:bg-stone-100 flex items-center justify-center shrink-0 cursor-pointer"
        >
          {searchOpen ? <X className="w-5 h-5 text-stone-700" /> : <Search className="w-5 h-5 text-stone-700" />}
        </button>

        {/* ⋮ menu */}
        <div ref={menuRef} className="relative shrink-0">
          <button
            type="button"
            onClick={() => setMenuOpen((o) => !o)}
            aria-label={t.chat.menu}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            className="w-9 h-9 rounded-full hover:bg-stone-100 flex items-center justify-center cursor-pointer"
          >
            <MoreVertical className="w-5 h-5 text-stone-700" />
          </button>
          {menuOpen && (
            <div
              role="menu"
              className="absolute right-0 top-full mt-1 w-60 bg-white rounded-2xl border-2 border-stone-200 shadow-lg py-1.5 z-10 animate-fadeIn"
            >
              {canEditPin && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={startEditPin}
                  className="w-full flex items-center gap-3 px-4 py-2.5 text-sm font-semibold text-stone-800 hover:bg-stone-50 cursor-pointer"
                >
                  <Megaphone className="w-4 h-4 text-sky-600" /> {t.chat.pinEdit}
                </button>
              )}
              {menuLinks.map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    role="menuitem"
                    className="flex items-center gap-3 px-4 py-2.5 text-sm font-semibold text-stone-800 hover:bg-stone-50"
                  >
                    <Icon className="w-4 h-4 text-stone-500" /> {item.label}
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      </header>

      {/* 📢 Pinned note */}
      {editingPin ? (
        <div className="shrink-0 border-b border-stone-200 bg-sky-50/60 px-3 sm:px-4 py-3 space-y-2">
          <div className="flex items-start gap-3">
            <Megaphone className="w-5 h-5 text-sky-600 mt-1.5 shrink-0" />
            <textarea
              value={pinDraft}
              onChange={(e) => {
                setPinDraft(e.target.value);
                setPinFailed(false);
              }}
              rows={3}
              maxLength={PIN_MAX_LENGTH}
              placeholder={t.chat.pinPlaceholder}
              aria-label={t.chat.pinnedNote}
              className="flex-1 resize-none rounded-xl border-2 border-sky-200 focus:border-sky-400 bg-white px-3 py-2 text-sm text-stone-900 outline-none"
            />
          </div>
          {pinFailed && (
            <p role="alert" className="text-xs font-bold text-rose-700 flex items-center gap-1.5 pl-8">
              <AlertCircle className="w-4 h-4" /> {t.chat.pinSaveFailed}
            </p>
          )}
          <div className="flex flex-wrap items-center justify-end gap-2 pl-8">
            <span className="mr-auto text-[11px] text-stone-400">
              {t.chat.pinCount.replace('{count}', String(pinDraft.length))}
            </span>
            {pin && (
              <button
                type="button"
                disabled={pinSaving}
                onClick={() => savePin('')}
                className="text-xs font-bold text-rose-700 hover:bg-rose-50 px-3 py-1.5 rounded-xl cursor-pointer disabled:opacity-50"
              >
                {t.chat.pinRemove}
              </button>
            )}
            <button
              type="button"
              onClick={() => setEditingPin(false)}
              className="text-xs font-bold text-stone-600 bg-white border border-stone-200 px-3 py-1.5 rounded-xl cursor-pointer"
            >
              {t.chat.pinCancel}
            </button>
            <button
              type="button"
              disabled={pinSaving || !pinDraft.trim()}
              onClick={() => savePin(pinDraft)}
              className="text-xs font-bold text-white bg-sky-600 hover:bg-sky-700 px-4 py-1.5 rounded-xl cursor-pointer disabled:opacity-40"
            >
              {pinSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : t.chat.pinSave}
            </button>
          </div>
        </div>
      ) : (
        pin && (
          <div className="shrink-0 border-b border-stone-200 bg-white px-3 sm:px-4 py-2.5 flex items-start gap-3">
            <Megaphone className="w-5 h-5 text-sky-600 mt-0.5 shrink-0" aria-label={t.chat.pinnedNote} />
            <p className={`flex-1 min-w-0 text-sm text-stone-800 whitespace-pre-wrap break-words ${pinExpanded ? '' : 'line-clamp-2'}`}>
              {pin}
            </p>
            {canEditPin && (
              <button
                type="button"
                onClick={startEditPin}
                aria-label={t.chat.pinEdit}
                className="w-8 h-8 rounded-full hover:bg-stone-100 flex items-center justify-center shrink-0 cursor-pointer"
              >
                <Pencil className="w-4 h-4 text-stone-500" />
              </button>
            )}
            {pinIsLong && (
              <button
                type="button"
                onClick={() => setPinExpanded((e) => !e)}
                aria-expanded={pinExpanded}
                aria-label={pinExpanded ? t.chat.collapsePin : t.chat.expandPin}
                className="w-8 h-8 rounded-full hover:bg-stone-100 flex items-center justify-center shrink-0 cursor-pointer"
              >
                {pinExpanded ? <ChevronUp className="w-4 h-4 text-stone-500" /> : <ChevronDown className="w-4 h-4 text-stone-500" />}
              </button>
            )}
          </div>
        )
      )}

      {/* Messages */}
      <div
        ref={scrollRef}
        role="log"
        aria-live="polite"
        aria-label={t.chat.messagesLabel}
        className="flex-1 overflow-y-auto bg-white px-3 sm:px-5 py-4 space-y-1.5"
      >
        {visible === null ? (
          <div className="h-full flex items-center justify-center">
            <Loader2 className="w-6 h-6 text-stone-400 animate-spin" />
          </div>
        ) : visible.length === 0 ? (
          <div className="h-full flex items-center justify-center text-center px-6">
            <p className="text-sm font-semibold text-stone-500">
              {trimmedQuery ? t.chat.noResults.replace('{query}', trimmedQuery) : emptyText}
            </p>
          </div>
        ) : (
          visible.map((m, i) => {
            const prev = visible[i - 1];
            const newDay = !prev || formatDateKey(new Date(prev.created_at)) !== formatDateKey(new Date(m.created_at));
            const mine = m.sender_id === myId;
            const firstOfRun = newDay || !prev || prev.sender_id !== m.sender_id;

            return (
              <React.Fragment key={m.id}>
                {newDay && (
                  <div className="flex justify-center py-2">
                    <span className="text-[11px] font-bold text-stone-500 bg-stone-100 px-3 py-0.5 rounded-full">
                      {dayLabel(m.created_at)}
                    </span>
                  </div>
                )}

                {mine ? (
                  <div className={`flex justify-end items-end gap-1.5 ${firstOfRun ? 'pt-2' : ''}`}>
                    <div className="flex flex-col items-end text-[10px] leading-tight text-stone-400 shrink-0">
                      {m.read_at && <span className="font-bold text-emerald-700">{t.chat.read}</span>}
                      <span>{timeLabel(m.created_at)}</span>
                    </div>
                    <div className="relative max-w-[75%] sm:max-w-[70%]">
                      {firstOfRun && (
                        <span
                          aria-hidden="true"
                          className="absolute top-0 -right-1.5 w-3 h-3 bg-emerald-100 [clip-path:polygon(0_0,100%_0,0_100%)]"
                        />
                      )}
                      <div
                        className={`bg-emerald-100 text-stone-900 rounded-2xl overflow-hidden ${firstOfRun ? 'rounded-tr-none' : ''}`}
                      >
                        {renderBody(m, true)}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className={`flex items-start gap-2 ${firstOfRun ? 'pt-2' : ''}`}>
                    {/* Picture + name only on the first message of a run */}
                    {firstOfRun ? renderAvatar('sm') : <div className="w-8 shrink-0" />}
                    <div className="min-w-0 max-w-[75%] sm:max-w-[70%]">
                      {firstOfRun && <p className="text-[11px] font-bold text-stone-600 mb-0.5 truncate">{otherName}</p>}
                      <div className="flex items-end gap-1.5">
                        <div className="relative min-w-0">
                          {firstOfRun && (
                            <span
                              aria-hidden="true"
                              className="absolute top-0 -left-1.5 w-3 h-3 bg-stone-100 [clip-path:polygon(0_0,100%_0,100%_100%)]"
                            />
                          )}
                          <div
                            className={`bg-stone-100 text-stone-900 rounded-2xl overflow-hidden ${firstOfRun ? 'rounded-tl-none' : ''}`}
                          >
                            {renderBody(m, false)}
                          </div>
                        </div>
                        <span className="text-[10px] text-stone-400 shrink-0">{timeLabel(m.created_at)}</span>
                      </div>
                    </div>
                  </div>
                )}
              </React.Fragment>
            );
          })
        )}
      </div>

      {/* Flat input, LINE-style */}
      <div className="shrink-0 border-t border-stone-200 bg-white pb-safe lg:pb-3">
        {sendFailed && (
          <p role="alert" className="px-4 pt-2 text-xs font-bold text-rose-700 flex items-center gap-1.5">
            <AlertCircle className="w-4 h-4" /> {t.chat.sendFailed}
          </p>
        )}
        <textarea
          ref={inputRef}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setSendFailed(false);
          }}
          onKeyDown={onKeyDown}
          rows={Math.min(5, Math.max(2, lineCount))}
          placeholder={t.chat.placeholder}
          aria-label={t.chat.placeholder}
          aria-describedby="chat-hint"
          className="block w-full resize-none border-0 outline-none bg-transparent px-4 pt-3 pb-1 text-sm text-stone-900 placeholder:text-stone-400"
        />
        <div className="flex items-center gap-3 px-3 sm:px-4">
          <span id="chat-hint" className="hidden sm:inline text-[11px] text-stone-400">
            {t.chat.enterHint}
          </span>
          {text.length > MAX_LENGTH - 200 && (
            <span className={`text-[11px] font-bold ${tooLong ? 'text-rose-600' : 'text-stone-400'}`}>
              {t.chat.charCount.replace('{count}', String(text.trim().length))}
            </span>
          )}
          <button
            type="button"
            onClick={send}
            disabled={!text.trim() || tooLong || sending}
            className="ml-auto inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-emerald-500 hover:bg-emerald-600 text-white text-sm font-bold cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {sending && <Loader2 className="w-4 h-4 animate-spin" />}
            {t.chat.send}
          </button>
        </div>
      </div>
    </div>
  );
}
