/**
 * Theme tokens for the platform UI. Keep presentation values here so components
 * use semantic utilities instead of embedding visual choices.
 */
export default {
  theme: {
    extend: {
      colors: {
        primary: '#5b4b8a',
        'primary-contrast': '#ffffff',
        background: '#fbf7f2',
        surface: '#ffffff',
        'surface-tint': '#eee9f5',
        'surface-warm': '#f4efe8',
        text: '#2b2433',
        'text-muted': '#6b6475',
        border: '#e0d9d0',
        danger: '#c0231b',
        warning: '#8a5a00',
        'warning-soft': '#fdf4e3',
        success: '#2e6b47',
        'success-soft': '#e6f2ea',
        exit: '#f3d5dc',
        'exit-text': '#2b2433',
        teal: '#2f7a72',
        'map-bg': '#dce8e2',
        focus: '#1d4ed8',
      },
      fontFamily: {
        sans: ['Noto Sans Ethiopic', 'sans-serif'],
      },
      borderRadius: {
        control: '0.75rem',
        card: '1.125rem',
      },
      spacing: {
        control: '3rem',
        'control-x': '1.125rem',
        'control-y': '0.625rem',
        'field-x': '0.875rem',
        'field-y': '0.625rem',
        stack: '0.5rem',
      },
    },
  },
}
