import type { Config } from 'tailwindcss'

const config: Config = {
  darkMode: ['class'],
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        'background': '#F8FAFC',
        'on-background': '#090D16',
        'surface': '#F8FAFC',
        'on-surface': '#090D16',
        'on-surface-variant': '#1E293B',
        'outline': '#94A3B8',
        'outline-variant': '#CBD5E1', // 2px solid #CBD5E1 structural borders
        // Surface Containers
        'surface-container-lowest': '#FFFFFF',
        'surface-container-low': '#F1F5F9',
        'surface-container': '#E2E8F0',
        'surface-container-high': '#CBD5E1',
        'surface-container-highest': '#94A3B8',
        // Emergency Action Crimson
        'primary': '#760009',
        'primary-container': '#991B1B', // Crimson
        'on-primary': '#FFFFFF',
        'on-primary-container': '#FFAAA1',
        'primary-fixed': '#FFDAD6',
        'primary-fixed-dim': '#FFB4AC',
        'on-primary-fixed': '#410002',
        // Verified Trust Emerald
        'secondary': '#065F46', // Forest Emerald
        'secondary-container': '#A6F2D1',
        'on-secondary': '#FFFFFF',
        'on-secondary-container': '#064E3B',
        'secondary-fixed': '#A6F2D1',
        'secondary-fixed-dim': '#8BD6B6',
        'on-secondary-fixed': '#002116',
        'on-secondary-fixed-variant': '#00513B',
        // Caution / Waiting Amber
        'tertiary': '#92400E', // Amber
        'tertiary-container': '#78350F',
        'on-tertiary': '#FFFFFF',
        'on-tertiary-container': '#FFAC84',
        'tertiary-fixed': '#FFDBCB',
        'tertiary-fixed-dim': '#FFB693',
        'on-tertiary-fixed': '#341000',
        'on-tertiary-fixed-variant': '#7A3000',
        // Error
        'error': '#BA1A1A',
        'error-container': '#FFDAD6',
        'on-error': '#FFFFFF',
        'on-error-container': '#93000A',
        // Inverse
        'inverse-surface': '#0F172A',
        'inverse-on-surface': '#F8FAFC',
      },
      borderRadius: {
        DEFAULT: '0.25rem',
        lg: '0.5rem',
        xl: '0.75rem',
        '2xl': '1rem',
        full: '9999px',
      },
      spacing: {
        'space-xs': '0.5rem',
        'space-sm': '0.75rem',
        'space-md': '1.25rem',
        'space-lg': '2rem',
        'space-xl': '3rem',
        'gutter': '1.5rem',
        'margin': '2rem',
      },
      fontFamily: {
        sans: ['Public Sans', 'sans-serif'],
        'headline': ['Public Sans', 'sans-serif'],
        'body': ['Atkinson Hyperlegible Next', 'Public Sans', 'sans-serif'],
      },
      fontSize: {
        'xs': ['16px', { lineHeight: '22px' }],
        'sm': ['17px', { lineHeight: '24px' }],
        'base': ['18px', { lineHeight: '28px' }],
        'headline-lg': ['38px', { lineHeight: '44px', letterSpacing: '-0.02em', fontWeight: '800' }],
        'headline-md': ['32px', { lineHeight: '38px', letterSpacing: '-0.015em', fontWeight: '800' }],
        'headline-sm': ['24px', { lineHeight: '32px', letterSpacing: '-0.01em', fontWeight: '700' }],
        'title-lg': ['22px', { lineHeight: '28px', fontWeight: '700' }],
        'title-md': ['19px', { lineHeight: '26px', fontWeight: '700' }],
        'body-lg': ['18px', { lineHeight: '28px', fontWeight: '500' }],
        'body-md': ['16px', { lineHeight: '24px', fontWeight: '500' }],
        'label-lg': ['16px', { lineHeight: '22px', fontWeight: '600' }],
        'label-md': ['16px', { lineHeight: '22px', fontWeight: '600' }],
      },
    },
  },
  plugins: [],
}

export default config
