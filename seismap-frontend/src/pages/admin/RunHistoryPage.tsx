import { useMemo, useState } from 'react';
import { CheckCircle2, FileClock, RefreshCw, Rocket, Search } from 'lucide-react';
import { activateRun, getDatasets, getRunDetail, getRuns } from '../../api/services';
import { IS_PREVIEW_MODE } from '../../config/env';
import { usePipeline } from '../../context/PipelineContext';
import { useResource } from '../../hooks/useResource';
import { GlassCard, PageHeader, SimulationTag, StatePanel, StatusBadge, TermHint, formatDate, formatNumber, RecordDetails } from '../../components/ui';
import { ConfirmModal } from '../../components/admin/ConfirmModal';
import { DetailModal } from '../../components/admin/DetailModal';
import { useI18n } from '../../i18n/LanguageContext';
import type { DBSCANRun } from '../../types/domain';

export function RunHistoryPage() {
  const { tx } = useI18n();
  const datasets = useResource(getDatasets, []);
  const { selectedDatasetId, setSelectedDatasetId } = usePipeline();
  const datasetId = selectedDatasetId ?? datasets.data?.[0]?.id ?? null;
  const runs = useResource(() => datasetId ? getRuns(datasetId) : Promise.resolve([]), [datasetId]);
  const [busyRun, setBusyRun] = useState<number | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<Record<string, unknown> | null>(null);
  const [detailRunId, setDetailRunId] = useState<number | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [confirmingRun, setConfirmingRun] = useState<DBSCANRun | null>(null);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'SUCCESS' | 'FAILED' | 'OTHER'>('ALL');
  const [activeFilter, setActiveFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');
  const [sortBy, setSortBy] = useState<'NEWEST' | 'OLDEST' | 'SILHOUETTE' | 'CLUSTERS' | 'NOISE'>('NEWEST');

  const showDetail = async (runId: number) => {
    setDetailRunId(runId); setDetail(null); setDetailError(null); setDetailLoading(true);
    try { setDetail(await getRunDetail(runId)); }
    catch (reason) { setDetailError(reason instanceof Error ? reason.message : tx('Rincian eksekusi tidak dapat dimuat.', 'Unable to load execution details.')); }
    finally { setDetailLoading(false); }
  };

  const filteredRuns = useMemo(() => {
    const items = [...(runs.data ?? [])];
    const q = query.trim().toLowerCase();
    const filtered = items.filter((run) => {
      if (statusFilter === 'SUCCESS' && run.status !== 'SUCCESS') return false;
      if (statusFilter === 'FAILED' && run.status !== 'FAILED') return false;
      if (statusFilter === 'OTHER' && (run.status === 'SUCCESS' || run.status === 'FAILED')) return false;
      if (activeFilter === 'ACTIVE' && !run.is_active) return false;
      if (activeFilter === 'INACTIVE' && run.is_active) return false;
      if (q) {
        const hay = `#${run.id} #${run.selected_experiment_id} ${run.status ?? ''} ${run.cluster_count ?? ''} ${run.eps_km ?? ''} ${run.min_samples ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    filtered.sort((a, b) => {
      if (sortBy === 'OLDEST') return (a.id ?? 0) - (b.id ?? 0);
      if (sortBy === 'SILHOUETTE') return (b.silhouette_score ?? -999) - (a.silhouette_score ?? -999);
      if (sortBy === 'CLUSTERS') return (b.cluster_count ?? -1) - (a.cluster_count ?? -1);
      if (sortBy === 'NOISE') return (a.noise_percentage ?? 999) - (b.noise_percentage ?? 999);
      return (b.id ?? 0) - (a.id ?? 0); // NEWEST
    });
    return filtered;
  }, [runs.data, query, statusFilter, activeFilter, sortBy]);

  const handleConfirmActivate = async () => {
    if (!confirmingRun || IS_PREVIEW_MODE) return;
    const runId = confirmingRun.id;
    setBusyRun(runId);
    setMessage(null);
    setError(null);
    try {
      await activateRun(runId);
      setMessage(tx(`Hasil #${runId} berhasil diaktifkan sebagai rujukan WebGIS publik.`, `Run #${runId} has been activated as the public WebGIS source.`));
      runs.reload();
      setConfirmingRun(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : tx('Hasil gagal diaktifkan.', 'Failed to activate run.'));
    } finally {
      setBusyRun(null);
    }
  };

  return <div className="page-stack">
    <PageHeader eyebrow={tx('ADMIN / RIWAYAT EKSEKUSI', 'ADMIN / EXECUTION HISTORY')} title={tx('Riwayat Eksekusi', 'Execution History')} description={tx('Tinjau hasil DBSCAN dan tentukan hasil yang akan ditampilkan pada WebGIS publik.', 'Review DBSCAN runs and choose which result is published to the public WebGIS.')} action={<SimulationTag />} />
    <div className="run-filter glass-card">
      <label>Dataset<select value={datasetId ?? ''} onChange={(e) => setSelectedDatasetId(Number(e.target.value) || null)}><option value="">{tx('Pilih dataset', 'Select dataset')}</option>{datasets.data?.map((item) => <option key={item.id} value={item.id}>{item.dataset_name}</option>)}</select></label>
      <label className="run-filter-search"><span>{tx('Cari', 'Search')}</span><div className="run-filter-search-wrap"><Search size={14} /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={tx('ID run/eksperimen…', 'Run/experiment ID…')} /></div></label>
      <label>Status<select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}><option value="ALL">{tx('Semua', 'All')}</option><option value="SUCCESS">{tx('Berhasil', 'Success')}</option><option value="FAILED">{tx('Gagal', 'Failed')}</option><option value="OTHER">{tx('Lainnya', 'Other')}</option></select></label>
      <label>{tx('Aktif', 'Active')}<select value={activeFilter} onChange={(e) => setActiveFilter(e.target.value as typeof activeFilter)}><option value="ALL">{tx('Semua', 'All')}</option><option value="ACTIVE">{tx('Aktif saja', 'Active only')}</option><option value="INACTIVE">{tx('Non-aktif', 'Inactive')}</option></select></label>
      <label>{tx('Urutkan', 'Sort')}<select value={sortBy} onChange={(e) => setSortBy(e.target.value as typeof sortBy)}><option value="NEWEST">{tx('Terbaru', 'Newest')}</option><option value="OLDEST">{tx('Terlama', 'Oldest')}</option><option value="SILHOUETTE">{tx('Silhouette tertinggi', 'Highest silhouette')}</option><option value="CLUSTERS">{tx('Klaster terbanyak', 'Most clusters')}</option><option value="NOISE">{tx('Noise terendah', 'Lowest noise')}</option></select></label>
      <button className="button button-secondary" onClick={runs.reload}><RefreshCw size={14} /> {tx('Muat ulang', 'Reload')}</button>
    </div>
    {message && <div className="success-panel"><CheckCircle2 size={17} /><div><strong>{tx('Aktivasi berhasil', 'Activation successful')}</strong><span>{message}</span></div></div>}{error && <div className="form-error">{error}</div>}
    <GlassCard title={tx('Daftar Eksekusi', 'Execution List')} action={<span className="muted-text">{tx(`${filteredRuns.length} dari ${(runs.data ?? []).length} run`, `${filteredRuns.length} of ${(runs.data ?? []).length} runs`)}</span>}>{runs.loading ? <StatePanel type="loading" title={tx('Memuat riwayat', 'Loading history')} message={tx('Mengambil daftar eksekusi.', 'Fetching execution history.')} /> : runs.error ? <StatePanel type="error" title={tx('Riwayat belum tersedia', 'History unavailable')} message={runs.error} /> : !runs.data?.length ? <StatePanel type="empty" title={tx('Belum ada eksekusi', 'No runs yet')} message={tx('Hasil yang dibuat melalui DBSCAN Final akan muncul di sini.', 'Runs created through Final DBSCAN will appear here.')} /> : !filteredRuns.length ? <StatePanel type="empty" title={tx('Tidak ada hasil', 'No matching runs')} message={tx('Tidak ada run yang cocok dengan filter. Coba ubah filter/pencarian.', 'No runs match the current filters. Try adjusting them.')} /> : <div className="table-scroll"><table className="data-table"><thead><tr><th>{tx('Eksekusi', 'Run')}</th><th>{tx('Eksperimen', 'Experiment')}</th><th>Epsilon (km) <TermHint term="epsilon" /></th><th>MinPts <TermHint term="minpts" /></th><th>{tx('Klaster', 'Clusters')}</th><th>{tx('Persentase Noise', 'Noise Percentage')} <TermHint term="noise" /></th><th>{tx('Skor Silhouette', 'Silhouette Score')} <TermHint term="silhouette" /></th><th>Status</th><th>{tx('Aktif', 'Active')} <TermHint term="run_aktif" /></th><th /></tr></thead><tbody>{filteredRuns.map((run) => <tr key={run.id} className={run.is_active ? 'job-row-recommended' : undefined}><td><div className="run-id-cell"><strong>#{run.id}</strong>{run.is_active && <span className="webgis-active-badge"><i /> {tx('Aktif di WebGIS', 'Live on WebGIS')}</span>}</div><small className="table-sub">{formatDate(run.created_at)}</small></td><td>#{run.selected_experiment_id}</td><td>{formatNumber(run.eps_km, 2)}</td><td>{run.min_samples}</td><td>{run.cluster_count === null ? '—' : formatNumber(run.cluster_count)}</td><td>{run.noise_percentage === null ? '—' : `${formatNumber(run.noise_percentage, 2)}%`}</td><td>{formatNumber(run.silhouette_score, 4)}</td><td><StatusBadge status={run.status} /></td><td>{run.is_active ? <span className="active-label"><i /> {tx('Aktif', 'Active')}</span> : '—'}</td><td><div className="table-actions"><button className="text-button" onClick={() => void showDetail(run.id)}>{tx('Rincian', 'Details')}</button>{run.status === 'SUCCESS' && !run.is_active && <button className="text-button" disabled={IS_PREVIEW_MODE || busyRun === run.id} onClick={() => setConfirmingRun(run)}><Rocket size={13} />{busyRun === run.id ? tx('Memproses…', 'Processing…') : tx('Aktifkan', 'Activate')}</button>}</div></td></tr>)}</tbody></table></div>}</GlassCard>
    {detailRunId !== null && <DetailModal isOpen title={tx(`Rincian eksekusi #${detailRunId}`, `Execution #${detailRunId} Details`)} subtitle={tx('Informasi hasil eksekusi DBSCAN yang dipilih.', 'Details of the selected DBSCAN execution.')} icon={<FileClock size={20} />} size="wide" onClose={() => { setDetailRunId(null); setDetail(null); setDetailError(null); }}>{detailLoading ? <StatePanel type="loading" title={tx('Memuat rincian', 'Loading details')} message={tx('Mengambil informasi eksekusi.', 'Fetching execution information.')} /> : detailError ? <StatePanel type="error" title={tx('Rincian tidak tersedia', 'Details unavailable')} message={detailError} /> : <RecordDetails record={detail || {}} />}</DetailModal>}

    <ConfirmModal
      isOpen={Boolean(confirmingRun)}
      variant="primary"
      title={tx('Konfirmasi Publikasi WebGIS', 'Confirm WebGIS Publication')}
      icon={<Rocket size={22} />}
      confirmLabel={tx('Ya, Aktifkan Hasil', 'Yes, Activate Run')}
      cancelLabel={tx('Batal', 'Cancel')}
      loading={busyRun !== null}
      onCancel={() => setConfirmingRun(null)}
      onConfirm={handleConfirmActivate}
      message={
        confirmingRun ? (
          <div>
            <p>
              {tx(
                <>Aktifkan <strong>Eksekusi DBSCAN Final #{confirmingRun.id}</strong> sebagai sumber data utama yang disajikan pada WebGIS publik?</>,
                <>Activate <strong>Final DBSCAN Run #{confirmingRun.id}</strong> as the primary data source presented on the public WebGIS?</>,
              )}
            </p>
            <div style={{ marginTop: '12px', padding: '10px 14px', background: 'rgba(5, 17, 30, 0.65)', borderRadius: '10px', border: '1px solid rgba(72, 215, 237, 0.25)' }}>
              <div>{tx('Parameter:', 'Parameters:')} <strong>ε {formatNumber(confirmingRun.eps_km, 2)} km</strong> · <strong>MinPts {confirmingRun.min_samples}</strong></div>
              {confirmingRun.cluster_count != null && <div style={{ marginTop: '4px' }}>{tx('Hasil:', 'Results:')} <strong>{formatNumber(confirmingRun.cluster_count)} {tx('klaster', 'clusters')}</strong> · <strong>Noise {formatNumber(confirmingRun.noise_percentage, 2)}%</strong></div>}
            </div>
          </div>
        ) : null
      }
    />
  </div>;
}
