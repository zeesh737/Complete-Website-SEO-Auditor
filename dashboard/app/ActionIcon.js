// Consistent, decorative icons for navigation and action buttons.
export default function ActionIcon({ name = "right" }) {
  const paths = {
    right: <><path d="M4 12h15"/><path d="m13 6 6 6-6 6"/></>,
    external: <><path d="M6 18 18 6"/><path d="M8 6h10v10"/></>,
    compare: <><path d="M4 8h15m-4-4 4 4-4 4"/><path d="M20 16H5m4-4-4 4 4 4"/></>
  };
  return <svg className="actionIcon" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    {paths[name] || paths.right}
  </svg>;
}
