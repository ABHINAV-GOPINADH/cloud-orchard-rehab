/**
 * Central HappyMoves One-Family Design Tokens.
 * Change colours here to restyle the entire game consistently.
 */
export const FAMILY_THEME = {
  fontFamily: "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
  colors: {
    blue: '#1E88E5',
    blueSoft: '#64B5F6',
    orange: '#F57C00',
    gold: '#FFC107',
    navyText: '#1B2A41',
    navyMuted: '#4A5D79',
    white: '#FFFFFF',
    cream: '#FFF8EC',
    peach: '#FDE2C8',
    skyTop: '#9FD3FA',
    statusBg: '#DCFCE7',
    statusText: '#166534',
    statusDot: '#22C55E',
  },
} as const;

export function applyThemeCssVars(): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement.style;
  root.setProperty('--hm-font', FAMILY_THEME.fontFamily);
  root.setProperty('--hm-blue', FAMILY_THEME.colors.blue);
  root.setProperty('--hm-blue-soft', FAMILY_THEME.colors.blueSoft);
  root.setProperty('--hm-orange', FAMILY_THEME.colors.orange);
  root.setProperty('--hm-gold', FAMILY_THEME.colors.gold);
  root.setProperty('--hm-navy', FAMILY_THEME.colors.navyText);
  root.setProperty('--hm-navy-muted', FAMILY_THEME.colors.navyMuted);
  root.setProperty('--hm-white', FAMILY_THEME.colors.white);
  root.setProperty('--hm-cream', FAMILY_THEME.colors.cream);
  root.setProperty('--hm-peach', FAMILY_THEME.colors.peach);
  root.setProperty('--hm-sky-top', FAMILY_THEME.colors.skyTop);
  root.setProperty('--hm-status-bg', FAMILY_THEME.colors.statusBg);
  root.setProperty('--hm-status-text', FAMILY_THEME.colors.statusText);
  root.setProperty('--hm-status-dot', FAMILY_THEME.colors.statusDot);
}
