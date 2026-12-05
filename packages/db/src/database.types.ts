
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "attendee_types": {
                  Row: {
                    "created_at": string,"id": string,"name": string,"organisation_id": string,"sort_order": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"name": string,"organisation_id": string,"sort_order"?: number
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"name"?: string,"organisation_id"?: string,"sort_order"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "attendee_types_organisation_id_organisations_id_fk"
      columns: ["organisation_id"]
isOneToOne: false
      referencedRelation: "organisations"
      referencedColumns: ["id"]
    }
                  ]
                },"bookmarks": {
                  Row: {
                    "created_at": string,"event_id": string,"organisation_id": string,"session_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"event_id": string,"organisation_id": string,"session_id": string,"user_id"?: string
                  }
                  Update: {
                    "created_at"?: string,"event_id"?: string,"organisation_id"?: string,"session_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "bookmarks_event_fk"
      columns: ["organisation_id","event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["organisation_id","id"]
    },{
      foreignKeyName: "bookmarks_session_fk"
      columns: ["event_id","session_id"]
isOneToOne: false
      referencedRelation: "sessions"
      referencedColumns: ["event_id","id"]
    }
                  ]
                },"email_verification_challenges": {
                  Row: {
                    "attempts": number,"code_hash": string,"consumed_at": string | null,"created_at": string,"email": string,"expires_at": string,"id": string,"user_id": string,"voided_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "attempts"?: number,"code_hash": string,"consumed_at"?: string | null,"created_at"?: string,"email": string,"expires_at": string,"id"?: string,"user_id": string,"voided_at"?: string | null
                  }
                  Update: {
                    "attempts"?: number,"code_hash"?: string,"consumed_at"?: string | null,"created_at"?: string,"email"?: string,"expires_at"?: string,"id"?: string,"user_id"?: string,"voided_at"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"event_labels": {
                  Row: {
                    "created_at": string,"event_id": string,"id": string,"key": string,"organisation_id": string,"updated_at": string,"updated_by": string | null,"value": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"event_id": string,"id"?: string,"key": string,"organisation_id": string,"updated_at"?: string,"updated_by"?: string | null,"value": string
                  }
                  Update: {
                    "created_at"?: string,"event_id"?: string,"id"?: string,"key"?: string,"organisation_id"?: string,"updated_at"?: string,"updated_by"?: string | null,"value"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "event_labels_event_fk"
      columns: ["organisation_id","event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["organisation_id","id"]
    }
                  ]
                },"event_memberships": {
                  Row: {
                    "anonymised_at": string | null,"attendee_type_id": string | null,"created_at": string,"email": string | null,"event_id": string,"id": string,"organisation_id": string,"roles": (string)[],"updated_at": string,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "anonymised_at"?: string | null,"attendee_type_id"?: string | null,"created_at"?: string,"email"?: string | null,"event_id": string,"id"?: string,"organisation_id": string,"roles": (string)[],"updated_at"?: string,"user_id"?: string | null
                  }
                  Update: {
                    "anonymised_at"?: string | null,"attendee_type_id"?: string | null,"created_at"?: string,"email"?: string | null,"event_id"?: string,"id"?: string,"organisation_id"?: string,"roles"?: (string)[],"updated_at"?: string,"user_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "event_memberships_attendee_type_fk"
      columns: ["organisation_id","attendee_type_id"]
isOneToOne: false
      referencedRelation: "attendee_types"
      referencedColumns: ["organisation_id","id"]
    },{
      foreignKeyName: "event_memberships_event_fk"
      columns: ["organisation_id","event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["organisation_id","id"]
    }
                  ]
                },"events": {
                  Row: {
                    "accent_colour": string | null,"banner_path": string | null,"created_at": string,"end_date": string,"feedback_window_hours": number,"id": string,"logo_path": string | null,"name": string,"organisation_id": string,"primary_colour": string | null,"slug": string,"start_date": string,"status": string,"timezone": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "accent_colour"?: string | null,"banner_path"?: string | null,"created_at"?: string,"end_date": string,"feedback_window_hours"?: number,"id"?: string,"logo_path"?: string | null,"name": string,"organisation_id": string,"primary_colour"?: string | null,"slug": string,"start_date": string,"status"?: string,"timezone": string,"updated_at"?: string
                  }
                  Update: {
                    "accent_colour"?: string | null,"banner_path"?: string | null,"created_at"?: string,"end_date"?: string,"feedback_window_hours"?: number,"id"?: string,"logo_path"?: string | null,"name"?: string,"organisation_id"?: string,"primary_colour"?: string | null,"slug"?: string,"start_date"?: string,"status"?: string,"timezone"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "events_organisation_id_organisations_id_fk"
      columns: ["organisation_id"]
isOneToOne: false
      referencedRelation: "organisations"
      referencedColumns: ["id"]
    }
                  ]
                },"faq_entries": {
                  Row: {
                    "answer_md": string,"created_at": string,"event_id": string,"group_id": string,"id": string,"is_published": boolean,"organisation_id": string,"question": string,"sort_order": number,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "answer_md": string,"created_at"?: string,"event_id": string,"group_id": string,"id"?: string,"is_published"?: boolean,"organisation_id": string,"question": string,"sort_order"?: number,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "answer_md"?: string,"created_at"?: string,"event_id"?: string,"group_id"?: string,"id"?: string,"is_published"?: boolean,"organisation_id"?: string,"question"?: string,"sort_order"?: number,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "faq_entries_event_fk"
      columns: ["organisation_id","event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["organisation_id","id"]
    },{
      foreignKeyName: "faq_entries_group_fk"
      columns: ["event_id","group_id"]
isOneToOne: false
      referencedRelation: "faq_groups"
      referencedColumns: ["event_id","id"]
    }
                  ]
                },"faq_groups": {
                  Row: {
                    "created_at": string,"event_id": string,"id": string,"is_published": boolean,"organisation_id": string,"sort_order": number,"title": string,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"event_id": string,"id"?: string,"is_published"?: boolean,"organisation_id": string,"sort_order"?: number,"title": string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"event_id"?: string,"id"?: string,"is_published"?: boolean,"organisation_id"?: string,"sort_order"?: number,"title"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "faq_groups_event_fk"
      columns: ["organisation_id","event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["organisation_id","id"]
    }
                  ]
                },"info_pages": {
                  Row: {
                    "body_md": string,"created_at": string,"event_id": string,"id": string,"is_published": boolean,"organisation_id": string,"slug": string,"sort_order": number,"title": string,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "body_md": string,"created_at"?: string,"event_id": string,"id"?: string,"is_published"?: boolean,"organisation_id": string,"slug": string,"sort_order"?: number,"title": string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "body_md"?: string,"created_at"?: string,"event_id"?: string,"id"?: string,"is_published"?: boolean,"organisation_id"?: string,"slug"?: string,"sort_order"?: number,"title"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "info_pages_event_fk"
      columns: ["organisation_id","event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["organisation_id","id"]
    }
                  ]
                },"organisations": {
                  Row: {
                    "created_at": string,"id": string,"name": string,"slug": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"name": string,"slug": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"name"?: string,"slug"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"poll_options": {
                  Row: {
                    "created_at": string,"event_id": string,"id": string,"label": string,"organisation_id": string,"poll_id": string,"sort_order": number,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"event_id": string,"id"?: string,"label": string,"organisation_id": string,"poll_id": string,"sort_order"?: number,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"event_id"?: string,"id"?: string,"label"?: string,"organisation_id"?: string,"poll_id"?: string,"sort_order"?: number,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "poll_options_event_fk"
      columns: ["organisation_id","event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["organisation_id","id"]
    },{
      foreignKeyName: "poll_options_poll_fk"
      columns: ["event_id","poll_id"]
isOneToOne: false
      referencedRelation: "polls"
      referencedColumns: ["event_id","id"]
    }
                  ]
                },"poll_votes": {
                  Row: {
                    "created_at": string,"event_id": string,"option_id": string,"organisation_id": string,"poll_id": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"event_id": string,"option_id": string,"organisation_id": string,"poll_id": string,"updated_at"?: string,"user_id"?: string
                  }
                  Update: {
                    "created_at"?: string,"event_id"?: string,"option_id"?: string,"organisation_id"?: string,"poll_id"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "poll_votes_event_fk"
      columns: ["organisation_id","event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["organisation_id","id"]
    },{
      foreignKeyName: "poll_votes_option_fk"
      columns: ["poll_id","option_id"]
isOneToOne: false
      referencedRelation: "poll_options"
      referencedColumns: ["poll_id","id"]
    },{
      foreignKeyName: "poll_votes_poll_fk"
      columns: ["event_id","poll_id"]
isOneToOne: false
      referencedRelation: "polls"
      referencedColumns: ["event_id","id"]
    }
                  ]
                },"polls": {
                  Row: {
                    "allow_vote_change": boolean,"created_at": string,"end_at": string | null,"event_id": string,"id": string,"organisation_id": string,"published_at": string | null,"question": string,"results_visibility": string,"session_id": string | null,"start_at": string | null,"status": string,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "allow_vote_change"?: boolean,"created_at"?: string,"end_at"?: string | null,"event_id": string,"id"?: string,"organisation_id": string,"published_at"?: string | null,"question": string,"results_visibility"?: string,"session_id"?: string | null,"start_at"?: string | null,"status"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "allow_vote_change"?: boolean,"created_at"?: string,"end_at"?: string | null,"event_id"?: string,"id"?: string,"organisation_id"?: string,"published_at"?: string | null,"question"?: string,"results_visibility"?: string,"session_id"?: string | null,"start_at"?: string | null,"status"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "polls_event_fk"
      columns: ["organisation_id","event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["organisation_id","id"]
    },{
      foreignKeyName: "polls_session_fk"
      columns: ["event_id","session_id"]
isOneToOne: false
      referencedRelation: "sessions"
      referencedColumns: ["event_id","id"]
    }
                  ]
                },"profile_private": {
                  Row: {
                    "preferences": NonNullable<Json>,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "preferences"?: NonNullable<Json>,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "preferences"?: NonNullable<Json>,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"profiles": {
                  Row: {
                    "avatar_path": string | null,"bio": string | null,"company": string | null,"created_at": string,"display_name": string | null,"job_title": string | null,"linkedin_handle": string | null,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "avatar_path"?: string | null,"bio"?: string | null,"company"?: string | null,"created_at"?: string,"display_name"?: string | null,"job_title"?: string | null,"linkedin_handle"?: string | null,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "avatar_path"?: string | null,"bio"?: string | null,"company"?: string | null,"created_at"?: string,"display_name"?: string | null,"job_title"?: string | null,"linkedin_handle"?: string | null,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"rooms": {
                  Row: {
                    "created_at": string,"event_id": string,"id": string,"name": string,"organisation_id": string,"sort_order": number,"updated_at": string,"updated_by": string | null,"venue_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"event_id": string,"id"?: string,"name": string,"organisation_id": string,"sort_order"?: number,"updated_at"?: string,"updated_by"?: string | null,"venue_id"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"event_id"?: string,"id"?: string,"name"?: string,"organisation_id"?: string,"sort_order"?: number,"updated_at"?: string,"updated_by"?: string | null,"venue_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "rooms_event_fk"
      columns: ["organisation_id","event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["organisation_id","id"]
    },{
      foreignKeyName: "rooms_venue_fk"
      columns: ["event_id","venue_id"]
isOneToOne: false
      referencedRelation: "venues"
      referencedColumns: ["event_id","id"]
    }
                  ]
                },"session_feedback": {
                  Row: {
                    "comment": string | null,"created_at": string,"event_id": string,"organisation_id": string,"rating": number,"session_id": string,"submitted_at": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "comment"?: string | null,"created_at"?: string,"event_id": string,"organisation_id": string,"rating": number,"session_id": string,"submitted_at"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Update: {
                    "comment"?: string | null,"created_at"?: string,"event_id"?: string,"organisation_id"?: string,"rating"?: number,"session_id"?: string,"submitted_at"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "session_feedback_event_fk"
      columns: ["organisation_id","event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["organisation_id","id"]
    },{
      foreignKeyName: "session_feedback_session_fk"
      columns: ["event_id","session_id"]
isOneToOne: false
      referencedRelation: "sessions"
      referencedColumns: ["event_id","id"]
    }
                  ]
                },"session_speakers": {
                  Row: {
                    "created_at": string,"event_id": string,"organisation_id": string,"session_id": string,"sort_order": number,"speaker_id": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"event_id": string,"organisation_id": string,"session_id": string,"sort_order"?: number,"speaker_id": string,"updated_by"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"event_id"?: string,"organisation_id"?: string,"session_id"?: string,"sort_order"?: number,"speaker_id"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "session_speakers_event_fk"
      columns: ["organisation_id","event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["organisation_id","id"]
    },{
      foreignKeyName: "session_speakers_session_fk"
      columns: ["event_id","session_id"]
isOneToOne: false
      referencedRelation: "sessions"
      referencedColumns: ["event_id","id"]
    },{
      foreignKeyName: "session_speakers_speaker_fk"
      columns: ["event_id","speaker_id"]
isOneToOne: false
      referencedRelation: "speakers"
      referencedColumns: ["event_id","id"]
    }
                  ]
                },"session_types": {
                  Row: {
                    "created_at": string,"event_id": string,"id": string,"name": string,"organisation_id": string,"sort_order": number,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"event_id": string,"id"?: string,"name": string,"organisation_id": string,"sort_order"?: number,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"event_id"?: string,"id"?: string,"name"?: string,"organisation_id"?: string,"sort_order"?: number,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "session_types_event_fk"
      columns: ["organisation_id","event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["organisation_id","id"]
    }
                  ]
                },"sessions": {
                  Row: {
                    "abstract_md": string | null,"created_at": string,"end_at": string,"event_id": string,"feedback_code": string,"id": string,"is_published": boolean,"organisation_id": string,"room_id": string | null,"session_type_id": string | null,"sort_order": number,"start_at": string,"title": string,"track_id": string | null,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "abstract_md"?: string | null,"created_at"?: string,"end_at": string,"event_id": string,"feedback_code"?: string,"id"?: string,"is_published"?: boolean,"organisation_id": string,"room_id"?: string | null,"session_type_id"?: string | null,"sort_order"?: number,"start_at": string,"title": string,"track_id"?: string | null,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "abstract_md"?: string | null,"created_at"?: string,"end_at"?: string,"event_id"?: string,"feedback_code"?: string,"id"?: string,"is_published"?: boolean,"organisation_id"?: string,"room_id"?: string | null,"session_type_id"?: string | null,"sort_order"?: number,"start_at"?: string,"title"?: string,"track_id"?: string | null,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "sessions_event_fk"
      columns: ["organisation_id","event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["organisation_id","id"]
    },{
      foreignKeyName: "sessions_room_fk"
      columns: ["event_id","room_id"]
isOneToOne: false
      referencedRelation: "rooms"
      referencedColumns: ["event_id","id"]
    },{
      foreignKeyName: "sessions_session_type_fk"
      columns: ["event_id","session_type_id"]
isOneToOne: false
      referencedRelation: "session_types"
      referencedColumns: ["event_id","id"]
    },{
      foreignKeyName: "sessions_track_fk"
      columns: ["event_id","track_id"]
isOneToOne: false
      referencedRelation: "tracks"
      referencedColumns: ["event_id","id"]
    }
                  ]
                },"speakers": {
                  Row: {
                    "bio_md": string | null,"company": string | null,"created_at": string,"event_id": string,"id": string,"is_published": boolean,"job_title": string | null,"name": string,"organisation_id": string,"sort_order": number,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "bio_md"?: string | null,"company"?: string | null,"created_at"?: string,"event_id": string,"id"?: string,"is_published"?: boolean,"job_title"?: string | null,"name": string,"organisation_id": string,"sort_order"?: number,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "bio_md"?: string | null,"company"?: string | null,"created_at"?: string,"event_id"?: string,"id"?: string,"is_published"?: boolean,"job_title"?: string | null,"name"?: string,"organisation_id"?: string,"sort_order"?: number,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "speakers_event_fk"
      columns: ["organisation_id","event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["organisation_id","id"]
    }
                  ]
                },"sponsor_memberships": {
                  Row: {
                    "created_at": string,"event_id": string,"id": string,"organisation_id": string,"role": string,"sponsor_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"event_id": string,"id"?: string,"organisation_id": string,"role": string,"sponsor_id": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"event_id"?: string,"id"?: string,"organisation_id"?: string,"role"?: string,"sponsor_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "sponsor_memberships_event_fk"
      columns: ["organisation_id","event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["organisation_id","id"]
    },{
      foreignKeyName: "sponsor_memberships_event_membership_fk"
      columns: ["event_id","user_id"]
isOneToOne: false
      referencedRelation: "event_memberships"
      referencedColumns: ["event_id","user_id"]
    },{
      foreignKeyName: "sponsor_memberships_sponsor_fk"
      columns: ["event_id","sponsor_id"]
isOneToOne: false
      referencedRelation: "sponsors"
      referencedColumns: ["event_id","id"]
    }
                  ]
                },"sponsors": {
                  Row: {
                    "created_at": string,"event_id": string,"id": string,"name": string,"organisation_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"event_id": string,"id"?: string,"name": string,"organisation_id": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"event_id"?: string,"id"?: string,"name"?: string,"organisation_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "sponsors_event_fk"
      columns: ["organisation_id","event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["organisation_id","id"]
    }
                  ]
                },"tracks": {
                  Row: {
                    "created_at": string,"event_id": string,"id": string,"name": string,"organisation_id": string,"sort_order": number,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"event_id": string,"id"?: string,"name": string,"organisation_id": string,"sort_order"?: number,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"event_id"?: string,"id"?: string,"name"?: string,"organisation_id"?: string,"sort_order"?: number,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "tracks_event_fk"
      columns: ["organisation_id","event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["organisation_id","id"]
    }
                  ]
                },"user_emails": {
                  Row: {
                    "created_at": string,"email": string,"id": string,"user_id": string,"verified_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"email": string,"id"?: string,"user_id": string,"verified_at"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"email"?: string,"id"?: string,"user_id"?: string,"verified_at"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"venues": {
                  Row: {
                    "address": string | null,"created_at": string,"event_id": string,"id": string,"is_published": boolean,"name": string,"notes_md": string | null,"organisation_id": string,"sort_order": number,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "address"?: string | null,"created_at"?: string,"event_id": string,"id"?: string,"is_published"?: boolean,"name": string,"notes_md"?: string | null,"organisation_id": string,"sort_order"?: number,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "address"?: string | null,"created_at"?: string,"event_id"?: string,"id"?: string,"is_published"?: boolean,"name"?: string,"notes_md"?: string | null,"organisation_id"?: string,"sort_order"?: number,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "venues_event_fk"
      columns: ["organisation_id","event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["organisation_id","id"]
    }
                  ]
                }
          }
          Views: {
            "session_feedback_summary": {
                  Row: {
                    "average_rating": number | null,"event_id": string,"feedback_count": number | null,"session_id": string
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "session_feedback_session_fk"
      columns: ["event_id","session_id"]
isOneToOne: false
      referencedRelation: "sessions"
      referencedColumns: ["event_id","id"]
    }
                  ]
                }
          }
          Functions: {
            "cast_poll_vote":
{ Args: { "p_option": string,"p_poll": string }; Returns: {
              "created_at": string,
"event_id": string,
"option_id": string,
"organisation_id": string,
"poll_id": string,
"updated_at": string,
"user_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "poll_votes"
        isOneToOne: true
        isSetofReturn: false
      } },
"poll_results":
{ Args: { "p_poll": string }; Returns: {
              "option_id": string,"votes": number
            }[]
                           },
"regenerate_feedback_code":
{ Args: { "p_session_id": string }; Returns: string
                           },
"set_session_speakers":
{ Args: { "p_session_id": string,"p_speaker_ids": (string)[] }; Returns: number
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

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            
          }
        }
} as const
