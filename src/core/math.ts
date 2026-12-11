// Small maths helpers with no dependencies, so any layer (analysis, data, ui) can use them.

const UINT32 = 2 ** 32;

export function clamp(v: number, lo: number, hi: number): number {
    return Math.min(hi, Math.max(lo, v));
}

// a at t = 0, b at t = 1; t outside [0, 1] extrapolates.
export function lerp(a: number, b: number, t: number): number {
    return a + (b - a) * t;
}

// lerp's inverse: where v sits between a (0) and b (1). a and b must differ.
export function invLerp(a: number, b: number, v: number): number {
    return (v - a) / (b - a);
}

// mulberry32: a small, fast seeded generator in [0, 1). The same seed gives the same sequence, for pictures that
// should look the same on every load; not for anything that needs real randomness.
export function rng(seed: number): () => number {
    return () => {
        seed = (seed + 0x6d2b79f5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / UINT32;
    };
}
