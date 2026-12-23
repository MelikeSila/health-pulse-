import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

export interface TokenCipher {
  encrypt(plaintext: string): string;
  decrypt(ciphertext: string): string;
}

function resolveKey(secret: string, dataDir: string): Buffer {
  if (secret) {
    return scryptSync(secret, 'health-pulse-token-encryption', 32);
  }
  const keyPath = resolve(dataDir, '.master.key');
  if (existsSync(keyPath)) {
    return Buffer.from(readFileSync(keyPath, 'utf8').trim(), 'hex');
  }
  const generated = randomBytes(32);
  writeFileSync(keyPath, generated.toString('hex'), { mode: 0o600 });
  return generated;
}

export function createTokenCipher(keySecret: string, dataDir: string): TokenCipher {
  const key = resolveKey(keySecret, dataDir);

  return {
    encrypt(plaintext: string): string {
      const iv = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm', key, iv);
      const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
      const tag = cipher.getAuthTag();
      return [iv.toString('base64'), tag.toString('base64'), encrypted.toString('base64')].join('.');
    },
    decrypt(ciphertext: string): string {
      const [ivB64, tagB64, dataB64] = ciphertext.split('.');
      if (!ivB64 || !tagB64 || !dataB64) {
        throw new Error('Invalid encrypted token format');
      }
      const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(ivB64, 'base64'));
      decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
      return Buffer.concat([
        decipher.update(Buffer.from(dataB64, 'base64')),
        decipher.final(),
      ]).toString('utf8');
    },
  };
}
