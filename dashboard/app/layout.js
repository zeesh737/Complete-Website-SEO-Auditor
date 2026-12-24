import './globals.css';
import { siteOrigin } from './siteStructuredData';
import { publicMetadata } from './publicMetadata';
import { Suspense } from 'react';
import NavigationProgress from './NavigationProgress';
import ScrollProgress from './ScrollProgress';
import BackToTop from './BackToTop';
import { GeistSans } from 'geist/font/sans';
import { GeistMono } from 'geist/font/mono';

export const metadata = {
  ...publicMetadata('/', 'Audit Studio | Website SEO, AI Visibility & Accessibility Audit', 'An evidence-led workspace for understanding website discovery, technical SEO, AI visibility and page accessibility.'),
  metadataBase: new URL(siteOrigin()),
  alternates: { canonical: '/' },
  title: 'Audit Studio | Website SEO, AI Visibility & Accessibility Audit',
  description: 'An evidence-led workspace for understanding website discovery, technical SEO, AI visibility and page accessibility.',
};

export default function RootLayout({ children }) {
  return <html lang="en" suppressHydrationWarning><head>
    <script dangerouslySetInnerHTML={{ __html: `if(location.hash.startsWith("#client-report=")){document.documentElement.dataset.sharedReport="loading";if(!["/ai-visibility-audit","/accessibility-audit"].includes(location.pathname)){location.replace("/ai-visibility-audit"+location.hash);}}` }} />
  </head><body id="page-top" className={`${GeistSans.variable} ${GeistMono.variable}`}>
    <div className="sharedReportLoading" role="status" aria-live="polite">
      <div className="sharedReportLoadingContent">
        <span className="sharedReportSpinner" aria-hidden="true" />
        <h1>Loading your report</h1>
        <p>Preparing your shared audit report.</p>
      </div>
    </div>
    <ScrollProgress />
    <Suspense fallback={null}><NavigationProgress /></Suspense>
    {children}
    <footer className="siteFooter">
      <div className="siteFooterInner">
        <div className="siteFooterBrand">
          <div className="siteFooterBrandCopy"><p className="siteFooterEyebrow">WEBSITE DISCOVERY & ACCESSIBILITY</p><a className="siteFooterAuditStudio" href="/" aria-label="Audit Studio home"><span className="siteFooterMonogram siteBrandMark" aria-hidden="true"><img className="brandMarkArtwork" src="/zeeshan-mark.svg" alt="" width="64" height="64"/></span><b>AUDIT STUDIO</b></a><h2>Built by Zeeshan Khan</h2><p className="siteFooterContactNote">Questions about the audit? Get in touch.</p></div>
        </div>
        <div className="siteFooterLinks">
          <a href="tel:8770526957"><span className="siteFooterIcon" aria-hidden="true"><svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M7.2 3.75h2.1c.5 0 .94.34 1.06.83l.75 3a1.1 1.1 0 0 1-.4 1.14l-1.42 1.1a13.1 13.1 0 0 0 4.9 4.9l1.1-1.42a1.1 1.1 0 0 1 1.14-.4l3 .75c.49.12.83.56.83 1.06v2.1a1.7 1.7 0 0 1-1.85 1.69C10.6 17.9 6.1 13.4 5.5 5.6A1.7 1.7 0 0 1 7.2 3.75Z"/></svg></span><span className="siteFooterLinkText"><small>Contact</small><strong>8770526957</strong></span><span className="siteFooterArrow" aria-hidden="true">→</span></a>
          <a href="mailto:Zeeshankhan737@gmail.com"><span className="siteFooterIcon" aria-hidden="true">✉</span><span className="siteFooterLinkText"><small>E-mail</small><strong className="siteFooterEmailValue">Zeeshankhan737@gmail.com</strong></span><span className="siteFooterArrow" aria-hidden="true">→</span></a>
          <a href="https://zeesh-portfolio.vercel.app/" target="_blank" rel="noopener noreferrer"><span className="siteFooterIcon" aria-hidden="true"><svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><rect x="3.5" y="7.5" width="17" height="13" rx="2"/><path d="M8 7.5V5.75A1.75 1.75 0 0 1 9.75 4h4.5A1.75 1.75 0 0 1 16 5.75V7.5M3.5 12h17M10 12v1.5h4V12"/></svg></span><span className="siteFooterLinkText"><small>Portfolio</small><strong className="siteFooterPortfolioValue">zeesh-portfolio.vercel.app</strong></span><span className="siteFooterArrow" aria-hidden="true">→</span></a>
        </div>
      </div>
      <div className="siteFooterBottom"><span>Audit Studio | Website SEO, AI Visibility & Accessibility Auditor</span><span>Discovery · SEO · Accessibility</span></div>
    </footer>
    <BackToTop />
  </body></html>;
}
