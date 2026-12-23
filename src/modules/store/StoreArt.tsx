import {
  Activity, Anchor, Badge, BellRing, BookOpen, CalendarDays, Camera, ChartColumn, CheckCheck, Clock, Compass, Crop, Drama,
  Eye, Feather, Flag, Flame, FolderTree, Frame, Gift, Globe, Grid3x3, Hash, Image, Keyboard, Languages, Layers, Lightbulb,
  Link, List, Map, Medal, Megaphone, MessageCircle, MessagesSquare, Mic, Moon, Palette, PenLine, PieChart, Quote, Radar,
  Repeat, Route, Scale, Scissors, Scroll, Search, Smile, Sparkles, Sun, Tags, Target, Timer, TrendingUp, Trophy, Type,
  Users, Video, Zap, type LucideIcon,
} from "lucide-react";
import { STORE_CATEGORIES, type StoreIcon, type StoreItem } from "@/services/store";

const ICONS: Record<StoreIcon, LucideIcon> = {
  anchor: Anchor, zap: Zap, feather: Feather, repeat: Repeat, messages: MessagesSquare, mic: Mic, book: BookOpen, drama: Drama,
  list: List, quote: Quote, image: Image, palette: Palette, type: Type, layers: Layers, crop: Crop, frame: Frame,
  sparkles: Sparkles, sun: Sun, grid: Grid3x3, badge: Badge, hash: Hash, search: Search, globe: Globe, message: MessageCircle,
  link: Link, pen: PenLine, megaphone: Megaphone, tags: Tags, languages: Languages, smile: Smile, calendar: CalendarDays,
  map: Map, target: Target, flag: Flag, clock: Clock, route: Route, trophy: Trophy, gift: Gift, compass: Compass, flame: Flame,
  chart: ChartColumn, trending: TrendingUp, pie: PieChart, eye: Eye, users: Users, radar: Radar, lightbulb: Lightbulb,
  scale: Scale, medal: Medal, activity: Activity, video: Video, camera: Camera, scroll: Scroll, timer: Timer,
  scissors: Scissors, folder: FolderTree, bell: BellRing, check: CheckCheck, keyboard: Keyboard, moon: Moon,
};

/** A stable number from the id, so each product gets its own pattern. */
function seed(id: string) {
  let h = 2166136261;
  for (const c of id) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}

/**
 * The product's picture, drawn on the device: the category color, a pattern
 * unique to the item and its icon. No downloaded images.
 */
export function StoreArt({ item, className, big }: { item: StoreItem; className?: string; big?: boolean }) {
  const color = STORE_CATEGORIES.find((c) => c.id === item.category)!.color;
  const Icon = ICONS[item.icon];
  const n = seed(item.id);
  const shape = n % 3;
  const rot = (n >> 3) % 360;
  const gid = `g-${item.id}`;
  return (
    <div className={className} style={{ position: "relative", overflow: "hidden", background: "var(--color-raised)" }} aria-hidden>
      <svg viewBox="0 0 160 100" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 size-full">
        <defs>
          <radialGradient id={gid} cx={`${20 + (n % 60)}%`} cy="30%" r="90%">
            <stop offset="0" stopColor={color} stopOpacity="0.55" />
            <stop offset="1" stopColor={color} stopOpacity="0.06" />
          </radialGradient>
        </defs>
        <rect width="160" height="100" fill={`url(#${gid})`} />
        <g transform={`rotate(${rot} 80 50)`} stroke={color} strokeOpacity="0.35" fill="none" strokeWidth="1">
          {shape === 0 && [0, 1, 2, 3, 4].map((i) => <circle key={i} cx="80" cy="50" r={14 + i * 14} />)}
          {shape === 1 && [0, 1, 2, 3, 4, 5, 6, 7].map((i) => <line key={i} x1={-40 + i * 30} y1="-40" x2={-40 + i * 30 + 60} y2="140" />)}
          {shape === 2 && [0, 1, 2, 3].map((i) => <rect key={i} x={80 - 16 - i * 16} y={50 - 12 - i * 12} width={32 + i * 32} height={24 + i * 24} rx="6" />)}
        </g>
      </svg>
      <div className="absolute inset-0 grid place-items-center">
        <span className="grid place-items-center rounded-2xl shadow-float" style={{ width: big ? 72 : 48, height: big ? 72 : 48, background: color, color: "#16130e" }}>
          <Icon size={big ? 34 : 24} strokeWidth={2} />
        </span>
      </div>
    </div>
  );
}
