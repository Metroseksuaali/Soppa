// Neutraalit ja tilavärit ovat CSS-muuttujia (src/index.css), jotta sama luokka toimii
// vaaleassa ja tummassa teemassa. Älä käytä Tailwindin omia slate/red/amber-sävyjä.
const token = (name) => `rgb(var(--${name}) / <alpha-value>)`;

/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: { DEFAULT: '#0f766e', dark: '#0b5b54' },
        accent: token('accent'),
        bar: token('bar'),
        page: token('page'),
        surface: token('surface'),
        raised: token('raised'),
        track: token('track'),
        line: { DEFAULT: token('line'), strong: token('line-strong') },
        ink: { DEFAULT: token('ink'), 2: token('ink-2'), 3: token('ink-3') },
        danger: { DEFAULT: token('danger'), soft: token('danger-soft'), fill: token('danger-fill') },
        warn: { DEFAULT: token('warn'), soft: token('warn-soft'), fill: token('warn-fill') },
        ok: { DEFAULT: token('ok'), soft: token('ok-soft') },
      },
      borderRadius: { control: '10px' },
    },
  },
  plugins: [],
};
