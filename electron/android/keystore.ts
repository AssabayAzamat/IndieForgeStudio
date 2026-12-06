import * as crypto from 'node:crypto';
import * as fs from 'node:fs/promises';
import { certificateFingerprint, certificatePem, createSigningKey, pemToDer, type CertificateSubject, type SigningKey } from './sign';

// Signing key file (.ifkey, JSON): certificate + private key (PKCS#8, AES-256 encrypted with the author's password).
// It is the "upload key" for Google Play (Play App Signing keeps the real app key) and the signing key for APKs.

export interface KeyFile {
  format: 'indieforge-android-key';
  version: 1;
  createdAt: string;
  subject: CertificateSubject;
  certificate: string;
  privateKey: string;
  encrypted: boolean;
  sha256: string;
}

export function newKeyFile(subject: CertificateSubject, password: string): { file: KeyFile; key: SigningKey } {
  const key = createSigningKey(subject);
  const privateKey = password
    ? key.privateKey.export({ type: 'pkcs8', format: 'pem', cipher: 'aes-256-cbc', passphrase: password })
    : key.privateKey.export({ type: 'pkcs8', format: 'pem' });
  return {
    key,
    file: {
      format: 'indieforge-android-key',
      version: 1,
      createdAt: new Date().toISOString(),
      subject,
      certificate: certificatePem(key.certificate),
      privateKey: String(privateKey),
      encrypted: !!password,
      sha256: certificateFingerprint(key.certificate),
    },
  };
}

export async function readKeyFile(path: string): Promise<KeyFile> {
  const file = JSON.parse(await fs.readFile(path, 'utf8')) as KeyFile;
  if (file.format !== 'indieforge-android-key') throw new Error('not an IndieForge signing key file');
  return file;
}

export function unlockKey(file: KeyFile, password: string): SigningKey {
  try {
    const privateKey = crypto.createPrivateKey(file.encrypted ? { key: file.privateKey, format: 'pem', passphrase: password } : file.privateKey);
    return { privateKey, certificate: pemToDer(file.certificate) };
  } catch {
    throw new Error('WRONG_PASSWORD');
  }
}

/** Per-install key for test APKs ("install on my phone"): never for store uploads. */
export async function testKey(path: string): Promise<SigningKey> {
  try {
    return unlockKey(await readKeyFile(path), '');
  } catch {
    const { file, key } = newKeyFile({ commonName: 'IndieForge test build' }, '');
    await fs.writeFile(path, JSON.stringify(file, null, 2));
    return key;
  }
}
