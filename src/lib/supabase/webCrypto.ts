import { digest, getRandomValues, randomUUID, type CryptoDigestAlgorithm } from 'expo-crypto';

/**
 * O React Native não traz a WebCrypto. Sem ela o supabase-js gera o segredo do login (PKCE) com
 * `Math.random` e o manda em texto puro ("plain") em vez de SHA-256. Aqui o expo-crypto preenche só o
 * que falta; onde a WebCrypto já existe (web) nada muda. Precisa ser importado antes de criar o client.
 */
const current = globalThis.crypto as Partial<Crypto> | undefined;

if (!current?.getRandomValues || !current.subtle) {
  const subtle = {
    digest: (algorithm: AlgorithmIdentifier, data: BufferSource) =>
      digest(
        (typeof algorithm === 'string' ? algorithm : algorithm.name) as CryptoDigestAlgorithm,
        data,
      ),
  };
  Object.defineProperty(globalThis, 'crypto', {
    configurable: true,
    writable: true,
    value: {
      getRandomValues: current?.getRandomValues?.bind(current) ?? getRandomValues,
      randomUUID: current?.randomUUID?.bind(current) ?? randomUUID,
      subtle: current?.subtle ?? subtle,
    },
  });
}
