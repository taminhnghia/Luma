import React, { useCallback, useEffect, useState } from "react";
import { signInWithPopup, signOut, type User } from "firebase/auth";
import {
  Bell,
  Check,
  Crown,
  Loader2,
  LogOut,
  Plus,
  Quote,
  Search,
  Shield,
  Sparkles,
  Trash2,
  UserCheck,
  UserX,
  Users,
  X,
} from "lucide-react";
import {
  adminUpdateMember,
  createCmsAnnouncement,
  createCmsPreset,
  createCmsQuote,
  deleteCmsAnnouncement,
  deleteCmsPreset,
  deleteCmsQuote,
  deleteMemberAccount,
  grantAdminRole,
  listAllAnnouncements,
  listAllCmsPresets,
  listAllCmsQuotes,
  listMembers,
  revokeAdminRole,
  updateCmsAnnouncement,
  updateCmsPreset,
  updateCmsQuote,
  updateOwnMemberProfile,
  type CmsAnnouncement,
  type CmsPreset,
  type CmsQuote,
  type MemberAccount,
} from "../lib/cmsService";
import { FILTER_PRESETS } from "../lib/filters";
import { BOOTSTRAPPED_ADMIN_EMAIL, auth, googleProvider } from "../lib/firebase";

interface AccountAdminModalProps {
  open: boolean;
  onClose: () => void;
  firebaseUser: User | null;
  memberProfile: MemberAccount | null;
  isAdmin: boolean;
  authLoading: boolean;
  onProfileUpdated: (next: MemberAccount) => void;
  onCmsChanged: () => void;
  onNotify: (msg: string) => void;
}

type ModalTab = "profile" | "members" | "presets" | "quotes" | "notices";

export default function AccountAdminModal({
  open,
  onClose,
  firebaseUser,
  memberProfile,
  isAdmin,
  authLoading,
  onProfileUpdated,
  onCmsChanged,
  onNotify,
}: AccountAdminModalProps) {
  const [tab, setTab] = useState<ModalTab>("profile");
  const [signingIn, setSigningIn] = useState(false);

  // Member profile form
  const [displayName, setDisplayName] = useState("");
  const [bio, setBio] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);

  // Admin data states
  const [loadingAdmin, setLoadingAdmin] = useState(false);
  const [members, setMembers] = useState<MemberAccount[]>([]);
  const [memberSearch, setMemberSearch] = useState("");
  const [presets, setPresets] = useState<CmsPreset[]>([]);
  const [quotes, setQuotes] = useState<CmsQuote[]>([]);
  const [notices, setNotices] = useState<CmsAnnouncement[]>([]);

  // New CMS Preset form
  const [newPresetName, setNewPresetName] = useState("");
  const [newPresetSub, setNewPresetSub] = useState("");
  const [newPresetFilter, setNewPresetFilter] = useState("seoul_dew");
  const [newPresetSmooth, setNewPresetSmooth] = useState(52);
  const [newPresetBright, setNewPresetBright] = useState(24);
  const [newPresetRosy, setNewPresetRosy] = useState(18);
  const [newPresetBloom, setNewPresetBloom] = useState(16);
  const [newPresetSwatchA, setNewPresetSwatchA] = useState("#f43f5e");
  const [newPresetSwatchB, setNewPresetSwatchB] = useState("#fb923c");

  // New CMS Quote form
  const [newQuoteText, setNewQuoteText] = useState("");
  const [newQuoteAuthor, setNewQuoteAuthor] = useState("");
  const [newQuoteTag, setNewQuoteTag] = useState("Chữa lành");

  // New CMS Notice form
  const [newNoticeTitle, setNewNoticeTitle] = useState("");
  const [newNoticeMsg, setNewNoticeMsg] = useState("");

  const [busyAction, setBusyAction] = useState<string | null>(null);

  useEffect(() => {
    if (memberProfile) {
      setDisplayName(memberProfile.displayName);
      setBio(memberProfile.bio);
    }
  }, [memberProfile]);

  const loadAdminSection = useCallback(
    async (section: ModalTab) => {
      if (!isAdmin || section === "profile") return;
      setLoadingAdmin(true);
      try {
        if (section === "members") {
          setMembers(await listMembers());
        } else if (section === "presets") {
          setPresets(await listAllCmsPresets());
        } else if (section === "quotes") {
          setQuotes(await listAllCmsQuotes());
        } else if (section === "notices") {
          setNotices(await listAllAnnouncements());
        }
      } catch {
        onNotify("Không thể tải dữ liệu quản trị.");
      } finally {
        setLoadingAdmin(false);
      }
    },
    [isAdmin, onNotify]
  );

  useEffect(() => {
    if (open && isAdmin && tab !== "profile") {
      void loadAdminSection(tab);
    }
  }, [open, isAdmin, tab, loadAdminSection]);

  if (!open) return null;

  const handleGoogleSignIn = async () => {
    setSigningIn(true);
    try {
      await signInWithPopup(auth, googleProvider);
      onNotify("Đăng nhập thành viên thành công.");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "";
      if (!msg.includes("popup-closed-by-user")) {
        onNotify("Không thể đăng nhập Google. Vui lòng thử lại.");
      }
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setTab("profile");
    onNotify("Đã đăng xuất tài khoản.");
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !memberProfile) return;
    setSavingProfile(true);
    try {
      await updateOwnMemberProfile(firebaseUser.uid, { displayName, bio });
      onProfileUpdated({
        ...memberProfile,
        displayName: displayName.trim().slice(0, 60) || memberProfile.displayName,
        bio: bio.trim().slice(0, 180),
      });
      onNotify("Đã cập nhật hồ sơ thành viên.");
    } catch {
      onNotify("Không thể lưu hồ sơ lúc này.");
    } finally {
      setSavingProfile(false);
    }
  };

  const handleToggleMemberPlan = async (m: MemberAccount) => {
    setBusyAction(`plan_${m.uid}`);
    try {
      const nextPlan = m.plan === "pro" ? "free" : "pro";
      await adminUpdateMember(m.uid, { plan: nextPlan });
      setMembers((prev) => prev.map((x) => (x.uid === m.uid ? { ...x, plan: nextPlan } : x)));
      onNotify(`Đã chuyển ${m.displayName} sang gói ${nextPlan.toUpperCase()}.`);
    } catch {
      onNotify("Lỗi cập nhật gói thành viên.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleToggleMemberStatus = async (m: MemberAccount) => {
    if (m.uid === firebaseUser?.uid) return;
    setBusyAction(`status_${m.uid}`);
    try {
      const nextStatus = m.status === "active" ? "suspended" : "active";
      await adminUpdateMember(m.uid, { status: nextStatus });
      setMembers((prev) => prev.map((x) => (x.uid === m.uid ? { ...x, status: nextStatus } : x)));
      onNotify(
        nextStatus === "suspended"
          ? `Đã tạm khóa tài khoản ${m.displayName}.`
          : `Đã mở khóa tài khoản ${m.displayName}.`
      );
    } catch {
      onNotify("Lỗi thay đổi trạng thái tài khoản.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleToggleAdminRole = async (m: MemberAccount) => {
    if (!firebaseUser || m.uid === firebaseUser.uid) return;
    if (m.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()) {
      onNotify("Không thể hạ quyền tài khoản Quản trị gốc.");
      return;
    }
    setBusyAction(`role_${m.uid}`);
    try {
      if (m.role === "admin") {
        await revokeAdminRole(m.uid);
        setMembers((prev) => prev.map((x) => (x.uid === m.uid ? { ...x, role: "member" } : x)));
        onNotify(`Đã gỡ quyền Admin của ${m.displayName}.`);
      } else {
        await grantAdminRole(m.uid, m.email, firebaseUser.uid);
        setMembers((prev) =>
          prev.map((x) => (x.uid === m.uid ? { ...x, role: "admin", plan: "pro" } : x))
        );
        onNotify(`Đã cấp quyền Admin cho ${m.displayName}.`);
      }
    } catch {
      onNotify("Lỗi cập nhật phân quyền Admin.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleRemoveMember = async (m: MemberAccount) => {
    if (m.uid === firebaseUser?.uid) return;
    if (m.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()) return;
    setBusyAction(`del_${m.uid}`);
    try {
      await deleteMemberAccount(m.uid);
      setMembers((prev) => prev.filter((x) => x.uid !== m.uid));
      onNotify(`Đã xóa hồ sơ ${m.displayName}.`);
    } catch {
      onNotify("Lỗi xóa hồ sơ thành viên.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleAddPreset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !newPresetName.trim()) return;
    setBusyAction("add_preset");
    try {
      await createCmsPreset(firebaseUser.uid, {
        name: newPresetName.trim(),
        subtitle: newPresetSub.trim() || "Công thức chuẩn Studio",
        swatchStart: newPresetSwatchA,
        swatchEnd: newPresetSwatchB,
        filterId: newPresetFilter,
        skinSmooth: newPresetSmooth,
        skinBright: newPresetBright,
        rosyGlow: newPresetRosy,
        bloom: newPresetBloom,
        published: true,
      });
      setNewPresetName("");
      setNewPresetSub("");
      await loadAdminSection("presets");
      onCmsChanged();
      onNotify("Đã phát hành công thức mới lên Studio.");
    } catch {
      onNotify("Lỗi tạo công thức CMS.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleAddQuote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !newQuoteText.trim()) return;
    setBusyAction("add_quote");
    try {
      await createCmsQuote(firebaseUser.uid, {
        text: newQuoteText.trim(),
        author: newQuoteAuthor.trim() || "LumaSnap Editorial",
        tag: newQuoteTag.trim() || "Chữa lành",
        published: true,
      });
      setNewQuoteText("");
      setNewQuoteAuthor("");
      await loadAdminSection("quotes");
      onCmsChanged();
      onNotify("Đã thêm trích dẫn vào Kho Quote.");
    } catch {
      onNotify("Lỗi tạo Quote CMS.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleAddNotice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !newNoticeTitle.trim() || !newNoticeMsg.trim()) return;
    setBusyAction("add_notice");
    try {
      await createCmsAnnouncement(firebaseUser.uid, {
        title: newNoticeTitle.trim(),
        message: newNoticeMsg.trim(),
        published: true,
      });
      setNewNoticeTitle("");
      setNewNoticeMsg("");
      await loadAdminSection("notices");
      onCmsChanged();
      onNotify("Đã đăng thông báo mới lên Studio.");
    } catch {
      onNotify("Lỗi tạo thông báo CMS.");
    } finally {
      setBusyAction(null);
    }
  };

  const filteredMembers = members.filter((m) => {
    const q = memberSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      m.displayName.toLowerCase().includes(q) ||
      m.email.toLowerCase().includes(q) ||
      m.role.includes(q)
    );
  });

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-2xl max-h-[90dvh] bg-[#111115] border-t sm:border border-zinc-800 rounded-t-2xl sm:rounded-2xl flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="shrink-0 px-4 py-3.5 border-b border-zinc-800/80 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <img
              src="/logo.jpg"
              alt="LumaSnap Studio"
              className="w-9 h-9 rounded-xl object-cover ring-1 ring-white/15 shrink-0"
            />
            <div>
              <h2 className="text-sm font-semibold text-white">
                {isAdmin ? "Tài Khoản & Quản Trị CMS" : "Tài Khoản Thành Viên"}
              </h2>
              <p className="text-[11px] text-zinc-400">
                {firebaseUser ? memberProfile?.email || firebaseUser.email : "Đăng ký nhanh & đồng bộ công thức"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="w-9 h-9 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Tabs when Signed In as Admin */}
        {firebaseUser && isAdmin && (
          <div className="shrink-0 px-3 py-2 border-b border-zinc-800/70 bg-[#0d0d10] flex items-center gap-1 overflow-x-auto no-scrollbar">
            {([
              { id: "profile" as ModalTab, label: "Hồ Sơ", icon: UserCheck },
              { id: "members" as ModalTab, label: "Thành Viên", icon: Users },
              { id: "presets" as ModalTab, label: "Công Thức CMS", icon: Sparkles },
              { id: "quotes" as ModalTab, label: "Kho Quote CMS", icon: Quote },
              { id: "notices" as ModalTab, label: "Thông Báo", icon: Bell },
            ]).map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`h-9 px-3 rounded-xl text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                    active ? "bg-rose-500 text-white" : "text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto studio-scroll p-4 space-y-4">
          {authLoading ? (
            <div className="py-12 flex flex-col items-center justify-center gap-2 text-zinc-400 text-xs">
              <Loader2 className="w-5 h-5 animate-spin text-rose-500" />
              <span>Đang kiểm tra phiên đăng nhập...</span>
            </div>
          ) : !firebaseUser ? (
            /* Logged-Out Member Registration / Sign-In Card */
            <div className="py-2 space-y-4 text-center max-w-md mx-auto">
              <div className="relative rounded-2xl overflow-hidden border border-zinc-800/90 aspect-[16/9]">
                <img
                  src="/og-thumbnail.jpg"
                  alt="LumaSnap Studio"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#111115] via-[#111115]/25 to-transparent" />
                <div className="absolute bottom-3 left-3 flex items-center gap-2.5 text-left">
                  <img
                    src="/logo.jpg"
                    alt="LumaSnap Studio"
                    className="w-10 h-10 rounded-xl object-cover ring-1 ring-white/25 shadow-lg shrink-0"
                  />
                  <div>
                    <p className="text-sm font-semibold text-white leading-tight">LumaSnap Studio</p>
                    <p className="text-[11px] text-zinc-300">Không gian ảnh AI &amp; thành viên</p>
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <h3 className="text-base font-semibold text-white">
                  Đăng ký thành viên LumaSnap Studio
                </h3>
                <p className="text-xs text-zinc-400 leading-relaxed">
                  Đăng nhập 1-chạm bằng tài khoản Google để tạo hồ sơ thành viên tự động, nhận công thức màu từ Studio và mở khóa trang Quản Trị CMS nếu bạn là Quản trị viên.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-left">
                <div className="p-3 rounded-xl bg-zinc-900/90 border border-zinc-800/80 space-y-1">
                  <Sparkles className="w-4 h-4 text-rose-400" />
                  <p className="text-xs font-medium text-white">Công thức CMS</p>
                  <p className="text-[11px] text-zinc-400">Nhận preset làm đẹp mới nhất</p>
                </div>
                <div className="p-3 rounded-xl bg-zinc-900/90 border border-zinc-800/80 space-y-1">
                  <UserCheck className="w-4 h-4 text-emerald-400" />
                  <p className="text-xs font-medium text-white">Hồ sơ thành viên</p>
                  <p className="text-[11px] text-zinc-400">Quản lý tên hiển thị & gói Pro</p>
                </div>
                <div className="p-3 rounded-xl bg-zinc-900/90 border border-zinc-800/80 space-y-1">
                  <Shield className="w-4 h-4 text-amber-400" />
                  <p className="text-xs font-medium text-white">Quản trị Admin</p>
                  <p className="text-[11px] text-zinc-400">Duyệt thành viên & xuất bản CMS</p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={signingIn}
                className="w-full h-11 rounded-xl bg-rose-500 hover:bg-rose-400 text-white text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-50 transition-colors"
              >
                {signingIn ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <UserCheck className="w-4 h-4" />
                )}
                <span>{signingIn ? "Đang kết nối..." : "Đăng Ký / Đăng Nhập Bằng Google"}</span>
              </button>
            </div>
          ) : tab === "profile" ? (
            /* Signed-In Member Profile View */
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-zinc-900/80 border border-zinc-800">
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src={memberProfile?.photoURL || "/avatar.jpg"}
                    alt={memberProfile?.displayName || "Thành viên"}
                    referrerPolicy="no-referrer"
                    className="w-12 h-12 rounded-full object-cover border border-zinc-700 shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-sm font-semibold text-white truncate">
                        {memberProfile?.displayName || firebaseUser.displayName}
                      </p>
                      <span
                        className={`text-[10px] font-semibold px-2 py-0.5 rounded-md ${
                          isAdmin
                            ? "bg-rose-500/20 text-rose-300"
                            : "bg-zinc-800 text-zinc-300"
                        }`}
                      >
                        {isAdmin ? "Quản trị viên" : "Thành viên"}
                      </span>
                      <span
                        className={`text-[10px] font-semibold px-2 py-0.5 rounded-md ${
                          memberProfile?.plan === "pro"
                            ? "bg-amber-500/20 text-amber-300"
                            : "bg-zinc-800 text-zinc-400"
                        }`}
                      >
                        {memberProfile?.plan === "pro" ? "Gói PRO" : "Gói Free"}
                      </span>
                    </div>
                    <p className="text-xs text-zinc-400 truncate">{memberProfile?.email}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="h-9 px-3 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-medium flex items-center gap-1.5 shrink-0"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Đăng xuất</span>
                </button>
              </div>

              {memberProfile?.status === "suspended" && (
                <div className="p-3 rounded-xl bg-red-500/15 border border-red-500/30 text-xs text-red-200">
                  Tài khoản của bạn hiện đang bị tạm khóa chỉnh sửa hồ sơ bởi Quản trị viên.
                </div>
              )}

              <form onSubmit={handleSaveProfile} className="space-y-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-zinc-300">Tên hiển thị</label>
                  <input
                    type="text"
                    maxLength={60}
                    required
                    disabled={memberProfile?.status === "suspended"}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl bg-zinc-900 border border-zinc-800 text-sm text-white focus:outline-none focus:border-rose-500 disabled:opacity-50"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-zinc-300">Giới thiệu ngắn</label>
                  <textarea
                    rows={2}
                    maxLength={180}
                    disabled={memberProfile?.status === "suspended"}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder="Phong cách ảnh yêu thích của bạn..."
                    className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-800 text-xs sm:text-sm text-white focus:outline-none focus:border-rose-500 resize-none disabled:opacity-50"
                  />
                </div>
                <button
                  type="submit"
                  disabled={savingProfile || memberProfile?.status === "suspended"}
                  className="h-10 px-4 rounded-xl bg-rose-500 hover:bg-rose-400 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  {savingProfile ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                  <span>Lưu hồ sơ thành viên</span>
                </button>
              </form>
            </div>
          ) : loadingAdmin ? (
            <div className="py-12 flex flex-col items-center justify-center gap-2 text-zinc-400 text-xs">
              <Loader2 className="w-5 h-5 animate-spin text-rose-500" />
              <span>Đang tải dữ liệu CMS...</span>
            </div>
          ) : tab === "members" && isAdmin ? (
            /* ADMIN TAB 1: MEMBER ACCOUNTS & RBAC */
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={memberSearch}
                    onChange={(e) => setMemberSearch(e.target.value)}
                    placeholder="Tìm thành viên theo tên hoặc email..."
                    className="w-full h-9 pl-8 pr-3 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-white focus:outline-none focus:border-rose-500"
                  />
                </div>
                <span className="text-xs text-zinc-400 font-mono-nums shrink-0">
                  {filteredMembers.length} thành viên
                </span>
              </div>

              <div className="space-y-2">
                {filteredMembers.map((m) => {
                  const isSelf = m.uid === firebaseUser.uid;
                  const isRootAdmin =
                    m.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();
                  return (
                    <div
                      key={m.uid}
                      className="p-3 rounded-xl bg-zinc-900/90 border border-zinc-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <img
                          src={m.photoURL || "/avatar.jpg"}
                          alt={m.displayName}
                          referrerPolicy="no-referrer"
                          className="w-9 h-9 rounded-full object-cover border border-zinc-700 shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs font-semibold text-white truncate">
                              {m.displayName}
                            </span>
                            {m.role === "admin" && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 font-semibold">
                                Admin
                              </span>
                            )}
                            <span
                              className={`text-[10px] px-1.5 py-0.5 rounded font-medium ${
                                m.plan === "pro"
                                  ? "bg-amber-500/20 text-amber-300"
                                  : "bg-zinc-800 text-zinc-400"
                              }`}
                            >
                              {m.plan.toUpperCase()}
                            </span>
                            {m.status === "suspended" && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-red-500/20 text-red-300">
                                Tạm khóa
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-zinc-400 truncate mt-0.5">{m.email}</p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                        <button
                          type="button"
                          disabled={busyAction !== null}
                          onClick={() => handleToggleMemberPlan(m)}
                          className="h-8 px-2.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-[11px] font-medium text-amber-300 flex items-center gap-1"
                        >
                          <Crown className="w-3 h-3" />
                          <span>{m.plan === "pro" ? "Hạ Free" : "Lên Pro"}</span>
                        </button>
                        {!isSelf && !isRootAdmin && (
                          <>
                            <button
                              type="button"
                              disabled={busyAction !== null}
                              onClick={() => handleToggleAdminRole(m)}
                              className="h-8 px-2.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-[11px] font-medium text-rose-300 flex items-center gap-1"
                            >
                              <Shield className="w-3 h-3" />
                              <span>{m.role === "admin" ? "Gỡ Admin" : "Cấp Admin"}</span>
                            </button>
                            <button
                              type="button"
                              disabled={busyAction !== null}
                              onClick={() => handleToggleMemberStatus(m)}
                              className="h-8 px-2.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-[11px] font-medium text-zinc-300 flex items-center gap-1"
                            >
                              <UserX className="w-3 h-3" />
                              <span>{m.status === "active" ? "Khóa" : "Mở"}</span>
                            </button>
                            <button
                              type="button"
                              disabled={busyAction !== null}
                              onClick={() => handleRemoveMember(m)}
                              aria-label="Xóa thành viên"
                              className="w-8 h-8 rounded-lg bg-zinc-800 hover:bg-red-500/20 text-zinc-400 hover:text-red-300 flex items-center justify-center"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
                {filteredMembers.length === 0 && (
                  <p className="text-center py-6 text-xs text-zinc-500">
                    Chưa tìm thấy thành viên phù hợp.
                  </p>
                )}
              </div>
            </div>
          ) : tab === "presets" && isAdmin ? (
            /* ADMIN TAB 2: CMS BEAUTY PRESETS */
            <div className="space-y-4">
              <form
                onSubmit={handleAddPreset}
                className="p-3.5 rounded-xl bg-zinc-900/80 border border-zinc-800 space-y-3"
              >
                <p className="text-xs font-semibold text-white">Tạo công thức 1-Chạm mới</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    required
                    maxLength={48}
                    value={newPresetName}
                    onChange={(e) => setNewPresetName(e.target.value)}
                    placeholder="Tên công thức (vd: Nắng Hàn Dịu)"
                    className="h-9 px-3 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-white focus:outline-none focus:border-rose-500"
                  />
                  <select
                    value={newPresetFilter}
                    onChange={(e) => setNewPresetFilter(e.target.value)}
                    className="h-9 px-2.5 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-zinc-200 focus:outline-none focus:border-rose-500"
                  >
                    {FILTER_PRESETS.map((f) => (
                      <option key={f.id} value={f.id}>
                        Bộ lọc: {f.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] text-zinc-400">
                  <label className="space-y-1">
                    <span>Mịn da ({newPresetSmooth})</span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={newPresetSmooth}
                      onChange={(e) => setNewPresetSmooth(Number(e.target.value))}
                      className="studio-slider"
                    />
                  </label>
                  <label className="space-y-1">
                    <span>Sáng da ({newPresetBright})</span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={newPresetBright}
                      onChange={(e) => setNewPresetBright(Number(e.target.value))}
                      className="studio-slider"
                    />
                  </label>
                  <label className="space-y-1">
                    <span>Má hồng ({newPresetRosy})</span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={newPresetRosy}
                      onChange={(e) => setNewPresetRosy(Number(e.target.value))}
                      className="studio-slider"
                    />
                  </label>
                  <label className="space-y-1">
                    <span>Tỏa sáng ({newPresetBloom})</span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={newPresetBloom}
                      onChange={(e) => setNewPresetBloom(Number(e.target.value))}
                      className="studio-slider"
                    />
                  </label>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-[11px] text-zinc-400">
                    <span>Màu thẻ:</span>
                    <input
                      type="color"
                      value={newPresetSwatchA}
                      onChange={(e) => setNewPresetSwatchA(e.target.value)}
                      className="w-6 h-6 rounded bg-transparent cursor-pointer"
                    />
                    <input
                      type="color"
                      value={newPresetSwatchB}
                      onChange={(e) => setNewPresetSwatchB(e.target.value)}
                      className="w-6 h-6 rounded bg-transparent cursor-pointer"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busyAction === "add_preset"}
                    className="h-9 px-3.5 rounded-lg bg-rose-500 hover:bg-rose-400 text-white text-xs font-semibold flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Phát hành</span>
                  </button>
                </div>
              </form>

              <div className="space-y-2">
                {presets.map((p) => (
                  <div
                    key={p.id}
                    className="p-3 rounded-xl bg-zinc-900/80 border border-zinc-800/80 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-8 h-8 rounded-lg shrink-0"
                        style={{
                          background: `linear-gradient(135deg, ${p.swatchStart}, ${p.swatchEnd})`,
                        }}
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-white truncate">{p.name}</p>
                        <p className="text-[11px] text-zinc-400 truncate">
                          Mịn {p.skinSmooth} · Sáng {p.skinBright} · Má {p.rosyGlow} · Bloom {p.bloom}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={async () => {
                          await updateCmsPreset(p.id, { published: !p.published });
                          await loadAdminSection("presets");
                          onCmsChanged();
                        }}
                        className={`h-8 px-2.5 rounded-lg text-[11px] font-medium ${
                          p.published
                            ? "bg-emerald-500/20 text-emerald-300"
                            : "bg-zinc-800 text-zinc-400"
                        }`}
                      >
                        {p.published ? "Đang hiện" : "Đang ẩn"}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteCmsPreset(p.id);
                          await loadAdminSection("presets");
                          onCmsChanged();
                        }}
                        className="w-8 h-8 rounded-lg bg-zinc-800 hover:bg-red-500/20 text-zinc-400 hover:text-red-300 flex items-center justify-center"
                        aria-label="Xóa"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
                {presets.length === 0 && (
                  <p className="text-center py-5 text-xs text-zinc-500">
                    Chưa có công thức CMS nào. Tạo công thức ở trên để hiển thị trực tiếp cho thành viên.
                  </p>
                )}
              </div>
            </div>
          ) : tab === "quotes" && isAdmin ? (
            /* ADMIN TAB 3: CMS QUOTES */
            <div className="space-y-4">
              <form
                onSubmit={handleAddQuote}
                className="p-3.5 rounded-xl bg-zinc-900/80 border border-zinc-800 space-y-2.5"
              >
                <p className="text-xs font-semibold text-white">Thêm trích dẫn vào Kho Thẻ Quote</p>
                <textarea
                  rows={2}
                  required
                  maxLength={220}
                  value={newQuoteText}
                  onChange={(e) => setNewQuoteText(e.target.value)}
                  placeholder="Nội dung câu quote truyền cảm hứng..."
                  className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-white focus:outline-none focus:border-rose-500 resize-none"
                />
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    maxLength={60}
                    value={newQuoteAuthor}
                    onChange={(e) => setNewQuoteAuthor(e.target.value)}
                    placeholder="Tác giả"
                    className="h-9 px-3 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-white focus:outline-none focus:border-rose-500"
                  />
                  <input
                    type="text"
                    maxLength={32}
                    value={newQuoteTag}
                    onChange={(e) => setNewQuoteTag(e.target.value)}
                    placeholder="Chủ đề"
                    className="h-9 px-3 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-white focus:outline-none focus:border-rose-500"
                  />
                  <button
                    type="submit"
                    disabled={busyAction === "add_quote"}
                    className="col-span-2 sm:col-span-1 h-9 px-3 rounded-lg bg-rose-500 hover:bg-rose-400 text-white text-xs font-semibold flex items-center justify-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Phát hành</span>
                  </button>
                </div>
              </form>

              <div className="space-y-2">
                {quotes.map((q) => (
                  <div
                    key={q.id}
                    className="p-3 rounded-xl bg-zinc-900/80 border border-zinc-800/80 flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-xs text-zinc-100 leading-relaxed">“{q.text}”</p>
                      <p className="text-[11px] text-zinc-400 mt-1">
                        — {q.author} · {q.tag}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={async () => {
                          await updateCmsQuote(q.id, { published: !q.published });
                          await loadAdminSection("quotes");
                          onCmsChanged();
                        }}
                        className={`h-8 px-2.5 rounded-lg text-[11px] font-medium ${
                          q.published
                            ? "bg-emerald-500/20 text-emerald-300"
                            : "bg-zinc-800 text-zinc-400"
                        }`}
                      >
                        {q.published ? "Hiện" : "Ẩn"}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteCmsQuote(q.id);
                          await loadAdminSection("quotes");
                          onCmsChanged();
                        }}
                        className="w-8 h-8 rounded-lg bg-zinc-800 hover:bg-red-500/20 text-zinc-400 hover:text-red-300 flex items-center justify-center"
                        aria-label="Xóa"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
                {quotes.length === 0 && (
                  <p className="text-center py-5 text-xs text-zinc-500">
                    Chưa có trích dẫn CMS nào.
                  </p>
                )}
              </div>
            </div>
          ) : tab === "notices" && isAdmin ? (
            /* ADMIN TAB 4: CMS ANNOUNCEMENTS */
            <div className="space-y-4">
              <form
                onSubmit={handleAddNotice}
                className="p-3.5 rounded-xl bg-zinc-900/80 border border-zinc-800 space-y-2.5"
              >
                <p className="text-xs font-semibold text-white">Đăng thông báo Studio</p>
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={newNoticeTitle}
                  onChange={(e) => setNewNoticeTitle(e.target.value)}
                  placeholder="Tiêu đề ngắn (vd: Mới ra mắt Tách Nền PNG Trong Suốt)"
                  className="w-full h-9 px-3 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-white focus:outline-none focus:border-rose-500"
                />
                <div className="flex gap-2">
                  <input
                    type="text"
                    required
                    maxLength={200}
                    value={newNoticeMsg}
                    onChange={(e) => setNewNoticeMsg(e.target.value)}
                    placeholder="Nội dung chi tiết..."
                    className="flex-1 h-9 px-3 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-white focus:outline-none focus:border-rose-500"
                  />
                  <button
                    type="submit"
                    disabled={busyAction === "add_notice"}
                    className="h-9 px-3.5 rounded-lg bg-rose-500 hover:bg-rose-400 text-white text-xs font-semibold flex items-center gap-1 shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Đăng</span>
                  </button>
                </div>
              </form>

              <div className="space-y-2">
                {notices.map((n) => (
                  <div
                    key={n.id}
                    className="p-3 rounded-xl bg-zinc-900/80 border border-zinc-800/80 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white truncate">{n.title}</p>
                      <p className="text-[11px] text-zinc-400 truncate">{n.message}</p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={async () => {
                          await updateCmsAnnouncement(n.id, { published: !n.published });
                          await loadAdminSection("notices");
                          onCmsChanged();
                        }}
                        className={`h-8 px-2.5 rounded-lg text-[11px] font-medium ${
                          n.published
                            ? "bg-emerald-500/20 text-emerald-300"
                            : "bg-zinc-800 text-zinc-400"
                        }`}
                      >
                        {n.published ? "Đang hiện" : "Đang ẩn"}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteCmsAnnouncement(n.id);
                          await loadAdminSection("notices");
                          onCmsChanged();
                        }}
                        className="w-8 h-8 rounded-lg bg-zinc-800 hover:bg-red-500/20 text-zinc-400 hover:text-red-300 flex items-center justify-center"
                        aria-label="Xóa"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
                {notices.length === 0 && (
                  <p className="text-center py-5 text-xs text-zinc-500">
                    Chưa có thông báo nào.
                  </p>
                )}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
