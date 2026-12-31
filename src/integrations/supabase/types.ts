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
      access_blocked_log: {
        Row: {
          agent_id: string | null
          country_code: string | null
          created_at: string | null
          id: string
          ip_address: string | null
          metadata: Json | null
          reason: string | null
          updated_at: string | null
          user_agent: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          country_code?: string | null
          created_at?: string | null
          id?: string
          ip_address?: string | null
          metadata?: Json | null
          reason?: string | null
          updated_at?: string | null
          user_agent?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          country_code?: string | null
          created_at?: string | null
          id?: string
          ip_address?: string | null
          metadata?: Json | null
          reason?: string | null
          updated_at?: string | null
          user_agent?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      account_lockouts: {
        Row: {
          agent_id: string | null
          created_at: string | null
          email: string | null
          expires_at: string | null
          failure_count: number
          id: string
          ip_address: string | null
          locked_at: string
          lockout_type: string | null
          reason: string | null
          released_at: string | null
          unlocked_at: string | null
          unlocked_by: string | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          created_at?: string | null
          email?: string | null
          expires_at?: string | null
          failure_count?: number
          id?: string
          ip_address?: string | null
          locked_at?: string
          lockout_type?: string | null
          reason?: string | null
          released_at?: string | null
          unlocked_at?: string | null
          unlocked_by?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          created_at?: string | null
          email?: string | null
          expires_at?: string | null
          failure_count?: number
          id?: string
          ip_address?: string | null
          locked_at?: string
          lockout_type?: string | null
          reason?: string | null
          released_at?: string | null
          unlocked_at?: string | null
          unlocked_by?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      agent_configs: {
        Row: {
          agent_id: string | null
          created_at: string | null
          created_by: string | null
          description: string | null
          id: string
          max_tokens: number | null
          metadata: Json | null
          model: string | null
          name: string
          provider: string | null
          status: string | null
          system_prompt: string | null
          temperature: number | null
          tools: Json | null
          updated_at: string | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          id?: string
          max_tokens?: number | null
          metadata?: Json | null
          model?: string | null
          name: string
          provider?: string | null
          status?: string | null
          system_prompt?: string | null
          temperature?: number | null
          tools?: Json | null
          updated_at?: string | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          id?: string
          max_tokens?: number | null
          metadata?: Json | null
          model?: string | null
          name?: string
          provider?: string | null
          status?: string | null
          system_prompt?: string | null
          temperature?: number | null
          tools?: Json | null
          updated_at?: string | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "agent_configs_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agent_configs_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_eval_datasets: {
        Row: {
          agent_id: string | null
          created_at: string | null
          created_by: string | null
          description: string | null
          id: string
          items: NonNullable<Json>
          name: string | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          id?: string
          items?: NonNullable<Json>
          name?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          id?: string
          items?: NonNullable<Json>
          name?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      agent_eval_results: {
        Row: {
          actual: string | null
          agent_id: string | null
          cost_usd: number | null
          created_at: string | null
          error: string | null
          expected: string | null
          id: string
          input: string | null
          item_index: number | null
          judge_reasoning: string | null
          latency_ms: number | null
          passed: boolean
          run_id: string | null
          score: number
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          actual?: string | null
          agent_id?: string | null
          cost_usd?: number | null
          created_at?: string | null
          error?: string | null
          expected?: string | null
          id?: string
          input?: string | null
          item_index?: number | null
          judge_reasoning?: string | null
          latency_ms?: number | null
          passed?: boolean
          run_id?: string | null
          score?: number
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          actual?: string | null
          agent_id?: string | null
          cost_usd?: number | null
          created_at?: string | null
          error?: string | null
          expected?: string | null
          id?: string
          input?: string | null
          item_index?: number | null
          judge_reasoning?: string | null
          latency_ms?: number | null
          passed?: boolean
          run_id?: string | null
          score?: number
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "agent_eval_results_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "agent_eval_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_eval_runs: {
        Row: {
          agent_id: string | null
          avg_latency_ms: number | null
          avg_score: number | null
          completed_at: string | null
          created_at: string | null
          created_by: string | null
          dataset_id: string | null
          error_message: string | null
          failed: number
          id: string
          model: string | null
          passed: number
          started_at: string | null
          status: string
          total_cost_usd: number | null
          total_items: number
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          avg_latency_ms?: number | null
          avg_score?: number | null
          completed_at?: string | null
          created_at?: string | null
          created_by?: string | null
          dataset_id?: string | null
          error_message?: string | null
          failed?: number
          id?: string
          model?: string | null
          passed?: number
          started_at?: string | null
          status?: string
          total_cost_usd?: number | null
          total_items?: number
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          avg_latency_ms?: number | null
          avg_score?: number | null
          completed_at?: string | null
          created_at?: string | null
          created_by?: string | null
          dataset_id?: string | null
          error_message?: string | null
          failed?: number
          id?: string
          model?: string | null
          passed?: number
          started_at?: string | null
          status?: string
          total_cost_usd?: number | null
          total_items?: number
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "agent_eval_runs_dataset_id_fkey"
            columns: ["dataset_id"]
            isOneToOne: false
            referencedRelation: "agent_eval_datasets"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_experiment_runs: {
        Row: {
          agent_id: string | null
          cost_usd: number | null
          created_at: string | null
          created_by: string | null
          experiment_id: string | null
          feedback: string | null
          id: string
          input: NonNullable<Json>
          latency_ms: number | null
          output: Json | null
          score: number | null
          tokens_input: number | null
          tokens_output: number | null
          updated_at: string | null
          user_id: string | null
          variant: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          cost_usd?: number | null
          created_at?: string | null
          created_by?: string | null
          experiment_id?: string | null
          feedback?: string | null
          id?: string
          input?: NonNullable<Json>
          latency_ms?: number | null
          output?: Json | null
          score?: number | null
          tokens_input?: number | null
          tokens_output?: number | null
          updated_at?: string | null
          user_id?: string | null
          variant?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          cost_usd?: number | null
          created_at?: string | null
          created_by?: string | null
          experiment_id?: string | null
          feedback?: string | null
          id?: string
          input?: NonNullable<Json>
          latency_ms?: number | null
          output?: Json | null
          score?: number | null
          tokens_input?: number | null
          tokens_output?: number | null
          updated_at?: string | null
          user_id?: string | null
          variant?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "agent_experiment_runs_experiment_id_fkey"
            columns: ["experiment_id"]
            isOneToOne: false
            referencedRelation: "agent_experiments"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_experiments: {
        Row: {
          agent_id: string | null
          created_at: string | null
          created_by: string | null
          description: string | null
          ended_at: string | null
          id: string
          name: string | null
          started_at: string | null
          status: string
          traffic_split: number
          updated_at: string | null
          user_id: string | null
          variant_a_config: NonNullable<Json>
          variant_b_config: NonNullable<Json>
          version: number | null
          winner: string | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          ended_at?: string | null
          id?: string
          name?: string | null
          started_at?: string | null
          status?: string
          traffic_split?: number
          updated_at?: string | null
          user_id?: string | null
          variant_a_config?: NonNullable<Json>
          variant_b_config?: NonNullable<Json>
          version?: number | null
          winner?: string | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          ended_at?: string | null
          id?: string
          name?: string | null
          started_at?: string | null
          status?: string
          traffic_split?: number
          updated_at?: string | null
          user_id?: string | null
          variant_a_config?: NonNullable<Json>
          variant_b_config?: NonNullable<Json>
          version?: number | null
          winner?: string | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      agent_graphs: {
        Row: {
          agent_id: string | null
          created_at: string | null
          created_by: string | null
          description: string | null
          edges: NonNullable<Json>
          entry_node_id: string | null
          id: string
          name: string | null
          nodes: NonNullable<Json>
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          edges?: NonNullable<Json>
          entry_node_id?: string | null
          id?: string
          name?: string | null
          nodes?: NonNullable<Json>
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          edges?: NonNullable<Json>
          entry_node_id?: string | null
          id?: string
          name?: string | null
          nodes?: NonNullable<Json>
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      agent_installed_skills: {
        Row: {
          agent_id: string | null
          config: Json | null
          config_overrides: Json | null
          created_at: string | null
          enabled: boolean | null
          id: string
          installed_at: string | null
          skill_id: string | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          config?: Json | null
          config_overrides?: Json | null
          created_at?: string | null
          enabled?: boolean | null
          id?: string
          installed_at?: string | null
          skill_id?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          config?: Json | null
          config_overrides?: Json | null
          created_at?: string | null
          enabled?: boolean | null
          id?: string
          installed_at?: string | null
          skill_id?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "agent_installed_skills_skill_id_fkey"
            columns: ["skill_id"]
            isOneToOne: false
            referencedRelation: "skill_registry_old"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_memories: {
        Row: {
          access_count: number | null
          agent_id: string | null
          content: string | null
          created_at: string | null
          decay_rate: number | null
          expires_at: string | null
          id: string
          importance: number | null
          last_accessed_at: string | null
          memory_type: string | null
          metadata: Json | null
          relevance_score: number | null
          source: string | null
          tier: string | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          access_count?: number | null
          agent_id?: string | null
          content?: string | null
          created_at?: string | null
          decay_rate?: number | null
          expires_at?: string | null
          id?: string
          importance?: number | null
          last_accessed_at?: string | null
          memory_type?: string | null
          metadata?: Json | null
          relevance_score?: number | null
          source?: string | null
          tier?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          access_count?: number | null
          agent_id?: string | null
          content?: string | null
          created_at?: string | null
          decay_rate?: number | null
          expires_at?: string | null
          id?: string
          importance?: number | null
          last_accessed_at?: string | null
          memory_type?: string | null
          metadata?: Json | null
          relevance_score?: number | null
          source?: string | null
          tier?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      agent_memories_v2: {
        Row: {
          access_count: number
          agent_id: string | null
          content: string
          context_tier: string | null
          created_at: string | null
          decay_rate: number | null
          embed_attempts: number
          embed_last_attempt_at: string | null
          embed_last_error: string | null
          embedded_at: string | null
          embedding: string | null
          embedding_model: string | null
          half_life_days: number
          id: string
          importance: number | null
          importance_score: number | null
          last_accessed_at: string | null
          memory_tier: string
          memory_type: string
          metadata: Json | null
          pinned: boolean
          source_ref: Json | null
          source_type: string | null
          strength: number | null
          tier: string | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          access_count?: number
          agent_id?: string | null
          content: string
          context_tier?: string | null
          created_at?: string | null
          decay_rate?: number | null
          embed_attempts?: number
          embed_last_attempt_at?: string | null
          embed_last_error?: string | null
          embedded_at?: string | null
          embedding?: string | null
          embedding_model?: string | null
          half_life_days?: number
          id?: string
          importance?: number | null
          importance_score?: number | null
          last_accessed_at?: string | null
          memory_tier?: string
          memory_type?: string
          metadata?: Json | null
          pinned?: boolean
          source_ref?: Json | null
          source_type?: string | null
          strength?: never
          tier?: string | null
          workspace_id?: string | null
        }
        Update: {
          access_count?: number
          agent_id?: string | null
          content?: string
          context_tier?: string | null
          created_at?: string | null
          decay_rate?: number | null
          embed_attempts?: number
          embed_last_attempt_at?: string | null
          embed_last_error?: string | null
          embedded_at?: string | null
          embedding?: string | null
          embedding_model?: string | null
          half_life_days?: number
          id?: string
          importance?: number | null
          importance_score?: number | null
          last_accessed_at?: string | null
          memory_tier?: string
          memory_type?: string
          metadata?: Json | null
          pinned?: boolean
          source_ref?: Json | null
          source_type?: string | null
          strength?: never
          tier?: string | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      agent_permissions: {
        Row: {
          agent_id: string | null
          created_at: string | null
          granted_by: string | null
          id: string
          permission_level: string
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          created_at?: string | null
          granted_by?: string | null
          id?: string
          permission_level?: string
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          created_at?: string | null
          granted_by?: string | null
          id?: string
          permission_level?: string
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      agent_routing_config: {
        Row: {
          agent_id: string | null
          conditions: Json | null
          created_at: string | null
          created_by: string | null
          enabled: boolean | null
          event_type: string | null
          filter_json: Json | null
          id: string
          is_enabled: boolean
          metadata: Json | null
          priority: number | null
          source: string | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          conditions?: Json | null
          created_at?: string | null
          created_by?: string | null
          enabled?: boolean | null
          event_type?: string | null
          filter_json?: Json | null
          id?: string
          is_enabled?: boolean
          metadata?: Json | null
          priority?: number | null
          source?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          conditions?: Json | null
          created_at?: string | null
          created_by?: string | null
          enabled?: boolean | null
          event_type?: string | null
          filter_json?: Json | null
          id?: string
          is_enabled?: boolean
          metadata?: Json | null
          priority?: number | null
          source?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      agent_sandbox_configs: {
        Row: {
          agent_id: string
          config: Json
          updated_at: string
          updated_by: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          agent_id: string
          config?: Json
          updated_at?: string
          updated_by?: string | null
          workspace_id?: string
        }
        Update: {
          agent_id?: string
          config?: Json
          updated_at?: string
          updated_by?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "agent_sandbox_configs_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: true
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agent_sandbox_configs_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_skills: {
        Row: {
          agent_id: string | null
          confidence: number | null
          created_at: string | null
          description: string | null
          failure_count: number | null
          id: string
          pattern: string | null
          skill_name: string | null
          source_trace_id: string | null
          success_count: number | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          confidence?: number | null
          created_at?: string | null
          description?: string | null
          failure_count?: number | null
          id?: string
          pattern?: string | null
          skill_name?: string | null
          source_trace_id?: string | null
          success_count?: number | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          confidence?: number | null
          created_at?: string | null
          description?: string | null
          failure_count?: number | null
          id?: string
          pattern?: string | null
          skill_name?: string | null
          source_trace_id?: string | null
          success_count?: number | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "agent_skills_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_templates: {
        Row: {
          agent_id: string | null
          category: string | null
          config: NonNullable<Json>
          created_at: string | null
          created_by: string | null
          description: string | null
          icon: string | null
          id: string
          is_public: boolean | null
          name: string
          updated_at: string | null
          usage_count: number | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          category?: string | null
          config?: NonNullable<Json>
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          icon?: string | null
          id?: string
          is_public?: boolean | null
          name: string
          updated_at?: string | null
          usage_count?: number | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          category?: string | null
          config?: NonNullable<Json>
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          icon?: string | null
          id?: string
          is_public?: boolean | null
          name?: string
          updated_at?: string | null
          usage_count?: number | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      agent_traces: {
        Row: {
          acknowledged_at: string | null
          agent_id: string | null
          cost_usd: number | null
          created_at: string | null
          event: string | null
          id: string
          input: Json | null
          latency_ms: number | null
          level: string | null
          metadata: Json | null
          output: Json | null
          session_id: string | null
          tokens_used: number | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          acknowledged_at?: string | null
          agent_id?: string | null
          cost_usd?: number | null
          created_at?: string | null
          event?: string | null
          id?: string
          input?: Json | null
          latency_ms?: number | null
          level?: string | null
          metadata?: Json | null
          output?: Json | null
          session_id?: string | null
          tokens_used?: number | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          acknowledged_at?: string | null
          agent_id?: string | null
          cost_usd?: number | null
          created_at?: string | null
          event?: string | null
          id?: string
          input?: Json | null
          latency_ms?: number | null
          level?: string | null
          metadata?: Json | null
          output?: Json | null
          session_id?: string | null
          tokens_used?: number | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "agent_traces_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_traces_v2: {
        Row: {
          acknowledged_at: string | null
          agent_id: string | null
          cost_usd: number | null
          created_at: string
          event: string | null
          id: string
          input: Json | null
          latency_ms: number | null
          level: Database["public"]["Enums"]["trace_level"] | null
          metadata: Json | null
          output: Json | null
          session_id: string | null
          tokens_used: number | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          acknowledged_at?: string | null
          agent_id?: string | null
          cost_usd?: number | null
          created_at?: string
          event?: string | null
          id?: string
          input?: Json | null
          latency_ms?: number | null
          level?: Database["public"]["Enums"]["trace_level"] | null
          metadata?: Json | null
          output?: Json | null
          session_id?: string | null
          tokens_used?: number | null
          user_id?: string | null
        }
        Update: {
          acknowledged_at?: string | null
          agent_id?: string | null
          cost_usd?: number | null
          created_at?: string
          event?: string | null
          id?: string
          input?: Json | null
          latency_ms?: number | null
          level?: Database["public"]["Enums"]["trace_level"] | null
          metadata?: Json | null
          output?: Json | null
          session_id?: string | null
          tokens_used?: number | null
          user_id?: string | null
        }
        Relationships: []
      }
      agent_usage: {
        Row: {
          agent_id: string | null
          avg_latency_ms: number | null
          created_at: string | null
          date: string | null
          error_count: number | null
          id: string
          requests: number | null
          tokens_input: number | null
          tokens_output: number | null
          total_cost_usd: number | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          avg_latency_ms?: number | null
          created_at?: string | null
          date?: string | null
          error_count?: number | null
          id?: string
          requests?: number | null
          tokens_input?: number | null
          tokens_output?: number | null
          total_cost_usd?: number | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          avg_latency_ms?: number | null
          created_at?: string | null
          date?: string | null
          error_count?: number | null
          id?: string
          requests?: number | null
          tokens_input?: number | null
          tokens_output?: number | null
          total_cost_usd?: number | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      agent_versions: {
        Row: {
          agent_id: string | null
          change_summary: string | null
          config: Json | null
          created_at: string | null
          created_by: string | null
          environment: string | null
          id: string
          mission: string | null
          model: string | null
          name: string | null
          persona: string | null
          promoted_at: string | null
          system_prompt: string | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          change_summary?: string | null
          config?: Json | null
          created_at?: string | null
          created_by?: string | null
          environment?: string | null
          id?: string
          mission?: string | null
          model?: string | null
          name?: string | null
          persona?: string | null
          promoted_at?: string | null
          system_prompt?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          change_summary?: string | null
          config?: Json | null
          created_at?: string | null
          created_by?: string | null
          environment?: string | null
          id?: string
          mission?: string | null
          model?: string | null
          name?: string | null
          persona?: string | null
          promoted_at?: string | null
          system_prompt?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      agent_workflow_runs: {
        Row: {
          agent_id: string | null
          completed_at: string | null
          created_at: string | null
          created_by: string | null
          error_message: string | null
          id: string
          input: Json | null
          output: Json | null
          started_at: string
          status: string
          trace: NonNullable<Json>
          updated_at: string | null
          user_id: string | null
          version: number | null
          workflow_id: string | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          completed_at?: string | null
          created_at?: string | null
          created_by?: string | null
          error_message?: string | null
          id?: string
          input?: Json | null
          output?: Json | null
          started_at?: string
          status?: string
          trace?: NonNullable<Json>
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workflow_id?: string | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          completed_at?: string | null
          created_at?: string | null
          created_by?: string | null
          error_message?: string | null
          id?: string
          input?: Json | null
          output?: Json | null
          started_at?: string
          status?: string
          trace?: NonNullable<Json>
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workflow_id?: string | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "agent_workflow_runs_workflow_id_fkey"
            columns: ["workflow_id"]
            isOneToOne: false
            referencedRelation: "agent_workflows"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_workflows: {
        Row: {
          agent_id: string | null
          created_at: string | null
          created_by: string | null
          description: string | null
          edges: NonNullable<Json>
          id: string
          name: string | null
          nodes: NonNullable<Json>
          status: string
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          edges?: NonNullable<Json>
          id?: string
          name?: string | null
          nodes?: NonNullable<Json>
          status?: string
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          edges?: NonNullable<Json>
          id?: string
          name?: string | null
          nodes?: NonNullable<Json>
          status?: string
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      agents: {
        Row: {
          agent_id: string | null
          avatar_emoji: string | null
          config: Json | null
          created_at: string | null
          id: string
          is_template: boolean | null
          knowledge_base_ids: string[]
          mission: string | null
          model: string | null
          name: string
          persona: string | null
          reasoning: string | null
          regras_fixas: string[]
          status: string | null
          tags: string[] | null
          template_category: string | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          avatar_emoji?: string | null
          config?: Json | null
          created_at?: string | null
          id?: string
          is_template?: boolean | null
          knowledge_base_ids?: string[]
          mission?: string | null
          model?: string | null
          name?: string
          persona?: string | null
          reasoning?: string | null
          regras_fixas?: string[]
          status?: string | null
          tags?: string[] | null
          template_category?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          avatar_emoji?: string | null
          config?: Json | null
          created_at?: string | null
          id?: string
          is_template?: boolean | null
          knowledge_base_ids?: string[]
          mission?: string | null
          model?: string | null
          name?: string
          persona?: string | null
          reasoning?: string | null
          regras_fixas?: string[]
          status?: string | null
          tags?: string[] | null
          template_category?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "agents_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      alert_rules: {
        Row: {
          agent_id: string | null
          aggregation: string
          channels: string[]
          cooldown_minutes: number | null
          created_at: string | null
          description: string | null
          id: string
          is_enabled: boolean | null
          last_triggered_at: string | null
          metric: string
          name: string
          operator: string
          severity: string | null
          threshold: number
          updated_at: string | null
          user_id: string | null
          version: number | null
          window_minutes: number
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          aggregation?: string
          channels?: string[]
          cooldown_minutes?: number | null
          created_at?: string | null
          description?: string | null
          id?: string
          is_enabled?: boolean | null
          last_triggered_at?: string | null
          metric: string
          name: string
          operator: string
          severity?: string | null
          threshold: number
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          window_minutes?: number
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          aggregation?: string
          channels?: string[]
          cooldown_minutes?: number | null
          created_at?: string | null
          description?: string | null
          id?: string
          is_enabled?: boolean | null
          last_triggered_at?: string | null
          metric?: string
          name?: string
          operator?: string
          severity?: string | null
          threshold?: number
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          window_minutes?: number
          workspace_id?: string | null
        }
        Relationships: []
      }
      alerts: {
        Row: {
          agent_id: string | null
          created_at: string | null
          id: string
          is_resolved: boolean | null
          message: string | null
          resolved_at: string | null
          severity: string | null
          title: string | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          created_at?: string | null
          id?: string
          is_resolved?: boolean | null
          message?: string | null
          resolved_at?: string | null
          severity?: string | null
          title?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          created_at?: string | null
          id?: string
          is_resolved?: boolean | null
          message?: string | null
          resolved_at?: string | null
          severity?: string | null
          title?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      api_keys: {
        Row: {
          agent_id: string | null
          created_at: string | null
          created_by: string | null
          expires_at: string | null
          hashed_key: string | null
          id: string
          is_active: boolean | null
          key_hash: string | null
          key_prefix: string | null
          last_used_at: string | null
          name: string | null
          rate_limit_tier: string | null
          scopes: string[] | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          created_at?: string | null
          created_by?: string | null
          expires_at?: string | null
          hashed_key?: string | null
          id?: string
          is_active?: boolean | null
          key_hash?: string | null
          key_prefix?: string | null
          last_used_at?: string | null
          name?: string | null
          rate_limit_tier?: string | null
          scopes?: string[] | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          created_at?: string | null
          created_by?: string | null
          expires_at?: string | null
          hashed_key?: string | null
          id?: string
          is_active?: boolean | null
          key_hash?: string | null
          key_prefix?: string | null
          last_used_at?: string | null
          name?: string | null
          rate_limit_tier?: string | null
          scopes?: string[] | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      asset_audits: {
        Row: {
          agent_id: string | null
          asset_id: string | null
          audited_at: string
          audited_by: string | null
          created_at: string | null
          findings: string | null
          id: string
          notes: string | null
          status_after: Database["public"]["Enums"]["asset_status"]
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          asset_id?: string | null
          audited_at?: string
          audited_by?: string | null
          created_at?: string | null
          findings?: string | null
          id?: string
          notes?: string | null
          status_after?: Database["public"]["Enums"]["asset_status"]
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          asset_id?: string | null
          audited_at?: string
          audited_by?: string | null
          created_at?: string | null
          findings?: string | null
          id?: string
          notes?: string | null
          status_after?: Database["public"]["Enums"]["asset_status"]
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "asset_audits_asset_id_fkey"
            columns: ["asset_id"]
            isOneToOne: false
            referencedRelation: "assets"
            referencedColumns: ["id"]
          },
        ]
      }
      assets: {
        Row: {
          asset_type: string | null
          category: string | null
          classification: Database["public"]["Enums"]["asset_classification"]
          cloud_provider: string | null
          created_at: string | null
          created_by: string | null
          criticality: string | null
          custodian_id: string | null
          environment: string | null
          hostname: string | null
          id: string
          ip_address: string | null
          last_audit_date: string | null
          last_seen_at: string | null
          linked_system_id: string | null
          linked_vendor_id: string | null
          location: string | null
          mac_address: string | null
          manufacturer: string | null
          metadata: Json | null
          model: string | null
          name: string
          next_audit_date: string | null
          os: string | null
          os_version: string | null
          owner_id: string | null
          purchased_at: string | null
          serial_number: string | null
          software: string | null
          status: string | null
          tags: string[] | null
          updated_at: string | null
          vendor: string | null
          version: string | null
          warranty_expires_at: string | null
          warranty_until: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          asset_type?: string | null
          category?: string | null
          classification?: Database["public"]["Enums"]["asset_classification"]
          cloud_provider?: string | null
          created_at?: string | null
          created_by?: string | null
          criticality?: string | null
          custodian_id?: string | null
          environment?: string | null
          hostname?: string | null
          id?: string
          ip_address?: string | null
          last_audit_date?: string | null
          last_seen_at?: string | null
          linked_system_id?: string | null
          linked_vendor_id?: string | null
          location?: string | null
          mac_address?: string | null
          manufacturer?: string | null
          metadata?: Json | null
          model?: string | null
          name: string
          next_audit_date?: string | null
          os?: string | null
          os_version?: string | null
          owner_id?: string | null
          purchased_at?: string | null
          serial_number?: string | null
          software?: string | null
          status?: string | null
          tags?: string[] | null
          updated_at?: string | null
          vendor?: string | null
          version?: string | null
          warranty_expires_at?: string | null
          warranty_until?: string | null
          workspace_id: string
        }
        Update: {
          asset_type?: string | null
          category?: string | null
          classification?: Database["public"]["Enums"]["asset_classification"]
          cloud_provider?: string | null
          created_at?: string | null
          created_by?: string | null
          criticality?: string | null
          custodian_id?: string | null
          environment?: string | null
          hostname?: string | null
          id?: string
          ip_address?: string | null
          last_audit_date?: string | null
          last_seen_at?: string | null
          linked_system_id?: string | null
          linked_vendor_id?: string | null
          location?: string | null
          mac_address?: string | null
          manufacturer?: string | null
          metadata?: Json | null
          model?: string | null
          name?: string
          next_audit_date?: string | null
          os?: string | null
          os_version?: string | null
          owner_id?: string | null
          purchased_at?: string | null
          serial_number?: string | null
          software?: string | null
          status?: string | null
          tags?: string[] | null
          updated_at?: string | null
          vendor?: string | null
          version?: string | null
          warranty_expires_at?: string | null
          warranty_until?: string | null
          workspace_id?: string
        }
        Relationships: []
      }
      audit_events: {
        Row: {
          action: string | null
          created_at: string | null
          event_type: string
          id: string
          ip_address: unknown
          metadata: Json | null
          resource_id: string | null
          resource_type: string | null
          user_agent: string | null
          user_id: string | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          action?: string | null
          created_at?: string | null
          event_type: string
          id?: string
          ip_address?: unknown
          metadata?: Json | null
          resource_id?: string | null
          resource_type?: string | null
          user_agent?: string | null
          user_id?: string | null
          workspace_id?: string | null
        }
        Update: {
          action?: string | null
          created_at?: string | null
          event_type?: string
          id?: string
          ip_address?: unknown
          metadata?: Json | null
          resource_id?: string | null
          resource_type?: string | null
          user_agent?: string | null
          user_id?: string | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      audit_log: {
        Row: {
          action: string | null
          created_at: string | null
          entity_id: string | null
          entity_type: string | null
          id: string
          ip_address: string | null
          metadata: Json | null
          new_value: Json | null
          old_value: Json | null
          prev_hash: string | null
          resource_id: string | null
          resource_type: string | null
          user_agent: string | null
          user_email: string | null
          user_id: string | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          action?: string | null
          created_at?: string | null
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          ip_address?: string | null
          metadata?: Json | null
          new_value?: Json | null
          old_value?: Json | null
          prev_hash?: string | null
          resource_id?: string | null
          resource_type?: string | null
          user_agent?: string | null
          user_email?: string | null
          user_id?: string | null
          workspace_id?: string | null
        }
        Update: {
          action?: string | null
          created_at?: string | null
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          ip_address?: string | null
          metadata?: Json | null
          new_value?: Json | null
          old_value?: Json | null
          prev_hash?: string | null
          resource_id?: string | null
          resource_type?: string | null
          user_agent?: string | null
          user_email?: string | null
          user_id?: string | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      audit_log_old: {
        Row: {
          action: string | null
          agent_id: string | null
          created_at: string | null
          entity_id: string | null
          entity_type: string | null
          id: string
          ip_address: string | null
          metadata: Json | null
          updated_at: string | null
          user_agent: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          action?: string | null
          agent_id?: string | null
          created_at?: string | null
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          ip_address?: string | null
          metadata?: Json | null
          updated_at?: string | null
          user_agent?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          action?: string | null
          agent_id?: string | null
          created_at?: string | null
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          ip_address?: string | null
          metadata?: Json | null
          updated_at?: string | null
          user_agent?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      audit_log_v2: {
        Row: {
          action: string
          created_at: string
          entity_id: string | null
          entity_type: string | null
          id: string
          ip_address: string | null
          metadata: Json | null
          reason: string | null
          resource_id: string | null
          resource_name: string | null
          resource_type: string
          status: string | null
          user_agent: string | null
          user_id: string | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          ip_address?: string | null
          metadata?: Json | null
          reason?: string | null
          resource_id?: string | null
          resource_name?: string | null
          resource_type: string
          status?: string | null
          user_agent?: string | null
          user_id?: string | null
          workspace_id?: string | null
        }
        Update: {
          action?: string
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          ip_address?: string | null
          metadata?: Json | null
          reason?: string | null
          resource_id?: string | null
          resource_name?: string | null
          resource_type?: string
          status?: string | null
          user_agent?: string | null
          user_id?: string | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      audit_log_v2_2026_09: {
        Row: {
          action: string
          created_at: string
          entity_id: string | null
          entity_type: string | null
          id: string
          ip_address: string | null
          metadata: Json | null
          reason: string | null
          resource_id: string | null
          resource_name: string | null
          resource_type: string
          status: string | null
          user_agent: string | null
          user_id: string | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          ip_address?: string | null
          metadata?: Json | null
          reason?: string | null
          resource_id?: string | null
          resource_name?: string | null
          resource_type: string
          status?: string | null
          user_agent?: string | null
          user_id?: string | null
          workspace_id?: string | null
        }
        Update: {
          action?: string
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          ip_address?: string | null
          metadata?: Json | null
          reason?: string | null
          resource_id?: string | null
          resource_name?: string | null
          resource_type?: string
          status?: string | null
          user_agent?: string | null
          user_id?: string | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      audit_log_v2_2026_10: {
        Row: {
          action: string
          created_at: string
          entity_id: string | null
          entity_type: string | null
          id: string
          ip_address: string | null
          metadata: Json | null
          reason: string | null
          resource_id: string | null
          resource_name: string | null
          resource_type: string
          status: string | null
          user_agent: string | null
          user_id: string | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          ip_address?: string | null
          metadata?: Json | null
          reason?: string | null
          resource_id?: string | null
          resource_name?: string | null
          resource_type: string
          status?: string | null
          user_agent?: string | null
          user_id?: string | null
          workspace_id?: string | null
        }
        Update: {
          action?: string
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          ip_address?: string | null
          metadata?: Json | null
          reason?: string | null
          resource_id?: string | null
          resource_name?: string | null
          resource_type?: string
          status?: string | null
          user_agent?: string | null
          user_id?: string | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      audit_log_v2_2026_11: {
        Row: {
          action: string
          created_at: string
          entity_id: string | null
          entity_type: string | null
          id: string
          ip_address: string | null
          metadata: Json | null
          reason: string | null
          resource_id: string | null
          resource_name: string | null
          resource_type: string
          status: string | null
          user_agent: string | null
          user_id: string | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          ip_address?: string | null
          metadata?: Json | null
          reason?: string | null
          resource_id?: string | null
          resource_name?: string | null
          resource_type: string
          status?: string | null
          user_agent?: string | null
          user_id?: string | null
          workspace_id?: string | null
        }
        Update: {
          action?: string
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          ip_address?: string | null
          metadata?: Json | null
          reason?: string | null
          resource_id?: string | null
          resource_name?: string | null
          resource_type?: string
          status?: string | null
          user_agent?: string | null
          user_id?: string | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      audit_log_v2_2026_12: {
        Row: {
          action: string
          created_at: string
          entity_id: string | null
          entity_type: string | null
          id: string
          ip_address: string | null
          metadata: Json | null
          reason: string | null
          resource_id: string | null
          resource_name: string | null
          resource_type: string
          status: string | null
          user_agent: string | null
          user_id: string | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          ip_address?: string | null
          metadata?: Json | null
          reason?: string | null
          resource_id?: string | null
          resource_name?: string | null
          resource_type: string
          status?: string | null
          user_agent?: string | null
          user_id?: string | null
          workspace_id?: string | null
        }
        Update: {
          action?: string
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          ip_address?: string | null
          metadata?: Json | null
          reason?: string | null
          resource_id?: string | null
          resource_name?: string | null
          resource_type?: string
          status?: string | null
          user_agent?: string | null
          user_id?: string | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      audit_log_v2_2027_01: {
        Row: {
          action: string
          created_at: string
          entity_id: string | null
          entity_type: string | null
          id: string
          ip_address: string | null
          metadata: Json | null
          reason: string | null
          resource_id: string | null
          resource_name: string | null
          resource_type: string
          status: string | null
          user_agent: string | null
          user_id: string | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          ip_address?: string | null
          metadata?: Json | null
          reason?: string | null
          resource_id?: string | null
          resource_name?: string | null
          resource_type: string
          status?: string | null
          user_agent?: string | null
          user_id?: string | null
          workspace_id?: string | null
        }
        Update: {
          action?: string
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          ip_address?: string | null
          metadata?: Json | null
          reason?: string | null
          resource_id?: string | null
          resource_name?: string | null
          resource_type?: string
          status?: string | null
          user_agent?: string | null
          user_id?: string | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      audit_log_v2_2027_02: {
        Row: {
          action: string
          created_at: string
          entity_id: string | null
          entity_type: string | null
          id: string
          ip_address: string | null
          metadata: Json | null
          reason: string | null
          resource_id: string | null
          resource_name: string | null
          resource_type: string
          status: string | null
          user_agent: string | null
          user_id: string | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          ip_address?: string | null
          metadata?: Json | null
          reason?: string | null
          resource_id?: string | null
          resource_name?: string | null
          resource_type: string
          status?: string | null
          user_agent?: string | null
          user_id?: string | null
          workspace_id?: string | null
        }
        Update: {
          action?: string
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          ip_address?: string | null
          metadata?: Json | null
          reason?: string | null
          resource_id?: string | null
          resource_name?: string | null
          resource_type?: string
          status?: string | null
          user_agent?: string | null
          user_id?: string | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      audit_log_v2_2027_03: {
        Row: {
          action: string
          created_at: string
          entity_id: string | null
          entity_type: string | null
          id: string
          ip_address: string | null
          metadata: Json | null
          reason: string | null
          resource_id: string | null
          resource_name: string | null
          resource_type: string
          status: string | null
          user_agent: string | null
          user_id: string | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          ip_address?: string | null
          metadata?: Json | null
          reason?: string | null
          resource_id?: string | null
          resource_name?: string | null
          resource_type: string
          status?: string | null
          user_agent?: string | null
          user_id?: string | null
          workspace_id?: string | null
        }
        Update: {
          action?: string
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          ip_address?: string | null
          metadata?: Json | null
          reason?: string | null
          resource_id?: string | null
          resource_name?: string | null
          resource_type?: string
          status?: string | null
          user_agent?: string | null
          user_id?: string | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      audit_log_v2_2027_04: {
        Row: {
          action: string
          created_at: string
          entity_id: string | null
          entity_type: string | null
          id: string
          ip_address: string | null
          metadata: Json | null
          reason: string | null
          resource_id: string | null
          resource_name: string | null
          resource_type: string
          status: string | null
          user_agent: string | null
          user_id: string | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          ip_address?: string | null
          metadata?: Json | null
          reason?: string | null
          resource_id?: string | null
          resource_name?: string | null
          resource_type: string
          status?: string | null
          user_agent?: string | null
          user_id?: string | null
          workspace_id?: string | null
        }
        Update: {
          action?: string
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          ip_address?: string | null
          metadata?: Json | null
          reason?: string | null
          resource_id?: string | null
          resource_name?: string | null
          resource_type?: string
          status?: string | null
          user_agent?: string | null
          user_id?: string | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      audit_log_v2_2027_05: {
        Row: {
          action: string
          created_at: string
          entity_id: string | null
          entity_type: string | null
          id: string
          ip_address: string | null
          metadata: Json | null
          reason: string | null
          resource_id: string | null
          resource_name: string | null
          resource_type: string
          status: string | null
          user_agent: string | null
          user_id: string | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          ip_address?: string | null
          metadata?: Json | null
          reason?: string | null
          resource_id?: string | null
          resource_name?: string | null
          resource_type: string
          status?: string | null
          user_agent?: string | null
          user_id?: string | null
          workspace_id?: string | null
        }
        Update: {
          action?: string
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          ip_address?: string | null
          metadata?: Json | null
          reason?: string | null
          resource_id?: string | null
          resource_name?: string | null
          resource_type?: string
          status?: string | null
          user_agent?: string | null
          user_id?: string | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      audit_log_v2_2027_06: {
        Row: {
          action: string
          created_at: string
          entity_id: string | null
          entity_type: string | null
          id: string
          ip_address: string | null
          metadata: Json | null
          reason: string | null
          resource_id: string | null
          resource_name: string | null
          resource_type: string
          status: string | null
          user_agent: string | null
          user_id: string | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          ip_address?: string | null
          metadata?: Json | null
          reason?: string | null
          resource_id?: string | null
          resource_name?: string | null
          resource_type: string
          status?: string | null
          user_agent?: string | null
          user_id?: string | null
          workspace_id?: string | null
        }
        Update: {
          action?: string
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          ip_address?: string | null
          metadata?: Json | null
          reason?: string | null
          resource_id?: string | null
          resource_name?: string | null
          resource_type?: string
          status?: string | null
          user_agent?: string | null
          user_id?: string | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      audit_log_v2_2027_07: {
        Row: {
          action: string
          created_at: string
          entity_id: string | null
          entity_type: string | null
          id: string
          ip_address: string | null
          metadata: Json | null
          reason: string | null
          resource_id: string | null
          resource_name: string | null
          resource_type: string
          status: string | null
          user_agent: string | null
          user_id: string | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          ip_address?: string | null
          metadata?: Json | null
          reason?: string | null
          resource_id?: string | null
          resource_name?: string | null
          resource_type: string
          status?: string | null
          user_agent?: string | null
          user_id?: string | null
          workspace_id?: string | null
        }
        Update: {
          action?: string
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          ip_address?: string | null
          metadata?: Json | null
          reason?: string | null
          resource_id?: string | null
          resource_name?: string | null
          resource_type?: string
          status?: string | null
          user_agent?: string | null
          user_id?: string | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      audit_log_v2_2027_08: {
        Row: {
          action: string
          created_at: string
          entity_id: string | null
          entity_type: string | null
          id: string
          ip_address: string | null
          metadata: Json | null
          reason: string | null
          resource_id: string | null
          resource_name: string | null
          resource_type: string
          status: string | null
          user_agent: string | null
          user_id: string | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          ip_address?: string | null
          metadata?: Json | null
          reason?: string | null
          resource_id?: string | null
          resource_name?: string | null
          resource_type: string
          status?: string | null
          user_agent?: string | null
          user_id?: string | null
          workspace_id?: string | null
        }
        Update: {
          action?: string
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          ip_address?: string | null
          metadata?: Json | null
          reason?: string | null
          resource_id?: string | null
          resource_name?: string | null
          resource_type?: string
          status?: string | null
          user_agent?: string | null
          user_id?: string | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      audit_log_v2_2027_09: {
        Row: {
          action: string
          created_at: string
          entity_id: string | null
          entity_type: string | null
          id: string
          ip_address: string | null
          metadata: Json | null
          reason: string | null
          resource_id: string | null
          resource_name: string | null
          resource_type: string
          status: string | null
          user_agent: string | null
          user_id: string | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          ip_address?: string | null
          metadata?: Json | null
          reason?: string | null
          resource_id?: string | null
          resource_name?: string | null
          resource_type: string
          status?: string | null
          user_agent?: string | null
          user_id?: string | null
          workspace_id?: string | null
        }
        Update: {
          action?: string
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          ip_address?: string | null
          metadata?: Json | null
          reason?: string | null
          resource_id?: string | null
          resource_name?: string | null
          resource_type?: string
          status?: string | null
          user_agent?: string | null
          user_id?: string | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      audit_log_v2_2027_10: {
        Row: {
          action: string
          created_at: string
          entity_id: string | null
          entity_type: string | null
          id: string
          ip_address: string | null
          metadata: Json | null
          reason: string | null
          resource_id: string | null
          resource_name: string | null
          resource_type: string
          status: string | null
          user_agent: string | null
          user_id: string | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          ip_address?: string | null
          metadata?: Json | null
          reason?: string | null
          resource_id?: string | null
          resource_name?: string | null
          resource_type: string
          status?: string | null
          user_agent?: string | null
          user_id?: string | null
          workspace_id?: string | null
        }
        Update: {
          action?: string
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          ip_address?: string | null
          metadata?: Json | null
          reason?: string | null
          resource_id?: string | null
          resource_name?: string | null
          resource_type?: string
          status?: string | null
          user_agent?: string | null
          user_id?: string | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      audit_log_v2_2027_11: {
        Row: {
          action: string
          created_at: string
          entity_id: string | null
          entity_type: string | null
          id: string
          ip_address: string | null
          metadata: Json | null
          reason: string | null
          resource_id: string | null
          resource_name: string | null
          resource_type: string
          status: string | null
          user_agent: string | null
          user_id: string | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          ip_address?: string | null
          metadata?: Json | null
          reason?: string | null
          resource_id?: string | null
          resource_name?: string | null
          resource_type: string
          status?: string | null
          user_agent?: string | null
          user_id?: string | null
          workspace_id?: string | null
        }
        Update: {
          action?: string
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          ip_address?: string | null
          metadata?: Json | null
          reason?: string | null
          resource_id?: string | null
          resource_name?: string | null
          resource_type?: string
          status?: string | null
          user_agent?: string | null
          user_id?: string | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      audit_log_v2_2027_12: {
        Row: {
          action: string
          created_at: string
          entity_id: string | null
          entity_type: string | null
          id: string
          ip_address: string | null
          metadata: Json | null
          reason: string | null
          resource_id: string | null
          resource_name: string | null
          resource_type: string
          status: string | null
          user_agent: string | null
          user_id: string | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          ip_address?: string | null
          metadata?: Json | null
          reason?: string | null
          resource_id?: string | null
          resource_name?: string | null
          resource_type: string
          status?: string | null
          user_agent?: string | null
          user_id?: string | null
          workspace_id?: string | null
        }
        Update: {
          action?: string
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          ip_address?: string | null
          metadata?: Json | null
          reason?: string | null
          resource_id?: string | null
          resource_name?: string | null
          resource_type?: string
          status?: string | null
          user_agent?: string | null
          user_id?: string | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      auth_attempts: {
        Row: {
          agent_id: string | null
          captcha_token_hash: string | null
          created_at: string | null
          email: string
          id: string
          ip_address: string | null
          lockout_id: string | null
          requires_captcha: boolean
          success: boolean | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          captcha_token_hash?: string | null
          created_at?: string | null
          email: string
          id?: string
          ip_address?: string | null
          lockout_id?: string | null
          requires_captcha?: boolean
          success?: boolean | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          captcha_token_hash?: string | null
          created_at?: string | null
          email?: string
          id?: string
          ip_address?: string | null
          lockout_id?: string | null
          requires_captcha?: boolean
          success?: boolean | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      automation_logs: {
        Row: {
          agent_id: string | null
          created_at: string | null
          duration_ms: number | null
          error_message: string | null
          id: string
          result: Json | null
          rule_id: string | null
          status: string | null
          trigger_payload: Json | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          created_at?: string | null
          duration_ms?: number | null
          error_message?: string | null
          id?: string
          result?: Json | null
          rule_id?: string | null
          status?: string | null
          trigger_payload?: Json | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          created_at?: string | null
          duration_ms?: number | null
          error_message?: string | null
          id?: string
          result?: Json | null
          rule_id?: string | null
          status?: string | null
          trigger_payload?: Json | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "automation_logs_rule_id_fkey"
            columns: ["rule_id"]
            isOneToOne: false
            referencedRelation: "automation_rules"
            referencedColumns: ["id"]
          },
        ]
      }
      automation_rules: {
        Row: {
          action_config: NonNullable<Json>
          action_type: string | null
          agent_id: string | null
          created_at: string | null
          created_by: string | null
          description: string | null
          id: string
          is_active: boolean
          last_run_at: string | null
          name: string | null
          run_count: number
          trigger_config: NonNullable<Json>
          trigger_type: string | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          action_config?: NonNullable<Json>
          action_type?: string | null
          agent_id?: string | null
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          id?: string
          is_active?: boolean
          last_run_at?: string | null
          name?: string | null
          run_count?: number
          trigger_config?: NonNullable<Json>
          trigger_type?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          action_config?: NonNullable<Json>
          action_type?: string | null
          agent_id?: string | null
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          id?: string
          is_active?: boolean
          last_run_at?: string | null
          name?: string | null
          run_count?: number
          trigger_config?: NonNullable<Json>
          trigger_type?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      automation_templates: {
        Row: {
          agent_id: string | null
          author: string | null
          category: string
          color: string | null
          created_at: string | null
          description: string
          difficulty: string | null
          estimated_setup_minutes: number | null
          icon: string | null
          id: string
          installs: number | null
          is_active: boolean | null
          is_featured: boolean | null
          long_description: string | null
          name: string
          rating: number | null
          required_credentials: string[] | null
          required_integrations: string[] | null
          slug: string
          steps: NonNullable<Json>
          tags: string[] | null
          trigger_type: string
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          author?: string | null
          category: string
          color?: string | null
          created_at?: string | null
          description: string
          difficulty?: string | null
          estimated_setup_minutes?: number | null
          icon?: string | null
          id?: string
          installs?: number | null
          is_active?: boolean | null
          is_featured?: boolean | null
          long_description?: string | null
          name: string
          rating?: number | null
          required_credentials?: string[] | null
          required_integrations?: string[] | null
          slug: string
          steps?: NonNullable<Json>
          tags?: string[] | null
          trigger_type: string
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          author?: string | null
          category?: string
          color?: string | null
          created_at?: string | null
          description?: string
          difficulty?: string | null
          estimated_setup_minutes?: number | null
          icon?: string | null
          id?: string
          installs?: number | null
          is_active?: boolean | null
          is_featured?: boolean | null
          long_description?: string | null
          name?: string
          rating?: number | null
          required_credentials?: string[] | null
          required_integrations?: string[] | null
          slug?: string
          steps?: NonNullable<Json>
          tags?: string[] | null
          trigger_type?: string
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      batch_jobs: {
        Row: {
          agent_id: string | null
          avg_item_ms: number | null
          batch_size: number | null
          completed_at: string | null
          concurrency: number | null
          created_at: string | null
          created_by: string | null
          current_batch: number | null
          description: string | null
          duration_ms: number | null
          error_policy: string | null
          error_threshold_pct: number | null
          errors: Json | null
          estimated_completion: string | null
          failed_items: number | null
          id: string
          metadata: Json | null
          name: string
          paused_at: string | null
          processed_items: number | null
          progress_pct: number | null
          skipped_items: number | null
          started_at: string | null
          status: string | null
          successful_items: number | null
          total_batches: number | null
          total_items: number
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          avg_item_ms?: number | null
          batch_size?: number | null
          completed_at?: string | null
          concurrency?: number | null
          created_at?: string | null
          created_by?: string | null
          current_batch?: number | null
          description?: string | null
          duration_ms?: number | null
          error_policy?: string | null
          error_threshold_pct?: number | null
          errors?: Json | null
          estimated_completion?: string | null
          failed_items?: number | null
          id?: string
          metadata?: Json | null
          name: string
          paused_at?: string | null
          processed_items?: number | null
          progress_pct?: number | null
          skipped_items?: number | null
          started_at?: string | null
          status?: string | null
          successful_items?: number | null
          total_batches?: number | null
          total_items: number
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          avg_item_ms?: number | null
          batch_size?: number | null
          completed_at?: string | null
          concurrency?: number | null
          created_at?: string | null
          created_by?: string | null
          current_batch?: number | null
          description?: string | null
          duration_ms?: number | null
          error_policy?: string | null
          error_threshold_pct?: number | null
          errors?: Json | null
          estimated_completion?: string | null
          failed_items?: number | null
          id?: string
          metadata?: Json | null
          name?: string
          paused_at?: string | null
          processed_items?: number | null
          progress_pct?: number | null
          skipped_items?: number | null
          started_at?: string | null
          status?: string | null
          successful_items?: number | null
          total_batches?: number | null
          total_items?: number
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      bcp_test_runs: {
        Row: {
          action_items: string | null
          actual_rpo_minutes: number | null
          actual_rto_minutes: number | null
          agent_id: string | null
          created_at: string | null
          executed_at: string
          executed_by: string | null
          gaps: string[]
          id: string
          notes: string | null
          scenario: string | null
          success: boolean
          system_id: string | null
          test_type: Database["public"]["Enums"]["bcp_test_type"]
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          action_items?: string | null
          actual_rpo_minutes?: number | null
          actual_rto_minutes?: number | null
          agent_id?: string | null
          created_at?: string | null
          executed_at?: string
          executed_by?: string | null
          gaps?: string[]
          id?: string
          notes?: string | null
          scenario?: string | null
          success?: boolean
          system_id?: string | null
          test_type?: Database["public"]["Enums"]["bcp_test_type"]
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          action_items?: string | null
          actual_rpo_minutes?: number | null
          actual_rto_minutes?: number | null
          agent_id?: string | null
          created_at?: string | null
          executed_at?: string
          executed_by?: string | null
          gaps?: string[]
          id?: string
          notes?: string | null
          scenario?: string | null
          success?: boolean
          system_id?: string | null
          test_type?: Database["public"]["Enums"]["bcp_test_type"]
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "bcp_test_runs_system_id_fkey"
            columns: ["system_id"]
            isOneToOne: false
            referencedRelation: "business_systems"
            referencedColumns: ["id"]
          },
        ]
      }
      bitrix: {
        Row: {
          agent_id: string | null
          created_at: string | null
          id: string
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          created_at?: string | null
          id?: string
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          created_at?: string | null
          id?: string
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      bitrix24_webhook_events: {
        Row: {
          agent_id: string | null
          bitrix_event_id: string | null
          created_at: string
          event_type: string | null
          id: string
          metadata: Json | null
          payload: Json | null
          processed_at: string | null
          raw_payload: Json | null
          received_at: string | null
          routed_agent_id: string | null
          routing_error: string | null
          routing_status: string
          signature_valid: boolean
          status: string | null
          trace_id: string | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          bitrix_event_id?: string | null
          created_at?: string
          event_type?: string | null
          id?: string
          metadata?: Json | null
          payload?: Json | null
          processed_at?: string | null
          raw_payload?: Json | null
          received_at?: string | null
          routed_agent_id?: string | null
          routing_error?: string | null
          routing_status?: string
          signature_valid?: boolean
          status?: string | null
          trace_id?: string | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          bitrix_event_id?: string | null
          created_at?: string
          event_type?: string | null
          id?: string
          metadata?: Json | null
          payload?: Json | null
          processed_at?: string | null
          raw_payload?: Json | null
          received_at?: string | null
          routed_agent_id?: string | null
          routing_error?: string | null
          routing_status?: string
          signature_valid?: boolean
          status?: string | null
          trace_id?: string | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "bitrix24_webhook_events_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bitrix24_webhook_events_routed_agent_id_fkey"
            columns: ["routed_agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bitrix24_webhook_events_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      browser_sessions: {
        Row: {
          agent_id: string | null
          cost_cents: number
          created_at: string | null
          ended_at: string | null
          error_message: string | null
          final_result: string | null
          goal: string | null
          id: string
          max_steps: number
          start_url: string | null
          started_at: string
          status: string
          steps: NonNullable<Json>
          steps_count: number
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          cost_cents?: number
          created_at?: string | null
          ended_at?: string | null
          error_message?: string | null
          final_result?: string | null
          goal?: string | null
          id?: string
          max_steps?: number
          start_url?: string | null
          started_at?: string
          status?: string
          steps?: NonNullable<Json>
          steps_count?: number
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          cost_cents?: number
          created_at?: string | null
          ended_at?: string | null
          error_message?: string | null
          final_result?: string | null
          goal?: string | null
          id?: string
          max_steps?: number
          start_url?: string | null
          started_at?: string
          status?: string
          steps?: NonNullable<Json>
          steps_count?: number
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      budget_events: {
        Row: {
          event_type: string
          id: string
          metadata: NonNullable<Json>
          pct_used: number
          period: string
          period_limit_usd: number
          period_spend_usd: number
          triggered_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          event_type: string
          id?: string
          metadata?: NonNullable<Json>
          pct_used?: number
          period: string
          period_limit_usd?: number
          period_spend_usd?: number
          triggered_at?: string
          workspace_id: string
        }
        Update: {
          event_type?: string
          id?: string
          metadata?: NonNullable<Json>
          pct_used?: number
          period?: string
          period_limit_usd?: number
          period_spend_usd?: number
          triggered_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "budget_events_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      budgets: {
        Row: {
          agent_id: string | null
          alert_threshold: number | null
          created_at: string | null
          current_usd: number | null
          id: string
          is_active: boolean | null
          limit_usd: number
          name: string
          period: string | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          alert_threshold?: number | null
          created_at?: string | null
          current_usd?: number | null
          id?: string
          is_active?: boolean | null
          limit_usd?: number
          name?: string
          period?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          alert_threshold?: number | null
          created_at?: string | null
          current_usd?: number | null
          id?: string
          is_active?: boolean | null
          limit_usd?: number
          name?: string
          period?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      business_systems: {
        Row: {
          category: string | null
          created_at: string | null
          created_by: string | null
          criticality: string | null
          dependencies: string | null
          description: string | null
          id: string
          last_test_date: string | null
          last_test_result: string | null
          last_tested_at: string | null
          metadata: Json | null
          mtpd_hours: number | null
          name: string
          next_test_date: string | null
          next_test_due: string | null
          owner_id: string | null
          recovery_strategy: string | null
          rpo_minutes: number | null
          rto_minutes: number | null
          status: string | null
          tier: number | null
          updated_at: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          created_at?: string | null
          created_by?: string | null
          criticality?: string | null
          dependencies?: string | null
          description?: string | null
          id?: string
          last_test_date?: string | null
          last_test_result?: string | null
          last_tested_at?: string | null
          metadata?: Json | null
          mtpd_hours?: number | null
          name: string
          next_test_date?: string | null
          next_test_due?: string | null
          owner_id?: string | null
          recovery_strategy?: string | null
          rpo_minutes?: number | null
          rto_minutes?: number | null
          status?: string | null
          tier?: number | null
          updated_at?: string | null
          workspace_id: string
        }
        Update: {
          category?: string | null
          created_at?: string | null
          created_by?: string | null
          criticality?: string | null
          dependencies?: string | null
          description?: string | null
          id?: string
          last_test_date?: string | null
          last_test_result?: string | null
          last_tested_at?: string | null
          metadata?: Json | null
          mtpd_hours?: number | null
          name?: string
          next_test_date?: string | null
          next_test_due?: string | null
          owner_id?: string | null
          recovery_strategy?: string | null
          rpo_minutes?: number | null
          rto_minutes?: number | null
          status?: string | null
          tier?: number | null
          updated_at?: string | null
          workspace_id?: string
        }
        Relationships: []
      }
      change_approvals: {
        Row: {
          agent_id: string | null
          approver_id: string | null
          change_id: string | null
          comment: string | null
          created_at: string | null
          decided_at: string
          decision: Database["public"]["Enums"]["change_decision"] | null
          id: string
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          approver_id?: string | null
          change_id?: string | null
          comment?: string | null
          created_at?: string | null
          decided_at?: string
          decision?: Database["public"]["Enums"]["change_decision"] | null
          id?: string
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          approver_id?: string | null
          change_id?: string | null
          comment?: string | null
          created_at?: string | null
          decided_at?: string
          decision?: Database["public"]["Enums"]["change_decision"] | null
          id?: string
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "change_approvals_change_id_fkey"
            columns: ["change_id"]
            isOneToOne: false
            referencedRelation: "change_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      change_requests: {
        Row: {
          affected_systems: string[]
          approver_id: string | null
          assigned_to: string | null
          change_type: string | null
          closed_at: string | null
          completed_at: string | null
          created_at: string | null
          description: string | null
          executed_at: string | null
          id: string
          implementation_notes: string | null
          implemented_at: string | null
          metadata: Json | null
          post_mortem_url: string | null
          priority: string | null
          requested_by: string | null
          risk_level: string | null
          rollback_plan: string | null
          scheduled_at: string | null
          scheduled_for: string | null
          status: string | null
          success: boolean | null
          title: string
          updated_at: string | null
          validation_steps: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          affected_systems?: string[]
          approver_id?: string | null
          assigned_to?: string | null
          change_type?: string | null
          closed_at?: string | null
          completed_at?: string | null
          created_at?: string | null
          description?: string | null
          executed_at?: string | null
          id?: string
          implementation_notes?: string | null
          implemented_at?: string | null
          metadata?: Json | null
          post_mortem_url?: string | null
          priority?: string | null
          requested_by?: string | null
          risk_level?: string | null
          rollback_plan?: string | null
          scheduled_at?: string | null
          scheduled_for?: string | null
          status?: string | null
          success?: boolean | null
          title: string
          updated_at?: string | null
          validation_steps?: string | null
          workspace_id: string
        }
        Update: {
          affected_systems?: string[]
          approver_id?: string | null
          assigned_to?: string | null
          change_type?: string | null
          closed_at?: string | null
          completed_at?: string | null
          created_at?: string | null
          description?: string | null
          executed_at?: string | null
          id?: string
          implementation_notes?: string | null
          implemented_at?: string | null
          metadata?: Json | null
          post_mortem_url?: string | null
          priority?: string | null
          requested_by?: string | null
          risk_level?: string | null
          rollback_plan?: string | null
          scheduled_at?: string | null
          scheduled_for?: string | null
          status?: string | null
          success?: boolean | null
          title?: string
          updated_at?: string | null
          validation_steps?: string | null
          workspace_id?: string
        }
        Relationships: []
      }
      chaos_experiments: {
        Row: {
          agent_id: string | null
          created_at: string | null
          created_by: string | null
          description: string | null
          enabled: boolean | null
          expires_at: string | null
          fault_type: string | null
          id: string
          latency_ms: number | null
          name: string | null
          probability: number
          target: string | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          enabled?: boolean | null
          expires_at?: string | null
          fault_type?: string | null
          id?: string
          latency_ms?: number | null
          name?: string | null
          probability?: number
          target?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          enabled?: boolean | null
          expires_at?: string | null
          fault_type?: string | null
          id?: string
          latency_ms?: number | null
          name?: string | null
          probability?: number
          target?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      chat_messages: {
        Row: {
          agent_id: string | null
          attachments: NonNullable<Json>
          content: string
          created_at: string | null
          failed: boolean
          id: string
          latency_ms: number | null
          model: string | null
          parent_id: string | null
          role: string
          thread_id: string | null
          tokens_in: number | null
          tokens_out: number | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          attachments?: NonNullable<Json>
          content?: string
          created_at?: string | null
          failed?: boolean
          id?: string
          latency_ms?: number | null
          model?: string | null
          parent_id?: string | null
          role?: string
          thread_id?: string | null
          tokens_in?: number | null
          tokens_out?: number | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          attachments?: NonNullable<Json>
          content?: string
          created_at?: string | null
          failed?: boolean
          id?: string
          latency_ms?: number | null
          model?: string | null
          parent_id?: string | null
          role?: string
          thread_id?: string | null
          tokens_in?: number | null
          tokens_out?: number | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "chat_messages_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "chat_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_messages_thread_id_fkey"
            columns: ["thread_id"]
            isOneToOne: false
            referencedRelation: "chat_threads"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_threads: {
        Row: {
          agent_id: string | null
          created_at: string | null
          id: string
          is_archived: boolean
          last_message_at: string
          message_count: number
          title: string
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          created_at?: string | null
          id?: string
          is_archived?: boolean
          last_message_at?: string
          message_count?: number
          title?: string
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          created_at?: string | null
          id?: string
          is_archived?: boolean
          last_message_at?: string
          message_count?: number
          title?: string
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      chunks: {
        Row: {
          agent_id: string | null
          bm25_tsvector: unknown
          chunk_index: number | null
          chunk_level: string | null
          chunk_version: number
          content: string | null
          created_at: string | null
          document_id: string | null
          embed_attempts: number
          embed_last_attempt_at: string | null
          embed_last_error: string | null
          embedded_at: string | null
          embedding: string | null
          embedding_model: string | null
          embedding_status: string | null
          id: string
          is_active: boolean
          knowledge_base_id: string | null
          l0_abstract: string | null
          l1_overview: string | null
          metadata: Json | null
          parent_chunk_id: string | null
          token_count: number | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          bm25_tsvector?: unknown
          chunk_index?: number | null
          chunk_level?: string | null
          chunk_version?: number
          content?: string | null
          created_at?: string | null
          document_id?: string | null
          embed_attempts?: number
          embed_last_attempt_at?: string | null
          embed_last_error?: string | null
          embedded_at?: string | null
          embedding?: string | null
          embedding_model?: string | null
          embedding_status?: string | null
          id?: string
          is_active?: boolean
          knowledge_base_id?: string | null
          l0_abstract?: string | null
          l1_overview?: string | null
          metadata?: Json | null
          parent_chunk_id?: string | null
          token_count?: number | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          bm25_tsvector?: unknown
          chunk_index?: number | null
          chunk_level?: string | null
          chunk_version?: number
          content?: string | null
          created_at?: string | null
          document_id?: string | null
          embed_attempts?: number
          embed_last_attempt_at?: string | null
          embed_last_error?: string | null
          embedded_at?: string | null
          embedding?: string | null
          embedding_model?: string | null
          embedding_status?: string | null
          id?: string
          is_active?: boolean
          knowledge_base_id?: string | null
          l0_abstract?: string | null
          l1_overview?: string | null
          metadata?: Json | null
          parent_chunk_id?: string | null
          token_count?: number | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "chunks_knowledge_base_id_fkey"
            columns: ["knowledge_base_id"]
            isOneToOne: false
            referencedRelation: "knowledge_bases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chunks_parent_chunk_id_fkey"
            columns: ["parent_chunk_id"]
            isOneToOne: false
            referencedRelation: "chunks"
            referencedColumns: ["id"]
          },
        ]
      }
      citation_telemetry: {
        Row: {
          agent_id: string | null
          chunk_id: string | null
          citation_n: number | null
          closed_at: string | null
          created_at: string | null
          document_id: string | null
          document_title: string | null
          dwell_ms: number | null
          id: string
          notebook_id: string | null
          opened_at: string
          opened_document: boolean
          page: number | null
          section: string | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          chunk_id?: string | null
          citation_n?: number | null
          closed_at?: string | null
          created_at?: string | null
          document_id?: string | null
          document_title?: string | null
          dwell_ms?: number | null
          id?: string
          notebook_id?: string | null
          opened_at?: string
          opened_document?: boolean
          page?: number | null
          section?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          chunk_id?: string | null
          citation_n?: number | null
          closed_at?: string | null
          created_at?: string | null
          document_id?: string | null
          document_title?: string | null
          dwell_ms?: number | null
          id?: string
          notebook_id?: string | null
          opened_at?: string
          opened_document?: boolean
          page?: number | null
          section?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      code_executions: {
        Row: {
          agent_id: string | null
          code: string | null
          created_at: string | null
          duration_ms: number | null
          error_message: string | null
          exit_code: number | null
          files: Json | null
          id: string
          memory_mb: number | null
          runtime: string | null
          simulated: boolean
          status: string
          stderr: string | null
          stdout: string | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          code?: string | null
          created_at?: string | null
          duration_ms?: number | null
          error_message?: string | null
          exit_code?: number | null
          files?: Json | null
          id?: string
          memory_mb?: number | null
          runtime?: string | null
          simulated?: boolean
          status?: string
          stderr?: string | null
          stdout?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          code?: string | null
          created_at?: string | null
          duration_ms?: number | null
          error_message?: string | null
          exit_code?: number | null
          files?: Json | null
          id?: string
          memory_mb?: number | null
          runtime?: string | null
          simulated?: boolean
          status?: string
          stderr?: string | null
          stdout?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      collections: {
        Row: {
          agent_id: string | null
          color: string | null
          created_at: string | null
          description: string | null
          icon: string | null
          id: string
          is_archived: boolean | null
          knowledge_base_id: string | null
          metadata: Json | null
          name: string | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          color?: string | null
          created_at?: string | null
          description?: string | null
          icon?: string | null
          id?: string
          is_archived?: boolean | null
          knowledge_base_id?: string | null
          metadata?: Json | null
          name?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          color?: string | null
          created_at?: string | null
          description?: string | null
          icon?: string | null
          id?: string
          is_archived?: boolean | null
          knowledge_base_id?: string | null
          metadata?: Json | null
          name?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "collections_knowledge_base_id_fkey"
            columns: ["knowledge_base_id"]
            isOneToOne: false
            referencedRelation: "knowledge_bases"
            referencedColumns: ["id"]
          },
        ]
      }
      compliance_controls: {
        Row: {
          agent_id: string | null
          auto_check_query: string | null
          category: string | null
          code: string | null
          created_at: string | null
          description: string | null
          evidence_type: string
          framework_id: string | null
          id: string
          title: string | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          auto_check_query?: string | null
          category?: string | null
          code?: string | null
          created_at?: string | null
          description?: string | null
          evidence_type?: string
          framework_id?: string | null
          id?: string
          title?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          auto_check_query?: string | null
          category?: string | null
          code?: string | null
          created_at?: string | null
          description?: string | null
          evidence_type?: string
          framework_id?: string | null
          id?: string
          title?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "compliance_controls_framework_id_fkey"
            columns: ["framework_id"]
            isOneToOne: false
            referencedRelation: "compliance_frameworks"
            referencedColumns: ["id"]
          },
        ]
      }
      compliance_evidence: {
        Row: {
          agent_id: string | null
          collected_at: string
          control_id: string | null
          created_at: string | null
          evidence_data: NonNullable<Json>
          id: string
          notes: string | null
          report_id: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          collected_at?: string
          control_id?: string | null
          created_at?: string | null
          evidence_data?: NonNullable<Json>
          id?: string
          notes?: string | null
          report_id?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          collected_at?: string
          control_id?: string | null
          created_at?: string | null
          evidence_data?: NonNullable<Json>
          id?: string
          notes?: string | null
          report_id?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "compliance_evidence_control_id_fkey"
            columns: ["control_id"]
            isOneToOne: false
            referencedRelation: "compliance_controls"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "compliance_evidence_report_id_fkey"
            columns: ["report_id"]
            isOneToOne: false
            referencedRelation: "compliance_reports"
            referencedColumns: ["id"]
          },
        ]
      }
      compliance_frameworks: {
        Row: {
          agent_id: string | null
          code: string | null
          created_at: string | null
          description: string | null
          id: string
          name: string | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          code?: string | null
          created_at?: string | null
          description?: string | null
          id?: string
          name?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          code?: string | null
          created_at?: string | null
          description?: string | null
          id?: string
          name?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      compliance_reports: {
        Row: {
          agent_id: string | null
          created_at: string | null
          failed_controls: number
          framework_id: string | null
          generated_by: string | null
          id: string
          na_controls: number
          name: string | null
          notes: string | null
          passed_controls: number
          period_end: string | null
          period_start: string | null
          published_at: string | null
          score: number | null
          status: string
          total_controls: number
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          created_at?: string | null
          failed_controls?: number
          framework_id?: string | null
          generated_by?: string | null
          id?: string
          na_controls?: number
          name?: string | null
          notes?: string | null
          passed_controls?: number
          period_end?: string | null
          period_start?: string | null
          published_at?: string | null
          score?: number | null
          status?: string
          total_controls?: number
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          created_at?: string | null
          failed_controls?: number
          framework_id?: string | null
          generated_by?: string | null
          id?: string
          na_controls?: number
          name?: string | null
          notes?: string | null
          passed_controls?: number
          period_end?: string | null
          period_start?: string | null
          published_at?: string | null
          score?: number | null
          status?: string
          total_controls?: number
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "compliance_reports_framework_id_fkey"
            columns: ["framework_id"]
            isOneToOne: false
            referencedRelation: "compliance_frameworks"
            referencedColumns: ["id"]
          },
        ]
      }
      connector_instances: {
        Row: {
          agent_id: string | null
          config: Json | null
          connector_id: string
          created_at: string | null
          created_by: string | null
          credential_id: string | null
          error_count: number | null
          health_check_result: Json | null
          id: string
          last_health_check: string | null
          last_used_at: string | null
          name: string
          status: string | null
          updated_at: string | null
          usage_count: number | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          config?: Json | null
          connector_id: string
          created_at?: string | null
          created_by?: string | null
          credential_id?: string | null
          error_count?: number | null
          health_check_result?: Json | null
          id?: string
          last_health_check?: string | null
          last_used_at?: string | null
          name: string
          status?: string | null
          updated_at?: string | null
          usage_count?: number | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          config?: Json | null
          connector_id?: string
          created_at?: string | null
          created_by?: string | null
          credential_id?: string | null
          error_count?: number | null
          health_check_result?: Json | null
          id?: string
          last_health_check?: string | null
          last_used_at?: string | null
          name?: string
          status?: string | null
          updated_at?: string | null
          usage_count?: number | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "connector_instances_connector_id_fkey"
            columns: ["connector_id"]
            isOneToOne: false
            referencedRelation: "connector_registry"
            referencedColumns: ["id"]
          },
        ]
      }
      connector_registry: {
        Row: {
          agent_id: string | null
          api_version: string | null
          auth_config_schema: Json | null
          auth_type: string | null
          base_url: string
          category: string
          color: string | null
          created_at: string | null
          description: string
          documentation_url: string | null
          health_check_endpoint: string | null
          icon: string | null
          id: string
          name: string
          operations: NonNullable<Json>
          rate_limit_per_minute: number | null
          slug: string
          status: string | null
          supports_polling: boolean | null
          supports_webhooks: boolean | null
          tags: string[] | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          api_version?: string | null
          auth_config_schema?: Json | null
          auth_type?: string | null
          base_url: string
          category: string
          color?: string | null
          created_at?: string | null
          description: string
          documentation_url?: string | null
          health_check_endpoint?: string | null
          icon?: string | null
          id?: string
          name: string
          operations?: NonNullable<Json>
          rate_limit_per_minute?: number | null
          slug: string
          status?: string | null
          supports_polling?: boolean | null
          supports_webhooks?: boolean | null
          tags?: string[] | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          api_version?: string | null
          auth_config_schema?: Json | null
          auth_type?: string | null
          base_url?: string
          category?: string
          color?: string | null
          created_at?: string | null
          description?: string
          documentation_url?: string | null
          health_check_endpoint?: string | null
          icon?: string | null
          id?: string
          name?: string
          operations?: NonNullable<Json>
          rate_limit_per_minute?: number | null
          slug?: string
          status?: string | null
          supports_polling?: boolean | null
          supports_webhooks?: boolean | null
          tags?: string[] | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      consent_records: {
        Row: {
          agent_id: string | null
          consent_type: string | null
          created_at: string | null
          granted: boolean
          granted_at: string | null
          id: string
          ip_address: string | null
          legal_basis: string
          metadata: Json | null
          purpose: string
          revoked_at: string | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          consent_type?: string | null
          created_at?: string | null
          granted?: boolean
          granted_at?: string | null
          id?: string
          ip_address?: string | null
          legal_basis: string
          metadata?: Json | null
          purpose: string
          revoked_at?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          consent_type?: string | null
          created_at?: string | null
          granted?: boolean
          granted_at?: string | null
          id?: string
          ip_address?: string | null
          legal_basis?: string
          metadata?: Json | null
          purpose?: string
          revoked_at?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      cost_alerts: {
        Row: {
          acknowledged_at: string | null
          acknowledged_by: string | null
          agent_id: string | null
          baseline_cost_usd: number | null
          created_at: string | null
          id: string
          observed_cost_usd: number | null
          scope: string | null
          scope_id: string | null
          scope_label: string | null
          severity: string | null
          triggered_at: string
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
          z_score: number | null
        }
        ComputedFields: never
        Insert: {
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          agent_id?: string | null
          baseline_cost_usd?: number | null
          created_at?: string | null
          id?: string
          observed_cost_usd?: number | null
          scope?: string | null
          scope_id?: string | null
          scope_label?: string | null
          severity?: string | null
          triggered_at?: string
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
          z_score?: number | null
        }
        Update: {
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          agent_id?: string | null
          baseline_cost_usd?: number | null
          created_at?: string | null
          id?: string
          observed_cost_usd?: number | null
          scope?: string | null
          scope_id?: string | null
          scope_label?: string | null
          severity?: string | null
          triggered_at?: string
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
          z_score?: number | null
        }
        Relationships: []
      }
      cost_baselines: {
        Row: {
          agent_id: string | null
          avg_cost_usd: number
          computed_at: string
          created_at: string | null
          day_of_week: number | null
          hour_of_day: number | null
          id: string
          sample_count: number
          scope: string | null
          scope_id: string | null
          stddev_cost_usd: number
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          avg_cost_usd?: number
          computed_at?: string
          created_at?: string | null
          day_of_week?: number | null
          hour_of_day?: number | null
          id?: string
          sample_count?: number
          scope?: string | null
          scope_id?: string | null
          stddev_cost_usd?: number
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          avg_cost_usd?: number
          computed_at?: string
          created_at?: string | null
          day_of_week?: number | null
          hour_of_day?: number | null
          id?: string
          sample_count?: number
          scope?: string | null
          scope_id?: string | null
          stddev_cost_usd?: number
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      creator_payouts: {
        Row: {
          agent_id: string | null
          created_at: string | null
          creator_id: string | null
          id: string
          payout_method: string | null
          payout_ref: string | null
          period_end: string | null
          period_start: string | null
          status: string
          total_cents: number
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          created_at?: string | null
          creator_id?: string | null
          id?: string
          payout_method?: string | null
          payout_ref?: string | null
          period_end?: string | null
          period_start?: string | null
          status?: string
          total_cents?: number
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          created_at?: string | null
          creator_id?: string | null
          id?: string
          payout_method?: string | null
          payout_ref?: string | null
          period_end?: string | null
          period_start?: string | null
          status?: string
          total_cents?: number
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      credential_audit_logs: {
        Row: {
          action: string
          actor_id: string | null
          actor_type: string | null
          agent_id: string | null
          created_at: string | null
          credential_id: string
          details: Json | null
          id: string
          ip_address: string | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          actor_type?: string | null
          agent_id?: string | null
          created_at?: string | null
          credential_id: string
          details?: Json | null
          id?: string
          ip_address?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          actor_type?: string | null
          agent_id?: string | null
          created_at?: string | null
          credential_id?: string
          details?: Json | null
          id?: string
          ip_address?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "credential_audit_logs_credential_id_fkey"
            columns: ["credential_id"]
            isOneToOne: false
            referencedRelation: "credential_vault"
            referencedColumns: ["id"]
          },
        ]
      }
      credential_vault: {
        Row: {
          access_count: number | null
          agent_id: string | null
          allowed_agents: string[] | null
          allowed_workflows: string[] | null
          created_at: string | null
          created_by: string | null
          credential_type: string
          description: string | null
          encrypted_data: string
          expires_at: string | null
          id: string
          last_accessed_at: string | null
          last_rotated_at: string | null
          name: string
          next_rotation_at: string | null
          rotation_interval_days: number | null
          service_name: string
          status: string | null
          tags: string[] | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          access_count?: number | null
          agent_id?: string | null
          allowed_agents?: string[] | null
          allowed_workflows?: string[] | null
          created_at?: string | null
          created_by?: string | null
          credential_type: string
          description?: string | null
          encrypted_data: string
          expires_at?: string | null
          id?: string
          last_accessed_at?: string | null
          last_rotated_at?: string | null
          name: string
          next_rotation_at?: string | null
          rotation_interval_days?: number | null
          service_name: string
          status?: string | null
          tags?: string[] | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          access_count?: number | null
          agent_id?: string | null
          allowed_agents?: string[] | null
          allowed_workflows?: string[] | null
          created_at?: string | null
          created_by?: string | null
          credential_type?: string
          description?: string | null
          encrypted_data?: string
          expires_at?: string | null
          id?: string
          last_accessed_at?: string | null
          last_rotated_at?: string | null
          name?: string
          next_rotation_at?: string | null
          rotation_interval_days?: number | null
          service_name?: string
          status?: string | null
          tags?: string[] | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      crm_activities: {
        Row: {
          activity_type: string | null
          actor_id: string | null
          agent_id: string | null
          body: string | null
          company_id: string | null
          contact_id: string | null
          created_at: string | null
          deal_id: string | null
          deleted_at: string | null
          id: string
          metadata: NonNullable<Json>
          occurred_at: string
          source: string
          trace_id: string | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          activity_type?: string | null
          actor_id?: string | null
          agent_id?: string | null
          body?: string | null
          company_id?: string | null
          contact_id?: string | null
          created_at?: string | null
          deal_id?: string | null
          deleted_at?: string | null
          id?: string
          metadata?: NonNullable<Json>
          occurred_at?: string
          source?: string
          trace_id?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          activity_type?: string | null
          actor_id?: string | null
          agent_id?: string | null
          body?: string | null
          company_id?: string | null
          contact_id?: string | null
          created_at?: string | null
          deal_id?: string | null
          deleted_at?: string | null
          id?: string
          metadata?: NonNullable<Json>
          occurred_at?: string
          source?: string
          trace_id?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "crm_activities_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "crm_companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_activities_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "crm_contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_activities_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "crm_deals"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_cadence_enrollments: {
        Row: {
          agent_id: string | null
          attempts: number
          cadence_id: string | null
          contact_id: string | null
          created_at: string | null
          current_step: number
          deal_id: string | null
          id: string
          last_error: string | null
          last_sent_at: string | null
          next_run_at: string
          status: string
          stop_reason: string | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          attempts?: number
          cadence_id?: string | null
          contact_id?: string | null
          created_at?: string | null
          current_step?: number
          deal_id?: string | null
          id?: string
          last_error?: string | null
          last_sent_at?: string | null
          next_run_at?: string
          status?: string
          stop_reason?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          attempts?: number
          cadence_id?: string | null
          contact_id?: string | null
          created_at?: string | null
          current_step?: number
          deal_id?: string | null
          id?: string
          last_error?: string | null
          last_sent_at?: string | null
          next_run_at?: string
          status?: string
          stop_reason?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "crm_cadence_enrollments_cadence_id_fkey"
            columns: ["cadence_id"]
            isOneToOne: false
            referencedRelation: "crm_cadences"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_cadence_enrollments_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "crm_contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_cadence_enrollments_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "crm_deals"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_cadence_runs: {
        Row: {
          agent_id: string | null
          capped: number
          claimed: number
          completed: number
          created_at: string | null
          dry_run: boolean
          duration_ms: number
          error_message: string | null
          failed: number
          id: string
          sent: number
          skipped: number
          stopped: number
          triggered_by: string
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          capped?: number
          claimed?: number
          completed?: number
          created_at?: string | null
          dry_run?: boolean
          duration_ms?: number
          error_message?: string | null
          failed?: number
          id?: string
          sent?: number
          skipped?: number
          stopped?: number
          triggered_by?: string
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          capped?: number
          claimed?: number
          completed?: number
          created_at?: string | null
          dry_run?: boolean
          duration_ms?: number
          error_message?: string | null
          failed?: number
          id?: string
          sent?: number
          skipped?: number
          stopped?: number
          triggered_by?: string
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      crm_cadence_steps: {
        Row: {
          agent_id: string | null
          body: string | null
          cadence_id: string | null
          channel: string | null
          created_at: string | null
          delay_hours: number
          id: string
          position: number | null
          subject: string | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          body?: string | null
          cadence_id?: string | null
          channel?: string | null
          created_at?: string | null
          delay_hours?: number
          id?: string
          position?: number | null
          subject?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          body?: string | null
          cadence_id?: string | null
          channel?: string | null
          created_at?: string | null
          delay_hours?: number
          id?: string
          position?: number | null
          subject?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "crm_cadence_steps_cadence_id_fkey"
            columns: ["cadence_id"]
            isOneToOne: false
            referencedRelation: "crm_cadences"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_cadences: {
        Row: {
          agent_id: string | null
          created_at: string | null
          daily_send_cap: number
          deleted_at: string | null
          description: string | null
          id: string
          is_active: boolean
          name: string | null
          trigger_tier: string | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          created_at?: string | null
          daily_send_cap?: number
          deleted_at?: string | null
          description?: string | null
          id?: string
          is_active?: boolean
          name?: string | null
          trigger_tier?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          created_at?: string | null
          daily_send_cap?: number
          deleted_at?: string | null
          description?: string | null
          id?: string
          is_active?: boolean
          name?: string | null
          trigger_tier?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      crm_companies: {
        Row: {
          agent_id: string | null
          country: string | null
          created_at: string | null
          deleted_at: string | null
          domain: string | null
          enrichment_json: NonNullable<Json>
          external_ref: string | null
          icp_profile_id: string | null
          icp_score: number | null
          id: string
          industry: string | null
          name: string | null
          score_reason: NonNullable<Json>
          scored_at: string | null
          size_band: string | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          country?: string | null
          created_at?: string | null
          deleted_at?: string | null
          domain?: string | null
          enrichment_json?: NonNullable<Json>
          external_ref?: string | null
          icp_profile_id?: string | null
          icp_score?: number | null
          id?: string
          industry?: string | null
          name?: string | null
          score_reason?: NonNullable<Json>
          scored_at?: string | null
          size_band?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          country?: string | null
          created_at?: string | null
          deleted_at?: string | null
          domain?: string | null
          enrichment_json?: NonNullable<Json>
          external_ref?: string | null
          icp_profile_id?: string | null
          icp_score?: number | null
          id?: string
          industry?: string | null
          name?: string | null
          score_reason?: NonNullable<Json>
          scored_at?: string | null
          size_band?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      crm_contacts: {
        Row: {
          agent_id: string | null
          company_id: string | null
          created_at: string | null
          deleted_at: string | null
          email: string | null
          enrichment_json: NonNullable<Json>
          external_ref: string | null
          full_name: string | null
          id: string
          job_title: string | null
          opted_out: boolean
          phone: string | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          company_id?: string | null
          created_at?: string | null
          deleted_at?: string | null
          email?: string | null
          enrichment_json?: NonNullable<Json>
          external_ref?: string | null
          full_name?: string | null
          id?: string
          job_title?: string | null
          opted_out?: boolean
          phone?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          company_id?: string | null
          created_at?: string | null
          deleted_at?: string | null
          email?: string | null
          enrichment_json?: NonNullable<Json>
          external_ref?: string | null
          full_name?: string | null
          id?: string
          job_title?: string | null
          opted_out?: boolean
          phone?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "crm_contacts_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "crm_companies"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_deals: {
        Row: {
          agent_id: string | null
          amount: number
          closed_at: string | null
          company_id: string | null
          contact_id: string | null
          created_at: string | null
          currency: string
          deleted_at: string | null
          expected_close_at: string | null
          external_ref: string | null
          icp_profile_id: string | null
          id: string
          last_activity_at: string | null
          lead_score: number | null
          owner_id: string | null
          pipeline_id: string | null
          score_breakdown: NonNullable<Json>
          score_reason: NonNullable<Json>
          scored_at: string | null
          stage_id: string | null
          status: string
          title: string | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          amount?: number
          closed_at?: string | null
          company_id?: string | null
          contact_id?: string | null
          created_at?: string | null
          currency?: string
          deleted_at?: string | null
          expected_close_at?: string | null
          external_ref?: string | null
          icp_profile_id?: string | null
          id?: string
          last_activity_at?: string | null
          lead_score?: number | null
          owner_id?: string | null
          pipeline_id?: string | null
          score_breakdown?: NonNullable<Json>
          score_reason?: NonNullable<Json>
          scored_at?: string | null
          stage_id?: string | null
          status?: string
          title?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          amount?: number
          closed_at?: string | null
          company_id?: string | null
          contact_id?: string | null
          created_at?: string | null
          currency?: string
          deleted_at?: string | null
          expected_close_at?: string | null
          external_ref?: string | null
          icp_profile_id?: string | null
          id?: string
          last_activity_at?: string | null
          lead_score?: number | null
          owner_id?: string | null
          pipeline_id?: string | null
          score_breakdown?: NonNullable<Json>
          score_reason?: NonNullable<Json>
          scored_at?: string | null
          stage_id?: string | null
          status?: string
          title?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "crm_deals_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "crm_companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_deals_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "crm_contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_deals_pipeline_id_fkey"
            columns: ["pipeline_id"]
            isOneToOne: false
            referencedRelation: "crm_pipelines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_deals_stage_id_fkey"
            columns: ["stage_id"]
            isOneToOne: false
            referencedRelation: "crm_stages"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_events: {
        Row: {
          actor_id: string | null
          dedupe_key: string | null
          entity_id: string | null
          entity_type: string
          event_type: string
          id: string
          payload: Json
          processed_at: string | null
          received_at: string
          routed_agent_id: string | null
          routing_error: string | null
          routing_status: string
          trace_id: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          dedupe_key?: string | null
          entity_id?: string | null
          entity_type?: string
          event_type?: string
          id?: string
          payload?: Json
          processed_at?: string | null
          received_at?: string
          routed_agent_id?: string | null
          routing_error?: string | null
          routing_status?: string
          trace_id?: string | null
          workspace_id?: string
        }
        Update: {
          actor_id?: string | null
          dedupe_key?: string | null
          entity_id?: string | null
          entity_type?: string
          event_type?: string
          id?: string
          payload?: Json
          processed_at?: string | null
          received_at?: string
          routed_agent_id?: string | null
          routing_error?: string | null
          routing_status?: string
          trace_id?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_events_routed_agent_id_fkey"
            columns: ["routed_agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_events_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_icp_profiles: {
        Row: {
          agent_id: string | null
          created_at: string | null
          deleted_at: string | null
          description: string | null
          hot_threshold: number
          id: string
          is_default: boolean
          max_company_size: number | null
          min_company_size: number | null
          name: string | null
          qualified_threshold: number
          target_industries: string[]
          target_job_titles: string[]
          updated_at: string | null
          user_id: string | null
          version: number | null
          weight_company_size: number
          weight_engagement: number
          weight_industry: number
          weight_job_title: number
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          created_at?: string | null
          deleted_at?: string | null
          description?: string | null
          hot_threshold?: number
          id?: string
          is_default?: boolean
          max_company_size?: number | null
          min_company_size?: number | null
          name?: string | null
          qualified_threshold?: number
          target_industries?: string[]
          target_job_titles?: string[]
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          weight_company_size?: number
          weight_engagement?: number
          weight_industry?: number
          weight_job_title?: number
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          created_at?: string | null
          deleted_at?: string | null
          description?: string | null
          hot_threshold?: number
          id?: string
          is_default?: boolean
          max_company_size?: number | null
          min_company_size?: number | null
          name?: string | null
          qualified_threshold?: number
          target_industries?: string[]
          target_job_titles?: string[]
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          weight_company_size?: number
          weight_engagement?: number
          weight_industry?: number
          weight_job_title?: number
          workspace_id?: string | null
        }
        Relationships: []
      }
      crm_pipelines: {
        Row: {
          agent_id: string | null
          created_at: string | null
          deleted_at: string | null
          external_ref: string | null
          id: string
          is_default: boolean
          name: string | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          created_at?: string | null
          deleted_at?: string | null
          external_ref?: string | null
          id?: string
          is_default?: boolean
          name?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          created_at?: string | null
          deleted_at?: string | null
          external_ref?: string | null
          id?: string
          is_default?: boolean
          name?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      crm_stages: {
        Row: {
          agent_id: string | null
          created_at: string | null
          deleted_at: string | null
          external_ref: string | null
          id: string
          is_lost: boolean
          is_won: boolean
          name: string | null
          pipeline_id: string | null
          position: number
          updated_at: string | null
          user_id: string | null
          version: number | null
          win_probability: number
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          created_at?: string | null
          deleted_at?: string | null
          external_ref?: string | null
          id?: string
          is_lost?: boolean
          is_won?: boolean
          name?: string | null
          pipeline_id?: string | null
          position?: number
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          win_probability?: number
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          created_at?: string | null
          deleted_at?: string | null
          external_ref?: string | null
          id?: string
          is_lost?: boolean
          is_won?: boolean
          name?: string | null
          pipeline_id?: string | null
          position?: number
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          win_probability?: number
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "crm_stages_pipeline_id_fkey"
            columns: ["pipeline_id"]
            isOneToOne: false
            referencedRelation: "crm_pipelines"
            referencedColumns: ["id"]
          },
        ]
      }
      cron_schedule_executions: {
        Row: {
          agent_id: string | null
          attempt: number | null
          completed_at: string | null
          created_at: string | null
          duration_ms: number | null
          error: string | null
          finished_at: string | null
          id: string
          result: Json | null
          schedule_id: string | null
          started_at: string | null
          status: string | null
          triggered_by: string | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          attempt?: number | null
          completed_at?: string | null
          created_at?: string | null
          duration_ms?: number | null
          error?: string | null
          finished_at?: string | null
          id?: string
          result?: Json | null
          schedule_id?: string | null
          started_at?: string | null
          status?: string | null
          triggered_by?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          attempt?: number | null
          completed_at?: string | null
          created_at?: string | null
          duration_ms?: number | null
          error?: string | null
          finished_at?: string | null
          id?: string
          result?: Json | null
          schedule_id?: string | null
          started_at?: string | null
          status?: string | null
          triggered_by?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      cron_schedules: {
        Row: {
          agent_id: string | null
          created_at: string | null
          created_by: string | null
          cron_expression: string | null
          description: string | null
          failure_count: number | null
          frequency: string
          id: string
          interval_seconds: number | null
          is_active: boolean | null
          last_run_at: string | null
          last_status: string | null
          max_retries: number | null
          max_runs: number | null
          metadata: Json | null
          name: string | null
          next_run_at: string | null
          retry_on_failure: boolean | null
          run_count: number | null
          status: string | null
          target_config: Json | null
          target_id: string | null
          target_type: string | null
          task_name: string | null
          task_payload: Json | null
          timezone: string | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          created_at?: string | null
          created_by?: string | null
          cron_expression?: string | null
          description?: string | null
          failure_count?: number | null
          frequency: string
          id?: string
          interval_seconds?: number | null
          is_active?: boolean | null
          last_run_at?: string | null
          last_status?: string | null
          max_retries?: number | null
          max_runs?: number | null
          metadata?: Json | null
          name?: string | null
          next_run_at?: string | null
          retry_on_failure?: boolean | null
          run_count?: number | null
          status?: string | null
          target_config?: Json | null
          target_id?: string | null
          target_type?: string | null
          task_name?: string | null
          task_payload?: Json | null
          timezone?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          created_at?: string | null
          created_by?: string | null
          cron_expression?: string | null
          description?: string | null
          failure_count?: number | null
          frequency?: string
          id?: string
          interval_seconds?: number | null
          is_active?: boolean | null
          last_run_at?: string | null
          last_status?: string | null
          max_retries?: number | null
          max_runs?: number | null
          metadata?: Json | null
          name?: string | null
          next_run_at?: string | null
          retry_on_failure?: boolean | null
          run_count?: number | null
          status?: string | null
          target_config?: Json | null
          target_id?: string | null
          target_type?: string | null
          task_name?: string | null
          task_payload?: Json | null
          timezone?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      data_breach_log: {
        Row: {
          affected_data_categories: string[] | null
          affected_tables: string[] | null
          affected_users_count: number | null
          agent_id: string | null
          anpd_incident_id: string | null
          breach_type: string
          containment_at: string | null
          created_at: string | null
          description: string
          detection_at: string
          detection_method: string | null
          id: string
          metadata: Json | null
          mitigation_steps: Json | null
          notification_to_authority_at: string | null
          notification_to_users_at: string | null
          reported_by: string | null
          resolved_at: string | null
          severity: string
          status: string | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          affected_data_categories?: string[] | null
          affected_tables?: string[] | null
          affected_users_count?: number | null
          agent_id?: string | null
          anpd_incident_id?: string | null
          breach_type: string
          containment_at?: string | null
          created_at?: string | null
          description: string
          detection_at?: string
          detection_method?: string | null
          id?: string
          metadata?: Json | null
          mitigation_steps?: Json | null
          notification_to_authority_at?: string | null
          notification_to_users_at?: string | null
          reported_by?: string | null
          resolved_at?: string | null
          severity?: string
          status?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          affected_data_categories?: string[] | null
          affected_tables?: string[] | null
          affected_users_count?: number | null
          agent_id?: string | null
          anpd_incident_id?: string | null
          breach_type?: string
          containment_at?: string | null
          created_at?: string | null
          description?: string
          detection_at?: string
          detection_method?: string | null
          id?: string
          metadata?: Json | null
          mitigation_steps?: Json | null
          notification_to_authority_at?: string | null
          notification_to_users_at?: string | null
          reported_by?: string | null
          resolved_at?: string | null
          severity?: string
          status?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      data_deletion_requests: {
        Row: {
          agent_id: string | null
          completed_at: string | null
          created_at: string | null
          error: string | null
          id: string
          items_deleted: number | null
          metadata: Json | null
          reason: string | null
          requested_at: string | null
          scope: string
          status: string
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          completed_at?: string | null
          created_at?: string | null
          error?: string | null
          id?: string
          items_deleted?: number | null
          metadata?: Json | null
          reason?: string | null
          requested_at?: string | null
          scope?: string
          status?: string
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          completed_at?: string | null
          created_at?: string | null
          error?: string | null
          id?: string
          items_deleted?: number | null
          metadata?: Json | null
          reason?: string | null
          requested_at?: string | null
          scope?: string
          status?: string
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      data_processing_register: {
        Row: {
          agent_id: string | null
          created_at: string | null
          created_by: string | null
          data_category: string
          data_sources: string[] | null
          data_type: string
          description: string | null
          has_international_transfer: boolean | null
          id: string
          last_reviewed_at: string | null
          legal_basis: string
          next_review_due: string | null
          processing_purpose: string
          recipients: string[] | null
          retention_period: string | null
          risk_level: string | null
          security_measures: string[] | null
          transfer_countries: string[] | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          created_at?: string | null
          created_by?: string | null
          data_category: string
          data_sources?: string[] | null
          data_type: string
          description?: string | null
          has_international_transfer?: boolean | null
          id?: string
          last_reviewed_at?: string | null
          legal_basis: string
          next_review_due?: string | null
          processing_purpose: string
          recipients?: string[] | null
          retention_period?: string | null
          risk_level?: string | null
          security_measures?: string[] | null
          transfer_countries?: string[] | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          created_at?: string | null
          created_by?: string | null
          data_category?: string
          data_sources?: string[] | null
          data_type?: string
          description?: string | null
          has_international_transfer?: boolean | null
          id?: string
          last_reviewed_at?: string | null
          legal_basis?: string
          next_review_due?: string | null
          processing_purpose?: string
          recipients?: string[] | null
          retention_period?: string | null
          risk_level?: string | null
          security_measures?: string[] | null
          transfer_countries?: string[] | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      data_retention_policies: {
        Row: {
          agent_id: string | null
          anonymization_method: string | null
          auto_anonymize: boolean | null
          created_at: string | null
          created_by: string | null
          data_type: string
          escalation_before_delete: boolean | null
          id: string
          is_active: boolean | null
          retention_days: number
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          anonymization_method?: string | null
          auto_anonymize?: boolean | null
          created_at?: string | null
          created_by?: string | null
          data_type: string
          escalation_before_delete?: boolean | null
          id?: string
          is_active?: boolean | null
          retention_days: number
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          anonymization_method?: string | null
          auto_anonymize?: boolean | null
          created_at?: string | null
          created_by?: string | null
          data_type?: string
          escalation_before_delete?: boolean | null
          id?: string
          is_active?: boolean | null
          retention_days?: number
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      data_subject_requests: {
        Row: {
          agent_id: string | null
          created_at: string | null
          deadline_at: string
          denied_reason: string | null
          description: string | null
          id: string
          ip_address: string | null
          metadata: Json | null
          request_type: string
          responded_at: string | null
          response_data: Json | null
          status: string
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          created_at?: string | null
          deadline_at: string
          denied_reason?: string | null
          description?: string | null
          id?: string
          ip_address?: string | null
          metadata?: Json | null
          request_type: string
          responded_at?: string | null
          response_data?: Json | null
          status?: string
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          created_at?: string | null
          deadline_at?: string
          denied_reason?: string | null
          description?: string | null
          id?: string
          ip_address?: string | null
          metadata?: Json | null
          request_type?: string
          responded_at?: string | null
          response_data?: Json | null
          status?: string
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      datahub_sync_state: {
        Row: {
          created_at: string
          enabled: boolean
          error: string | null
          id: string
          last_sync_at: string | null
          next_sync_at: string | null
          records_synced: number
          records_total: number
          source_db: string
          source_table: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          enabled?: boolean
          error?: string | null
          id?: string
          last_sync_at?: string | null
          next_sync_at?: string | null
          records_synced?: number
          records_total?: number
          source_db: string
          source_table: string
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          enabled?: boolean
          error?: string | null
          id?: string
          last_sync_at?: string | null
          next_sync_at?: string | null
          records_synced?: number
          records_total?: number
          source_db?: string
          source_table?: string
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      dead_letter_queue: {
        Row: {
          agent_id: string | null
          attempts: number | null
          created_at: string | null
          error: string
          id: string
          operation: string
          payload: Json | null
          resolved_at: string | null
          retry_policy: Json | null
          source: string
          status: string | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          attempts?: number | null
          created_at?: string | null
          error: string
          id?: string
          operation: string
          payload?: Json | null
          resolved_at?: string | null
          retry_policy?: Json | null
          source: string
          status?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          attempts?: number | null
          created_at?: string | null
          error?: string
          id?: string
          operation?: string
          payload?: Json | null
          resolved_at?: string | null
          retry_policy?: Json | null
          source?: string
          status?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      deploy_connections: {
        Row: {
          agent_id: string | null
          channel: string | null
          config: Json | null
          created_at: string | null
          error_message: string | null
          id: string
          last_message_at: string | null
          message_count: number | null
          status: string | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          webhook_url: string | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          channel?: string | null
          config?: Json | null
          created_at?: string | null
          error_message?: string | null
          id?: string
          last_message_at?: string | null
          message_count?: number | null
          status?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          webhook_url?: string | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          channel?: string | null
          config?: Json | null
          created_at?: string | null
          error_message?: string | null
          id?: string
          last_message_at?: string | null
          message_count?: number | null
          status?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          webhook_url?: string | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      document_ingestion_events: {
        Row: {
          created_at: string
          id: string
          ingestion_id: string
          message: string | null
          metadata: NonNullable<Json>
          progress_pct: number
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          ingestion_id: string
          message?: string | null
          metadata?: NonNullable<Json>
          progress_pct?: number
          status: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          ingestion_id?: string
          message?: string | null
          metadata?: NonNullable<Json>
          progress_pct?: number
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "document_ingestion_events_ingestion_id_fkey"
            columns: ["ingestion_id"]
            isOneToOne: false
            referencedRelation: "document_ingestions"
            referencedColumns: ["id"]
          },
        ]
      }
      document_ingestions: {
        Row: {
          agent_id: string | null
          cancel_requested: boolean
          collection_id: string | null
          content_hash: string | null
          created_at: string | null
          deduped_from: string | null
          document_id: string | null
          error_message: string | null
          extraction_method: string | null
          filename: string
          id: string
          mime: string
          pages: number | null
          progress_pct: number
          size_bytes: number
          status: string
          storage_path: string | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          cancel_requested?: boolean
          collection_id?: string | null
          content_hash?: string | null
          created_at?: string | null
          deduped_from?: string | null
          document_id?: string | null
          error_message?: string | null
          extraction_method?: string | null
          filename?: string
          id?: string
          mime?: string
          pages?: number | null
          progress_pct?: number
          size_bytes?: number
          status?: string
          storage_path?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          cancel_requested?: boolean
          collection_id?: string | null
          content_hash?: string | null
          created_at?: string | null
          deduped_from?: string | null
          document_id?: string | null
          error_message?: string | null
          extraction_method?: string | null
          filename?: string
          id?: string
          mime?: string
          pages?: number | null
          progress_pct?: number
          size_bytes?: number
          status?: string
          storage_path?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "document_ingestions_collection_id_fkey"
            columns: ["collection_id"]
            isOneToOne: false
            referencedRelation: "collections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "document_ingestions_deduped_from_fkey"
            columns: ["deduped_from"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "document_ingestions_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
        ]
      }
      documents: {
        Row: {
          agent_id: string | null
          chunk_overlap: number | null
          chunk_size: number | null
          chunk_strategy: string | null
          chunk_version: number | null
          collection_id: string | null
          content_hash: string | null
          created_at: string | null
          id: string
          metadata: Json | null
          mime_type: string | null
          parsed_text: string | null
          size_bytes: number | null
          source_type: string | null
          source_url: string | null
          status: string | null
          title: string | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          chunk_overlap?: number | null
          chunk_size?: number | null
          chunk_strategy?: string | null
          chunk_version?: number | null
          collection_id?: string | null
          content_hash?: string | null
          created_at?: string | null
          id?: string
          metadata?: Json | null
          mime_type?: string | null
          parsed_text?: string | null
          size_bytes?: number | null
          source_type?: string | null
          source_url?: string | null
          status?: string | null
          title?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          chunk_overlap?: number | null
          chunk_size?: number | null
          chunk_strategy?: string | null
          chunk_version?: number | null
          collection_id?: string | null
          content_hash?: string | null
          created_at?: string | null
          id?: string
          metadata?: Json | null
          mime_type?: string | null
          parsed_text?: string | null
          size_bytes?: number | null
          source_type?: string | null
          source_url?: string | null
          status?: string | null
          title?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "documents_collection_id_fkey"
            columns: ["collection_id"]
            isOneToOne: false
            referencedRelation: "collections"
            referencedColumns: ["id"]
          },
        ]
      }
      dr_drills: {
        Row: {
          actual_rpo_seconds: number | null
          actual_rto_seconds: number | null
          agent_id: string | null
          created_at: string | null
          created_by: string | null
          description: string | null
          ended_at: string | null
          error_message: string | null
          executor_id: string | null
          id: string
          name: string | null
          rpo_target_seconds: number
          rto_target_seconds: number
          scheduled_at: string
          scope: string | null
          started_at: string | null
          status: string
          success: boolean | null
          target_tables: string[]
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          actual_rpo_seconds?: number | null
          actual_rto_seconds?: number | null
          agent_id?: string | null
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          ended_at?: string | null
          error_message?: string | null
          executor_id?: string | null
          id?: string
          name?: string | null
          rpo_target_seconds?: number
          rto_target_seconds?: number
          scheduled_at?: string
          scope?: string | null
          started_at?: string | null
          status?: string
          success?: boolean | null
          target_tables?: string[]
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          actual_rpo_seconds?: number | null
          actual_rto_seconds?: number | null
          agent_id?: string | null
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          ended_at?: string | null
          error_message?: string | null
          executor_id?: string | null
          id?: string
          name?: string | null
          rpo_target_seconds?: number
          rto_target_seconds?: number
          scheduled_at?: string
          scope?: string | null
          started_at?: string | null
          status?: string
          success?: boolean | null
          target_tables?: string[]
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      dr_restore_logs: {
        Row: {
          agent_id: string | null
          created_at: string | null
          drill_id: string | null
          duration_ms: number | null
          ended_at: string | null
          error_message: string | null
          id: string
          metadata: NonNullable<Json>
          started_at: string
          status: string | null
          step: string | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          created_at?: string | null
          drill_id?: string | null
          duration_ms?: number | null
          ended_at?: string | null
          error_message?: string | null
          id?: string
          metadata?: NonNullable<Json>
          started_at?: string
          status?: string | null
          step?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          created_at?: string | null
          drill_id?: string | null
          duration_ms?: number | null
          ended_at?: string | null
          error_message?: string | null
          id?: string
          metadata?: NonNullable<Json>
          started_at?: string
          status?: string | null
          step?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "dr_restore_logs_drill_id_fkey"
            columns: ["drill_id"]
            isOneToOne: false
            referencedRelation: "dr_drills"
            referencedColumns: ["id"]
          },
        ]
      }
      dr_snapshots: {
        Row: {
          agent_id: string | null
          captured_at: string
          checksum: string
          created_at: string | null
          drill_id: string | null
          id: string
          row_count: number
          size_bytes: number
          snapshot_data: NonNullable<Json>
          table_name: string | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          captured_at?: string
          checksum?: string
          created_at?: string | null
          drill_id?: string | null
          id?: string
          row_count?: number
          size_bytes?: number
          snapshot_data?: NonNullable<Json>
          table_name?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          captured_at?: string
          checksum?: string
          created_at?: string | null
          drill_id?: string | null
          id?: string
          row_count?: number
          size_bytes?: number
          snapshot_data?: NonNullable<Json>
          table_name?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "dr_snapshots_drill_id_fkey"
            columns: ["drill_id"]
            isOneToOne: false
            referencedRelation: "dr_drills"
            referencedColumns: ["id"]
          },
        ]
      }
      edge_invocations: {
        Row: {
          agent_id: string | null
          created_at: string
          error_message: string | null
          function_name: string
          id: number
          latency_ms: number | null
          ok: boolean
          status_code: number | null
          trace_id: string | null
          user_id: string | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          created_at?: string
          error_message?: string | null
          function_name: string
          id?: never
          latency_ms?: number | null
          ok?: boolean
          status_code?: number | null
          trace_id?: string | null
          user_id?: string | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          created_at?: string
          error_message?: string | null
          function_name?: string
          id?: never
          latency_ms?: number | null
          ok?: boolean
          status_code?: number | null
          trace_id?: string | null
          user_id?: string | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      entity_resolution_logs: {
        Row: {
          agent_id: string | null
          confidence: number | null
          created_at: string | null
          id: string
          merged_entity_id: string | null
          primary_entity_id: string | null
          resolution_method: string | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          confidence?: number | null
          created_at?: string | null
          id?: string
          merged_entity_id?: string | null
          primary_entity_id?: string | null
          resolution_method?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          confidence?: number | null
          created_at?: string | null
          id?: string
          merged_entity_id?: string | null
          primary_entity_id?: string | null
          resolution_method?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "entity_resolution_logs_primary_entity_id_fkey"
            columns: ["primary_entity_id"]
            isOneToOne: false
            referencedRelation: "knowledge_entities"
            referencedColumns: ["id"]
          },
        ]
      }
      environments: {
        Row: {
          agent_id: string | null
          config: Json | null
          created_at: string | null
          id: string
          name: string
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          config?: Json | null
          created_at?: string | null
          id?: string
          name?: string
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          config?: Json | null
          created_at?: string | null
          id?: string
          name?: string
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      eval_runs: {
        Row: {
          agent_id: string | null
          created_at: string | null
          created_by: string | null
          id: string
          metric_type: string | null
          sample_count: number
          scores: NonNullable<Json>
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          created_at?: string | null
          created_by?: string | null
          id?: string
          metric_type?: string | null
          sample_count?: number
          scores?: NonNullable<Json>
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          created_at?: string | null
          created_by?: string | null
          id?: string
          metric_type?: string | null
          sample_count?: number
          scores?: NonNullable<Json>
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      evaluation_datasets: {
        Row: {
          agent_id: string | null
          case_count: number | null
          created_at: string | null
          description: string | null
          id: string
          name: string | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          case_count?: number | null
          created_at?: string | null
          description?: string | null
          id?: string
          name?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          case_count?: number | null
          created_at?: string | null
          description?: string | null
          id?: string
          name?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      evaluation_runs: {
        Row: {
          agent_id: string | null
          completed_at: string | null
          created_at: string | null
          id: string
          name: string
          pass_rate: number | null
          results: Json | null
          status: string | null
          test_cases: number | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          completed_at?: string | null
          created_at?: string | null
          id?: string
          name: string
          pass_rate?: number | null
          results?: Json | null
          status?: string | null
          test_cases?: number | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          completed_at?: string | null
          created_at?: string | null
          id?: string
          name?: string
          pass_rate?: number | null
          results?: Json | null
          status?: string | null
          test_cases?: number | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "evaluation_runs_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "evaluation_runs_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      evento_inbox: {
        Row: {
          dados: NonNullable<Json>
          evento_id: string
          ids: NonNullable<Json>
          ocorrido_em: string | null
          origem: string | null
          processado_em: string | null
          recebido_em: string
          tipo: string
        }
        ComputedFields: never
        Insert: {
          dados?: NonNullable<Json>
          evento_id: string
          ids?: NonNullable<Json>
          ocorrido_em?: string | null
          origem?: string | null
          processado_em?: string | null
          recebido_em?: string
          tipo: string
        }
        Update: {
          dados?: NonNullable<Json>
          evento_id?: string
          ids?: NonNullable<Json>
          ocorrido_em?: string | null
          origem?: string | null
          processado_em?: string | null
          recebido_em?: string
          tipo?: string
        }
        Relationships: []
      }
      execution_history: {
        Row: {
          agent_id: string | null
          completed_at: string | null
          cost_brl: number | null
          created_at: string | null
          created_by: string | null
          duration_ms: number | null
          error: string | null
          error_stack: string | null
          execution_type: string
          id: string
          input_data: Json | null
          output_data: Json | null
          parent_execution_id: string | null
          retry_of: string | null
          source_id: string
          source_name: string
          started_at: string | null
          status: string | null
          steps: Json | null
          tags: string[] | null
          tokens_used: number | null
          trigger: string
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          completed_at?: string | null
          cost_brl?: number | null
          created_at?: string | null
          created_by?: string | null
          duration_ms?: number | null
          error?: string | null
          error_stack?: string | null
          execution_type: string
          id?: string
          input_data?: Json | null
          output_data?: Json | null
          parent_execution_id?: string | null
          retry_of?: string | null
          source_id: string
          source_name: string
          started_at?: string | null
          status?: string | null
          steps?: Json | null
          tags?: string[] | null
          tokens_used?: number | null
          trigger: string
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          completed_at?: string | null
          cost_brl?: number | null
          created_at?: string | null
          created_by?: string | null
          duration_ms?: number | null
          error?: string | null
          error_stack?: string | null
          execution_type?: string
          id?: string
          input_data?: Json | null
          output_data?: Json | null
          parent_execution_id?: string | null
          retry_of?: string | null
          source_id?: string
          source_name?: string
          started_at?: string | null
          status?: string | null
          steps?: Json | null
          tags?: string[] | null
          tokens_used?: number | null
          trigger?: string
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      finetune_jobs: {
        Row: {
          agent_id: string | null
          base_model: string
          completed_at: string | null
          config: Json | null
          created_at: string | null
          dataset_format: string | null
          dataset_size: number | null
          error: string | null
          hf_model_url: string | null
          hf_repo_id: string
          id: string
          metrics: Json | null
          result_model_id: string | null
          started_at: string | null
          status: string | null
          task: string
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          base_model: string
          completed_at?: string | null
          config?: Json | null
          created_at?: string | null
          dataset_format?: string | null
          dataset_size?: number | null
          error?: string | null
          hf_model_url?: string | null
          hf_repo_id: string
          id?: string
          metrics?: Json | null
          result_model_id?: string | null
          started_at?: string | null
          status?: string | null
          task: string
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          base_model?: string
          completed_at?: string | null
          config?: Json | null
          created_at?: string | null
          dataset_format?: string | null
          dataset_size?: number | null
          error?: string | null
          hf_model_url?: string | null
          hf_repo_id?: string
          id?: string
          metrics?: Json | null
          result_model_id?: string | null
          started_at?: string | null
          status?: string | null
          task?: string
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      forensic_snapshots: {
        Row: {
          agent_id: string | null
          chain_hash: string | null
          created_at: string
          decision_rationale: string | null
          decision_type: string
          execution_id: string
          id: string
          input_hash: string | null
          metadata: NonNullable<Json>
          output_hash: string | null
          previous_hash: string | null
          state_after: Json | null
          state_before: Json | null
          step_index: number
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          chain_hash?: string | null
          created_at?: string
          decision_rationale?: string | null
          decision_type?: string
          execution_id: string
          id?: string
          input_hash?: string | null
          metadata?: NonNullable<Json>
          output_hash?: string | null
          previous_hash?: string | null
          state_after?: Json | null
          state_before?: Json | null
          step_index?: number
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          chain_hash?: string | null
          created_at?: string
          decision_rationale?: string | null
          decision_type?: string
          execution_id?: string
          id?: string
          input_hash?: string | null
          metadata?: NonNullable<Json>
          output_hash?: string | null
          previous_hash?: string | null
          state_after?: Json | null
          state_before?: Json | null
          step_index?: number
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "forensic_snapshots_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      forum_posts: {
        Row: {
          agent_id: string | null
          author_id: string | null
          author_name: string
          body: string | null
          created_at: string | null
          id: string
          is_answer: boolean
          is_published: boolean
          parent_post_id: string | null
          thread_id: string | null
          updated_at: string | null
          upvotes: number
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          author_id?: string | null
          author_name?: string
          body?: string | null
          created_at?: string | null
          id?: string
          is_answer?: boolean
          is_published?: boolean
          parent_post_id?: string | null
          thread_id?: string | null
          updated_at?: string | null
          upvotes?: number
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          author_id?: string | null
          author_name?: string
          body?: string | null
          created_at?: string | null
          id?: string
          is_answer?: boolean
          is_published?: boolean
          parent_post_id?: string | null
          thread_id?: string | null
          updated_at?: string | null
          upvotes?: number
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "forum_posts_parent_post_id_fkey"
            columns: ["parent_post_id"]
            isOneToOne: false
            referencedRelation: "forum_posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "forum_posts_parent_post_id_fkey"
            columns: ["parent_post_id"]
            isOneToOne: false
            referencedRelation: "forum_posts_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "forum_posts_parent_post_id_fkey"
            columns: ["parent_post_id"]
            isOneToOne: false
            referencedRelation: "forum_posts_safe"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "forum_posts_thread_id_fkey"
            columns: ["thread_id"]
            isOneToOne: false
            referencedRelation: "forum_threads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "forum_posts_thread_id_fkey"
            columns: ["thread_id"]
            isOneToOne: false
            referencedRelation: "forum_threads_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "forum_posts_thread_id_fkey"
            columns: ["thread_id"]
            isOneToOne: false
            referencedRelation: "forum_threads_safe"
            referencedColumns: ["id"]
          },
        ]
      }
      forum_threads: {
        Row: {
          agent_id: string | null
          author_id: string | null
          author_name: string
          body: string | null
          category: string | null
          created_at: string | null
          help_center_id: string | null
          id: string
          is_locked: boolean
          is_pinned: boolean
          is_published: boolean
          is_resolved: boolean
          last_activity_at: string
          reply_count: number
          title: string | null
          updated_at: string | null
          upvotes: number
          user_id: string | null
          version: number | null
          view_count: number
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          author_id?: string | null
          author_name?: string
          body?: string | null
          category?: string | null
          created_at?: string | null
          help_center_id?: string | null
          id?: string
          is_locked?: boolean
          is_pinned?: boolean
          is_published?: boolean
          is_resolved?: boolean
          last_activity_at?: string
          reply_count?: number
          title?: string | null
          updated_at?: string | null
          upvotes?: number
          user_id?: string | null
          version?: number | null
          view_count?: number
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          author_id?: string | null
          author_name?: string
          body?: string | null
          category?: string | null
          created_at?: string | null
          help_center_id?: string | null
          id?: string
          is_locked?: boolean
          is_pinned?: boolean
          is_published?: boolean
          is_resolved?: boolean
          last_activity_at?: string
          reply_count?: number
          title?: string | null
          updated_at?: string | null
          upvotes?: number
          user_id?: string | null
          version?: number | null
          view_count?: number
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "forum_threads_help_center_id_fkey"
            columns: ["help_center_id"]
            isOneToOne: false
            referencedRelation: "help_centers"
            referencedColumns: ["id"]
          },
        ]
      }
      freeze_windows: {
        Row: {
          allow_emergency: boolean
          created_at: string | null
          created_by: string | null
          ends_at: string
          id: string
          metadata: Json | null
          name: string | null
          reason: string | null
          severity: string | null
          starts_at: string
          status: string | null
          title: string
          updated_at: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          allow_emergency?: boolean
          created_at?: string | null
          created_by?: string | null
          ends_at: string
          id?: string
          metadata?: Json | null
          name?: string | null
          reason?: string | null
          severity?: string | null
          starts_at: string
          status?: string | null
          title: string
          updated_at?: string | null
          workspace_id: string
        }
        Update: {
          allow_emergency?: boolean
          created_at?: string | null
          created_by?: string | null
          ends_at?: string
          id?: string
          metadata?: Json | null
          name?: string | null
          reason?: string | null
          severity?: string | null
          starts_at?: string
          status?: string | null
          title?: string
          updated_at?: string | null
          workspace_id?: string
        }
        Relationships: []
      }
      game_day_events: {
        Row: {
          actor_id: string
          description: string
          event_type: string
          game_day_id: string
          id: string
          metadata: NonNullable<Json>
          occurred_at: string
        }
        ComputedFields: never
        Insert: {
          actor_id: string
          description: string
          event_type: string
          game_day_id: string
          id?: string
          metadata?: NonNullable<Json>
          occurred_at?: string
        }
        Update: {
          actor_id?: string
          description?: string
          event_type?: string
          game_day_id?: string
          id?: string
          metadata?: NonNullable<Json>
          occurred_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "game_day_events_game_day_id_fkey"
            columns: ["game_day_id"]
            isOneToOne: false
            referencedRelation: "game_days"
            referencedColumns: ["id"]
          },
        ]
      }
      game_day_scorecards: {
        Row: {
          created_at: string
          created_by: string
          game_day_id: string
          gaps_found: string[]
          id: string
          mttd_seconds: number | null
          mttr_seconds: number | null
          retrospective_notes: string | null
          runbook_followed: boolean
          score: number | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          game_day_id: string
          gaps_found?: string[]
          id?: string
          mttd_seconds?: number | null
          mttr_seconds?: number | null
          retrospective_notes?: string | null
          runbook_followed?: boolean
          score?: number | null
          user_id?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string
          game_day_id?: string
          gaps_found?: string[]
          id?: string
          mttd_seconds?: number | null
          mttr_seconds?: number | null
          retrospective_notes?: string | null
          runbook_followed?: boolean
          score?: number | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "game_day_scorecards_game_day_id_fkey"
            columns: ["game_day_id"]
            isOneToOne: true
            referencedRelation: "game_days"
            referencedColumns: ["id"]
          },
        ]
      }
      game_days: {
        Row: {
          chaos_experiment_id: string | null
          created_at: string
          description: string | null
          ended_at: string | null
          facilitator_id: string
          id: string
          participants: string[]
          runbook_section: string | null
          scenario: string
          scheduled_at: string
          started_at: string | null
          status: string
          title: string
          updated_at: string
          user_id: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          chaos_experiment_id?: string | null
          created_at?: string
          description?: string | null
          ended_at?: string | null
          facilitator_id: string
          id?: string
          participants?: string[]
          runbook_section?: string | null
          scenario: string
          scheduled_at: string
          started_at?: string | null
          status?: string
          title: string
          updated_at?: string
          user_id?: string | null
          workspace_id: string
        }
        Update: {
          chaos_experiment_id?: string | null
          created_at?: string
          description?: string | null
          ended_at?: string | null
          facilitator_id?: string
          id?: string
          participants?: string[]
          runbook_section?: string | null
          scenario?: string
          scheduled_at?: string
          started_at?: string | null
          status?: string
          title?: string
          updated_at?: string
          user_id?: string | null
          workspace_id?: string
        }
        Relationships: []
      }
      geo_allowed_countries: {
        Row: {
          agent_id: string | null
          country_code: string | null
          country_name: string | null
          created_at: string | null
          created_by: string | null
          id: string
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          country_code?: string | null
          country_name?: string | null
          created_at?: string | null
          created_by?: string | null
          id?: string
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          country_code?: string | null
          country_name?: string | null
          created_at?: string | null
          created_by?: string | null
          id?: string
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      graph_executions: {
        Row: {
          agent_id: string | null
          created_at: string | null
          current_node_id: string | null
          ended_at: string | null
          error_message: string | null
          final_output: string | null
          graph_id: string | null
          id: string
          input: string | null
          started_at: string
          status: string
          total_cost_cents: number
          trace: NonNullable<Json>
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          created_at?: string | null
          current_node_id?: string | null
          ended_at?: string | null
          error_message?: string | null
          final_output?: string | null
          graph_id?: string | null
          id?: string
          input?: string | null
          started_at?: string
          status?: string
          total_cost_cents?: number
          trace?: NonNullable<Json>
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          created_at?: string | null
          current_node_id?: string | null
          ended_at?: string | null
          error_message?: string | null
          final_output?: string | null
          graph_id?: string | null
          id?: string
          input?: string | null
          started_at?: string
          status?: string
          total_cost_cents?: number
          trace?: NonNullable<Json>
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "graph_executions_graph_id_fkey"
            columns: ["graph_id"]
            isOneToOne: false
            referencedRelation: "agent_graphs"
            referencedColumns: ["id"]
          },
        ]
      }
      guardrail_policies: {
        Row: {
          agent_id: string | null
          config: Json | null
          created_at: string | null
          id: string
          is_enabled: boolean | null
          name: string | null
          type: string
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          config?: Json | null
          created_at?: string | null
          id?: string
          is_enabled?: boolean | null
          name?: string | null
          type?: string
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          config?: Json | null
          created_at?: string | null
          id?: string
          is_enabled?: boolean | null
          name?: string | null
          type?: string
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      help_centers: {
        Row: {
          agent_id: string | null
          created_at: string | null
          custom_domain: string | null
          description: string | null
          id: string
          is_published: boolean
          knowledge_base_id: string | null
          logo_url: string | null
          primary_color: string | null
          seo_meta: Json | null
          slug: string | null
          title: string
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          created_at?: string | null
          custom_domain?: string | null
          description?: string | null
          id?: string
          is_published?: boolean
          knowledge_base_id?: string | null
          logo_url?: string | null
          primary_color?: string | null
          seo_meta?: Json | null
          slug?: string | null
          title?: string
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          created_at?: string | null
          custom_domain?: string | null
          description?: string | null
          id?: string
          is_published?: boolean
          knowledge_base_id?: string | null
          logo_url?: string | null
          primary_color?: string | null
          seo_meta?: Json | null
          slug?: string | null
          title?: string
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "help_centers_knowledge_base_id_fkey"
            columns: ["knowledge_base_id"]
            isOneToOne: false
            referencedRelation: "knowledge_bases"
            referencedColumns: ["id"]
          },
        ]
      }
      hf_config: {
        Row: {
          agent_id: string | null
          created_at: string | null
          enable_auto_classify: boolean | null
          enable_hf_embeddings: boolean | null
          enable_hf_reranker: boolean | null
          enable_ml_injection: boolean | null
          id: string
          preferred_classify_model: string | null
          preferred_embedding_model: string | null
          preferred_injection_model: string | null
          preferred_reranker_model: string | null
          tei_embeddings_endpoint: string | null
          tei_rerank_endpoint: string | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          created_at?: string | null
          enable_auto_classify?: boolean | null
          enable_hf_embeddings?: boolean | null
          enable_hf_reranker?: boolean | null
          enable_ml_injection?: boolean | null
          id?: string
          preferred_classify_model?: string | null
          preferred_embedding_model?: string | null
          preferred_injection_model?: string | null
          preferred_reranker_model?: string | null
          tei_embeddings_endpoint?: string | null
          tei_rerank_endpoint?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          created_at?: string | null
          enable_auto_classify?: boolean | null
          enable_hf_embeddings?: boolean | null
          enable_hf_reranker?: boolean | null
          enable_ml_injection?: boolean | null
          id?: string
          preferred_classify_model?: string | null
          preferred_embedding_model?: string | null
          preferred_injection_model?: string | null
          preferred_reranker_model?: string | null
          tei_embeddings_endpoint?: string | null
          tei_rerank_endpoint?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      ia_credito_colaborador: {
        Row: {
          ativo: boolean
          atualizado_em: string
          cargo: string | null
          criado_em: string
          dp_colaborador_id: string
          email_corporativo: string
          identificado_por: string
          origem_evento_id: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          atualizado_em?: string
          cargo?: string | null
          criado_em?: string
          dp_colaborador_id: string
          email_corporativo: string
          identificado_por?: string
          origem_evento_id?: string | null
          user_id?: string | null
        }
        Update: {
          ativo?: boolean
          atualizado_em?: string
          cargo?: string | null
          criado_em?: string
          dp_colaborador_id?: string
          email_corporativo?: string
          identificado_por?: string
          origem_evento_id?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      ia_credito_evento_processado: {
        Row: {
          efeito: NonNullable<Json>
          evento_id: string
          processado_em: string
          tipo: string
        }
        ComputedFields: never
        Insert: {
          efeito?: NonNullable<Json>
          evento_id: string
          processado_em?: string
          tipo: string
        }
        Update: {
          efeito?: NonNullable<Json>
          evento_id?: string
          processado_em?: string
          tipo?: string
        }
        Relationships: []
      }
      ia_credito_lancamento: {
        Row: {
          agente_id: string | null
          competencia: string | null
          criado_em: string
          custo_usd: number | null
          dp_colaborador_id: string
          funcao: string | null
          hash: string | null
          hash_anterior: string | null
          id: string
          modelo: string | null
          referencia: string | null
          seq: number
          sistema_origem: string | null
          tipo: string
          tokens: number
        }
        ComputedFields: never
        Insert: {
          agente_id?: string | null
          competencia?: string | null
          criado_em?: string
          custo_usd?: number | null
          dp_colaborador_id: string
          funcao?: string | null
          hash?: string | null
          hash_anterior?: string | null
          id?: string
          modelo?: string | null
          referencia?: string | null
          seq?: never
          sistema_origem?: string | null
          tipo: string
          tokens: number
        }
        Update: {
          agente_id?: string | null
          competencia?: string | null
          criado_em?: string
          custo_usd?: number | null
          dp_colaborador_id?: string
          funcao?: string | null
          hash?: string | null
          hash_anterior?: string | null
          id?: string
          modelo?: string | null
          referencia?: string | null
          seq?: never
          sistema_origem?: string | null
          tipo?: string
          tokens?: number
        }
        Relationships: [
          {
            foreignKeyName: "ia_credito_lancamento_dp_colaborador_id_fkey"
            columns: ["dp_colaborador_id"]
            isOneToOne: false
            referencedRelation: "ia_credito_colaborador"
            referencedColumns: ["dp_colaborador_id"]
          },
        ]
      }
      ia_credito_pedido_extra: {
        Row: {
          criado_em: string
          decidido_em: string | null
          decidido_por: string | null
          decisao_motivo: string | null
          dp_colaborador_id: string
          id: string
          lancamento_id: string | null
          motivo: string
          situacao: string
          tokens_solicitados: number
        }
        ComputedFields: never
        Insert: {
          criado_em?: string
          decidido_em?: string | null
          decidido_por?: string | null
          decisao_motivo?: string | null
          dp_colaborador_id: string
          id?: string
          lancamento_id?: string | null
          motivo: string
          situacao?: string
          tokens_solicitados: number
        }
        Update: {
          criado_em?: string
          decidido_em?: string | null
          decidido_por?: string | null
          decisao_motivo?: string | null
          dp_colaborador_id?: string
          id?: string
          lancamento_id?: string | null
          motivo?: string
          situacao?: string
          tokens_solicitados?: number
        }
        Relationships: [
          {
            foreignKeyName: "ia_credito_pedido_extra_dp_colaborador_id_fkey"
            columns: ["dp_colaborador_id"]
            isOneToOne: false
            referencedRelation: "ia_credito_colaborador"
            referencedColumns: ["dp_colaborador_id"]
          },
          {
            foreignKeyName: "ia_credito_pedido_extra_lancamento_id_fkey"
            columns: ["lancamento_id"]
            isOneToOne: false
            referencedRelation: "ia_credito_lancamento"
            referencedColumns: ["id"]
          },
        ]
      }
      ia_credito_regra: {
        Row: {
          carteira_ativa: boolean
          cota_mensal_padrao_tokens: number
          cota_por_cargo: NonNullable<Json>
          criado_em: string
          criado_por: string | null
          excecoes: NonNullable<Json>
          id: string
          modelo: string | null
          motivo: string
          provedor: string | null
          teto_acumulo_tokens: number | null
          venda_closer_tokens: number
          venda_sdr_tokens: number
          venda_x_reais: number
        }
        ComputedFields: never
        Insert: {
          carteira_ativa?: boolean
          cota_mensal_padrao_tokens?: number
          cota_por_cargo?: NonNullable<Json>
          criado_em?: string
          criado_por?: string | null
          excecoes?: NonNullable<Json>
          id?: string
          modelo?: string | null
          motivo?: string
          provedor?: string | null
          teto_acumulo_tokens?: number | null
          venda_closer_tokens?: number
          venda_sdr_tokens?: number
          venda_x_reais?: number
        }
        Update: {
          carteira_ativa?: boolean
          cota_mensal_padrao_tokens?: number
          cota_por_cargo?: NonNullable<Json>
          criado_em?: string
          criado_por?: string | null
          excecoes?: NonNullable<Json>
          id?: string
          modelo?: string | null
          motivo?: string
          provedor?: string | null
          teto_acumulo_tokens?: number | null
          venda_closer_tokens?: number
          venda_sdr_tokens?: number
          venda_x_reais?: number
        }
        Relationships: []
      }
      idempotency_keys: {
        Row: {
          agent_id: string | null
          created_at: string | null
          expires_at: string | null
          id: string
          key: string | null
          response_body: Json | null
          status_code: number | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          created_at?: string | null
          expires_at?: string | null
          id?: string
          key?: string | null
          response_body?: Json | null
          status_code?: number | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          created_at?: string | null
          expires_at?: string | null
          id?: string
          key?: string | null
          response_body?: Json | null
          status_code?: number | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      incident_playbooks: {
        Row: {
          actions: NonNullable<Json>
          agent_id: string | null
          cooldown_minutes: number
          created_at: string | null
          created_by: string | null
          description: string | null
          enabled: boolean
          id: string
          last_triggered_at: string | null
          name: string | null
          run_count: number
          trigger_config: NonNullable<Json>
          trigger_type: string | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          actions?: NonNullable<Json>
          agent_id?: string | null
          cooldown_minutes?: number
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          enabled?: boolean
          id?: string
          last_triggered_at?: string | null
          name?: string | null
          run_count?: number
          trigger_config?: NonNullable<Json>
          trigger_type?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          actions?: NonNullable<Json>
          agent_id?: string | null
          cooldown_minutes?: number
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          enabled?: boolean
          id?: string
          last_triggered_at?: string | null
          name?: string | null
          run_count?: number
          trigger_config?: NonNullable<Json>
          trigger_type?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      incident_runs: {
        Row: {
          action_results: NonNullable<Json>
          agent_id: string | null
          created_at: string | null
          ended_at: string | null
          id: string
          notes: string | null
          playbook_id: string | null
          started_at: string
          status: string
          trigger_event: Json | null
          triggered_by: string | null
          triggered_by_user: string | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          action_results?: NonNullable<Json>
          agent_id?: string | null
          created_at?: string | null
          ended_at?: string | null
          id?: string
          notes?: string | null
          playbook_id?: string | null
          started_at?: string
          status?: string
          trigger_event?: Json | null
          triggered_by?: string | null
          triggered_by_user?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          action_results?: NonNullable<Json>
          agent_id?: string | null
          created_at?: string | null
          ended_at?: string | null
          id?: string
          notes?: string | null
          playbook_id?: string | null
          started_at?: string
          status?: string
          trigger_event?: Json | null
          triggered_by?: string | null
          triggered_by_user?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "incident_runs_playbook_id_fkey"
            columns: ["playbook_id"]
            isOneToOne: false
            referencedRelation: "incident_playbooks"
            referencedColumns: ["id"]
          },
        ]
      }
      installed_templates: {
        Row: {
          agent_id: string | null
          config_overrides: Json | null
          created_at: string | null
          id: string
          installed_at: string | null
          installed_by: string | null
          status: string | null
          template_id: string
          updated_at: string | null
          user_id: string | null
          version: number | null
          workflow_id: string | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          config_overrides?: Json | null
          created_at?: string | null
          id?: string
          installed_at?: string | null
          installed_by?: string | null
          status?: string | null
          template_id: string
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workflow_id?: string | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          config_overrides?: Json | null
          created_at?: string | null
          id?: string
          installed_at?: string | null
          installed_by?: string | null
          status?: string | null
          template_id?: string
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workflow_id?: string | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "installed_templates_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "automation_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      ip_rate_limits: {
        Row: {
          action: string | null
          agent_id: string | null
          attempt_count: number
          blocked_until: string | null
          created_at: string | null
          first_attempt_at: string
          id: string
          ip_address: string | null
          is_blocked: boolean
          last_attempt_at: string | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          action?: string | null
          agent_id?: string | null
          attempt_count?: number
          blocked_until?: string | null
          created_at?: string | null
          first_attempt_at?: string
          id?: string
          ip_address?: string | null
          is_blocked?: boolean
          last_attempt_at?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          action?: string | null
          agent_id?: string | null
          attempt_count?: number
          blocked_until?: string | null
          created_at?: string | null
          first_attempt_at?: string
          id?: string
          ip_address?: string | null
          is_blocked?: boolean
          last_attempt_at?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      ip_whitelist: {
        Row: {
          agent_id: string | null
          created_at: string | null
          created_by: string | null
          id: string
          ip_address: string | null
          is_active: boolean
          label: string | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          created_at?: string | null
          created_by?: string | null
          id?: string
          ip_address?: string | null
          is_active?: boolean
          label?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          created_at?: string | null
          created_by?: string | null
          id?: string
          ip_address?: string | null
          is_active?: boolean
          label?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      ir_playbook_steps: {
        Row: {
          agent_id: string | null
          automation_hint: string | null
          created_at: string | null
          expected_duration_minutes: number | null
          id: string
          instructions: string | null
          phase: Database["public"]["Enums"]["ir_phase"] | null
          playbook_id: string | null
          responsible_role: string | null
          step_order: number
          title: string | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          automation_hint?: string | null
          created_at?: string | null
          expected_duration_minutes?: number | null
          id?: string
          instructions?: string | null
          phase?: Database["public"]["Enums"]["ir_phase"] | null
          playbook_id?: string | null
          responsible_role?: string | null
          step_order?: number
          title?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          automation_hint?: string | null
          created_at?: string | null
          expected_duration_minutes?: number | null
          id?: string
          instructions?: string | null
          phase?: Database["public"]["Enums"]["ir_phase"] | null
          playbook_id?: string | null
          responsible_role?: string | null
          step_order?: number
          title?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ir_playbook_steps_playbook_id_fkey"
            columns: ["playbook_id"]
            isOneToOne: false
            referencedRelation: "ir_playbooks"
            referencedColumns: ["id"]
          },
        ]
      }
      ir_playbooks: {
        Row: {
          created_at: string | null
          created_by: string | null
          description: string | null
          id: string
          incident_type: string | null
          last_review_at: string | null
          last_reviewed_at: string | null
          metadata: Json | null
          name: string | null
          next_review_at: string | null
          next_review_due: string | null
          owner_id: string | null
          roles: Json | null
          severity: string | null
          severity_default: Database["public"]["Enums"]["ir_severity"]
          status: string | null
          steps: Json | null
          title: string
          updated_at: string | null
          version: number | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          id?: string
          incident_type?: string | null
          last_review_at?: string | null
          last_reviewed_at?: string | null
          metadata?: Json | null
          name?: string | null
          next_review_at?: string | null
          next_review_due?: string | null
          owner_id?: string | null
          roles?: Json | null
          severity?: string | null
          severity_default?: Database["public"]["Enums"]["ir_severity"]
          status?: string | null
          steps?: Json | null
          title: string
          updated_at?: string | null
          version?: number | null
          workspace_id: string
        }
        Update: {
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          id?: string
          incident_type?: string | null
          last_review_at?: string | null
          last_reviewed_at?: string | null
          metadata?: Json | null
          name?: string | null
          next_review_at?: string | null
          next_review_due?: string | null
          owner_id?: string | null
          roles?: Json | null
          severity?: string | null
          severity_default?: Database["public"]["Enums"]["ir_severity"]
          status?: string | null
          steps?: Json | null
          title?: string
          updated_at?: string | null
          version?: number | null
          workspace_id?: string
        }
        Relationships: []
      }
      ir_tabletop_exercises: {
        Row: {
          action_items: string | null
          conducted_at: string | null
          created_at: string | null
          created_by: string | null
          description: string | null
          executed_at: string | null
          facilitator_id: string | null
          findings: string | null
          gaps: string[]
          gaps_identified: number | null
          id: string
          lessons_learned: string | null
          metadata: Json | null
          mttr_actual_minutes: number | null
          mttr_minutes: number | null
          notes: string | null
          outcome: Database["public"]["Enums"]["ir_tabletop_outcome"]
          participants: Json | null
          playbook_id: string | null
          scenario: string | null
          scheduled_for: string | null
          status: string | null
          title: string
          updated_at: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          action_items?: string | null
          conducted_at?: string | null
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          executed_at?: string | null
          facilitator_id?: string | null
          findings?: string | null
          gaps?: string[]
          gaps_identified?: number | null
          id?: string
          lessons_learned?: string | null
          metadata?: Json | null
          mttr_actual_minutes?: number | null
          mttr_minutes?: number | null
          notes?: string | null
          outcome?: Database["public"]["Enums"]["ir_tabletop_outcome"]
          participants?: Json | null
          playbook_id?: string | null
          scenario?: string | null
          scheduled_for?: string | null
          status?: string | null
          title: string
          updated_at?: string | null
          workspace_id: string
        }
        Update: {
          action_items?: string | null
          conducted_at?: string | null
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          executed_at?: string | null
          facilitator_id?: string | null
          findings?: string | null
          gaps?: string[]
          gaps_identified?: number | null
          id?: string
          lessons_learned?: string | null
          metadata?: Json | null
          mttr_actual_minutes?: number | null
          mttr_minutes?: number | null
          notes?: string | null
          outcome?: Database["public"]["Enums"]["ir_tabletop_outcome"]
          participants?: Json | null
          playbook_id?: string | null
          scenario?: string | null
          scheduled_for?: string | null
          status?: string | null
          title?: string
          updated_at?: string | null
          workspace_id?: string
        }
        Relationships: []
      }
      kb_article_versions: {
        Row: {
          agent_id: string | null
          article_id: string | null
          author_id: string | null
          change_summary: string | null
          content_html: string | null
          content_json: Json | null
          created_at: string | null
          id: string
          title: string | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          article_id?: string | null
          author_id?: string | null
          change_summary?: string | null
          content_html?: string | null
          content_json?: Json | null
          created_at?: string | null
          id?: string
          title?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          article_id?: string | null
          author_id?: string | null
          change_summary?: string | null
          content_html?: string | null
          content_json?: Json | null
          created_at?: string | null
          id?: string
          title?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "kb_article_versions_article_id_fkey"
            columns: ["article_id"]
            isOneToOne: false
            referencedRelation: "kb_articles"
            referencedColumns: ["id"]
          },
        ]
      }
      kb_articles: {
        Row: {
          agent_id: string | null
          author_id: string | null
          content_html: string | null
          content_json: NonNullable<Json>
          created_at: string | null
          current_version: number
          excerpt: string | null
          help_center_id: string | null
          helpful_count: number
          id: string
          knowledge_base_id: string | null
          language: string
          not_helpful_count: number
          slug: string | null
          status: string
          tags: string[] | null
          title: string | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          view_count: number
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          author_id?: string | null
          content_html?: string | null
          content_json?: NonNullable<Json>
          created_at?: string | null
          current_version?: number
          excerpt?: string | null
          help_center_id?: string | null
          helpful_count?: number
          id?: string
          knowledge_base_id?: string | null
          language?: string
          not_helpful_count?: number
          slug?: string | null
          status?: string
          tags?: string[] | null
          title?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          view_count?: number
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          author_id?: string | null
          content_html?: string | null
          content_json?: NonNullable<Json>
          created_at?: string | null
          current_version?: number
          excerpt?: string | null
          help_center_id?: string | null
          helpful_count?: number
          id?: string
          knowledge_base_id?: string | null
          language?: string
          not_helpful_count?: number
          slug?: string | null
          status?: string
          tags?: string[] | null
          title?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          view_count?: number
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "kb_articles_help_center_id_fkey"
            columns: ["help_center_id"]
            isOneToOne: false
            referencedRelation: "help_centers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kb_articles_knowledge_base_id_fkey"
            columns: ["knowledge_base_id"]
            isOneToOne: false
            referencedRelation: "knowledge_bases"
            referencedColumns: ["id"]
          },
        ]
      }
      kb_query_gaps: {
        Row: {
          agent_id: string | null
          best_match_chunk_id: string | null
          best_match_score: number | null
          created_at: string | null
          id: string
          knowledge_base_id: string | null
          last_seen_at: string
          occurrences: number
          query: string | null
          query_normalized: string | null
          resolved_article_id: string | null
          status: string
          suggested_outline: Json | null
          suggested_topic: string | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          best_match_chunk_id?: string | null
          best_match_score?: number | null
          created_at?: string | null
          id?: string
          knowledge_base_id?: string | null
          last_seen_at?: string
          occurrences?: number
          query?: string | null
          query_normalized?: string | null
          resolved_article_id?: string | null
          status?: string
          suggested_outline?: Json | null
          suggested_topic?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          best_match_chunk_id?: string | null
          best_match_score?: number | null
          created_at?: string | null
          id?: string
          knowledge_base_id?: string | null
          last_seen_at?: string
          occurrences?: number
          query?: string | null
          query_normalized?: string | null
          resolved_article_id?: string | null
          status?: string
          suggested_outline?: Json | null
          suggested_topic?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "kb_query_gaps_knowledge_base_id_fkey"
            columns: ["knowledge_base_id"]
            isOneToOne: false
            referencedRelation: "knowledge_bases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kb_query_gaps_resolved_article_id_fkey"
            columns: ["resolved_article_id"]
            isOneToOne: false
            referencedRelation: "kb_articles"
            referencedColumns: ["id"]
          },
        ]
      }
      kb_translations: {
        Row: {
          agent_id: string | null
          article_id: string | null
          created_at: string | null
          id: string
          reviewed: boolean
          source_hash: string | null
          source_language: string | null
          target_language: string | null
          translated_content_json: Json | null
          translated_title: string | null
          translation_method: string
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          article_id?: string | null
          created_at?: string | null
          id?: string
          reviewed?: boolean
          source_hash?: string | null
          source_language?: string | null
          target_language?: string | null
          translated_content_json?: Json | null
          translated_title?: string | null
          translation_method?: string
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          article_id?: string | null
          created_at?: string | null
          id?: string
          reviewed?: boolean
          source_hash?: string | null
          source_language?: string | null
          target_language?: string | null
          translated_content_json?: Json | null
          translated_title?: string | null
          translation_method?: string
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "kb_translations_article_id_fkey"
            columns: ["article_id"]
            isOneToOne: false
            referencedRelation: "kb_articles"
            referencedColumns: ["id"]
          },
        ]
      }
      knowledge_bases: {
        Row: {
          agent_id: string | null
          chunk_count: number | null
          chunk_overlap: number | null
          chunk_size: number | null
          chunking_strategy: string | null
          created_at: string | null
          created_by: string | null
          description: string | null
          document_count: number | null
          embedding_model: string | null
          id: string
          metadata: Json | null
          name: string
          status: string | null
          updated_at: string | null
          user_id: string | null
          vector_db: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          chunk_count?: number | null
          chunk_overlap?: number | null
          chunk_size?: number | null
          chunking_strategy?: string | null
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          document_count?: number | null
          embedding_model?: string | null
          id?: string
          metadata?: Json | null
          name: string
          status?: string | null
          updated_at?: string | null
          user_id?: string | null
          vector_db?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          chunk_count?: number | null
          chunk_overlap?: number | null
          chunk_size?: number | null
          chunking_strategy?: string | null
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          document_count?: number | null
          embedding_model?: string | null
          id?: string
          metadata?: Json | null
          name?: string
          status?: string | null
          updated_at?: string | null
          user_id?: string | null
          vector_db?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "knowledge_bases_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      knowledge_entities: {
        Row: {
          agent_id: string | null
          created_at: string | null
          entity_type: string | null
          id: string
          importance_score: number | null
          last_seen_at: string | null
          metadata: Json | null
          name: string | null
          properties: Json | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          created_at?: string | null
          entity_type?: string | null
          id?: string
          importance_score?: number | null
          last_seen_at?: string | null
          metadata?: Json | null
          name?: string | null
          properties?: Json | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          created_at?: string | null
          entity_type?: string | null
          id?: string
          importance_score?: number | null
          last_seen_at?: string | null
          metadata?: Json | null
          name?: string | null
          properties?: Json | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      knowledge_links: {
        Row: {
          agent_id: string | null
          context: string | null
          created_at: string | null
          created_by: string | null
          id: string
          link_kind: string
          source_id: string | null
          source_type: string | null
          target_id: string | null
          target_label: string | null
          target_type: string | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          context?: string | null
          created_at?: string | null
          created_by?: string | null
          id?: string
          link_kind?: string
          source_id?: string | null
          source_type?: string | null
          target_id?: string | null
          target_label?: string | null
          target_type?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          context?: string | null
          created_at?: string | null
          created_by?: string | null
          id?: string
          link_kind?: string
          source_id?: string | null
          source_type?: string | null
          target_id?: string | null
          target_label?: string | null
          target_type?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      knowledge_relations: {
        Row: {
          agent_id: string | null
          created_at: string | null
          id: string
          metadata: Json | null
          properties: Json | null
          relation_type: string | null
          source_id: string | null
          strength: number | null
          target_id: string | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          created_at?: string | null
          id?: string
          metadata?: Json | null
          properties?: Json | null
          relation_type?: string | null
          source_id?: string | null
          strength?: number | null
          target_id?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          created_at?: string | null
          id?: string
          metadata?: Json | null
          properties?: Json | null
          relation_type?: string | null
          source_id?: string | null
          strength?: number | null
          target_id?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "knowledge_relations_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "knowledge_entities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "knowledge_relations_target_id_fkey"
            columns: ["target_id"]
            isOneToOne: false
            referencedRelation: "knowledge_entities"
            referencedColumns: ["id"]
          },
        ]
      }
      lgpd_settings: {
        Row: {
          agent_id: string | null
          allow_third_party_sharing: boolean | null
          anonymize_after_days: number | null
          auto_delete_inactive_days: number | null
          breach_notification_days: number | null
          consent_version: string | null
          created_at: string | null
          default_retention_days: number | null
          dpo_email: string | null
          dpo_name: string | null
          dpo_phone: string | null
          has_risk_assessment: boolean | null
          id: string
          last_risk_assessment: string | null
          lgpd_accepted_at: string | null
          lgpd_accepted_by: string | null
          notify_anpd_on_breach: boolean | null
          privacy_policy_url: string | null
          require_dpa: boolean | null
          require_explicit_consent: boolean | null
          terms_url: string | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          allow_third_party_sharing?: boolean | null
          anonymize_after_days?: number | null
          auto_delete_inactive_days?: number | null
          breach_notification_days?: number | null
          consent_version?: string | null
          created_at?: string | null
          default_retention_days?: number | null
          dpo_email?: string | null
          dpo_name?: string | null
          dpo_phone?: string | null
          has_risk_assessment?: boolean | null
          id?: string
          last_risk_assessment?: string | null
          lgpd_accepted_at?: string | null
          lgpd_accepted_by?: string | null
          notify_anpd_on_breach?: boolean | null
          privacy_policy_url?: string | null
          require_dpa?: boolean | null
          require_explicit_consent?: boolean | null
          terms_url?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          allow_third_party_sharing?: boolean | null
          anonymize_after_days?: number | null
          auto_delete_inactive_days?: number | null
          breach_notification_days?: number | null
          consent_version?: string | null
          created_at?: string | null
          default_retention_days?: number | null
          dpo_email?: string | null
          dpo_name?: string | null
          dpo_phone?: string | null
          has_risk_assessment?: boolean | null
          id?: string
          last_risk_assessment?: string | null
          lgpd_accepted_at?: string | null
          lgpd_accepted_by?: string | null
          notify_anpd_on_breach?: boolean | null
          privacy_policy_url?: string | null
          require_dpa?: boolean | null
          require_explicit_consent?: boolean | null
          terms_url?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      managed_secrets: {
        Row: {
          category: string | null
          created_at: string | null
          created_by: string | null
          description: string | null
          environment: string
          id: string
          last_rotated_at: string | null
          metadata: Json | null
          name: string | null
          next_rotation_due: string | null
          notes: string | null
          owner_id: string | null
          provider: string | null
          rotation_interval_days: number | null
          secret_type: string | null
          status: string | null
          updated_at: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          environment?: string
          id?: string
          last_rotated_at?: string | null
          metadata?: Json | null
          name?: string | null
          next_rotation_due?: string | null
          notes?: string | null
          owner_id?: string | null
          provider?: string | null
          rotation_interval_days?: number | null
          secret_type?: string | null
          status?: string | null
          updated_at?: string | null
          workspace_id: string
        }
        Update: {
          category?: string | null
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          environment?: string
          id?: string
          last_rotated_at?: string | null
          metadata?: Json | null
          name?: string | null
          next_rotation_due?: string | null
          notes?: string | null
          owner_id?: string | null
          provider?: string | null
          rotation_interval_days?: number | null
          secret_type?: string | null
          status?: string | null
          updated_at?: string | null
          workspace_id?: string
        }
        Relationships: []
      }
      mcp_servers: {
        Row: {
          agent_id: string | null
          args: Json | null
          auth_config: Json | null
          auth_type: string | null
          command: string | null
          config: Json | null
          created_at: string | null
          created_by: string | null
          description: string | null
          display_name: string | null
          endpoint: string | null
          env: Json | null
          error: string | null
          id: string
          is_active: boolean | null
          last_connected: string | null
          last_connected_at: string | null
          last_error: string | null
          metadata: Json | null
          name: string
          owner_id: string | null
          resources: NonNullable<Json>
          resources_discovered: Json | null
          status: string | null
          tools: NonNullable<Json>
          tools_discovered: Json | null
          transport: string | null
          updated_at: string | null
          url: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          args?: Json | null
          auth_config?: Json | null
          auth_type?: string | null
          command?: string | null
          config?: Json | null
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          display_name?: string | null
          endpoint?: string | null
          env?: Json | null
          error?: string | null
          id?: string
          is_active?: boolean | null
          last_connected?: string | null
          last_connected_at?: string | null
          last_error?: string | null
          metadata?: Json | null
          name?: string
          owner_id?: string | null
          resources?: NonNullable<Json>
          resources_discovered?: Json | null
          status?: string | null
          tools?: NonNullable<Json>
          tools_discovered?: Json | null
          transport?: string | null
          updated_at?: string | null
          url?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          args?: Json | null
          auth_config?: Json | null
          auth_type?: string | null
          command?: string | null
          config?: Json | null
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          display_name?: string | null
          endpoint?: string | null
          env?: Json | null
          error?: string | null
          id?: string
          is_active?: boolean | null
          last_connected?: string | null
          last_connected_at?: string | null
          last_error?: string | null
          metadata?: Json | null
          name?: string
          owner_id?: string | null
          resources?: NonNullable<Json>
          resources_discovered?: Json | null
          status?: string | null
          tools?: NonNullable<Json>
          tools_discovered?: Json | null
          transport?: string | null
          updated_at?: string | null
          url?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      mcp_tools: {
        Row: {
          created_at: string | null
          description: string | null
          id: string
          input_schema: Json | null
          is_active: boolean | null
          name: string
          server_id: string | null
          updated_at: string | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          description?: string | null
          id?: string
          input_schema?: Json | null
          is_active?: boolean | null
          name: string
          server_id?: string | null
          updated_at?: string | null
          workspace_id?: string | null
        }
        Update: {
          created_at?: string | null
          description?: string | null
          id?: string
          input_schema?: Json | null
          is_active?: boolean | null
          name?: string
          server_id?: string | null
          updated_at?: string | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "mcp_tools_server_id_fkey"
            columns: ["server_id"]
            isOneToOne: false
            referencedRelation: "mcp_servers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mcp_tools_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      model_pricing: {
        Row: {
          agent_id: string | null
          created_at: string | null
          effective_from: string
          effective_to: string | null
          id: string
          input_cost_per_1k: number
          model_pattern: string | null
          output_cost_per_1k: number
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          created_at?: string | null
          effective_from?: string
          effective_to?: string | null
          id?: string
          input_cost_per_1k?: number
          model_pattern?: string | null
          output_cost_per_1k?: number
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          created_at?: string | null
          effective_from?: string
          effective_to?: string | null
          id?: string
          input_cost_per_1k?: number
          model_pattern?: string | null
          output_cost_per_1k?: number
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      notebook_canvases: {
        Row: {
          agent_id: string | null
          created_at: string | null
          created_by: string | null
          description: string | null
          edges: NonNullable<Json>
          id: string
          is_archived: boolean
          name: string
          nodes: NonNullable<Json>
          notebook_id: string | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          viewport: NonNullable<Json>
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          edges?: NonNullable<Json>
          id?: string
          is_archived?: boolean
          name?: string
          nodes?: NonNullable<Json>
          notebook_id?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          viewport?: NonNullable<Json>
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          edges?: NonNullable<Json>
          id?: string
          is_archived?: boolean
          name?: string
          nodes?: NonNullable<Json>
          notebook_id?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          viewport?: NonNullable<Json>
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "notebook_canvases_notebook_id_fkey"
            columns: ["notebook_id"]
            isOneToOne: false
            referencedRelation: "collections"
            referencedColumns: ["id"]
          },
        ]
      }
      notebook_note_templates: {
        Row: {
          agent_id: string | null
          body_md: string
          collection_id: string | null
          created_at: string | null
          created_by: string | null
          description: string | null
          id: string
          is_builtin: boolean
          name: string | null
          scope: string
          tags: string[]
          title_pattern: string
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          body_md?: string
          collection_id?: string | null
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          id?: string
          is_builtin?: boolean
          name?: string | null
          scope?: string
          tags?: string[]
          title_pattern?: string
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          body_md?: string
          collection_id?: string | null
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          id?: string
          is_builtin?: boolean
          name?: string | null
          scope?: string
          tags?: string[]
          title_pattern?: string
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "notebook_note_templates_collection_id_fkey"
            columns: ["collection_id"]
            isOneToOne: false
            referencedRelation: "collections"
            referencedColumns: ["id"]
          },
        ]
      }
      notebook_note_versions: {
        Row: {
          agent_id: string | null
          body_md: string | null
          created_at: string | null
          created_by: string | null
          id: string
          note_id: string | null
          reason: string | null
          tags: string[]
          title: string | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          version_number: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          body_md?: string | null
          created_at?: string | null
          created_by?: string | null
          id?: string
          note_id?: string | null
          reason?: string | null
          tags?: string[]
          title?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          version_number?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          body_md?: string | null
          created_at?: string | null
          created_by?: string | null
          id?: string
          note_id?: string | null
          reason?: string | null
          tags?: string[]
          title?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          version_number?: number | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "notebook_note_versions_note_id_fkey"
            columns: ["note_id"]
            isOneToOne: false
            referencedRelation: "notebook_notes"
            referencedColumns: ["id"]
          },
        ]
      }
      notebook_notes: {
        Row: {
          agent_id: string | null
          body_md: string
          collection_id: string | null
          created_at: string | null
          created_by: string | null
          id: string
          is_archived: boolean
          is_daily: boolean | null
          note_date: string | null
          tags: string[]
          title: string | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          body_md?: string
          collection_id?: string | null
          created_at?: string | null
          created_by?: string | null
          id?: string
          is_archived?: boolean
          is_daily?: boolean | null
          note_date?: string | null
          tags?: string[]
          title?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          body_md?: string
          collection_id?: string | null
          created_at?: string | null
          created_by?: string | null
          id?: string
          is_archived?: boolean
          is_daily?: boolean | null
          note_date?: string | null
          tags?: string[]
          title?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "notebook_notes_collection_id_fkey"
            columns: ["collection_id"]
            isOneToOne: false
            referencedRelation: "collections"
            referencedColumns: ["id"]
          },
        ]
      }
      notebook_podcasts: {
        Row: {
          agent_id: string | null
          audio_path: string | null
          audio_url: string | null
          cancel_requested: boolean
          content_hash: string | null
          created_at: string | null
          created_by: string | null
          duration_seconds: number | null
          error: string | null
          id: string
          notebook_id: string | null
          script_md: string | null
          status: string
          title: string
          updated_at: string | null
          user_id: string | null
          version: number | null
          voice: string
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          audio_path?: string | null
          audio_url?: string | null
          cancel_requested?: boolean
          content_hash?: string | null
          created_at?: string | null
          created_by?: string | null
          duration_seconds?: number | null
          error?: string | null
          id?: string
          notebook_id?: string | null
          script_md?: string | null
          status?: string
          title?: string
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          voice?: string
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          audio_path?: string | null
          audio_url?: string | null
          cancel_requested?: boolean
          content_hash?: string | null
          created_at?: string | null
          created_by?: string | null
          duration_seconds?: number | null
          error?: string | null
          id?: string
          notebook_id?: string | null
          script_md?: string | null
          status?: string
          title?: string
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          voice?: string
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "notebook_podcasts_notebook_id_fkey"
            columns: ["notebook_id"]
            isOneToOne: false
            referencedRelation: "collections"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_templates: {
        Row: {
          agent_id: string | null
          body_html_template: string | null
          body_template: string | null
          category: string | null
          channel: string | null
          created_at: string | null
          id: string
          is_active: boolean | null
          name: string
          subject_template: string | null
          updated_at: string | null
          user_id: string | null
          variables: string[] | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          body_html_template?: string | null
          body_template?: string | null
          category?: string | null
          channel?: string | null
          created_at?: string | null
          id?: string
          is_active?: boolean | null
          name?: string
          subject_template?: string | null
          updated_at?: string | null
          user_id?: string | null
          variables?: string[] | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          body_html_template?: string | null
          body_template?: string | null
          category?: string | null
          channel?: string | null
          created_at?: string | null
          id?: string
          is_active?: boolean | null
          name?: string
          subject_template?: string | null
          updated_at?: string | null
          user_id?: string | null
          variables?: string[] | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      notifications: {
        Row: {
          agent_id: string | null
          body: string
          body_html: string | null
          channel: string
          created_at: string | null
          delivered_at: string | null
          error: string | null
          failed_at: string | null
          id: string
          max_retries: number | null
          metadata: Json | null
          priority: string | null
          read_at: string | null
          recipient_address: string | null
          recipient_id: string | null
          retry_count: number | null
          scheduled_at: string | null
          sent_at: string | null
          source_id: string | null
          source_type: string | null
          status: string | null
          subject: string | null
          template_id: string | null
          template_vars: Json | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          body?: string
          body_html?: string | null
          channel?: string
          created_at?: string | null
          delivered_at?: string | null
          error?: string | null
          failed_at?: string | null
          id?: string
          max_retries?: number | null
          metadata?: Json | null
          priority?: string | null
          read_at?: string | null
          recipient_address?: string | null
          recipient_id?: string | null
          retry_count?: number | null
          scheduled_at?: string | null
          sent_at?: string | null
          source_id?: string | null
          source_type?: string | null
          status?: string | null
          subject?: string | null
          template_id?: string | null
          template_vars?: Json | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          body?: string
          body_html?: string | null
          channel?: string
          created_at?: string | null
          delivered_at?: string | null
          error?: string | null
          failed_at?: string | null
          id?: string
          max_retries?: number | null
          metadata?: Json | null
          priority?: string | null
          read_at?: string | null
          recipient_address?: string | null
          recipient_id?: string | null
          retry_count?: number | null
          scheduled_at?: string | null
          sent_at?: string | null
          source_id?: string | null
          source_type?: string | null
          status?: string | null
          subject?: string | null
          template_id?: string | null
          template_vars?: Json | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "notifications_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "notification_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      oncall_schedule: {
        Row: {
          agent_id: string | null
          created_at: string | null
          created_by: string | null
          ends_at: string | null
          escalation_order: number
          id: string
          notes: string | null
          starts_at: string | null
          updated_at: string | null
          user_email: string | null
          user_id: string | null
          user_name: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          created_at?: string | null
          created_by?: string | null
          ends_at?: string | null
          escalation_order?: number
          id?: string
          notes?: string | null
          starts_at?: string | null
          updated_at?: string | null
          user_email?: string | null
          user_id?: string | null
          user_name?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          created_at?: string | null
          created_by?: string | null
          ends_at?: string | null
          escalation_order?: number
          id?: string
          notes?: string | null
          starts_at?: string | null
          updated_at?: string | null
          user_email?: string | null
          user_id?: string | null
          user_name?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      oncall_schedule_emails: {
        Row: {
          agent_id: string | null
          created_at: string | null
          id: string
          schedule_id: string | null
          updated_at: string | null
          user_email: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          created_at?: string | null
          id?: string
          schedule_id?: string | null
          updated_at?: string | null
          user_email?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          created_at?: string | null
          id?: string
          schedule_id?: string | null
          updated_at?: string | null
          user_email?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "oncall_schedule_emails_schedule_id_fkey"
            columns: ["schedule_id"]
            isOneToOne: false
            referencedRelation: "oncall_schedule"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "oncall_schedule_emails_schedule_id_fkey"
            columns: ["schedule_id"]
            isOneToOne: false
            referencedRelation: "oncall_schedule_safe"
            referencedColumns: ["id"]
          },
        ]
      }
      openclaw_agent_templates: {
        Row: {
          agent_id: string | null
          agents_md: string | null
          category: string | null
          created_at: string | null
          cron_schedule: string | null
          description_pt: string | null
          difficulty: number | null
          id: string
          is_available: boolean
          name_pt: string | null
          origin: string
          required_channels: NonNullable<Json>
          skills: NonNullable<Json>
          slug: string | null
          soul_md: string | null
          source_url: string | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          agents_md?: string | null
          category?: string | null
          created_at?: string | null
          cron_schedule?: string | null
          description_pt?: string | null
          difficulty?: number | null
          id?: string
          is_available?: boolean
          name_pt?: string | null
          origin?: string
          required_channels?: NonNullable<Json>
          skills?: NonNullable<Json>
          slug?: string | null
          soul_md?: string | null
          source_url?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          agents_md?: string | null
          category?: string | null
          created_at?: string | null
          cron_schedule?: string | null
          description_pt?: string | null
          difficulty?: number | null
          id?: string
          is_available?: boolean
          name_pt?: string | null
          origin?: string
          required_channels?: NonNullable<Json>
          skills?: NonNullable<Json>
          slug?: string | null
          soul_md?: string | null
          source_url?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      openclaw_deployments: {
        Row: {
          agent_id: string | null
          created_at: string | null
          deployed_at: string | null
          deployed_by: string | null
          error: string | null
          id: string
          manifest: NonNullable<Json>
          openclaw_agent_id: string | null
          status: string
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          created_at?: string | null
          deployed_at?: string | null
          deployed_by?: string | null
          error?: string | null
          id?: string
          manifest?: NonNullable<Json>
          openclaw_agent_id?: string | null
          status?: string
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          created_at?: string | null
          deployed_at?: string | null
          deployed_by?: string | null
          error?: string | null
          id?: string
          manifest?: NonNullable<Json>
          openclaw_agent_id?: string | null
          status?: string
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      openclaw_events: {
        Row: {
          created_at: string
          id: string
          kind: string
          level: string
          payload: NonNullable<Json>
          source: string
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          kind: string
          level?: string
          payload?: NonNullable<Json>
          source?: string
          workspace_id?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          kind?: string
          level?: string
          payload?: NonNullable<Json>
          source?: string
          workspace_id?: string | null
        }
        Relationships: []
      }
      openclaw_whatsapp_instances: {
        Row: {
          agent_id: string | null
          auto_reply: boolean | null
          created_at: string | null
          error: string | null
          id: string
          instance_name: string | null
          last_seen_at: string | null
          phone_number: string | null
          qr_code: string | null
          status: string
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          auto_reply?: boolean | null
          created_at?: string | null
          error?: string | null
          id?: string
          instance_name?: string | null
          last_seen_at?: string | null
          phone_number?: string | null
          qr_code?: string | null
          status?: string
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          auto_reply?: boolean | null
          created_at?: string | null
          error?: string | null
          id?: string
          instance_name?: string | null
          last_seen_at?: string | null
          phone_number?: string | null
          qr_code?: string | null
          status?: string
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      openclaw_whatsapp_messages: {
        Row: {
          agent_id: string | null
          body: string | null
          created_at: string | null
          direction: string | null
          external_message_id: string | null
          handled_by: string | null
          id: string
          instance_id: string | null
          media_url: string | null
          metadata: NonNullable<Json>
          remote_phone: string | null
          status: string
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          body?: string | null
          created_at?: string | null
          direction?: string | null
          external_message_id?: string | null
          handled_by?: string | null
          id?: string
          instance_id?: string | null
          media_url?: string | null
          metadata?: NonNullable<Json>
          remote_phone?: string | null
          status?: string
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          body?: string | null
          created_at?: string | null
          direction?: string | null
          external_message_id?: string | null
          handled_by?: string | null
          id?: string
          instance_id?: string | null
          media_url?: string | null
          metadata?: NonNullable<Json>
          remote_phone?: string | null
          status?: string
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "openclaw_whatsapp_messages_instance_id_fkey"
            columns: ["instance_id"]
            isOneToOne: false
            referencedRelation: "openclaw_whatsapp_instances"
            referencedColumns: ["id"]
          },
        ]
      }
      oracle_history: {
        Row: {
          agent_id: string | null
          chairman_model: string | null
          confidence_score: number | null
          consensus_degree: number | null
          created_at: string
          enable_thinking: boolean | null
          id: string
          mode: string
          models_used: number | null
          preset_id: string
          preset_name: string | null
          query: string
          results: NonNullable<Json>
          total_cost_usd: number | null
          total_latency_ms: number | null
          total_tokens: number | null
          updated_at: string | null
          user_id: string
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          chairman_model?: string | null
          confidence_score?: number | null
          consensus_degree?: number | null
          created_at?: string
          enable_thinking?: boolean | null
          id?: string
          mode: string
          models_used?: number | null
          preset_id: string
          preset_name?: string | null
          query: string
          results?: NonNullable<Json>
          total_cost_usd?: number | null
          total_latency_ms?: number | null
          total_tokens?: number | null
          updated_at?: string | null
          user_id: string
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          chairman_model?: string | null
          confidence_score?: number | null
          consensus_degree?: number | null
          created_at?: string
          enable_thinking?: boolean | null
          id?: string
          mode?: string
          models_used?: number | null
          preset_id?: string
          preset_name?: string | null
          query?: string
          results?: NonNullable<Json>
          total_cost_usd?: number | null
          total_latency_ms?: number | null
          total_tokens?: number | null
          updated_at?: string | null
          user_id?: string
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      pentest_engagements: {
        Row: {
          agent_id: string | null
          completed_at: string | null
          created_at: string | null
          created_by: string | null
          engagement_type: string | null
          executive_summary: string | null
          id: string
          lead_contact: string | null
          name: string | null
          notes: string | null
          report_url: string | null
          scope: NonNullable<Json>
          started_at: string | null
          status: string
          total_findings: number
          updated_at: string | null
          user_id: string | null
          vendor: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          completed_at?: string | null
          created_at?: string | null
          created_by?: string | null
          engagement_type?: string | null
          executive_summary?: string | null
          id?: string
          lead_contact?: string | null
          name?: string | null
          notes?: string | null
          report_url?: string | null
          scope?: NonNullable<Json>
          started_at?: string | null
          status?: string
          total_findings?: number
          updated_at?: string | null
          user_id?: string | null
          vendor?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          completed_at?: string | null
          created_at?: string | null
          created_by?: string | null
          engagement_type?: string | null
          executive_summary?: string | null
          id?: string
          lead_contact?: string | null
          name?: string | null
          notes?: string | null
          report_url?: string | null
          scope?: NonNullable<Json>
          started_at?: string | null
          status?: string
          total_findings?: number
          updated_at?: string | null
          user_id?: string | null
          vendor?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      pentest_findings: {
        Row: {
          affected_asset: string | null
          affected_assets: string[]
          assigned_to: string | null
          assignee_id: string | null
          category: string | null
          created_at: string | null
          created_by: string | null
          cvss_score: number | null
          cwe: string | null
          description: string | null
          discovered_at: string | null
          due_date: string | null
          engagement_id: string | null
          fixed_at: string | null
          id: string
          impact: string | null
          metadata: Json | null
          recommendation: string | null
          remediation: string | null
          reporter_id: string | null
          reproduction_steps: string | null
          resolved_at: string | null
          severity: string | null
          status: string | null
          title: string
          updated_at: string | null
          verification_notes: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          affected_asset?: string | null
          affected_assets?: string[]
          assigned_to?: string | null
          assignee_id?: string | null
          category?: string | null
          created_at?: string | null
          created_by?: string | null
          cvss_score?: number | null
          cwe?: string | null
          description?: string | null
          discovered_at?: string | null
          due_date?: string | null
          engagement_id?: string | null
          fixed_at?: string | null
          id?: string
          impact?: string | null
          metadata?: Json | null
          recommendation?: string | null
          remediation?: string | null
          reporter_id?: string | null
          reproduction_steps?: string | null
          resolved_at?: string | null
          severity?: string | null
          status?: string | null
          title: string
          updated_at?: string | null
          verification_notes?: string | null
          workspace_id: string
        }
        Update: {
          affected_asset?: string | null
          affected_assets?: string[]
          assigned_to?: string | null
          assignee_id?: string | null
          category?: string | null
          created_at?: string | null
          created_by?: string | null
          cvss_score?: number | null
          cwe?: string | null
          description?: string | null
          discovered_at?: string | null
          due_date?: string | null
          engagement_id?: string | null
          fixed_at?: string | null
          id?: string
          impact?: string | null
          metadata?: Json | null
          recommendation?: string | null
          remediation?: string | null
          reporter_id?: string | null
          reproduction_steps?: string | null
          resolved_at?: string | null
          severity?: string | null
          status?: string | null
          title?: string
          updated_at?: string | null
          verification_notes?: string | null
          workspace_id?: string
        }
        Relationships: []
      }
      permissions: {
        Row: {
          agent_id: string | null
          category: string | null
          created_at: string | null
          description: string | null
          id: string
          is_system: boolean | null
          key: string | null
          module: string | null
          name: string | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          category?: string | null
          created_at?: string | null
          description?: string | null
          id?: string
          is_system?: boolean | null
          key?: string | null
          module?: string | null
          name?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          category?: string | null
          created_at?: string | null
          description?: string | null
          id?: string
          is_system?: boolean | null
          key?: string | null
          module?: string | null
          name?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      personal_data_inventory: {
        Row: {
          agent_id: string | null
          anonymization_method: string | null
          column_name: string
          created_at: string | null
          created_by: string | null
          data_category: string
          encryption_at_rest: boolean | null
          encryption_in_transit: boolean | null
          id: string
          is_pii: boolean | null
          is_sensitive: boolean | null
          legal_basis: string | null
          notes: string | null
          purpose: string | null
          retention_days: number | null
          sensitivity_level: string | null
          table_name: string
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          anonymization_method?: string | null
          column_name: string
          created_at?: string | null
          created_by?: string | null
          data_category: string
          encryption_at_rest?: boolean | null
          encryption_in_transit?: boolean | null
          id?: string
          is_pii?: boolean | null
          is_sensitive?: boolean | null
          legal_basis?: string | null
          notes?: string | null
          purpose?: string | null
          retention_days?: number | null
          sensitivity_level?: string | null
          table_name: string
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          anonymization_method?: string | null
          column_name?: string
          created_at?: string | null
          created_by?: string | null
          data_category?: string
          encryption_at_rest?: boolean | null
          encryption_in_transit?: boolean | null
          id?: string
          is_pii?: boolean | null
          is_sensitive?: boolean | null
          legal_basis?: string | null
          notes?: string | null
          purpose?: string | null
          retention_days?: number | null
          sensitivity_level?: string | null
          table_name?: string
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      pg_net_smoke_runs: {
        Row: {
          error_msg: string | null
          id: string
          latency_ms: number | null
          request_id: number | null
          run_at: string
          status_code: number | null
          succeeded: boolean
          target_url: string
        }
        ComputedFields: never
        Insert: {
          error_msg?: string | null
          id?: string
          latency_ms?: number | null
          request_id?: number | null
          run_at?: string
          status_code?: number | null
          succeeded?: boolean
          target_url: string
        }
        Update: {
          error_msg?: string | null
          id?: string
          latency_ms?: number | null
          request_id?: number | null
          run_at?: string
          status_code?: number | null
          succeeded?: boolean
          target_url?: string
        }
        Relationships: []
      }
      platform_admins: {
        Row: {
          created_at: string
          granted_by: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          granted_by?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          granted_by?: string | null
          user_id?: string
        }
        Relationships: []
      }
      postmortem_action_items: {
        Row: {
          agent_id: string | null
          completed_at: string | null
          created_at: string | null
          description: string | null
          due_date: string | null
          id: string
          owner_id: string | null
          owner_name: string | null
          postmortem_id: string | null
          priority: string
          status: string
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          completed_at?: string | null
          created_at?: string | null
          description?: string | null
          due_date?: string | null
          id?: string
          owner_id?: string | null
          owner_name?: string | null
          postmortem_id?: string | null
          priority?: string
          status?: string
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          completed_at?: string | null
          created_at?: string | null
          description?: string | null
          due_date?: string | null
          id?: string
          owner_id?: string | null
          owner_name?: string | null
          postmortem_id?: string | null
          priority?: string
          status?: string
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "postmortem_action_items_postmortem_id_fkey"
            columns: ["postmortem_id"]
            isOneToOne: false
            referencedRelation: "postmortems"
            referencedColumns: ["id"]
          },
        ]
      }
      postmortems: {
        Row: {
          agent_id: string | null
          author_id: string | null
          contributing_factors: string[]
          created_at: string | null
          id: string
          incident_source: string
          lessons_learned: string | null
          published_at: string | null
          reviewer_id: string | null
          root_cause: string | null
          severity: string
          source_id: string | null
          status: string
          summary: string | null
          timeline: NonNullable<Json>
          title: string | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          what_went_well: string[]
          what_went_wrong: string[]
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          author_id?: string | null
          contributing_factors?: string[]
          created_at?: string | null
          id?: string
          incident_source?: string
          lessons_learned?: string | null
          published_at?: string | null
          reviewer_id?: string | null
          root_cause?: string | null
          severity?: string
          source_id?: string | null
          status?: string
          summary?: string | null
          timeline?: NonNullable<Json>
          title?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          what_went_well?: string[]
          what_went_wrong?: string[]
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          author_id?: string | null
          contributing_factors?: string[]
          created_at?: string | null
          id?: string
          incident_source?: string
          lessons_learned?: string | null
          published_at?: string | null
          reviewer_id?: string | null
          root_cause?: string | null
          severity?: string
          source_id?: string | null
          status?: string
          summary?: string | null
          timeline?: NonNullable<Json>
          title?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          what_went_well?: string[]
          what_went_wrong?: string[]
          workspace_id?: string | null
        }
        Relationships: []
      }
      prompt_ab_tests: {
        Row: {
          agent_id: string | null
          completed_at: string | null
          created_at: string | null
          id: string
          metrics: Json | null
          name: string
          started_at: string | null
          status: string | null
          traffic_split: number | null
          updated_at: string | null
          user_id: string | null
          variant_a_prompt_id: string | null
          variant_b_prompt_id: string | null
          version: number | null
          winner: string | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          completed_at?: string | null
          created_at?: string | null
          id?: string
          metrics?: Json | null
          name: string
          started_at?: string | null
          status?: string | null
          traffic_split?: number | null
          updated_at?: string | null
          user_id?: string | null
          variant_a_prompt_id?: string | null
          variant_b_prompt_id?: string | null
          version?: number | null
          winner?: string | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          completed_at?: string | null
          created_at?: string | null
          id?: string
          metrics?: Json | null
          name?: string
          started_at?: string | null
          status?: string | null
          traffic_split?: number | null
          updated_at?: string | null
          user_id?: string | null
          variant_a_prompt_id?: string | null
          variant_b_prompt_id?: string | null
          version?: number | null
          winner?: string | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "prompt_ab_tests_variant_a_prompt_id_fkey"
            columns: ["variant_a_prompt_id"]
            isOneToOne: false
            referencedRelation: "prompt_versions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prompt_ab_tests_variant_b_prompt_id_fkey"
            columns: ["variant_b_prompt_id"]
            isOneToOne: false
            referencedRelation: "prompt_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      prompt_experiment_runs: {
        Row: {
          agent_id: string | null
          cost_cents: number
          created_at: string | null
          experiment_id: string | null
          id: string
          latency_ms: number
          prompt_version_id: string | null
          quality_score: number | null
          session_key: string | null
          success: boolean
          tokens_input: number
          tokens_output: number
          trace_id: string | null
          updated_at: string | null
          user_id: string | null
          variant: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          cost_cents?: number
          created_at?: string | null
          experiment_id?: string | null
          id?: string
          latency_ms?: number
          prompt_version_id?: string | null
          quality_score?: number | null
          session_key?: string | null
          success?: boolean
          tokens_input?: number
          tokens_output?: number
          trace_id?: string | null
          updated_at?: string | null
          user_id?: string | null
          variant?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          cost_cents?: number
          created_at?: string | null
          experiment_id?: string | null
          id?: string
          latency_ms?: number
          prompt_version_id?: string | null
          quality_score?: number | null
          session_key?: string | null
          success?: boolean
          tokens_input?: number
          tokens_output?: number
          trace_id?: string | null
          updated_at?: string | null
          user_id?: string | null
          variant?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "prompt_experiment_runs_experiment_id_fkey"
            columns: ["experiment_id"]
            isOneToOne: false
            referencedRelation: "prompt_experiments"
            referencedColumns: ["id"]
          },
        ]
      }
      prompt_experiments: {
        Row: {
          agent_id: string | null
          created_at: string | null
          created_by: string | null
          description: string | null
          ended_at: string | null
          guardrails: NonNullable<Json>
          id: string
          name: string | null
          started_at: string | null
          status: string
          success_metric: string
          traffic_split: number
          updated_at: string | null
          user_id: string | null
          variant_a_label: string
          variant_a_version_id: string | null
          variant_b_label: string
          variant_b_version_id: string | null
          version: number | null
          winner: string | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          ended_at?: string | null
          guardrails?: NonNullable<Json>
          id?: string
          name?: string | null
          started_at?: string | null
          status?: string
          success_metric?: string
          traffic_split?: number
          updated_at?: string | null
          user_id?: string | null
          variant_a_label?: string
          variant_a_version_id?: string | null
          variant_b_label?: string
          variant_b_version_id?: string | null
          version?: number | null
          winner?: string | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          ended_at?: string | null
          guardrails?: NonNullable<Json>
          id?: string
          name?: string | null
          started_at?: string | null
          status?: string
          success_metric?: string
          traffic_split?: number
          updated_at?: string | null
          user_id?: string | null
          variant_a_label?: string
          variant_a_version_id?: string | null
          variant_b_label?: string
          variant_b_version_id?: string | null
          version?: number | null
          winner?: string | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      prompt_versions: {
        Row: {
          agent_id: string | null
          change_summary: string | null
          content: string | null
          created_at: string | null
          id: string
          is_active: boolean | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          change_summary?: string | null
          content?: string | null
          created_at?: string | null
          id?: string
          is_active?: boolean | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          change_summary?: string | null
          content?: string | null
          created_at?: string | null
          id?: string
          is_active?: boolean | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      queue_items: {
        Row: {
          agent_id: string | null
          attempt: number | null
          completed_at: string | null
          created_at: string | null
          error: string | null
          id: string
          locked_by: string | null
          locked_until: string | null
          max_retries: number | null
          payload: NonNullable<Json>
          priority: number | null
          queue_id: string | null
          result: Json | null
          scheduled_at: string | null
          started_at: string | null
          status: string | null
          tags: string[] | null
          timeout_ms: number | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          attempt?: number | null
          completed_at?: string | null
          created_at?: string | null
          error?: string | null
          id?: string
          locked_by?: string | null
          locked_until?: string | null
          max_retries?: number | null
          payload?: NonNullable<Json>
          priority?: number | null
          queue_id?: string | null
          result?: Json | null
          scheduled_at?: string | null
          started_at?: string | null
          status?: string | null
          tags?: string[] | null
          timeout_ms?: number | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          attempt?: number | null
          completed_at?: string | null
          created_at?: string | null
          error?: string | null
          id?: string
          locked_by?: string | null
          locked_until?: string | null
          max_retries?: number | null
          payload?: NonNullable<Json>
          priority?: number | null
          queue_id?: string | null
          result?: Json | null
          scheduled_at?: string | null
          started_at?: string | null
          status?: string | null
          tags?: string[] | null
          timeout_ms?: number | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "queue_items_queue_id_fkey"
            columns: ["queue_id"]
            isOneToOne: false
            referencedRelation: "task_queues"
            referencedColumns: ["id"]
          },
        ]
      }
      rate_limit_entries: {
        Row: {
          created_at: string | null
          id: string
          identifier: string
          timestamp_ms: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          id?: string
          identifier: string
          timestamp_ms: number
        }
        Update: {
          created_at?: string | null
          id?: string
          identifier?: string
          timestamp_ms?: number
        }
        Relationships: []
      }
      rate_limit_hits: {
        Row: {
          bucket: string
          created_at: string
          id: number
          identifier: string
        }
        ComputedFields: never
        Insert: {
          bucket: string
          created_at?: string
          id?: number
          identifier: string
        }
        Update: {
          bucket?: string
          created_at?: string
          id?: number
          identifier?: string
        }
        Relationships: []
      }
      rate_limit_logs: {
        Row: {
          agent_id: string | null
          created_at: string | null
          endpoint: string
          id: string
          identifier: string
          ip_address: string | null
          limit_name: string
          max_requests: number
          request_count: number | null
          updated_at: string | null
          user_agent: string | null
          user_id: string | null
          version: number | null
          was_blocked: boolean | null
          window_ms: number
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          created_at?: string | null
          endpoint: string
          id?: string
          identifier: string
          ip_address?: string | null
          limit_name: string
          max_requests: number
          request_count?: number | null
          updated_at?: string | null
          user_agent?: string | null
          user_id?: string | null
          version?: number | null
          was_blocked?: boolean | null
          window_ms: number
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          created_at?: string | null
          endpoint?: string
          id?: string
          identifier?: string
          ip_address?: string | null
          limit_name?: string
          max_requests?: number
          request_count?: number | null
          updated_at?: string | null
          user_agent?: string | null
          user_id?: string | null
          version?: number | null
          was_blocked?: boolean | null
          window_ms?: number
          workspace_id?: string | null
        }
        Relationships: []
      }
      replay_forks: {
        Row: {
          agent_id: string | null
          completed_at: string | null
          cost_usd: number | null
          created_at: string | null
          deterministic_seed: string | null
          duration_ms: number | null
          error_message: string | null
          fork_step_index: number
          id: string
          name: string
          new_execution_id: string | null
          override_input: Json | null
          parent_agent_id: string | null
          parent_chain_hash: string | null
          parent_execution_id: string | null
          result: Json | null
          state_snapshot: Json | null
          status: string
          total_steps: number | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          completed_at?: string | null
          cost_usd?: number | null
          created_at?: string | null
          deterministic_seed?: string | null
          duration_ms?: number | null
          error_message?: string | null
          fork_step_index?: number
          id?: string
          name?: string
          new_execution_id?: string | null
          override_input?: Json | null
          parent_agent_id?: string | null
          parent_chain_hash?: string | null
          parent_execution_id?: string | null
          result?: Json | null
          state_snapshot?: Json | null
          status?: string
          total_steps?: number | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          completed_at?: string | null
          cost_usd?: number | null
          created_at?: string | null
          deterministic_seed?: string | null
          duration_ms?: number | null
          error_message?: string | null
          fork_step_index?: number
          id?: string
          name?: string
          new_execution_id?: string | null
          override_input?: Json | null
          parent_agent_id?: string | null
          parent_chain_hash?: string | null
          parent_execution_id?: string | null
          result?: Json | null
          state_snapshot?: Json | null
          status?: string
          total_steps?: number | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      restore_field_presets: {
        Row: {
          copy_model: boolean
          copy_prompt: boolean
          copy_tools: boolean
          created_at: string
          id: string
          is_default: boolean
          name: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          copy_model?: boolean
          copy_prompt?: boolean
          copy_tools?: boolean
          created_at?: string
          id?: string
          is_default?: boolean
          name: string
          updated_at?: string
          user_id: string
        }
        Update: {
          copy_model?: boolean
          copy_prompt?: boolean
          copy_tools?: boolean
          created_at?: string
          id?: string
          is_default?: boolean
          name?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      retention_job_runs: {
        Row: {
          agent_id: string | null
          created_at: string | null
          details: NonNullable<Json>
          duration_ms: number | null
          error_message: string | null
          finished_at: string | null
          id: string
          job_name: string | null
          partitions_dropped: number
          started_at: string
          status: string
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          created_at?: string | null
          details?: NonNullable<Json>
          duration_ms?: number | null
          error_message?: string | null
          finished_at?: string | null
          id?: string
          job_name?: string | null
          partitions_dropped?: number
          started_at?: string
          status?: string
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          created_at?: string | null
          details?: NonNullable<Json>
          duration_ms?: number | null
          error_message?: string | null
          finished_at?: string | null
          id?: string
          job_name?: string | null
          partitions_dropped?: number
          started_at?: string
          status?: string
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      risk_register: {
        Row: {
          category: string | null
          closed_at: string | null
          created_at: string | null
          created_by: string | null
          description: string | null
          id: string
          identified_at: string
          impact: number | null
          inherent_score: number | null
          likelihood: number | null
          metadata: Json | null
          mitigation_plan: string | null
          next_review_due: string | null
          owner_id: string | null
          related_finding_id: string | null
          residual_score: number | null
          status: string | null
          title: string
          treatment: string | null
          updated_at: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          closed_at?: string | null
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          id?: string
          identified_at?: string
          impact?: number | null
          inherent_score?: number | null
          likelihood?: number | null
          metadata?: Json | null
          mitigation_plan?: string | null
          next_review_due?: string | null
          owner_id?: string | null
          related_finding_id?: string | null
          residual_score?: number | null
          status?: string | null
          title: string
          treatment?: string | null
          updated_at?: string | null
          workspace_id: string
        }
        Update: {
          category?: string | null
          closed_at?: string | null
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          id?: string
          identified_at?: string
          impact?: number | null
          inherent_score?: number | null
          likelihood?: number | null
          metadata?: Json | null
          mitigation_plan?: string | null
          next_review_due?: string | null
          owner_id?: string | null
          related_finding_id?: string | null
          residual_score?: number | null
          status?: string | null
          title?: string
          treatment?: string | null
          updated_at?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "risk_register_related_finding_id_fkey"
            columns: ["related_finding_id"]
            isOneToOne: false
            referencedRelation: "pentest_findings"
            referencedColumns: ["id"]
          },
        ]
      }
      risk_review_events: {
        Row: {
          id: string
          new_residual_score: number | null
          notes: string | null
          previous_residual_score: number | null
          reviewed_at: string
          reviewed_by: string
          risk_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          new_residual_score?: number | null
          notes?: string | null
          previous_residual_score?: number | null
          reviewed_at?: string
          reviewed_by: string
          risk_id: string
        }
        Update: {
          id?: string
          new_residual_score?: number | null
          notes?: string | null
          previous_residual_score?: number | null
          reviewed_at?: string
          reviewed_by?: string
          risk_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "risk_review_events_risk_id_fkey"
            columns: ["risk_id"]
            isOneToOne: false
            referencedRelation: "risk_register"
            referencedColumns: ["id"]
          },
        ]
      }
      role_permissions: {
        Row: {
          agent_id: string | null
          created_at: string | null
          id: string
          permission_id: string | null
          role_id: string | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          created_at?: string | null
          id?: string
          permission_id?: string | null
          role_id?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          created_at?: string | null
          id?: string
          permission_id?: string | null
          role_id?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      roles: {
        Row: {
          agent_id: string | null
          color: string | null
          created_at: string | null
          description: string | null
          icon: string | null
          id: string
          is_active: boolean | null
          is_system: boolean | null
          key: string | null
          level: number | null
          name: string | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          color?: string | null
          created_at?: string | null
          description?: string | null
          icon?: string | null
          id?: string
          is_active?: boolean | null
          is_system?: boolean | null
          key?: string | null
          level?: number | null
          name?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          color?: string | null
          created_at?: string | null
          description?: string | null
          icon?: string | null
          id?: string
          is_active?: boolean | null
          is_system?: boolean | null
          key?: string | null
          level?: number | null
          name?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      sbom_components: {
        Row: {
          agent_id: string | null
          created_at: string | null
          direct: boolean
          ecosystem: string
          id: string
          license: string | null
          name: string | null
          purl: string | null
          snapshot_id: string | null
          supplier: string | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          created_at?: string | null
          direct?: boolean
          ecosystem?: string
          id?: string
          license?: string | null
          name?: string | null
          purl?: string | null
          snapshot_id?: string | null
          supplier?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          created_at?: string | null
          direct?: boolean
          ecosystem?: string
          id?: string
          license?: string | null
          name?: string | null
          purl?: string | null
          snapshot_id?: string | null
          supplier?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sbom_components_snapshot_id_fkey"
            columns: ["snapshot_id"]
            isOneToOne: false
            referencedRelation: "sbom_snapshots"
            referencedColumns: ["id"]
          },
        ]
      }
      sbom_snapshots: {
        Row: {
          agent_id: string | null
          created_at: string | null
          format: string
          generated_by: string | null
          id: string
          name: string | null
          notes: string | null
          source: string
          total_components: number
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          created_at?: string | null
          format?: string
          generated_by?: string | null
          id?: string
          name?: string | null
          notes?: string | null
          source?: string
          total_components?: number
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          created_at?: string | null
          format?: string
          generated_by?: string | null
          id?: string
          name?: string | null
          notes?: string | null
          source?: string
          total_components?: number
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      secret_rotation_events: {
        Row: {
          created_at: string
          id: string
          notes: string | null
          previous_age_days: number | null
          reason: string
          rotated_at: string
          rotated_by: string
          secret_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          notes?: string | null
          previous_age_days?: number | null
          reason: string
          rotated_at?: string
          rotated_by: string
          secret_id: string
        }
        Update: {
          created_at?: string
          id?: string
          notes?: string | null
          previous_age_days?: number | null
          reason?: string
          rotated_at?: string
          rotated_by?: string
          secret_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "secret_rotation_events_secret_id_fkey"
            columns: ["secret_id"]
            isOneToOne: false
            referencedRelation: "managed_secrets"
            referencedColumns: ["id"]
          },
        ]
      }
      security_alerts: {
        Row: {
          agent_id: string | null
          category: string | null
          created_at: string | null
          id: string
          is_resolved: boolean | null
          message: string | null
          metadata: Json | null
          resolved_at: string | null
          resolved_by: string | null
          severity: string | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          category?: string | null
          created_at?: string | null
          id?: string
          is_resolved?: boolean | null
          message?: string | null
          metadata?: Json | null
          resolved_at?: string | null
          resolved_by?: string | null
          severity?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          category?: string | null
          created_at?: string | null
          id?: string
          is_resolved?: boolean | null
          message?: string | null
          metadata?: Json | null
          resolved_at?: string | null
          resolved_by?: string | null
          severity?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      security_config: {
        Row: {
          config_key: string
          config_value: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          config_key: string
          config_value?: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          config_key?: string
          config_value?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: []
      }
      security_events: {
        Row: {
          created_at: string
          details: NonNullable<Json>
          event_type: string
          id: string
          ip_address: string | null
          severity: string
          user_agent: string | null
          user_id: string | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          details?: NonNullable<Json>
          event_type: string
          id?: string
          ip_address?: string | null
          severity?: string
          user_agent?: string | null
          user_id?: string | null
          workspace_id?: string | null
        }
        Update: {
          created_at?: string
          details?: NonNullable<Json>
          event_type?: string
          id?: string
          ip_address?: string | null
          severity?: string
          user_agent?: string | null
          user_id?: string | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      semantic_dictionary: {
        Row: {
          attribute_name: string | null
          captured_at: string
          catalog_metadata: NonNullable<Json>
          description: string
          existing_comment: string | null
          object_key: string
          object_kind: string
          owner_name: string | null
          relation_name: string | null
          schema_name: string
        }
        ComputedFields: never
        Insert: {
          attribute_name?: string | null
          captured_at?: string
          catalog_metadata?: NonNullable<Json>
          description: string
          existing_comment?: string | null
          object_key: string
          object_kind: string
          owner_name?: string | null
          relation_name?: string | null
          schema_name: string
        }
        Update: {
          attribute_name?: string | null
          captured_at?: string
          catalog_metadata?: NonNullable<Json>
          description?: string
          existing_comment?: string | null
          object_key?: string
          object_kind?: string
          owner_name?: string | null
          relation_name?: string | null
          schema_name?: string
        }
        Relationships: []
      }
      session_traces: {
        Row: {
          agent_id: string | null
          cost_usd: number | null
          created_at: string | null
          id: string
          input: Json | null
          latency_ms: number | null
          metadata: Json | null
          output: Json | null
          session_id: string | null
          tokens_used: number | null
          trace_type: string
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          cost_usd?: number | null
          created_at?: string | null
          id?: string
          input?: Json | null
          latency_ms?: number | null
          metadata?: Json | null
          output?: Json | null
          session_id?: string | null
          tokens_used?: number | null
          trace_type?: string
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          cost_usd?: number | null
          created_at?: string | null
          id?: string
          input?: Json | null
          latency_ms?: number | null
          metadata?: Json | null
          output?: Json | null
          session_id?: string | null
          tokens_used?: number | null
          trace_type?: string
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "session_traces_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      sessions: {
        Row: {
          agent_id: string | null
          created_at: string | null
          ended_at: string | null
          id: string
          metadata: Json | null
          started_at: string | null
          status: string | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          created_at?: string | null
          ended_at?: string | null
          id?: string
          metadata?: Json | null
          started_at?: string | null
          status?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          created_at?: string | null
          ended_at?: string | null
          id?: string
          metadata?: Json | null
          started_at?: string | null
          status?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      skill_harvest_candidates: {
        Row: {
          agent_id: string | null
          author: string
          category: string
          content_hash: string | null
          created_at: string | null
          department: string | null
          department_confidence: number
          department_source: string
          description: string
          id: string
          last_commit_at: string | null
          mcp_server_url: string | null
          name: string | null
          promoted_skill_id: string | null
          quality_score: number
          raw_content: string | null
          rejection_reasons: string[]
          reviewed_at: string | null
          reviewed_by: string | null
          run_id: string | null
          skill_config: NonNullable<Json>
          slug: string | null
          source_commit: string | null
          source_license: string | null
          source_path: string | null
          source_repo: string | null
          source_url: string | null
          stars: number
          status: string
          tags: string[]
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          author?: string
          category?: string
          content_hash?: string | null
          created_at?: string | null
          department?: string | null
          department_confidence?: number
          department_source?: string
          description?: string
          id?: string
          last_commit_at?: string | null
          mcp_server_url?: string | null
          name?: string | null
          promoted_skill_id?: string | null
          quality_score?: number
          raw_content?: string | null
          rejection_reasons?: string[]
          reviewed_at?: string | null
          reviewed_by?: string | null
          run_id?: string | null
          skill_config?: NonNullable<Json>
          slug?: string | null
          source_commit?: string | null
          source_license?: string | null
          source_path?: string | null
          source_repo?: string | null
          source_url?: string | null
          stars?: number
          status?: string
          tags?: string[]
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          author?: string
          category?: string
          content_hash?: string | null
          created_at?: string | null
          department?: string | null
          department_confidence?: number
          department_source?: string
          description?: string
          id?: string
          last_commit_at?: string | null
          mcp_server_url?: string | null
          name?: string | null
          promoted_skill_id?: string | null
          quality_score?: number
          raw_content?: string | null
          rejection_reasons?: string[]
          reviewed_at?: string | null
          reviewed_by?: string | null
          run_id?: string | null
          skill_config?: NonNullable<Json>
          slug?: string | null
          source_commit?: string | null
          source_license?: string | null
          source_path?: string | null
          source_repo?: string | null
          source_url?: string | null
          stars?: number
          status?: string
          tags?: string[]
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "skill_harvest_candidates_promoted_skill_id_fkey"
            columns: ["promoted_skill_id"]
            isOneToOne: false
            referencedRelation: "skill_registry"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "skill_harvest_candidates_promoted_skill_id_fkey"
            columns: ["promoted_skill_id"]
            isOneToOne: false
            referencedRelation: "skill_registry_safe"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "skill_harvest_candidates_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "skill_harvest_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      skill_harvest_checkpoints: {
        Row: {
          agent_id: string | null
          created_at: string | null
          file_offset: number
          id: string
          inserted_total: number
          last_run_id: string | null
          repo_key: string | null
          repos: string[]
          total_files: number
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          created_at?: string | null
          file_offset?: number
          id?: string
          inserted_total?: number
          last_run_id?: string | null
          repo_key?: string | null
          repos?: string[]
          total_files?: number
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          created_at?: string | null
          file_offset?: number
          id?: string
          inserted_total?: number
          last_run_id?: string | null
          repo_key?: string | null
          repos?: string[]
          total_files?: number
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      skill_harvest_runs: {
        Row: {
          candidates_accepted: number | null
          candidates_found: number | null
          candidates_rejected: number
          created_at: string | null
          departments: string[]
          duration_ms: number | null
          error: string | null
          id: string
          queries: string[]
          repos_scanned: number | null
          status: string
          triggered_by: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          candidates_accepted?: number | null
          candidates_found?: number | null
          candidates_rejected?: number
          created_at?: string | null
          departments?: string[]
          duration_ms?: number | null
          error?: string | null
          id?: string
          queries?: string[]
          repos_scanned?: number | null
          status?: string
          triggered_by?: string | null
          updated_at?: string
        }
        Update: {
          candidates_accepted?: number | null
          candidates_found?: number | null
          candidates_rejected?: number
          created_at?: string | null
          departments?: string[]
          duration_ms?: number | null
          error?: string | null
          id?: string
          queries?: string[]
          repos_scanned?: number | null
          status?: string
          triggered_by?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      skill_harvest_runs_old: {
        Row: {
          agent_id: string | null
          candidates_accepted: number | null
          candidates_found: number | null
          created_at: string | null
          duration_ms: number | null
          id: string
          repos_scanned: number | null
          status: string | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          candidates_accepted?: number | null
          candidates_found?: number | null
          created_at?: string | null
          duration_ms?: number | null
          id?: string
          repos_scanned?: number | null
          status?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          candidates_accepted?: number | null
          candidates_found?: number | null
          created_at?: string | null
          duration_ms?: number | null
          id?: string
          repos_scanned?: number | null
          status?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      skill_marketplace_meta: {
        Row: {
          agent_id: string | null
          avg_rating: number
          created_at: string | null
          creator_id: string | null
          creator_payout_pct: number
          id: string
          install_count: number
          price_cents: number
          pricing_model: string
          review_count: number
          skill_id: string | null
          updated_at: string | null
          user_id: string | null
          verified: boolean
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          avg_rating?: number
          created_at?: string | null
          creator_id?: string | null
          creator_payout_pct?: number
          id?: string
          install_count?: number
          price_cents?: number
          pricing_model?: string
          review_count?: number
          skill_id?: string | null
          updated_at?: string | null
          user_id?: string | null
          verified?: boolean
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          avg_rating?: number
          created_at?: string | null
          creator_id?: string | null
          creator_payout_pct?: number
          id?: string
          install_count?: number
          price_cents?: number
          pricing_model?: string
          review_count?: number
          skill_id?: string | null
          updated_at?: string | null
          user_id?: string | null
          verified?: boolean
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      skill_purchases: {
        Row: {
          agent_id: string | null
          amount_cents: number
          buyer_id: string | null
          created_at: string | null
          creator_id: string | null
          creator_payout_cents: number
          id: string
          payment_provider: string
          payment_ref: string | null
          platform_fee_cents: number
          skill_id: string | null
          status: string
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          amount_cents?: number
          buyer_id?: string | null
          created_at?: string | null
          creator_id?: string | null
          creator_payout_cents?: number
          id?: string
          payment_provider?: string
          payment_ref?: string | null
          platform_fee_cents?: number
          skill_id?: string | null
          status?: string
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          amount_cents?: number
          buyer_id?: string | null
          created_at?: string | null
          creator_id?: string | null
          creator_payout_cents?: number
          id?: string
          payment_provider?: string
          payment_ref?: string | null
          platform_fee_cents?: number
          skill_id?: string | null
          status?: string
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      skill_reclassification_reviews: {
        Row: {
          confidence: number | null
          confidence_threshold: number | null
          created_at: string | null
          decision_reason: string | null
          department_from: string | null
          department_to: string
          id: string
          margin: number | null
          matched_terms: string[] | null
          rationale: string | null
          requested_by: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          runner_up: string | null
          skill_id: string
          skill_name: string | null
          skill_slug: string | null
          source: string | null
          status: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          confidence?: number | null
          confidence_threshold?: number | null
          created_at?: string | null
          decision_reason?: string | null
          department_from?: string | null
          department_to: string
          id?: string
          margin?: number | null
          matched_terms?: string[] | null
          rationale?: string | null
          requested_by?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          runner_up?: string | null
          skill_id: string
          skill_name?: string | null
          skill_slug?: string | null
          source?: string | null
          status?: string | null
          updated_at?: string | null
        }
        Update: {
          confidence?: number | null
          confidence_threshold?: number | null
          created_at?: string | null
          decision_reason?: string | null
          department_from?: string | null
          department_to?: string
          id?: string
          margin?: number | null
          matched_terms?: string[] | null
          rationale?: string | null
          requested_by?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          runner_up?: string | null
          skill_id?: string
          skill_name?: string | null
          skill_slug?: string | null
          source?: string | null
          status?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
      skill_reclassification_reviews_old: {
        Row: {
          agent_id: string | null
          confidence: number | null
          created_at: string | null
          decision_reason: string | null
          id: string
          margin: number | null
          matched_terms: string[] | null
          rationale: string | null
          requested_by: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          source: string | null
          status: string | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          confidence?: number | null
          created_at?: string | null
          decision_reason?: string | null
          id?: string
          margin?: number | null
          matched_terms?: string[] | null
          rationale?: string | null
          requested_by?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          source?: string | null
          status?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          confidence?: number | null
          created_at?: string | null
          decision_reason?: string | null
          id?: string
          margin?: number | null
          matched_terms?: string[] | null
          rationale?: string | null
          requested_by?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          source?: string | null
          status?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      skill_registry: {
        Row: {
          author: string
          category: string
          created_at: string | null
          created_by: string | null
          curated_at: string | null
          curated_by: string | null
          department: string | null
          department_confidence: number | null
          department_source: string | null
          description: string
          description_confidence: number | null
          description_generated_at: string | null
          description_model: string | null
          description_source: string | null
          id: string
          install_count: number | null
          is_meta_collection: boolean | null
          is_public: boolean | null
          is_verified: boolean | null
          mcp_server_url: string | null
          name: string
          quality_score: number | null
          rating: number | null
          skill_config: Json | null
          slug: string
          source_commit: string | null
          source_license: string | null
          source_repo: string | null
          source_url: string | null
          tags: string[] | null
          updated_at: string | null
          version: string | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          author?: string
          category?: string
          created_at?: string | null
          created_by?: string | null
          curated_at?: string | null
          curated_by?: string | null
          department?: string | null
          department_confidence?: number | null
          department_source?: string | null
          description?: string
          description_confidence?: number | null
          description_generated_at?: string | null
          description_model?: string | null
          description_source?: string | null
          id?: string
          install_count?: number | null
          is_meta_collection?: boolean | null
          is_public?: boolean | null
          is_verified?: boolean | null
          mcp_server_url?: string | null
          name: string
          quality_score?: number | null
          rating?: number | null
          skill_config?: Json | null
          slug: string
          source_commit?: string | null
          source_license?: string | null
          source_repo?: string | null
          source_url?: string | null
          tags?: string[] | null
          updated_at?: string | null
          version?: string | null
          workspace_id?: string | null
        }
        Update: {
          author?: string
          category?: string
          created_at?: string | null
          created_by?: string | null
          curated_at?: string | null
          curated_by?: string | null
          department?: string | null
          department_confidence?: number | null
          department_source?: string | null
          description?: string
          description_confidence?: number | null
          description_generated_at?: string | null
          description_model?: string | null
          description_source?: string | null
          id?: string
          install_count?: number | null
          is_meta_collection?: boolean | null
          is_public?: boolean | null
          is_verified?: boolean | null
          mcp_server_url?: string | null
          name?: string
          quality_score?: number | null
          rating?: number | null
          skill_config?: Json | null
          slug?: string
          source_commit?: string | null
          source_license?: string | null
          source_repo?: string | null
          source_url?: string | null
          tags?: string[] | null
          updated_at?: string | null
          version?: string | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      skill_registry_old: {
        Row: {
          agent_id: string | null
          author: string
          confidence: number | null
          created_at: string | null
          department: string | null
          department_confidence: number | null
          department_source: string | null
          id: string
          install_count: number | null
          is_meta_collection: boolean
          is_public: boolean | null
          is_verified: boolean
          name: string
          slug: string
          source_repo: string | null
          success_rate: number | null
          total_runs: number | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          author?: string
          confidence?: number | null
          created_at?: string | null
          department?: string | null
          department_confidence?: number | null
          department_source?: string | null
          id?: string
          install_count?: number | null
          is_meta_collection?: boolean
          is_public?: boolean | null
          is_verified?: boolean
          name?: string
          slug?: string
          source_repo?: string | null
          success_rate?: number | null
          total_runs?: number | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          author?: string
          confidence?: number | null
          created_at?: string | null
          department?: string | null
          department_confidence?: number | null
          department_source?: string | null
          id?: string
          install_count?: number | null
          is_meta_collection?: boolean
          is_public?: boolean | null
          is_verified?: boolean
          name?: string
          slug?: string
          source_repo?: string | null
          success_rate?: number | null
          total_runs?: number | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      skill_reviews: {
        Row: {
          agent_id: string | null
          comment: string | null
          created_at: string | null
          id: string
          rating: number | null
          reviewer_id: string | null
          skill_id: string | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          comment?: string | null
          created_at?: string | null
          id?: string
          rating?: number | null
          reviewer_id?: string | null
          skill_id?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          comment?: string | null
          created_at?: string | null
          id?: string
          rating?: number | null
          reviewer_id?: string | null
          skill_id?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      slack_agent_notifications: {
        Row: {
          agent_id: string | null
          channel_id: string | null
          channel_name: string | null
          created_at: string | null
          enabled: boolean
          id: string
          notify_on: string
          template: string | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          channel_id?: string | null
          channel_name?: string | null
          created_at?: string | null
          enabled?: boolean
          id?: string
          notify_on?: string
          template?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          channel_id?: string | null
          channel_name?: string | null
          created_at?: string | null
          enabled?: boolean
          id?: string
          notify_on?: string
          template?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      slack_bot_bindings: {
        Row: {
          agent_id: string | null
          channel_overrides: NonNullable<Json>
          created_at: string | null
          default_agent_id: string | null
          enabled: boolean
          id: string
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          channel_overrides?: NonNullable<Json>
          created_at?: string | null
          default_agent_id?: string | null
          enabled?: boolean
          id?: string
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          channel_overrides?: NonNullable<Json>
          created_at?: string | null
          default_agent_id?: string | null
          enabled?: boolean
          id?: string
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      slack_channel_routes: {
        Row: {
          agent_id: string | null
          category: string | null
          category_label: string | null
          channel_id: string | null
          channel_name: string | null
          created_at: string | null
          created_by: string | null
          enabled: boolean
          id: string
          mention_users: string[]
          min_severity: string
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          category?: string | null
          category_label?: string | null
          channel_id?: string | null
          channel_name?: string | null
          created_at?: string | null
          created_by?: string | null
          enabled?: boolean
          id?: string
          mention_users?: string[]
          min_severity?: string
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          category?: string | null
          category_label?: string | null
          channel_id?: string | null
          channel_name?: string | null
          created_at?: string | null
          created_by?: string | null
          enabled?: boolean
          id?: string
          mention_users?: string[]
          min_severity?: string
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      slack_dispatch_dlq: {
        Row: {
          agent_id: string | null
          alert_id: string | null
          attempts: number
          created_at: string | null
          error: string | null
          id: string
          next_retry_at: string
          payload: Json | null
          resolved_at: string | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          alert_id?: string | null
          attempts?: number
          created_at?: string | null
          error?: string | null
          id?: string
          next_retry_at?: string
          payload?: Json | null
          resolved_at?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          alert_id?: string | null
          attempts?: number
          created_at?: string | null
          error?: string | null
          id?: string
          next_retry_at?: string
          payload?: Json | null
          resolved_at?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      slack_event_dedupe: {
        Row: {
          event_id: string
          event_type: string
          expires_at: string
          received_at: string
          team_id: string
        }
        ComputedFields: never
        Insert: {
          event_id: string
          event_type: string
          expires_at?: string
          received_at?: string
          team_id: string
        }
        Update: {
          event_id?: string
          event_type?: string
          expires_at?: string
          received_at?: string
          team_id?: string
        }
        Relationships: []
      }
      slack_rag_sources: {
        Row: {
          agent_id: string | null
          channel_id: string | null
          channel_name: string | null
          created_at: string | null
          enabled: boolean
          id: string
          last_sync_error: string | null
          last_sync_status: string | null
          last_synced_at: string | null
          message_count: number
          oldest_ts: string | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          channel_id?: string | null
          channel_name?: string | null
          created_at?: string | null
          enabled?: boolean
          id?: string
          last_sync_error?: string | null
          last_sync_status?: string | null
          last_synced_at?: string | null
          message_count?: number
          oldest_ts?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          channel_id?: string | null
          channel_name?: string | null
          created_at?: string | null
          enabled?: boolean
          id?: string
          last_sync_error?: string | null
          last_sync_status?: string | null
          last_synced_at?: string | null
          message_count?: number
          oldest_ts?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      slack_user_cache: {
        Row: {
          agent_id: string | null
          cached_at: string
          created_at: string | null
          display_name: string | null
          email: string | null
          expires_at: string
          id: string
          is_bot: boolean
          real_name: string | null
          slack_user_id: string | null
          team_id: string | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          cached_at?: string
          created_at?: string | null
          display_name?: string | null
          email?: string | null
          expires_at?: string
          id?: string
          is_bot?: boolean
          real_name?: string | null
          slack_user_id?: string | null
          team_id?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          cached_at?: string
          created_at?: string | null
          display_name?: string | null
          email?: string | null
          expires_at?: string
          id?: string
          is_bot?: boolean
          real_name?: string | null
          slack_user_id?: string | null
          team_id?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      slack_workspace_config: {
        Row: {
          agent_id: string | null
          bot_display_name: string | null
          bot_user_id: string | null
          created_at: string | null
          id: string
          installed_at: string
          installed_by: string | null
          is_active: boolean
          last_verified_at: string | null
          metadata: NonNullable<Json>
          slack_team_id: string | null
          slack_team_name: string | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          bot_display_name?: string | null
          bot_user_id?: string | null
          created_at?: string | null
          id?: string
          installed_at?: string
          installed_by?: string | null
          is_active?: boolean
          last_verified_at?: string | null
          metadata?: NonNullable<Json>
          slack_team_id?: string | null
          slack_team_name?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          bot_display_name?: string | null
          bot_user_id?: string | null
          created_at?: string | null
          id?: string
          installed_at?: string
          installed_by?: string | null
          is_active?: boolean
          last_verified_at?: string | null
          metadata?: NonNullable<Json>
          slack_team_id?: string | null
          slack_team_name?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      spans: {
        Row: {
          agent_id: string | null
          attributes: NonNullable<Json>
          created_at: string | null
          duration_ms: number | null
          end_time: string | null
          events: NonNullable<Json>
          id: string
          kind: string | null
          name: string | null
          parent_span_id: string | null
          span_id: string | null
          start_time: string | null
          status: string | null
          status_message: string | null
          trace_id: string | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          attributes?: NonNullable<Json>
          created_at?: string | null
          duration_ms?: number | null
          end_time?: string | null
          events?: NonNullable<Json>
          id?: string
          kind?: string | null
          name?: string | null
          parent_span_id?: string | null
          span_id?: string | null
          start_time?: string | null
          status?: string | null
          status_message?: string | null
          trace_id?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          attributes?: NonNullable<Json>
          created_at?: string | null
          duration_ms?: number | null
          end_time?: string | null
          events?: NonNullable<Json>
          id?: string
          kind?: string | null
          name?: string | null
          parent_span_id?: string | null
          span_id?: string | null
          start_time?: string | null
          status?: string | null
          status_message?: string | null
          trace_id?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      synthetic_checks: {
        Row: {
          agent_id: string | null
          consecutive_failures: number
          created_at: string | null
          created_by: string | null
          enabled: boolean
          expected_status_max_ms: number
          id: string
          interval_minutes: number
          last_run_at: string | null
          name: string | null
          target: string | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          consecutive_failures?: number
          created_at?: string | null
          created_by?: string | null
          enabled?: boolean
          expected_status_max_ms?: number
          id?: string
          interval_minutes?: number
          last_run_at?: string | null
          name?: string | null
          target?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          consecutive_failures?: number
          created_at?: string | null
          created_by?: string | null
          enabled?: boolean
          expected_status_max_ms?: number
          id?: string
          interval_minutes?: number
          last_run_at?: string | null
          name?: string | null
          target?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      synthetic_results: {
        Row: {
          agent_id: string | null
          check_id: string | null
          created_at: string | null
          error_message: string | null
          id: string
          latency_ms: number | null
          ran_at: string
          status_code: number | null
          success: boolean | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          check_id?: string | null
          created_at?: string | null
          error_message?: string | null
          id?: string
          latency_ms?: number | null
          ran_at?: string
          status_code?: number | null
          success?: boolean | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          check_id?: string | null
          created_at?: string | null
          error_message?: string | null
          id?: string
          latency_ms?: number | null
          ran_at?: string
          status_code?: number | null
          success?: boolean | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "synthetic_results_check_id_fkey"
            columns: ["check_id"]
            isOneToOne: false
            referencedRelation: "synthetic_checks"
            referencedColumns: ["id"]
          },
        ]
      }
      task_queues: {
        Row: {
          agent_id: string | null
          avg_processing_ms: number | null
          created_at: string | null
          current_size: number | null
          dead_letter_queue_id: string | null
          default_max_retries: number | null
          default_timeout_ms: number | null
          description: string | null
          failed_count: number | null
          id: string
          is_paused: boolean | null
          max_concurrency: number | null
          max_size: number | null
          name: string | null
          processed_count: number | null
          rate_limit_per_second: number | null
          strategy: string | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          avg_processing_ms?: number | null
          created_at?: string | null
          current_size?: number | null
          dead_letter_queue_id?: string | null
          default_max_retries?: number | null
          default_timeout_ms?: number | null
          description?: string | null
          failed_count?: number | null
          id?: string
          is_paused?: boolean | null
          max_concurrency?: number | null
          max_size?: number | null
          name?: string | null
          processed_count?: number | null
          rate_limit_per_second?: number | null
          strategy?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          avg_processing_ms?: number | null
          created_at?: string | null
          current_size?: number | null
          dead_letter_queue_id?: string | null
          default_max_retries?: number | null
          default_timeout_ms?: number | null
          description?: string | null
          failed_count?: number | null
          id?: string
          is_paused?: boolean | null
          max_concurrency?: number | null
          max_size?: number | null
          name?: string | null
          processed_count?: number | null
          rate_limit_per_second?: number | null
          strategy?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      template_skill_links: {
        Row: {
          agent_id: string | null
          created_at: string | null
          created_by: string | null
          deleted_at: string | null
          deleted_by: string | null
          department_match: boolean
          id: string
          is_strong_match: boolean
          matched_keywords: string[]
          origin: string
          reason: string
          score: number
          skill_id: string | null
          template_id: string | null
          updated_at: string | null
          updated_by: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          created_at?: string | null
          created_by?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          department_match?: boolean
          id?: string
          is_strong_match?: boolean
          matched_keywords?: string[]
          origin?: string
          reason?: string
          score?: number
          skill_id?: string | null
          template_id?: string | null
          updated_at?: string | null
          updated_by?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          created_at?: string | null
          created_by?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          department_match?: boolean
          id?: string
          is_strong_match?: boolean
          matched_keywords?: string[]
          origin?: string
          reason?: string
          score?: number
          skill_id?: string | null
          template_id?: string | null
          updated_at?: string | null
          updated_by?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "template_skill_links_skill_id_fkey"
            columns: ["skill_id"]
            isOneToOne: false
            referencedRelation: "skill_registry"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "template_skill_links_skill_id_fkey"
            columns: ["skill_id"]
            isOneToOne: false
            referencedRelation: "skill_registry_safe"
            referencedColumns: ["id"]
          },
        ]
      }
      test_cases: {
        Row: {
          agent_id: string | null
          created_at: string | null
          dataset_id: string | null
          expected_output: string | null
          id: string
          input: string | null
          metadata: Json | null
          tags: string[] | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          created_at?: string | null
          dataset_id?: string | null
          expected_output?: string | null
          id?: string
          input?: string | null
          metadata?: Json | null
          tags?: string[] | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          created_at?: string | null
          dataset_id?: string | null
          expected_output?: string | null
          id?: string
          input?: string | null
          metadata?: Json | null
          tags?: string[] | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "test_cases_dataset_id_fkey"
            columns: ["dataset_id"]
            isOneToOne: false
            referencedRelation: "evaluation_datasets"
            referencedColumns: ["id"]
          },
        ]
      }
      tool_integrations: {
        Row: {
          agent_id: string | null
          config: Json | null
          created_at: string | null
          description: string | null
          id: string
          is_enabled: boolean | null
          name: string | null
          type: string
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          config?: Json | null
          created_at?: string | null
          description?: string | null
          id?: string
          is_enabled?: boolean | null
          name?: string | null
          type?: string
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          config?: Json | null
          created_at?: string | null
          description?: string | null
          id?: string
          is_enabled?: boolean | null
          name?: string | null
          type?: string
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      tool_policies: {
        Row: {
          agent_id: string | null
          config: Json | null
          created_at: string | null
          environment: string | null
          id: string
          is_allowed: boolean | null
          max_calls_per_run: number | null
          requires_approval: boolean | null
          tool_integration_id: string | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          config?: Json | null
          created_at?: string | null
          environment?: string | null
          id?: string
          is_allowed?: boolean | null
          max_calls_per_run?: number | null
          requires_approval?: boolean | null
          tool_integration_id?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          config?: Json | null
          created_at?: string | null
          environment?: string | null
          id?: string
          is_allowed?: boolean | null
          max_calls_per_run?: number | null
          requires_approval?: boolean | null
          tool_integration_id?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "tool_policies_tool_integration_id_fkey"
            columns: ["tool_integration_id"]
            isOneToOne: false
            referencedRelation: "tool_integrations"
            referencedColumns: ["id"]
          },
        ]
      }
      trace_events: {
        Row: {
          created_at: string | null
          data: Json | null
          event_type: string
          id: string
          session_trace_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          data?: Json | null
          event_type: string
          id?: string
          session_trace_id?: string | null
        }
        Update: {
          created_at?: string | null
          data?: Json | null
          event_type?: string
          id?: string
          session_trace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "trace_events_session_trace_id_fkey"
            columns: ["session_trace_id"]
            isOneToOne: false
            referencedRelation: "session_traces"
            referencedColumns: ["id"]
          },
        ]
      }
      trace_events_v2: {
        Row: {
          agent_id: string | null
          created_at: string
          data: Json | null
          duration_ms: number | null
          event_type: string
          id: string
          status: string | null
          trace_id: string
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          created_at?: string
          data?: Json | null
          duration_ms?: number | null
          event_type: string
          id?: string
          status?: string | null
          trace_id: string
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          created_at?: string
          data?: Json | null
          duration_ms?: number | null
          event_type?: string
          id?: string
          status?: string | null
          trace_id?: string
          workspace_id?: string | null
        }
        Relationships: []
      }
      trace_events_v2_2026_09: {
        Row: {
          agent_id: string | null
          created_at: string
          data: Json | null
          duration_ms: number | null
          event_type: string
          id: string
          status: string | null
          trace_id: string
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          created_at?: string
          data?: Json | null
          duration_ms?: number | null
          event_type: string
          id?: string
          status?: string | null
          trace_id: string
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          created_at?: string
          data?: Json | null
          duration_ms?: number | null
          event_type?: string
          id?: string
          status?: string | null
          trace_id?: string
          workspace_id?: string | null
        }
        Relationships: []
      }
      trace_events_v2_2026_10: {
        Row: {
          agent_id: string | null
          created_at: string
          data: Json | null
          duration_ms: number | null
          event_type: string
          id: string
          status: string | null
          trace_id: string
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          created_at?: string
          data?: Json | null
          duration_ms?: number | null
          event_type: string
          id?: string
          status?: string | null
          trace_id: string
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          created_at?: string
          data?: Json | null
          duration_ms?: number | null
          event_type?: string
          id?: string
          status?: string | null
          trace_id?: string
          workspace_id?: string | null
        }
        Relationships: []
      }
      trace_events_v2_2026_11: {
        Row: {
          agent_id: string | null
          created_at: string
          data: Json | null
          duration_ms: number | null
          event_type: string
          id: string
          status: string | null
          trace_id: string
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          created_at?: string
          data?: Json | null
          duration_ms?: number | null
          event_type: string
          id?: string
          status?: string | null
          trace_id: string
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          created_at?: string
          data?: Json | null
          duration_ms?: number | null
          event_type?: string
          id?: string
          status?: string | null
          trace_id?: string
          workspace_id?: string | null
        }
        Relationships: []
      }
      trace_events_v2_2026_12: {
        Row: {
          agent_id: string | null
          created_at: string
          data: Json | null
          duration_ms: number | null
          event_type: string
          id: string
          status: string | null
          trace_id: string
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          created_at?: string
          data?: Json | null
          duration_ms?: number | null
          event_type: string
          id?: string
          status?: string | null
          trace_id: string
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          created_at?: string
          data?: Json | null
          duration_ms?: number | null
          event_type?: string
          id?: string
          status?: string | null
          trace_id?: string
          workspace_id?: string | null
        }
        Relationships: []
      }
      trace_events_v2_2027_01: {
        Row: {
          agent_id: string | null
          created_at: string
          data: Json | null
          duration_ms: number | null
          event_type: string
          id: string
          status: string | null
          trace_id: string
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          created_at?: string
          data?: Json | null
          duration_ms?: number | null
          event_type: string
          id?: string
          status?: string | null
          trace_id: string
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          created_at?: string
          data?: Json | null
          duration_ms?: number | null
          event_type?: string
          id?: string
          status?: string | null
          trace_id?: string
          workspace_id?: string | null
        }
        Relationships: []
      }
      trace_events_v2_2027_02: {
        Row: {
          agent_id: string | null
          created_at: string
          data: Json | null
          duration_ms: number | null
          event_type: string
          id: string
          status: string | null
          trace_id: string
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          created_at?: string
          data?: Json | null
          duration_ms?: number | null
          event_type: string
          id?: string
          status?: string | null
          trace_id: string
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          created_at?: string
          data?: Json | null
          duration_ms?: number | null
          event_type?: string
          id?: string
          status?: string | null
          trace_id?: string
          workspace_id?: string | null
        }
        Relationships: []
      }
      trace_events_v2_2027_03: {
        Row: {
          agent_id: string | null
          created_at: string
          data: Json | null
          duration_ms: number | null
          event_type: string
          id: string
          status: string | null
          trace_id: string
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          created_at?: string
          data?: Json | null
          duration_ms?: number | null
          event_type: string
          id?: string
          status?: string | null
          trace_id: string
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          created_at?: string
          data?: Json | null
          duration_ms?: number | null
          event_type?: string
          id?: string
          status?: string | null
          trace_id?: string
          workspace_id?: string | null
        }
        Relationships: []
      }
      trace_events_v2_2027_04: {
        Row: {
          agent_id: string | null
          created_at: string
          data: Json | null
          duration_ms: number | null
          event_type: string
          id: string
          status: string | null
          trace_id: string
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          created_at?: string
          data?: Json | null
          duration_ms?: number | null
          event_type: string
          id?: string
          status?: string | null
          trace_id: string
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          created_at?: string
          data?: Json | null
          duration_ms?: number | null
          event_type?: string
          id?: string
          status?: string | null
          trace_id?: string
          workspace_id?: string | null
        }
        Relationships: []
      }
      trace_events_v2_2027_05: {
        Row: {
          agent_id: string | null
          created_at: string
          data: Json | null
          duration_ms: number | null
          event_type: string
          id: string
          status: string | null
          trace_id: string
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          created_at?: string
          data?: Json | null
          duration_ms?: number | null
          event_type: string
          id?: string
          status?: string | null
          trace_id: string
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          created_at?: string
          data?: Json | null
          duration_ms?: number | null
          event_type?: string
          id?: string
          status?: string | null
          trace_id?: string
          workspace_id?: string | null
        }
        Relationships: []
      }
      trace_events_v2_2027_06: {
        Row: {
          agent_id: string | null
          created_at: string
          data: Json | null
          duration_ms: number | null
          event_type: string
          id: string
          status: string | null
          trace_id: string
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          created_at?: string
          data?: Json | null
          duration_ms?: number | null
          event_type: string
          id?: string
          status?: string | null
          trace_id: string
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          created_at?: string
          data?: Json | null
          duration_ms?: number | null
          event_type?: string
          id?: string
          status?: string | null
          trace_id?: string
          workspace_id?: string | null
        }
        Relationships: []
      }
      trace_events_v2_2027_07: {
        Row: {
          agent_id: string | null
          created_at: string
          data: Json | null
          duration_ms: number | null
          event_type: string
          id: string
          status: string | null
          trace_id: string
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          created_at?: string
          data?: Json | null
          duration_ms?: number | null
          event_type: string
          id?: string
          status?: string | null
          trace_id: string
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          created_at?: string
          data?: Json | null
          duration_ms?: number | null
          event_type?: string
          id?: string
          status?: string | null
          trace_id?: string
          workspace_id?: string | null
        }
        Relationships: []
      }
      trace_events_v2_2027_08: {
        Row: {
          agent_id: string | null
          created_at: string
          data: Json | null
          duration_ms: number | null
          event_type: string
          id: string
          status: string | null
          trace_id: string
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          created_at?: string
          data?: Json | null
          duration_ms?: number | null
          event_type: string
          id?: string
          status?: string | null
          trace_id: string
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          created_at?: string
          data?: Json | null
          duration_ms?: number | null
          event_type?: string
          id?: string
          status?: string | null
          trace_id?: string
          workspace_id?: string | null
        }
        Relationships: []
      }
      trace_events_v2_2027_09: {
        Row: {
          agent_id: string | null
          created_at: string
          data: Json | null
          duration_ms: number | null
          event_type: string
          id: string
          status: string | null
          trace_id: string
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          created_at?: string
          data?: Json | null
          duration_ms?: number | null
          event_type: string
          id?: string
          status?: string | null
          trace_id: string
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          created_at?: string
          data?: Json | null
          duration_ms?: number | null
          event_type?: string
          id?: string
          status?: string | null
          trace_id?: string
          workspace_id?: string | null
        }
        Relationships: []
      }
      trace_events_v2_2027_10: {
        Row: {
          agent_id: string | null
          created_at: string
          data: Json | null
          duration_ms: number | null
          event_type: string
          id: string
          status: string | null
          trace_id: string
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          created_at?: string
          data?: Json | null
          duration_ms?: number | null
          event_type: string
          id?: string
          status?: string | null
          trace_id: string
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          created_at?: string
          data?: Json | null
          duration_ms?: number | null
          event_type?: string
          id?: string
          status?: string | null
          trace_id?: string
          workspace_id?: string | null
        }
        Relationships: []
      }
      trace_events_v2_2027_11: {
        Row: {
          agent_id: string | null
          created_at: string
          data: Json | null
          duration_ms: number | null
          event_type: string
          id: string
          status: string | null
          trace_id: string
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          created_at?: string
          data?: Json | null
          duration_ms?: number | null
          event_type: string
          id?: string
          status?: string | null
          trace_id: string
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          created_at?: string
          data?: Json | null
          duration_ms?: number | null
          event_type?: string
          id?: string
          status?: string | null
          trace_id?: string
          workspace_id?: string | null
        }
        Relationships: []
      }
      trace_events_v2_2027_12: {
        Row: {
          agent_id: string | null
          created_at: string
          data: Json | null
          duration_ms: number | null
          event_type: string
          id: string
          status: string | null
          trace_id: string
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          created_at?: string
          data?: Json | null
          duration_ms?: number | null
          event_type: string
          id?: string
          status?: string | null
          trace_id: string
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          created_at?: string
          data?: Json | null
          duration_ms?: number | null
          event_type?: string
          id?: string
          status?: string | null
          trace_id?: string
          workspace_id?: string | null
        }
        Relationships: []
      }
      traces: {
        Row: {
          agent_id: string | null
          created_at: string | null
          end_time: string | null
          id: string
          root_name: string | null
          session_id: string | null
          source: string | null
          span_count: number
          start_time: string | null
          status: string
          trace_id: string | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workflow_id: string | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          created_at?: string | null
          end_time?: string | null
          id?: string
          root_name?: string | null
          session_id?: string | null
          source?: string | null
          span_count?: number
          start_time?: string | null
          status?: string
          trace_id?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workflow_id?: string | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          created_at?: string | null
          end_time?: string | null
          id?: string
          root_name?: string | null
          session_id?: string | null
          source?: string | null
          span_count?: number
          start_time?: string | null
          status?: string
          trace_id?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workflow_id?: string | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      usage_records: {
        Row: {
          agent_id: string | null
          cost_usd: number | null
          created_at: string | null
          id: string
          metadata: Json | null
          record_type: string
          tokens: number | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          cost_usd?: number | null
          created_at?: string | null
          id?: string
          metadata?: Json | null
          record_type?: string
          tokens?: number | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          cost_usd?: number | null
          created_at?: string | null
          id?: string
          metadata?: Json | null
          record_type?: string
          tokens?: number | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      user_2fa: {
        Row: {
          backup_codes: string[] | null
          created_at: string | null
          enabled: boolean | null
          id: string
          last_verified_at: string | null
          secret: string | null
          updated_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          backup_codes?: string[] | null
          created_at?: string | null
          enabled?: boolean | null
          id?: string
          last_verified_at?: string | null
          secret?: string | null
          updated_at?: string | null
          user_id: string
        }
        Update: {
          backup_codes?: string[] | null
          created_at?: string | null
          enabled?: boolean | null
          id?: string
          last_verified_at?: string | null
          secret?: string | null
          updated_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      user_filter_preferences: {
        Row: {
          created_at: string | null
          filters: NonNullable<Json>
          id: string
          scope: string
          updated_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          filters?: NonNullable<Json>
          id?: string
          scope: string
          updated_at?: string | null
          user_id: string
        }
        Update: {
          created_at?: string | null
          filters?: NonNullable<Json>
          id?: string
          scope?: string
          updated_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      user_filter_preferences_old: {
        Row: {
          agent_id: string | null
          created_at: string | null
          id: string
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          created_at?: string | null
          id?: string
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          created_at?: string | null
          id?: string
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      user_research_configs: {
        Row: {
          agent_id: string | null
          config: Json | null
          created_at: string | null
          id: string
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          config?: Json | null
          created_at?: string | null
          id?: string
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          config?: Json | null
          created_at?: string | null
          id?: string
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          agent_id: string | null
          assigned_by: string | null
          created_at: string | null
          id: string
          role: string | null
          role_key: string
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          assigned_by?: string | null
          created_at?: string | null
          id?: string
          role?: string | null
          role_key?: string
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          assigned_by?: string | null
          created_at?: string | null
          id?: string
          role?: string | null
          role_key?: string
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "user_roles_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      vector_indexes: {
        Row: {
          agent_id: string | null
          config: Json | null
          created_at: string | null
          dimensions: number | null
          id: string
          knowledge_base_id: string | null
          model: string | null
          provider: string | null
          status: string | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          config?: Json | null
          created_at?: string | null
          dimensions?: number | null
          id?: string
          knowledge_base_id?: string | null
          model?: string | null
          provider?: string | null
          status?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          config?: Json | null
          created_at?: string | null
          dimensions?: number | null
          id?: string
          knowledge_base_id?: string | null
          model?: string | null
          provider?: string | null
          status?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "vector_indexes_knowledge_base_id_fkey"
            columns: ["knowledge_base_id"]
            isOneToOne: false
            referencedRelation: "knowledge_bases"
            referencedColumns: ["id"]
          },
        ]
      }
      vendor_assessments: {
        Row: {
          agent_id: string | null
          assessed_at: string
          assessed_by: string | null
          compliance_score: number | null
          created_at: string | null
          findings: string[]
          id: string
          next_review_due: string | null
          operational_score: number | null
          recommendations: string | null
          risk_score: number | null
          security_score: number | null
          updated_at: string | null
          user_id: string | null
          vendor_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          assessed_at?: string
          assessed_by?: string | null
          compliance_score?: number | null
          created_at?: string | null
          findings?: string[]
          id?: string
          next_review_due?: string | null
          operational_score?: number | null
          recommendations?: string | null
          risk_score?: never
          security_score?: number | null
          updated_at?: string | null
          user_id?: string | null
          vendor_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          assessed_at?: string
          assessed_by?: string | null
          compliance_score?: number | null
          created_at?: string | null
          findings?: string[]
          id?: string
          next_review_due?: string | null
          operational_score?: number | null
          recommendations?: string | null
          risk_score?: never
          security_score?: number | null
          updated_at?: string | null
          user_id?: string | null
          vendor_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "vendor_assessments_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      vendor_documents: {
        Row: {
          agent_id: string | null
          created_at: string | null
          doc_type: string | null
          file_url: string | null
          id: string
          notes: string | null
          title: string | null
          updated_at: string | null
          uploaded_at: string
          uploaded_by: string | null
          user_id: string | null
          valid_until: string | null
          vendor_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          created_at?: string | null
          doc_type?: string | null
          file_url?: string | null
          id?: string
          notes?: string | null
          title?: string | null
          updated_at?: string | null
          uploaded_at?: string
          uploaded_by?: string | null
          user_id?: string | null
          valid_until?: string | null
          vendor_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          created_at?: string | null
          doc_type?: string | null
          file_url?: string | null
          id?: string
          notes?: string | null
          title?: string | null
          updated_at?: string | null
          uploaded_at?: string
          uploaded_by?: string | null
          user_id?: string | null
          valid_until?: string | null
          vendor_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "vendor_documents_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      vendors: {
        Row: {
          category: string | null
          contact_email: string | null
          contact_phone: string | null
          contract_end: string | null
          contract_start: string | null
          country: string | null
          created_at: string | null
          created_by: string | null
          criticality: string | null
          data_access_level: string | null
          data_classification: string
          dpa_expires_at: string | null
          dpa_signed: boolean
          dpa_signed_at: string | null
          has_dpa: boolean | null
          has_iso27001: boolean | null
          has_soc2: boolean | null
          id: string
          iso27001_valid_until: string | null
          last_review_at: string | null
          legal_name: string | null
          metadata: Json | null
          name: string
          next_review_at: string | null
          next_review_due: string | null
          notes: string | null
          offboarded_at: string | null
          onboarded_at: string
          owner_id: string | null
          risk_score: number | null
          services_provided: string | null
          soc2_valid_until: string | null
          status: string | null
          tax_id: string | null
          updated_at: string | null
          vendor_type: string | null
          website: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          contact_email?: string | null
          contact_phone?: string | null
          contract_end?: string | null
          contract_start?: string | null
          country?: string | null
          created_at?: string | null
          created_by?: string | null
          criticality?: string | null
          data_access_level?: string | null
          data_classification?: string
          dpa_expires_at?: string | null
          dpa_signed?: boolean
          dpa_signed_at?: string | null
          has_dpa?: boolean | null
          has_iso27001?: boolean | null
          has_soc2?: boolean | null
          id?: string
          iso27001_valid_until?: string | null
          last_review_at?: string | null
          legal_name?: string | null
          metadata?: Json | null
          name: string
          next_review_at?: string | null
          next_review_due?: string | null
          notes?: string | null
          offboarded_at?: string | null
          onboarded_at?: string
          owner_id?: string | null
          risk_score?: number | null
          services_provided?: string | null
          soc2_valid_until?: string | null
          status?: string | null
          tax_id?: string | null
          updated_at?: string | null
          vendor_type?: string | null
          website?: string | null
          workspace_id: string
        }
        Update: {
          category?: string | null
          contact_email?: string | null
          contact_phone?: string | null
          contract_end?: string | null
          contract_start?: string | null
          country?: string | null
          created_at?: string | null
          created_by?: string | null
          criticality?: string | null
          data_access_level?: string | null
          data_classification?: string
          dpa_expires_at?: string | null
          dpa_signed?: boolean
          dpa_signed_at?: string | null
          has_dpa?: boolean | null
          has_iso27001?: boolean | null
          has_soc2?: boolean | null
          id?: string
          iso27001_valid_until?: string | null
          last_review_at?: string | null
          legal_name?: string | null
          metadata?: Json | null
          name?: string
          next_review_at?: string | null
          next_review_due?: string | null
          notes?: string | null
          offboarded_at?: string | null
          onboarded_at?: string
          owner_id?: string | null
          risk_score?: number | null
          services_provided?: string | null
          soc2_valid_until?: string | null
          status?: string | null
          tax_id?: string | null
          updated_at?: string | null
          vendor_type?: string | null
          website?: string | null
          workspace_id?: string
        }
        Relationships: []
      }
      voice_sessions: {
        Row: {
          agent_id: string | null
          audio_in_seconds: number
          audio_out_seconds: number
          cost_cents: number
          created_at: string | null
          duration_ms: number
          ended_at: string | null
          id: string
          metadata: NonNullable<Json>
          started_at: string
          status: string
          transcript: NonNullable<Json>
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          audio_in_seconds?: number
          audio_out_seconds?: number
          cost_cents?: number
          created_at?: string | null
          duration_ms?: number
          ended_at?: string | null
          id?: string
          metadata?: NonNullable<Json>
          started_at?: string
          status?: string
          transcript?: NonNullable<Json>
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          audio_in_seconds?: number
          audio_out_seconds?: number
          cost_cents?: number
          created_at?: string | null
          duration_ms?: number
          ended_at?: string | null
          id?: string
          metadata?: NonNullable<Json>
          started_at?: string
          status?: string
          transcript?: NonNullable<Json>
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      vulnerability_findings: {
        Row: {
          acknowledged_by: string | null
          agent_id: string | null
          component_id: string | null
          created_at: string | null
          cve_id: string | null
          cvss_score: number | null
          description: string | null
          discovered_at: string | null
          fixed_version: string | null
          id: string
          metadata: Json | null
          notes: string | null
          package_name: string | null
          package_version: string | null
          reference_url: string | null
          resolved_at: string | null
          resolved_by: string | null
          sbom_id: string | null
          severity: string | null
          sla_deadline: string | null
          snapshot_id: string | null
          status: string | null
          summary: string | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          acknowledged_by?: string | null
          agent_id?: string | null
          component_id?: string | null
          created_at?: string | null
          cve_id?: string | null
          cvss_score?: number | null
          description?: string | null
          discovered_at?: string | null
          fixed_version?: string | null
          id?: string
          metadata?: Json | null
          notes?: string | null
          package_name?: string | null
          package_version?: string | null
          reference_url?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          sbom_id?: string | null
          severity?: string | null
          sla_deadline?: string | null
          snapshot_id?: string | null
          status?: string | null
          summary?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          acknowledged_by?: string | null
          agent_id?: string | null
          component_id?: string | null
          created_at?: string | null
          cve_id?: string | null
          cvss_score?: number | null
          description?: string | null
          discovered_at?: string | null
          fixed_version?: string | null
          id?: string
          metadata?: Json | null
          notes?: string | null
          package_name?: string | null
          package_version?: string | null
          reference_url?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          sbom_id?: string | null
          severity?: string | null
          sla_deadline?: string | null
          snapshot_id?: string | null
          status?: string | null
          summary?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "vulnerability_findings_component_id_fkey"
            columns: ["component_id"]
            isOneToOne: false
            referencedRelation: "sbom_components"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vulnerability_findings_snapshot_id_fkey"
            columns: ["snapshot_id"]
            isOneToOne: false
            referencedRelation: "sbom_snapshots"
            referencedColumns: ["id"]
          },
        ]
      }
      webhook_delivery_logs: {
        Row: {
          agent_id: string | null
          attempts: number
          created_at: string | null
          delivered_at: string | null
          duration_ms: number | null
          error_message: string | null
          event: string | null
          id: string
          payload: NonNullable<Json>
          response_body: string | null
          status: string | null
          status_code: number | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          webhook_endpoint_id: string | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          attempts?: number
          created_at?: string | null
          delivered_at?: string | null
          duration_ms?: number | null
          error_message?: string | null
          event?: string | null
          id?: string
          payload?: NonNullable<Json>
          response_body?: string | null
          status?: string | null
          status_code?: number | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          webhook_endpoint_id?: string | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          attempts?: number
          created_at?: string | null
          delivered_at?: string | null
          duration_ms?: number | null
          error_message?: string | null
          event?: string | null
          id?: string
          payload?: NonNullable<Json>
          response_body?: string | null
          status?: string | null
          status_code?: number | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          webhook_endpoint_id?: string | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "webhook_delivery_logs_webhook_endpoint_id_fkey"
            columns: ["webhook_endpoint_id"]
            isOneToOne: false
            referencedRelation: "webhook_endpoints"
            referencedColumns: ["id"]
          },
        ]
      }
      webhook_endpoints: {
        Row: {
          auth_config: Json | null
          auth_type: string | null
          created_at: string | null
          created_by: string | null
          description: string | null
          headers_filter: Json | null
          id: string
          ip_whitelist: string[] | null
          is_public: boolean | null
          last_triggered_at: string | null
          methods: string[] | null
          name: string
          path: string
          rate_limit_per_minute: number | null
          request_count: number | null
          secret: string
          status: string | null
          target_config: Json | null
          target_id: string
          target_type: string
          transform_script: string | null
          updated_at: string | null
          user_id: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          auth_config?: Json | null
          auth_type?: string | null
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          headers_filter?: Json | null
          id?: string
          ip_whitelist?: string[] | null
          is_public?: boolean | null
          last_triggered_at?: string | null
          methods?: string[] | null
          name: string
          path: string
          rate_limit_per_minute?: number | null
          request_count?: number | null
          secret?: string
          status?: string | null
          target_config?: Json | null
          target_id?: string
          target_type?: string
          transform_script?: string | null
          updated_at?: string | null
          user_id?: string | null
          workspace_id: string
        }
        Update: {
          auth_config?: Json | null
          auth_type?: string | null
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          headers_filter?: Json | null
          id?: string
          ip_whitelist?: string[] | null
          is_public?: boolean | null
          last_triggered_at?: string | null
          methods?: string[] | null
          name?: string
          path?: string
          rate_limit_per_minute?: number | null
          request_count?: number | null
          secret?: string
          status?: string | null
          target_config?: Json | null
          target_id?: string
          target_type?: string
          transform_script?: string | null
          updated_at?: string | null
          user_id?: string | null
          workspace_id?: string
        }
        Relationships: []
      }
      webhook_events: {
        Row: {
          body: Json | null
          created_at: string | null
          error: string | null
          external_event_id: string | null
          headers: Json | null
          id: string
          method: string
          processing_time_ms: number | null
          query_params: Json | null
          response_body: Json | null
          response_code: number | null
          source: string | null
          source_ip: string | null
          status: string | null
          webhook_id: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          body?: Json | null
          created_at?: string | null
          error?: string | null
          external_event_id?: string | null
          headers?: Json | null
          id?: string
          method: string
          processing_time_ms?: number | null
          query_params?: Json | null
          response_body?: Json | null
          response_code?: number | null
          source?: string | null
          source_ip?: string | null
          status?: string | null
          webhook_id?: string | null
          workspace_id: string
        }
        Update: {
          body?: Json | null
          created_at?: string | null
          error?: string | null
          external_event_id?: string | null
          headers?: Json | null
          id?: string
          method?: string
          processing_time_ms?: number | null
          query_params?: Json | null
          response_body?: Json | null
          response_code?: number | null
          source?: string | null
          source_ip?: string | null
          status?: string | null
          webhook_id?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "webhook_events_webhook_id_fkey"
            columns: ["webhook_id"]
            isOneToOne: false
            referencedRelation: "webhook_endpoints"
            referencedColumns: ["id"]
          },
        ]
      }
      whatsapp_webhook_events: {
        Row: {
          agent_id: string | null
          body_preview: string | null
          created_at: string
          event_type: string | null
          from_phone: string | null
          id: string
          message_id: string | null
          metadata: Json | null
          payload: Json | null
          processed_at: string | null
          provider: string
          raw_payload: Json | null
          received_at: string | null
          routed_agent_id: string | null
          routing_error: string | null
          routing_status: string
          signature_valid: boolean
          status: string | null
          to_phone: string | null
          trace_id: string | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          body_preview?: string | null
          created_at?: string
          event_type?: string | null
          from_phone?: string | null
          id?: string
          message_id?: string | null
          metadata?: Json | null
          payload?: Json | null
          processed_at?: string | null
          provider?: string
          raw_payload?: Json | null
          received_at?: string | null
          routed_agent_id?: string | null
          routing_error?: string | null
          routing_status?: string
          signature_valid?: boolean
          status?: string | null
          to_phone?: string | null
          trace_id?: string | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          body_preview?: string | null
          created_at?: string
          event_type?: string | null
          from_phone?: string | null
          id?: string
          message_id?: string | null
          metadata?: Json | null
          payload?: Json | null
          processed_at?: string | null
          provider?: string
          raw_payload?: Json | null
          received_at?: string | null
          routed_agent_id?: string | null
          routing_error?: string | null
          routing_status?: string
          signature_valid?: boolean
          status?: string | null
          to_phone?: string | null
          trace_id?: string | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_webhook_events_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "whatsapp_webhook_events_routed_agent_id_fkey"
            columns: ["routed_agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "whatsapp_webhook_events_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      workflow_checkpoints: {
        Row: {
          agent_id: string | null
          cost_usd: number | null
          created_at: string | null
          duration_ms: number | null
          error: string | null
          execution_id: string
          id: string
          node_id: string
          node_input: Json | null
          node_output: Json | null
          node_type: string
          state: NonNullable<Json>
          status: string
          step_index: number
          tokens_used: number | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          cost_usd?: number | null
          created_at?: string | null
          duration_ms?: number | null
          error?: string | null
          execution_id: string
          id?: string
          node_id: string
          node_input?: Json | null
          node_output?: Json | null
          node_type: string
          state?: NonNullable<Json>
          status?: string
          step_index?: number
          tokens_used?: number | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          cost_usd?: number | null
          created_at?: string | null
          duration_ms?: number | null
          error?: string | null
          execution_id?: string
          id?: string
          node_id?: string
          node_input?: Json | null
          node_output?: Json | null
          node_type?: string
          state?: NonNullable<Json>
          status?: string
          step_index?: number
          tokens_used?: number | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "workflow_checkpoints_execution_id_fkey"
            columns: ["execution_id"]
            isOneToOne: false
            referencedRelation: "workflow_executions"
            referencedColumns: ["id"]
          },
        ]
      }
      workflow_executions: {
        Row: {
          agent_id: string | null
          completed_at: string | null
          created_at: string | null
          duration_ms: number | null
          error: string | null
          finished_at: string | null
          id: string
          input: Json | null
          output: Json | null
          result: Json | null
          started_at: string | null
          status: string | null
          total_cost_usd: number | null
          total_duration_ms: number | null
          total_tokens: number | null
          triggered_by: string | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workflow_id: string | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          completed_at?: string | null
          created_at?: string | null
          duration_ms?: number | null
          error?: string | null
          finished_at?: string | null
          id?: string
          input?: Json | null
          output?: Json | null
          result?: Json | null
          started_at?: string | null
          status?: string | null
          total_cost_usd?: number | null
          total_duration_ms?: number | null
          total_tokens?: number | null
          triggered_by?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workflow_id?: string | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          completed_at?: string | null
          created_at?: string | null
          duration_ms?: number | null
          error?: string | null
          finished_at?: string | null
          id?: string
          input?: Json | null
          output?: Json | null
          result?: Json | null
          started_at?: string | null
          status?: string | null
          total_cost_usd?: number | null
          total_duration_ms?: number | null
          total_tokens?: number | null
          triggered_by?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workflow_id?: string | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      workflow_handoffs: {
        Row: {
          agent_id: string | null
          context: NonNullable<Json>
          created_at: string | null
          execution_id: string
          id: string
          reason: string | null
          source_agent_id: string | null
          source_node_id: string
          status: string
          target_agent_id: string | null
          target_node_id: string
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          context?: NonNullable<Json>
          created_at?: string | null
          execution_id: string
          id?: string
          reason?: string | null
          source_agent_id?: string | null
          source_node_id: string
          status?: string
          target_agent_id?: string | null
          target_node_id: string
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          context?: NonNullable<Json>
          created_at?: string | null
          execution_id?: string
          id?: string
          reason?: string | null
          source_agent_id?: string | null
          source_node_id?: string
          status?: string
          target_agent_id?: string | null
          target_node_id?: string
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "workflow_handoffs_execution_id_fkey"
            columns: ["execution_id"]
            isOneToOne: false
            referencedRelation: "workflow_executions"
            referencedColumns: ["id"]
          },
        ]
      }
      workflow_runs: {
        Row: {
          agent_id: string | null
          completed_at: string | null
          created_at: string | null
          current_step: number | null
          error: string | null
          id: string
          input: Json | null
          output: Json | null
          started_at: string | null
          status: string | null
          total_cost_usd: number | null
          total_steps: number | null
          total_tokens: number | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workflow_id: string | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          completed_at?: string | null
          created_at?: string | null
          current_step?: number | null
          error?: string | null
          id?: string
          input?: Json | null
          output?: Json | null
          started_at?: string | null
          status?: string | null
          total_cost_usd?: number | null
          total_steps?: number | null
          total_tokens?: number | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workflow_id?: string | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          completed_at?: string | null
          created_at?: string | null
          current_step?: number | null
          error?: string | null
          id?: string
          input?: Json | null
          output?: Json | null
          started_at?: string | null
          status?: string | null
          total_cost_usd?: number | null
          total_steps?: number | null
          total_tokens?: number | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workflow_id?: string | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "workflow_runs_workflow_id_fkey"
            columns: ["workflow_id"]
            isOneToOne: false
            referencedRelation: "workflows"
            referencedColumns: ["id"]
          },
        ]
      }
      workflow_step_runs: {
        Row: {
          agent_id: string | null
          completed_at: string | null
          cost_usd: number | null
          created_at: string | null
          error: string | null
          id: string
          input: Json | null
          latency_ms: number | null
          output: Json | null
          started_at: string | null
          status: string | null
          step_order: number
          tokens_used: number | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workflow_run_id: string | null
          workflow_step_id: string | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          completed_at?: string | null
          cost_usd?: number | null
          created_at?: string | null
          error?: string | null
          id?: string
          input?: Json | null
          latency_ms?: number | null
          output?: Json | null
          started_at?: string | null
          status?: string | null
          step_order: number
          tokens_used?: number | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workflow_run_id?: string | null
          workflow_step_id?: string | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          completed_at?: string | null
          cost_usd?: number | null
          created_at?: string | null
          error?: string | null
          id?: string
          input?: Json | null
          latency_ms?: number | null
          output?: Json | null
          started_at?: string | null
          status?: string | null
          step_order?: number
          tokens_used?: number | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workflow_run_id?: string | null
          workflow_step_id?: string | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "workflow_step_runs_workflow_run_id_fkey"
            columns: ["workflow_run_id"]
            isOneToOne: false
            referencedRelation: "workflow_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workflow_step_runs_workflow_step_id_fkey"
            columns: ["workflow_step_id"]
            isOneToOne: false
            referencedRelation: "workflow_steps"
            referencedColumns: ["id"]
          },
        ]
      }
      workflow_steps: {
        Row: {
          agent_id: string | null
          config: Json | null
          created_at: string | null
          id: string
          name: string | null
          role: string | null
          step_order: number
          updated_at: string | null
          user_id: string | null
          version: number | null
          workflow_id: string | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          config?: Json | null
          created_at?: string | null
          id?: string
          name?: string | null
          role?: string | null
          step_order?: number
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workflow_id?: string | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          config?: Json | null
          created_at?: string | null
          id?: string
          name?: string | null
          role?: string | null
          step_order?: number
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workflow_id?: string | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "workflow_steps_workflow_id_fkey"
            columns: ["workflow_id"]
            isOneToOne: false
            referencedRelation: "workflows"
            referencedColumns: ["id"]
          },
        ]
      }
      workflows: {
        Row: {
          agent_id: string | null
          config: Json | null
          created_at: string | null
          created_by: string | null
          description: string | null
          edges: Json | null
          id: string
          is_template: boolean | null
          last_run_at: string | null
          metadata: Json | null
          name: string
          nodes: Json | null
          run_count: number | null
          status: string | null
          template_category: string | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          config?: Json | null
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          edges?: Json | null
          id?: string
          is_template?: boolean | null
          last_run_at?: string | null
          metadata?: Json | null
          name?: string
          nodes?: Json | null
          run_count?: number | null
          status?: string | null
          template_category?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          config?: Json | null
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          edges?: Json | null
          id?: string
          is_template?: boolean | null
          last_run_at?: string | null
          metadata?: Json | null
          name?: string
          nodes?: Json | null
          run_count?: number | null
          status?: string | null
          template_category?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      workspace_budgets: {
        Row: {
          agent_id: string | null
          created_at: string | null
          created_by: string | null
          daily_limit_usd: number | null
          hard_stop: boolean
          id: string
          monthly_limit_usd: number | null
          notify_emails: string[]
          soft_threshold_pct: number
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          created_at?: string | null
          created_by?: string | null
          daily_limit_usd?: number | null
          hard_stop?: boolean
          id?: string
          monthly_limit_usd?: number | null
          notify_emails?: string[]
          soft_threshold_pct?: number
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          created_at?: string | null
          created_by?: string | null
          daily_limit_usd?: number | null
          hard_stop?: boolean
          id?: string
          monthly_limit_usd?: number | null
          notify_emails?: string[]
          soft_threshold_pct?: number
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      workspace_member_emails: {
        Row: {
          email: string
          member_id: string
          updated_at: string
          user_id: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          email: string
          member_id: string
          updated_at?: string
          user_id: string
          workspace_id: string
        }
        Update: {
          email?: string
          member_id?: string
          updated_at?: string
          user_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "workspace_member_emails_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: true
            referencedRelation: "workspace_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workspace_member_emails_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: true
            referencedRelation: "workspace_members_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workspace_member_emails_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: true
            referencedRelation: "workspace_members_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workspace_member_emails_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: true
            referencedRelation: "workspace_members_safe"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workspace_member_emails_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      workspace_members: {
        Row: {
          accepted_at: string | null
          agent_id: string | null
          created_at: string | null
          email: string | null
          id: string
          invited_at: string | null
          invited_by: string | null
          joined_at: string | null
          name: string | null
          role: string | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          agent_id?: string | null
          created_at?: string | null
          email?: string | null
          id?: string
          invited_at?: string | null
          invited_by?: string | null
          joined_at?: string | null
          name?: string | null
          role?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          accepted_at?: string | null
          agent_id?: string | null
          created_at?: string | null
          email?: string | null
          id?: string
          invited_at?: string | null
          invited_by?: string | null
          joined_at?: string | null
          name?: string | null
          role?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "workspace_members_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      workspace_secrets: {
        Row: {
          agent_id: string | null
          created_at: string | null
          encrypted_value: string | null
          id: string
          key_name: string
          key_value: string
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          created_at?: string | null
          encrypted_value?: string | null
          id?: string
          key_name: string
          key_value: string
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          created_at?: string | null
          encrypted_value?: string | null
          id?: string
          key_name?: string
          key_value?: string
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "workspace_secrets_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      workspace_data_residency: {
        Row: {
          applied: boolean
          applied_at: string | null
          byok_enabled: boolean
          created_at: string
          encryption_at_rest: boolean
          export_blocked: boolean
          primary_region: string
          updated_at: string
          updated_by: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          applied?: boolean
          applied_at?: string | null
          byok_enabled?: boolean
          created_at?: string
          encryption_at_rest?: boolean
          export_blocked?: boolean
          primary_region?: string
          updated_at?: string
          updated_by?: string | null
          workspace_id: string
        }
        Update: {
          applied?: boolean
          applied_at?: string | null
          byok_enabled?: boolean
          created_at?: string
          encryption_at_rest?: boolean
          export_blocked?: boolean
          primary_region?: string
          updated_at?: string
          updated_by?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "workspace_data_residency_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: true
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      workspace_sso_config: {
        Row: {
          certificate_secret_ref: string | null
          created_at: string
          enforced: boolean
          entity_id: string | null
          metadata_url: string | null
          provider: string
          scim_enabled: boolean
          updated_at: string
          updated_by: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          certificate_secret_ref?: string | null
          created_at?: string
          enforced?: boolean
          entity_id?: string | null
          metadata_url?: string | null
          provider?: string
          scim_enabled?: boolean
          updated_at?: string
          updated_by?: string | null
          workspace_id: string
        }
        Update: {
          certificate_secret_ref?: string | null
          created_at?: string
          enforced?: boolean
          entity_id?: string | null
          metadata_url?: string | null
          provider?: string
          scim_enabled?: boolean
          updated_at?: string
          updated_by?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "workspace_sso_config_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: true
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      workspace_sso_domains: {
        Row: {
          created_at: string
          created_by: string | null
          domain: string
          id: string
          verification_token: string
          verified: boolean
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          domain: string
          id?: string
          verification_token?: string
          verified?: boolean
          workspace_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          domain?: string
          id?: string
          verification_token?: string
          verified?: boolean
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "workspace_sso_domains_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      workspaces: {
        Row: {
          agent_id: string | null
          created_at: string | null
          description: string | null
          id: string
          is_active: boolean | null
          logo_url: string | null
          max_agents: number | null
          name: string
          owner_id: string | null
          plan: string | null
          settings: Json | null
          slug: string | null
          updated_at: string | null
          user_id: string | null
          version: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          created_at?: string | null
          description?: string | null
          id?: string
          is_active?: boolean | null
          logo_url?: string | null
          max_agents?: number | null
          name?: string
          owner_id?: string | null
          plan?: string | null
          settings?: Json | null
          slug?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          created_at?: string | null
          description?: string | null
          id?: string
          is_active?: boolean | null
          logo_url?: string | null
          max_agents?: number | null
          name?: string
          owner_id?: string | null
          plan?: string | null
          settings?: Json | null
          slug?: string | null
          updated_at?: string | null
          user_id?: string | null
          version?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
    }
    Views: {
      _audit_rls_automation: {
        Row: {
          cmd: string | null
          policyname: unknown
          schemaname: unknown
          tablename: unknown
        }
        ComputedFields: never
        Relationships: []
      }
      _audit_security_definer: {
        Row: {
          comment: string | null
          current_search_path: string | null
          function_name: unknown
          has_search_path: boolean | null
          needs_review: boolean | null
          schema: unknown
        }
        ComputedFields: never
        Relationships: []
      }
      agent_daily_metrics: {
        Row: {
          agent_id: string | null
          avg_latency_ms: number | null
          day: string | null
          errors: number | null
          executions: number | null
          p95_latency_ms: number | null
          total_cost_usd: number | null
          total_tokens: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      agent_memories_v: {
        Row: {
          id: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      agent_traces_v: {
        Row: {
          id: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      audit_log_safe: {
        Row: {
          action: string | null
          created_at: string | null
          id: string | null
          ip_address: unknown
          resource: string | null
          resource_id: string | null
          user_id: string | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          action?: string | null
          created_at?: string | null
          id?: string | null
          ip_address?: unknown
          resource?: string | null
          resource_id?: string | null
          user_id?: string | null
          workspace_id?: string | null
        }
        Update: {
          action?: string | null
          created_at?: string | null
          id?: string | null
          ip_address?: unknown
          resource?: string | null
          resource_id?: string | null
          user_id?: string | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      audit_log_v: {
        Row: {
          id: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      edge_function_slo: {
        Row: {
          function_name: string
          invocacoes: number
          falhas: number
          taxa_erro_pct: number | null
          p50_ms: number | null
          p95_ms: number | null
          p99_ms: number | null
          ultima_invocacao: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      forum_posts_public: {
        Row: {
          author_name: string | null
          body: string | null
          created_at: string | null
          id: string | null
          is_answer: boolean | null
          parent_post_id: string | null
          thread_id: string | null
          updated_at: string | null
          upvotes: number | null
        }
        ComputedFields: never
        Insert: {
          author_name?: string | null
          body?: string | null
          created_at?: string | null
          id?: string | null
          is_answer?: boolean | null
          parent_post_id?: string | null
          thread_id?: string | null
          updated_at?: string | null
          upvotes?: number | null
        }
        Update: {
          author_name?: string | null
          body?: string | null
          created_at?: string | null
          id?: string | null
          is_answer?: boolean | null
          parent_post_id?: string | null
          thread_id?: string | null
          updated_at?: string | null
          upvotes?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "forum_posts_parent_post_id_fkey"
            columns: ["parent_post_id"]
            isOneToOne: false
            referencedRelation: "forum_posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "forum_posts_parent_post_id_fkey"
            columns: ["parent_post_id"]
            isOneToOne: false
            referencedRelation: "forum_posts_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "forum_posts_parent_post_id_fkey"
            columns: ["parent_post_id"]
            isOneToOne: false
            referencedRelation: "forum_posts_safe"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "forum_posts_thread_id_fkey"
            columns: ["thread_id"]
            isOneToOne: false
            referencedRelation: "forum_threads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "forum_posts_thread_id_fkey"
            columns: ["thread_id"]
            isOneToOne: false
            referencedRelation: "forum_threads_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "forum_posts_thread_id_fkey"
            columns: ["thread_id"]
            isOneToOne: false
            referencedRelation: "forum_threads_safe"
            referencedColumns: ["id"]
          },
        ]
      }
      forum_posts_safe: {
        Row: {
          author_id: string | null
          author_name: string | null
          body: string | null
          created_at: string | null
          id: string | null
          is_answer: boolean | null
          parent_post_id: string | null
          thread_id: string | null
          updated_at: string | null
          upvotes: number | null
        }
        ComputedFields: never
        Insert: {
          author_id?: string | null
          author_name?: never
          body?: string | null
          created_at?: string | null
          id?: string | null
          is_answer?: boolean | null
          parent_post_id?: string | null
          thread_id?: string | null
          updated_at?: string | null
          upvotes?: number | null
        }
        Update: {
          author_id?: string | null
          author_name?: never
          body?: string | null
          created_at?: string | null
          id?: string | null
          is_answer?: boolean | null
          parent_post_id?: string | null
          thread_id?: string | null
          updated_at?: string | null
          upvotes?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "forum_posts_parent_post_id_fkey"
            columns: ["parent_post_id"]
            isOneToOne: false
            referencedRelation: "forum_posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "forum_posts_parent_post_id_fkey"
            columns: ["parent_post_id"]
            isOneToOne: false
            referencedRelation: "forum_posts_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "forum_posts_parent_post_id_fkey"
            columns: ["parent_post_id"]
            isOneToOne: false
            referencedRelation: "forum_posts_safe"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "forum_posts_thread_id_fkey"
            columns: ["thread_id"]
            isOneToOne: false
            referencedRelation: "forum_threads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "forum_posts_thread_id_fkey"
            columns: ["thread_id"]
            isOneToOne: false
            referencedRelation: "forum_threads_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "forum_posts_thread_id_fkey"
            columns: ["thread_id"]
            isOneToOne: false
            referencedRelation: "forum_threads_safe"
            referencedColumns: ["id"]
          },
        ]
      }
      forum_threads_public: {
        Row: {
          author_name: string | null
          body: string | null
          category: string | null
          created_at: string | null
          help_center_id: string | null
          id: string | null
          is_locked: boolean | null
          is_pinned: boolean | null
          is_resolved: boolean | null
          last_activity_at: string | null
          reply_count: number | null
          title: string | null
          upvotes: number | null
          view_count: number | null
        }
        ComputedFields: never
        Insert: {
          author_name?: string | null
          body?: string | null
          category?: string | null
          created_at?: string | null
          help_center_id?: string | null
          id?: string | null
          is_locked?: boolean | null
          is_pinned?: boolean | null
          is_resolved?: boolean | null
          last_activity_at?: string | null
          reply_count?: number | null
          title?: string | null
          upvotes?: number | null
          view_count?: number | null
        }
        Update: {
          author_name?: string | null
          body?: string | null
          category?: string | null
          created_at?: string | null
          help_center_id?: string | null
          id?: string | null
          is_locked?: boolean | null
          is_pinned?: boolean | null
          is_resolved?: boolean | null
          last_activity_at?: string | null
          reply_count?: number | null
          title?: string | null
          upvotes?: number | null
          view_count?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "forum_threads_help_center_id_fkey"
            columns: ["help_center_id"]
            isOneToOne: false
            referencedRelation: "help_centers"
            referencedColumns: ["id"]
          },
        ]
      }
      forum_threads_safe: {
        Row: {
          author_id: string | null
          author_name: string | null
          body: string | null
          category: string | null
          created_at: string | null
          help_center_id: string | null
          id: string | null
          is_locked: boolean | null
          is_pinned: boolean | null
          is_resolved: boolean | null
          last_activity_at: string | null
          reply_count: number | null
          title: string | null
          upvotes: number | null
          view_count: number | null
        }
        ComputedFields: never
        Insert: {
          author_id?: string | null
          author_name?: never
          body?: string | null
          category?: string | null
          created_at?: string | null
          help_center_id?: string | null
          id?: string | null
          is_locked?: boolean | null
          is_pinned?: boolean | null
          is_resolved?: boolean | null
          last_activity_at?: string | null
          reply_count?: number | null
          title?: string | null
          upvotes?: number | null
          view_count?: number | null
        }
        Update: {
          author_id?: string | null
          author_name?: never
          body?: string | null
          category?: string | null
          created_at?: string | null
          help_center_id?: string | null
          id?: string | null
          is_locked?: boolean | null
          is_pinned?: boolean | null
          is_resolved?: boolean | null
          last_activity_at?: string | null
          reply_count?: number | null
          title?: string | null
          upvotes?: number | null
          view_count?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "forum_threads_help_center_id_fkey"
            columns: ["help_center_id"]
            isOneToOne: false
            referencedRelation: "help_centers"
            referencedColumns: ["id"]
          },
        ]
      }
      knowledge_graph_health: {
        Row: {
          broken_links_score: number | null
          computed_at: string | null
          coverage_score: number | null
          dedup_score: number | null
          freshness_score: number | null
          orphans_score: number | null
          total_score: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      knowledge_graph_health_v: {
        Row: {
          broken_links_score: number | null
          computed_at: string | null
          coverage_score: number | null
          dedup_score: number | null
          freshness_score: number | null
          orphans_score: number | null
          total_score: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      llm_cost_by_caller: {
        Row: {
          caller: string | null
          calls: number | null
          cost_usd: number | null
          day: string | null
          model: string | null
          provider: string | null
          tokens: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      oncall_schedule_safe: {
        Row: {
          created_at: string | null
          created_by: string | null
          ends_at: string | null
          escalation_order: number | null
          id: string | null
          notes: string | null
          starts_at: string | null
          user_email: string | null
          user_id: string | null
          user_name: string | null
          workspace_id: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      skill_registry_safe: {
        Row: {
          author: string | null
          category: string | null
          created_at: string | null
          created_by: string | null
          description: string | null
          id: string | null
          install_count: number | null
          is_public: boolean | null
          is_verified: boolean | null
          mcp_server_url: string | null
          name: string | null
          rating: number | null
          skill_config: Json | null
          slug: string | null
          tags: string[] | null
          updated_at: string | null
          version: string | null
        }
        ComputedFields: never
        Insert: {
          author?: string | null
          category?: string | null
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          id?: string | null
          install_count?: number | null
          is_public?: boolean | null
          is_verified?: boolean | null
          mcp_server_url?: never
          name?: string | null
          rating?: number | null
          skill_config?: Json | null
          slug?: string | null
          tags?: string[] | null
          updated_at?: string | null
          version?: string | null
        }
        Update: {
          author?: string | null
          category?: string | null
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          id?: string | null
          install_count?: number | null
          is_public?: boolean | null
          is_verified?: boolean | null
          mcp_server_url?: never
          name?: string | null
          rating?: number | null
          skill_config?: Json | null
          slug?: string | null
          tags?: string[] | null
          updated_at?: string | null
          version?: string | null
        }
        Relationships: []
      }
      slack_dispatch_health: {
        Row: {
          failures: number | null
          last_dispatch_at: string | null
          successes: number | null
          total_dispatches: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      slack_dlq_stats: {
        Row: {
          dead: number | null
          max_attempts: number | null
          oldest_pending_at: string | null
          pending: number | null
          resolved: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      slo_metrics_hourly: {
        Row: {
          agent_id: string | null
          bucket_hour: string | null
          error_count: number | null
          p50_latency_ms: number | null
          p95_latency_ms: number | null
          p99_latency_ms: number | null
          success_rate: number | null
          total_cost_usd: number | null
          total_tokens: number | null
          total_traces: number | null
          user_id: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "agent_traces_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
        ]
      }
      trace_events_v: {
        Row: {
          id: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      usage_records_cost_safe: {
        Row: {
          agent_id: string | null
          cost_usd: number | null
          created_at: string | null
          id: string | null
          metadata: Json | null
          record_type: string | null
          tokens: number | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          cost_usd?: never
          created_at?: string | null
          id?: string | null
          metadata?: never
          record_type?: string | null
          tokens?: number | null
          workspace_id?: string | null
        }
        Update: {
          agent_id?: string | null
          cost_usd?: never
          created_at?: string | null
          id?: string | null
          metadata?: never
          record_type?: string | null
          tokens?: number | null
          workspace_id?: string | null
        }
        Relationships: []
      }
      workspace_members_directory: {
        Row: {
          accepted_at: string | null
          email: string | null
          id: string | null
          name: string | null
          role: string | null
          user_id: string | null
          workspace_id: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "workspace_members_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      workspace_members_public: {
        Row: {
          id: string | null
          name: string | null
          role: string | null
          user_id: string | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          id?: string | null
          name?: string | null
          role?: string | null
          user_id?: string | null
          workspace_id?: string | null
        }
        Update: {
          id?: string | null
          name?: string | null
          role?: string | null
          user_id?: string | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "workspace_members_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      workspace_members_safe: {
        Row: {
          accepted_at: string | null
          email: string | null
          id: string | null
          invited_at: string | null
          name: string | null
          role: string | null
          user_id: string | null
          workspace_id: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "workspace_members_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      accept_workspace_invitation: {
        Args: { p_member_id: string }
        Returns: undefined
      }
      acknowledge_cost_alert: {
        Args: { p_alert_id: string }
        Returns: undefined
      }
      acknowledge_vulnerability: {
        Args: { p_finding_id: string; p_notes: string }
        Returns: undefined
      }
      activate_ir_playbook: {
        Args: { p_playbook_id: string }
        Returns: undefined
      }
      admin_audit_rls_automation: {
        Args: { p_workspace: string }
        Returns: {
          cmd: string
          policyname: string
          schemaname: string
          tablename: string
        }[]
      }
      admin_audit_security_definer: {
        Args: { p_workspace: string }
        Returns: {
          comment: string
          function_name: string
          has_search_path: boolean
          needs_review: boolean
          schema: string
        }[]
      }
      admin_list_account_lockouts: {
        Args: { p_workspace: string }
        Returns: {
          email: string
          expires_at: string
          failure_count: number
          id: string
          ip_address: string
          locked_at: string
          lockout_type: string
          reason: string
          unlocked_at: string
        }[]
      }
      admin_release_account_lockout: {
        Args: { p_lockout: string }
        Returns: Json
      }
      agent_knowledge_context: {
        Args: { p_agente: string; p_consulta: string; p_limite?: number }
        Returns: {
          bases_usadas: number
          contexto: string
          regras_fixas: string[]
          trechos: number
        }[]
      }
      apply_skill_description: {
        Args: {
          _confidence: number
          _description: string
          _min_confidence?: number
          _model?: string
          _skill_id: string
        }
        Returns: {
          author: string
          category: string
          created_at: string | null
          created_by: string | null
          curated_at: string | null
          curated_by: string | null
          department: string | null
          department_confidence: number | null
          department_source: string | null
          description: string
          description_confidence: number | null
          description_generated_at: string | null
          description_model: string | null
          description_source: string | null
          id: string
          install_count: number | null
          is_meta_collection: boolean | null
          is_public: boolean | null
          is_verified: boolean | null
          mcp_server_url: string | null
          name: string
          quality_score: number | null
          rating: number | null
          skill_config: Json | null
          slug: string
          source_commit: string | null
          source_license: string | null
          source_repo: string | null
          source_url: string | null
          tags: string[] | null
          updated_at: string | null
          version: string | null
          workspace_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "skill_registry"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      assess_vendor: {
        Args: {
          p_compliance_score: number
          p_findings?: string[]
          p_operational_score: number
          p_recommendations?: string
          p_security_score: number
          p_vendor_id: string
        }
        Returns: string
      }
      assign_variant: {
        Args: { p_experiment_id: string; p_session_key?: string }
        Returns: string
      }
      audit_asset: {
        Args: {
          p_asset_id: string
          p_findings: string
          p_notes?: string
          p_status_after?: Database["public"]["Enums"]["asset_status"]
        }
        Returns: string
      }
      base32_decode: { Args: { _value: string }; Returns: string }
      check_auth_security: {
        Args: { p_action?: string; p_email: string; p_ip_address?: string }
        Returns: Json
      }
      check_budget: { Args: { p_workspace_id: string }; Returns: Json }
      check_rate_limit: {
        Args: {
          p_identifier: string
          p_max_requests: number
          p_now: number
          p_window_ms: number
        }
        Returns: Json
      }
      check_rate_limit_shared: {
        Args: {
          p_identifier: string
          p_bucket: string
          p_window_ms: number
          p_max: number
        }
        Returns: Json
      }
      eventos_receber: {
        Args: {
          p_dados: Json
          p_evento_id: string
          p_ids: Json
          p_ocorrido_em: string
          p_origem: string
          p_tipo: string
        }
        Returns: boolean
      }
      get_edge_slo_summary: {
        Args: { p_window_hours?: number }
        Returns: Json
      }
      get_tool_failure_summary: {
        Args: { p_window_hours?: number }
        Returns: Json
      }
      ia_credito_autorizado: { Args: { p_user_id: string }; Returns: boolean }
      ia_credito_cota_do_colaborador: {
        Args: { p_dp_colaborador_id: string }
        Returns: number
      }
      ia_credito_lancar: {
        Args: {
          p_agente_id?: string
          p_competencia?: string
          p_custo_usd?: number
          p_dp_colaborador_id: string
          p_funcao?: string
          p_modelo?: string
          p_referencia?: string
          p_sistema_origem?: string
          p_tipo: string
          p_tokens: number
        }
        Returns: string
      }
      ia_credito_portao: { Args: { p_user_id: string }; Returns: Json }
      ia_creditos_autorizar: {
        Args: {
          p_dp_colaborador_id?: string
          p_email?: string
          p_funcao: string
          p_rotina?: boolean
          p_sistema: string
          p_user_id?: string
        }
        Returns: Json
      }
      ia_creditos_consumir: {
        Args: {
          p_agente_id?: string
          p_custo_usd?: number
          p_funcao?: string
          p_modelo?: string
          p_referencia: string
          p_sistema_origem?: string
          p_tokens: number
          p_user_id: string
        }
        Returns: Json
      }
      ia_creditos_decidir_pedido: {
        Args: { p_aprovar: boolean; p_motivo?: string; p_pedido_id: string }
        Returns: Json
      }
      ia_creditos_meus: { Args: Record<PropertyKey, never>; Returns: Json }
      ia_creditos_painel: { Args: Record<PropertyKey, never>; Returns: Json }
      ia_creditos_pedir_extra: {
        Args: { p_motivo: string; p_tokens: number }
        Returns: string
      }
      ia_creditos_processar_evento: { Args: { p_evento: Json }; Returns: Json }
      ia_creditos_processar_inbox: {
        Args: { p_limite?: number }
        Returns: Json
      }
      ia_creditos_registrar: {
        Args: {
          p_agente_id?: string
          p_custo_usd?: number
          p_dp_colaborador_id?: string
          p_email?: string
          p_funcao: string
          p_modelo?: string
          p_referencia: string
          p_rotina?: boolean
          p_sistema: string
          p_tokens: number
          p_user_id?: string
        }
        Returns: Json
      }
      ia_creditos_renovar_mensal: {
        Args: { p_competencia?: string }
        Returns: Json
      }
      ia_creditos_salvar_regra: { Args: { p_regra: Json }; Returns: Json }
      is_platform_admin: { Args: { _user_id: string }; Returns: boolean }
      learn_agent_skill: {
        Args: {
          p_agent_id: string
          p_skill_name: string
          p_description: string
          p_pattern: string
          p_workspace_id?: string | null
          p_user_id?: string | null
          p_trace_id?: string | null
        }
        Returns: Database['public']['Tables']['agent_skills']['Row']
      }
      reactivate_vendor: {
        Args: { p_notes?: string; p_vendor_id: string }
        Returns: undefined
      }
      read_skillbook: {
        Args: { p_agent_id: string; p_min_confidence?: number; p_limit?: number }
        Returns: {
          skill_name: string
          pattern: string
          description: string
          confidence: number
        }[]
      }
      record_agent_skill_outcome: {
        Args: { p_agent_id: string; p_skill_name: string; p_success: boolean }
        Returns: Database['public']['Tables']['agent_skills']['Row']
      }
      check_retention_job_health: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      claim_due_cadence_enrollments: {
        Args: { p_lease_minutes?: number; p_limit?: number }
        Returns: {
          attempts: number
          cadence_id: string
          contact_id: string
          current_step: number
          deal_id: string
          id: string
          workspace_id: string
        }[]
      }
      cleanup_auth_attempts: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      cleanup_rate_limit_entries: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      close_risk: {
        Args: { p_notes?: string; p_risk_id: string }
        Returns: undefined
      }
      complete_dr_drill: {
        Args: {
          p_actual_rpo_seconds: number
          p_actual_rto_seconds: number
          p_drill_id: string
          p_error_message?: string
          p_success: boolean
        }
        Returns: Json
      }
      complete_game_day: {
        Args: {
          p_game_day_id: string
          p_gaps_found?: string[]
          p_retrospective?: string
          p_runbook_followed?: boolean
          p_score?: number
        }
        Returns: Json
      }
      compute_cost_baselines: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      compute_experiment_stats: {
        Args: { p_experiment_id: string }
        Returns: Json
      }
      create_api_key_bcrypt: {
        Args: {
          p_agent_id?: string
          p_created_by?: string
          p_name: string
          p_scopes?: string[]
          p_workspace_id: string
        }
        Returns: {
          key_hash: string
          key_id: string
          key_prefix: string
          raw_key: string
        }[]
      }
      create_incident_run: {
        Args: {
          p_playbook_id: string
          p_trigger_event?: Json
          p_triggered_by: string
        }
        Returns: string
      }
      create_partition_if_not_exists: {
        Args: { p_date: string; t_name: string }
        Returns: undefined
      }
      create_pentest_engagement: {
        Args: {
          p_engagement_type: string
          p_lead_contact?: string
          p_name: string
          p_notes?: string
          p_scope?: Json
          p_started_at?: string
          p_vendor: string
          p_workspace_id: string
        }
        Returns: string
      }
      create_sbom_snapshot: {
        Args: {
          p_components: Json
          p_format: string
          p_name: string
          p_source: string
          p_workspace_id: string
        }
        Returns: string
      }
      decide_change: {
        Args: {
          p_change_id: string
          p_comment: string
          p_decision: Database["public"]["Enums"]["change_decision"]
        }
        Returns: undefined
      }
      decide_skill_reclassification: {
        Args: { _approve: boolean; _reason?: string; _review_id: string }
        Returns: {
          confidence: number | null
          confidence_threshold: number | null
          created_at: string | null
          decision_reason: string | null
          department_from: string | null
          department_to: string
          id: string
          margin: number | null
          matched_terms: string[] | null
          rationale: string | null
          requested_by: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          runner_up: string | null
          skill_id: string
          skill_name: string | null
          skill_slug: string | null
          source: string | null
          status: string | null
          updated_at: string | null
        }
        SetofOptions: {
          from: "*"
          to: "skill_reclassification_reviews"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      decommission_asset: {
        Args: { p_asset_id: string; p_reason: string }
        Returns: undefined
      }
      detect_cost_anomalies: { Args: Record<PropertyKey, never>; Returns: Json }
      detect_slow_queries_and_alert: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      disable_all_chaos: { Args: { p_workspace_id: string }; Returns: number }
      disable_my_2fa: { Args: Record<PropertyKey, never>; Returns: undefined }
      enable_my_2fa: {
        Args: { _backup_codes: string[]; _secret: string; _token: string }
        Returns: boolean
      }
      enforce_budget: { Args: Record<PropertyKey, never>; Returns: Json }
      exec_sql: { Args: { query: string }; Returns: Json }
      execute_change: {
        Args: { p_change_id: string; p_success: boolean }
        Returns: undefined
      }
      explain_query_plan: { Args: { _query: string }; Returns: Json }
      generate_compliance_report: {
        Args: {
          _framework_code: string
          _name: string
          _period_end: string
          _period_start: string
          _workspace_id: string
        }
        Returns: string
      }
      generate_postmortem_from_gameday: {
        Args: { p_game_day_id: string }
        Returns: string
      }
      generate_postmortem_from_incident: {
        Args: { p_incident_run_id: string }
        Returns: string
      }
      get_active_chaos_faults: {
        Args: { p_target: string }
        Returns: {
          fault_type: string
          id: string
          latency_ms: number
          probability: number
        }[]
      }
      get_asset_summary: {
        Args: { p_workspace_id: string }
        Returns: {
          no_audit_90d: number
          no_owner: number
          total_assets: number
          warranty_expiring_30d: number
        }[]
      }
      get_bcp_summary: {
        Args: { p_workspace_id: string }
        Returns: {
          breaches_rto: number
          degraded: number
          tests_overdue: number
          tier1: number
          total_active: number
        }[]
      }
      get_change_summary: {
        Args: { p_workspace_id: string }
        Returns: {
          active_freezes: number
          pending_approval: number
          scheduled_7d: number
          success_rate_30d: number
        }[]
      }
      get_chunk_embedding_coverage: {
        Args: { _workspace_id: string }
        Returns: {
          coverage_pct: number
          distinct_models: number
          embedded_chunks: number
          pending_chunks: number
          total_chunks: number
        }[]
      }
      get_creator_earnings: { Args: { p_creator_id?: string }; Returns: Json }
      get_cron_job_health: {
        Args: Record<PropertyKey, never>
        Returns: {
          active: boolean
          avg_duration_ms: number
          failure_20: number
          jobid: number
          jobname: string
          last_duration_ms: number
          last_run_at: string
          last_status: string
          runs_20: number
          schedule: string
          success_20: number
          success_rate: number
        }[]
      }
      get_current_oncall: {
        Args: { p_workspace_id: string }
        Returns: {
          ends_at: string
          escalation_order: number
          user_email: string
          user_id: string
          user_name: string
        }[]
      }
      get_current_spend: {
        Args: { p_period?: string; p_workspace_id: string }
        Returns: number
      }
      get_db_health_snapshot: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_db_health_timeseries: {
        Args: { _hours?: number }
        Returns: {
          captured_at: string
          connections_max: number
          connections_pct: number
          connections_used: number
          long_running_count: number
          top_slow_mean_ms: number
          top_slow_preview: string
          wal_bytes: number
        }[]
      }
      get_db_rollback_rate: {
        Args: Record<PropertyKey, never>
        Returns: {
          commits: number
          deadlocks: number
          rollback_rate_pct: number
          rollbacks: number
        }[]
      }
      get_detector_slo_status: {
        Args: Record<PropertyKey, never>
        Returns: {
          active: boolean
          job_name: string
          last_run_at: string
          last_status: string
          schedule: string
          seconds_since_last_run: number
          slo_ok: boolean
        }[]
      }
      get_embedding_coverage: {
        Args: { _workspace_id: string }
        Returns: {
          dead_letter: number
          embedded: number
          pct: number
          total: number
        }[]
      }
      get_ir_summary: {
        Args: { p_workspace_id: string }
        Returns: {
          active_playbooks: number
          mttr_avg_minutes: number
          open_gaps: number
          reviews_overdue: number
        }[]
      }
      get_knowledge_graph_health: {
        Args: { p_workspace_id: string }
        Returns: {
          broken_links_score: number
          computed_at: string
          coverage_score: number
          dedup_score: number
          freshness_score: number
          orphans_score: number
          total_score: number
          workspace_id: string
        }[]
      }
      get_masked_secrets: {
        Args: { p_workspace_id: string }
        Returns: {
          created_at: string
          id: string
          key_name: string
          masked_value: string
          updated_at: string
        }[]
      }
      get_mfa_enforcement_status: {
        Args: Record<PropertyKey, never>
        Returns: {
          blocked: boolean
          days_left: number
          deadline: string
          has_2fa: boolean
          is_admin: boolean
        }[]
      }
      get_my_2fa_status: {
        Args: Record<PropertyKey, never>
        Returns: {
          configured_at: string
          enabled: boolean
          last_verified_at: string
        }[]
      }
      get_oncall_with_contacts: {
        Args: { _workspace_id: string }
        Returns: {
          ends_at: string
          escalation_order: number
          id: string
          notes: string
          starts_at: string
          user_email: string
          user_id: string
          user_name: string
          workspace_id: string
        }[]
      }
      get_partition_health_snapshot: {
        Args: Record<PropertyKey, never>
        Returns: {
          future_runway_months: number
          largest_partition: string
          largest_partition_bytes: number
          latest_partition: string
          latest_partition_end: string
          parent_table: string
          total_partitions: number
          total_size_bytes: number
          total_size_pretty: string
        }[]
      }
      get_pending_invites_for_email: {
        Args: { _email: string }
        Returns: {
          id: string
          invited_at: string
          name: string
          role: string
          workspace_id: string
        }[]
      }
      get_pentest_summary: { Args: { p_workspace_id: string }; Returns: Json }
      get_risk_summary: { Args: { p_workspace_id: string }; Returns: Json }
      get_rollback_rate_per_min: {
        Args: { window_minutes?: number }
        Returns: {
          minutes: number
          rate_per_min: number
          rollback_delta: number
          window_end: string
          window_start: string
        }[]
      }
      get_secrets_status_summary: {
        Args: { p_workspace_id: string }
        Returns: {
          active: number
          overdue: number
          pending_rotation: number
          retired: number
          total: number
        }[]
      }
      get_slo_summary: { Args: { p_window_hours?: number }; Returns: Json }
      get_slow_query_alerts_history: {
        Args: { _days?: number }
        Returns: {
          created_at: string
          id: string
          message: string
          metadata: Json
          resolved_at: string
          severity: string
        }[]
      }
      get_synthetic_summary: {
        Args: { p_check_id: string; p_window_hours?: number }
        Returns: Json
      }
      get_user_workspace_ids: { Args: { _user_id: string }; Returns: string[] }
      get_vendor_summary: {
        Args: { p_workspace_id: string }
        Returns: {
          active: number
          critical: number
          dpa_expiring: number
          reviews_overdue: number
          total: number
        }[]
      }
      get_wal_generation_rate: {
        Args: { _minutes?: number }
        Returns: {
          bytes_per_min: number
          captured_at: string
          mb_per_min: number
        }[]
      }
      set_role_permission: {
        Args: { p_granted: boolean; p_permission_id: string; p_role_id: string }
        Returns: undefined
      }
      get_workspace_daily_usage_v2: {
        Args: { p_days?: number; p_workspace_id: string }
        Returns: {
          total_cost_usd: number
          total_tokens: number
          usage_date: string
        }[]
      }
      get_workspace_members_full: {
        Args: { _workspace_id: string }
        Returns: {
          accepted_at: string
          email: string
          id: string
          invited_at: string
          name: string
          role: string
          user_id: string
          workspace_id: string
        }[]
      }
      hash_api_key_bcrypt: { Args: { p_raw_key: string }; Returns: string }
      hmac_sha1: { Args: { _key: string; _msg: string }; Returns: string }
      hybrid_memory_search: {
        Args: {
          p_agent_id: string
          p_limit?: number
          p_query: string
          p_tiers?: string[]
        }
        Returns: {
          content: string
          hybrid_score: number
          id: string
          memory_tier: string
          memory_type: string
          relevance: number
          text_rank: number
        }[]
      }
      hybrid_memory_search_notebook: {
        Args: { p_limit?: number; p_notebook_id: string; p_query: string }
        Returns: {
          content: string
          document_id: string
          id: string
          metadata: Json
          score: number
        }[]
      }
      hybrid_search:
        | {
            Args: {
              p_collection_ids?: string[]
              p_query_embedding: string
              p_query_text: string
              p_rrf_k?: number
              p_top_k?: number
            }
            Returns: {
              bm25_score: number
              chunk_id: string
              collection_id: string
              content: string
              document_id: string
              metadata: Json
              parent_chunk_id: string
              rrf_score: number
              vector_score: number
            }[]
          }
        | {
            Args: {
              bm25_weight?: number
              filter_kb_id?: string
              match_count?: number
              query_embedding: string
              query_text: string
              semantic_weight?: number
            }
            Returns: {
              bm25_rank: number
              chunk_id: string
              content: string
              document_id: string
              metadata: Json
              rrf_score: number
              semantic_rank: number
            }[]
          }
      hybrid_search_notebook: {
        Args: {
          p_limit?: number
          p_notebook_id: string
          p_query: string
          p_query_embedding?: string
        }
        Returns: {
          bm25_score: number
          chunk_id: string
          content: string
          document_id: string
          document_title: string
          metadata: Json
          rrf_score: number
          vector_score: number
        }[]
      }
      increment_skill_installs: {
        Args: { p_skill_id: string }
        Returns: undefined
      }
      increment_template_installs: {
        Args: { template_uuid: string }
        Returns: undefined
      }
      increment_webhook_counter: {
        Args: { webhook_uuid: string }
        Returns: undefined
      }
      insert_audit_log: {
        Args: {
          p_action: string
          p_entity_id?: string
          p_entity_type: string
          p_ip_address?: string
          p_metadata?: Json
        }
        Returns: string
      }
      invite_workspace_member: {
        Args: {
          p_email: string
          p_name?: string
          p_role?: string
          p_user_id?: string
          p_workspace_id: string
        }
        Returns: string
      }
      is_mfa_valid_for_role: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      is_user_locked_out: { Args: { target_email: string }; Returns: boolean }
      is_workspace_admin:
        | { Args: { _user_id: string }; Returns: boolean }
        | {
            Args: { _user_id: string; _workspace_id: string }
            Returns: boolean
          }
      lgpd_apply_retention_policies: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      lgpd_check_sar_deadlines: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      lgpd_send_review_reminders: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      list_my_consents: {
        Args: { p_workspace?: string }
        Returns: {
          consent_type: string
          granted: boolean
          granted_at: string
          id: string
          legal_basis: string
          purpose: string
          revoked_at: string
          updated_at: string
          user_id: string
          version: number
          workspace_id: string
        }[]
      }
      log_audit_entry: {
        Args: {
          p_action: string
          p_entity_id?: string
          p_entity_type: string
          p_metadata?: Json
        }
        Returns: undefined
      }
      mark_secret_retired: {
        Args: { p_notes?: string; p_secret_id: string }
        Returns: undefined
      }
      mark_vulnerability_fixed: {
        Args: { p_finding_id: string; p_notes: string }
        Returns: undefined
      }
      mask_email: { Args: { p_email: string }; Returns: string }
      match_chunks: {
        Args: {
          filter_kb_id?: string
          match_count?: number
          match_threshold?: number
          query_embedding: string
        }
        Returns: {
          chunk_index: number
          content: string
          document_id: string
          id: string
          metadata: Json
          similarity: number
        }[]
      }
      match_documents: {
        Args: {
          match_count?: number
          match_threshold?: number
          p_embedding_model?: string
          p_knowledge_base_id?: string
          query_embedding: string
        }
        Returns: {
          content: string
          document_id: string
          id: string
          similarity: number
        }[]
      }
      match_memories: {
        Args: {
          match_count?: number
          match_threshold?: number
          p_agent_id: string
          query_embedding: string
        }
        Returns: {
          content: string
          id: string
          memory_type: string
          similarity: number
          source: string
        }[]
      }
      memory_relevance: { Args: { p_id: string }; Returns: number }
      offboard_vendor: {
        Args: { p_notes?: string; p_vendor_id: string }
        Returns: undefined
      }
      pg_net_schema: { Args: Record<PropertyKey, never>; Returns: string }
      pg_net_smoke_post: {
        Args: { _body?: Json; _url: string }
        Returns: number
      }
      pg_net_smoke_response: {
        Args: { _request_id: number }
        Returns: {
          content_length: number
          error_msg: string
          status_code: number
        }[]
      }
      promote_experiment_winner: {
        Args: { p_experiment_id: string; p_winner: string }
        Returns: Json
      }
      prune_traces_retention: {
        Args: { _days?: number }
        Returns: {
          dropped: boolean
          partition_name: string
          table_name: string
        }[]
      }
      publish_compliance_report: {
        Args: { _report_id: string }
        Returns: undefined
      }
      publish_postmortem: { Args: { p_postmortem_id: string }; Returns: Json }
      purchase_skill: { Args: { p_skill_id: string }; Returns: Json }
      purge_removed_template_skill_links: {
        Args: { _days?: number }
        Returns: number
      }
      purge_stale_harvest_checkpoints: {
        Args: { _max_age?: string }
        Returns: number
      }
      recompute_memory_tier: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      record_auth_attempt: {
        Args: {
          p_captcha_token?: string
          p_email: string
          p_ip_address?: string
          p_lockout_id?: string
          p_requires_captcha?: boolean
          p_success: boolean
        }
        Returns: string
      }
      record_bcp_test: {
        Args: {
          p_action_items?: string
          p_actual_rpo_minutes?: number
          p_actual_rto_minutes?: number
          p_gaps?: string[]
          p_notes?: string
          p_scenario: string
          p_success?: boolean
          p_system_id: string
          p_test_type: Database["public"]["Enums"]["bcp_test_type"]
        }
        Returns: string
      }
      record_dr_step: {
        Args: {
          p_drill_id: string
          p_error?: string
          p_metadata?: Json
          p_status: string
          p_step: string
        }
        Returns: string
      }
      record_game_day_event: {
        Args: {
          p_description: string
          p_event_type: string
          p_game_day_id: string
          p_metadata?: Json
        }
        Returns: string
      }
      record_pentest_finding: {
        Args: {
          p_affected_assets?: string[]
          p_category: string
          p_cvss_score?: number
          p_description?: string
          p_engagement_id: string
          p_impact?: string
          p_recommendation?: string
          p_reproduction_steps?: string
          p_severity: string
          p_title: string
        }
        Returns: string
      }
      record_secret_rotation: {
        Args: { p_notes?: string; p_reason: string; p_secret_id: string }
        Returns: string
      }
      record_vulnerability: {
        Args: {
          p_component_id: string
          p_cve_id: string
          p_cvss_score: number
          p_fixed_version: string
          p_reference_url: string
          p_severity: string
          p_snapshot_id: string
          p_summary: string
        }
        Returns: string
      }
      refresh_agent_daily_metrics: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      refresh_knowledge_graph_health: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      refresh_secrets_status: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      rag_embed_pending_chunks: {
        Args: { _workspace_id: string }
        Returns: {
          content: string
          id: string
        }[]
      }
      rag_embed_pending_memories: {
        Args: { _workspace_id: string }
        Returns: {
          content: string
          id: string
        }[]
      }
      register_asset: {
        Args: {
          p_asset_type: Database["public"]["Enums"]["asset_type"]
          p_category?: string
          p_classification?: Database["public"]["Enums"]["asset_classification"]
          p_environment?: Database["public"]["Enums"]["asset_environment"]
          p_hostname?: string
          p_ip_address?: string
          p_location?: string
          p_model?: string
          p_name: string
          p_os?: string
          p_owner_id?: string
          p_purchased_at?: string
          p_serial_number?: string
          p_tags?: string[]
          p_vendor?: string
          p_version?: string
          p_warranty_until?: string
          p_workspace_id: string
        }
        Returns: string
      }
      register_business_system: {
        Args: {
          p_category?: Database["public"]["Enums"]["bcp_category"]
          p_criticality?: Database["public"]["Enums"]["bcp_criticality"]
          p_dependencies?: string[]
          p_description?: string
          p_mtpd_hours?: number
          p_name: string
          p_owner_id?: string
          p_recovery_strategy?: string
          p_rpo_minutes?: number
          p_rto_minutes?: number
          p_workspace_id: string
        }
        Returns: string
      }
      register_managed_secret: {
        Args: {
          p_category: string
          p_environment?: string
          p_last_rotated_at?: string
          p_name: string
          p_notes?: string
          p_owner_id?: string
          p_provider?: string
          p_rotation_interval_days?: number
          p_workspace_id: string
        }
        Returns: string
      }
      register_risk: {
        Args: {
          p_category: string
          p_description: string
          p_impact: number
          p_likelihood: number
          p_mitigation_plan?: string
          p_owner_id?: string
          p_related_finding_id?: string
          p_title: string
          p_treatment?: string
          p_workspace_id: string
        }
        Returns: string
      }
      register_vendor: {
        Args: {
          p_contact_email?: string
          p_criticality?: string
          p_data_classification?: string
          p_dpa_expires_at?: string
          p_dpa_signed?: boolean
          p_iso27001_valid_until?: string
          p_name: string
          p_notes?: string
          p_owner_id?: string
          p_soc2_valid_until?: string
          p_vendor_type: string
          p_website?: string
          p_workspace_id: string
        }
        Returns: string
      }
      registrar_evento_seguranca: {
        Args: {
          p_details?: Json
          p_event_type: string
          p_severity?: string
          p_workspace?: string
        }
        Returns: string
      }
      reset_embedding_dead_letter: {
        Args: { _workspace_id: string }
        Returns: number
      }
      reset_workspace_budget: {
        Args: { p_workspace_id: string }
        Returns: Json
      }
      review_risk: {
        Args: {
          p_new_residual_score: number
          p_notes?: string
          p_risk_id: string
        }
        Returns: string
      }
      rotate_workspace_secret: {
        Args: { p_secret_id: string; p_value: string }
        Returns: undefined
      }
      rollback_change: {
        Args: { p_change_id: string; p_post_mortem_url: string }
        Returns: undefined
      }
      run_pg_net_smoke_test: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      run_prune_traces_retention_monitored: {
        Args: { _days?: number }
        Returns: string
      }
      run_purge_template_skill_links_monitored: {
        Args: { _days?: number }
        Returns: string
      }
      search_context_l0: {
        Args: { p_collection_id?: string; p_limit?: number; p_query: string }
        Returns: {
          chunk_id: string
          collection_id: string
          document_id: string
          l0_abstract: string
          l1_overview: string
          l2_content: string
          relevance_score: number
          token_count: number
        }[]
      }
      set_my_consent: {
        Args: {
          p_consent_type: string
          p_granted: boolean
          p_legal_basis?: string
          p_purpose?: string
          p_workspace?: string
        }
        Returns: {
          consent_type: string
          granted: boolean
          granted_at: string
          id: string
          revoked_at: string
          version: number
        }[]
      }
      start_dr_drill: { Args: { p_drill_id: string }; Returns: Json }
      start_game_day: {
        Args: { p_game_day_id: string; p_inject_chaos?: boolean }
        Returns: Json
      }
      submit_change_request: {
        Args: {
          p_affected_systems: string[]
          p_change_type: Database["public"]["Enums"]["change_type"]
          p_description: string
          p_risk_level: Database["public"]["Enums"]["change_risk_level"]
          p_rollback_plan: string
          p_scheduled_for: string
          p_title: string
          p_validation_steps: string
          p_workspace_id: string
        }
        Returns: string
      }
      suspend_vendor: {
        Args: { p_reason?: string; p_vendor_id: string }
        Returns: undefined
      }
      totp_matches: {
        Args: { _secret: string; _token: string }
        Returns: boolean
      }
      touch_memory: { Args: { p_id: string }; Returns: undefined }
      update_incident_run: {
        Args: {
          p_action_results: Json
          p_notes?: string
          p_run_id: string
          p_status: string
        }
        Returns: undefined
      }
      update_pentest_finding_status: {
        Args: {
          p_finding_id: string
          p_status: string
          p_verification_notes?: string
        }
        Returns: undefined
      }
      user_has_permission: {
        Args: {
          p_permission_key: string
          p_user_id: string
          p_workspace_id: string
        }
        Returns: boolean
      }
      validate_audit_log_fields: {
        Args: {
          p_action: string
          p_entity_id?: string
          p_entity_type: string
          p_ip_address?: string
        }
        Returns: undefined
      }
      validate_table_names_for_drill: {
        Args: { p_allowed_tables: string[]; p_target_tables: string[] }
        Returns: string[]
      }
      vault_caller_can_read: { Args: { _ref: string }; Returns: boolean }
      vault_caller_can_write: { Args: { _ref: string }; Returns: boolean }
      vault_caller_is_service: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      vault_caller_manages_a_workspace: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      vault_create_credential: {
        Args: { _name: string; _plaintext: string }
        Returns: string
      }
      vault_read_credential: { Args: { _ref: string }; Returns: string }
      webhook_rotate_secret: { Args: { p_webhook_id: string }; Returns: string }
      workspace_secret_value: {
        Args: { p_workspace_id: string; p_key_name: string }
        Returns: string
      }
      vault_update_credential: {
        Args: { _plaintext: string; _ref: string }
        Returns: string
      }
      verify_api_key: { Args: { p_raw_key: string }; Returns: Json }
      verify_api_key_bcrypt: {
        Args: { p_raw_key: string; p_stored_hash: string }
        Returns: boolean
      }
      verify_cron_token: {
        Args: { _name: string; _token: string }
        Returns: boolean
      }
      verify_my_2fa: { Args: { _token: string }; Returns: boolean }
      verify_my_2fa_or_backup: {
        Args: { _code: string }
        Returns: {
          ok: boolean
          remaining_backup: number
          used_backup: boolean
        }[]
      }
    }
    Enums: {
      agent_status:
        | "draft"
        | "configured"
        | "testing"
        | "staging"
        | "review"
        | "production"
        | "monitoring"
        | "deprecated"
        | "archived"
      asset_classification:
        | "public"
        | "internal"
        | "confidential"
        | "restricted"
      asset_environment: "production" | "staging" | "development" | "testing"
      asset_status: "active" | "maintenance" | "decommissioned" | "lost"
      asset_type:
        | "hardware"
        | "software"
        | "cloud_resource"
        | "saas_account"
        | "network_device"
        | "mobile_device"
        | "iot"
        | "other"
      bcp_category: "core" | "supporting" | "analytical" | "external"
      bcp_criticality: "tier_1" | "tier_2" | "tier_3" | "tier_4"
      bcp_system_status: "operational" | "degraded" | "down" | "retired"
      bcp_test_type: "tabletop" | "walkthrough" | "simulation" | "full_failover"
      change_decision: "approve" | "reject" | "request_changes"
      change_risk_level: "low" | "medium" | "high" | "critical"
      change_status:
        | "draft"
        | "pending_approval"
        | "approved"
        | "rejected"
        | "scheduled"
        | "in_progress"
        | "completed"
        | "rolled_back"
        | "failed"
      change_type: "standard" | "normal" | "emergency"
      ir_incident_type:
        | "data_breach"
        | "ddos"
        | "ransomware"
        | "account_takeover"
        | "insider_threat"
        | "service_outage"
        | "supply_chain"
        | "other"
      ir_phase: "detect" | "contain" | "eradicate" | "recover" | "postmortem"
      ir_playbook_status: "draft" | "active" | "archived"
      ir_severity: "low" | "medium" | "high" | "critical"
      ir_tabletop_outcome: "pass" | "partial" | "fail" | "scheduled"
      trace_level: "debug" | "info" | "warning" | "error" | "critical"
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
      agent_status: [
        "draft",
        "configured",
        "testing",
        "staging",
        "review",
        "production",
        "monitoring",
        "deprecated",
        "archived",
      ],
      asset_classification: [
        "public",
        "internal",
        "confidential",
        "restricted",
      ],
      asset_environment: ["production", "staging", "development", "testing"],
      asset_status: ["active", "maintenance", "decommissioned", "lost"],
      asset_type: [
        "hardware",
        "software",
        "cloud_resource",
        "saas_account",
        "network_device",
        "mobile_device",
        "iot",
        "other",
      ],
      bcp_category: ["core", "supporting", "analytical", "external"],
      bcp_criticality: ["tier_1", "tier_2", "tier_3", "tier_4"],
      bcp_system_status: ["operational", "degraded", "down", "retired"],
      bcp_test_type: ["tabletop", "walkthrough", "simulation", "full_failover"],
      change_decision: ["approve", "reject", "request_changes"],
      change_risk_level: ["low", "medium", "high", "critical"],
      change_status: [
        "draft",
        "pending_approval",
        "approved",
        "rejected",
        "scheduled",
        "in_progress",
        "completed",
        "rolled_back",
        "failed",
      ],
      change_type: ["standard", "normal", "emergency"],
      ir_incident_type: [
        "data_breach",
        "ddos",
        "ransomware",
        "account_takeover",
        "insider_threat",
        "service_outage",
        "supply_chain",
        "other",
      ],
      ir_phase: ["detect", "contain", "eradicate", "recover", "postmortem"],
      ir_playbook_status: ["draft", "active", "archived"],
      ir_severity: ["low", "medium", "high", "critical"],
      ir_tabletop_outcome: ["pass", "partial", "fail", "scheduled"],
      trace_level: ["debug", "info", "warning", "error", "critical"],
    },
  },
} as const
