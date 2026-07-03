// SHA-256 constants (first 32 bits of the fractional parts of the cube roots of the first 64 primes)
const K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
];

// Initial hash values (first 32 bits of the fractional parts of the square roots of the first 8 primes)
const H = [
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19
];

/**
 * 純 JS SHA-256 実装 (FIPS 180-4 準拠)
 * 入力: Uint8Array, 出力: Uint8Array(32)
 */
function sha256(message) {
    // Pre-processing: padding the message
    let bytes = message;
    const originalLength = bytes.length * 8; // length in bits
    
    // Append bit '1'
    bytes = new Uint8Array([...bytes, 0x80]);
    
    // Append k zeros, where k is the smallest non-negative solution to (l + 1 + k + 64) mod 512 = 0
    // We need at least 8 bytes (64 bits) for the length
    const lenMod = (bytes.length + 8) % 64;
    const zerosToAppend = lenMod === 0 ? 0 : 64 - lenMod;
    const zeros = new Uint8Array(zerosToAppend);
    bytes = new Uint8Array([...bytes, ...zeros]);
    
    // Append original length in bits as 64-bit big-endian
    const lengthBuffer = new Uint8Array(8);
    const view = new DataView(lengthBuffer.buffer);
    // Use BigInt for 64-bit length representation
    view.setBigUint64(0, BigInt(originalLength), false);
    
    bytes = new Uint8Array([...bytes, ...new Uint8Array(lengthBuffer)]);

    // Process the message in successive 512-bit (64-byte) chunks
    const chunks = bytes.length / 64;
    let hash = [...H];

    for (let i = 0; i < chunks; i++) {
        const chunk = bytes.slice(i * 64, (i + 1) * 64);
        
        // Prepare message schedule
        const w = new Array(64);
        for (let t = 0; t < 16; t++) {
            w[t] = (chunk[t * 4] << 24) | (chunk[t * 4 + 1] << 16) | (chunk[t * 4 + 2] << 8) | chunk[t * 4 + 3];
        }
        for (let t = 16; t < 64; t++) {
            const s0 = rightRotate(w[t-15], 7) ^ rightRotate(w[t-15], 18) ^ (w[t-15] >>> 3);
            const s1 = rightRotate(w[t-2], 17) ^ rightRotate(w[t-2], 19) ^ (w[t-2] >>> 10);
            w[t] = (w[t-16] + s0 + w[t-7] + s1) >>> 0;
        }

        // Initialize working variables
        let [a, b, c, d, e, f, g, h] = hash;

        // Compression function main loop
        for (let t = 0; t < 64; t++) {
            const S1 = rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25);
            const ch = (e & f) ^ (~e & g);
            const temp1 = (h + S1 + ch + K[t] + w[t]) >>> 0;
            const S0 = rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22);
            const maj = (a & b) ^ (a & c) ^ (b & c);
            const temp2 = (S0 + maj) >>> 0;

            h = g;
            g = f;
            f = e;
            e = (d + temp1) >>> 0;
            d = c;
            c = b;
            b = a;
            a = (temp1 + temp2) >>> 0;
        }

        // Add the compressed chunk to the current hash value
        hash[0] = (hash[0] + a) >>> 0;
        hash[1] = (hash[1] + b) >>> 0;
        hash[2] = (hash[2] + c) >>> 0;
        hash[3] = (hash[3] + d) >>> 0;
        hash[4] = (hash[4] + e) >>> 0;
        hash[5] = (hash[5] + f) >>> 0;
        hash[6] = (hash[6] + g) >>> 0;
        hash[7] = (hash[7] + h) >>> 0;
    }

    // Produce the final hash value (big-endian)
    const result = new Uint8Array(32);
    for (let i = 0; i < 8; i++) {
        result[i * 4] = (hash[i] >>> 24) & 0xff;
        result[i * 4 + 1] = (hash[i] >>> 16) & 0xff;
        result[i * 4 + 2] = (hash[i] >>> 8) & 0xff;
        result[i * 4 + 3] = hash[i] & 0xff;
    }
    
    return result;
}

// Right rotate helper
function rightRotate(value, amount) {
    return (value >>> amount) | (value << (32 - amount));
}

/**
 * SHA-256 ハッシュを n ビットに切り詰めて整数で返す
 * @param {Uint8Array} message
 * @param {number} bits - 8, 16, or 24
 * @returns {number}
 */
function truncatedHash(message, bits) {
    const hash = sha256(message);
    switch (bits) {
        case 8:
            return hash[0];
        case 16:
            return (hash[0] << 8) | hash[1];
        case 24:
            return (hash[0] << 16) | (hash[1] << 8) | hash[2];
        default:
            throw new Error(`Unsupported bit length: ${bits}`);
    }
}

/**
 * Generate random bytes
 * In browser Worker: uses self.crypto.getRandomValues
 * In Node.js: uses require('crypto').randomBytes
 */
function randomBytes(n) {
    if (typeof self !== 'undefined' && self.crypto && self.crypto.getRandomValues) {
        const buf = new Uint8Array(n);
        self.crypto.getRandomValues(buf);
        return buf;
    } else {
        // Node.js environment
        const crypto = require('crypto');
        return new Uint8Array(crypto.randomBytes(n));
    }
}

/**
 * 高速パス: 探索ループ専用のハッシュ計算
 * 入力は常にランダムな16バイト（=常に1ブロックにパディングされる）なので、
 * パディング済みブロックとワーキングバッファを使い回してアロケーションを避ける。
 */
const FAST_BLOCK = new Uint8Array(64);
FAST_BLOCK[16] = 0x80; // パディングの先頭ビット
FAST_BLOCK[63] = 0x80; // メッセージ長は常に 128bit = 0x80（16バイト固定入力のため）
const FAST_MSG_VIEW = FAST_BLOCK.subarray(0, 16);
const FAST_W = new Int32Array(64);
const FAST_HASH = new Int32Array(8);

function fillRandom(view) {
    if (typeof self !== 'undefined' && self.crypto && self.crypto.getRandomValues) {
        self.crypto.getRandomValues(view);
    } else {
        const crypto = require('crypto');
        view.set(crypto.randomBytes(view.length));
    }
}

function compressFast(block, hashState) {
    const w = FAST_W;
    for (let t = 0; t < 16; t++) {
        w[t] = (block[t * 4] << 24) | (block[t * 4 + 1] << 16) | (block[t * 4 + 2] << 8) | block[t * 4 + 3];
    }
    for (let t = 16; t < 64; t++) {
        const s0 = rightRotate(w[t - 15], 7) ^ rightRotate(w[t - 15], 18) ^ (w[t - 15] >>> 3);
        const s1 = rightRotate(w[t - 2], 17) ^ rightRotate(w[t - 2], 19) ^ (w[t - 2] >>> 10);
        w[t] = (w[t - 16] + s0 + w[t - 7] + s1) | 0;
    }

    let [a, b, c, d, e, f, g, h] = hashState;

    for (let t = 0; t < 64; t++) {
        const S1 = rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25);
        const ch = (e & f) ^ (~e & g);
        const temp1 = (h + S1 + ch + K[t] + w[t]) | 0;
        const S0 = rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22);
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const temp2 = (S0 + maj) | 0;

        h = g; g = f; f = e; e = (d + temp1) | 0;
        d = c; c = b; b = a; a = (temp1 + temp2) | 0;
    }

    hashState[0] = (hashState[0] + a) | 0;
    hashState[1] = (hashState[1] + b) | 0;
    hashState[2] = (hashState[2] + c) | 0;
    hashState[3] = (hashState[3] + d) | 0;
    hashState[4] = (hashState[4] + e) | 0;
    hashState[5] = (hashState[5] + f) | 0;
    hashState[6] = (hashState[6] + g) | 0;
    hashState[7] = (hashState[7] + h) | 0;
}

/**
 * ランダムな16バイト入力をハッシュ化し n ビットに切り詰めて返す（探索ループ専用の高速パス）
 * @param {number} bits - 8, 16, or 24
 * @returns {number}
 */
function fastHash(bits) {
    fillRandom(FAST_MSG_VIEW);
    FAST_HASH.set(H);
    compressFast(FAST_BLOCK, FAST_HASH);

    const w0 = FAST_HASH[0];
    switch (bits) {
        case 8:
            return (w0 >>> 24) & 0xff;
        case 16:
            return (w0 >>> 16) & 0xffff;
        case 24:
            return (w0 >>> 8) & 0xffffff;
        default:
            throw new Error(`Unsupported bit length: ${bits}`);
    }
}

/**
 * 衝突探索（Birthday Attack）
 * @param {number} bits - 8, 16, or 24
 * @returns {number} 衝突が見つかるまでの試行回数, or -1 if cancelled
 */
function collisionSearch(bits) {
    const seen = new Set();
    let count = 0;
    while (true) {
        if (cancelFlag) {
            return -1;
        }
        count++;
        const h = fastHash(bits);
        if (seen.has(h)) {
            return count;
        }
        seen.add(h);
    }
}

/**
 * 原像探索（Preimage Attack）
 * @param {number} bits - 8, 16, or 24
 * @param {number} trialIndex - current trial index (for progress reporting)
 * @param {number} totalTrials - total number of trials
 * @returns {number} 一致が見つかるまでの試行回数, or -1 if cancelled
 */
function preimageSearch(bits, trialIndex, totalTrials) {
    const target = Math.floor(Math.random() * (1 << bits));
    // 原像探索は幾何分布のため理論上は青天井になり得る。稀な外れ値で待ち時間が
    // 際限なく伸びないよう、理論値の2倍で打ち切る（打ち切り確率は約13.5%）。
    const maxAttempts = (1 << bits) * 2;
    let count = 0;
    while (true) {
        count++;
        const h = fastHash(bits);
        if (h === target || count >= maxAttempts) {
            return count;
        }

        // For 24-bit preimage, report progress every 10,000 hashes
        if (bits === 24 && count % 10000 === 0) {
            if (cancelFlag) {
                return -1;
            }
            postMessage({
                type: "progress",
                experimentType: "preimage",
                bits: bits,
                trialIndex: trialIndex,
                totalTrials: totalTrials,
                hashesComputed: count,
                hashesExpected: 1 << bits
            });
        }
    }
}

// Global cancel flag
let cancelFlag = false;

// Run experiment function
function runExperiment({ type, bits, trials }) {
    for (let i = 0; i < trials; i++) {
        if (cancelFlag) {
            postMessage({
                type: "cancelled",
                experimentType: type,
                bits: bits,
                completedTrials: i
            });
            return;
        }

        let count;
        if (type === "collision") {
            count = collisionSearch(bits);
        } else {
            count = preimageSearch(bits, i, trials);
        }

        if (count === -1) {
            // Cancelled inside search
            postMessage({
                type: "cancelled",
                experimentType: type,
                bits: bits,
                completedTrials: i
            });
            return;
        }

        postMessage({
            type: "trialResult",
            experimentType: type,
            bits: bits,
            trialIndex: i,
            totalTrials: trials,
            count: count
        });
    }

    postMessage({
        type: "done",
        experimentType: type,
        bits: bits
    });
}

/**
 * 原像探索を複数 Worker に分散するための1ワーカー分の探索処理
 * 全ワーカーが同じ target を共有し、最初に一致した時点で全体の探索が終了する。
 * @param {number} bits - 8, 16, or 24
 * @param {number} target - 探索対象のハッシュ値（全ワーカー共通）
 * @param {number} maxAttempts - このワーカーが担当する試行回数の上限
 */
function preimageSearchParallel(bits, target, maxAttempts) {
    let count = 0;
    while (count < maxAttempts) {
        count++;
        const h = fastHash(bits);
        if (h === target) {
            return { found: true, count };
        }
        if (count % 50000 === 0) {
            postMessage({ type: "parallelProgress", count });
        }
    }
    return { found: false, count };
}

// Message handler
if (typeof self !== 'undefined') {
    self.onmessage = function(e) {
        if (e.data.command === "cancel") {
            cancelFlag = true;
            return;
        }
        if (e.data.command === "run") {
            cancelFlag = false;
            runExperiment(e.data);
            return;
        }
        if (e.data.command === "preimageParallel") {
            const { bits, target, maxAttempts } = e.data;
            const result = preimageSearchParallel(bits, target, maxAttempts);
            postMessage({ type: "parallelDone", found: result.found, count: result.count });
        }
    };

    self.onerror = function(e) {
        postMessage({
            type: "error",
            message: e.message
        });
    };
}

// Export functions for Node.js testing
if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
        sha256,
        truncatedHash,
        randomBytes,
        collisionSearch,
        preimageSearch,
        rightRotate,
        // For testing purposes, expose cancelFlag
        get cancelFlag() { return cancelFlag; },
        set cancelFlag(value) { cancelFlag = value; }
    };
}
