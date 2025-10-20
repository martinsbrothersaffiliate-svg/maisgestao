/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        background: "#ffffff",
        foreground: "#111827",
        primary: "#F59E0B",
        "primary-foreground": "#ffffff",
        secondary: "#F3F4F6",
        "secondary-foreground": "#111827",
        muted: "#F3F4F6",
        "muted-foreground": "#6B7280",
        border: "#E5E7EB",
        destructive: "#EF4444",
        success: "#10B981",
        warning: "#F59E0B"
      }
    }
  },
  plugins: []
};
