// Tools page: the sports ministry's gear and game tools
// (supabase/migrations/20261130000000_tools.sql).

export type Tool = {
  id: string;
  name: string;
  quantity: number | null;
  in_stock: boolean;
  notes: string | null;
  updated_at: string;
};

export const TOOL_COLUMNS = 'id, name, quantity, in_stock, notes, updated_at';
