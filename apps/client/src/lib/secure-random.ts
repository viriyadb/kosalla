/**
 * Helper RNG kriptografis (Web Crypto) sebagai pengganti Math.random().
 * Menutup temuan SonarQube typescript:S2245 ("pseudorandom number generator").
 */

/** Float acak kuat di rentang [0, 1) — drop-in untuk Math.random(). */
export function secureRandom(): number {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return buf[0] / 0x1_0000_0000; // bagi 2^32
}
