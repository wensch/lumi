/**
 * Tipos do banco Lumi, escritos à mão a partir de supabase/migrations/.
 * Quando o projeto Supabase real existir, substituir por:
 *   npx supabase gen types typescript --project-id <id> > src/lib/supabase/types.ts
 */

export type AgeRange = 'kid' | 'teen' | 'adult' | 'senior';
export type XpReason =
  'daily_moment' | 'reflection' | 'prayer_logged' | 'achievement' | 'streak_milestone';
export type PrayerSource = 'user_written' | 'ai_generated';
export type BibleLicenseStatus = 'pending' | 'approved' | 'revoked';
export type NotificationIntensity = 'low' | 'normal' | 'high';
export type LumiMood =
  | 'normal'
  | 'happy'
  | 'celebrating'
  | 'sassy'
  | 'suspicious'
  | 'waiting'
  | 'missing_you'
  | 'surprised'
  | 'thoughtful'
  | 'sleepy'
  | 'determined'
  | 'proud'
  | 'sad';

export interface Database {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          display_name: string | null;
          age_range: AgeRange | null;
          preferred_time: string | null;
          timezone: string | null;
          onboarding_completed_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: Partial<Database['public']['Tables']['profiles']['Row']> & { id: string };
        Update: Partial<Database['public']['Tables']['profiles']['Row']>;
        Relationships: [];
      };
      streaks: {
        Row: {
          user_id: string;
          current_streak: number;
          longest_streak: number;
          last_completed_date: string | null;
          grace_available: boolean;
          /** Folgas guardadas (0 a 2): cobrem UM dia perdido. Ganha 1 a cada 7 dias seguidos. */
          freezes: number;
          last_freeze_date: string | null;
          updated_at: string;
        };
        Insert: Partial<Database['public']['Tables']['streaks']['Row']> & { user_id: string };
        Update: Partial<Database['public']['Tables']['streaks']['Row']>;
        Relationships: [];
      };
      bible_sources: {
        Row: {
          id: string;
          provider: string;
          version_code: string;
          version_name: string;
          language: string;
          license_status: BibleLicenseStatus;
          created_at: string;
        };
        Insert: Partial<Database['public']['Tables']['bible_sources']['Row']> & {
          version_code: string;
          version_name: string;
          language: string;
        };
        Update: Partial<Database['public']['Tables']['bible_sources']['Row']>;
        Relationships: [];
      };
      content: {
        Row: {
          id: string;
          title: string;
          body: string;
          passage_reference: string | null;
          bible_source_id: string | null;
          youversion_version_id: number | null;
          application_text: string | null;
          challenge_text: string | null;
          prayer_text: string | null;
          /** Devocional de evento (Advento, Natal, Páscoa): fora do sorteio do dia. */
          seasonal: boolean;
          /** Dia de plano criado pela própria pessoa: privado, fora do devocional do dia. */
          owner_id: string | null;
          published_at: string | null;
          created_at: string;
        };
        Insert: Partial<Database['public']['Tables']['content']['Row']> & {
          title: string;
          body: string;
        };
        Update: Partial<Database['public']['Tables']['content']['Row']>;
        Relationships: [];
      };
      content_translations: {
        Row: {
          content_id: string;
          language: 'en';
          title: string;
          body: string;
          application_text: string | null;
          challenge_text: string | null;
          prayer_text: string | null;
        };
        Insert: Database['public']['Tables']['content_translations']['Row'];
        Update: Partial<Database['public']['Tables']['content_translations']['Row']>;
        Relationships: [];
      };
      reading_plan_translations: {
        Row: { plan_id: string; language: 'en'; title: string; description: string };
        Insert: Database['public']['Tables']['reading_plan_translations']['Row'];
        Update: Partial<Database['public']['Tables']['reading_plan_translations']['Row']>;
        Relationships: [];
      };
      challenge_translations: {
        Row: { challenge_id: string; language: 'en'; title: string; description: string };
        Insert: Database['public']['Tables']['challenge_translations']['Row'];
        Update: Partial<Database['public']['Tables']['challenge_translations']['Row']>;
        Relationships: [];
      };
      devotional_sessions: {
        Row: {
          id: string;
          user_id: string;
          content_id: string | null;
          started_at: string;
          completed_at: string | null;
          reflection_text: string | null;
          created_at: string;
        };
        Insert: Partial<Database['public']['Tables']['devotional_sessions']['Row']> & {
          user_id: string;
        };
        Update: Partial<Database['public']['Tables']['devotional_sessions']['Row']>;
        Relationships: [];
      };
      xp_events: {
        Row: {
          id: string;
          user_id: string;
          amount: number;
          reason: XpReason;
          devotional_session_id: string | null;
          created_at: string;
        };
        Insert: Partial<Database['public']['Tables']['xp_events']['Row']> & {
          user_id: string;
          amount: number;
          reason: XpReason;
        };
        Update: never;
        Relationships: [];
      };
      achievements: {
        Row: {
          id: string;
          code: string;
          title: string;
          description: string;
          icon: string | null;
          sort_order: number;
          created_at: string;
        };
        Insert: Partial<Database['public']['Tables']['achievements']['Row']> & {
          code: string;
          title: string;
          description: string;
        };
        Update: Partial<Database['public']['Tables']['achievements']['Row']>;
        Relationships: [];
      };
      user_achievements: {
        Row: {
          user_id: string;
          achievement_id: string;
          unlocked_at: string;
        };
        Insert: Database['public']['Tables']['user_achievements']['Row'];
        Update: never;
        Relationships: [];
      };
      prayer_entries: {
        Row: {
          id: string;
          user_id: string;
          devotional_session_id: string | null;
          source: PrayerSource;
          body: string;
          based_on_passage: string | null;
          created_at: string;
        };
        Insert: Partial<Database['public']['Tables']['prayer_entries']['Row']> & {
          user_id: string;
          source: PrayerSource;
          body: string;
        };
        Update: Partial<Database['public']['Tables']['prayer_entries']['Row']>;
        Relationships: [];
      };
      lumi_state: {
        Row: {
          user_id: string;
          mood: LumiMood;
          equipped_cosmetic_id: string | null;
          updated_at: string;
        };
        Insert: Partial<Database['public']['Tables']['lumi_state']['Row']> & { user_id: string };
        Update: Partial<Database['public']['Tables']['lumi_state']['Row']>;
        Relationships: [];
      };
      notification_preferences: {
        Row: {
          user_id: string;
          reminders_enabled: boolean;
          preferred_time: string | null;
          intensity: NotificationIntensity;
          /** Recados de retorno (2, 5 e 10 dias sem abrir o app). */
          return_enabled: boolean;
          /** Avisos dos círculos (push). */
          circles_enabled: boolean;
          /** Idioma dos textos das notificações push. */
          language: 'pt' | 'en';
          updated_at: string;
        };
        Insert: Partial<Database['public']['Tables']['notification_preferences']['Row']> & {
          user_id: string;
        };
        Update: Partial<Database['public']['Tables']['notification_preferences']['Row']>;
        Relationships: [];
      };
    };
    Views: {
      xp_totals: {
        Row: {
          user_id: string;
          total_xp: number;
        };
        Relationships: [];
      };
    };
    Functions: {
      complete_devotional_session: {
        Args: {
          p_session_id: string;
          p_reflection_text?: string | null;
        };
        Returns: {
          current_streak: number;
          longest_streak: number;
          xp_awarded: number;
          unlocked_achievement_codes: string[];
          freeze_used: boolean;
          freeze_earned: boolean;
          freezes_left: number;
        }[];
      };
      my_circles: {
        Args: Record<string, never>;
        Returns: unknown;
      };
      circle_detail: {
        Args: { p_circle_id: string };
        Returns: unknown;
      };
      create_circle: {
        Args: { p_name: string };
        Returns: unknown;
      };
      join_circle: {
        Args: { p_code: string };
        Returns: string | null;
      };
      leave_circle: {
        Args: { p_circle_id: string };
        Returns: undefined;
      };
      remove_circle_member: {
        Args: { p_circle_id: string; p_user_id: string };
        Returns: undefined;
      };
      cheer_circle_member: {
        Args: { p_circle_id: string; p_to_user: string };
        Returns: undefined;
      };
      list_prayer_requests: {
        Args: { p_circle_id: string };
        Returns: unknown;
      };
      create_prayer_request: {
        Args: { p_circle_id: string; p_body: string };
        Returns: string;
      };
      pray_for_request: {
        Args: { p_request_id: string };
        Returns: undefined;
      };
      resolve_prayer_request: {
        Args: { p_request_id: string };
        Returns: undefined;
      };
      delete_prayer_request: {
        Args: { p_request_id: string };
        Returns: undefined;
      };
      report_circle_content: {
        Args: {
          p_circle_id: string;
          p_request_id: string | null;
          p_reported_user_id: string | null;
          p_reason: string;
        };
        Returns: undefined;
      };
      my_moderation: {
        Args: Record<string, never>;
        Returns: unknown;
      };
      open_reports: {
        Args: Record<string, never>;
        Returns: unknown;
      };
      resolve_report: {
        Args: { p_report_id: string; p_delete_request: boolean };
        Returns: undefined;
      };
      my_circle_events: {
        Args: { p_limit?: number };
        Returns: unknown;
      };
      mark_circle_events_read: {
        Args: Record<string, never>;
        Returns: undefined;
      };
      register_device_token: {
        Args: { p_token: string; p_platform: 'android' | 'ios' };
        Returns: undefined;
      };
      deactivate_device_token: {
        Args: { p_token: string };
        Returns: undefined;
      };
      active_events: {
        Args: Record<string, never>;
        Returns: unknown;
      };
      list_reading_plans: {
        Args: Record<string, never>;
        Returns: unknown;
      };
      reading_plan_detail: {
        Args: { p_plan_id: string };
        Returns: unknown;
      };
      active_reading_plan: {
        Args: Record<string, never>;
        Returns: unknown;
      };
      start_reading_plan: {
        Args: { p_plan_id: string };
        Returns: undefined;
      };
      track_event: {
        Args: { p_name: string };
        Returns: undefined;
      };
      report_app_error: {
        Args: {
          p_source: string;
          p_message: string;
          p_stack?: string;
          p_app_version?: string;
          p_platform?: string;
        };
        Returns: undefined;
      };
      create_custom_plan: {
        Args: {
          p_title: string;
          p_description: string;
          p_icon: string | null;
          p_external_url: string | null;
          p_days: unknown;
          p_start?: boolean;
        };
        Returns: string;
      };
      archive_custom_plan: {
        Args: { p_plan_id: string };
        Returns: undefined;
      };
      pause_reading_plan: {
        Args: { p_plan_id: string };
        Returns: undefined;
      };
      list_challenges: {
        Args: Record<string, never>;
        Returns: unknown;
      };
      my_challenge_rewards: {
        Args: Record<string, never>;
        Returns: string[];
      };
      create_challenge_invite: {
        Args: { p_challenge_id: string };
        Returns: string;
      };
      challenge_invite_preview: {
        Args: { p_code: string };
        Returns: unknown;
      };
      accept_challenge_invite: {
        Args: { p_code: string };
        Returns: string | null;
      };
      challenge_group_state: {
        Args: { p_challenge_id: string };
        Returns: unknown;
      };
      start_challenge: {
        Args: { p_challenge_id: string };
        Returns: undefined;
      };
      abandon_challenge: {
        Args: { p_challenge_id: string };
        Returns: undefined;
      };
      circle_challenge_state: {
        Args: { p_circle_id: string };
        Returns: unknown;
      };
      start_circle_challenge: {
        Args: { p_circle_id: string; p_challenge_id: string };
        Returns: undefined;
      };
      stop_circle_challenge: {
        Args: { p_circle_id: string };
        Returns: undefined;
      };
      create_custom_challenge: {
        Args: {
          p_scope: string;
          p_circle_id: string | null;
          p_title: string;
          p_description: string;
          p_icon: string | null;
          p_metric: string;
          p_target: number;
          p_window_days: number;
        };
        Returns: string;
      };
      archive_custom_challenge: {
        Args: { p_challenge_id: string };
        Returns: undefined;
      };
      consume_ai_quota: {
        Args: {
          p_limit?: number;
        };
        Returns: { allowed: boolean; remaining: number }[];
      };
      clear_session_reflection: {
        Args: {
          p_session_id: string;
        };
        Returns: undefined;
      };
      set_user_timezone: {
        Args: {
          p_timezone: string;
        };
        Returns: undefined;
      };
      my_parental_controls: { Args: Record<string, never>; Returns: unknown };
      create_parental_pin: { Args: { p_pin: string; p_birth_date: string }; Returns: unknown };
      update_parental_controls: {
        Args: { p_pin: string; p_circles: boolean; p_sharing: boolean; p_challenges: boolean };
        Returns: unknown;
      };
      block_user: { Args: { p_user_id: string }; Returns: undefined };
      unblock_user: { Args: { p_user_id: string }; Returns: undefined };
      my_blocked_users: { Args: Record<string, never>; Returns: unknown };
      record_parental_consent: {
        Args: { p_guardian_name: string; p_guardian_email: string; p_version: string };
        Returns: undefined;
      };
      complete_onboarding: {
        Args: {
          p_display_name: string;
          p_age_range: string;
          p_preferred_time: string;
        };
        Returns: undefined;
      };
    };
  };
}
