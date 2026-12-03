import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      fontSize: {
        xs: ['0.875rem', { lineHeight: '1.35rem' }],   // 14px（老花友善最小字級）
        sm: ['1rem', { lineHeight: '1.55rem' }],       // 16px（標準內文）
        base: ['1.125rem', { lineHeight: '1.75rem' }], // 18px
        lg: ['1.25rem', { lineHeight: '1.85rem' }],    // 20px
        xl: ['1.45rem', { lineHeight: '2rem' }],       // ~23px
        '2xl': ['1.7rem', { lineHeight: '2.25rem' }],  // ~27px
      },
      fontFamily: {
        sans: [
          'PingFang TC',
          'Noto Sans TC',
          'Microsoft JhengHei',
          'system-ui',
          '-apple-system',
          'BlinkMacSystemFont',
          'sans-serif',
        ],
      },
    },
  },
  plugins: [],
};

export default config;
