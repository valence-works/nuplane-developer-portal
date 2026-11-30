try {
  const appearance = localStorage.getItem('nuplane.appearance')
  if (appearance === 'light' || appearance === 'dark') document.documentElement.dataset.appearance = appearance
} catch {
  // The document will follow the system if browser storage is unavailable.
}
