import React, { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Fingerprint, ClockCounterClockwise, Cube, UsersThree } from '@phosphor-icons/react';
import * as THREE from 'three';
import NET from 'vanta/dist/vanta.net.min';
import { createRoot } from 'react-dom/client';
import './style.css';

function formatAccountAge(days) {
  const years = Math.floor(days / 365.25);
  const months = Math.floor((days - years * 365.25) / 30.44);
  const remainingDays = Math.max(0, Math.floor(days - years * 365.25 - months * 30.44));
  const parts = [];
  if (years) parts.push(`${years}y`);
  if (months) parts.push(`${months}mo`);
  if (!years && !months) parts.push(`${remainingDays}d`);
  return parts.join(' ');
}

function App() {
  const vantaRef = useRef(null);
  const [handle, setHandle] = useState('');
  const [loading, setLoading] = useState(false);
  const [report, setReport] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const host = vantaRef.current;
    if (!host) return;

    let effect;
    try {
      const isMobile = window.matchMedia('(max-width: 720px)').matches;
      const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const VantaNET = NET?.default || NET;
      if (typeof VantaNET !== 'function') throw new Error('Vanta NET module did not load correctly.');
      effect = VantaNET({
        el: host, THREE,
        mouseControls: !isMobile, touchControls: true, gyroControls: false,
        minHeight: 200, minWidth: 200, scale: 1, scaleMobile: 1,
        color: 0x00d992, backgroundColor: 0x101010,
        points: prefersReducedMotion ? 4 : (isMobile ? 6 : 10),
        maxDistance: prefersReducedMotion ? 11 : (isMobile ? 15 : 21),
        spacing: isMobile ? 23 : 18,
        showDots: true
      });
      host.classList.add('vanta-ready');
    } catch (error) {
      console.warn('Vanta background could not initialize; using static fallback.', error);
      host.classList.add('vanta-fallback');
    }

    return () => {
      if (effect && typeof effect.destroy === 'function') effect.destroy();
      host.classList.remove('vanta-ready');
    };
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
    <nav className="nav"><a className="brand" href="#"><span className="brand-mark">Q</span> SCORE</a><span className="nav-tag">SOCIAL INTELLIGENCE <i /></span></nav>
    <section className="hero">
      <div className="eyebrow"><span className="pulse" /> WEB3 ACCOUNT INTELLIGENCE</div>
      <h1>Know the account<br/><em>behind the profile.</em></h1>
      <p className="intro">Inspect public X account signals and trace contract-address mentions with transparent evidence.</p>
      <form className="search" onSubmit={analyze}>
        <span className="at">@</span><input value={handle} onChange={e=>setHandle(e.target.value)} placeholder="Enter X username" aria-label="X username"/>
        <button className="analyze-button" disabled={loading}>{loading ? 'SCANNING…' : 'ANALYZE'} <ArrowUpRight size={17} weight="bold" /></button>
      </form>
      {error && <p className="error">{error}</p>}
      <div className="search-note">USERNAME-ONLY ACCOUNT SCAN · PUBLIC DATA</div>
    </section>
    {report && <section className="report">
      <div className="report-head"><div><div className="eyebrow">ACCOUNT REPORT</div><h2>@{report.username}</h2></div><span className="status">{report.status || 'DATA PREVIEW'}</span></div>
      {report.account && <div className="account-summary">
        {report.account.profile_image_url ? <img src={report.account.profile_image_url} alt={`${report.username} profile`} referrerPolicy="no-referrer" onError={e=>{const fallback=document.createElement("div");fallback.className="account-avatar-fallback";fallback.textContent=(report.account.name || report.username || "X").slice(0,1).toUpperCase();e.currentTarget.replaceWith(fallback);}} /> : <div className="account-avatar-fallback">{(report.account.name || report.username || "X").slice(0,1).toUpperCase()}</div>}
        <div><strong>{report.account.name || report.username} {report.account.verified ? '✓' : ''}</strong><p>{report.account.description || 'No public bio provided.'}</p></div>
      </div>}
      {report.account && <div className="profile-facts"><article><small>ACCOUNT AGE</small><strong>{report.account.age_days != null ? formatAccountAge(report.account.age_days) : 'Not publicly available'}</strong>{report.account.created_at && <span>Created {new Date(report.account.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })}</span>}</article><article><small>PROFILE LOCATION</small><strong>{report.account.location || 'Not publicly available'}</strong></article></div>}
      <div className="score-panel"><div><small>{report.score_type === "COMMUNITY_SENTIMENT" ? "COMMUNITY SENTIMENT SCORE" : "COMMUNITY SCORE"}</small><strong>{report.score ?? '—'}<sup>/100</sup></strong><p>{report.summary || 'Verified data will appear as data providers are connected.'}</p></div><div className="score-ring"><span>{report.score ?? '—'}</span></div></div>
      <div className="metrics">{(report.metrics || []).map(m=><article key={m.label}><small>{m.label}</small><b>{m.value}</b><span>{m.detail}</span></article>)}</div>
      {report.community_sentiment && <div className="evidence-section"><h3>Community sentiment</h3><p>Based on public replies retrieved from recent posts. Sentiment is estimated with a transparent keyword classifier, not human moderation.</p><div className="metrics"><article><small>POSITIVE</small><b>{report.community_sentiment.positive}</b></article><article><small>NEGATIVE</small><b>{report.community_sentiment.negative}</b></article><article><small>NEUTRAL</small><b>{report.community_sentiment.neutral}</b></article><article><small>UNIQUE RESPONDERS</small><b>{report.community_sentiment.unique_responders}</b></article></div><p className="disclaimer sentiment-note">Automated sentiment estimate · {report.community_sentiment.confidence} confidence · {report.community_sentiment.total} replies reviewed. Sarcasm and context may affect accuracy.</p><div className="reply-list">{report.community_sentiment.replies?.slice(0,5).map((reply,i)=><article className={`reply-card sentiment-${reply.sentiment}`} key={i}><div className="reply-main"><div className="reply-avatar">{reply.avatar_url && <img src={reply.avatar_url} alt={`@${reply.author} profile`} loading="lazy" referrerPolicy="no-referrer" onError={e=>{e.currentTarget.style.display="none";}} />}<span>{(reply.author || "?").slice(0,1).toUpperCase()}</span></div><div className="reply-content"><p className="reply-text">{reply.text}</p><div className="reply-meta"><span className="reply-author">@{reply.author}</span><span className={`sentiment-tag sentiment-tag-${reply.sentiment}`}>{reply.sentiment}</span><a href={reply.post_url} target="_blank" rel="noreferrer">View post ↗</a></div></div></div></article>)}</div></div>}
      {report.contract_mentions?.length > 0 && <div className="evidence-section"><h3>Contract address mentions</h3><p>Found in recent public posts. Mentions are not proof of token launches or ownership.</p>{report.contract_mentions.map(item=><article className="contract-item" key={item.address}><div className="contract-address">{item.address}</div><div className="contract-meta"><span>{item.chain || 'Unknown chain'}</span><span>{item.verification === 'verified_mint' ? 'VERIFIED TOKEN MINT' : item.verification === 'not_found' ? 'NOT FOUND ON SOLANA' : item.verification === 'account_exists_not_token_mint' ? 'ACCOUNT EXISTS · NOT A TOKEN MINT' : item.verification === 'unavailable' ? 'VERIFICATION UNAVAILABLE' : 'MENTION ONLY'}</span></div>{item.token && <div className="contract-meta"><span>Decimals: {item.token.decimals ?? '—'}</span><span>Supply: {item.token.supply ?? '—'}</span></div>}<div className="contract-links"><a href={item.post_url} target="_blank" rel="noreferrer">VIEW POST ↗</a>{item.explorer_url && <a href={item.explorer_url} target="_blank" rel="noreferrer">SOLANA EXPLORER ↗</a>}</div></article>)}</div>}
      {report.notices?.map((notice,index)=><p className="notice" key={index}>{notice}</p>)}
      {report.recent_posts?.length > 0 && <div className="evidence-section"><h3>Public post preview</h3>{report.recent_posts.slice(0,5).map(post=><a className="post-evidence" key={post.id} href={post.url} target="_blank" rel="noreferrer"><span>{post.text}</span><small>{post.metrics.likes} likes · {post.metrics.reposts} reposts · OPEN ON X ↗</small></a>)}</div>}
      <p className="disclaimer">{report.disclaimer || 'Scores are estimates based on available public evidence, not a guarantee of identity, trustworthiness or token ownership.'}</p>
    </section>}
    <section className="features">
      <div className="section-top"><div><div className="eyebrow">INTELLIGENCE MODULES</div><h2>Beyond the numbers.</h2></div><span>01 — 04</span></div>
      <div className="feature-grid">
        <article><label>01 / IDENTITY</label><div className="feature-icon"><Fingerprint size={25} weight="duotone" /></div><h3>Account footprint</h3><p>Account age, public profile signals and activity patterns.</p></article>
        <article><label>02 / HISTORY</label><div className="feature-icon"><ClockCounterClockwise size={25} weight="duotone" /></div><h3>Username history</h3><p>Previous handles and change frequency, when historical records exist.</p></article>
        <article><label>03 / ON-CHAIN</label><div className="feature-icon"><Cube size={25} weight="duotone" /></div><h3>Crypto activity</h3><p>Contract addresses, token mentions and verifiable launch evidence.</p></article>
        <article><label>04 / REPUTATION</label><div className="feature-icon"><UsersThree size={25} weight="duotone" /></div><h3>Reputation score</h3><p>Transparent scoring with evidence, confidence and source links.</p></article>
      </div>
    </section>
    <footer><a className="brand" href="#"><span className="brand-mark">Q</span> SCORE</a><span>PUBLIC DATA. TRACEABLE EVIDENCE.</span><span>© 2026 X SCORE</span></footer>
  </main></>;
}
createRoot(document.getElementById('root')).render(<App/>);