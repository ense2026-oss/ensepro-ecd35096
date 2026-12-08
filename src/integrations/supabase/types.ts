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
    PostgrestVersion: "14.4"
  }
  public: {
    Tables: {
      affiliations: {
        Row: {
          created_at: string
          id: string
          name: string
          parent_org_level_id: string | null
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name?: string
          parent_org_level_id?: string | null
          sort_order?: number
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          parent_org_level_id?: string | null
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "affiliations_parent_org_level_id_fkey"
            columns: ["parent_org_level_id"]
            isOneToOne: false
            referencedRelation: "org_levels"
            referencedColumns: ["id"]
          },
        ]
      }
      app_notifications: {
        Row: {
          action_label: string | null
          created_at: string
          description: string
          id: string
          is_read: boolean
          target_employee: string | null
          title: string
          type: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          action_label?: string | null
          created_at?: string
          description?: string
          id?: string
          is_read?: boolean
          target_employee?: string | null
          title?: string
          type?: string
          user_id: string
        }
        Update: {
          action_label?: string | null
          created_at?: string
          description?: string
          id?: string
          is_read?: boolean
          target_employee?: string | null
          title?: string
          type?: string
          user_id?: string
        }
        Relationships: []
      }
      approval_assignments: {
        Row: {
          approver_employee_id: string
          created_at: string
          employee_id: string
          id: string
          request_type: string
        }
        ComputedFields: never
        Insert: {
          approver_employee_id: string
          created_at?: string
          employee_id: string
          id?: string
          request_type?: string
        }
        Update: {
          approver_employee_id?: string
          created_at?: string
          employee_id?: string
          id?: string
          request_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "approval_assignments_approver_employee_id_fkey"
            columns: ["approver_employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "approval_assignments_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      approval_logs: {
        Row: {
          action: string
          approver_user_id: string
          created_at: string
          id: string
          request_id: string
          request_type: string
          tier: number
        }
        ComputedFields: never
        Insert: {
          action?: string
          approver_user_id: string
          created_at?: string
          id?: string
          request_id: string
          request_type?: string
          tier?: number
        }
        Update: {
          action?: string
          approver_user_id?: string
          created_at?: string
          id?: string
          request_id?: string
          request_type?: string
          tier?: number
        }
        Relationships: []
      }
      attendance_records: {
        Row: {
          check_in: string
          check_out: string
          created_at: string
          date: string
          employee_id: string
          id: string
          late: boolean
          ot_hours: number
          status: string
        }
        ComputedFields: never
        Insert: {
          check_in?: string
          check_out?: string
          created_at?: string
          date?: string
          employee_id: string
          id?: string
          late?: boolean
          ot_hours?: number
          status?: string
        }
        Update: {
          check_in?: string
          check_out?: string
          created_at?: string
          date?: string
          employee_id?: string
          id?: string
          late?: boolean
          ot_hours?: number
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "attendance_records_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      check_in_records: {
        Row: {
          check_in: string
          check_out: string | null
          created_at: string
          date: string
          employee_id: string
          id: string
          location: string
          ot_actual_in: string | null
          ot_actual_out: string | null
          remark: string | null
          source: string
          within_radius: boolean
        }
        ComputedFields: never
        Insert: {
          check_in?: string
          check_out?: string | null
          created_at?: string
          date?: string
          employee_id: string
          id?: string
          location?: string
          ot_actual_in?: string | null
          ot_actual_out?: string | null
          remark?: string | null
          source?: string
          within_radius?: boolean
        }
        Update: {
          check_in?: string
          check_out?: string | null
          created_at?: string
          date?: string
          employee_id?: string
          id?: string
          location?: string
          ot_actual_in?: string | null
          ot_actual_out?: string | null
          remark?: string | null
          source?: string
          within_radius?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "check_in_records_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      company_holidays: {
        Row: {
          created_at: string
          created_by: string | null
          date: string
          id: string
          is_paid: boolean
          name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          date: string
          id?: string
          is_paid?: boolean
          name?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          date?: string
          id?: string
          is_paid?: boolean
          name?: string
        }
        Relationships: []
      }
      company_settings: {
        Row: {
          id: string
          key: string
          updated_at: string
          value: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          id?: string
          key: string
          updated_at?: string
          value?: NonNullable<Json>
        }
        Update: {
          id?: string
          key?: string
          updated_at?: string
          value?: NonNullable<Json>
        }
        Relationships: []
      }
      contract_attachments: {
        Row: {
          contract_id: string
          file_name: string
          file_type: string
          file_url: string
          id: string
          uploaded_at: string
          uploaded_by: string
        }
        ComputedFields: never
        Insert: {
          contract_id: string
          file_name?: string
          file_type?: string
          file_url?: string
          id?: string
          uploaded_at?: string
          uploaded_by: string
        }
        Update: {
          contract_id?: string
          file_name?: string
          file_type?: string
          file_url?: string
          id?: string
          uploaded_at?: string
          uploaded_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "contract_attachments_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
        ]
      }
      contract_notifications: {
        Row: {
          contract_id: string
          created_at: string
          id: string
          is_read: boolean
          message: string
          recipient_id: string
        }
        ComputedFields: never
        Insert: {
          contract_id: string
          created_at?: string
          id?: string
          is_read?: boolean
          message?: string
          recipient_id: string
        }
        Update: {
          contract_id?: string
          created_at?: string
          id?: string
          is_read?: boolean
          message?: string
          recipient_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "contract_notifications_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
        ]
      }
      contract_settings: {
        Row: {
          default_executive_id: string | null
          id: string
          updated_at: string
          witness_count: number
        }
        ComputedFields: never
        Insert: {
          default_executive_id?: string | null
          id?: string
          updated_at?: string
          witness_count?: number
        }
        Update: {
          default_executive_id?: string | null
          id?: string
          updated_at?: string
          witness_count?: number
        }
        Relationships: []
      }
      contract_signatures: {
        Row: {
          contract_id: string
          id: string
          signature_data: string
          signature_type: string
          signed_at: string
          signer_id: string
          signer_role: string
        }
        ComputedFields: never
        Insert: {
          contract_id: string
          id?: string
          signature_data?: string
          signature_type?: string
          signed_at?: string
          signer_id: string
          signer_role?: string
        }
        Update: {
          contract_id?: string
          id?: string
          signature_data?: string
          signature_type?: string
          signed_at?: string
          signer_id?: string
          signer_role?: string
        }
        Relationships: [
          {
            foreignKeyName: "contract_signatures_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
        ]
      }
      contracts: {
        Row: {
          contract_number: string
          contract_type: string
          created_at: string
          created_by: string
          details: NonNullable<Json>
          employee_id: string
          end_date: string
          executive_id: string
          id: string
          salary: number
          start_date: string
          status: string
          title: string
          updated_at: string
          witness_1_id: string | null
          witness_2_id: string | null
        }
        ComputedFields: never
        Insert: {
          contract_number?: string
          contract_type?: string
          created_at?: string
          created_by: string
          details?: NonNullable<Json>
          employee_id: string
          end_date?: string
          executive_id: string
          id?: string
          salary?: number
          start_date?: string
          status?: string
          title?: string
          updated_at?: string
          witness_1_id?: string | null
          witness_2_id?: string | null
        }
        Update: {
          contract_number?: string
          contract_type?: string
          created_at?: string
          created_by?: string
          details?: NonNullable<Json>
          employee_id?: string
          end_date?: string
          executive_id?: string
          id?: string
          salary?: number
          start_date?: string
          status?: string
          title?: string
          updated_at?: string
          witness_1_id?: string | null
          witness_2_id?: string | null
        }
        Relationships: []
      }
      employee_custom_payroll_items: {
        Row: {
          amount: number
          created_at: string
          employee_id: string
          enabled: boolean
          id: string
          name: string
          type: string
        }
        ComputedFields: never
        Insert: {
          amount?: number
          created_at?: string
          employee_id: string
          enabled?: boolean
          id?: string
          name?: string
          type?: string
        }
        Update: {
          amount?: number
          created_at?: string
          employee_id?: string
          enabled?: boolean
          id?: string
          name?: string
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_custom_payroll_items_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_dayoff_overrides: {
        Row: {
          created_at: string
          created_by: string | null
          date: string
          employee_id: string
          id: string
          is_dayoff: boolean
          reason: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          date: string
          employee_id: string
          id?: string
          is_dayoff?: boolean
          reason?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          date?: string
          employee_id?: string
          id?: string
          is_dayoff?: boolean
          reason?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_dayoff_overrides_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_dayoff_patterns: {
        Row: {
          created_at: string
          created_by: string | null
          effective_from: string
          effective_to: string | null
          employee_id: string
          id: string
          note: string
          updated_at: string
          weekdays: number[]
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          effective_from?: string
          effective_to?: string | null
          employee_id: string
          id?: string
          note?: string
          updated_at?: string
          weekdays?: number[]
        }
        Update: {
          created_at?: string
          created_by?: string | null
          effective_from?: string
          effective_to?: string | null
          employee_id?: string
          id?: string
          note?: string
          updated_at?: string
          weekdays?: number[]
        }
        Relationships: [
          {
            foreignKeyName: "employee_dayoff_patterns_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_documents: {
        Row: {
          category: string
          created_at: string
          employee_id: string
          file_name: string
          file_type: string
          file_url: string
          id: string
          name: string
          uploaded_by: string | null
        }
        ComputedFields: never
        Insert: {
          category?: string
          created_at?: string
          employee_id: string
          file_name?: string
          file_type?: string
          file_url?: string
          id?: string
          name?: string
          uploaded_by?: string | null
        }
        Update: {
          category?: string
          created_at?: string
          employee_id?: string
          file_name?: string
          file_type?: string
          file_url?: string
          id?: string
          name?: string
          uploaded_by?: string | null
        }
        Relationships: []
      }
      employee_education: {
        Row: {
          created_at: string
          employee_id: string
          id: string
          institution: string
          level: string
          major: string
          sort_order: number
          year: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          employee_id: string
          id?: string
          institution?: string
          level?: string
          major?: string
          sort_order?: number
          year?: string
        }
        Update: {
          created_at?: string
          employee_id?: string
          id?: string
          institution?: string
          level?: string
          major?: string
          sort_order?: number
          year?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_education_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_work_history: {
        Row: {
          company: string
          created_at: string
          employee_id: string
          end_date: string
          id: string
          position: string
          reason: string
          sort_order: number
          start_date: string
        }
        ComputedFields: never
        Insert: {
          company?: string
          created_at?: string
          employee_id: string
          end_date?: string
          id?: string
          position?: string
          reason?: string
          sort_order?: number
          start_date?: string
        }
        Update: {
          company?: string
          created_at?: string
          employee_id?: string
          end_date?: string
          id?: string
          position?: string
          reason?: string
          sort_order?: number
          start_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_work_history_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      employees: {
        Row: {
          address: string
          avatar: string
          avatar_color: string
          avatar_text_color: string
          bank_account: string
          birth_date: string
          blood_group: string
          children: number | null
          children_after_2018: number | null
          contract_end_date: string
          created_at: string
          daughters: number
          dept: string
          driver_license: string
          email: string
          emergency_name: string
          emergency_phone: string
          emergency_relation: string
          employee_type: string
          face_scan_id: string
          father_name: string
          father_phone: string
          first_name: string
          gender: string
          home_address: string
          id: string
          id_expire_date: string
          id_issue_date: string
          initial_password: string
          is_protected: boolean
          last_name: string
          marital_status: string
          mother_name: string
          mother_phone: string
          national_id: string
          nationality: string
          nickname: string
          phone: string
          photo_url: string | null
          position: string
          position_id: string | null
          prefix: string
          pvd_rate: number | null
          religion: string
          role: string
          salary: string
          shift: string
          sons: number
          spouse_name: string
          spouse_phone: string
          start_date: string
          status: string
          tax_deductions: Json | null
          trial_end_date: string
          updated_at: string
          user_id: string | null
          username: string
        }
        ComputedFields: never
        Insert: {
          address?: string
          avatar?: string
          avatar_color?: string
          avatar_text_color?: string
          bank_account?: string
          birth_date?: string
          blood_group?: string
          children?: number | null
          children_after_2018?: number | null
          contract_end_date?: string
          created_at?: string
          daughters?: number
          dept?: string
          driver_license?: string
          email?: string
          emergency_name?: string
          emergency_phone?: string
          emergency_relation?: string
          employee_type?: string
          face_scan_id?: string
          father_name?: string
          father_phone?: string
          first_name?: string
          gender?: string
          home_address?: string
          id?: string
          id_expire_date?: string
          id_issue_date?: string
          initial_password?: string
          is_protected?: boolean
          last_name?: string
          marital_status?: string
          mother_name?: string
          mother_phone?: string
          national_id?: string
          nationality?: string
          nickname?: string
          phone?: string
          photo_url?: string | null
          position?: string
          position_id?: string | null
          prefix?: string
          pvd_rate?: number | null
          religion?: string
          role?: string
          salary?: string
          shift?: string
          sons?: number
          spouse_name?: string
          spouse_phone?: string
          start_date?: string
          status?: string
          tax_deductions?: Json | null
          trial_end_date?: string
          updated_at?: string
          user_id?: string | null
          username?: string
        }
        Update: {
          address?: string
          avatar?: string
          avatar_color?: string
          avatar_text_color?: string
          bank_account?: string
          birth_date?: string
          blood_group?: string
          children?: number | null
          children_after_2018?: number | null
          contract_end_date?: string
          created_at?: string
          daughters?: number
          dept?: string
          driver_license?: string
          email?: string
          emergency_name?: string
          emergency_phone?: string
          emergency_relation?: string
          employee_type?: string
          face_scan_id?: string
          father_name?: string
          father_phone?: string
          first_name?: string
          gender?: string
          home_address?: string
          id?: string
          id_expire_date?: string
          id_issue_date?: string
          initial_password?: string
          is_protected?: boolean
          last_name?: string
          marital_status?: string
          mother_name?: string
          mother_phone?: string
          national_id?: string
          nationality?: string
          nickname?: string
          phone?: string
          photo_url?: string | null
          position?: string
          position_id?: string | null
          prefix?: string
          pvd_rate?: number | null
          religion?: string
          role?: string
          salary?: string
          shift?: string
          sons?: number
          spouse_name?: string
          spouse_phone?: string
          start_date?: string
          status?: string
          tax_deductions?: Json | null
          trial_end_date?: string
          updated_at?: string
          user_id?: string | null
          username?: string
        }
        Relationships: [
          {
            foreignKeyName: "employees_position_id_fkey"
            columns: ["position_id"]
            isOneToOne: false
            referencedRelation: "positions"
            referencedColumns: ["id"]
          },
        ]
      }
      face_scan_bridge_tokens: {
        Row: {
          created_at: string
          created_by: string | null
          enabled: boolean
          id: string
          last_used_at: string | null
          name: string
          token_hash: string
          token_prefix: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          enabled?: boolean
          id?: string
          last_used_at?: string | null
          name?: string
          token_hash: string
          token_prefix?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          enabled?: boolean
          id?: string
          last_used_at?: string | null
          name?: string
          token_hash?: string
          token_prefix?: string
        }
        Relationships: []
      }
      face_scan_device_users: {
        Row: {
          card_no: string
          created_at: string
          device_id: string
          id: string
          last_seen_at: string
          matched_employee_id: string | null
          name: string
          pin: string
          privilege: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          card_no?: string
          created_at?: string
          device_id: string
          id?: string
          last_seen_at?: string
          matched_employee_id?: string | null
          name?: string
          pin: string
          privilege?: string
          updated_at?: string
        }
        Update: {
          card_no?: string
          created_at?: string
          device_id?: string
          id?: string
          last_seen_at?: string
          matched_employee_id?: string | null
          name?: string
          pin?: string
          privilege?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "face_scan_device_users_device_id_fkey"
            columns: ["device_id"]
            isOneToOne: false
            referencedRelation: "face_scan_devices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "face_scan_device_users_matched_employee_id_fkey"
            columns: ["matched_employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      face_scan_devices: {
        Row: {
          adms_last_seen: string | null
          comm_password: string
          connection_mode: string
          created_at: string
          description: string
          device_ip: string
          enabled: boolean
          id: string
          last_status: string
          last_sync_at: string | null
          machine_number: number
          name: string
          relay_url: string
          serial_number: string
          server_ip: string
          server_port: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          adms_last_seen?: string | null
          comm_password?: string
          connection_mode?: string
          created_at?: string
          description?: string
          device_ip?: string
          enabled?: boolean
          id?: string
          last_status?: string
          last_sync_at?: string | null
          machine_number?: number
          name?: string
          relay_url?: string
          serial_number?: string
          server_ip?: string
          server_port?: number
          updated_at?: string
        }
        Update: {
          adms_last_seen?: string | null
          comm_password?: string
          connection_mode?: string
          created_at?: string
          description?: string
          device_ip?: string
          enabled?: boolean
          id?: string
          last_status?: string
          last_sync_at?: string | null
          machine_number?: number
          name?: string
          relay_url?: string
          serial_number?: string
          server_ip?: string
          server_port?: number
          updated_at?: string
        }
        Relationships: []
      }
      face_scan_enroll_status: {
        Row: {
          created_at: string
          device_id: string
          employee_id: string
          error_message: string
          id: string
          status: string
          synced_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          device_id: string
          employee_id: string
          error_message?: string
          id?: string
          status?: string
          synced_at?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          device_id?: string
          employee_id?: string
          error_message?: string
          id?: string
          status?: string
          synced_at?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      face_scan_sync_logs: {
        Row: {
          command_payload: NonNullable<Json>
          created_at: string
          device_id: string | null
          finished_at: string | null
          id: string
          message: string
          records_synced: number
          started_at: string
          status: string
          sync_type: string
        }
        ComputedFields: never
        Insert: {
          command_payload?: NonNullable<Json>
          created_at?: string
          device_id?: string | null
          finished_at?: string | null
          id?: string
          message?: string
          records_synced?: number
          started_at?: string
          status?: string
          sync_type?: string
        }
        Update: {
          command_payload?: NonNullable<Json>
          created_at?: string
          device_id?: string | null
          finished_at?: string | null
          id?: string
          message?: string
          records_synced?: number
          started_at?: string
          status?: string
          sync_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "face_scan_sync_logs_device_id_fkey"
            columns: ["device_id"]
            isOneToOne: false
            referencedRelation: "face_scan_devices"
            referencedColumns: ["id"]
          },
        ]
      }
      leave_requests: {
        Row: {
          approved_tiers: number
          created_at: string
          current_tier: number
          date_from: string
          date_to: string
          days: number
          employee_id: string
          file_url: string | null
          has_file: boolean
          id: string
          leave_type_id: string
          leave_type_name: string
          reason: string
          status: string
          total_tiers: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          approved_tiers?: number
          created_at?: string
          current_tier?: number
          date_from?: string
          date_to?: string
          days?: number
          employee_id: string
          file_url?: string | null
          has_file?: boolean
          id?: string
          leave_type_id: string
          leave_type_name?: string
          reason?: string
          status?: string
          total_tiers?: number
          updated_at?: string
        }
        Update: {
          approved_tiers?: number
          created_at?: string
          current_tier?: number
          date_from?: string
          date_to?: string
          days?: number
          employee_id?: string
          file_url?: string | null
          has_file?: boolean
          id?: string
          leave_type_id?: string
          leave_type_name?: string
          reason?: string
          status?: string
          total_tiers?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "leave_requests_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leave_requests_leave_type_id_fkey"
            columns: ["leave_type_id"]
            isOneToOne: false
            referencedRelation: "leave_types"
            referencedColumns: ["id"]
          },
        ]
      }
      leave_types: {
        Row: {
          color: string
          created_at: string
          doc_required_min_days: number
          id: string
          name: string
          quota: number
          require_doc: boolean
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          color?: string
          created_at?: string
          doc_required_min_days?: number
          id?: string
          name?: string
          quota?: number
          require_doc?: boolean
          sort_order?: number
        }
        Update: {
          color?: string
          created_at?: string
          doc_required_min_days?: number
          id?: string
          name?: string
          quota?: number
          require_doc?: boolean
          sort_order?: number
        }
        Relationships: []
      }
      org_level_employees: {
        Row: {
          created_at: string
          employee_id: string
          id: string
          org_level_id: string
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          employee_id: string
          id?: string
          org_level_id: string
          sort_order?: number
        }
        Update: {
          created_at?: string
          employee_id?: string
          id?: string
          org_level_id?: string
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "org_level_employees_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "org_level_employees_org_level_id_fkey"
            columns: ["org_level_id"]
            isOneToOne: false
            referencedRelation: "org_levels"
            referencedColumns: ["id"]
          },
        ]
      }
      org_levels: {
        Row: {
          created_at: string
          id: string
          name: string
          parent_id: string | null
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name?: string
          parent_id?: string | null
          sort_order?: number
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          parent_id?: string | null
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "org_levels_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "org_levels"
            referencedColumns: ["id"]
          },
        ]
      }
      overtime_requests: {
        Row: {
          approved_by: string | null
          approved_tiers: number
          created_at: string
          current_tier: number
          date: string
          employee_id: string
          end_time: string
          hours: number
          id: string
          ot_type: string
          reason: string
          start_time: string
          status: string
          total_tiers: number
        }
        ComputedFields: never
        Insert: {
          approved_by?: string | null
          approved_tiers?: number
          created_at?: string
          current_tier?: number
          date?: string
          employee_id: string
          end_time?: string
          hours?: number
          id?: string
          ot_type?: string
          reason?: string
          start_time?: string
          status?: string
          total_tiers?: number
        }
        Update: {
          approved_by?: string | null
          approved_tiers?: number
          created_at?: string
          current_tier?: number
          date?: string
          employee_id?: string
          end_time?: string
          hours?: number
          id?: string
          ot_type?: string
          reason?: string
          start_time?: string
          status?: string
          total_tiers?: number
        }
        Relationships: [
          {
            foreignKeyName: "overtime_requests_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      payroll_overrides: {
        Row: {
          base_salary: number | null
          created_at: string
          diligence: number | null
          employee_id: string
          id: string
          month: number
          ot_pay: number | null
          ssf: number | null
          tax: number | null
          updated_at: string
          year: number
        }
        ComputedFields: never
        Insert: {
          base_salary?: number | null
          created_at?: string
          diligence?: number | null
          employee_id: string
          id?: string
          month: number
          ot_pay?: number | null
          ssf?: number | null
          tax?: number | null
          updated_at?: string
          year: number
        }
        Update: {
          base_salary?: number | null
          created_at?: string
          diligence?: number | null
          employee_id?: string
          id?: string
          month?: number
          ot_pay?: number | null
          ssf?: number | null
          tax?: number | null
          updated_at?: string
          year?: number
        }
        Relationships: [
          {
            foreignKeyName: "payroll_overrides_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      payroll_periods: {
        Row: {
          created_at: string
          id: string
          month: number
          note: string
          published_at: string | null
          published_by: string | null
          status: string
          updated_at: string
          year: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          month: number
          note?: string
          published_at?: string | null
          published_by?: string | null
          status?: string
          updated_at?: string
          year: number
        }
        Update: {
          created_at?: string
          id?: string
          month?: number
          note?: string
          published_at?: string | null
          published_by?: string | null
          status?: string
          updated_at?: string
          year?: number
        }
        Relationships: []
      }
      payslips: {
        Row: {
          attendance: NonNullable<Json>
          base_salary: number
          created_at: string
          custom_deduction: number
          custom_income: number
          custom_items: NonNullable<Json>
          diligence: number
          employee_id: string
          gross_pay: number
          id: string
          net_pay: number
          ot_hours: number
          ot_pay: number
          period_id: string
          ssf: number
          tax: number
          tax_breakdown: NonNullable<Json>
          total_deduct: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attendance?: NonNullable<Json>
          base_salary?: number
          created_at?: string
          custom_deduction?: number
          custom_income?: number
          custom_items?: NonNullable<Json>
          diligence?: number
          employee_id: string
          gross_pay?: number
          id?: string
          net_pay?: number
          ot_hours?: number
          ot_pay?: number
          period_id: string
          ssf?: number
          tax?: number
          tax_breakdown?: NonNullable<Json>
          total_deduct?: number
          updated_at?: string
        }
        Update: {
          attendance?: NonNullable<Json>
          base_salary?: number
          created_at?: string
          custom_deduction?: number
          custom_income?: number
          custom_items?: NonNullable<Json>
          diligence?: number
          employee_id?: string
          gross_pay?: number
          id?: string
          net_pay?: number
          ot_hours?: number
          ot_pay?: number
          period_id?: string
          ssf?: number
          tax?: number
          tax_breakdown?: NonNullable<Json>
          total_deduct?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "payslips_period_id_fkey"
            columns: ["period_id"]
            isOneToOne: false
            referencedRelation: "payroll_periods"
            referencedColumns: ["id"]
          },
        ]
      }
      positions: {
        Row: {
          affiliation_id: string
          created_at: string
          id: string
          name: string
          parent_id: string | null
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          affiliation_id: string
          created_at?: string
          id?: string
          name?: string
          parent_id?: string | null
          sort_order?: number
        }
        Update: {
          affiliation_id?: string
          created_at?: string
          id?: string
          name?: string
          parent_id?: string | null
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "positions_affiliation_id_fkey"
            columns: ["affiliation_id"]
            isOneToOne: false
            referencedRelation: "affiliations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "positions_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "positions"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          full_name: string
          id: string
          updated_at: string
          username: string | null
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          created_at?: string
          full_name?: string
          id: string
          updated_at?: string
          username?: string | null
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          full_name?: string
          id?: string
          updated_at?: string
          username?: string | null
        }
        Relationships: []
      }
      role_permissions: {
        Row: {
          can_add: boolean
          can_approve: boolean
          can_delete: boolean
          can_edit: boolean
          can_view: boolean
          created_at: string
          display_order: number
          id: string
          module: string
          role_description: string
          role_name: string
          scope: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          can_add?: boolean
          can_approve?: boolean
          can_delete?: boolean
          can_edit?: boolean
          can_view?: boolean
          created_at?: string
          display_order?: number
          id?: string
          module: string
          role_description?: string
          role_name: string
          scope?: string
          updated_at?: string
        }
        Update: {
          can_add?: boolean
          can_approve?: boolean
          can_delete?: boolean
          can_edit?: boolean
          can_view?: boolean
          created_at?: string
          display_order?: number
          id?: string
          module?: string
          role_description?: string
          role_name?: string
          scope?: string
          updated_at?: string
        }
        Relationships: []
      }
      shift_assignments: {
        Row: {
          assignment_type: string
          created_at: string
          employee_id: string
          end_date: string
          id: string
          shift_id: string
          start_date: string
        }
        ComputedFields: never
        Insert: {
          assignment_type?: string
          created_at?: string
          employee_id: string
          end_date?: string
          id?: string
          shift_id: string
          start_date?: string
        }
        Update: {
          assignment_type?: string
          created_at?: string
          employee_id?: string
          end_date?: string
          id?: string
          shift_id?: string
          start_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "shift_assignments_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shift_assignments_shift_id_fkey"
            columns: ["shift_id"]
            isOneToOne: false
            referencedRelation: "shifts"
            referencedColumns: ["id"]
          },
        ]
      }
      shifts: {
        Row: {
          break_minutes: number
          color: string
          created_at: string
          end_time: string
          id: string
          name: string
          sort_order: number
          start_time: string
        }
        ComputedFields: never
        Insert: {
          break_minutes?: number
          color?: string
          created_at?: string
          end_time?: string
          id?: string
          name?: string
          sort_order?: number
          start_time?: string
        }
        Update: {
          break_minutes?: number
          color?: string
          created_at?: string
          end_time?: string
          id?: string
          name?: string
          sort_order?: number
          start_time?: string
        }
        Relationships: []
      }
      system_logs: {
        Row: {
          category: string
          created_at: string
          details: Json | null
          id: string
          level: string
          message: string
          source: string | null
          url: string | null
          user_agent: string | null
          user_email: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          category?: string
          created_at?: string
          details?: Json | null
          id?: string
          level?: string
          message?: string
          source?: string | null
          url?: string | null
          user_agent?: string | null
          user_email?: string | null
          user_id?: string | null
        }
        Update: {
          category?: string
          created_at?: string
          details?: Json | null
          id?: string
          level?: string
          message?: string
          source?: string | null
          url?: string | null
          user_agent?: string | null
          user_email?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      time_edit_requests: {
        Row: {
          approved_tiers: number
          attendance_id: string | null
          created_at: string
          current_tier: number
          date: string
          employee_id: string
          id: string
          new_check_in: string
          new_check_out: string
          original_check_in: string
          original_check_out: string
          reason: string
          status: string
          total_tiers: number
        }
        ComputedFields: never
        Insert: {
          approved_tiers?: number
          attendance_id?: string | null
          created_at?: string
          current_tier?: number
          date?: string
          employee_id: string
          id?: string
          new_check_in?: string
          new_check_out?: string
          original_check_in?: string
          original_check_out?: string
          reason?: string
          status?: string
          total_tiers?: number
        }
        Update: {
          approved_tiers?: number
          attendance_id?: string | null
          created_at?: string
          current_tier?: number
          date?: string
          employee_id?: string
          id?: string
          new_check_in?: string
          new_check_out?: string
          original_check_in?: string
          original_check_out?: string
          reason?: string
          status?: string
          total_tiers?: number
        }
        Relationships: [
          {
            foreignKeyName: "time_edit_requests_attendance_id_fkey"
            columns: ["attendance_id"]
            isOneToOne: false
            referencedRelation: "attendance_records"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "time_edit_requests_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"] | null
          role_name: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"] | null
          role_name: string
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"] | null
          role_name?: string
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      can_access_leave: { Args: { _user_id: string }; Returns: boolean }
      can_access_module: {
        Args: { _action?: string; _module: string; _user_id: string }
        Returns: boolean
      }
      can_view_employee_data: {
        Args: { _module: string; _target_employee_id: string; _user_id: string }
        Returns: boolean
      }
      decide_time_edit_request: {
        Args: { p_action: string; p_request_id: string }
        Returns: undefined
      }
      get_active_employee_names: {
        Args: Record<PropertyKey, never>
        Returns: {
          full_name: string
          id: string
        }[]
      }
      get_approver_user_ids: {
        Args: { module_key: string }
        Returns: {
          user_id: string
        }[]
      }
      get_shift_start_time: {
        Args: { _date: string; _employee_id: string }
        Returns: string
      }
      get_user_role: {
        Args: { _user_id: string }
        Returns: Database["public"]["Enums"]["app_role"]
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_assigned_approver: {
        Args: { _employee_id: string; _request_type: string }
        Returns: boolean
      }
      is_dayoff: {
        Args: { _date: string; _employee_id: string }
        Returns: boolean
      }
      is_late_checkin: {
        Args: { _check_in: string; _date: string; _employee_id: string }
        Returns: boolean
      }
      is_payslip_published: { Args: { _period_id: string }; Returns: boolean }
      notify_approvers: {
        Args: {
          p_action_label?: string
          p_description: string
          p_module_key: string
          p_target_employee?: string
          p_title: string
          p_type?: string
        }
        Returns: undefined
      }
      notify_assigned_approvers: {
        Args: {
          p_action_label?: string
          p_description: string
          p_employee_id: string
          p_module_key: string
          p_request_type: string
          p_target_employee?: string
          p_title: string
          p_type?: string
        }
        Returns: undefined
      }
      notify_requester: {
        Args: {
          p_action_label?: string
          p_description: string
          p_employee_id: string
          p_target_employee?: string
          p_title: string
          p_type?: string
        }
        Returns: undefined
      }
      public_login_stats: { Args: Record<PropertyKey, never>; Returns: Json }
      update_own_employee_photo: {
        Args: { _photo_url: string }
        Returns: undefined
      }
    }
    Enums: {
      app_role:
        | "admin"
        | "hr"
        | "manager"
        | "employee"
        | "accountant"
        | "executive"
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
      app_role: [
        "admin",
        "hr",
        "manager",
        "employee",
        "accountant",
        "executive",
      ],
    },
  },
} as const
