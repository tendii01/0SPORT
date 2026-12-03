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
        xs: ['0.9375rem', { lineHeight: '1.45rem' }],  // 15px（老花友善最小字級）
        sm: ['1.0625rem', { lineHeight: '1.65rem' }],  // 17px（舒適內文）
        base: ['1.1875rem', { lineHeight: '1.8rem' }], // 19px（卡片標題／按鈕）
        lg: ['1.3125rem', { lineHeight: '1.9rem' }],   // 21px
        xl: ['1.5rem', { lineHeight: '2.1rem' }],      // 24px
        '2xl': ['1.75rem', { lineHeight: '2.3rem' }],  // 28px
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
