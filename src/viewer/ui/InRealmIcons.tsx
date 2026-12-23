import type { IrRailItem } from "./inrealmPcLayout";

/**
 * Modern rounded line+solid glyphs for the 48px PC navigation rail,
 * inspired by the contemporary icon set (rounded tiles, clean 1.8px strokes,
 * selective solid accents). No emoji, no filled blobs.
 */
export function InRealmRailIcon({ name }: { name: IrRailItem["icon"] }) {
  const common = {
    width: 21,
    height: 21,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };
  switch (name) {
    case "avatar":
      return (
        <svg {...common}>
          <circle cx="12" cy="8" r="3.5" fill="currentColor" fillOpacity="0.22" />
          <path d="M5.2 19.8c.6-3.5 3.2-5.5 6.8-5.5s6.2 2 6.8 5.5" />
          <circle cx="18.6" cy="6.4" r="1.7" fill="currentColor" stroke="none" />
        </svg>
      );
    case "favorites":
      return (
        <svg {...common}>
          <path
            d="M12 3.2l2.6 5.3 5.9.86-4.27 4.16 1.01 5.86L12 16.86l-5.24 2.75 1.01-5.86L3.5 9.36l5.9-.86L12 3.2z"
            fill="currentColor"
            fillOpacity="0.16"
          />
          <circle cx="12" cy="11" r="1.15" fill="currentColor" stroke="none" />
        </svg>
      );
    case "places":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="8.6" />
          <path d="M3.6 12h16.8M12 3.4c2.2 2.4 3.4 5.3 3.4 8.6s-1.2 6.2-3.4 8.6c-2.2-2.4-3.4-5.3-3.4-8.6S9.8 5.8 12 3.4z" />
          <circle cx="15.8" cy="8.2" r="1.25" fill="currentColor" stroke="none" />
        </svg>
      );
    case "camera":
      return (
        <svg {...common}>
          <rect x="3" y="7" width="18" height="12.4" rx="3" fill="currentColor" fillOpacity="0.12" />
          <path d="M8.2 7l1.25-2.1h5.1L15.8 7" />
          <circle cx="12" cy="13.2" r="3.2" />
          <circle cx="17.6" cy="10.1" r="0.9" fill="currentColor" stroke="none" />
        </svg>
      );
    case "move":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="8.6" fill="currentColor" fillOpacity="0.1" />
          <path d="M14.9 9.1l-1.9 4.9-4.9 1.9 1.9-4.9 4.9-1.9z" fill="currentColor" fillOpacity="0.26" />
          <circle cx="12" cy="12" r="1" fill="currentColor" stroke="none" />
          <path d="M12 3.4v1.6M12 19v1.6M3.4 12H5M19 12h1.6" />
        </svg>
      );
    case "build":
      return (
        <svg {...common}>
          <path
            d="M14.8 4.4a4.2 4.2 0 0 0-4.9 5.3l-5.4 5.4a1.9 1.9 0 0 0 2.7 2.7l5.4-5.4a4.2 4.2 0 0 0 5.3-4.9l-2.4 2.4-2.7-.6-.6-2.7 2.6-2.2z"
            fill="currentColor"
            fillOpacity="0.16"
          />
          <path d="M5.4 18.6l2.4-2.4" />
          <circle cx="18.4" cy="18.4" r="1.3" fill="currentColor" stroke="none" />
        </svg>
      );
    case "menu":
      return (
        <svg {...common}>
          <rect x="3.2" y="5.2" width="17.6" height="2.3" rx="1.15" fill="currentColor" stroke="none" />
          <rect x="3.2" y="10.85" width="17.6" height="2.3" rx="1.15" fill="currentColor" fillOpacity="0.7" stroke="none" />
          <rect x="3.2" y="16.5" width="17.6" height="2.3" rx="1.15" fill="currentColor" stroke="none" />
        </svg>
      );
  }
}
