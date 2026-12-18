import type { User } from "firebase/auth";
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from "firebase/firestore";
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  OperationType,
  db,
  handleFirestoreError,
} from "./firebase";

export type MemberRole = "member" | "admin";
export type MemberPlan = "free" | "pro";
export type MemberStatus = "active" | "suspended";

export interface MemberAccount {
  uid: string;
  displayName: string;
  email: string;
  photoURL: string;
  role: MemberRole;
  plan: MemberPlan;
  status: MemberStatus;
  bio: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface CmsPreset {
  id: string;
  name: string;
  subtitle: string;
  swatchStart: string;
  swatchEnd: string;
  filterId: string;
  skinSmooth: number;
  skinBright: number;
  rosyGlow: number;
  bloom: number;
  published: boolean;
  authorUid: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface CmsQuote {
  id: string;
  text: string;
  author: string;
  tag: string;
  published: boolean;
  authorUid: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface CmsAnnouncement {
  id: string;
  title: string;
  message: string;
  published: boolean;
  authorUid: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

function makeDocId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, "");
}

function clampNum(v: number, min: number, max: number): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function sanitizeHex(val: string, fallback: string): string {
  return /^#[0-9a-fA-F]{6}$/.test(val) ? val : fallback;
}

/**
 * Checks whether the signed-in user holds Admin privileges (bootstrapped email or /admins/{uid}).
 */
export async function checkIsAdminUser(user: User): Promise<boolean> {
  if (
    user.emailVerified &&
    user.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()
  ) {
    return true;
  }
  const path = `admins/${user.uid}`;
  try {
    const snap = await getDoc(doc(db, "admins", user.uid));
    return snap.exists();
  } catch {
    return false;
  }
}

/**
 * Automatically registers a newly signed-in member into Firestore `users/{uid}`
 * or retrieves their existing member profile.
 */
export async function syncOrRegisterMemberProfile(
  user: User
): Promise<{ profile: MemberAccount; isAdmin: boolean; isNewMember: boolean }> {
  const isAdmin = await checkIsAdminUser(user);
  const userRef = doc(db, "users", user.uid);
  const path = `users/${user.uid}`;

  let existingSnap;
  try {
    existingSnap = await getDoc(userRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }

  if (existingSnap.exists()) {
    const d = existingSnap.data();
    const profile: MemberAccount = {
      uid: String(d.uid ?? user.uid),
      displayName: String(d.displayName ?? user.displayName ?? "Thành viên"),
      email: String(d.email ?? user.email ?? ""),
      photoURL: String(d.photoURL ?? user.photoURL ?? ""),
      role: isAdmin ? "admin" : d.role === "admin" ? "admin" : "member",
      plan: d.plan === "pro" ? "pro" : "free",
      status: d.status === "suspended" ? "suspended" : "active",
      bio: String(d.bio ?? ""),
      createdAt: (d.createdAt as Timestamp) ?? null,
      updatedAt: (d.updatedAt as Timestamp) ?? null,
    };
    return { profile, isAdmin, isNewMember: false };
  }

  const safeName = (user.displayName || user.email?.split("@")[0] || "Thành viên")
    .trim()
    .slice(0, 60);
  const safeEmail = (user.email || "").trim().slice(0, 120);
  const safePhoto = (user.photoURL || "").trim().slice(0, 500);

  const initialPayload = {
    uid: user.uid,
    displayName: safeName || "Thành viên",
    email: safeEmail,
    photoURL: safePhoto,
    role: isAdmin ? ("admin" as const) : ("member" as const),
    plan: isAdmin ? ("pro" as const) : ("free" as const),
    status: "active" as const,
    bio: isAdmin ? "Quản trị viên LumaSnap Studio" : "Thành viên LumaSnap Studio",
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(userRef, initialPayload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }

  return {
    profile: {
      ...initialPayload,
      createdAt: null,
      updatedAt: null,
    },
    isAdmin,
    isNewMember: true,
  };
}

/**
 * Allows an active member to update their own safe profile fields (displayName, bio).
 */
export async function updateOwnMemberProfile(
  uid: string,
  patch: { displayName: string; bio: string }
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, "users", uid), {
      displayName: patch.displayName.trim().slice(0, 60) || "Thành viên",
      bio: patch.bio.trim().slice(0, 180),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

// ============================================================================
// ADMIN: MEMBER ACCOUNT & ROLE MANAGEMENT
// ============================================================================

export async function listMembers(): Promise<MemberAccount[]> {
  const path = "users";
  try {
    const snap = await getDocs(query(collection(db, "users"), limit(50)));
    return snap.docs
      .map((docSnap) => {
        const d = docSnap.data();
        return {
          uid: String(d.uid ?? docSnap.id),
          displayName: String(d.displayName ?? "Thành viên"),
          email: String(d.email ?? ""),
          photoURL: String(d.photoURL ?? ""),
          role: d.role === "admin" ? ("admin" as const) : ("member" as const),
          plan: d.plan === "pro" ? ("pro" as const) : ("free" as const),
          status: d.status === "suspended" ? ("suspended" as const) : ("active" as const),
          bio: String(d.bio ?? ""),
          createdAt: (d.createdAt as Timestamp) ?? null,
          updatedAt: (d.updatedAt as Timestamp) ?? null,
        };
      })
      .sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function adminUpdateMember(
  targetUid: string,
  patch: Partial<Pick<MemberAccount, "plan" | "status" | "role" | "displayName" | "bio">>
): Promise<void> {
  const path = `users/${targetUid}`;
  try {
    const payload: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (patch.plan !== undefined) payload.plan = patch.plan;
    if (patch.status !== undefined) payload.status = patch.status;
    if (patch.role !== undefined) payload.role = patch.role;
    if (patch.displayName !== undefined) payload.displayName = patch.displayName.trim().slice(0, 60);
    if (patch.bio !== undefined) payload.bio = patch.bio.trim().slice(0, 180);

    await updateDoc(doc(db, "users", targetUid), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function grantAdminRole(
  targetUid: string,
  targetEmail: string,
  grantedByUid: string
): Promise<void> {
  const adminPath = `admins/${targetUid}`;
  try {
    await setDoc(doc(db, "admins", targetUid), {
      uid: targetUid,
      email: targetEmail.trim().slice(0, 120),
      grantedBy: grantedByUid,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, adminPath);
  }
  await adminUpdateMember(targetUid, { role: "admin", plan: "pro" });
}

export async function revokeAdminRole(targetUid: string): Promise<void> {
  const adminPath = `admins/${targetUid}`;
  try {
    await deleteDoc(doc(db, "admins", targetUid));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, adminPath);
  }
  await adminUpdateMember(targetUid, { role: "member" });
}

export async function deleteMemberAccount(targetUid: string): Promise<void> {
  const path = `users/${targetUid}`;
  try {
    await deleteDoc(doc(db, "users", targetUid));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ============================================================================
// ADMIN CMS: BEAUTY PRESETS
// ============================================================================

function mapPreset(id: string, d: Record<string, unknown>): CmsPreset {
  return {
    id,
    name: String(d.name ?? ""),
    subtitle: String(d.subtitle ?? ""),
    swatchStart: String(d.swatchStart ?? "#f43f5e"),
    swatchEnd: String(d.swatchEnd ?? "#f59e0b"),
    filterId: String(d.filterId ?? "seoul_dew"),
    skinSmooth: clampNum(Number(d.skinSmooth ?? 45), 0, 100),
    skinBright: clampNum(Number(d.skinBright ?? 20), 0, 100),
    rosyGlow: clampNum(Number(d.rosyGlow ?? 15), 0, 100),
    bloom: clampNum(Number(d.bloom ?? 14), 0, 100),
    published: Boolean(d.published),
    authorUid: String(d.authorUid ?? ""),
    createdAt: (d.createdAt as Timestamp) ?? null,
    updatedAt: (d.updatedAt as Timestamp) ?? null,
  };
}

export async function listPublishedCmsPresets(): Promise<CmsPreset[]> {
  try {
    const q = query(
      collection(db, "cms_presets"),
      where("published", "==", true),
      limit(20)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapPreset(d.id, d.data()));
  } catch {
    return [];
  }
}

export async function listAllCmsPresets(): Promise<CmsPreset[]> {
  const path = "cms_presets";
  try {
    const snap = await getDocs(query(collection(db, "cms_presets"), limit(40)));
    return snap.docs
      .map((d) => mapPreset(d.id, d.data()))
      .sort((a, b) => (b.updatedAt?.toMillis() ?? 0) - (a.updatedAt?.toMillis() ?? 0));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createCmsPreset(
  authorUid: string,
  input: Omit<CmsPreset, "id" | "authorUid" | "createdAt" | "updatedAt">
): Promise<string> {
  const id = makeDocId("preset");
  const path = `cms_presets/${id}`;
  try {
    await setDoc(doc(db, "cms_presets", id), {
      id,
      name: input.name.trim().slice(0, 48),
      subtitle: input.subtitle.trim().slice(0, 120),
      swatchStart: sanitizeHex(input.swatchStart, "#f43f5e"),
      swatchEnd: sanitizeHex(input.swatchEnd, "#fb923c"),
      filterId: input.filterId.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 40) || "seoul_dew",
      skinSmooth: clampNum(input.skinSmooth, 0, 100),
      skinBright: clampNum(input.skinBright, 0, 100),
      rosyGlow: clampNum(input.rosyGlow, 0, 100),
      bloom: clampNum(input.bloom, 0, 100),
      published: Boolean(input.published),
      authorUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateCmsPreset(
  id: string,
  patch: Partial<
    Pick<
      CmsPreset,
      | "name"
      | "subtitle"
      | "swatchStart"
      | "swatchEnd"
      | "filterId"
      | "skinSmooth"
      | "skinBright"
      | "rosyGlow"
      | "bloom"
      | "published"
    >
  >
): Promise<void> {
  const path = `cms_presets/${id}`;
  try {
    const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (patch.name !== undefined) payload.name = patch.name.trim().slice(0, 48);
    if (patch.subtitle !== undefined) payload.subtitle = patch.subtitle.trim().slice(0, 120);
    if (patch.swatchStart !== undefined) payload.swatchStart = sanitizeHex(patch.swatchStart, "#f43f5e");
    if (patch.swatchEnd !== undefined) payload.swatchEnd = sanitizeHex(patch.swatchEnd, "#fb923c");
    if (patch.filterId !== undefined) payload.filterId = patch.filterId.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 40);
    if (patch.skinSmooth !== undefined) payload.skinSmooth = clampNum(patch.skinSmooth, 0, 100);
    if (patch.skinBright !== undefined) payload.skinBright = clampNum(patch.skinBright, 0, 100);
    if (patch.rosyGlow !== undefined) payload.rosyGlow = clampNum(patch.rosyGlow, 0, 100);
    if (patch.bloom !== undefined) payload.bloom = clampNum(patch.bloom, 0, 100);
    if (patch.published !== undefined) payload.published = Boolean(patch.published);
    await updateDoc(doc(db, "cms_presets", id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteCmsPreset(id: string): Promise<void> {
  const path = `cms_presets/${id}`;
  try {
    await deleteDoc(doc(db, "cms_presets", id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ============================================================================
// ADMIN CMS: CURATED QUOTES
// ============================================================================

function mapQuote(id: string, d: Record<string, unknown>): CmsQuote {
  return {
    id,
    text: String(d.text ?? ""),
    author: String(d.author ?? ""),
    tag: String(d.tag ?? "Chữa lành"),
    published: Boolean(d.published),
    authorUid: String(d.authorUid ?? ""),
    createdAt: (d.createdAt as Timestamp) ?? null,
    updatedAt: (d.updatedAt as Timestamp) ?? null,
  };
}

export async function listPublishedCmsQuotes(): Promise<CmsQuote[]> {
  try {
    const q = query(
      collection(db, "cms_quotes"),
      where("published", "==", true),
      limit(20)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapQuote(d.id, d.data()));
  } catch {
    return [];
  }
}

export async function listAllCmsQuotes(): Promise<CmsQuote[]> {
  const path = "cms_quotes";
  try {
    const snap = await getDocs(query(collection(db, "cms_quotes"), limit(40)));
    return snap.docs
      .map((d) => mapQuote(d.id, d.data()))
      .sort((a, b) => (b.updatedAt?.toMillis() ?? 0) - (a.updatedAt?.toMillis() ?? 0));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createCmsQuote(
  authorUid: string,
  input: Omit<CmsQuote, "id" | "authorUid" | "createdAt" | "updatedAt">
): Promise<string> {
  const id = makeDocId("quote");
  const path = `cms_quotes/${id}`;
  try {
    await setDoc(doc(db, "cms_quotes", id), {
      id,
      text: input.text.trim().slice(0, 220),
      author: input.author.trim().slice(0, 60) || "LumaSnap",
      tag: input.tag.trim().slice(0, 32) || "Chữa lành",
      published: Boolean(input.published),
      authorUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateCmsQuote(
  id: string,
  patch: Partial<Pick<CmsQuote, "text" | "author" | "tag" | "published">>
): Promise<void> {
  const path = `cms_quotes/${id}`;
  try {
    const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (patch.text !== undefined) payload.text = patch.text.trim().slice(0, 220);
    if (patch.author !== undefined) payload.author = patch.author.trim().slice(0, 60);
    if (patch.tag !== undefined) payload.tag = patch.tag.trim().slice(0, 32);
    if (patch.published !== undefined) payload.published = Boolean(patch.published);
    await updateDoc(doc(db, "cms_quotes", id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteCmsQuote(id: string): Promise<void> {
  const path = `cms_quotes/${id}`;
  try {
    await deleteDoc(doc(db, "cms_quotes", id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ============================================================================
// ADMIN CMS: STUDIO ANNOUNCEMENTS
// ============================================================================

function mapAnnouncement(id: string, d: Record<string, unknown>): CmsAnnouncement {
  return {
    id,
    title: String(d.title ?? ""),
    message: String(d.message ?? ""),
    published: Boolean(d.published),
    authorUid: String(d.authorUid ?? ""),
    createdAt: (d.createdAt as Timestamp) ?? null,
    updatedAt: (d.updatedAt as Timestamp) ?? null,
  };
}

export async function listPublishedAnnouncements(): Promise<CmsAnnouncement[]> {
  try {
    const q = query(
      collection(db, "cms_announcements"),
      where("published", "==", true),
      limit(5)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapAnnouncement(d.id, d.data()));
  } catch {
    return [];
  }
}

export async function listAllAnnouncements(): Promise<CmsAnnouncement[]> {
  const path = "cms_announcements";
  try {
    const snap = await getDocs(query(collection(db, "cms_announcements"), limit(20)));
    return snap.docs
      .map((d) => mapAnnouncement(d.id, d.data()))
      .sort((a, b) => (b.updatedAt?.toMillis() ?? 0) - (a.updatedAt?.toMillis() ?? 0));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createCmsAnnouncement(
  authorUid: string,
  input: Omit<CmsAnnouncement, "id" | "authorUid" | "createdAt" | "updatedAt">
): Promise<string> {
  const id = makeDocId("notice");
  const path = `cms_announcements/${id}`;
  try {
    await setDoc(doc(db, "cms_announcements", id), {
      id,
      title: input.title.trim().slice(0, 80),
      message: input.message.trim().slice(0, 200),
      published: Boolean(input.published),
      authorUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateCmsAnnouncement(
  id: string,
  patch: Partial<Pick<CmsAnnouncement, "title" | "message" | "published">>
): Promise<void> {
  const path = `cms_announcements/${id}`;
  try {
    const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (patch.title !== undefined) payload.title = patch.title.trim().slice(0, 80);
    if (patch.message !== undefined) payload.message = patch.message.trim().slice(0, 200);
    if (patch.published !== undefined) payload.published = Boolean(patch.published);
    await updateDoc(doc(db, "cms_announcements", id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteCmsAnnouncement(id: string): Promise<void> {
  const path = `cms_announcements/${id}`;
  try {
    await deleteDoc(doc(db, "cms_announcements", id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
