import './globals.css';

export const metadata = {
  title: 'Website SEO, AI Visibility & Accessibility Audit',
  description: 'An evidence-led workspace for understanding website discovery, technical SEO, AI visibility and page accessibility.',
};

export default function RootLayout({ children }) {
  return <html lang="en"><body>{children}
    <footer className="siteFooter">
      <div className="siteFooterInner">
        <div className="siteFooterBrand">
          <span className="siteFooterMonogram" aria-hidden="true">Z</span>
          <div><p className="siteFooterEyebrow">WEBSITE DISCOVERY & ACCESSIBILITY</p><h2>Built by Zeeshan Khan</h2><p className="siteFooterDesignation">Node.js &amp; Scalable Backend Solutions Expert</p><p className="siteFooterContactNote">Questions about the audit? Get in touch.</p></div>
        </div>
        <div className="siteFooterLinks">
          <a href="tel:8770526957"><span className="siteFooterIcon" aria-hidden="true">↗</span><span className="siteFooterLinkText"><small>Contact</small><strong>8770526957</strong></span><span className="siteFooterArrow" aria-hidden="true">→</span></a>
          <a href="mailto:zeeshankhan737@gmail.com"><span className="siteFooterIcon" aria-hidden="true">✉</span><span className="siteFooterLinkText"><small>E-mail</small><strong>zeeshankhan737@gmail.com</strong></span><span className="siteFooterArrow" aria-hidden="true">→</span></a>
        </div>
      </div>
      <div className="siteFooterBottom"><span>Website SEO, AI Visibility & Accessibility Auditor</span><span>Discovery · SEO · Accessibility</span></div>
    </footer>
  </body></html>;
}
