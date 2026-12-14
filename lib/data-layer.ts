import { isSupabaseConfigured, createClient } from './supabase/client';
import {
  INITIAL_PROFILE,
  DEMO_PROFILES,
  DEFAULT_BADGES,
  INITIAL_DAILY_TARGETS,
  INITIAL_GOALS,
  INITIAL_MEALS,
  RX_SUGGESTIONS,
  NEXT_MEAL_OPTIONS,
  type Profile,
  type DailyTargets,
  type Goal,
  type Meal,
  type RxSuggestion,
  type NextMealOption,
  type FoodComponent,
  type LinkedDoctor,
  type LinkDoctorError,
  type ChatMessage,
  type MyChat,
} from './mock-data';
import { scheduleIntakeReminder, cancelIntakeReminder } from './notifications';
import {
  extractNutrientMap,
  scaleNutrientMap,
  sumNutrientMaps,
  resolveNutrientLimits,
  GUIDELINE_LIMITS,
  TRACKED_NUTRIENTS,
  type NutrientLimit,
  type UserPlan,
} from './nutrition/nutrients';

export interface StreakInfo {
  currentStreak: number;
  bestStreak: number;
  isLoggedToday: boolean;
  streakStatus: 'active' | 'at_risk' | 'frozen';
  weekDays: {
    dayName: string;
    dayLabel: string;
    dateKey: string;
    isLogged: boolean;
    isToday: boolean;
  }[];
}

const STORAGE_KEYS = {
  MEALS: 'plate_pal_meals',
  GOALS: 'plate_pal_goals',
  PROFILE: 'plate_pal_profile',
  TARGETS: 'plate_pal_targets',
};

// Helper to access localStorage safely in SSR
function getStored<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const item = localStorage.getItem(key);
    return item ? JSON.parse(item) : fallback;
  } catch {
    return fallback;
  }
}

function setStored<T>(key: string, value: T): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore quota errors
  }
}

function removeStored(key: string): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(key);
  } catch {
    // ignore storage errors
  }
}

/** Returns the Supabase client and signed-in user, or null in guest/demo mode. */
async function getCloudSession() {
  if (!isSupabaseConfigured()) return null;
  const supabase = createClient();
  if (!supabase) return null;
  const { data: { user } } = await supabase.auth.getUser();
  return user ? { supabase, user } : null;
}

/** Badges for a brand-new cloud account: all locked. */
const LOCKED_BADGES = DEFAULT_BADGES.map((b) => ({ ...b, unlocked: false, date_unlocked: undefined }));

const toInt = (n: number | undefined | null) => (n === undefined || n === null ? null : Math.round(n));

/** Converts a Meal into the columns of the Supabase `meals` table. */
function mealToRow(meal: Meal) {
  return {
    title: meal.title,
    meal_type: meal.meal_type,
    image_url: meal.image_url,
    portion_score: meal.portion_score,
    calories: toInt(meal.calories) ?? 0,
    sodium_mg: toInt(meal.sodium_mg) ?? 0,
    carbs_g: toInt(meal.carbs_g) ?? 0,
    protein_g: toInt(meal.protein_g) ?? 0,
    friendly_note: meal.friendly_note,
    logged_at: meal.logged_at,
    status: meal.status ?? null,
    intake_confirmed_at: meal.intake_confirmed_at ?? null,
    reminder_scheduled_at: meal.reminder_scheduled_at ?? null,
    components: meal.components ?? null,
    estimated_calories: toInt(meal.estimated_calories),
    estimated_sodium_mg: toInt(meal.estimated_sodium_mg),
    estimated_carbs_g: toInt(meal.estimated_carbs_g),
    estimated_protein_g: toInt(meal.estimated_protein_g),
    nutrients: meal.nutrients ?? null,
    estimated_nutrients: meal.estimated_nutrients ?? null,
    plate: meal.plate ?? null,
  };
}

/** Converts a row of the Supabase `meals` table into a Meal. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function rowToMeal(m: any): Meal {
  return {
    id: m.id,
    title: m.title,
    meal_type: m.meal_type,
    image_url: m.image_url ?? '',
    portion_score: Number(m.portion_score),
    calories: m.calories,
    sodium_mg: m.sodium_mg,
    carbs_g: m.carbs_g,
    protein_g: m.protein_g,
    friendly_note: m.friendly_note ?? '',
    logged_at: m.logged_at,
    time_label: new Date(m.logged_at).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    }),
    status: m.status ?? undefined,
    intake_confirmed_at: m.intake_confirmed_at ?? undefined,
    reminder_scheduled_at: m.reminder_scheduled_at ?? undefined,
    components: m.components ?? undefined,
    estimated_calories: m.estimated_calories ?? undefined,
    estimated_sodium_mg: m.estimated_sodium_mg ?? undefined,
    estimated_carbs_g: m.estimated_carbs_g ?? undefined,
    estimated_protein_g: m.estimated_protein_g ?? undefined,
    nutrients: m.nutrients ?? undefined,
    estimated_nutrients: m.estimated_nutrients ?? undefined,
    plate: m.plate ?? undefined,
  };
}

/** Profile columns the app may save (plan / role / doctor_code are admin-only). */
const USER_EDITABLE_PROFILE_FIELDS = [
  'display_name',
  'avatar_url',
  'avatar_mascot',
  'streak_count',
  'best_streak',
  'streak_freezes',
  'xp',
  'level',
  'level_name',
  'league',
  'badges',
  'tracked_nutrients',
] as const satisfies readonly (keyof Profile)[];

const LEVEL_NAMES = [
  'Beginner Eater',
  'Healthy Explorer',
  'Portion Pro',
  'Plate Master',
  'Nutrition Wizard',
  'Diamond Champion',
];

/** Level and level name earned from XP (250 XP per level). */
export function levelFromXp(xp: number): { level: number; level_name: string } {
  const level = Math.floor(Math.max(0, xp) / 250) + 1;
  return { level, level_name: LEVEL_NAMES[Math.min(level - 1, LEVEL_NAMES.length - 1)] };
}

/** Converts a row of the Supabase `profiles` table into a Profile (defaults are for a brand-new account). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function rowToProfile(data: any, fallbackEmail?: string): Profile {
  return {
    id: data.id,
    email: data.email ?? fallbackEmail ?? '',
    display_name: data.display_name ?? 'Plate Pal Friend',
    avatar_url: data.avatar_url ?? INITIAL_PROFILE.avatar_url,
    avatar_mascot: data.avatar_mascot ?? 'happy',
    streak_count: data.streak_count ?? 0,
    best_streak: data.best_streak ?? 0,
    streak_freezes: data.streak_freezes ?? 0,
    xp: data.xp ?? 0,
    // Always from XP, so an old saved level (e.g. demo values) can't disagree with it
    ...levelFromXp(data.xp ?? 0),
    league: data.league ?? 'Bronze',
    joined_date: data.created_at
      ? new Date(data.created_at).toLocaleDateString('en-US', { month: 'short', year: 'numeric' })
      : '',
    badges: Array.isArray(data.badges) && data.badges.length > 0 ? data.badges : LOCKED_BADGES,
    tracked_nutrients: Array.isArray(data.tracked_nutrients) ? data.tracked_nutrients : undefined,
    plan: data.plan === 'subscription' ? 'subscription' : 'free',
    role: data.role === 'doctor' ? 'doctor' : 'patient',
    doctor_code: data.doctor_code ?? undefined,
    requested_plan: data.requested_plan ?? undefined,
    // If the database has no onboarded_at column yet, the field is missing and nobody is asked.
    needs_setup: data.onboarded_at === null && data.role !== 'doctor',
  };
}

/** A doctor's linked patient. `profile` is null while access is paused (patient not on subscription). */
export interface PatientSummary {
  id: string;
  linkedAt: string;
  profile: Profile | null;
  limits: Record<string, NutrientLimit>;
  /** Confirmed intake today, summed across meals */
  todayTotals: Record<string, number>;
  lastMealAt: string | null;
}

// Meal photos live in a private storage bucket. The meal stores a reference like
// "storage:meal-images/<user id>/<file>", and the app swaps it for a short-lived signed link.
const MEAL_IMAGE_BUCKET = 'meal-images';
const MEAL_IMAGE_PREFIX = `storage:${MEAL_IMAGE_BUCKET}/`;
const SIGNED_URL_SECONDS = 60 * 60;
const signedUrlCache = new Map<string, { url: string; expiresAt: number }>();

/** Returns the storage path of a private meal photo, or null for ordinary image URLs. */
function getMealImagePath(imageUrl: string): string | null {
  if (imageUrl.startsWith(MEAL_IMAGE_PREFIX)) {
    return imageUrl.slice(MEAL_IMAGE_PREFIX.length);
  }
  // Meals saved before photos became private stored a public URL; convert those too.
  const match = imageUrl.match(/\/storage\/v1\/object\/(?:public|sign)\/meal-images\/([^?]+)/);
  return match ? decodeURIComponent(match[1]) : null;
}

export const DataLayer = {
  isLive(): boolean {
    return isSupabaseConfigured();
  },

  /**
   * Whether this user may run an AI meal scan: always in local demo mode (no Supabase),
   * otherwise only when signed in. The server enforces the same rule in analyzeMeal.
   */
  async canScanMeals(): Promise<boolean> {
    if (!this.isLive()) return true;
    return (await getCloudSession()) !== null;
  },

  /**
   * Where a visitor must go before using the app: 'login' when signed out, 'welcome' when a
   * new patient has not finished setup, or null when they may continue.
   */
  async getEntryStep(): Promise<'login' | 'welcome' | null> {
    if (!this.isLive()) return null;
    if (!(await getCloudSession())) return 'login';
    return (await this.getProfile()).needs_setup ? 'welcome' : null;
  },

  /** Saves the setup answers and marks setup as finished. True when saved. */
  async completeSetup(answers: {
    displayName: string;
    trackedNutrients: string[];
    requestedPlan: UserPlan;
  }): Promise<boolean> {
    const cloud = await getCloudSession();
    if (!cloud) return false;
    const now = new Date().toISOString();
    const { data, error } = await cloud.supabase
      .from('profiles')
      .update({
        display_name: answers.displayName,
        tracked_nutrients: answers.trackedNutrients,
        requested_plan: answers.requestedPlan,
        onboarded_at: now,
        updated_at: now,
      })
      .eq('id', cloud.user.id)
      .select('id');
    if (error || !data?.length) {
      console.error('Could not save setup:', error?.message ?? 'profile not found');
      return false;
    }
    window.dispatchEvent(new CustomEvent('plate_pal_profile_update'));
    return true;
  },

  async getProfile(): Promise<Profile> {
    const cloud = await getCloudSession();
    if (cloud) {
      const { supabase, user } = cloud;
      const { data } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', user.id)
        .single();
      if (data) {
        return rowToProfile(data, user.email);
      }
      // Signed in but the profile could not be read: show a blank new-account profile,
      // never the demo profile (its numbers must not end up in a real account).
      return rowToProfile({ id: user.id }, user.email);
    }
    // Signed out of the real app: a blank profile, never the demo person
    if (this.isLive()) return rowToProfile({ id: '' });
    const stored = getStored<Profile>(STORAGE_KEYS.PROFILE, INITIAL_PROFILE);
    return {
      ...INITIAL_PROFILE,
      ...stored,
      badges: stored.badges && stored.badges.length > 0 ? stored.badges : INITIAL_PROFILE.badges,
    };
  },

  /**
   * The daily amount for every nutrient, for the current user.
   * Free plan / guests: general guideline. Subscription: doctor-set amounts win where they exist.
   */
  async getNutrientLimits(): Promise<Record<string, NutrientLimit>> {
    const cloud = await getCloudSession();
    if (!cloud) return GUIDELINE_LIMITS;

    const profile = await this.getProfile();
    const plan: UserPlan = profile.plan === 'subscription' ? 'subscription' : 'free';
    if (plan === 'free') return GUIDELINE_LIMITS;

    const { data, error } = await cloud.supabase
      .from('nutrient_limits')
      .select('nutrient_key, amount')
      .eq('user_id', cloud.user.id);
    if (error) {
      console.error('Could not load your nutrient limits:', error.message);
      return GUIDELINE_LIMITS;
    }
    const doctorAmounts: Record<string, number> = {};
    for (const row of data ?? []) {
      doctorAmounts[row.nutrient_key] = Number(row.amount);
    }
    return resolveNutrientLimits(plan, doctorAmounts);
  },

  // ---------------------------------------------------------------------------
  // Doctor side (read-only). The database only returns linked patients who are
  // on the subscription plan, so these never expose anyone else's data.
  // ---------------------------------------------------------------------------

  /** The signed-in doctor's linked patients, with today's totals and last meal. */
  async getMyPatients(): Promise<PatientSummary[]> {
    const cloud = await getCloudSession();
    if (!cloud) return [];
    const { data: links, error } = await cloud.supabase
      .from('doctor_patients')
      .select('patient_id, linked_at')
      .eq('doctor_id', cloud.user.id)
      .order('linked_at', { ascending: false });
    if (error || !links || links.length === 0) {
      if (error) console.error('Could not load your patients:', error.message);
      return [];
    }
    const ids = links.map((l) => l.patient_id as string);

    const [profilesRes, limitsRes, mealsRes] = await Promise.all([
      cloud.supabase.from('profiles').select('*').in('id', ids),
      cloud.supabase.from('nutrient_limits').select('user_id, nutrient_key, amount').in('user_id', ids),
      // Recent meals of all patients in one request (enough for "last meal" and "today")
      cloud.supabase
        .from('meals')
        .select('*')
        .in('user_id', ids)
        .order('logged_at', { ascending: false })
        .limit(500),
    ]);

    const profiles = new Map<string, Profile>();
    for (const row of profilesRes.data ?? []) profiles.set(row.id, rowToProfile(row));

    const today = new Date();
    return links.map((link) => {
      const id = link.patient_id as string;
      const profile = profiles.get(id) ?? null;
      const amounts: Record<string, number> = {};
      for (const row of limitsRes.data ?? []) {
        if (row.user_id === id) amounts[row.nutrient_key] = Number(row.amount);
      }
      const meals = (mealsRes.data ?? []).filter((m) => m.user_id === id).map(rowToMeal);
      const todayConfirmed = this.filterMealsByDate(meals, today).filter((m) => m.status !== 'pending_intake');
      return {
        id,
        linkedAt: link.linked_at as string,
        profile,
        limits: resolveNutrientLimits(profile?.plan === 'subscription' ? 'subscription' : 'free', amounts),
        todayTotals: sumNutrientMaps(todayConfirmed),
        lastMealAt: meals[0]?.logged_at ?? null,
      };
    });
  },

  /** One linked patient's profile, or null when the doctor has no access. */
  async getPatientProfile(patientId: string): Promise<Profile | null> {
    const cloud = await getCloudSession();
    if (!cloud) return null;
    const { data } = await cloud.supabase.from('profiles').select('*').eq('id', patientId).maybeSingle();
    return data ? rowToProfile(data) : null;
  },

  /** All meals of one linked patient, newest first. */
  async getPatientMeals(patientId: string): Promise<Meal[]> {
    const cloud = await getCloudSession();
    if (!cloud) return [];
    const { data, error } = await cloud.supabase
      .from('meals')
      .select('*')
      .eq('user_id', patientId)
      .order('logged_at', { ascending: false });
    if (error) {
      console.error('Could not load patient meals:', error.message);
      return [];
    }
    return (data ?? []).map(rowToMeal);
  },

  /** One linked patient's daily limits (their plan + any doctor-set amounts). */
  async getPatientLimits(patient: Profile): Promise<Record<string, NutrientLimit>> {
    const cloud = await getCloudSession();
    if (!cloud) return GUIDELINE_LIMITS;
    const { data } = await cloud.supabase
      .from('nutrient_limits')
      .select('nutrient_key, amount')
      .eq('user_id', patient.id);
    const amounts: Record<string, number> = {};
    for (const row of data ?? []) amounts[row.nutrient_key] = Number(row.amount);
    return resolveNutrientLimits(patient.plan === 'subscription' ? 'subscription' : 'free', amounts);
  },

  /**
   * Doctor saves a linked patient's limits. `changes` maps nutrient key to the new daily
   * amount, or to null to go back to the guideline. The database only accepts this for the
   * doctor's own linked, subscribed patients and records who changed it and when.
   */
  async setPatientLimits(
    patientId: string,
    changes: Record<string, number | null>
  ): Promise<{ ok: boolean; error?: string }> {
    const cloud = await getCloudSession();
    if (!cloud) return { ok: false, error: 'not_signed_in' };

    const known = new Set(TRACKED_NUTRIENTS.filter((d) => d.dailyGuide).map((d) => d.key));
    const upserts: { user_id: string; nutrient_key: string; amount: number }[] = [];
    const resets: string[] = [];
    for (const [key, amount] of Object.entries(changes)) {
      if (!known.has(key)) continue;
      if (amount === null) resets.push(key);
      else if (Number.isFinite(amount) && amount > 0) upserts.push({ user_id: patientId, nutrient_key: key, amount });
    }

    if (upserts.length > 0) {
      const { error } = await cloud.supabase
        .from('nutrient_limits')
        .upsert(upserts, { onConflict: 'user_id,nutrient_key' });
      if (error) {
        console.error('Could not save patient limits:', error.message);
        return { ok: false, error: error.message };
      }
    }
    if (resets.length > 0) {
      const { error } = await cloud.supabase
        .from('nutrient_limits')
        .delete()
        .eq('user_id', patientId)
        .in('nutrient_key', resets);
      if (error) {
        console.error('Could not reset patient limits:', error.message);
        return { ok: false, error: error.message };
      }
    }
    return { ok: true };
  },

  /** True when a user is signed in to a cloud account (doctor linking needs one). */
  async isSignedIn(): Promise<boolean> {
    return (await getCloudSession()) !== null;
  },

  // ---------------------------------------------------------------------------
  // Doctor <-> patient chat. The database decides who may read or send; see
  // supabase/schema.sql.
  // ---------------------------------------------------------------------------

  /** The signed-in user's id, or null for guests. */
  async getMyUserId(): Promise<string | null> {
    const cloud = await getCloudSession();
    return cloud?.user.id ?? null;
  },

  /** For a patient: who they chat with (their current doctor), or null if not linked. */
  async getMyChat(): Promise<MyChat | null> {
    const cloud = await getCloudSession();
    if (!cloud) return null;
    const [{ data: link }, doctor] = await Promise.all([
      cloud.supabase.from('doctor_patients').select('doctor_id').eq('patient_id', cloud.user.id).maybeSingle(),
      this.getMyDoctor(),
    ]);
    if (!link?.doctor_id) return null;
    return { myId: cloud.user.id, doctorId: link.doctor_id as string, doctorName: doctor?.name ?? '' };
  },

  /** The latest messages (up to 500) between this patient and this doctor, oldest first. */
  async getChatMessages(patientId: string, doctorId: string): Promise<ChatMessage[]> {
    const cloud = await getCloudSession();
    if (!cloud) return [];
    const { data, error } = await cloud.supabase
      .from('chat_messages')
      .select('*')
      .eq('patient_id', patientId)
      .eq('doctor_id', doctorId)
      .order('created_at', { ascending: false })
      .limit(500);
    if (error) {
      console.error('Could not load messages:', error.message);
      return [];
    }
    return ((data ?? []) as ChatMessage[]).reverse();
  },

  /** Sends a message in a patient's chat (a patient passes their own id). */
  async sendChatMessage(patientId: string, body: string): Promise<ChatMessage | null> {
    const cloud = await getCloudSession();
    if (!cloud) return null;
    const { data, error } = await cloud.supabase.rpc('send_chat_message', { p_patient: patientId, p_body: body });
    if (error) {
      console.error('Could not send message:', error.message);
      return null;
    }
    return (Array.isArray(data) ? data[0] : data) as ChatMessage;
  },

  /** Marks the other side's messages in this chat as read, and tells the badges to refresh. */
  async markChatRead(patientId: string): Promise<void> {
    const cloud = await getCloudSession();
    if (!cloud) return;
    const { data, error } = await cloud.supabase.rpc('mark_chat_read', { p_patient: patientId });
    if (error) {
      console.error('Could not mark messages as read:', error.message);
      return;
    }
    if (typeof data === 'number' && data > 0 && typeof window !== 'undefined') {
      window.dispatchEvent(new Event('plate_pal_chat_read'));
    }
  },

  /** The pinned note at the top of this chat ('' when nothing is pinned). */
  async getChatPin(patientId: string, doctorId: string): Promise<string> {
    const cloud = await getCloudSession();
    if (!cloud) return '';
    const { data, error } = await cloud.supabase
      .from('chat_pins')
      .select('note')
      .eq('patient_id', patientId)
      .eq('doctor_id', doctorId)
      .maybeSingle();
    if (error) {
      console.error('Could not load pinned note:', error.message);
      return '';
    }
    return (data?.note as string | undefined) ?? '';
  },

  /** Doctor only: sets the pinned note ('' removes it). True when saved. */
  async setChatPin(patientId: string, note: string): Promise<boolean> {
    const cloud = await getCloudSession();
    if (!cloud) return false;
    const { error } = await cloud.supabase.rpc('set_chat_pin', { p_patient: patientId, p_note: note });
    if (error) {
      console.error('Could not save pinned note:', error.message);
      return false;
    }
    return true;
  },

  /**
   * Live updates for one chat: `onMessage` for every new or changed message (e.g. when
   * it is read), `onPin` when the pinned note changes. Returns a function that stops listening.
   */
  subscribeToChat(
    patientId: string,
    doctorId: string,
    handlers: { onMessage: (message: ChatMessage) => void; onPin?: (note: string) => void }
  ): () => void {
    if (!isSupabaseConfigured()) return () => { };
    const supabase = createClient();
    if (!supabase) return () => { };
    const channel = supabase
      .channel(`chat-${patientId}-${doctorId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'chat_messages', filter: `patient_id=eq.${patientId}` },
        (payload) => {
          const row = payload.new as ChatMessage | undefined;
          if (row?.id && row.doctor_id === doctorId) handlers.onMessage(row);
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'chat_pins', filter: `patient_id=eq.${patientId}` },
        (payload) => {
          const row = payload.new as { doctor_id?: string; note?: string } | undefined;
          if (row?.doctor_id === doctorId) handlers.onPin?.(row.note ?? '');
        }
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  },

  /** For a patient: how many messages from their current doctor are unread. */
  async getUnreadChatCount(): Promise<number> {
    const chat = await this.getMyChat();
    if (!chat) return 0;
    const cloud = await getCloudSession();
    if (!cloud) return 0;
    const { count, error } = await cloud.supabase
      .from('chat_messages')
      .select('id', { count: 'exact', head: true })
      .eq('patient_id', chat.myId)
      .eq('doctor_id', chat.doctorId)
      .neq('sender_id', chat.myId)
      .is('read_at', null);
    if (error) return 0;
    return count ?? 0;
  },

  /** For a doctor: unread messages per patient id. */
  async getUnreadChatByPatient(): Promise<Record<string, number>> {
    const cloud = await getCloudSession();
    if (!cloud) return {};
    const { data, error } = await cloud.supabase
      .from('chat_messages')
      .select('patient_id')
      .eq('doctor_id', cloud.user.id)
      .neq('sender_id', cloud.user.id)
      .is('read_at', null);
    if (error) return {};
    const counts: Record<string, number> = {};
    for (const row of data ?? []) counts[row.patient_id] = (counts[row.patient_id] ?? 0) + 1;
    return counts;
  },

  /** The doctor this patient is linked to, or null. */
  async getMyDoctor(): Promise<LinkedDoctor | null> {
    const cloud = await getCloudSession();
    if (!cloud) return null;
    const { data, error } = await cloud.supabase.rpc('my_doctor');
    if (error) {
      console.error('Could not load your doctor:', error.message);
      return null;
    }
    const row = Array.isArray(data) ? data[0] : null;
    return row ? { name: row.doctor_name ?? '', linkedAt: row.linked_at } : null;
  },

  /** Looks up a doctor's name from their code (shown before the patient confirms). */
  async previewDoctor(code: string): Promise<string | null> {
    const cloud = await getCloudSession();
    if (!cloud || !code.trim()) return null;
    const { data, error } = await cloud.supabase.rpc('preview_doctor', { code: code.trim() });
    if (error) {
      console.error('Could not look up doctor code:', error.message);
      return null;
    }
    return typeof data === 'string' && data ? data : null;
  },

  /** Links the signed-in patient to the doctor with this code (replaces any previous doctor). */
  async linkDoctor(code: string): Promise<{ doctorName: string } | { error: LinkDoctorError }> {
    const cloud = await getCloudSession();
    if (!cloud) return { error: 'not_signed_in' };
    const { data, error } = await cloud.supabase.rpc('link_doctor', { code: code.trim() });
    if (error) {
      const known: LinkDoctorError[] = ['not_signed_in', 'subscription_required', 'doctor_not_found', 'cannot_link_self'];
      return { error: known.find((k) => error.message.includes(k)) ?? 'unknown' };
    }
    return { doctorName: typeof data === 'string' ? data : '' };
  },

  /** Disconnects the patient from their doctor; the doctor loses access immediately. */
  async unlinkDoctor(): Promise<boolean> {
    const cloud = await getCloudSession();
    if (!cloud) return false;
    const { error } = await cloud.supabase.from('doctor_patients').delete().eq('patient_id', cloud.user.id);
    if (error) {
      console.error('Could not disconnect your doctor:', error.message);
      return false;
    }
    return true;
  },

  async getGoals(): Promise<Goal[]> {
    if (this.isLive()) {
      const supabase = createClient();
      if (supabase) {
        const { data } = await supabase.from('goals').select('*');
        if (data && data.length > 0) {
          return data.map((g: any) => ({
            id: g.id,
            goal_key: g.goal_key,
            label: g.label,
            description: g.description ?? '',
            is_active: g.is_active,
            tag: g.goal_key.replace('_', ' ').toUpperCase(),
          }));
        }
      }
    }
    return getStored<Goal[]>(STORAGE_KEYS.GOALS, INITIAL_GOALS);
  },

  async toggleGoal(goalId: string): Promise<Goal[]> {
    const currentGoals = await this.getGoals();
    const updated = currentGoals.map((g) =>
      g.id === goalId ? { ...g, is_active: !g.is_active } : g
    );

    if (this.isLive()) {
      const supabase = createClient();
      const target = updated.find((g) => g.id === goalId);
      if (supabase && target) {
        await supabase
          .from('goals')
          .update({ is_active: target.is_active })
          .eq('id', goalId);
      }
    }

    setStored(STORAGE_KEYS.GOALS, updated);
    return updated;
  },

  async getDailyTargets(): Promise<DailyTargets> {
    if (this.isLive()) {
      const supabase = createClient();
      if (supabase) {
        const { data } = await supabase
          .from('daily_targets')
          .select('*')
          .limit(1)
          .maybeSingle();
        if (data) {
          return {
            calorie_target: data.calorie_target,
            sodium_limit_mg: data.sodium_limit_mg,
            carbs_limit_g: data.carbs_limit_g,
            protein_target_g: data.protein_target_g,
            water_target_ml: data.water_target_ml,
          };
        }
      }
    }
    return getStored<DailyTargets>(STORAGE_KEYS.TARGETS, INITIAL_DAILY_TARGETS);
  },

  async getMeals(): Promise<Meal[]> {
    const cloud = await getCloudSession();
    if (cloud) {
      // Signed-in users only ever see their own cloud meals, even when there are none yet.
      // Filter by owner: doctors can also read their patients' meals, which must not mix in here.
      const { data, error } = await cloud.supabase
        .from('meals')
        .select('*')
        .eq('user_id', cloud.user.id)
        .order('logged_at', { ascending: false });
      if (error) {
        console.error('Could not load meals:', error.message);
        return [];
      }
      return (data ?? []).map(rowToMeal);
    }
    // Signed out of the real app: no demo meals
    if (this.isLive()) return [];
    return getStored<Meal[]>(STORAGE_KEYS.MEALS, INITIAL_MEALS);
  },

  /** Saves a meal. Returns null when it could not be saved (no XP or reminder is given then). */
  async logMeal(
    meal: Omit<Meal, 'id' | 'logged_at' | 'time_label'> & {
      logged_at?: string;
      time_label?: string;
    }
  ): Promise<Meal | null> {
    const timestamp = meal.logged_at || new Date().toISOString();
    const timeLabel =
      meal.time_label ||
      new Date(timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    const status = meal.status || 'pending_intake';
    const estimated_calories = meal.estimated_calories ?? meal.calories;
    const estimated_sodium_mg = meal.estimated_sodium_mg ?? meal.sodium_mg;
    const estimated_carbs_g = meal.estimated_carbs_g ?? meal.carbs_g;
    const estimated_protein_g = meal.estimated_protein_g ?? meal.protein_g;
    const nutrients = extractNutrientMap(meal);
    const estimated_nutrients = meal.estimated_nutrients ?? nutrients;

    const newMeal: Meal = {
      ...meal,
      id: `m-${Date.now()}`,
      logged_at: timestamp,
      time_label: timeLabel,
      status,
      reminder_scheduled_at: meal.reminder_scheduled_at || timestamp,
      estimated_calories,
      estimated_sodium_mg,
      estimated_carbs_g,
      estimated_protein_g,
      nutrients,
      estimated_nutrients,
    };

    const cloud = await getCloudSession();
    // Offline or signed out of the real app: a meal kept only in this browser would never be shown
    if (!cloud && this.isLive()) {
      console.error('Could not save meal: no connection to your account.');
      return null;
    }
    const currentMeals = await this.getMeals();

    if (cloud) {
      const { data, error } = await cloud.supabase
        .from('meals')
        .insert({ user_id: cloud.user.id, ...mealToRow(newMeal) })
        .select()
        .single();
      if (error || !data) {
        console.error('Could not save meal to your account:', error?.message ?? 'no meal returned');
        return null;
      }
      newMeal.id = data.id;
    }

    // Schedule after the cloud insert so the reminder uses the final meal id.
    if (newMeal.status === 'pending_intake') {
      scheduleIntakeReminder(newMeal.id, newMeal.title, newMeal.logged_at);
    }

    const updatedMeals = [newMeal, ...currentMeals];
    // Signed-in users' meals live in the cloud only, so they never linger on a shared device.
    if (!cloud) {
      setStored(STORAGE_KEYS.MEALS, updatedMeals);
    }

    // Duolingo-style XP and streak reward
    try {
      const currentProfile = await this.getProfile();
      const streakInfo = this.calculateStreak(updatedMeals, currentProfile);
      const xpBonus = newMeal.portion_score >= 9.0 ? 70 : 50;
      const newXp = (currentProfile.xp || 0) + xpBonus;
      const { level: newLevel, level_name: newLevelName } = levelFromXp(newXp);

      const leagueTiers: Profile['league'][] = ['Bronze', 'Silver', 'Gold', 'Emerald', 'Diamond'];
      const leagueIndex = Math.min(Math.floor(newXp / 300), leagueTiers.length - 1);
      const newLeague = leagueTiers[leagueIndex];

      const updatedBadges = currentProfile.badges.map((b) => {
        if (b.id === 'badge-1' && streakInfo.currentStreak >= 5) return { ...b, unlocked: true };
        if (b.id === 'badge-3') return { ...b, unlocked: true };
        if (b.id === 'badge-5' && streakInfo.currentStreak >= 14) return { ...b, unlocked: true };
        return b;
      });

      await this.updateProfile({
        xp: newXp,
        level: newLevel,
        level_name: newLevelName,
        league: newLeague,
        streak_count: streakInfo.currentStreak,
        best_streak: streakInfo.bestStreak,
        badges: updatedBadges,
      });
    } catch {
      // ignore
    }

    return newMeal;
  },

  filterMealsByDate(meals: Meal[], targetDate: Date): Meal[] {
    const y = targetDate.getFullYear();
    const m = String(targetDate.getMonth() + 1).padStart(2, '0');
    const d = String(targetDate.getDate()).padStart(2, '0');
    const targetKey = `${y}-${m}-${d}`;

    return meals.filter((meal) => {
      const mealDate = new Date(meal.logged_at);
      if (isNaN(mealDate.getTime())) return false;
      const my = mealDate.getFullYear();
      const mm = String(mealDate.getMonth() + 1).padStart(2, '0');
      const md = String(mealDate.getDate()).padStart(2, '0');
      return `${my}-${mm}-${md}` === targetKey;
    });
  },

  /**
   * Uploads a meal photo to the signed-in user's private folder.
   * Returns a "storage:" reference to save on the meal (not a public URL), or null in guest mode.
   */
  async uploadMealImage(fileBlob: Blob, fileExt: string): Promise<string | null> {
    const cloud = await getCloudSession();
    if (!cloud) return null;
    const fileName = `${cloud.user.id}/${Date.now()}.${fileExt}`;
    const { error } = await cloud.supabase.storage
      .from(MEAL_IMAGE_BUCKET)
      .upload(fileName, fileBlob, {
        cacheControl: '3600',
        upsert: false,
      });
    if (error) {
      console.error('Could not upload meal photo:', error.message);
      return null;
    }
    return `${MEAL_IMAGE_PREFIX}${fileName}`;
  },

  /**
   * Turns a meal's image_url into something an <img> can show.
   * Private photos get a signed link valid for 1 hour; other URLs are returned unchanged.
   */
  async resolveMealImageUrl(imageUrl: string): Promise<string | null> {
    if (!imageUrl) return null;
    const path = getMealImagePath(imageUrl);
    if (!path) return imageUrl;

    const cached = signedUrlCache.get(path);
    if (cached && cached.expiresAt > Date.now() + 60_000) return cached.url;

    const supabase = createClient();
    if (!supabase) return null;
    const { data, error } = await supabase.storage
      .from(MEAL_IMAGE_BUCKET)
      .createSignedUrl(path, SIGNED_URL_SECONDS);
    if (error || !data?.signedUrl) return null;

    signedUrlCache.set(path, { url: data.signedUrl, expiresAt: Date.now() + SIGNED_URL_SECONDS * 1000 });
    return data.signedUrl;
  },

  async deleteMeal(id: string): Promise<void> {
    cancelIntakeReminder(id);
    const cloud = await getCloudSession();
    if (cloud) {
      await cloud.supabase.from('meals').delete().eq('id', id);
      return;
    }
    const currentMeals = await this.getMeals();
    const updatedMeals = currentMeals.filter((m) => m.id !== id);
    setStored(STORAGE_KEYS.MEALS, updatedMeals);
  },

  /** Saves how much was really eaten. Returns null when it could not be saved. */
  async confirmMealIntake(
    mealId: string,
    componentIntakes: Record<string, number>
  ): Promise<Meal | null> {
    const currentMeals = await this.getMeals();
    const targetMeal = currentMeals.find((m) => m.id === mealId);
    if (!targetMeal) return null;

    const components = (targetMeal.components || []).map((c) => {
      const intake = componentIntakes[c.id] !== undefined ? componentIntakes[c.id] : (c.recommendedIntakePercent ?? 100);
      return {
        ...c,
        actualIntakePercent: intake,
        nutrients: extractNutrientMap(c),
      };
    });

    let actualNutrients: Record<string, number> = {};

    if (components.length > 0) {
      actualNutrients = sumNutrientMaps(
        components.map((c) => scaleNutrientMap(c, (c.actualIntakePercent ?? 100) / 100))
      );
    } else {
      const avgIntake = Object.values(componentIntakes)[0] ?? 100;
      actualNutrients = scaleNutrientMap(
        {
          calories: targetMeal.estimated_calories || targetMeal.calories,
          sodium_mg: targetMeal.estimated_sodium_mg || targetMeal.sodium_mg,
          carbs_g: targetMeal.estimated_carbs_g || targetMeal.carbs_g,
          protein_g: targetMeal.estimated_protein_g || targetMeal.protein_g,
          nutrients: targetMeal.estimated_nutrients || targetMeal.nutrients,
        },
        avgIntake / 100
      );
    }

    const updatedMeal: Meal = {
      ...targetMeal,
      status: 'intake_confirmed',
      intake_confirmed_at: new Date().toISOString(),
      components,
      calories: actualNutrients.calories ?? 0,
      sodium_mg: actualNutrients.sodium_mg ?? 0,
      carbs_g: actualNutrients.carbs_g ?? 0,
      protein_g: actualNutrients.protein_g ?? 0,
      nutrients: actualNutrients,
    };

    const cloud = await getCloudSession();
    if (!cloud && this.isLive()) {
      console.error('Could not save intake: no connection to your account.');
      return null;
    }
    if (cloud) {
      const row = mealToRow(updatedMeal);
      const { data, error } = await cloud.supabase
        .from('meals')
        .update({
          status: row.status,
          intake_confirmed_at: row.intake_confirmed_at,
          components: row.components,
          calories: row.calories,
          sodium_mg: row.sodium_mg,
          carbs_g: row.carbs_g,
          protein_g: row.protein_g,
          nutrients: row.nutrients,
        })
        .eq('id', mealId)
        .select('id');
      // An update that matches no meal gives no error, so check that one was really changed
      if (error || !data?.length) {
        console.error('Could not save intake to your account:', error?.message ?? 'meal not found');
        return null;
      }
    } else {
      const updatedMeals = currentMeals.map((m) => (m.id === mealId ? updatedMeal : m));
      setStored(STORAGE_KEYS.MEALS, updatedMeals);
    }

    // Saved, so the 30-min reminder is no longer needed
    cancelIntakeReminder(mealId);

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('plate_pal_meals_updated', { detail: { mealId } }));
    }

    return updatedMeal;
  },

  getRxSuggestions(): RxSuggestion[] {
    return RX_SUGGESTIONS;
  },

  getNextMealOptions(): NextMealOption[] {
    return NEXT_MEAL_OPTIONS;
  },

  calculateStreak(meals: Meal[], profile?: Profile): StreakInfo {
    const datesSet = new Set<string>();
    meals.forEach((m) => {
      const d = new Date(m.logged_at);
      if (!isNaN(d.getTime())) {
        const y = d.getFullYear();
        const mo = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        datesSet.add(`${y}-${mo}-${day}`);
      }
    });

    const now = new Date();
    const formatDate = (date: Date) => {
      const y = date.getFullYear();
      const mo = String(date.getMonth() + 1).padStart(2, '0');
      const day = String(date.getDate()).padStart(2, '0');
      return `${y}-${mo}-${day}`;
    };

    const todayKey = formatDate(now);
    const yesterday = new Date(now);
    yesterday.setDate(yesterday.getDate() - 1);
    const yesterdayKey = formatDate(yesterday);

    const isLoggedToday = datesSet.has(todayKey);
    const isLoggedYesterday = datesSet.has(yesterdayKey);

    let streak = 0;
    let checkDate = new Date(now);
    let streakStatus: 'active' | 'at_risk' | 'frozen' = 'at_risk';

    if (isLoggedToday) {
      streakStatus = 'active';
      while (datesSet.has(formatDate(checkDate))) {
        streak++;
        checkDate.setDate(checkDate.getDate() - 1);
      }
    } else if (isLoggedYesterday) {
      streakStatus = 'at_risk';
      checkDate = new Date(yesterday);
      while (datesSet.has(formatDate(checkDate))) {
        streak++;
        checkDate.setDate(checkDate.getDate() - 1);
      }
    } else {
      const twoDaysAgo = new Date(now);
      twoDaysAgo.setDate(twoDaysAgo.getDate() - 2);
      if ((profile?.streak_freezes ?? 0) > 0 && datesSet.has(formatDate(twoDaysAgo))) {
        streakStatus = 'frozen';
        checkDate = new Date(twoDaysAgo);
        while (datesSet.has(formatDate(checkDate))) {
          streak++;
          checkDate.setDate(checkDate.getDate() - 1);
        }
      } else {
        streak = 0;
        streakStatus = 'at_risk';
      }
    }

    // The streak comes only from real meals, so it goes back to 0 when broken.
    const currentStreak = streak;
    const bestStreak = Math.max(currentStreak, profile?.best_streak ?? 0);

    const dayOfWeek = now.getDay();
    const mondayOffset = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    const monday = new Date(now);
    monday.setDate(monday.getDate() + mondayOffset);

    const dayLabels = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
    const dayNames = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

    const weekDays = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(monday);
      d.setDate(d.getDate() + i);
      const k = formatDate(d);
      return {
        dayName: dayNames[i],
        dayLabel: dayLabels[i],
        dateKey: k,
        isLogged: datesSet.has(k),
        isToday: k === todayKey,
      };
    });

    return {
      currentStreak,
      bestStreak,
      isLoggedToday,
      streakStatus,
      weekDays,
    };
  },

  async updateProfile(updates: Partial<Profile>): Promise<Profile> {
    const current = await this.getProfile();
    const updated: Profile = {
      ...current,
      ...updates,
    };

    const cloud = await getCloudSession();
    if (cloud) {
      // Only the fields being changed are written, so a stale or blank copy of the
      // profile can never overwrite the account's real numbers.
      const row: Record<string, unknown> = { updated_at: new Date().toISOString() };
      for (const key of USER_EDITABLE_PROFILE_FIELDS) {
        if (updates[key] !== undefined) row[key] = updates[key];
      }
      const { error } = await cloud.supabase.from('profiles').update(row).eq('id', cloud.user.id);
      if (error) {
        console.error('Could not save profile to your account:', error.message);
      }
    } else {
      setStored(STORAGE_KEYS.PROFILE, updated);
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('plate_pal_profile_update', { detail: updated }));
    }
    return updated;
  },

  async equipStreakFreeze(): Promise<Profile> {
    const current = await this.getProfile();
    if (current.streak_freezes >= 2) return current;
    return this.updateProfile({ streak_freezes: current.streak_freezes + 1 });
  },

  async switchProfile(profileId: string): Promise<Profile> {
    const found = DEMO_PROFILES.find((p) => p.id === profileId) || DEMO_PROFILES[0];
    setStored(STORAGE_KEYS.PROFILE, found);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('plate_pal_profile_update', { detail: found }));
    }
    return found;
  },

  getDemoProfiles(): Profile[] {
    return DEMO_PROFILES;
  },

  async loginLocal(displayName: string, email?: string): Promise<Profile> {
    const current = await this.getProfile();
    const updated: Profile = {
      ...current,
      id: `user-${Date.now()}`,
      display_name: displayName.trim() || 'Plate Pal Adventurer',
      email: email?.trim() || `${displayName.toLowerCase().replace(/\s+/g, '')}@platepal.app`,
      joined_date: 'Oct 2026',
    };
    setStored(STORAGE_KEYS.PROFILE, updated);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('plate_pal_profile_update', { detail: updated }));
    }
    return updated;
  },

  async logout(): Promise<void> {
    const cloud = await getCloudSession();
    if (cloud) {
      await cloud.supabase.auth.signOut();
      // Wipe anything a signed-in user may have left on this device (including data
      // saved by older versions of the app), so the next person can't see it.
      removeStored(STORAGE_KEYS.MEALS);
      removeStored(STORAGE_KEYS.GOALS);
      removeStored(STORAGE_KEYS.TARGETS);
    }
    setStored(STORAGE_KEYS.PROFILE, INITIAL_PROFILE);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('plate_pal_profile_update', { detail: INITIAL_PROFILE }));
    }
  },
};
