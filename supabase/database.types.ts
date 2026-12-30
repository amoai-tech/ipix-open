
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {

  "public": {
          Tables: {
            "brand_intake_drafts": {
                  Row: {
                    "brand_id": string,"created_at": string,"draft_hash": string,"draft_profile": NonNullable<Json>,"draft_scores": NonNullable<Json>,"id": string,"revision": number,"staged_by": string | null,"workflow_run_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "brand_id": string,"created_at"?: string,"draft_hash": string,"draft_profile": NonNullable<Json>,"draft_scores": NonNullable<Json>,"id"?: string,"revision": number,"staged_by"?: string | null,"workflow_run_id": string
                  }
                  Update: {
                    "brand_id"?: string,"created_at"?: string,"draft_hash"?: string,"draft_profile"?: NonNullable<Json>,"draft_scores"?: NonNullable<Json>,"id"?: string,"revision"?: number,"staged_by"?: string | null,"workflow_run_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "brand_intake_drafts_brand_id_fkey"
      columns: ["brand_id"]
isOneToOne: false
      referencedRelation: "brands"
      referencedColumns: ["id"]
    }
                  ]
                },"brand_profile_approvals": {
                  Row: {
                    "brand_id": string,"decided_at": string,"decided_by": string | null,"decision": string,"draft_id": string,"id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "brand_id": string,"decided_at"?: string,"decided_by"?: string | null,"decision": string,"draft_id": string,"id"?: string
                  }
                  Update: {
                    "brand_id"?: string,"decided_at"?: string,"decided_by"?: string | null,"decision"?: string,"draft_id"?: string,"id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "brand_profile_approvals_brand_id_draft_id_fkey"
      columns: ["brand_id","draft_id"]
isOneToOne: false
      referencedRelation: "brand_intake_drafts"
      referencedColumns: ["brand_id","id"]
    }
                  ]
                },"brand_scores": {
                  Row: {
                    "approval_id": string,"brand_id": string,"details": NonNullable<Json>,"score": number,"score_type": string,"score_version": number,"source": string
                  }
                  ComputedFields: never
                  Insert: {
                    "approval_id": string,"brand_id": string,"details": NonNullable<Json>,"score": number,"score_type": string,"score_version": number,"source": string
                  }
                  Update: {
                    "approval_id"?: string,"brand_id"?: string,"details"?: NonNullable<Json>,"score"?: number,"score_type"?: string,"score_version"?: number,"source"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "brand_scores_brand_id_approval_id_fkey"
      columns: ["brand_id","approval_id"]
isOneToOne: false
      referencedRelation: "brand_profile_approvals"
      referencedColumns: ["brand_id","id"]
    }
                  ]
                },"brands": {
                  Row: {
                    "ai_profile": NonNullable<Json>,"ai_profile_draft": Json | null,"analysis_lock_token": string | null,"analysis_locked_at": string | null,"approved_by": string | null,"approved_draft_hash": string | null,"approved_profile_at": string | null,"approved_profile_version": number | null,"brand_url": string | null,"created_at": string,"creative_temperature_default": number,"id": string,"instagram_handle": string | null,"intake_status": Database["public"]['Enums']["brand_intake_status"],"name": string,"org_id": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "ai_profile"?: NonNullable<Json>,"ai_profile_draft"?: Json | null,"analysis_lock_token"?: string | null,"analysis_locked_at"?: string | null,"approved_by"?: string | null,"approved_draft_hash"?: string | null,"approved_profile_at"?: string | null,"approved_profile_version"?: number | null,"brand_url"?: string | null,"created_at"?: string,"creative_temperature_default"?: number,"id"?: string,"instagram_handle"?: string | null,"intake_status"?: Database["public"]['Enums']["brand_intake_status"],"name": string,"org_id": string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "ai_profile"?: NonNullable<Json>,"ai_profile_draft"?: Json | null,"analysis_lock_token"?: string | null,"analysis_locked_at"?: string | null,"approved_by"?: string | null,"approved_draft_hash"?: string | null,"approved_profile_at"?: string | null,"approved_profile_version"?: number | null,"brand_url"?: string | null,"created_at"?: string,"creative_temperature_default"?: number,"id"?: string,"instagram_handle"?: string | null,"intake_status"?: Database["public"]['Enums']["brand_intake_status"],"name"?: string,"org_id"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "brands_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"org_members": {
                  Row: {
                    "joined_at": string,"org_id": string,"role": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "joined_at"?: string,"org_id": string,"role"?: string,"user_id": string
                  }
                  Update: {
                    "joined_at"?: string,"org_id"?: string,"role"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "org_members_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"organizations": {
                  Row: {
                    "created_at": string,"description": string | null,"id": string,"logo_url": string | null,"name": string,"owner_id": string,"plan": string,"slug": string,"type": string,"updated_at": string,"website_url": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"description"?: string | null,"id"?: string,"logo_url"?: string | null,"name": string,"owner_id": string,"plan"?: string,"slug": string,"type": string,"updated_at"?: string,"website_url"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"description"?: string | null,"id"?: string,"logo_url"?: string | null,"name"?: string,"owner_id"?: string,"plan"?: string,"slug"?: string,"type"?: string,"updated_at"?: string,"website_url"?: string | null
                  }
                  Relationships: [

                  ]
                },"profiles": {
                  Row: {
                    "auth_provider": string | null,"avatar_url": string | null,"company_name": string | null,"created_at": string,"email": string,"full_name": string | null,"id": string,"onboarding_status": string,"phone": string | null,"provider_user_id": string | null,"role": Database["public"]['Enums']["user_role"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "auth_provider"?: string | null,"avatar_url"?: string | null,"company_name"?: string | null,"created_at"?: string,"email": string,"full_name"?: string | null,"id": string,"onboarding_status"?: string,"phone"?: string | null,"provider_user_id"?: string | null,"role"?: Database["public"]['Enums']["user_role"],"updated_at"?: string
                  }
                  Update: {
                    "auth_provider"?: string | null,"avatar_url"?: string | null,"company_name"?: string | null,"created_at"?: string,"email"?: string,"full_name"?: string | null,"id"?: string,"onboarding_status"?: string,"phone"?: string | null,"provider_user_id"?: string | null,"role"?: Database["public"]['Enums']["user_role"],"updated_at"?: string
                  }
                  Relationships: [

                  ]
                }
          }
          Views: Record<never, never>
          Functions: {
            "approve_brand_intelligence_draft":
{ Args: { "p_brand_id": string,"p_expected_draft_hash": string }; Returns: Json
                           },
"block_booking_space":
{ Args: { "p_ends_at": string,"p_resource_id": string,"p_starts_at": string }; Returns: Json
                           },
"decide_booking_request":
{ Args: { "p_decision": string,"p_idempotency_key": string,"p_note"?: string,"p_proposal_hash": string,"p_request_id": string,"p_revision": number }; Returns: Json
                           },
"decide_shoot_plan_revision":
{ Args: { "p_approval_id": string,"p_decision": string,"p_idempotency_key": string,"p_note"?: string,"p_plan_hash": string,"p_revision": number }; Returns: Json
                           },
"find_booking_spaces":
{ Args: { "p_date": string,"p_ends": string,"p_starts": string }; Returns: Json
                           },
"get_approved_brand_intelligence":
{ Args: { "p_brand_id": string }; Returns: Json
                           },
"get_booking_request":
{ Args: { "p_request_id": string }; Returns: Json
                           },
"get_brand_draft_snapshot":
{ Args: { "p_brand_id": string }; Returns: Json
                           },
"get_saved_shoot":
{ Args: { "p_shoot_id": string }; Returns: Json
                           },
"get_shoot_plan_approval":
{ Args: { "p_approval_id": string }; Returns: Json
                           },
"get_shoot_plan_approval_proof":
{ Args: { "p_approval_id": string }; Returns: Json
                           },
"list_booking_spaces":
{ Args: { "p_from"?: string,"p_to"?: string }; Returns: Json
                           },
"list_pending_booking_requests":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"list_shoot_reference_media":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"list_shoot_references":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"record_booking_response":
{ Args: { "p_evidence_ref": string,"p_idempotency_key": string,"p_request_id": string,"p_response": string,"p_revision": number }; Returns: Json
                           },
"record_openbot_activity":
{ Args: { "p_approvals": Json,"p_people": Json }; Returns: undefined
                           },
"reject_brand_intelligence_draft":
{ Args: { "p_brand_id": string,"p_expected_draft_hash": string }; Returns: Json
                           },
"save_approved_shoot":
{ Args: { "p_approval_id": string }; Returns: Json
                           },
"save_booking_space":
{ Args: { "p_expected_revision"?: number,"p_hours": Json,"p_name": string,"p_resource_id"?: string,"p_time_zone": string }; Returns: Json
                           },
"save_openbot_approved_shoot":
{ Args: { "p_payload": string,"p_signature": string }; Returns: Json
                           },
"stage_brand_intelligence_draft":
{ Args: { "p_brand_id": string,"p_profile": Json,"p_scores": Json,"p_staged_by": string,"p_workflow_run_id": string }; Returns: Json
                           },
"stage_shoot_plan_revision":
{ Args: { "p_agent_thread_id"?: string,"p_brand_id": string,"p_expires_at"?: string,"p_plan": Json,"p_staged_by": string,"p_workflow_run_id": string }; Returns: Json
                           },
"submit_booking_request":
{ Args: { "p_buffer_after_minutes"?: number,"p_buffer_before_minutes"?: number,"p_currency": string,"p_ends_at": string,"p_expected_revision"?: number,"p_idempotency_key": string,"p_price_expires_at": string,"p_price_minor": number,"p_request_id"?: string,"p_resource_id": string,"p_shoot_id"?: string,"p_starts_at": string }; Returns: Json
                           },
"submit_shoot_plan_proposal":
{ Args: { "p_payload": string,"p_signature": string }; Returns: Json
                           },
"unblock_booking_space":
{ Args: { "p_block_id": string,"p_resource_id": string }; Returns: Json
                           }
          }
          Enums: {
            "brand_intake_status": "brand_created"|"crawl_running"|"crawl_complete"|"analysis_running"|"scores_complete"|"ready"|"failed"|"draft_ready","user_role": "designer"|"studio_admin"|"organizer"|"photographer"|"model"|"attendee"|"admin"
          }
          CompositeTypes: Record<never, never>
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
    { schema: keyof DatabaseWithoutInternals },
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
  "public": {
          Enums: {
            "brand_intake_status": ["brand_created", "crawl_running", "crawl_complete", "analysis_running", "scores_complete", "ready", "failed", "draft_ready"],"user_role": ["designer", "studio_admin", "organizer", "photographer", "model", "attendee", "admin"]
          }
        }
} as const
