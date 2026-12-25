// Runs before the first paint, so a window opens in the chosen theme. See src/ui/state/theme.ts.
try {
  const theme = localStorage.getItem("silt-theme")
  if (theme === "opal" || theme === "lagoon") document.documentElement.dataset.siltTheme = theme
} catch {}
