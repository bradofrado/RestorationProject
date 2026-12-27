/** @type {import('tailwindcss').Config} */
const config = {
  content: ['./src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        bom: '#F1635C',
        primary: {
          light: '#7187ad',
          DEFAULT: '#1b2a41',
          dark: '#111c2d',
        },
        ink: '#1b2a41',
        // Merged with Tailwind's own red-50 to red-950
        red: {
          DEFAULT: '#b3283a',
          dark: '#7d1a28',
          light: '#ff9aa4',
        },
        grey: '#56606e',
        rule: '#d3d8df',
        rail: '#aab4c2',
        tint: '#edf0f4',
        track: '#dfe4eb',
        bar: '#7187ad',
        band: {
          text: '#d5dce8',
          muted: '#c5cede',
          line: '#8493ab',
        },
        secondary: {
          DEFAULT: '#faf8f2',
        },
        background: 'var(--background)',
        foreground: 'var(--foreground)',
        card: 'var(--card)',
        cardForeground: 'var(--card-foreground)',
        popover: 'var(--popover)',
        popoverForeground: 'var(--popover-foreground)',
        primaryForeground: 'var(--primary-foreground)',
        secondaryForeground: 'var(--secondary-foreground)',
        muted: 'var(--muted)',
        mutedForeground: 'var(--muted-foreground)',
        accent: 'var(--accent)',
        accentForeground: 'var(--accent-foreground)',
        destructive: 'var(--destructive)',
        border: 'var(--border)',
        input: 'var(--input)',
        ring: 'var(--ring)',
        chart1: 'var(--chart-1)',
        chart2: 'var(--chart-2)',
        chart3: 'var(--chart-3)',
        chart4: 'var(--chart-4)',
        chart5: 'var(--chart-5)',
        sidebar: 'var(--sidebar)',
        sidebarForeground: 'var(--sidebar-foreground)',
        sidebarPrimary: 'var(--sidebar-primary)',
        sidebarPrimaryForeground: 'var(--sidebar-primary-foreground)',
        sidebarAccent: 'var(--sidebar-accent)',
        sidebarAccentForeground: 'var(--sidebar-accent-foreground)',
        sidebarBorder: 'var(--sidebar-border)',
        sidebarRing: 'var(--sidebar-ring)',
      },
      fontFamily: {
        sans: ['var(--font-public-sans)', 'Arial', 'sans-serif'],
        serif: ['var(--font-libre-caslon)', 'Georgia', 'serif'],
      },
      maxWidth: {
        page: '1240px',
      },
      padding: {
        gutter: 'clamp(20px, 5vw, 72px)',
      },
      keyframes: {
        // Only hides what does not fit yet, so that menus can stick out later
        'collapsible-down': {
          from: { height: '0', overflow: 'hidden' },
          to: {
            height: 'var(--radix-collapsible-content-height)',
            overflow: 'hidden',
          },
        },
      },
      animation: {
        'collapsible-down': 'collapsible-down 0.2s ease-out',
      },
      transitionProperty: {
        width: 'width',
      },
    },
  },
  plugins: [require('@tailwindcss/forms')],
};

module.exports = config;
