// Nötr koyu zemin: ekrandaki renkli tek şey kamera görüntüsü ve seçili denetimler. Masaüstüyle aynı (desktop/web/app.css).
export const colors = {
  background: '#101114',
  panel: '#191B1F',
  raised: '#26292F',
  line: '#2B2E35',
  track: '#454A55',
  // Kamera görüntüsünün üstündeki yarı saydam yüzeyler
  overlay: 'rgba(16, 17, 20, 0.62)',
  scrim: 'rgba(0, 0, 0, 0.6)',
  primary: '#2F6BFF',
  accent: '#8AB6FF',
  text: '#F3F4F6',
  textMuted: '#A3A8B3',
  // Kırmızı canlı, amber uyarı, yeşil bağlı
  live: '#FF4D5A',
  warning: '#F6B73C',
  success: '#3DD68C',
} as const;

export const radius = { sm: 8, md: 12, lg: 16, xl: 26 } as const;
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 } as const;

export const font = {
  body: 'Barlow_400Regular',
  medium: 'Barlow_500Medium',
  semi: 'Barlow_600SemiBold',
} as const;

export const withAlpha = (hex: string, a: number) => {
  const h = hex.replace('#', '');
  return `rgba(${parseInt(h.slice(0, 2), 16)}, ${parseInt(h.slice(2, 4), 16)}, ${parseInt(h.slice(4, 6), 16)}, ${a})`;
};
