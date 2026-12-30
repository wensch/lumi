import { useEffect } from 'react';
import * as Linking from 'expo-linking';
import { supabase } from '@/lib/supabase';

/**
 * Confirmação de cadastro, magic link e recuperação de senha voltam para o app por deep link
 * (`lumi://auth/callback?code=...`). O client roda com detectSessionInUrl: false (no celular não há
 * "URL do navegador"), então este hook captura o link e troca o código pela sessão.
 *
 * Login com PKCE: o código só funciona junto do segredo guardado no aparelho que pediu o e-mail. Um link
 * forjado, ou aberto em outro aparelho, não loga ninguém. Links com `access_token` na URL (formato
 * antigo) são ignorados de propósito: aceitar um deles deixaria um link logar a pessoa na conta de outra.
 *
 * Na recuperação de senha, a troca dispara PASSWORD_RECOVERY no onAuthStateChange (ver AuthProvider).
 */
export const AUTH_REDIRECT_URL = Linking.createURL('auth/callback');

function extractAuthCode(url: string): string | null {
  if (!url.startsWith(`${AUTH_REDIRECT_URL}?`)) return null;
  const query = url.slice(AUTH_REDIRECT_URL.length + 1).split('#')[0];
  return new URLSearchParams(query).get('code');
}

// No Android o mesmo link pode chegar duas vezes (getInitialURL ao abrir + o evento 'url' quando a
// activity volta). O código vale uma vez só: a segunda troca falharia e poderia derrubar a primeira.
let lastProcessedCode: string | null = null;

async function handleIncomingUrl(url: string | null) {
  const code = url ? extractAuthCode(url) : null;
  if (!code || code === lastProcessedCode) return;
  lastProcessedCode = code;

  // Em erro (expirado, já usado, pedido em outro aparelho) a tela auth/callback oferece voltar ao login.
  await supabase.auth.exchangeCodeForSession(code).catch(() => {});
}

export function useAuthDeepLink() {
  useEffect(() => {
    Linking.getInitialURL().then(handleIncomingUrl, () => {});
    const subscription = Linking.addEventListener('url', ({ url }) => void handleIncomingUrl(url));
    return () => subscription.remove();
  }, []);
}
