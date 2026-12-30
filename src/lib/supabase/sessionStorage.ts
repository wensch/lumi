import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';

/**
 * Guarda a sessão do Supabase cifrada pelo sistema (Keystore no Android, Keychain no iOS) em vez de
 * texto puro no AsyncStorage. Quem já estava logado não precisa entrar de novo: na primeira leitura a
 * sessão antiga passa para o SecureStore e só então é apagada do AsyncStorage.
 */

// Se o cofre do aparelho recusar a gravação, a sessão vale até fechar o app, nunca em texto puro.
const memory = new Map<string, string>();

const secureSessionStorage = {
  async getItem(key: string): Promise<string | null> {
    const inMemory = memory.get(key);
    if (inMemory !== undefined) return inMemory;

    // Uma falha de leitura pode ser passageira: não apaga nada, só segue como deslogado.
    const stored = await SecureStore.getItemAsync(key).catch(() => null);
    if (stored !== null) return stored;

    const legacy = await AsyncStorage.getItem(key);
    if (legacy !== null) {
      try {
        await SecureStore.setItemAsync(key, legacy);
        await AsyncStorage.removeItem(key);
      } catch {
        // Fica onde está e tenta de novo na próxima abertura.
      }
    }
    return legacy;
  },

  async setItem(key: string, value: string): Promise<void> {
    try {
      await SecureStore.setItemAsync(key, value);
      memory.delete(key);
    } catch {
      memory.set(key, value);
    }
    await AsyncStorage.removeItem(key).catch(() => {});
  },

  async removeItem(key: string): Promise<void> {
    // Só estava na memória porque o cofre falhou: a limpeza dele também falharia, e não há o que apagar.
    const wasOnlyInMemory = memory.delete(key);
    // As duas limpezas sempre rodam: uma cópia esquecida voltaria a logar a pessoa depois de "Sair".
    const results = await Promise.allSettled([
      SecureStore.deleteItemAsync(key),
      AsyncStorage.removeItem(key),
    ]);
    const failed = results.find((result) => result.status === 'rejected');
    if (failed && !wasOnlyInMemory) throw failed.reason;
  },
};

/** O SecureStore não existe na web (usada só em testes). */
export const sessionStorage = Platform.OS === 'web' ? AsyncStorage : secureSessionStorage;
