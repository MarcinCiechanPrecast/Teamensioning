export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      matches: {
        Row: {
          id: string
          next_match_id: string | null
          next_slot: string | null
          player_a_id: string | null
          player_b_id: string | null
          position: number
          round: number | null
          tournament_id: string
        }
        Insert: {
          id?: string
          next_match_id?: string | null
          next_slot?: string | null
          player_a_id?: string | null
          player_b_id?: string | null
          position: number
          round?: number | null
          tournament_id: string
        }
        Update: {
          id?: string
          next_match_id?: string | null
          next_slot?: string | null
          player_a_id?: string | null
          player_b_id?: string | null
          position?: number
          round?: number | null
          tournament_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "matches_next_match_fkey"
            columns: ["tournament_id", "next_match_id"]
            isOneToOne: false
            referencedRelation: "matches"
            referencedColumns: ["tournament_id", "id"]
          },
          {
            foreignKeyName: "matches_player_a_fkey"
            columns: ["tournament_id", "player_a_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["tournament_id", "id"]
          },
          {
            foreignKeyName: "matches_player_b_fkey"
            columns: ["tournament_id", "player_b_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["tournament_id", "id"]
          },
          {
            foreignKeyName: "matches_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "tournaments"
            referencedColumns: ["id"]
          },
        ]
      }
      players: {
        Row: {
          group_no: number | null
          id: string
          name: string
          tournament_id: string
        }
        Insert: {
          group_no?: number | null
          id?: string
          name: string
          tournament_id: string
        }
        Update: {
          group_no?: number | null
          id?: string
          name?: string
          tournament_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "players_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "tournaments"
            referencedColumns: ["id"]
          },
        ]
      }
      results: {
        Row: {
          created_at: string
          match_id: string
          score_a: number
          score_b: number
        }
        Insert: {
          created_at?: string
          match_id: string
          score_a: number
          score_b: number
        }
        Update: {
          created_at?: string
          match_id?: string
          score_a?: number
          score_b?: number
        }
        Relationships: [
          {
            foreignKeyName: "results_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: true
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
        ]
      }
      tournaments: {
        Row: {
          created_at: string
          format: string
          group_advance: number | null
          group_count: number | null
          id: string
          name: string
          owner_id: string
          points_draw: number
          points_loss: number
          points_win: number
          share_token: string
        }
        Insert: {
          created_at?: string
          format?: string
          group_advance?: number | null
          group_count?: number | null
          id?: string
          name: string
          owner_id?: string
          points_draw: number
          points_loss: number
          points_win: number
          share_token?: string
        }
        Update: {
          created_at?: string
          format?: string
          group_advance?: number | null
          group_count?: number | null
          id?: string
          name?: string
          owner_id?: string
          points_draw?: number
          points_loss?: number
          points_win?: number
          share_token?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      create_cup: {
        Args: { p_bracket: Json; p_name: string; p_players: string[] }
        Returns: string
      }
      create_groups: {
        Args: {
          p_bracket: Json
          p_fixtures: Json
          p_group_advance: number
          p_group_count: number
          p_groups: number[]
          p_name: string
          p_players: string[]
          p_points_draw: number
          p_points_loss: number
          p_points_win: number
        }
        Returns: string
      }
      create_league: {
        Args: {
          p_fixtures: Json
          p_name: string
          p_players: string[]
          p_points_draw: number
          p_points_loss: number
          p_points_win: number
        }
        Returns: string
      }
      get_shared_league: { Args: { p_token: string }; Returns: Json }
      rotate_share_token: { Args: { p_tournament_id: string }; Returns: Json }
      seed_knockout: {
        Args: { p_slots: Json; p_tournament_id: string }
        Returns: Json
      }
      submit_match_score: {
        Args: {
          p_match_id: string
          p_score_a: number
          p_score_b: number
          p_token: string
        }
        Returns: Json
      }
      update_tournament_settings: {
        Args: {
          p_name: string
          p_points_draw: number
          p_points_loss: number
          p_points_win: number
          p_tournament_id: string
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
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
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {},
  },
} as const

