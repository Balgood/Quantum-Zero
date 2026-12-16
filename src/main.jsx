import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import NET from 'vanta/dist/vanta.net.min';
import { createRoot } from 'react-dom/client';
import './style.css';

function App() {
  const vantaRef = useRef(null);
  const [handle, setHandle] = useState('');
  const [loading, setLoading] = useState(false);
  const [report, setReport] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!vantaRef.current) return;
    const isMobile = window.matchMedia('(max-width: 720px)').matches;
    const effect = NET({
      el: vantaRef.current, THREE,
      mouseControls: true, touchControls: true, gyroControls: false,
      minHeight: 200, minWidth: 200, scale: 1, scaleMobile: 1,
      color: 0x8064d8, backgroundColor: 0x08090d,
      points: isMobile ? 7 : 11,
      maxDistance: isMobile ? 17 : 22,
      spacing: isMobile ? 21 : 17,
      showDots: true
    });
    return () => effect && effect.destroy();
  }, []);

  async function analyze(e) {
    e.preventDefault();
    const clean = handle.trim().replace(/^@/, '');
    if (!/^[A-Za-z0-9_]{1,15}$/.test(clean)) {
      setError('Enter a valid X username (1–15 letters, numbers or underscores).');
      return;
    }
    setLoading(true); setError(''); setReport(null);
    try {
      const response = await fetch(`/api/analyze?username=${encodeURIComponent(clean)}`);
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Analysis service unavailable.');
      setReport(data);
    } catch (err) {
      setError(err.message || 'Could not complete analysis.');
    } finally { setLoading(false); }
  }

  return <><div className="vanta-background" ref={vantaRef} aria-hidden="true" /><main className="shell">
    <nav className="nav"><a className="brand" href="#"><span className="brand-mark">X</span> SCORE</a><span className="nav-tag">SOCIAL INTELLIGENCE <i /></span></nav>
    <section className="hero">
      <div className="eyebrow"><span className="pulse" /> WEB3 ACCOUNT INTELLIGENCE</div>
      <h1>Know the account<br/><em>behind the profile.</em></h1>
      <p className="intro">A deeper look at identity, history and on-chain footprints across X.</p>
      <form className="search" onSubmit={analyze}>
        <span className="at">@</span><input value={handle} onChange={e=>setHandle(e.target.value)} placeholder="Enter X username" aria-label="X username"/>
        <button disabled={loading}>{loading ? 'SCANNING…' : 'ANALYZE'} <span>↗</span></button>
      </form>
      {error && <p className="error">{error}</p>}
      <div className="search-note">PUBLIC ACCOUNT DATA · NO PASSWORD REQUIRED</div>
    </section>
    {report && <section className="report">
      <div className="report-head"><div><div className="eyebrow">ACCOUNT REPORT</div><h2>@{report.username}</h2></div><span className="status">{report.status || 'DATA PREVIEW'}</span></div>
      <div className="score-panel"><div><small>OVERALL X SCORE</small><strong>{report.score ?? '—'}<sup>/100</sup></strong><p>{report.summary || 'Verified data will appear as data providers are connected.'}</p></div><div className="score-ring"><span>{report.score ?? '—'}</span></div></div>
      <div className="metrics">{(report.metrics || []).map(m=><article key={m.label}><small>{m.label}</small><b>{m.value}</b><span>{m.detail}</span></article>)}</div>
      <p className="disclaimer">{report.disclaimer || 'Scores are estimates based on available public evidence, not a guarantee of identity, trustworthiness or token ownership.'}</p>
    </section>}
    <section className="features">
      <div className="section-top"><div><div className="eyebrow">INTELLIGENCE MODULES</div><h2>Beyond the numbers.</h2></div><span>01 — 04</span></div>
      <div className="feature-grid">
        <article><label>01 / IDENTITY</label><div className="feature-icon">◎</div><h3>Account footprint</h3><p>Account age, public profile signals and activity patterns.</p></article>
        <article><label>02 / HISTORY</label><div className="feature-icon">⌁</div><h3>Username history</h3><p>Previous handles and change frequency, when historical records exist.</p></article>
        <article><label>03 / ON-CHAIN</label><div className="feature-icon">◇</div><h3>Crypto activity</h3><p>Contract addresses, token mentions and verifiable launch evidence.</p></article>
        <article><label>04 / REPUTATION</label><div className="feature-icon">◈</div><h3>Reputation score</h3><p>Transparent scoring with evidence, confidence and source links.</p></article>
      </div>
    </section>
    <footer><a className="brand" href="#"><span className="brand-mark">X</span> SCORE</a><span>PUBLIC DATA. TRACEABLE EVIDENCE.</span><span>© 2026 X SCORE</span></footer>
  </main></>;
}
createRoot(document.getElementById('root')).render(<App/>);