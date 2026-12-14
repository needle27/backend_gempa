import { Compass, Home } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useI18n } from '../i18n/LanguageContext';

export function NotFoundPage() {
  const { tx } = useI18n();
  return (
    <div className="public-shell" style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 24 }}>
      <div className="glass-card" style={{ maxWidth: 560, width: '100%' }}>
        <div className="glass-card-inner" style={{ textAlign: 'center', padding: '40px 28px' }}>
          <div style={{ display: 'inline-flex', width: 56, height: 56, borderRadius: 16, alignItems: 'center', justifyContent: 'center', background: 'rgba(72,215,237,0.1)', color: '#8ee7ef', marginBottom: 16 }}>
            <Compass size={28} />
          </div>
          <div className="eyebrow" style={{ justifyContent: 'center' }}>404</div>
          <h1 style={{ margin: '10px 0 8px', fontFamily: 'Space Grotesk, sans-serif', fontSize: 28, color: '#eef6ff' }}>
            {tx('Halaman tidak ditemukan', 'Page not found')}
          </h1>
          <p style={{ margin: '0 auto 20px', maxWidth: 420, color: '#9bb3c8', lineHeight: 1.7, fontSize: 13 }}>
            {tx(
              'Alamat yang kamu buka tidak tersedia. Periksa URL, atau kembali ke beranda SEISMAP.',
              'The page you requested is not available. Check the URL, or go back to the SEISMAP home page.',
            )}
          </p>
          <Link className="button button-primary" to="/">
            <Home size={15} /> {tx('Kembali ke Beranda', 'Back to Home')}
          </Link>
        </div>
      </div>
    </div>
  );
}
