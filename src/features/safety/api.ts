import { supabase } from '@/lib/supabase';

/** O que o responsável liberou para a criança. Para quem não é criança, tudo vem ligado. */
export type ParentalControls = {
  has_pin: boolean;
  /** Entrar em círculos, ver, torcer e orar. */
  circles: boolean;
  /** Escrever para outras pessoas: pedidos de oração, criar círculo e desafio do círculo. */
  sharing: boolean;
  /** Convidar e aceitar convite para desafios. */
  challenges: boolean;
};

export type ParentalError =
  'no_pin' | 'pin_exists' | 'wrong_pin' | 'locked' | 'not_allowed' | 'unknown';

const PARENTAL_ERRORS: ParentalError[] = [
  'no_pin',
  'pin_exists',
  'wrong_pin',
  'locked',
  'not_allowed',
];

export type BlockedUser = { user_id: string; name: string };

/** Uma denúncia ainda não vista (só quem modera lê; ver migration 00041). */
export type OpenReport = {
  id: string;
  created_at: string;
  kind: 'person' | 'request';
  circle_name: string | null;
  reported_name: string | null;
  /** Nulo quando o pedido já foi apagado ou a denúncia é de uma pessoa. */
  request_body: string | null;
};

type RpcResponse = PromiseLike<{ data: unknown; error: unknown }>;

async function read<T>(run: () => RpcResponse): Promise<T | null> {
  try {
    const { data, error } = await run();
    return error ? null : (data as T);
  } catch {
    return null;
  }
}

async function succeeded(run: () => RpcResponse): Promise<boolean> {
  try {
    return !(await run()).error;
  } catch {
    return false;
  }
}

/** Devolve nulo quando deu certo, ou o motivo. */
async function guardianAction(run: () => RpcResponse): Promise<ParentalError | null> {
  const result = await read<{ ok: boolean; error?: string }>(run);
  if (result?.ok) return null;
  return PARENTAL_ERRORS.find((code) => code === result?.error) ?? 'unknown';
}

/** Data local em AAAA-MM-DD (toISOString mudaria o dia conforme o fuso). */
function toDateString(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${String(date.getDate()).padStart(2, '0')}`;
}

export const safetyApi = {
  moderation: () =>
    read<{ is_moderator: boolean; open_count: number }>(() => supabase.rpc('my_moderation')),
  openReports: () => read<OpenReport[]>(() => supabase.rpc('open_reports')),
  resolveReport: (reportId: string, deleteRequest: boolean) =>
    succeeded(() =>
      supabase.rpc('resolve_report', {
        p_report_id: reportId,
        p_delete_request: deleteRequest,
      }),
    ),
  controls: () => read<ParentalControls>(() => supabase.rpc('my_parental_controls')),
  createPin: (pin: string, birthDate: Date) =>
    guardianAction(() =>
      supabase.rpc('create_parental_pin', { p_pin: pin, p_birth_date: toDateString(birthDate) }),
    ),
  updateControls: (
    pin: string,
    next: Pick<ParentalControls, 'circles' | 'sharing' | 'challenges'>,
  ) =>
    guardianAction(() =>
      supabase.rpc('update_parental_controls', {
        p_pin: pin,
        p_circles: next.circles,
        p_sharing: next.sharing,
        p_challenges: next.challenges,
      }),
    ),
  blockedUsers: () => read<BlockedUser[]>(() => supabase.rpc('my_blocked_users')),
  block: (userId: string) => succeeded(() => supabase.rpc('block_user', { p_user_id: userId })),
  unblock: (userId: string) => succeeded(() => supabase.rpc('unblock_user', { p_user_id: userId })),
};
