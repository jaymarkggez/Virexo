export const themeCacheKey = "virexo-theme";

export const earlyThemeScript = `try {
  const theme = localStorage.getItem(${JSON.stringify(themeCacheKey)});
  if (theme === "dark" || theme === "light") document.documentElement.dataset.theme = theme;
  if (theme === "system") document.documentElement.dataset.theme = matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
} catch {}`;

