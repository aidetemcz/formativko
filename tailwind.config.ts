import type { Config } from "tailwindcss";

export default {
  darkMode: ["class"],
  content: ["./pages/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./app/**/*.{ts,tsx}", "./src/**/*.{ts,tsx}"],
  prefix: "",
  theme: {
    container: {
      center: true,
      padding: "2rem",
      screens: {
        "2xl": "1400px",
      },
    },
    extend: {
      colors: {
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
        sidebar: {
          DEFAULT: "hsl(var(--sidebar-background))",
          foreground: "hsl(var(--sidebar-foreground))",
          primary: "hsl(var(--sidebar-primary))",
          "primary-foreground": "hsl(var(--sidebar-primary-foreground))",
          accent: "hsl(var(--sidebar-accent))",
          "accent-foreground": "hsl(var(--sidebar-accent-foreground))",
          border: "hsl(var(--sidebar-border))",
          ring: "hsl(var(--sidebar-ring))",
        },
        subtle: "hsl(var(--subtle))",
        ready: { DEFAULT: "hsl(var(--ready))", foreground: "hsl(var(--ready-foreground))" },
        partial: { DEFAULT: "hsl(var(--partial))", foreground: "hsl(var(--partial-foreground))" },
        missing: { DEFAULT: "hsl(var(--missing))", foreground: "hsl(var(--missing-foreground))" },
        logo: "hsl(var(--logo))",
        auth: {
          DEFAULT: "hsl(var(--auth))",
          foreground: "hsl(var(--auth-foreground))",
          accent: "hsl(var(--auth-accent))",
          "accent-foreground": "hsl(var(--auth-accent-foreground))",
          muted: "hsl(var(--auth-muted))",
          border: "hsl(var(--auth-border))",
        },
        tile: {
          "1-from": "hsl(var(--tile-1-from))",
          "1-to": "hsl(var(--tile-1-to))",
          "2-from": "hsl(var(--tile-2-from))",
          "2-to": "hsl(var(--tile-2-to))",
          "3-from": "hsl(var(--tile-3-from))",
          "3-to": "hsl(var(--tile-3-to))",
        },
        phase: {
          1: { DEFAULT: "hsl(var(--phase-1))", foreground: "hsl(var(--phase-1-foreground))" },
          2: { DEFAULT: "hsl(var(--phase-2))", foreground: "hsl(var(--phase-2-foreground))" },
          3: { DEFAULT: "hsl(var(--phase-3))", foreground: "hsl(var(--phase-3-foreground))" },
        },
        brand: {
          DEFAULT: "hsl(var(--brand))",
          strong: "hsl(var(--brand-strong))",
          soft: "hsl(var(--brand-soft))",
          foreground: "hsl(var(--brand-foreground))",
        },
        jctu: {
          j: { DEFAULT: "hsl(var(--jctu-j))", foreground: "hsl(var(--jctu-j-foreground))" },
          c: { DEFAULT: "hsl(var(--jctu-c))", foreground: "hsl(var(--jctu-c-foreground))" },
          t: { DEFAULT: "hsl(var(--jctu-t))", foreground: "hsl(var(--jctu-t-foreground))" },
          u: { DEFAULT: "hsl(var(--jctu-u))", foreground: "hsl(var(--jctu-u-foreground))" },
        },
        eduvia: {
          d: { DEFAULT: "hsl(var(--eduvia-d))", foreground: "hsl(var(--eduvia-d-foreground))" },
          c: { DEFAULT: "hsl(var(--eduvia-c))", foreground: "hsl(var(--eduvia-c-foreground))" },
          bm: { DEFAULT: "hsl(var(--eduvia-bm))", foreground: "hsl(var(--eduvia-bm-foreground))" },
          bp: { DEFAULT: "hsl(var(--eduvia-bp))", foreground: "hsl(var(--eduvia-bp-foreground))" },
          a: { DEFAULT: "hsl(var(--eduvia-a))", foreground: "hsl(var(--eduvia-a-foreground))" },
          z: { DEFAULT: "hsl(var(--eduvia-z))", foreground: "hsl(var(--eduvia-z-foreground))" },
        },
        subject: Object.fromEntries(
          [
            "cestina", "matematika", "prvouka", "anglictina",
            "hudebni", "vytvarna", "telesna", "informatika", "other",
          ].map((key) => [
            key,
            {
              DEFAULT: `hsl(var(--subject-${key}))`,
              foreground: `hsl(var(--subject-${key}-foreground))`,
            },
          ]),
        ),
        proof: {
          text: "hsl(var(--proof-text))",
          voice: "hsl(var(--proof-voice))",
          camera: "hsl(var(--proof-camera))",
          file: "hsl(var(--proof-file))",
        },
      },
      fontFamily: {
        sans: ['"Inter Variable"', "Inter", "system-ui", "-apple-system", "sans-serif"],
      },
      // Text styles of the Figma file Tiny 2.0 (Inter): H2 30/35 light, H3 24/23 light,
      // H4 20/30 light, P 15/23, Small 12/17 medium.
      fontSize: {
        h2: ["1.875rem", { lineHeight: "2.1875rem", fontWeight: "300" }],
        h3: ["1.5rem", { lineHeight: "1.4375rem", fontWeight: "300" }],
        h4: ["1.25rem", { lineHeight: "1.875rem", fontWeight: "300" }],
        p: ["0.9375rem", { lineHeight: "1.4375rem" }],
        small: ["0.75rem", { lineHeight: "1.0625rem", fontWeight: "500" }],
      },
      borderRadius: {
        "3xl": "calc(var(--radius) + 16px)",
        "2xl": "calc(var(--radius) + 10px)",
        xl: "calc(var(--radius) + 4px)",
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
      keyframes: {
        "accordion-down": {
          from: { height: "0" },
          to: { height: "var(--radix-accordion-content-height)" },
        },
        "accordion-up": {
          from: { height: "var(--radix-accordion-content-height)" },
          to: { height: "0" },
        },
        "field-shimmer": {
          "0%": { backgroundPosition: "200% 0" },
          "100%": { backgroundPosition: "-200% 0" },
        },
      },
      animation: {
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
        "field-shimmer": "field-shimmer 1.8s ease-in-out infinite",
      },
    },
  },
  plugins: [require("tailwindcss-animate")],
} satisfies Config;
