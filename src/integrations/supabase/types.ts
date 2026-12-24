export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      audit_log: {
        Row: {
          actor_id: string | null
          created_at: string
          id: string
          old_data: NonNullable<Json>
          row_id: string
          table_name: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          created_at?: string
          id?: string
          old_data: NonNullable<Json>
          row_id: string
          table_name: string
          user_id?: string | null
        }
        Update: {
          actor_id?: string | null
          created_at?: string
          id?: string
          old_data?: NonNullable<Json>
          row_id?: string
          table_name?: string
          user_id?: string | null
        }
        Relationships: []
      }
      ccd_catalogs: {
        Row: {
          created_at: string
          id: string
          is_default: boolean
          name: string
          sort_order: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_default?: boolean
          name: string
          sort_order?: number
          updated_at?: string
          user_id?: string
        }
        Update: {
          created_at?: string
          id?: string
          is_default?: boolean
          name?: string
          sort_order?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      ccd_targets: {
        Row: {
          catalog_id: string
          constellation: string
          created_at: string
          dec_deg: number
          epoch_jd: number | null
          filters: string | null
          id: string
          name: string
          notes: string | null
          period_days: number | null
          ra_hours: number
          sort_order: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          catalog_id: string
          constellation?: string
          created_at?: string
          dec_deg?: number
          epoch_jd?: number | null
          filters?: string | null
          id?: string
          name: string
          notes?: string | null
          period_days?: number | null
          ra_hours?: number
          sort_order?: number
          updated_at?: string
          user_id?: string
        }
        Update: {
          catalog_id?: string
          constellation?: string
          created_at?: string
          dec_deg?: number
          epoch_jd?: number | null
          filters?: string | null
          id?: string
          name?: string
          notes?: string | null
          period_days?: number | null
          ra_hours?: number
          sort_order?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ccd_targets_catalog_id_fkey"
            columns: ["catalog_id"]
            isOneToOne: false
            referencedRelation: "ccd_catalogs"
            referencedColumns: ["id"]
          },
        ]
      }
      observations: {
        Row: {
          a: string | null
          b: string | null
          created_at: string
          id: string
          limit_value: string | null
          note: string | null
          pasos_a: number | null
          pasos_b: number | null
          row_index: number
          session_id: string
          star_id: string
          updated_at: string
          user_id: string
          ut_time: string | null
        }
        ComputedFields: never
        Insert: {
          a?: string | null
          b?: string | null
          created_at?: string
          id?: string
          limit_value?: string | null
          note?: string | null
          pasos_a?: number | null
          pasos_b?: number | null
          row_index?: number
          session_id: string
          star_id: string
          updated_at?: string
          user_id: string
          ut_time?: string | null
        }
        Update: {
          a?: string | null
          b?: string | null
          created_at?: string
          id?: string
          limit_value?: string | null
          note?: string | null
          pasos_a?: number | null
          pasos_b?: number | null
          row_index?: number
          session_id?: string
          star_id?: string
          updated_at?: string
          user_id?: string
          ut_time?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "observations_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "observations_star_id_fkey"
            columns: ["star_id"]
            isOneToOne: false
            referencedRelation: "stars"
            referencedColumns: ["id"]
          },
        ]
      }
      ocr_split_tokens: {
        Row: {
          created_at: string
          expires_at: string
          id: string
          split_total: number
          used_parts: number[]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          expires_at?: string
          id?: string
          split_total: number
          used_parts?: number[]
          user_id: string
        }
        Update: {
          created_at?: string
          expires_at?: string
          id?: string
          split_total?: number
          used_parts?: number[]
          user_id?: string
        }
        Relationships: []
      }
      ocr_usage: {
        Row: {
          count: number
          created_at: string
          id: string
          updated_at: string
          used_on: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          count?: number
          created_at?: string
          id?: string
          updated_at?: string
          used_on?: string
          user_id: string
        }
        Update: {
          count?: number
          created_at?: string
          id?: string
          updated_at?: string
          used_on?: string
          user_id?: string
        }
        Relationships: []
      }
      plus_bonuses: {
        Row: {
          created_at: string
          expires_at: string
          granted_at: string
          id: string
          milestone_key: string
          reason: string
          seen: boolean
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          expires_at: string
          granted_at?: string
          id?: string
          milestone_key: string
          reason: string
          seen?: boolean
          user_id: string
        }
        Update: {
          created_at?: string
          expires_at?: string
          granted_at?: string
          id?: string
          milestone_key?: string
          reason?: string
          seen?: boolean
          user_id?: string
        }
        Relationships: []
      }
      pozor_locations: {
        Row: {
          created_at: string
          elevation: number
          id: string
          lat: number
          lon: number
          name: string
          sort_order: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          elevation?: number
          id?: string
          lat: number
          lon: number
          name: string
          sort_order?: number
          updated_at?: string
          user_id?: string
        }
        Update: {
          created_at?: string
          elevation?: number
          id?: string
          lat?: number
          lon?: number
          name?: string
          sort_order?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      pozor_tab_visits: {
        Row: {
          created_at: string
          id: string
          tab: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          tab: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          tab?: string
          user_id?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          catalog_seeded: boolean
          created_at: string
          dev_plus_override: boolean
          display_name: string | null
          enterprise_ai_scans_per_month: number | null
          enterprise_storage_mb: number | null
          fecha_referencia: string
          milestone_progress: NonNullable<Json>
          obs_code: string
          open_portal_after_export: NonNullable<Json>
          portal_urls: NonNullable<Json>
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          catalog_seeded?: boolean
          created_at?: string
          dev_plus_override?: boolean
          display_name?: string | null
          enterprise_ai_scans_per_month?: number | null
          enterprise_storage_mb?: number | null
          fecha_referencia?: string
          milestone_progress?: NonNullable<Json>
          obs_code?: string
          open_portal_after_export?: NonNullable<Json>
          portal_urls?: NonNullable<Json>
          updated_at?: string
          user_id: string
        }
        Update: {
          catalog_seeded?: boolean
          created_at?: string
          dev_plus_override?: boolean
          display_name?: string | null
          enterprise_ai_scans_per_month?: number | null
          enterprise_storage_mb?: number | null
          fecha_referencia?: string
          milestone_progress?: NonNullable<Json>
          obs_code?: string
          open_portal_after_export?: NonNullable<Json>
          portal_urls?: NonNullable<Json>
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      sessions: {
        Row: {
          created_at: string
          id: string
          is_favorite: boolean
          jd: number | null
          name: string | null
          notes: string | null
          observed_at_utc: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_favorite?: boolean
          jd?: number | null
          name?: string | null
          notes?: string | null
          observed_at_utc?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          is_favorite?: boolean
          jd?: number | null
          name?: string | null
          notes?: string | null
          observed_at_utc?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      stars: {
        Row: {
          aavso_code: string | null
          active: boolean
          chart_id: string | null
          constellation: string
          created_at: string
          id: string
          name: string
          notes: string | null
          sort_order: number
          type: Database["public"]["Enums"]["star_type"]
          updated_at: string
          user_id: string
          vsnet_code: string | null
        }
        ComputedFields: never
        Insert: {
          aavso_code?: string | null
          active?: boolean
          chart_id?: string | null
          constellation: string
          created_at?: string
          id?: string
          name: string
          notes?: string | null
          sort_order?: number
          type?: Database["public"]["Enums"]["star_type"]
          updated_at?: string
          user_id: string
          vsnet_code?: string | null
        }
        Update: {
          aavso_code?: string | null
          active?: boolean
          chart_id?: string | null
          constellation?: string
          created_at?: string
          id?: string
          name?: string
          notes?: string | null
          sort_order?: number
          type?: Database["public"]["Enums"]["star_type"]
          updated_at?: string
          user_id?: string
          vsnet_code?: string | null
        }
        Relationships: []
      }
      subscriptions: {
        Row: {
          cancel_at_period_end: boolean | null
          created_at: string | null
          current_period_end: string | null
          current_period_start: string | null
          environment: string
          id: string
          price_id: string
          product_id: string
          status: string
          stripe_customer_id: string
          stripe_subscription_id: string
          updated_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          cancel_at_period_end?: boolean | null
          created_at?: string | null
          current_period_end?: string | null
          current_period_start?: string | null
          environment?: string
          id?: string
          price_id: string
          product_id: string
          status?: string
          stripe_customer_id: string
          stripe_subscription_id: string
          updated_at?: string | null
          user_id: string
        }
        Update: {
          cancel_at_period_end?: boolean | null
          created_at?: string | null
          current_period_end?: string | null
          current_period_start?: string | null
          environment?: string
          id?: string
          price_id?: string
          product_id?: string
          status?: string
          stripe_customer_id?: string
          stripe_subscription_id?: string
          updated_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      telescope_events: {
        Row: {
          created_at: string
          dec: string | null
          device_id: string
          ended_at: string
          event_id: string
          id: string
          matched_star_id: string | null
          object_name: string
          ra: string | null
          started_at: string
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          dec?: string | null
          device_id: string
          ended_at: string
          event_id: string
          id?: string
          matched_star_id?: string | null
          object_name: string
          ra?: string | null
          started_at: string
          status?: string
          user_id: string
        }
        Update: {
          created_at?: string
          dec?: string | null
          device_id?: string
          ended_at?: string
          event_id?: string
          id?: string
          matched_star_id?: string | null
          object_name?: string
          ra?: string | null
          started_at?: string
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "telescope_events_device_id_fkey"
            columns: ["device_id"]
            isOneToOne: false
            referencedRelation: "telescope_links"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "telescope_events_matched_star_id_fkey"
            columns: ["matched_star_id"]
            isOneToOne: false
            referencedRelation: "stars"
            referencedColumns: ["id"]
          },
        ]
      }
      telescope_links: {
        Row: {
          created_at: string
          device_name: string | null
          device_token_hash: string
          id: string
          revoked_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          device_name?: string | null
          device_token_hash: string
          id?: string
          revoked_at?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          device_name?: string | null
          device_token_hash?: string
          id?: string
          revoked_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      telescope_pair_claim_attempts: {
        Row: {
          failed_count: number
          last_failed_at: string | null
          locked_until: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          failed_count?: number
          last_failed_at?: string | null
          locked_until?: string | null
          user_id: string
        }
        Update: {
          failed_count?: number
          last_failed_at?: string | null
          locked_until?: string | null
          user_id?: string
        }
        Relationships: []
      }
      telescope_pair_init_attempts: {
        Row: {
          attempts: number
          ip_hash: string
          window_start: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          ip_hash: string
          window_start: string
        }
        Update: {
          attempts?: number
          ip_hash?: string
          window_start?: string
        }
        Relationships: []
      }
      telescope_pairing_requests: {
        Row: {
          code_hash: string
          created_at: string
          expires_at: string
          id: string
          plaintext_token: string | null
          status: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          code_hash: string
          created_at?: string
          expires_at: string
          id: string
          plaintext_token?: string | null
          status?: string
          user_id?: string | null
        }
        Update: {
          code_hash?: string
          created_at?: string
          expires_at?: string
          id?: string
          plaintext_token?: string | null
          status?: string
          user_id?: string | null
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      decrement_ocr_usage: {
        Args: { _used_on: string; _user_id: string }
        Returns: undefined
      }
      set_favorite_session: {
        Args: { p_id: string | null }
        Returns: undefined
      }
      delete_unobserved_stars: {
        Args: { p_star_ids: string[] }
        Returns: string[]
      }
      has_active_bonus: { Args: { _user_id: string }; Returns: boolean }
      has_active_subscription: {
        Args: { check_env?: string; user_uuid: string }
        Returns: boolean
      }
      increment_ocr_usage: {
        Args: { _limit: number; _used_on: string; _user_id: string }
        Returns: {
          limit_reached: boolean
          new_count: number
        }[]
      }
      record_telescope_pair_claim_failure: {
        Args: { p_user_id: string }
        Returns: undefined
      }
      telescope_pair_init_gate: {
        Args: {
          p_ip_hash: string
          p_ip_limit: number
          p_pending_cap: number
          p_window_secs: number
        }
        Returns: string
      }
      user_storage_bytes: { Args: { _user_id: string }; Returns: number }
      user_storage_limit_bytes: { Args: { _user_id: string }; Returns: number }
    }
    Enums: {
      star_type: "VISUAL" | "BINAR" | "ECL faint" | "ECL bright"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      star_type: ["VISUAL", "BINAR", "ECL faint", "ECL bright"],
    },
  },
} as const
