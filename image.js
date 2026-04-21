/**
 * IMAGE COMPRESSION & DECOMPRESSION USING DCT
 * =============================================
 * Computer Vision Technique: Discrete Cosine Transform (DCT)
 * - Same core algorithm used in JPEG compression
 * - Converts pixel blocks from spatial domain → frequency domain
 * - High-frequency components (fine details) are discarded (lossy)
 * - Low-frequency components (major shapes/colors) are kept
 *
 * Pipeline:
 *   Input Image → Grayscale → Block Split (8x8) → DCT per block
 *   → Quantization (lossy step) → Save compressed
 *   → IDCT (Inverse DCT) → Reconstruct image → Show loss stats
 *
 * Usage:
 *   node image-compress.js <input-image> <quality 1-100>
 *   node image-compress.js photo.png 50
 *
 * Install deps first:
 *   npm install jimp
 */

const Jimp = require("jimp");
const fs = require("fs");
const path = require("path");

const BLOCK_SIZE = 8;

const args = process.argv.slice(2);
if (args.length < 2) {
  console.log(`
╔══════════════════════════════════════════════════╗
║      IMAGE COMPRESSOR USING DCT ALGORITHM        ║
╚══════════════════════════════════════════════════╝

Usage: node image-compress.js <image-path> <quality>
  quality: 1 (max compression) to 100 (no compression)

Example: node image-compress.js photo.png 50
`);
  process.exit(1);
}

const inputPath = args[0];
const quality = Math.max(1, Math.min(100, parseInt(args[1]) || 50));
const outputCompressed = "compressed_" + path.basename(inputPath, path.extname(inputPath)) + ".png";
const outputDecompressed = "decompressed_" + path.basename(inputPath, path.extname(inputPath)) + ".png";

// ─── DCT ───────────────────────────────────────────────────────────────────

function dct2D(block) {
  const N = BLOCK_SIZE;
  const result = Array.from({ length: N }, () => new Array(N).fill(0));
  for (let u = 0; u < N; u++) {
    for (let v = 0; v < N; v++) {
      let sum = 0;
      for (let x = 0; x < N; x++) {
        for (let y = 0; y < N; y++) {
          sum +=
            block[x][y] *
            Math.cos(((2 * x + 1) * u * Math.PI) / (2 * N)) *
            Math.cos(((2 * y + 1) * v * Math.PI) / (2 * N));
        }
      }
      const cu = u === 0 ? 1 / Math.sqrt(2) : 1;
      const cv = v === 0 ? 1 / Math.sqrt(2) : 1;
      result[u][v] = (2 / N) * cu * cv * sum;
    }
  }
  return result;
}

function idct2D(block) {
  const N = BLOCK_SIZE;
  const result = Array.from({ length: N }, () => new Array(N).fill(0));
  for (let x = 0; x < N; x++) {
    for (let y = 0; y < N; y++) {
      let sum = 0;
      for (let u = 0; u < N; u++) {
        for (let v = 0; v < N; v++) {
          const cu = u === 0 ? 1 / Math.sqrt(2) : 1;
          const cv = v === 0 ? 1 / Math.sqrt(2) : 1;
          sum +=
            cu * cv * block[u][v] *
            Math.cos(((2 * x + 1) * u * Math.PI) / (2 * N)) *
            Math.cos(((2 * y + 1) * v * Math.PI) / (2 * N));
        }
      }
      result[x][y] = (2 / N) * sum;
    }
  }
  return result;
}

function quantize(block, quality) {
  const N = BLOCK_SIZE;
  const step = Math.max(1, Math.round((100 - quality) / 5));
  const result = Array.from({ length: N }, () => new Array(N).fill(0));
  for (let u = 0; u < N; u++) {
    for (let v = 0; v < N; v++) {
      const freqPenalty = 1 + Math.floor((u + v) / 4);
      const q = step * freqPenalty;
      result[u][v] = Math.round(block[u][v] / q) * q;
    }
  }
  return result;
}

// ─── METRICS ───────────────────────────────────────────────────────────────

function mse(original, reconstructed) {
  let sum = 0;
  for (let i = 0; i < original.length; i++) {
    const diff = original[i] - reconstructed[i];
    sum += diff * diff;
  }
  return sum / original.length;
}

function psnr(mseVal) {
  if (mseVal === 0) return Infinity;
  return 10 * Math.log10((255 * 255) / mseVal);
}

function ssim(original, reconstructed) {
  const n = original.length;
  let muX = 0, muY = 0;
  for (let i = 0; i < n; i++) { muX += original[i]; muY += reconstructed[i]; }
  muX /= n; muY /= n;

  let sigX = 0, sigY = 0, sigXY = 0;
  for (let i = 0; i < n; i++) {
    sigX  += (original[i] - muX) ** 2;
    sigY  += (reconstructed[i] - muY) ** 2;
    sigXY += (original[i] - muX) * (reconstructed[i] - muY);
  }
  sigX /= n; sigY /= n; sigXY /= n;

  const C1 = (0.01 * 255) ** 2;
  const C2 = (0.03 * 255) ** 2;
  return ((2 * muX * muY + C1) * (2 * sigXY + C2)) /
         ((muX ** 2 + muY ** 2 + C1) * (sigX + sigY + C2));
}

// ─── TERMINAL HELPERS ──────────────────────────────────────────────────────

function bar(value, max, width = 30, color = "") {
  const filled = Math.round((value / max) * width);
  const empty = width - filled;
  const reset = "\x1b[0m";
  return color + "█".repeat(filled) + reset + "░".repeat(empty);
}

const C = {
  green:   (s) => `\x1b[32m${s}\x1b[0m`,
  cyan:    (s) => `\x1b[36m${s}\x1b[0m`,
  yellow:  (s) => `\x1b[33m${s}\x1b[0m`,
  red:     (s) => `\x1b[31m${s}\x1b[0m`,
  bold:    (s) => `\x1b[1m${s}\x1b[0m`,
  dim:     (s) => `\x1b[2m${s}\x1b[0m`,
  magenta: (s) => `\x1b[35m${s}\x1b[0m`,
};

// ─── MAIN ──────────────────────────────────────────────────────────────────

async function main() {
  console.log(`
${C.bold("╔══════════════════════════════════════════════════════════╗")}
${C.bold("║")}   ${C.cyan("IMAGE COMPRESSION USING DCT (Discrete Cosine Transform)")}  ${C.bold("║")}
${C.bold("║")}   ${C.dim("Same algorithm used in JPEG — frequency domain compression")} ${C.bold("║")}
${C.bold("╚══════════════════════════════════════════════════════════╝")}
`);

  // STEP 1: Load
  console.log(C.bold("STEP 1: Loading Image"));
  console.log(C.dim("────────────────────────────────────"));
  if (!fs.existsSync(inputPath)) {
    console.log(C.red(`✗ File not found: ${inputPath}`));
    process.exit(1);
  }
  const image = await Jimp.read(inputPath);
  const originalSize = fs.statSync(inputPath).size;
  const W = image.bitmap.width;
  const H = image.bitmap.height;
  console.log(`  File       : ${C.yellow(inputPath)}`);
  console.log(`  Dimensions : ${C.cyan(W + " x " + H + " px")}`);
  console.log(`  File size  : ${C.cyan((originalSize / 1024).toFixed(2) + " KB")}`);
  console.log(`  Quality    : ${C.yellow(quality + "/100")} (${quality < 30 ? C.red("High Compression") : quality < 70 ? C.yellow("Medium Compression") : C.green("Low Compression")})`);
  console.log();

  // STEP 2: Grayscale
  console.log(C.bold("STEP 2: Converting to Grayscale"));
  console.log(C.dim("────────────────────────────────────"));
  console.log(`  ${C.dim("Technique: Luminance extraction  Y = 0.299R + 0.587G + 0.114B")}`);
  image.grayscale();
  const pixels = [];
  for (let y = 0; y < H; y++) {
    const row = [];
    for (let x = 0; x < W; x++) {
      const idx = image.getPixelColor(x, y);
      const r = (idx >>> 24) & 0xff;
      row.push(r);
    }
    pixels.push(row);
  }
  console.log(`  ✓ Converted ${C.cyan(W * H + " pixels")} to grayscale`);
  console.log();

  // STEP 3: DCT Compression
  console.log(C.bold("STEP 3: DCT Compression (Block Processing)"));
  console.log(C.dim("────────────────────────────────────"));
  console.log(`  ${C.dim("Technique: 2D-DCT on 8×8 pixel blocks → Quantization")}`);
  console.log(`  ${C.dim("Each block transforms spatial data into frequency coefficients")}`);
  console.log(`  ${C.dim("Quantization discards high-frequency detail (lossy step)")}`);
  console.log();

  const paddedH = Math.ceil(H / BLOCK_SIZE) * BLOCK_SIZE;
  const paddedW = Math.ceil(W / BLOCK_SIZE) * BLOCK_SIZE;
  const padded = Array.from({ length: paddedH }, (_, y) =>
    Array.from({ length: paddedW }, (_, x) => (y < H && x < W ? pixels[y][x] : 0))
  );

  const compressedBlocks = [];
  const blocksY = paddedH / BLOCK_SIZE;
  const blocksX = paddedW / BLOCK_SIZE;
  const barLen = 40;

  for (let by = 0; by < blocksY; by++) {
    const rowBlocks = [];
    for (let bx = 0; bx < blocksX; bx++) {
      const block = Array.from({ length: BLOCK_SIZE }, (_, i) =>
        Array.from({ length: BLOCK_SIZE }, (_, j) =>
          padded[by * BLOCK_SIZE + i][bx * BLOCK_SIZE + j]
        )
      );
      const shifted = block.map(row => row.map(v => v - 128));
      const dctBlock = dct2D(shifted);
      const quantized = quantize(dctBlock, quality);
      rowBlocks.push(quantized);
    }
    compressedBlocks.push(rowBlocks);
    const progress = Math.round(((by + 1) / blocksY) * barLen);
    process.stdout.write("\r  Processing blocks: [" + C.green("█".repeat(progress)) + "░".repeat(barLen - progress) + `] ${by + 1}/${blocksY} rows`);
  }
  console.log(`\n  ✓ Applied DCT + Quantization to ${C.cyan((blocksY * blocksX) + " blocks")}`);
  console.log();

  // STEP 4: Transmit
  console.log(C.bold("STEP 4: Transmitting Compressed Data"));
  console.log(C.dim("────────────────────────────────────"));
  const compressedData = JSON.stringify({ width: W, height: H, quality, blocks: compressedBlocks });
  const compressedBytes = Buffer.byteLength(compressedData, "utf8");
  fs.writeFileSync(outputCompressed + ".dat", compressedData);
  const compressionRatio = originalSize / compressedBytes;
  const spaceSaved = ((1 - compressedBytes / originalSize) * 100).toFixed(1);
  console.log(`  Original size      : ${C.yellow((originalSize / 1024).toFixed(2) + " KB")}`);
  console.log(`  Compressed size    : ${C.cyan((compressedBytes / 1024).toFixed(2) + " KB")}`);
  console.log(`  Compression ratio  : ${C.green(compressionRatio.toFixed(2) + "x")}`);
  console.log(`  Space saved        : ${C.green(spaceSaved + "%")}  ${bar(parseFloat(spaceSaved), 100, 30, "\x1b[32m")}`);
  console.log(`  Saved to           : ${C.dim(outputCompressed + ".dat")}`);
  console.log();

  // STEP 5: Decompress
  console.log(C.bold("STEP 5: Decompression at Receiver (Inverse DCT)"));
  console.log(C.dim("────────────────────────────────────"));
  console.log(`  ${C.dim("Technique: 2D-IDCT to reconstruct pixel values from frequency blocks")}`);
  console.log();

  const reconstructed = Array.from({ length: paddedH }, () => new Array(paddedW).fill(0));
  for (let by = 0; by < blocksY; by++) {
    for (let bx = 0; bx < blocksX; bx++) {
      const idctBlock = idct2D(compressedBlocks[by][bx]);
      for (let i = 0; i < BLOCK_SIZE; i++) {
        for (let j = 0; j < BLOCK_SIZE; j++) {
          const val = Math.round(idctBlock[i][j] + 128);
          reconstructed[by * BLOCK_SIZE + i][bx * BLOCK_SIZE + j] = Math.max(0, Math.min(255, val));
        }
      }
    }
    const progress = Math.round(((by + 1) / blocksY) * barLen);
    process.stdout.write("\r  Reconstructing: [" + C.cyan("█".repeat(progress)) + "░".repeat(barLen - progress) + `] ${by + 1}/${blocksY} rows`);
  }
  console.log("\n  ✓ Image reconstructed via IDCT\n");

  const outImg = new Jimp(W, H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const v = reconstructed[y][x];
      outImg.setPixelColor(Jimp.rgbaToInt(v, v, v, 255), x, y);
    }
  await outImg.writeAsync(outputDecompressed);

  // STEP 6: Loss Analysis
  console.log(C.bold("STEP 6: Loss Analysis (Original vs Reconstructed)"));
  console.log(C.dim("────────────────────────────────────────────────────────────"));

  const origFlat = pixels.flat();
  const recFlat = [];
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++)
      recFlat.push(reconstructed[y][x]);

  const mseVal  = mse(origFlat, recFlat);
  const psnrVal = psnr(mseVal);
  const ssimVal = ssim(origFlat, recFlat);

  let maxDiff = 0, totalDiff = 0;
  const diffHist = new Array(10).fill(0);
  for (let i = 0; i < origFlat.length; i++) {
    const d = Math.abs(origFlat[i] - recFlat[i]);
    maxDiff = Math.max(maxDiff, d);
    totalDiff += d;
    diffHist[Math.min(9, Math.floor(d / 25))]++;
  }
  const avgDiff = totalDiff / origFlat.length;

  console.log();
  const mseColor = mseVal < 50 ? C.green : mseVal < 200 ? C.yellow : C.red;
  console.log(`  MSE (Mean Squared Error)   : ${mseColor(mseVal.toFixed(4))}  ${mseVal < 50 ? C.green("Excellent") : mseVal < 200 ? C.yellow("Acceptable") : C.red("High Loss")}`);

  const psnrStr = isFinite(psnrVal) ? psnrVal.toFixed(2) + " dB" : "∞ (no loss)";
  const psnrColor = psnrVal > 40 ? C.green : psnrVal > 30 ? C.yellow : C.red;
  console.log(`  PSNR (Peak Signal-to-Noise): ${psnrColor(psnrStr)}  ${psnrVal > 40 ? C.green(">40dB = Excellent") : psnrVal > 30 ? C.yellow("30-40dB = Good") : C.red("<30dB = Poor")}`);

  const ssimColor = ssimVal > 0.95 ? C.green : ssimVal > 0.85 ? C.yellow : C.red;
  console.log(`  SSIM (Structural Similarity): ${ssimColor(ssimVal.toFixed(6))}  ${ssimVal > 0.95 ? C.green("Near identical") : ssimVal > 0.85 ? C.yellow("Noticeable diff") : C.red("Significant loss")}`);
  console.log(`  Avg Pixel Difference       : ${C.yellow(avgDiff.toFixed(4))} per pixel`);
  console.log(`  Max Pixel Difference       : ${C.yellow(maxDiff)} (worst single pixel)`);
  console.log();

  console.log(`  ${C.bold("Pixel Error Histogram:")}`);
  const labels = ["0-24","25-49","50-74","75-99","100-124","125-149","150-174","175-199","200-224","225-255"];
  for (let i = 0; i < 10; i++) {
    const pct = (diffHist[i] / origFlat.length) * 100;
    const col = i < 2 ? C.green : i < 4 ? C.yellow : C.red;
    console.log(`    ${labels[i].padEnd(8)} ${col(bar(pct, 100, 25))} ${pct.toFixed(2)}%`);
  }

  console.log();
  console.log(`  Decompressed image saved → ${C.cyan(outputDecompressed)}`);
  console.log();
  console.log(C.bold("╔══════════════════════════════════════════════════════════╗"));
  console.log(`${C.bold("║")} ${C.cyan("TECHNIQUES USED:")}                                          ${C.bold("║")}`);
  console.log(`${C.bold("║")}  1. ${C.yellow("Grayscale Conversion")}  – Y = 0.299R + 0.587G + 0.114B   ${C.bold("║")}`);
  console.log(`${C.bold("║")}  2. ${C.yellow("2D-DCT")}                – Spatial → Frequency domain      ${C.bold("║")}`);
  console.log(`${C.bold("║")}  3. ${C.yellow("Quantization")}          – Lossy coefficient rounding      ${C.bold("║")}`);
  console.log(`${C.bold("║")}  4. ${C.yellow("2D-IDCT")}               – Reconstruct pixels at receiver  ${C.bold("║")}`);
  console.log(`${C.bold("║")}  5. ${C.yellow("MSE / PSNR / SSIM")}     – Perceptual loss metrics         ${C.bold("║")}`);
  console.log(C.bold("╚══════════════════════════════════════════════════════════╝"));
  console.log();
}

main().catch(err => {
  console.error(C.red("Error: ") + err.message);
  process.exit(1);
});