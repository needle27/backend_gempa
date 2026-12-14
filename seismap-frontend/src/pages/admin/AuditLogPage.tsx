import { useMemo, useState, type FormEvent } from 'react';
import { Activity, ClipboardList, Clock3, Filter, RefreshCw, Search, ShieldCheck, UserRound } from 'lucide-react';
import { getAuditLogs, type AuditLogFilters } from '../../api/services';
import { GlassCard, PageHeader, SimulationTag, StatePanel, formatDate, formatNumber, RecordDetails } from '../../components/ui';
import { DetailModal } from '../../components/admin/DetailModal';
import { useResource } from '../../hooks/useResource';
import { useI18n } from '../../i18n/LanguageContext';
import type { AuditLogRecord } from '../../types/domain';
import { actionLabel, displayValue, fieldLabel } from '../../utils/presentation';

const PAGE_SIZE = 50;

function localDateTimeToIso(value: string): string | undefined {
  if (!value) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

type AuditTone = 'neutral' | 'success' | 'warning' | 'danger' | 'info';

function toneForAction(action: string | null | undefined): AuditTone {
  const key = String(action || '').toUpperCase();
  if (!key) return 'neutral';
  if (/(DELETE|REMOVE|STOP|CANCEL|FAIL|ERROR|REJECT)/.test(key)) return 'danger';
  if (/(PAUSE|RESUME|RESTART|REQUEST)/.test(key)) return 'warning';
  if (/(LOGIN|LOGOUT|AUTH|ACTIVATE|UPLOAD|CREATE|VALIDATE|SUCCESS)/.test(key)) return 'success';
  if (/(SEARCH|CLUSTER|RUN|JOB|DATASET)/.test(key)) return 'info';
  return 'neutral';
}

function actorOf(record: AuditLogRecord): { name: string; secondary: string | null } {
  const nested = (record.user && typeof record.user === 'object' && !Array.isArray(record.user))
    ? (record.user as Record<string, unknown>)
    : null;
  const username = (typeof record.username === 'string' && record.username)
    || (typeof nested?.username === 'string' && nested.username)
    || '';
  const email = (typeof record.email === 'string' && record.email)
    || (typeof nested?.email === 'string' && nested.email)
    || '';
  const userId = record.user_id == null ? '' : String(record.user_id);
  const name = username || email || (userId ? `User #${userId}` : 'Sistem');
  const secondary = username && email ? email : (userId && name !== `User #${userId}` ? `ID ${userId}` : null);
  return { name, secondary };
}

function entityOf(record: AuditLogRecord, lang: 'id' | 'en'): string {
  const type = typeof record.entity_type === 'string' ? record.entity_type : '';
  const id = record.entity_id == null ? '' : `#${record.entity_id}`;
  const label = type ? fieldLabel(type, lang) : '';
  const text = [label || type, id].filter(Boolean).join(' ').trim();
  return text || '—';
}

function detailsRecord(record: AuditLogRecord): Record<string, unknown> | null {
  const details = record.details;
  if (details && typeof details === 'object' && !Array.isArray(details)) return details as Record<string, unknown>;
  if (typeof details === 'string' && details.trim()) {
    try {
      const parsed: unknown = JSON.parse(details);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed as Record<string, unknown>;
    } catch { /* plain text */ }
    return { message: details };
  }
  return null;
}

function hasDetails(record: AuditLogRecord): boolean {
  const details = record.details;
  if (details == null) return false;
  if (typeof details === 'string') return details.trim().length > 0;
  if (Array.isArray(details)) return details.length > 0;
  if (typeof details === 'object') return Object.keys(details as Record<string, unknown>).length > 0;
  return true;
}

export function AuditLogPage() {
  const { lang, tx } = useI18n();
  const [draft, setDraft] = useState({ q: '', action: '', entity_type: '', entity_id: '', user_id: '', created_after: '', created_before: '' });
  const [query, setQuery] = useState<AuditLogFilters>({ page: 1, limit: PAGE_SIZE });
  const [formError, setFormError] = useState<string | null>(null);
  const [detailRecord, setDetailRecord] = useState<AuditLogRecord | null>(null);
  const queryKey = useMemo(() => JSON.stringify(query), [query]);
  const logs = useResource(() => getAuditLogs(query), [queryKey]);
  const auditData = logs.data;
  const totalPages = Math.max(1, Math.ceil((auditData?.count || 0) / PAGE_SIZE));
  const currentPage = query.page || 1;
  const items = auditData?.items ?? [];

  const stats = useMemo(() => {
    const uniqueUsers = new Set(items.map((record) => {
      const actor = actorOf(record);
      return actor.name === 'Sistem' ? '' : actor.name;
    }).filter(Boolean)).size;
    const withDetails = items.filter(hasDetails).length;
    const latest = items[0]?.created_at;
    return { uniqueUsers, withDetails, latest: typeof latest === 'string' ? latest : null };
  }, [items]);

  const applyFilters = (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);
    const entityId = draft.entity_id.trim();
    const userId = draft.user_id.trim();
    if ((entityId && (!/^\d+$/.test(entityId) || Number(entityId) < 1)) || (userId && (!/^\d+$/.test(userId) || Number(userId) < 1))) {
      setFormError(tx('ID objek dan ID pengguna harus berupa angka bulat positif.', 'Entity ID and User ID must be positive integers.')); return;
    }
    const after = localDateTimeToIso(draft.created_after);
    const before = localDateTimeToIso(draft.created_before);
    if (after && before && new Date(after).getTime() > new Date(before).getTime()) {
      setFormError(tx('Waktu awal tidak boleh melewati waktu akhir.', 'Start time must not exceed end time.')); return;
    }
    setQuery({
      page: 1,
      limit: PAGE_SIZE,
      q: draft.q.trim().slice(0, 120) || undefined,
      action: draft.action.trim() || undefined,
      entity_type: draft.entity_type.trim() || undefined,
      entity_id: entityId || undefined,
      user_id: userId || undefined,
      created_after: after,
      created_before: before,
    });
  };

  const clearFilters = () => {
    setDraft({ q: '', action: '', entity_type: '', entity_id: '', user_id: '', created_after: '', created_before: '' });
    setFormError(null);
    setQuery({ page: 1, limit: PAGE_SIZE });
  };

  return <div className="page-stack">
    <PageHeader eyebrow={tx('ADMIN / KEAMANAN & JEJAK AKTIVITAS', 'ADMIN / SECURITY & AUDIT TRAIL')} title={tx('Log Aktivitas', 'Activity Logs')} description={tx('Riwayat aktivitas pengguna dan sistem secara permanen. Gunakan filter untuk menelusuri perubahan dan aksi admin.', 'Permanent record of administrator and system activities. Use filters to trace changes and admin actions.')} action={<SimulationTag />} />

    <div className="audit-overview-grid">
      <div className="audit-overview-card"><span className="audit-overview-icon"><ClipboardList size={16} /></span><div><strong>{formatNumber(auditData?.count ?? 0)}</strong><span>{tx('Catatan cocok', 'Matching records')}</span></div></div>
      <div className="audit-overview-card"><span className="audit-overview-icon"><UserRound size={16} /></span><div><strong>{formatNumber(stats.uniqueUsers)}</strong><span>{tx('Pengguna di halaman ini', 'Users on this page')}</span></div></div>
      <div className="audit-overview-card"><span className="audit-overview-icon"><ShieldCheck size={16} /></span><div><strong>{formatNumber(stats.withDetails)}</strong><span>{tx('Ada rincian', 'With details')}</span></div></div>
      <div className="audit-overview-card"><span className="audit-overview-icon"><Clock3 size={16} /></span><div><strong className="audit-overview-time">{stats.latest ? formatDate(stats.latest) : '—'}</strong><span>{tx('Aktivitas terbaru (halaman ini)', 'Latest on this page')}</span></div></div>
    </div>

    <GlassCard
      className="audit-filter-card"
      title={<span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}><Filter size={16} /> {tx('Filter Aktivitas', 'Filter Activity')}</span>}
      action={<button className="button button-secondary" type="button" onClick={clearFilters}>{tx('Reset Filter', 'Reset Filter')}</button>}
    >
      <form className="audit-filter-grid" onSubmit={applyFilters}>
        <label className="audit-filter-wide">{tx('Cari Aktivitas', 'Search Activity')}<input maxLength={120} value={draft.q} onChange={(event) => setDraft({ ...draft, q: event.target.value })} placeholder={tx('Tindakan, jenis objek, nama pengguna, atau email', 'Action, entity type, username, or email')} /></label>
        <label>{tx('Tindakan', 'Action')}<select value={draft.action} onChange={(event) => setDraft({ ...draft, action: event.target.value })}><option value="">{tx('Semua tindakan', 'All actions')}</option><option value="ADMIN_LOGIN">{tx('Admin masuk', 'Admin Login')}</option><option value="ADMIN_LOGOUT">{tx('Admin keluar', 'Admin Logout')}</option><option value="DATASET_UPLOAD">{tx('Unggah Dataset', 'Upload Dataset')}</option><option value="DATASET_VALIDATE">{tx('Validasi Dataset', 'Validate Dataset')}</option><option value="PARAMETER_SEARCH">{tx('Pencarian Parameter', 'Parameter Search')}</option><option value="FINAL_CLUSTERING">{tx('Klasterisasi Final', 'Final Clustering')}</option><option value="DBSCAN_RUN_ACTIVATED">{tx('Aktifkan hasil DBSCAN', 'Activate DBSCAN Run')}</option><option value="RUN_ACTIVATE">{tx('Aktifkan hasil', 'Activate Run')}</option><option value="JOB_PAUSE_REQUESTED">{tx('Jeda proses', 'Pause Job')}</option><option value="JOB_STOP_REQUESTED">{tx('Hentikan proses', 'Stop Job')}</option><option value="JOB_CREATED_BY_RESTART">{tx('Mulai ulang proses', 'Restart Job')}</option></select></label>
        <label>{tx('Jenis objek', 'Entity Type')}<select value={draft.entity_type} onChange={(event) => setDraft({ ...draft, entity_type: event.target.value })}><option value="">{tx('Semua objek', 'All entities')}</option><option value="dataset">Dataset</option><option value="run">{tx('Eksekusi', 'Run')}</option><option value="user">{tx('Pengguna', 'User')}</option></select></label>
        <label>{tx('ID objek', 'Entity ID')}<input inputMode="numeric" value={draft.entity_id} onChange={(event) => setDraft({ ...draft, entity_id: event.target.value })} placeholder={tx('Contoh: 20', 'Example: 20')} /></label>
        <label>{tx('ID pengguna', 'User ID')}<input inputMode="numeric" value={draft.user_id} onChange={(event) => setDraft({ ...draft, user_id: event.target.value })} placeholder={tx('Masukkan ID pengguna', 'Enter user ID')} /></label>
        <label>{tx('Dari Tanggal', 'From Date')}<input type="datetime-local" value={draft.created_after} onChange={(event) => setDraft({ ...draft, created_after: event.target.value })} /></label>
        <label>{tx('Sampai Tanggal', 'To Date')}<input type="datetime-local" value={draft.created_before} onChange={(event) => setDraft({ ...draft, created_before: event.target.value })} /></label>
        {formError && <div className="form-error audit-filter-wide">{formError}</div>}
        <div className="audit-filter-actions audit-filter-wide"><button className="button button-primary" type="submit"><Search size={15} /> {tx('Terapkan filter', 'Apply filter')}</button><button className="button button-secondary" type="button" onClick={() => logs.reload()}><RefreshCw size={14} /> {tx('Muat ulang', 'Reload')}</button></div>
      </form>
    </GlassCard>

    <GlassCard title={tx('Catatan Aktivitas', 'Activity Records')}>
      {logs.loading ? <StatePanel type="loading" title={tx('Memuat catatan aktivitas', 'Loading activity logs')} message={tx('Mengambil catatan aktivitas.', 'Fetching activity records.')} /> : logs.error ? <StatePanel type="error" title={tx('Catatan aktivitas belum tersedia', 'Activity logs unavailable')} message={logs.error} action={<button className="button button-secondary" onClick={() => logs.reload()}>{tx('Coba lagi', 'Try again')}</button>} /> : !auditData?.items.length ? <div className="audit-empty"><span className="audit-empty-icon"><ClipboardList size={24} /></span><StatePanel type="empty" title={tx('Belum ada catatan aktivitas', 'No activity logs found')} message={tx('Tidak ditemukan aktivitas yang sesuai dengan filter.', 'No records match the current filter criteria.')} /></div> : <>
        <div className="audit-result-meta"><span><strong>{formatNumber(auditData.count)}</strong> {tx('catatan sesuai', 'matching records')}</span><span>{tx('Halaman', 'Page')} {currentPage} {tx('dari', 'of')} {totalPages}</span></div>
        <div className="table-scroll"><table className="data-table audit-table"><thead><tr><th>{tx('Waktu', 'Timestamp')}</th><th>{tx('Tindakan', 'Action')}</th><th>{tx('Pengguna', 'User')}</th><th>{tx('Objek', 'Entity')}</th><th>{tx('Alamat IP', 'IP Address')}</th><th>{tx('Rincian', 'Details')}</th></tr></thead><tbody>{items.map((record, index) => {
          const actor = actorOf(record);
          const action = typeof record.action === 'string' ? record.action : null;
          const tone = toneForAction(action);
          const detailAvailable = hasDetails(record);
          return <tr key={String(record.id ?? `${record.action}-${index}`)}>
            <td><strong>{formatDate(typeof record.created_at === 'string' ? record.created_at : null)}</strong><small className="table-sub">#{displayValue(record.id, '', lang)}</small></td>
            <td><span className={`audit-action audit-action-${tone}`}>{actionLabel(action, lang)}</span></td>
            <td><div className="audit-actor"><strong>{actor.name}</strong>{actor.secondary ? <small className="table-sub">{actor.secondary}</small> : null}</div></td>
            <td>{entityOf(record, lang)}</td>
            <td><span className="audit-ip">{displayValue(record.ip_address, '', lang)}</span></td>
            <td>{detailAvailable ? <button type="button" className="text-button" onClick={() => setDetailRecord(record)}>{tx('Lihat rincian', 'View details')}</button> : <span className="muted-text">{tx('Tidak ada', 'None')}</span>}</td>
          </tr>;
        })}</tbody></table></div>
        <div className="audit-pagination"><span>{tx('Menampilkan', 'Showing')} {formatNumber(auditData.offset + 1)}–{formatNumber(auditData.offset + items.length)} {tx('dari', 'of')} {formatNumber(auditData.count)}</span><div><button className="button button-secondary" disabled={currentPage <= 1 || logs.loading} onClick={() => setQuery({ ...query, page: currentPage - 1 })}>{tx('Sebelumnya', 'Previous')}</button><button className="button button-secondary" disabled={currentPage >= totalPages || logs.loading} onClick={() => setQuery({ ...query, page: currentPage + 1 })}>{tx('Berikutnya', 'Next')}</button></div></div>
      </>}
    </GlassCard>

    {detailRecord && (() => {
      const detail = detailsRecord(detailRecord);
      const actor = actorOf(detailRecord);
      return <DetailModal isOpen title={tx(`Rincian log #${detailRecord.id ?? '-'}`, `Log #${detailRecord.id ?? '-'} details`)} subtitle={actionLabel(typeof detailRecord.action === 'string' ? detailRecord.action : null, lang)} icon={<Activity size={20} />} size="wide" onClose={() => setDetailRecord(null)}>
        <div className="audit-detail-layout">
          <div className="detail-grid audit-detail-grid">
            <div className="detail-item"><span>{tx('Waktu', 'Timestamp')}</span><strong>{formatDate(typeof detailRecord.created_at === 'string' ? detailRecord.created_at : null)}</strong></div>
            <div className="detail-item"><span>{tx('Tindakan', 'Action')}</span><strong>{actionLabel(typeof detailRecord.action === 'string' ? detailRecord.action : null, lang)}</strong></div>
            <div className="detail-item"><span>{tx('Pengguna', 'User')}</span><strong>{actor.name}</strong></div>
            <div className="detail-item"><span>{tx('ID pengguna', 'User ID')}</span><strong>{displayValue(detailRecord.user_id, 'user_id', lang)}</strong></div>
            <div className="detail-item"><span>{tx('Objek', 'Entity')}</span><strong>{entityOf(detailRecord, lang)}</strong></div>
            <div className="detail-item"><span>{tx('Alamat IP', 'IP Address')}</span><strong>{displayValue(detailRecord.ip_address, '', lang)}</strong></div>
            <div className="detail-item audit-detail-span"><span>User Agent</span><strong className="audit-ua">{displayValue(detailRecord.user_agent, '', lang)}</strong></div>
          </div>
          <div className="audit-detail-payload">
            <div className="audit-detail-payload-head"><strong>{tx('Rincian', 'Details')}</strong></div>
            {detail ? <RecordDetails record={detail} /> : <p className="muted-text">{tx('Tidak ada rincian.', 'No details.')}</p>}
          </div>
        </div>
      </DetailModal>;
    })()}
  </div>;
}
