/** Supabase JSON 컬럼과 동일한 유니온 (chat_messages.mcp_tool_calls 등) */
export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  __InternalSupabase: {
    PostgrestVersion: "14.5";
  };
  public: {
    Tables: {
      chat_messages: {
        Row: {
          content: string;
          created_at: string;
          id: string;
          mcp_tool_calls: Json | null;
          role: string;
          session_id: string;
          sort_index: number;
        };
        Insert: {
          content?: string;
          created_at?: string;
          id: string;
          mcp_tool_calls?: Json | null;
          role: string;
          session_id: string;
          sort_index?: number;
        };
        Update: {
          content?: string;
          created_at?: string;
          id?: string;
          mcp_tool_calls?: Json | null;
          role?: string;
          session_id?: string;
          sort_index?: number;
        };
        Relationships: [];
      };
      chat_sessions: {
        Row: {
          created_at: string;
          id: string;
          title: string;
          updated_at_ms: number;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          id: string;
          title?: string;
          updated_at_ms: number;
          user_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          title?: string;
          updated_at_ms?: number;
          user_id?: string;
        };
        Relationships: [];
      };
      mcp_servers: {
        Row: {
          args: Json;
          command: string;
          created_at: string;
          env: Json;
          headers: Json;
          id: string;
          name: string;
          sort_index: number;
          transport: string;
          updated_at: string;
          url: string;
          user_id: string;
        };
        Insert: {
          args?: Json;
          command?: string;
          created_at?: string;
          env?: Json;
          headers?: Json;
          id: string;
          name?: string;
          sort_index?: number;
          transport: string;
          updated_at?: string;
          url?: string;
          user_id: string;
        };
        Update: {
          args?: Json;
          command?: string;
          created_at?: string;
          env?: Json;
          headers?: Json;
          id?: string;
          name?: string;
          sort_index?: number;
          transport?: string;
          updated_at?: string;
          url?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      user_chat_preferences: {
        Row: {
          active_session_id: string | null;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          active_session_id?: string | null;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          active_session_id?: string | null;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};
