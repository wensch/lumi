import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAuth } from '@/features/auth';
import { useProfile } from '@/features/onboarding';
import { safetyApi, type ParentalControls } from './api';

const ALL_ON: ParentalControls = { has_pin: false, circles: true, sharing: true, challenges: true };
const ALL_OFF: ParentalControls = {
  has_pin: false,
  circles: false,
  sharing: false,
  challenges: false,
};
const noticeKey = (userId: string) => `lumi.safetyNotice.v1.${userId}`;

type SafetyContextValue = {
  isKid: boolean;
  controls: ParentalControls;
  /** Criança cujo controle ainda não carregou (ou falhou): os recursos ficam fechados até saber. */
  status: 'loading' | 'ready' | 'error';
  refetch: () => Promise<void>;
  /** Menor de 18 anos que ainda não leu o aviso de segurança neste aparelho. */
  noticePending: boolean;
  acknowledgeNotice: () => void;
  isMinor: boolean;
};

const SafetyContext = createContext<SafetyContextValue | undefined>(undefined);

/** Controle dos pais e aviso de segurança online. O banco também barra (migration 00040); aqui é a tela. */
export function SafetyProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const { profile } = useProfile();
  const userId = session?.user.id ?? null;
  const isKid = profile?.age_range === 'kid';
  const isMinor = isKid || profile?.age_range === 'teen';
  const [loaded, setLoaded] = useState<{
    userId: string;
    controls: ParentalControls | null;
  } | null>(null);
  const [noticeReadBy, setNoticeReadBy] = useState<string | null>(null);

  const refetch = useCallback(async () => {
    if (!userId || !isKid) return;
    const controls = await safetyApi.controls();
    setLoaded((current) =>
      // Sem internet: mantém o que já se sabia desta conta.
      !controls && current?.userId === userId && current.controls ? current : { userId, controls },
    );
  }, [userId, isKid]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- busca no servidor; o estado só muda depois da resposta
    void refetch();
  }, [refetch]);

  useEffect(() => {
    if (!userId || !isMinor) return;
    let cancelled = false;
    AsyncStorage.getItem(noticeKey(userId))
      .then((value) => {
        if (!cancelled && value) setNoticeReadBy(userId);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [userId, isMinor]);

  const acknowledgeNotice = useCallback(() => {
    if (!userId) return;
    setNoticeReadBy(userId);
    AsyncStorage.setItem(noticeKey(userId), new Date().toISOString()).catch(() => {});
  }, [userId]);

  const value = useMemo<SafetyContextValue>(() => {
    const current = loaded?.userId === userId ? loaded : null;
    return {
      isKid,
      isMinor,
      controls: isKid ? (current?.controls ?? ALL_OFF) : ALL_ON,
      status: !isKid || current?.controls ? 'ready' : current ? 'error' : 'loading',
      refetch,
      noticePending: isMinor && noticeReadBy !== userId,
      acknowledgeNotice,
    };
  }, [isKid, isMinor, loaded, userId, refetch, noticeReadBy, acknowledgeNotice]);

  return <SafetyContext.Provider value={value}>{children}</SafetyContext.Provider>;
}

export function useSafety() {
  const context = useContext(SafetyContext);
  if (!context) throw new Error('useSafety deve ser usado dentro de um SafetyProvider');
  return context;
}
