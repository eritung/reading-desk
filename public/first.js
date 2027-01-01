// Runs before anything is drawn, so a dark night does not begin with a white flash.
try {
  const t = JSON.parse(localStorage.getItem('theme') || '"auto"');
  if (t === 'dark' || (t === 'auto' && matchMedia('(prefers-color-scheme:dark)').matches)) document.documentElement.setAttribute('data-dark', '');
  if (localStorage.getItem('motion') === 'false') document.documentElement.setAttribute('data-still', '');
} catch { /* private mode: the light page is fine */ }
