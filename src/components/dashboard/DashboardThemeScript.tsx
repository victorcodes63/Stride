/**
 * Inline script to apply appearance before paint — prevents light→dark flash.
 * Mirrors next-themes `attribute="class"` (adds `dark` or `light`, never both).
 * Marketing deploys pass `forceLight` so product previews stay cream/coral.
 */
export function DashboardThemeScript({ forceLight = false }: { forceLight?: boolean }) {
  const script = forceLight
    ? `(function(){try{var el=document.documentElement;el.classList.remove('dark');el.classList.add('light');el.style.colorScheme='light';}catch(e){}})();`
    : `(function(){try{var k='hris-dashboard:theme';var t=localStorage.getItem(k);if(t){try{t=JSON.parse(t);}catch(e){}}var d=t==='dark'||(t!=='light'&&window.matchMedia('(prefers-color-scheme: dark)').matches);var el=document.documentElement;el.classList.remove('light','dark');el.classList.add(d?'dark':'light');el.style.colorScheme=d?'dark':'light';}catch(e){}})();`;

  return <script dangerouslySetInnerHTML={{ __html: script }} />;
}
