import React from "react";
import {
  Award,
  BookOpen,
  Brush,
  CalendarDays,
  Camera,
  Clock,
  CloudSun,
  Crop,
  Film,
  Grid2x2,
  Heart,
  IdCard,
  LayoutPanelTop,
  Palette,
  Quote,
  ScanLine,
  Scissors,
  SlidersHorizontal,
  Smile,
  Sparkles,
  Sun,
  UserCheck,
  Users,
  Video,
  X,
  Zap,
} from "lucide-react";

export type QuickToolAction =
  | "photobooth_4"
  | "cam_4cut"
  | "collage_grid"
  | "monthly_recap"
  | "scan_restore"
  | "id_photo"
  | "fan_merch"
  | "hole_punch"
  | "editorial_templates"
  | "community_presets"
  | "hsl_curve"
  | "crop_rotate"
  | "art_style"
  | "watermark_exif"
  | "hair_salon"
  | "makeup_studio"
  | "sky_studio"
  | "sticker_doodle"
  | "cam_standard"
  | "cam_glow"
  | "cam_film"
  | "cam_timestamp"
  | "cutout_png"
  | "superres_4k"
  | "reshape_face"
  | "quote_depth"
  | "video_zoom"
  | "video_beauty";

interface ToolHubModalProps {
  open: boolean;
  onClose: () => void;
  onSelectTool: (action: QuickToolAction) => void;
}

const TOOL_SECTIONS: Array<{
  title: string;
  items: Array<{
    id: QuickToolAction;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    accent?: string;
  }>;
}> = [
  {
    title: "Trend & Sáng Tạo",
    items: [
      { id: "editorial_templates", label: "Tạp chí & Postcard", icon: BookOpen, accent: "text-violet-400" },
      { id: "photobooth_4", label: "Dải ảnh 4-Cut", icon: LayoutPanelTop, accent: "text-rose-400" },
      { id: "monthly_recap", label: "Tổng kết tháng", icon: CalendarDays, accent: "text-amber-400" },
      { id: "hole_punch", label: "Hole Punch", icon: Heart, accent: "text-pink-400" },
      { id: "fan_merch", label: "Fan Merch", icon: Sparkles, accent: "text-fuchsia-400" },
      { id: "id_photo", label: "Ảnh thẻ Pro", icon: IdCard, accent: "text-sky-400" },
      { id: "collage_grid", label: "Ghép ảnh", icon: Grid2x2 },
      { id: "scan_restore", label: "Quét & Sửa ảnh", icon: ScanLine, accent: "text-emerald-400" },
    ],
  },
  {
    title: "Camera & Video 60fps",
    items: [
      { id: "cam_standard", label: "Tạo dáng & Quay", icon: Camera, accent: "text-rose-400" },
      { id: "cam_glow", label: "Camera phát sáng", icon: Sun, accent: "text-amber-300" },
      { id: "cam_4cut", label: "Chụp 4-Cut", icon: LayoutPanelTop, accent: "text-rose-300" },
      { id: "cam_film", label: "Camera Film", icon: Film },
      { id: "cam_timestamp", label: "Ghi thời gian", icon: Clock },
      { id: "video_beauty", label: "Làm đẹp Video", icon: Sparkles, accent: "text-pink-400" },
      { id: "video_zoom", label: "Infinite Zoom", icon: Video, accent: "text-indigo-400" },
    ],
  },
  {
    title: "Màu Chuyên Nghiệp & Cộng Đồng",
    items: [
      { id: "community_presets", label: "Kho Màu Cộng Đồng", icon: Users, accent: "text-rose-400" },
      { id: "hsl_curve", label: "HSL & Curve", icon: SlidersHorizontal, accent: "text-amber-300" },
      { id: "art_style", label: "Vẽ Nghệ Thuật", icon: Brush, accent: "text-violet-400" },
      { id: "crop_rotate", label: "Cắt & Phối Cảnh", icon: Crop, accent: "text-sky-400" },
      { id: "watermark_exif", label: "Ký Tên & EXIF", icon: Award, accent: "text-emerald-400" },
      { id: "sky_studio", label: "Đổi Bầu Trời", icon: CloudSun, accent: "text-amber-300" },
      { id: "cutout_png", label: "Tách nền PNG", icon: Scissors, accent: "text-rose-400" },
      { id: "superres_4k", label: "Làm nét 4K", icon: Zap, accent: "text-sky-400" },
    ],
  },
  {
    title: "Trang Điểm & Chân Dung",
    items: [
      { id: "makeup_studio", label: "Trang điểm AI", icon: Sparkles, accent: "text-rose-400" },
      { id: "hair_salon", label: "Nhuộm tóc AI", icon: Palette, accent: "text-rose-300" },
      { id: "reshape_face", label: "Bóp dáng 468đ", icon: UserCheck, accent: "text-pink-400" },
      { id: "sticker_doodle", label: "Sticker & Neon", icon: Smile, accent: "text-pink-400" },
      { id: "quote_depth", label: "Quote Sau Người", icon: Quote },
    ],
  },
];

export default function ToolHubModal({ open, onClose, onSelectTool }: ToolHubModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg max-h-[86dvh] bg-[#111115] border-t sm:border border-zinc-800 rounded-t-3xl sm:rounded-2xl flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="shrink-0 px-5 pt-4 pb-3 border-b border-zinc-800/70 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-rose-400" />
            <h2 className="text-base font-bold text-white">Công cụ Studio</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="w-8 h-8 rounded-full bg-zinc-800/80 hover:bg-zinc-700 text-zinc-300 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto studio-scroll px-5 py-4 space-y-5">
          {TOOL_SECTIONS.map((sec) => (
            <div key={sec.title} className="space-y-2.5">
              <h3 className="text-xs font-semibold text-zinc-400">{sec.title}</h3>
              <div className="grid grid-cols-4 gap-2">
                {sec.items.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        onSelectTool(item.id);
                        onClose();
                      }}
                      className="py-2.5 px-1.5 rounded-2xl bg-zinc-900/90 hover:bg-zinc-800 border border-zinc-800/70 flex flex-col items-center justify-center gap-1.5 transition-colors"
                    >
                      <Icon className={`w-5 h-5 ${item.accent || "text-zinc-200"}`} />
                      <span className="text-[11px] font-medium text-zinc-200 text-center leading-tight">
                        {item.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
