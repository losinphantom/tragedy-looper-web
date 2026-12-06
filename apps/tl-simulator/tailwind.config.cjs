const colors = require('tailwindcss/colors');

module.exports = {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        obsidian: { 200: '#c6c8ca', 600: '#3d4147', 700: '#30343a', 800: '#202328', 900: '#141619', 950: '#0e1013' },
        blood: colors.rose,
        loop: colors.sky,
        gold: colors.amber,
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        serif: ['Noto Serif SC', 'serif'],
      },
      boxShadow: {
        'glow-blue': '0 0 12px #60a5fa60',
        'glow-cyan': '0 0 12px #38bdf860',
        'glow-gold': '0 0 12px #fbbf2460',
        'glow-pink': '0 0 12px #f472b660',
        'glow-purple': '0 0 12px #a78bfa60',
        'glow-red': '0 0 12px #fb718560',
      },
      backgroundImage: { scanlines: 'repeating-linear-gradient(0deg, #0003 0 1px, transparent 1px 5px)' },
    },
  },
};
