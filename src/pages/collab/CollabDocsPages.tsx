import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BookOpen,
  Check,
  Clock,
  Eye,
  FileEdit,
  FileText,
  Lock,
  Mail,
  NotebookPen,
  Plus,
  Printer,
  Share2,
  Trash2,
  Users,
} from 'lucide-react';
import { DashboardLayout } from '../../components/DashboardLayout';
import { EmptyState, ErrorBanner, InlineSpinner } from '../../components/UiStates';
import {
  Alert,
  Avatar,
  Badge,
  Button,
  Card,
  Input,
  Modal,
  Select,
  Textarea,
} from '../../components/ui';
import { useEduCore } from '../../context/EduCoreContext';
import { ROLE_LABELS } from '../../lib/rbac';
import { supabase } from '../../lib/supabase/client';
import type {
  CollabDocType,
  CollabDocumentRecord,
  CollabPresenceRecord,
  UserRole,
} from '../../types/educore';

interface EnrichedCollabDoc extends CollabDocumentRecord {
  creator_name?: string;
  last_edited_by_name?: string | null;
  collaborator_names?: string[];
  is_owner?: boolean;
  can_edit?: boolean;
}

interface StaffUserOption {
  id: string;
  full_name: string;
  role: UserRole;
}

const DOC_TYPE_LABELS: Record<CollabDocType, string> = {
  note: 'Catatan Bersama',
  minutes: 'Notulen Rapat',
  letter_draft: 'Draft Surat',
  material_draft: 'Draft Materi',
};

const DOC_TYPE_BADGE: Record<CollabDocType, 'neutral' | 'primary' | 'info' | 'success'> = {
  note: 'neutral',
  minutes: 'info',
  letter_draft: 'primary',
  material_draft: 'success',
};

// Safe JSX inline formatter (zero dangerouslySetInnerHTML)
function renderInlineMarkdown(text: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  const pattern = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  let keyCounter = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIdx) {
      nodes.push(text.slice(lastIdx, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(
        <strong key={`b-${keyCounter++}`} className="font-semibold text-neutral-900 dark:text-white">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      nodes.push(
        <em key={`i-${keyCounter++}`} className="italic">
          {token.slice(1, -1)}
        </em>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code
          key={`c-${keyCounter++}`}
          className="rounded bg-surface-muted px-1.5 py-0.5 font-mono text-[11px] text-primary-700 dark:text-primary-300"
        >
          {token.slice(1, -1)}
        </code>
      );
    }
    lastIdx = match.index + token.length;
  }
  if (lastIdx < text.length) {
    nodes.push(text.slice(lastIdx));
  }
  return nodes;
}

function SafeMarkdownPreview({ markdown }: { markdown: string }) {
  const lines = markdown.split(/\r?\n/);
  const elements: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (line.trim().startsWith('```')) {
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      elements.push(
        <pre
          key={`code-${i}`}
          className="rounded-xl bg-neutral-900 text-neutral-100 p-3 text-xs font-mono overflow-x-auto my-2"
        >
          <code>{codeLines.join('\n')}</code>
        </pre>
      );
      i += 1;
      continue;
    }

    if (/^---+$/.test(line.trim())) {
      elements.push(<hr key={`hr-${i}`} className="my-3 border-border-subtle" />);
      i += 1;
      continue;
    }

    if (line.startsWith('### ')) {
      elements.push(
        <h3 key={`h3-${i}`} className="text-sm font-bold text-neutral-900 dark:text-white mt-3 mb-1">
          {renderInlineMarkdown(line.slice(4))}
        </h3>
      );
      i += 1;
      continue;
    }
    if (line.startsWith('## ')) {
      elements.push(
        <h2 key={`h2-${i}`} className="text-base font-bold text-neutral-900 dark:text-white mt-4 mb-1.5">
          {renderInlineMarkdown(line.slice(3))}
        </h2>
      );
      i += 1;
      continue;
    }
    if (line.startsWith('# ')) {
      elements.push(
        <h1
          key={`h1-${i}`}
          className="text-lg font-bold text-neutral-900 dark:text-white border-b border-border-subtle pb-1.5 mt-2 mb-2"
        >
          {renderInlineMarkdown(line.slice(2))}
        </h1>
      );
      i += 1;
      continue;
    }

    if (line.startsWith('> ')) {
      elements.push(
        <blockquote
          key={`bq-${i}`}
          className="border-l-3 border-primary-500 pl-3 py-1 my-2 text-xs text-neutral-600 dark:text-neutral-300 bg-surface-muted/50 rounded-r-lg"
        >
          {renderInlineMarkdown(line.slice(2))}
        </blockquote>
      );
      i += 1;
      continue;
    }

    // Checklists / Bullet list
    if (/^\s*[-*]\s+/.test(line)) {
      const items: React.ReactNode[] = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        const raw = lines[i].replace(/^\s*[-*]\s+/, '');
        if (raw.startsWith('[ ] ') || raw.startsWith('[x] ') || raw.startsWith('[X] ')) {
          const checked = raw[1].toLowerCase() === 'x';
          items.push(
            <li key={`chk-${i}`} className="flex items-start gap-2 list-none">
              <span
                className={`mt-0.5 inline-flex h-4 w-4 items-center justify-center rounded border text-[10px] shrink-0 ${
                  checked
                    ? 'bg-primary-600 border-primary-600 text-white'
                    : 'border-border-strong bg-surface-card'
                }`}
              >
                {checked ? <Check className="h-3 w-3" /> : null}
              </span>
              <span className={checked ? 'line-through text-neutral-400 dark:text-neutral-500' : ''}>
                {renderInlineMarkdown(raw.slice(4))}
              </span>
            </li>
          );
        } else {
          items.push(<li key={`li-${i}`}>{renderInlineMarkdown(raw)}</li>);
        }
        i += 1;
      }
      elements.push(
        <ul key={`ul-${i}`} className="list-disc pl-5 space-y-1 my-2 text-xs text-neutral-700 dark:text-neutral-200">
          {items}
        </ul>
      );
      continue;
    }

    // Numbered list
    if (/^\s*\d+\.\s+/.test(line)) {
      const items: React.ReactNode[] = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        const raw = lines[i].replace(/^\s*\d+\.\s+/, '');
        items.push(<li key={`oli-${i}`}>{renderInlineMarkdown(raw)}</li>);
        i += 1;
      }
      elements.push(
        <ol key={`ol-${i}`} className="list-decimal pl-5 space-y-1 my-2 text-xs text-neutral-700 dark:text-neutral-200">
          {items}
        </ol>
      );
      continue;
    }

    if (!line.trim()) {
      elements.push(<div key={`sp-${i}`} className="h-2" />);
      i += 1;
      continue;
    }

    elements.push(
      <p key={`p-${i}`} className="text-xs leading-relaxed text-neutral-700 dark:text-neutral-200">
        {renderInlineMarkdown(line)}
      </p>
    );
    i += 1;
  }

  return <div className="space-y-1">{elements}</div>;
}

export function CollabDocsPage() {
  const { session, classes, getAuthHeaders, notify, schoolSettings } = useEduCore();
  const navigate = useNavigate();

  const [documents, setDocuments] = useState<EnrichedCollabDoc[]>([]);
  const [staffUsers, setStaffUsers] = useState<StaffUserOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filterType, setFilterType] = useState<'all' | CollabDocType>('all');
  const [filterScope, setFilterScope] = useState<'all' | 'own' | 'shared'>('all');

  const [activeDocId, setActiveDocId] = useState<string | null>(null);
  const [activeDocMeta, setActiveDocMeta] = useState<EnrichedCollabDoc | null>(null);
  const [editorTitle, setEditorTitle] = useState('');
  const [editorContent, setEditorContent] = useState('');
  const [editorType, setEditorType] = useState<CollabDocType>('note');
  const [presenceList, setPresenceList] = useState<CollabPresenceRecord[]>([]);
  const [realtimePeers, setRealtimePeers] = useState<
    Array<{ user_id: string; user_name: string; user_role?: UserRole }>
  >([]);
  const [realtimeConnected, setRealtimeConnected] = useState(false);

  const [savingStatus, setSavingStatus] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [conflictWarning, setConflictWarning] = useState<string | null>(null);

  // Refs to guard against infinite remote sync echoes (per realtime_guidelines)
  const isRemoteUpdateRef = useRef(false);
  const dirtyRef = useRef(false);
  const baseUpdatedAtRef = useRef<string>('');
  const saveTimerRef = useRef<number | null>(null);
  const channelRef = useRef<ReturnType<NonNullable<typeof supabase>['channel']> | null>(null);

  // Modals
  const [createOpen, setCreateOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newType, setNewType] = useState<CollabDocType>('note');
  const [creating, setCreating] = useState(false);

  const [shareOpen, setShareOpen] = useState(false);
  const [shareCollaborators, setShareCollaborators] = useState<string[]>([]);
  const [shareReadonly, setShareReadonly] = useState(false);
  const [savingShare, setSavingShare] = useState(false);

  const [exportModalTarget, setExportModalTarget] = useState<
    'material' | 'letter' | 'minutes' | null
  >(null);
  const [exportClassId, setExportClassId] = useState('');
  const [exportSubject, setExportSubject] = useState('Umum');
  const [exportLetterNumber, setExportLetterNumber] = useState('421.3/112/SAKUSEKOLAH/2026');
  const [exportRecipient, setExportRecipient] = useState('Bapak/Ibu Wali Murid');
  const [exportMeetingDate, setExportMeetingDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [exporting, setExporting] = useState(false);
  const [printPreviewExport, setPrintPreviewExport] = useState<{
    target: 'letter' | 'minutes';
    title: string;
    metaLine: string;
    content: string;
  } | null>(null);

  useEffect(() => {
    if (!exportClassId && classes[0]) {
      setExportClassId(classes[0].id);
    }
  }, [classes, exportClassId]);

  const loadDocuments = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const resp = await fetch('/api/collab/documents', { headers: getAuthHeaders() });
      const json = await resp.json();
      if (!resp.ok) throw new Error(json.error || 'Gagal memuat dokumen kolaboratif.');
      const list = (json.data.documents || []) as EnrichedCollabDoc[];
      setDocuments(list);
      setStaffUsers((json.data.staffUsers || []) as StaffUserOption[]);
      setActiveDocId((prev) => {
        if (prev && list.some((d) => d.id === prev)) return prev;
        return list[0]?.id || null;
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal memuat dokumen kolaboratif.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [getAuthHeaders]);

  useEffect(() => {
    void loadDocuments();
  }, [loadDocuments]);

  const selectAndLoadDoc = useCallback(
    async (docId: string) => {
      try {
        const resp = await fetch(`/api/collab/documents/${docId}`, {
          headers: getAuthHeaders(),
        });
        const json = await resp.json();
        if (!resp.ok) return;
        const doc = json.data.document as EnrichedCollabDoc;
        isRemoteUpdateRef.current = true;
        setActiveDocMeta(doc);
        setEditorTitle(doc.title);
        setEditorContent(doc.content_markdown);
        setEditorType(doc.doc_type);
        setPresenceList((json.data.presence || []) as CollabPresenceRecord[]);
        baseUpdatedAtRef.current = doc.updated_at;
        dirtyRef.current = false;
        setConflictWarning(null);
        setSavingStatus('idle');
        window.setTimeout(() => {
          isRemoteUpdateRef.current = false;
        }, 0);
      } catch {
        // handled on next poll
      }
    },
    [getAuthHeaders]
  );

  useEffect(() => {
    if (!activeDocId) {
      setActiveDocMeta(null);
      return;
    }
    void selectAndLoadDoc(activeDocId);
  }, [activeDocId, selectAndLoadDoc]);

  const persistToServer = useCallback(
    async (payload: {
      docId: string;
      title: string;
      content_markdown: string;
      doc_type: CollabDocType;
    }) => {
      setSavingStatus('saving');
      try {
        const resp = await fetch(`/api/collab/documents/${payload.docId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
          body: JSON.stringify({
            title: payload.title,
            content_markdown: payload.content_markdown,
            doc_type: payload.doc_type,
            base_updated_at: baseUpdatedAtRef.current,
          }),
        });
        const json = await resp.json();
        if (!resp.ok) {
          notify(json.error || 'Gagal menyimpan perubahan dokumen.', 'error');
          setSavingStatus('idle');
          return;
        }
        const updatedDoc = json.data.document as EnrichedCollabDoc;
        baseUpdatedAtRef.current = updatedDoc.updated_at;
        dirtyRef.current = false;
        setActiveDocMeta(updatedDoc);
        setDocuments((prev) =>
          prev.map((d) => (d.id === updatedDoc.id ? { ...d, ...updatedDoc } : d))
        );
        if (json.data.conflictWarning) {
          setConflictWarning(String(json.data.conflictWarning));
        }
        setSavingStatus('saved');
      } catch {
        setSavingStatus('idle');
      }
    },
    [getAuthHeaders, notify]
  );

  // Supabase Realtime channel (broadcast + presence) when live Supabase active
  useEffect(() => {
    if (!activeDocId || !session || session.isDemo || !supabase) {
      setRealtimeConnected(false);
      setRealtimePeers([]);
      return;
    }

    const client = supabase;
    const channel = client.channel(`collab:${activeDocId}`, {
      config: { presence: { key: session.id } },
    });
    channelRef.current = channel;

    channel
      .on('broadcast', { event: 'doc_patch' }, ({ payload }) => {
        if (!payload || payload.senderId === session.id) return;
        const incomingUpdatedAt =
          typeof payload.updated_at === 'string' ? payload.updated_at : new Date().toISOString();

        if (dirtyRef.current) {
          setConflictWarning(
            `Dokumen diperbarui oleh ${String(payload.senderName || 'Kolaborator')} secara langsung.`
          );
          return;
        }

        isRemoteUpdateRef.current = true;
        if (typeof payload.title === 'string') setEditorTitle(payload.title);
        if (typeof payload.content_markdown === 'string') {
          setEditorContent(payload.content_markdown);
        }
        baseUpdatedAtRef.current = incomingUpdatedAt;
        window.setTimeout(() => {
          isRemoteUpdateRef.current = false;
        }, 0);
      })
      .on('presence', { event: 'sync' }, () => {
        const state = channel.presenceState<{
          user_id: string;
          user_name: string;
          user_role?: UserRole;
        }>();
        const peers: Array<{ user_id: string; user_name: string; user_role?: UserRole }> = [];
        for (const key of Object.keys(state)) {
          const arr = state[key];
          if (Array.isArray(arr) && arr[0]) {
            peers.push(arr[0]);
          }
        }
        setRealtimePeers(peers);
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          setRealtimeConnected(true);
          void channel.track({
            user_id: session.id,
            user_name: session.full_name,
            user_role: session.role,
          });
        } else {
          setRealtimeConnected(false);
        }
      });

    return () => {
      setRealtimeConnected(false);
      setRealtimePeers([]);
      channelRef.current = null;
      void client.removeChannel(channel);
    };
  }, [activeDocId, session]);

  // 2-second fallback polling + presence heartbeat (works in Demo & Live)
  useEffect(() => {
    if (!activeDocId) return;
    let cancelled = false;

    const tick = async () => {
      if (cancelled) return;
      try {
        const presResp = await fetch(`/api/collab/documents/${activeDocId}/presence`, {
          method: 'POST',
          headers: getAuthHeaders(),
        });
        if (!presResp.ok) return;
        const presJson = await presResp.json();
        if (cancelled) return;
        setPresenceList((presJson.data.presence || []) as CollabPresenceRecord[]);

        const serverUpdatedAt = String(presJson.data.updated_at || '');
        if (
          serverUpdatedAt &&
          baseUpdatedAtRef.current &&
          new Date(serverUpdatedAt).getTime() > new Date(baseUpdatedAtRef.current).getTime()
        ) {
          const docResp = await fetch(`/api/collab/documents/${activeDocId}`, {
            headers: getAuthHeaders(),
          });
          if (!docResp.ok) return;
          const docJson = await docResp.json();
          if (cancelled) return;
          const latest = docJson.data.document as EnrichedCollabDoc;
          if (latest.last_edited_by && latest.last_edited_by !== session?.id) {
            if (dirtyRef.current) {
              setConflictWarning(
                `Dokumen diperbarui oleh ${latest.last_edited_by_name || 'Kolaborator'}. Penyimpanan Anda akan menimpa versi sebelumnya (Last-Write-Wins).`
              );
            } else {
              isRemoteUpdateRef.current = true;
              setActiveDocMeta(latest);
              setEditorTitle(latest.title);
              setEditorContent(latest.content_markdown);
              setEditorType(latest.doc_type);
              baseUpdatedAtRef.current = latest.updated_at;
              setConflictWarning(
                `Dokumen diperbarui oleh ${latest.last_edited_by_name || 'Kolaborator'}.`
              );
              window.setTimeout(() => {
                isRemoteUpdateRef.current = false;
              }, 0);
            }
          }
        }
      } catch {
        // silent poll retry
      }
    };

    void tick();
    const timer = window.setInterval(tick, 2000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [activeDocId, getAuthHeaders, session?.id]);

  const scheduleSaveAndBroadcast = (
    nextTitle: string,
    nextContent: string,
    nextType: CollabDocType
  ) => {
    if (!activeDocId || isRemoteUpdateRef.current || !activeDocMeta?.can_edit) return;
    dirtyRef.current = true;
    setSavingStatus('idle');

    if (channelRef.current && realtimeConnected && session) {
      void channelRef.current.send({
        type: 'broadcast',
        event: 'doc_patch',
        payload: {
          senderId: session.id,
          senderName: session.full_name,
          title: nextTitle,
          content_markdown: nextContent,
          updated_at: new Date().toISOString(),
        },
      });
    }

    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    const targetId = activeDocId;
    saveTimerRef.current = window.setTimeout(() => {
      void persistToServer({
        docId: targetId,
        title: nextTitle,
        content_markdown: nextContent,
        doc_type: nextType,
      });
    }, 700);
  };

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    };
  }, []);

  const combinedPresence = useMemo(() => {
    const map = new Map<string, { user_id: string; user_name: string; user_role?: UserRole }>();
    for (const p of presenceList) {
      map.set(p.user_id, {
        user_id: p.user_id,
        user_name: p.user_name || 'Staf',
        user_role: p.user_role,
      });
    }
    for (const r of realtimePeers) {
      map.set(r.user_id, r);
    }
    return Array.from(map.values());
  }, [presenceList, realtimePeers]);

  const filteredDocuments = useMemo(() => {
    return documents.filter((d) => {
      if (filterType !== 'all' && d.doc_type !== filterType) return false;
      if (filterScope === 'own' && !d.is_owner) return false;
      if (filterScope === 'shared' && d.is_owner) return false;
      return true;
    });
  }, [documents, filterType, filterScope]);

  const handleCreateDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newTitle.trim().length < 2) {
      notify('Judul dokumen minimal 2 karakter.', 'error');
      return;
    }
    setCreating(true);
    try {
      const templateContent =
        newType === 'minutes'
          ? `# Notulen Rapat\n\n**Tanggal:** ${new Date().toISOString().slice(0, 10)}\n\n## Agenda\n- \n\n## Keputusan\n1. `
          : newType === 'letter_draft'
            ? `# Draft Surat Resmi\n\n**Perihal:** ${newTitle.trim()}\n\nDengan hormat,\n\n`
            : newType === 'material_draft'
              ? `# ${newTitle.trim()}\n\n## Tujuan Pembelajaran\n- \n\n## Ringkasan Materi\n`
              : `# ${newTitle.trim()}\n\nTulis catatan kolaboratif di sini...`;
      const resp = await fetch('/api/collab/documents', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({
          title: newTitle.trim(),
          doc_type: newType,
          content_markdown: templateContent,
        }),
      });
      const json = await resp.json();
      if (!resp.ok) throw new Error(json.error || 'Gagal membuat dokumen.');
      notify('Dokumen kolaboratif berhasil dibuat.', 'success');
      setNewTitle('');
      setCreateOpen(false);
      await loadDocuments();
      setActiveDocId(String(json.data.document.id));
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal membuat dokumen.', 'error');
    } finally {
      setCreating(false);
    }
  };

  const handleOpenShare = () => {
    if (!activeDocMeta) return;
    setShareCollaborators([...activeDocMeta.collaborators]);
    setShareReadonly(Boolean(activeDocMeta.is_readonly));
    setShareOpen(true);
  };

  const handleSaveShare = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDocMeta) return;
    setSavingShare(true);
    try {
      const resp = await fetch(`/api/collab/documents/${activeDocMeta.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({
          collaborators: shareCollaborators,
          is_readonly: shareReadonly,
        }),
      });
      const json = await resp.json();
      if (!resp.ok) throw new Error(json.error || 'Gagal memperbarui izin kolaborator.');
      notify('Pengaturan kolaborator & akses berhasil diperbarui.', 'success');
      setShareOpen(false);
      await loadDocuments();
      await selectAndLoadDoc(activeDocMeta.id);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menyimpan kolaborator.', 'error');
    } finally {
      setSavingShare(false);
    }
  };

  const handleDeleteDoc = async () => {
    if (!activeDocMeta) return;
    try {
      const resp = await fetch(`/api/collab/documents/${activeDocMeta.id}`, {
        method: 'DELETE',
        headers: getAuthHeaders(),
      });
      const json = await resp.json();
      if (!resp.ok) throw new Error(json.error || 'Gagal menghapus dokumen.');
      notify('Dokumen berhasil dihapus.', 'success');
      setActiveDocId(null);
      await loadDocuments();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menghapus dokumen.', 'error');
    }
  };

  const handleExport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDocMeta || !exportModalTarget) return;
    setExporting(true);
    try {
      const resp = await fetch(`/api/collab/documents/${activeDocMeta.id}/export`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({
          target: exportModalTarget,
          class_id: exportModalTarget === 'material' ? exportClassId : undefined,
          subject: exportModalTarget === 'material' ? exportSubject : undefined,
          letter_number: exportModalTarget === 'letter' ? exportLetterNumber : undefined,
          recipient: exportModalTarget === 'letter' ? exportRecipient : undefined,
          meeting_date: exportModalTarget === 'minutes' ? exportMeetingDate : undefined,
        }),
      });
      const json = await resp.json();
      if (!resp.ok) throw new Error(json.error || 'Gagal mengekspor dokumen.');

      const result = json.data as {
        draftMaterialUrl?: string | null;
        persistedTable?: string | null;
      };

      if (exportModalTarget === 'material') {
        notify(
          result.persistedTable
            ? 'Draft berhasil diekspor ke E-Materi kelas.'
            : 'Draft materi siap digunakan.',
          'success'
        );
        setExportModalTarget(null);
        if (session?.role === 'guru' && result.draftMaterialUrl) {
          navigate(result.draftMaterialUrl);
        }
      } else if (exportModalTarget === 'letter') {
        setExportModalTarget(null);
        setPrintPreviewExport({
          target: 'letter',
          title: editorTitle,
          metaLine: `Nomor: ${exportLetterNumber} · Kepada: ${exportRecipient}`,
          content: editorContent,
        });
        notify('Dokumen siap dicetak/disimpan sebagai Surat Resmi.', 'success');
      } else {
        setExportModalTarget(null);
        setPrintPreviewExport({
          target: 'minutes',
          title: editorTitle,
          metaLine: `Tanggal Rapat: ${exportMeetingDate} · Notulis: ${session?.full_name || 'Staf'}`,
          content: editorContent,
        });
        notify('Dokumen berhasil diekspor ke format Notulen Rapat.', 'success');
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal mengekspor dokumen.', 'error');
    } finally {
      setExporting(false);
    }
  };

  const canModifyShare = Boolean(activeDocMeta?.is_owner);

  return (
    <DashboardLayout
      title="Dokumen Kolaboratif Staf"
      subtitle="Susun notulen rapat, draft surat, dan bahan ajar secara kolaboratif real-time dengan Markdown & live preview."
      actions={
        <Button size="sm" onClick={() => setCreateOpen(true)}>
          <Plus className="h-4 w-4" />
          <span>Dokumen Baru</span>
        </Button>
      }
    >
      <div className="space-y-4">
        <Alert variant="info">
          Sinkronisasi menggunakan <strong>Supabase Realtime</strong> (saat terhubung) dengan{' '}
          <strong>fallback polling 2 detik</strong> (termasuk Mode Demo) dan strategi{' '}
          <strong>Last-Write-Wins (LWW)</strong> — bukan CRDT penuh. Peringatan muncul jika
          kolaborator lain menyimpan perubahan bersamaan.
        </Alert>

        {error && <ErrorBanner message={error} onRetry={loadDocuments} />}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Sidebar Daftar Dokumen */}
          <Card className="lg:col-span-4 p-4 space-y-3 h-fit">
            <div className="grid grid-cols-2 gap-2">
              <Select
                label="Kepemilikan"
                value={filterScope}
                onChange={(e) => setFilterScope(e.target.value as 'all' | 'own' | 'shared')}
              >
                <option value="all">Semua Akses</option>
                <option value="own">Milik Saya</option>
                <option value="shared">Dibagikan ke Saya</option>
              </Select>
              <Select
                label="Tipe"
                value={filterType}
                onChange={(e) => setFilterType(e.target.value as 'all' | CollabDocType)}
              >
                <option value="all">Semua Tipe</option>
                <option value="note">Catatan</option>
                <option value="minutes">Notulen</option>
                <option value="letter_draft">Draft Surat</option>
                <option value="material_draft">Draft Materi</option>
              </Select>
            </div>

            {loading ? (
              <div className="py-8 flex items-center justify-center gap-2 text-xs text-neutral-500 dark:text-neutral-400">
                <InlineSpinner />
                <span>Memuat daftar dokumen...</span>
              </div>
            ) : filteredDocuments.length === 0 ? (
              <EmptyState
                icon={FileEdit}
                title="Belum ada dokumen"
                description="Buat dokumen baru untuk mulai berkolaborasi."
                ctaLabel="Dokumen Baru"
                onCta={() => setCreateOpen(true)}
              />
            ) : (
              <div className="space-y-2 max-h-[560px] overflow-y-auto pr-1">
                {filteredDocuments.map((doc) => {
                  const isActive = doc.id === activeDocId;
                  return (
                    <button
                      key={doc.id}
                      type="button"
                      onClick={() => setActiveDocId(doc.id)}
                      className={`w-full text-left rounded-xl border p-3 transition-all ${
                        isActive
                          ? 'border-primary-500 bg-primary-50/70 dark:bg-primary-950/40'
                          : 'border-border-subtle bg-surface-card hover:bg-surface-muted/70'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-xs font-semibold text-neutral-900 dark:text-neutral-100 line-clamp-1">
                          {doc.title}
                        </p>
                        {doc.is_readonly && (
                          <Lock className="h-3.5 w-3.5 text-warning-600 dark:text-warning-400 shrink-0" />
                        )}
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        <Badge variant={DOC_TYPE_BADGE[doc.doc_type]}>
                          {DOC_TYPE_LABELS[doc.doc_type]}
                        </Badge>
                        {doc.collaborators.length > 0 && (
                          <span className="inline-flex items-center gap-1 text-[10px] text-neutral-500 dark:text-neutral-400">
                            <Users className="h-3 w-3" />
                            {doc.collaborators.length}
                          </span>
                        )}
                      </div>
                      <p className="mt-1.5 text-[10px] text-neutral-500 dark:text-neutral-400 truncate">
                        Pemilik: {doc.creator_name || 'Staf'} · Diubah{' '}
                        {doc.updated_at.slice(0, 16).replace('T', ' ')}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}
          </Card>

          {/* Split-View Editor & Live Preview */}
          <div className="lg:col-span-8 space-y-4">
            {!activeDocMeta ? (
              <Card className="p-10">
                <EmptyState
                  icon={FileText}
                  title="Pilih atau buat dokumen"
                  description="Pilih salah satu dokumen di panel kiri untuk mulai menyunting dan melihat pratinjau langsung."
                />
              </Card>
            ) : (
              <Card className="p-5 space-y-4">
                {/* Header Toolbar & Presence */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border-subtle pb-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={realtimeConnected ? 'success' : 'info'}>
                      {realtimeConnected ? 'Realtime Live' : 'Sinkronisasi Polling 2s'}
                    </Badge>
                    {!activeDocMeta.can_edit && (
                      <Badge variant="warning">
                        <Eye className="h-3 w-3" />
                        <span>Hanya Baca</span>
                      </Badge>
                    )}
                    <span className="text-[11px] text-neutral-500 dark:text-neutral-400 flex items-center gap-1">
                      <Clock className="h-3 w-3" />
                      {savingStatus === 'saving'
                        ? 'Menyimpan...'
                        : savingStatus === 'saved'
                          ? 'Tersimpan'
                          : 'Siap'}
                    </span>
                  </div>

                  {/* Presence Active Collaborators */}
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex items-center -space-x-1.5">
                      {combinedPresence.slice(0, 5).map((p) => (
                        <div key={p.user_id} title={`${p.user_name} sedang melihat`}>
                          <Avatar name={p.user_name} size="sm" className="ring-2 ring-surface-card" />
                        </div>
                      ))}
                    </div>
                    <span className="text-[11px] text-neutral-500 dark:text-neutral-400">
                      {combinedPresence.length} aktif
                    </span>
                    {canModifyShare && (
                      <Button size="sm" variant="secondary" onClick={handleOpenShare}>
                        <Share2 className="h-3.5 w-3.5" />
                        <span>Bagikan ({activeDocMeta.collaborators.length})</span>
                      </Button>
                    )}
                    {(activeDocMeta.is_owner || session?.role === 'super_admin') && (
                      <Button size="sm" variant="ghost" onClick={handleDeleteDoc}>
                        <Trash2 className="h-3.5 w-3.5 text-danger-600 dark:text-danger-400" />
                      </Button>
                    )}
                  </div>
                </div>

                {conflictWarning && (
                  <Alert variant="warning">
                    <div className="flex items-center justify-between gap-2">
                      <span>{conflictWarning}</span>
                      <button
                        type="button"
                        onClick={() => setConflictWarning(null)}
                        className="text-xs underline shrink-0"
                      >
                        Tutup
                      </button>
                    </div>
                  </Alert>
                )}

                {/* Title + Type + Export Buttons */}
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                  <div className="sm:col-span-8">
                    <Input
                      label="Judul Dokumen"
                      value={editorTitle}
                      disabled={!activeDocMeta.can_edit}
                      onChange={(e) => {
                        const val = e.target.value;
                        setEditorTitle(val);
                        scheduleSaveAndBroadcast(val, editorContent, editorType);
                      }}
                    />
                  </div>
                  <div className="sm:col-span-4">
                    <Select
                      label="Tipe Dokumen"
                      value={editorType}
                      disabled={!activeDocMeta.can_edit}
                      onChange={(e) => {
                        const nextType = e.target.value as CollabDocType;
                        setEditorType(nextType);
                        scheduleSaveAndBroadcast(editorTitle, editorContent, nextType);
                      }}
                    >
                      <option value="note">Catatan Bersama</option>
                      <option value="minutes">Notulen Rapat</option>
                      <option value="letter_draft">Draft Surat</option>
                      <option value="material_draft">Draft Materi</option>
                    </Select>
                  </div>
                </div>

                {/* Split Editor + Live Preview */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-neutral-700 dark:text-neutral-200">
                      Editor Markdown
                    </label>
                    <textarea
                      value={editorContent}
                      disabled={!activeDocMeta.can_edit}
                      onChange={(e) => {
                        const val = e.target.value;
                        setEditorContent(val);
                        scheduleSaveAndBroadcast(editorTitle, val, editorType);
                      }}
                      rows={16}
                      placeholder="# Judul&#10;&#10;Tulis isi dokumen dalam format Markdown..."
                      className="w-full rounded-xl border border-border-subtle bg-surface-card p-3 font-mono text-xs text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-ring-focus disabled:opacity-60"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-neutral-700 dark:text-neutral-200">
                      Pratinjau Langsung (Safe Renderer)
                    </label>
                    <div className="h-[346px] overflow-y-auto rounded-xl border border-border-subtle bg-surface-muted/40 p-4">
                      {editorContent.trim() ? (
                        <SafeMarkdownPreview markdown={editorContent} />
                      ) : (
                        <p className="text-xs text-neutral-400 dark:text-neutral-500">
                          Pratinjau Markdown akan tampil di sini...
                        </p>
                      )}
                    </div>
                  </div>
                </div>

                {/* Export Actions Bar */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border-subtle pt-3">
                  <span className="text-[11px] text-neutral-500 dark:text-neutral-400">
                    Terakhir disunting oleh: <strong>{activeDocMeta.last_edited_by_name || activeDocMeta.creator_name || 'Staf'}</strong>
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => setExportModalTarget('letter')}
                    >
                      <Mail className="h-3.5 w-3.5" />
                      <span>Ekspor ke Surat</span>
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => setExportModalTarget('material')}
                    >
                      <BookOpen className="h-3.5 w-3.5" />
                      <span>Ekspor ke Materi</span>
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => setExportModalTarget('minutes')}
                    >
                      <NotebookPen className="h-3.5 w-3.5" />
                      <span>Ekspor ke Notulen</span>
                    </Button>
                  </div>
                </div>
              </Card>
            )}
          </div>
        </div>
      </div>

      {/* Modal Buat Dokumen Baru */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Buat Dokumen Kolaboratif Baru"
        description="Dokumen hanya dapat diakses oleh staf sekolah dan kolaborator yang Anda pilih."
      >
        <form onSubmit={handleCreateDoc} className="space-y-4">
          <Input
            label="Judul Dokumen"
            placeholder="Mis. Notulen Persiapan Ujian Sekolah"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            required
          />
          <Select
            label="Jenis Dokumen"
            value={newType}
            onChange={(e) => setNewType(e.target.value as CollabDocType)}
          >
            <option value="note">Catatan Bersama</option>
            <option value="minutes">Notulen Rapat</option>
            <option value="letter_draft">Draft Surat</option>
            <option value="material_draft">Draft Materi Ajar</option>
          </Select>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setCreateOpen(false)}>
              Batal
            </Button>
            <Button type="submit" disabled={creating}>
              {creating ? <InlineSpinner /> : null}
              <span>Buat Dokumen</span>
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal Bagikan Kolaborator */}
      <Modal
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        title="Bagikan Dokumen ke Staf"
        description="Pilih staf yang berhak mengakses dan atur mode hanya-baca bila diperlukan."
      >
        <form onSubmit={handleSaveShare} className="space-y-4">
          <div className="max-h-56 overflow-y-auto divide-y divide-border-subtle rounded-xl border border-border-subtle">
            {staffUsers
              .filter((u) => u.id !== activeDocMeta?.created_by)
              .map((u) => {
                const checked = shareCollaborators.includes(u.id);
                return (
                  <label
                    key={u.id}
                    className="flex items-center justify-between gap-3 px-3 py-2.5 text-xs cursor-pointer hover:bg-surface-muted/60"
                  >
                    <div className="flex items-center gap-2.5">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setShareCollaborators((prev) => [...prev, u.id]);
                          } else {
                            setShareCollaborators((prev) => prev.filter((id) => id !== u.id));
                          }
                        }}
                        className="rounded border-border-strong text-primary-600 dark:text-primary-400"
                      />
                      <span className="font-medium text-neutral-900 dark:text-neutral-100">
                        {u.full_name}
                      </span>
                    </div>
                    <Badge variant="neutral">{ROLE_LABELS[u.role]}</Badge>
                  </label>
                );
              })}
          </div>

          <label className="flex items-center gap-2.5 text-xs text-neutral-700 dark:text-neutral-200 cursor-pointer">
            <input
              type="checkbox"
              checked={shareReadonly}
              onChange={(e) => setShareReadonly(e.target.checked)}
              className="rounded border-border-strong text-primary-600 dark:text-primary-400"
            />
            <span>Kunci hanya-baca (kolaborator hanya dapat melihat, tidak dapat menyunting)</span>
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setShareOpen(false)}>
              Batal
            </Button>
            <Button type="submit" disabled={savingShare}>
              {savingShare ? <InlineSpinner /> : null}
              <span>Simpan Izin Akses</span>
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal Ekspor Dokumen */}
      <Modal
        open={Boolean(exportModalTarget)}
        onClose={() => setExportModalTarget(null)}
        title={
          exportModalTarget === 'material'
            ? 'Ekspor ke Materi Kelas'
            : exportModalTarget === 'letter'
              ? 'Ekspor ke Draft Surat Resmi'
              : 'Ekspor ke Notulen Rapat'
        }
      >
        <form onSubmit={handleExport} className="space-y-4">
          {exportModalTarget === 'material' && (
            <>
              <Select
                label="Kelas Tujuan"
                value={exportClassId}
                onChange={(e) => setExportClassId(e.target.value)}
                required
              >
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
              <Input
                label="Mata Pelajaran"
                value={exportSubject}
                onChange={(e) => setExportSubject(e.target.value)}
                required
              />
            </>
          )}
          {exportModalTarget === 'letter' && (
            <>
              <Input
                label="Nomor Surat"
                value={exportLetterNumber}
                onChange={(e) => setExportLetterNumber(e.target.value)}
                required
              />
              <Input
                label="Kepada / Penerima"
                value={exportRecipient}
                onChange={(e) => setExportRecipient(e.target.value)}
                required
              />
            </>
          )}
          {exportModalTarget === 'minutes' && (
            <Input
              label="Tanggal Rapat"
              type="date"
              value={exportMeetingDate}
              onChange={(e) => setExportMeetingDate(e.target.value)}
              required
            />
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setExportModalTarget(null)}>
              Batal
            </Button>
            <Button type="submit" disabled={exporting}>
              {exporting ? <InlineSpinner /> : null}
              <span>Ekspor Sekarang</span>
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal Pratinjau Cetak Surat / Notulen */}
      <Modal
        open={Boolean(printPreviewExport)}
        onClose={() => setPrintPreviewExport(null)}
        title={
          printPreviewExport?.target === 'letter'
            ? 'Pratinjau Cetak Surat Resmi'
            : 'Pratinjau Cetak Notulen Rapat'
        }
        maxWidthClass="max-w-2xl"
      >
        {printPreviewExport && (
          <div className="space-y-4">
            <div className="print-sheet rounded-xl border border-border-subtle bg-surface-card text-neutral-900 dark:text-neutral-100 p-6 space-y-3 print:border-0">
              <div className="border-b-2 border-neutral-900 dark:border-neutral-200 pb-3 text-center">
                <p className="text-[11px] font-semibold uppercase tracking-wider">
                  SakuSekolah · Satu Pintu Informasi &amp; Layanan Sekolah
                </p>
                <p className="text-xs font-bold uppercase tracking-wider">
                  {schoolSettings.school_name || 'SakuSekolah'}
                </p>
                <p className="text-[11px] text-neutral-600 dark:text-neutral-300">{schoolSettings.school_address}</p>
              </div>
              <div className="space-y-1">
                <h2 className="text-base font-bold text-neutral-900 dark:text-neutral-100">{printPreviewExport.title}</h2>
                <p className="text-xs text-neutral-600 dark:text-neutral-300">{printPreviewExport.metaLine}</p>
              </div>
              <div className="pt-2">
                <SafeMarkdownPreview markdown={printPreviewExport.content} />
              </div>
            </div>
            <div className="flex justify-end gap-2 print:hidden">
              <Button variant="ghost" onClick={() => setPrintPreviewExport(null)}>
                Tutup
              </Button>
              <Button onClick={() => window.print()}>
                <Printer className="h-4 w-4" />
                <span>Cetak / Simpan PDF</span>
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </DashboardLayout>
  );
}
