import 'fake-indexeddb/auto';
import { webcrypto } from 'node:crypto';

// Node 18 has no global crypto.subtle in some environments; the app uses it to hash forms.
if (!(globalThis as { crypto?: Crypto }).crypto?.subtle) {
  Object.defineProperty(globalThis, 'crypto', { value: webcrypto, configurable: true });
}
