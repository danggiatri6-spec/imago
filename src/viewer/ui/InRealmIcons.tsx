import type { IrRailItem } from "./inrealmPcLayout";

/** Minimal linear stroke icons for the 44px PC rail (no emoji, no filled blobs). */
export function InRealmRailIcon({ name }: { name: IrRailItem["icon"] }) {
  const common = {
    width: 19,
    height: 19,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.7,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };
  switch (name) {
    case "avatar":
      return (
        <svg {...common}>
          <circle cx="12" cy="8" r="3.4" />
          <path d="M5.5 20c.6-3.4 3.1-5.4 6.5-5.4s5.9 2 6.5 5.4" />
          <path d="M17.5 6.2l1.5-1.5M19 7.7h2" />
        </svg>
      );
    case "favorites":
      return (
        <svg {...common}>
          <path d="M12 3.4l2.5 5.1 5.6.8-4 3.9 1 5.6-5.1-2.7-5.1 2.7 1-5.6-4-3.9 5.6-.8L12 3.4z" />
        </svg>
      );
    case "places":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="8.4" />
          <path d="M3.8 12h16.4M12 3.6c2.4 2.4 3.6 5.2 3.6 8.4S14.4 18 12 20.4C9.6 18 8.4 15.2 8.4 12S9.6 6 12 3.6z" />
        </svg>
      );
    case "camera":
      return (
        <svg {...common}>
          <path d="M4 8.2h3.2l1.4-2h6.8l1.4 2H20v10.6H4z" />
          <circle cx="12" cy="13.4" r="3.1" />
          <path d="M17.8 11h.01" />
        </svg>
      );
    case "move":
      return (
        <svg {...common}>
          <path d="M12 3.5v17M3.5 12h17" />
          <path d="M9.6 5.9L12 3.5l2.4 2.4M9.6 18.1L12 20.5l2.4-2.4M5.9 9.6L3.5 12l2.4 2.4M18.1 9.6L20.5 12l-2.4 2.4" />
        </svg>
      );
    case "build":
      return (
        <svg {...common}>
          <path d="M12 3.3l7.5 4.3v8.8L12 20.7l-7.5-4.3V7.6L12 3.3z" />
          <path d="M4.5 7.6L12 11.9l7.5-4.3M12 11.9v8.8" />
        </svg>
      );
    case "menu":
      return (
        <svg {...common}>
          <path d="M4 7h16M4 12h16M4 17h16" />
        </svg>
      );
  }
}
