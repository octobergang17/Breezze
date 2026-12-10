import { Download } from 'lucide-react';
import { PrefetchLink } from '@/components/PrefetchLink';
import { PageHeader } from '@/components/PageHeader';
import { setDownloadSettings, useDownloadSettings, type DownloadQuality } from '@/playback/download';
import { Select } from '@/components/Select';
import { settingsUi } from './settingsStyles';

const QUALITIES = [
  { value: 'auto', label: 'Auto' },
  { value: 'high', label: 'High (YouTube)' },
  { value: 'lossless', label: 'Lossless (addons)' },
];

/** Downloads: which copy a saved song is. */
export default function DownloadsSettingsPage() {
  const quality = useDownloadSettings((s) => s.quality);

  return (
    <div className={settingsUi.centered}>
      <PageHeader title="Downloads" back fallback="/settings" />
      <div className={settingsUi.body}>
        <section className={settingsUi.group}>
          <label className={settingsUi.controlRow}>
            <span className={settingsUi.rowIcon} aria-hidden="true">
              <Download size={18} />
            </span>
            <span className={settingsUi.rowLabel}>Download Quality</span>
            <Select label="Download Quality" value={quality} options={QUALITIES} onChange={(value) => setDownloadSettings({ quality: value as DownloadQuality })} />
          </label>
        </section>
        <section className={settingsUi.group + ' mt-4'}>
          <PrefetchLink to="/offline" className={settingsUi.row + ' block'}>Manage offline audio</PrefetchLink>
        </section>
        <p className={settingsUi.footer}>No fixed quota for imported offline audio. Browser storage availability applies.</p>
      </div>
    </div>
  );
}
