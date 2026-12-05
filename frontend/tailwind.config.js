/**
 * Placeholder theme values. Keep presentation values here so components use
 * semantic utilities instead of embedding visual choices.
 */
export default {
  theme: {
    extend: {
      colors: {
        primary: '#3c5268',
        'primary-contrast': '#ffffff',
        background: '#ffffff',
        surface: '#f5f5f5',
        text: '#242424',
        'text-muted': '#626262',
        border: '#777777',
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
