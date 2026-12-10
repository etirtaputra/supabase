'use client';
/**
 * Ask MIRA — a chat with MIRA inside the Inbox (owner, 2026-12-10: "the user
 * can also chat with her to check on something or do something like checking
 * to see the channel in basecamp and input the data there into ICAPROC", and
 * "in the chat i can usually paste image and upload any files into the
 * telegram chat. Can i do the same?").
 *
 * Paste a picture (Ctrl+V / Cmd+V), drop files, or pick them: several at a
 * time, any type, ≤ 20 MB each. They go to the private mira-chat bucket, in
 * the person's own folder, and the server hands them to MIRA (pictures as
 * pictures where her API takes them; otherwise their text and a link).
 * She answers in words. When she enters data, it comes back as a draft in the
 * Inbox — the cards under her answer — reviewed and saved on /inbox/<id>.
 * Owner and buy admins only — never sales. Every message is kept.
 */
import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import { useT } from '@/hooks/useT';
import { usePageTitle } from '@/hooks/usePageTitle';
import { ROLE_PERMISSIONS } from '@/constants/roles';
import { canOpenPath } from '@/constants/navigation';
import { BAR_BTN, BAR_BTN_OFF, BAR_BTN_ON, BAR_BOX, ROW_BTN } from '@/constants/controls';
import BrandMenu from '@/components/ui/BrandMenu';
import { createSupabaseClient } from '@/lib/supabase';
import { canImport } from '@/lib/importAccess';
import { shrinkPhoto } from '@/lib/shrinkPhoto';
import { fmtDayTime } from '@/lib/formatters';

const BUCKET = 'mira-chat';
const MAX_BYTES = 20 * 1024 * 1024;
const MAX_FILES = 10;

interface ChatFile { path: string; name: string; mime: string; size: number }
interface Message {
  message_id?: string; role: 'user' | 'assistant'; content: string; created_at: string;
  files?: ChatFile[] | null; draft_item_ids?: string[] | null; error?: string | null;
}
interface Conversation { conversation_id: string; title: string; last_at: string }
interface DraftInfo { item_id: string; note: string | null; status: string }
interface Pending { key: string; file: File; preview: string | null }

const NOTE_PREFIX = 'From the Ask MIRA chat: ';
const kb = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const safeName = (s: string) => s.replace(/[^\w.\-]+/g, '_').slice(-80) || 'file';

export default function AskMiraPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-chrome" />}>
      <AskMira />
    </Suspense>
  );
}

function AskMira() {
  const { t, tf } = useT();
  const router = useRouter();
  const params = useSearchParams();
  const supabase = createSupabaseClient();
  const { user, profile, loading: authLoading } = useAuth();
  usePageTitle(t('Ask MIRA'));

  useEffect(() => { if (!authLoading && !user) router.replace('/login?next=/inbox/mira'); }, [authLoading, user, router]);
  // The Inbox's own gate (buy side), and the import gate on top: owner and buy_admin only.
  useEffect(() => {
    if (profile && (!canOpenPath(ROLE_PERMISSIONS[profile.role], '/inbox') || !canImport(profile.role))) router.replace('/unauthorized');
  }, [profile, router]);
  const allowed = !!user && !!profile && canImport(profile.role);

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(params.get('c'));
  const [messages, setMessages] = useState<Message[]>([]);
  const [drafts, setDrafts] = useState<Record<string, DraftInfo>>({});
  const [text, setText] = useState('');
  const [pending, setPending] = useState<Pending[]>([]);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const pickRef = useRef<HTMLInputElement>(null);
  const endRef = useRef<HTMLDivElement>(null);

  const token = useCallback(async () => (await supabase.auth.getSession()).data.session?.access_token ?? '', [supabase]);
  const api = useCallback(async (url: string, init?: RequestInit) => {
    const res = await fetch(url, { ...init, headers: { ...(init?.headers ?? {}), Authorization: `Bearer ${await token()}` } });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(j.error || `HTTP ${res.status}`);
    return j;
  }, [token]);

  const loadDrafts = useCallback(async (ids: string[]) => {
    if (!ids.length) return;
    const { data } = await supabase.from('43.0_inbox_items').select('item_id, note, status').in('item_id', ids);
    setDrafts((d) => ({ ...d, ...Object.fromEntries(((data ?? []) as DraftInfo[]).map((r) => [r.item_id, r])) }));
  }, [supabase]);

  const loadList = useCallback(async () => {
    try { setConversations((await api('/api/inbox/mira/chat')).conversations ?? []); } catch { /* the list is a help, not the chat */ }
  }, [api]);
  const loadConversation = useCallback(async (id: string) => {
    try {
      const j = await api(`/api/inbox/mira/chat?conversation=${id}`);
      const list = (j.messages ?? []) as Message[];
      setMessages(list);
      await loadDrafts(list.flatMap((m) => m.draft_item_ids ?? []));
    } catch (e) { setProblem(e instanceof Error ? e.message : String(e)); }
  }, [api, loadDrafts]);

  useEffect(() => { if (allowed) void loadList(); }, [allowed, loadList]);
  useEffect(() => { if (allowed && conversationId) void loadConversation(conversationId); }, [allowed, conversationId, loadConversation]);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [messages.length, sending]);

  function openConversation(id: string | null) {
    setConversationId(id);
    setMessages([]);
    setProblem(null);
    router.replace(id ? `/inbox/mira?c=${id}` : '/inbox/mira');
  }

  function addFiles(list: FileList | File[] | null) {
    if (!list) return;
    const next: Pending[] = [];
    const errs: string[] = [];
    for (const f of Array.from(list)) {
      if (f.size > MAX_BYTES) { errs.push(tf('{name} is over 20 MB.', { name: f.name })); continue; }
      const name = f.name && f.name !== 'image.png' ? f.name : `pasted-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '')}.${(f.type.split('/')[1] || 'png').replace('jpeg', 'jpg')}`;
      const file = name === f.name ? f : new File([f], name, { type: f.type });
      next.push({ key: `${name}-${f.size}-${Math.random()}`, file, preview: f.type.startsWith('image/') ? URL.createObjectURL(f) : null });
    }
    setPending((p) => {
      const all = [...p, ...next];
      if (all.length > MAX_FILES) errs.push(tf('Send at most {n} files in one message.', { n: MAX_FILES }));
      return all.slice(0, MAX_FILES);
    });
    setProblem(errs.length ? errs.join(' ') : null);
  }
  const dropPending = (key: string) => setPending((p) => {
    const gone = p.find((x) => x.key === key);
    if (gone?.preview) URL.revokeObjectURL(gone.preview);
    return p.filter((x) => x.key !== key);
  });

  async function send() {
    const words = text.trim();
    if ((!words && !pending.length) || sending || !user) return;
    setSending(true); setProblem(null);
    const cid = conversationId ?? crypto.randomUUID();
    const optimistic: Message = { role: 'user', content: words, created_at: new Date().toISOString(), files: pending.map((p) => ({ path: '', name: p.file.name, mime: p.file.type, size: p.file.size })) };
    setMessages((m) => [...m, optimistic]);
    try {
      // The files go straight to the person's own folder; the server gets their paths.
      const files: ChatFile[] = [];
      for (const p of pending) {
        const file = p.file.type.startsWith('image/') ? await shrinkPhoto(p.file) : p.file;
        const path = `${user.id}/${cid}/${crypto.randomUUID()}-${safeName(file.name)}`;
        const up = await supabase.storage.from(BUCKET).upload(path, file, { contentType: file.type || 'application/octet-stream', upsert: false });
        if (up.error) throw new Error(tf('{name} could not be uploaded: {error}', { name: file.name, error: up.error.message }));
        files.push({ path, name: file.name, mime: file.type || 'application/octet-stream', size: file.size });
      }
      const j = await api('/api/inbox/mira/chat', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ conversation_id: cid, text: words, files }),
      });
      setText('');
      pending.forEach((p) => p.preview && URL.revokeObjectURL(p.preview));
      setPending([]);
      setMessages((m) => [...m.slice(0, -1), ...((j.messages ?? []) as Message[])]);
      await loadDrafts(((j.drafts ?? []) as { item_id: string }[]).map((d) => d.item_id));
      if (!conversationId) { setConversationId(cid); router.replace(`/inbox/mira?c=${cid}`); }
      void loadList();
    } catch (e) {
      setMessages((m) => m.slice(0, -1));
      setProblem(e instanceof Error ? e.message : String(e));
    } finally { setSending(false); }
  }

  async function openFile(f: ChatFile) {
    if (!f.path) return;
    const { data } = await supabase.storage.from(BUCKET).createSignedUrl(f.path, 600);
    if (data?.signedUrl) window.open(data.signedUrl, '_blank', 'noopener');
  }

  return (
    <div className="min-h-screen bg-chrome text-slate-200 font-sans text-sm flex flex-col">
      <div className="border-b border-slate-800/60 bg-chrome/80 backdrop-blur-md sticky top-0 z-30">
        <div className="max-w-[1200px] mx-auto px-3 sm:px-4 md:px-6 py-2.5 sm:py-3 flex items-center justify-between gap-2.5">
          <BrandMenu wordmarkClass="text-xl md:text-2xl font-extrabold" subtitle={t('Ask MIRA — she answers, and her entries come back as drafts')} />
          <Link href="/inbox" className={`${BAR_BTN} px-3 ${BAR_BTN_OFF}`}>{t('← Back to the Inbox')}</Link>
        </div>
      </div>

      {!allowed ? <p className="p-6 text-slate-500">{t('Loading…')}</p> : (
        <main className="flex-1 w-full max-w-[1200px] mx-auto px-3 sm:px-4 md:px-6 py-4 grid gap-4 md:grid-cols-[220px_minmax(0,1fr)]">
          {/* Conversations */}
          <aside className="space-y-2 md:sticky md:top-20 md:self-start">
            <button type="button" onClick={() => openConversation(null)} className={`${BAR_BTN} px-3 w-full ${conversationId ? BAR_BTN_OFF : BAR_BTN_ON}`}>{t('+ New chat')}</button>
            <div className="hidden md:block space-y-1 max-h-[70vh] overflow-auto">
              {conversations.map((c) => (
                <button key={c.conversation_id} type="button" onClick={() => openConversation(c.conversation_id)}
                  className={`block w-full text-left rounded-lg px-2.5 py-1.5 text-[12px] ${c.conversation_id === conversationId ? 'bg-sky-500/15 text-sky-100' : 'text-slate-400 hover:bg-slate-800/60'}`}>
                  <span className="block truncate">{c.title || t('(files only)')}</span>
                  <span className="block text-[10.5px] text-slate-500">{fmtDayTime(c.last_at)}</span>
                </button>
              ))}
            </div>
          </aside>

          {/* The chat */}
          <section className={`flex flex-col rounded-2xl border bg-slate-900/40 min-h-[70vh] ${dragging ? 'border-sky-400 border-dashed' : 'border-slate-800'}`}
            onDragOver={(e) => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)}
            onDrop={(e) => { e.preventDefault(); setDragging(false); addFiles(e.dataTransfer.files); }}>
            <div className="flex-1 overflow-auto p-3 sm:p-4 space-y-3">
              {messages.length === 0 && !sending && (
                <div className="text-slate-400 space-y-1.5 max-w-prose">
                  <p className="text-slate-200 font-semibold">{t('Ask MIRA anything, or ask her to enter something.')}</p>
                  <p className="text-[12.5px]">{t('For example: “What did the supplier say in the Basecamp channel about PI-2026-55?” or “Enter this payment slip.”')}</p>
                  <p className="text-[12.5px]">{t('Paste a picture, drop files here, or attach them. Her entries come back as drafts in the Inbox. Nothing is saved until you check a draft and press Save.')}</p>
                </div>
              )}
              {messages.map((m, i) => (
                <div key={m.message_id ?? i} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                  <div className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 space-y-2 ${m.role === 'user' ? 'bg-sky-600/25 text-slate-100' : 'bg-slate-800/70 text-slate-200'}`}>
                    {m.content && <p className="whitespace-pre-wrap break-words">{m.content}</p>}
                    {!!m.files?.length && (
                      <div className="flex flex-wrap gap-1.5">
                        {m.files.map((f, j) => (
                          <button key={j} type="button" onClick={() => void openFile(f)} disabled={!f.path}
                            className={`${ROW_BTN} px-2 ${BAR_BTN_OFF} max-w-[220px]`} title={f.name}>
                            <span className="truncate">📎 {f.name}</span><span className="text-slate-500 text-[10.5px] ml-1">{kb(f.size)}</span>
                          </button>
                        ))}
                      </div>
                    )}
                    {!!m.draft_item_ids?.length && (
                      <div className="space-y-1.5">
                        {m.draft_item_ids.map((id) => {
                          const d = drafts[id];
                          const saved = d?.status === 'done';
                          return (
                            <Link key={id} href={`/inbox/${id}`} className={`flex items-center gap-2 rounded-xl border px-3 py-2 ${saved ? 'border-emerald-500/30 bg-emerald-500/10' : 'border-sky-500/40 bg-sky-500/10 hover:bg-sky-500/15'}`}>
                              <span className="truncate text-slate-100">{d?.note?.startsWith(NOTE_PREFIX) ? d.note.slice(NOTE_PREFIX.length) : t('Draft in the Inbox')}</span>
                              <span className={`ml-auto text-[12px] flex-shrink-0 ${saved ? 'text-emerald-300' : 'text-sky-300'}`}>
                                {saved ? `✓ ${t('Saved')}` : d?.status === 'dismissed' ? t('Dismissed') : `${t('Review and save')} →`}
                              </span>
                            </Link>
                          );
                        })}
                      </div>
                    )}
                    {m.error && <p className="text-[12px] text-red-300">{m.error}</p>}
                    <p className="text-[10.5px] text-slate-500">{fmtDayTime(m.created_at)}</p>
                  </div>
                </div>
              ))}
              {sending && (
                <div className="flex items-center gap-2 text-slate-400">
                  <span className="w-4 h-4 border-2 border-sky-400/30 border-t-sky-400 rounded-full animate-spin" />
                  {t('MIRA is answering… (this can take a minute)')}
                </div>
              )}
              <div ref={endRef} />
            </div>

            {/* Compose */}
            <div className="border-t border-slate-800 p-2.5 sm:p-3 space-y-2">
              {problem && <p className="text-[12px] text-red-300">{problem}</p>}
              {pending.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {pending.map((p) => (
                    <div key={p.key} className="flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800/60 pl-1.5 pr-2 py-1 max-w-[260px]">
                      {p.preview
                        ? <img src={p.preview} alt="" className="w-8 h-8 rounded object-cover" /> // eslint-disable-line @next/next/no-img-element
                        : <span className="w-8 h-8 rounded bg-slate-700/60 grid place-items-center text-[10px] text-slate-300 uppercase">{(p.file.name.split('.').pop() || '?').slice(0, 4)}</span>}
                      <span className="truncate text-[12px] text-slate-200" title={p.file.name}>{p.file.name}</span>
                      <span className="text-[10.5px] text-slate-500 flex-shrink-0">{kb(p.file.size)}</span>
                      <button type="button" onClick={() => dropPending(p.key)} aria-label={t('Remove file')} className="text-slate-500 hover:text-red-300">✕</button>
                    </div>
                  ))}
                </div>
              )}
              <div className="flex items-end gap-2">
                <button type="button" onClick={() => pickRef.current?.click()} aria-label={t('Attach files')} title={t('Attach files')} className={`${BAR_BTN} px-3 ${BAR_BTN_OFF}`}>📎</button>
                <textarea value={text} rows={Math.min(6, Math.max(1, text.split('\n').length))} placeholder={t('Write to MIRA… (paste a picture, or drop files)')}
                  aria-label={t('Message to MIRA')}
                  className={`${BAR_BOX} flex-1 resize-none px-3 py-2 text-base sm:text-sm text-white`}
                  onChange={(e) => setText(e.target.value)}
                  onPaste={(e) => { if (e.clipboardData.files.length) { e.preventDefault(); addFiles(e.clipboardData.files); } }}
                  onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(); } }} />
                <button type="button" disabled={sending || (!text.trim() && !pending.length)} onClick={() => void send()} className={`${BAR_BTN} px-4 ${BAR_BTN_ON} disabled:opacity-50`}>{t('Send')}</button>
              </div>
              <input ref={pickRef} type="file" multiple className="hidden" onChange={(e) => { addFiles(e.target.files); e.target.value = ''; }} />
              <p className="text-[11px] text-slate-500">{t('Enter sends · Shift+Enter for a new line · up to 10 files, 20 MB each. Only you and the owner can see this chat.')}</p>
            </div>
          </section>
        </main>
      )}
    </div>
  );
}
