/**
 * Theme tokens for Sorora. Keep presentation values here so components use
 * semantic utilities instead of embedding visual choices.
 */
export default {
  theme: {
    extend: {
      colors: {
        primary: '#5B4B8A',
        'primary-contrast': '#ffffff',
        background: '#FBF7F2',
        surface: '#ffffff',
        'surface-lavender': '#EEE9F5',
        'surface-mint': '#E2ECE6',
        text: '#2B2433',
        'text-muted': '#6B6475',
        border: '#8A8096',
        danger: '#9f2d2d',
        warning: '#8a5a00',
        success: '#246b45',
        focus: '#1d4ed8',
      },
      fontFamily: {
        sans: ['Noto Sans Ethiopic', 'sans-serif'],
      },
      borderRadius: {
        control: '0.5rem',
        card: '0.75rem',
      },
      spacing: {
        control: '3rem',
        'control-x': '1rem',
        'control-y': '0.5rem',
        'field-x': '0.75rem',
        'field-y': '0.5rem',
        stack: '0.5rem',
      },
    },
  },
}
