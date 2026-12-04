import type { ReactNode } from "react";
import type { CategoryId } from "@/config/categories";

const illustrations: Record<CategoryId | "all", { color: string; art: ReactNode }> = {
  "tours-experiences": {
    color: "#da5b16",
    art: <><path fill="currentColor" d="M5 15a11 11 0 0 1 22 0 11 11 0 0 1-22 0Z" /><path fill="#fff1d4" d="m20.8 9.2-3 7.6-6.6 4 3-7.6z" /><circle cx="16" cy="15" r="1.2" fill="#da5b16" /><path stroke="currentColor" strokeWidth="2" d="M13 2h6M16 2v3" /></>,
  },
  "attraction-tickets": {
    color: "#6b50bb",
    art: <><path fill="#b8a6ef" d="m5 13 18-8 5 12-18 8z" /><path fill="currentColor" d="M4 12h24v5a3 3 0 0 0 0 6v4H4v-4a3 3 0 0 0 0-6z" /><path stroke="#eee8ff" strokeWidth="1.7" strokeDasharray="2 2" d="M22 14v11" /><path fill="#fff" d="m12 15 1.2 2.4 2.7.4-2 1.9.5 2.7-2.4-1.3-2.4 1.3.5-2.7-2-1.9 2.7-.4z" /></>,
  },
  "hotels-stays": {
    color: "#c37a06",
    art: <><path fill="currentColor" d="M5 12h3v6h19a3 3 0 0 1 3 3v6h-3v-3H8v3H5z" /><path fill="#ffc34c" d="M16 14h9a4 4 0 0 1 4 4H16z" /><rect x="9" y="13" width="6" height="5" rx="2" fill="#ffdc89" /><path fill="currentColor" d="m15 4 1 3 3 1-3 1-1 3-1-3-3-1 3-1z" /></>,
  },
  transport: {
    color: "#2664cf",
    art: <><path fill="currentColor" d="M7 8a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v13a3 3 0 0 1-3 3H10a3 3 0 0 1-3-3z" /><rect x="9.5" y="8" width="13" height="8" rx="1.5" fill="#bcefff" /><path stroke="#8fdafa" strokeWidth="1.5" d="M16 8v8" /><path stroke="currentColor" strokeWidth="2" strokeLinecap="round" d="m11 24-3 4m13-4 3 4M10 27h12" /><path stroke="#fff" strokeWidth="2" strokeLinecap="round" d="M11 20h1m8 0h1" /></>,
  },
  "self-drive-cars": {
    color: "#08795f",
    art: <><path fill="currentColor" d="m5 15 3-7a3 3 0 0 1 3-2h10a3 3 0 0 1 3 2l3 7 2 2v8h-4v-3H7v3H3v-8z" /><path fill="#b8efe2" d="m8 15 2-5a1 1 0 0 1 1-.7h10a1 1 0 0 1 1 .7l2 5z" /><path stroke="#fff" strokeWidth="2" strokeLinecap="round" d="M7 18.5h3m12 0h3" /></>,
  },
  "bus-rentals": {
    color: "#2664cf",
    art: <><rect x="4" y="7" width="24" height="17" rx="4" fill="currentColor" /><path fill="#bcefff" d="M7 10h5v7H7zm7 0h5v7h-5zm7 0h4v7h-4z" /><circle cx="10" cy="24" r="2.6" fill="#0b1b4d" /><circle cx="23" cy="24" r="2.6" fill="#0b1b4d" /><path stroke="#fff" strokeWidth="1.6" d="M23 20h3" /></>,
  },
  "club-tickets": {
    color: "#9844ae",
    art: <><circle cx="16" cy="15" r="9" fill="currentColor" /><path fill="none" stroke="#efd4fc" strokeWidth="1.4" d="M16 6c-6 5-6 13 0 18m0-18c6 5 6 13 0 18M8 12h16M8 18h16" /><path stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" d="M16 6V3m0 24v2m11-6 2 2M5 9 3 7" /></>,
  },
  "mela-tickets": {
    color: "#d64a33",
    art: <><path fill="#ffc34c" d="M3 17 16 6l13 11v10H3z" /><path fill="currentColor" d="M3 17 16 6l-6 11zm19 0L16 6l13 11zm-6-1 5 11H11z" /><path fill="#a83532" d="M16 1h8l-3 2 3 2h-8z" /><path stroke="currentColor" strokeWidth="1.5" d="M16 1v6" /></>,
  },
  "event-tickets": {
    color: "#bd405f",
    art: <><rect x="5" y="7" width="22" height="21" rx="3" fill="currentColor" /><path stroke="#f9bed0" strokeWidth="2.4" strokeLinecap="round" d="M11 4v6m10-6v6M7 13h18" /><path fill="#fff2bf" d="m16 15 1.2 2.6 2.9.4-2.1 2 .5 2.9-2.5-1.4-2.5 1.4.5-2.9-2.1-2 2.9-.4z" /></>,
  },
  "swimming-pools": {
    color: "#187eaa",
    art: <><path fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" d="M10 19V7a3 3 0 0 1 6 0m3 12V7a3 3 0 0 1 6 0M10 11h9m-9 5h9" /><path fill="#8ce0f4" d="M3 20c4 0 4-3 8-3s4 3 6 3 4-3 7-3 3 3 5 3v7H3z" /><path fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" d="M3 24c4 0 4-2 8-2s4 2 6 2 4-2 7-2 3 2 5 2" /></>,
  },
  "spa-wellness": {
    color: "#ab4775",
    art: <><path fill="#ed9abc" d="M16 25C8 24 4 21 3 13c6 0 10 2 13 7 3-5 7-7 13-7-1 8-5 11-13 12z" /><path fill="currentColor" d="M16 25c-8-7-7-13 0-21 7 8 8 14 0 21z" /><path stroke="#f6d0e0" strokeWidth="1.6" strokeLinecap="round" d="M16 20v-8" /></>,
  },
  adventure: {
    color: "#136fa2",
    art: <><circle cx="24" cy="7" r="3.4" fill="#ffc34c" /><path fill="#62bbd5" d="m14 24 8-13 8 13z" /><path fill="currentColor" d="M2 26 13 7l12 19z" /><path fill="#e9f9ff" d="m13 7 4.5 7.5-3 .5-1.5-2.1-1.4 2.1-3-.5z" /></>,
  },
  wildlife: {
    color: "#55783e",
    art: <><path fill="currentColor" d="M9 20c0-3 4-7 7-7s7 4 7 7c0 2-1 4-4 4l-3-1-3 1c-3 0-4-2-4-4z" /><ellipse cx="6.5" cy="13.5" rx="2.6" ry="3.5" fill="#7b9f5a" transform="rotate(-28 6.5 13.5)" /><ellipse cx="12.5" cy="8.5" rx="2.6" ry="3.5" fill="#7b9f5a" /><ellipse cx="19.5" cy="8.5" rx="2.6" ry="3.5" fill="#7b9f5a" /><ellipse cx="25.5" cy="13.5" rx="2.6" ry="3.5" fill="#7b9f5a" transform="rotate(28 25.5 13.5)" /></>,
  },
  "bike-scooter-rentals": {
    color: "#08795f",
    art: <><circle cx="8" cy="22" r="5" fill="#b8efe2" stroke="currentColor" strokeWidth="2" /><circle cx="24" cy="22" r="5" fill="#b8efe2" stroke="currentColor" strokeWidth="2" /><path fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" d="m8 22 4-8 4 8h8L21 8h-4m-8 6h5" /></>,
  },
  all: {
    color: "#da5b16",
    art: <><rect x="5" y="5" width="9" height="9" rx="2.5" fill="currentColor" /><rect x="18" y="5" width="9" height="9" rx="2.5" fill="#ffa12b" /><rect x="5" y="18" width="9" height="9" rx="2.5" fill="#ff8742" /><rect x="18" y="18" width="9" height="9" rx="2.5" fill="currentColor" /></>,
  },
};

export function CategoryIllustration({ id }: { id: CategoryId | "all" }) {
  const { art, color } = illustrations[id];
  return <svg viewBox="0 0 32 32" className="size-8" style={{ color }} aria-hidden="true" focusable="false">{art}</svg>;
}
