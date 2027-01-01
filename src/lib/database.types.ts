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
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      announcements: {
        Row: {
          content: string
          created_at: string
          event_id: string
          id: string
          posted_by: string
        }
        ComputedFields: never
        Insert: {
          content: string
          created_at?: string
          event_id: string
          id?: string
          posted_by: string
        }
        Update: {
          content?: string
          created_at?: string
          event_id?: string
          id?: string
          posted_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "announcements_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "announcements_posted_by_fkey"
            columns: ["posted_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      app_config: {
        Row: {
          id: boolean
          min_version: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          id?: boolean
          min_version?: string
          updated_at?: string
        }
        Update: {
          id?: boolean
          min_version?: string
          updated_at?: string
        }
        Relationships: []
      }
      bans: {
        Row: {
          banned_at: string
          banned_by: string | null
          id: string
          lifted_at: string | null
          lifted_by: string | null
          reason: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          banned_at?: string
          banned_by?: string | null
          id?: string
          lifted_at?: string | null
          lifted_by?: string | null
          reason: string
          user_id: string
        }
        Update: {
          banned_at?: string
          banned_by?: string | null
          id?: string
          lifted_at?: string | null
          lifted_by?: string | null
          reason?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "bans_banned_by_fkey"
            columns: ["banned_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bans_lifted_by_fkey"
            columns: ["lifted_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bans_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      blocks: {
        Row: {
          blocked_id: string
          blocker_id: string
          created_at: string
        }
        ComputedFields: never
        Insert: {
          blocked_id: string
          blocker_id?: string
          created_at?: string
        }
        Update: {
          blocked_id?: string
          blocker_id?: string
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "blocks_blocked_id_fkey"
            columns: ["blocked_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "blocks_blocker_id_fkey"
            columns: ["blocker_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      event_invites: {
        Row: {
          created_at: string
          event_id: string
          id: string
          invited_by: string
          invitee_id: string
          via_link: boolean
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_id: string
          id?: string
          invited_by: string
          invitee_id: string
          via_link?: boolean
        }
        Update: {
          created_at?: string
          event_id?: string
          id?: string
          invited_by?: string
          invitee_id?: string
          via_link?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "event_invites_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_invites_invited_by_fkey"
            columns: ["invited_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_invites_invitee_id_fkey"
            columns: ["invitee_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      event_links: {
        Row: {
          event_id: string
          updated_at: string
          url: string
        }
        ComputedFields: never
        Insert: {
          event_id: string
          updated_at?: string
          url: string
        }
        Update: {
          event_id?: string
          updated_at?: string
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_links_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: true
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      event_payments: {
        Row: {
          details: string | null
          event_id: string
          qr_path: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          details?: string | null
          event_id: string
          qr_path?: string | null
          updated_at?: string
        }
        Update: {
          details?: string | null
          event_id?: string
          qr_path?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_payments_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: true
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      event_question_options: {
        Row: {
          id: string
          label: string
          position: number
          question_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          label: string
          position?: number
          question_id: string
        }
        Update: {
          id?: string
          label?: string
          position?: number
          question_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_question_options_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "event_questions"
            referencedColumns: ["id"]
          },
        ]
      }
      event_questions: {
        Row: {
          created_at: string
          event_id: string
          id: string
          image_url: string | null
          important: boolean
          position: number
          text: string
          type: Database["public"]["Enums"]["question_type"]
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_id: string
          id?: string
          image_url?: string | null
          important?: boolean
          position?: number
          text: string
          type?: Database["public"]["Enums"]["question_type"]
        }
        Update: {
          created_at?: string
          event_id?: string
          id?: string
          image_url?: string | null
          important?: boolean
          position?: number
          text?: string
          type?: Database["public"]["Enums"]["question_type"]
        }
        Relationships: [
          {
            foreignKeyName: "event_questions_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      events: {
        Row: {
          allow_guest_invites: boolean
          approve_guests: boolean
          capacity: number | null
          categories: string[]
          closing_reminders_sent: number
          cost: number | null
          cover_image: string | null
          created_at: string
          date_time: string | null
          description: string | null
          end_prompts_sent: number
          ends_at: string | null
          ends_at_auto: boolean
          external_chat_link: string | null
          host_id: string
          id: string
          invite_code: string
          location: string | null
          location_lat: number | null
          location_lng: number | null
          location_type: string
          location_updated_at: string | null
          map_link: string | null
          rsvp_by: string | null
          rsvp_closed_notified: boolean
          status: string
          tags: string[]
          title: string
          updated_at: string
          visibility: Database["public"]["Enums"]["event_visibility"]
        }
        ComputedFields: never
        Insert: {
          allow_guest_invites?: boolean
          approve_guests?: boolean
          capacity?: number | null
          categories?: string[]
          closing_reminders_sent?: number
          cost?: number | null
          cover_image?: string | null
          created_at?: string
          date_time?: string | null
          description?: string | null
          end_prompts_sent?: number
          ends_at?: string | null
          ends_at_auto?: boolean
          external_chat_link?: string | null
          host_id: string
          id?: string
          invite_code?: string
          location?: string | null
          location_lat?: number | null
          location_lng?: number | null
          location_type?: string
          location_updated_at?: string | null
          map_link?: string | null
          rsvp_by?: string | null
          rsvp_closed_notified?: boolean
          status?: string
          tags?: string[]
          title: string
          updated_at?: string
          visibility?: Database["public"]["Enums"]["event_visibility"]
        }
        Update: {
          allow_guest_invites?: boolean
          approve_guests?: boolean
          capacity?: number | null
          categories?: string[]
          closing_reminders_sent?: number
          cost?: number | null
          cover_image?: string | null
          created_at?: string
          date_time?: string | null
          description?: string | null
          end_prompts_sent?: number
          ends_at?: string | null
          ends_at_auto?: boolean
          external_chat_link?: string | null
          host_id?: string
          id?: string
          invite_code?: string
          location?: string | null
          location_lat?: number | null
          location_lng?: number | null
          location_type?: string
          location_updated_at?: string | null
          map_link?: string | null
          rsvp_by?: string | null
          rsvp_closed_notified?: boolean
          status?: string
          tags?: string[]
          title?: string
          updated_at?: string
          visibility?: Database["public"]["Enums"]["event_visibility"]
        }
        Relationships: [
          {
            foreignKeyName: "events_host_id_fkey"
            columns: ["host_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      follows: {
        Row: {
          created_at: string
          decided_at: string | null
          follower_id: string
          id: string
          status: Database["public"]["Enums"]["follow_status"]
          target_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          decided_at?: string | null
          follower_id: string
          id?: string
          status?: Database["public"]["Enums"]["follow_status"]
          target_id: string
        }
        Update: {
          created_at?: string
          decided_at?: string | null
          follower_id?: string
          id?: string
          status?: Database["public"]["Enums"]["follow_status"]
          target_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "follows_follower_id_fkey"
            columns: ["follower_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "follows_target_id_fkey"
            columns: ["target_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      invite_links: {
        Row: {
          code: string
          created_at: string
          event_id: string
          owner_id: string
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          event_id: string
          owner_id: string
        }
        Update: {
          code?: string
          created_at?: string
          event_id?: string
          owner_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "invite_links_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invite_links_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      login_attempts: {
        Row: {
          created_at: string
          id: number
          key: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: never
          key: string
        }
        Update: {
          created_at?: string
          id?: never
          key?: string
        }
        Relationships: []
      }
      media: {
        Row: {
          created_at: string
          event_id: string
          id: string
          reviewed_at: string | null
          thumbnail_url: string | null
          type: Database["public"]["Enums"]["media_type"]
          uploader_id: string
          url: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_id: string
          id?: string
          reviewed_at?: string | null
          thumbnail_url?: string | null
          type: Database["public"]["Enums"]["media_type"]
          uploader_id: string
          url: string
        }
        Update: {
          created_at?: string
          event_id?: string
          id?: string
          reviewed_at?: string | null
          thumbnail_url?: string | null
          type?: Database["public"]["Enums"]["media_type"]
          uploader_id?: string
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "media_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "media_uploader_id_fkey"
            columns: ["uploader_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      memories: {
        Row: {
          deleted: boolean
          event_id: string
          hidden: boolean
          photos: string[] | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          deleted?: boolean
          event_id: string
          hidden?: boolean
          photos?: string[] | null
          updated_at?: string
          user_id: string
        }
        Update: {
          deleted?: boolean
          event_id?: string
          hidden?: boolean
          photos?: string[] | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "memories_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "memories_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      memory_photos: {
        Row: {
          created_at: string
          event_id: string
          id: string
          url: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_id: string
          id?: string
          url: string
          user_id: string
        }
        Update: {
          created_at?: string
          event_id?: string
          id?: string
          url?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "memory_photos_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "memory_photos_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          actor_id: string | null
          announcement_id: string | null
          created_at: string
          id: string
          read: boolean
          related_event_id: string | null
          type: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          announcement_id?: string | null
          created_at?: string
          id?: string
          read?: boolean
          related_event_id?: string | null
          type: string
          user_id: string
        }
        Update: {
          actor_id?: string | null
          announcement_id?: string | null
          created_at?: string
          id?: string
          read?: boolean
          related_event_id?: string | null
          type?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_announcement_id_fkey"
            columns: ["announcement_id"]
            isOneToOne: false
            referencedRelation: "announcements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_related_event_id_fkey"
            columns: ["related_event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      push_tokens: {
        Row: {
          created_at: string
          platform: string | null
          token: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          platform?: string | null
          token: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          platform?: string | null
          token?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "push_tokens_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      reports: {
        Row: {
          created_at: string
          details: string | null
          id: string
          reason: string
          reporter_id: string | null
          status: string
          target_event_id: string | null
          target_photo: string | null
          target_user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          details?: string | null
          id?: string
          reason: string
          reporter_id?: string | null
          status?: string
          target_event_id?: string | null
          target_photo?: string | null
          target_user_id?: string | null
        }
        Update: {
          created_at?: string
          details?: string | null
          id?: string
          reason?: string
          reporter_id?: string | null
          status?: string
          target_event_id?: string | null
          target_photo?: string | null
          target_user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "reports_reporter_id_fkey"
            columns: ["reporter_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reports_target_event_id_fkey"
            columns: ["target_event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reports_target_user_id_fkey"
            columns: ["target_user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      rsvp_answers: {
        Row: {
          created_at: string
          id: string
          option_id: string | null
          question_id: string
          rsvp_id: string
          text_answer: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          option_id?: string | null
          question_id: string
          rsvp_id: string
          text_answer?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          option_id?: string | null
          question_id?: string
          rsvp_id?: string
          text_answer?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "rsvp_answers_option_id_fkey"
            columns: ["option_id"]
            isOneToOne: false
            referencedRelation: "event_question_options"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rsvp_answers_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "event_questions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rsvp_answers_rsvp_id_fkey"
            columns: ["rsvp_id"]
            isOneToOne: false
            referencedRelation: "rsvps"
            referencedColumns: ["id"]
          },
        ]
      }
      rsvps: {
        Row: {
          created_at: string
          event_id: string
          id: string
          paid_at: string | null
          removed_at: string | null
          status: Database["public"]["Enums"]["rsvp_status"]
          updated_at: string
          user_id: string
          waitlist_position: number | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_id: string
          id?: string
          paid_at?: string | null
          removed_at?: string | null
          status?: Database["public"]["Enums"]["rsvp_status"]
          updated_at?: string
          user_id: string
          waitlist_position?: number | null
        }
        Update: {
          created_at?: string
          event_id?: string
          id?: string
          paid_at?: string | null
          removed_at?: string | null
          status?: Database["public"]["Enums"]["rsvp_status"]
          updated_at?: string
          user_id?: string
          waitlist_position?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "rsvps_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rsvps_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      seen_items: {
        Row: {
          item_key: string
          kind: string
          seen_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          item_key: string
          kind: string
          seen_at?: string
          user_id?: string
        }
        Update: {
          item_key?: string
          kind?: string
          seen_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "seen_items_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      staff: {
        Row: {
          created_at: string
          role: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          role: string
          user_id: string
        }
        Update: {
          created_at?: string
          role?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_log: {
        Row: {
          action: string
          created_at: string
          details: Json | null
          id: number
          report_id: string | null
          staff_id: string | null
          target_event_id: string | null
          target_user_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          details?: Json | null
          id?: never
          report_id?: string | null
          staff_id?: string | null
          target_event_id?: string | null
          target_user_id?: string | null
        }
        Update: {
          action?: string
          created_at?: string
          details?: Json | null
          id?: never
          report_id?: string | null
          staff_id?: string | null
          target_event_id?: string | null
          target_user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "staff_log_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      users: {
        Row: {
          account_type: Database["public"]["Enums"]["account_type"]
          avatar_url: string | null
          bio: string | null
          city: string | null
          created_at: string
          email: string | null
          has_password: boolean
          id: string
          instagram: string | null
          is_private: boolean
          last_seen_friends_at: string | null
          last_seen_invites_at: string | null
          linkedin: string | null
          name: string
          onboarded_at: string | null
          terms_accepted_at: string | null
          username: string | null
          verified_at: string | null
        }
        ComputedFields: never
        Insert: {
          account_type?: Database["public"]["Enums"]["account_type"]
          avatar_url?: string | null
          bio?: string | null
          city?: string | null
          created_at?: string
          email?: string | null
          has_password?: boolean
          id: string
          instagram?: string | null
          is_private?: boolean
          last_seen_friends_at?: string | null
          last_seen_invites_at?: string | null
          linkedin?: string | null
          name?: string
          onboarded_at?: string | null
          terms_accepted_at?: string | null
          username?: string | null
          verified_at?: string | null
        }
        Update: {
          account_type?: Database["public"]["Enums"]["account_type"]
          avatar_url?: string | null
          bio?: string | null
          city?: string | null
          created_at?: string
          email?: string | null
          has_password?: boolean
          id?: string
          instagram?: string | null
          is_private?: boolean
          last_seen_friends_at?: string | null
          last_seen_invites_at?: string | null
          linkedin?: string | null
          name?: string
          onboarded_at?: string | null
          terms_accepted_at?: string | null
          username?: string | null
          verified_at?: string | null
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      add_memory_photo: {
        Args: { p_event: string; p_url: string }
        Returns: undefined
      }
      add_to_past_event: {
        Args: { p_event: string; p_people: string[] }
        Returns: number
      }
      answer_past_event: {
        Args: { p_event: string; p_went: boolean }
        Returns: undefined
      }
      can_invite_to_event: {
        Args: { target_event_id: string }
        Returns: boolean
      }
      can_read_event_media: { Args: { p_name: string }; Returns: boolean }
      can_view_event: { Args: { target_event_id: string }; Returns: boolean }
      check_account: { Args: { lookup_email: string }; Returns: Json }
      delete_from_archive: { Args: { p_event: string }; Returns: string[] }
      delete_memory_photo: {
        Args: { p_event: string; p_url: string }
        Returns: undefined
      }
      delete_my_account: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      end_event: { Args: { p_event: string }; Returns: undefined }
      export_my_data: { Args: Record<PropertyKey, never>; Returns: Json }
      follow_user: { Args: { p_target: string }; Returns: string }
      generate_invite_code: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      get_category_order: { Args: Record<PropertyKey, never>; Returns: Json }
      get_event_participants: { Args: { p_event_id: string }; Returns: Json }
      get_event_social: { Args: { p_event_id: string }; Returns: Json }
      get_explore_events: {
        Args: {
          p_categories?: string[]
          p_free?: boolean
          p_from?: string
          p_limit?: number
          p_order?: string
          p_tag?: string
          p_to?: string
        }
        Returns: Json
      }
      get_followers: {
        Args: { p_limit?: number; p_offset?: number; p_user: string }
        Returns: Json
      }
      get_home_feed: { Args: { p_limit?: number }; Returns: Json }
      get_invite_code: { Args: { p_event: string }; Returns: string }
      get_invite_preview: { Args: { code: string }; Returns: Json }
      get_invite_status: { Args: { p_code: string }; Returns: Json }
      get_memory: { Args: { p_event: string }; Returns: Json }
      get_my_all_events: {
        Args: { p_limit?: number; p_offset?: number }
        Returns: Json
      }
      get_my_going: { Args: Record<PropertyKey, never>; Returns: Json }
      get_my_invites: { Args: Record<PropertyKey, never>; Returns: Json }
      get_my_profile: {
        Args: Record<PropertyKey, never>
        Returns: {
          account_type: Database["public"]["Enums"]["account_type"]
          avatar_url: string | null
          bio: string | null
          city: string | null
          created_at: string
          email: string | null
          has_password: boolean
          id: string
          instagram: string | null
          is_private: boolean
          last_seen_friends_at: string | null
          last_seen_invites_at: string | null
          linkedin: string | null
          name: string
          onboarded_at: string | null
          terms_accepted_at: string | null
          username: string | null
          verified_at: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "users"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      get_past_invite: { Args: { p_event: string }; Returns: Json }
      get_planner: { Args: { p_from: string; p_to: string }; Returns: Json }
      get_popular_tags: {
        Args: { p_limit?: number; p_prefix: string }
        Returns: {
          tag: string
          uses: number
        }[]
      }
      get_profile: { Args: { p_user: string }; Returns: Json }
      get_profile_events: {
        Args: {
          p_limit?: number
          p_offset?: number
          p_user: string
          p_when: string
        }
        Returns: Json
      }
      get_suggested_orgs: {
        Args: { p_limit?: number }
        Returns: {
          account_type: Database["public"]["Enums"]["account_type"]
          avatar_url: string
          bio: string
          friends_follow: number
          id: string
          name: string
          top_category: string
          username: string
        }[]
      }
      is_blocked_between: { Args: { a: string; b: string }; Returns: boolean }
      is_event_host: { Args: { target_event_id: string }; Returns: boolean }
      is_my_event_media_url: { Args: { p_url: string }; Returns: boolean }
      join_event_by_code: { Args: { code: string }; Returns: string }
      keep_event_photos: {
        Args: { p_event: string; p_ids?: string[] }
        Returns: undefined
      }
      let_back_in: {
        Args: { p_event: string; p_user: string }
        Returns: undefined
      }
      let_in_from_waitlist: {
        Args: { p_event: string; p_user: string }
        Returns: undefined
      }
      mark_paid: {
        Args: { p_event: string; p_paid: boolean }
        Returns: undefined
      }
      my_event_photo_count: { Args: { p_event: string }; Returns: number }
      my_staff_role: { Args: Record<PropertyKey, never>; Returns: string }
      refuse_banned_requests: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      register_push_token: {
        Args: { p_platform: string; p_token: string }
        Returns: undefined
      }
      remind_guest: {
        Args: { p_event: string; p_user: string }
        Returns: undefined
      }
      remind_pending: { Args: { p_event: string }; Returns: number }
      remove_follower: { Args: { p_follower: string }; Returns: undefined }
      remove_guest: {
        Args: { p_event: string; p_user: string }
        Returns: undefined
      }
      reset_invite_code: { Args: { p_event: string }; Returns: string }
      respond_to_join_request: {
        Args: { p_accept: boolean; p_event: string; p_user: string }
        Returns: undefined
      }
      respond_to_request: {
        Args: { p_accept: boolean; p_requester: string }
        Returns: string
      }
      restore_to_archive: { Args: { p_event: string }; Returns: undefined }
      rsvp_with_answers: {
        Args: { p_answers: Json; p_event_id: string }
        Returns: Json
      }
      save_event: {
        Args: { p_event: Json; p_questions?: Json }
        Returns: string
      }
      save_memory: {
        Args: { p_event: string; p_hidden: boolean; p_photos: string[] }
        Returns: undefined
      }
      save_rsvp_answers: {
        Args: { p_answers: Json; p_event_id: string }
        Returns: undefined
      }
      set_guest_paid: {
        Args: { p_event: string; p_paid: boolean; p_user: string }
        Returns: undefined
      }
      set_rsvp: {
        Args: {
          p_event_id: string
          p_status: Database["public"]["Enums"]["rsvp_status"]
        }
        Returns: Json
      }
      staff_act_on_report: {
        Args: {
          p_ban?: boolean
          p_ban_reason?: string
          p_clear_profile?: boolean
          p_delete?: boolean
          p_report: string
        }
        Returns: Json
      }
      staff_ban: {
        Args: { p_reason: string; p_user: string }
        Returns: undefined
      }
      staff_delete_content: { Args: { p_report: string }; Returns: Json }
      staff_find_user: { Args: { p_username: string }; Returns: Json }
      staff_get_bans: { Args: Record<PropertyKey, never>; Returns: Json }
      staff_get_log: { Args: { p_limit?: number }; Returns: Json }
      staff_get_reports: {
        Args: { p_limit?: number; p_status?: string }
        Returns: Json
      }
      staff_list: { Args: Record<PropertyKey, never>; Returns: Json }
      staff_set_report_status: {
        Args: { p_report: string; p_status: string }
        Returns: undefined
      }
      staff_unban: { Args: { p_user: string }; Returns: undefined }
      storage_orphans: {
        Args: { p_min_age?: string }
        Returns: {
          bucket: string
          created_at: string
          name: string
          size: number
        }[]
      }
      unfollow_user: { Args: { p_target: string }; Returns: string }
      unregister_push_token: { Args: { p_token: string }; Returns: undefined }
    }
    Enums: {
      account_type: "individual" | "org"
      event_visibility: "public" | "followers" | "private"
      follow_status: "pending" | "accepted" | "rejected"
      media_type: "photo" | "video"
      question_type: "short" | "mc" | "check"
      rsvp_status: "yes" | "no" | "maybe" | "requested" | "refused"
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
      account_type: ["individual", "org"],
      event_visibility: ["public", "followers", "private"],
      follow_status: ["pending", "accepted", "rejected"],
      media_type: ["photo", "video"],
      question_type: ["short", "mc", "check"],
      rsvp_status: ["yes", "no", "maybe", "requested", "refused"],
    },
  },
} as const
