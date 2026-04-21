/**
 * AUDIO COMPRESSION & DECOMPRESSION USING DCT
 * =============================================
 * Supports: MP3 input (auto-converts to WAV via ffmpeg)
 * Technique: 1D Discrete Cosine Transform (DCT)
 * Pipeline:
 *   MP3 Input → Convert to WAV → Block Split (1024 samples)
 *   → 1D-DCT → Quantization (lossy) → Simulate Chat Send
 *   → 1D-IDCT → Reconstruct WAV → Loss Analysis
 *
 * Usage:
 *   node audio-compress.js audio.mp3 50
 *
 * Install:
 *   npm install wav
 *   ffmpeg must be installed:
 *     Windows : https://ffmpeg.org/download.html  (add to PATH)
 *     Mac     : brew install ffmpeg
 *     Linux   : sudo apt install ffmpeg
 */

const fs            = require("fs");
const path          = require("path");
const wav           = require("wav");
const { execSync }  = require("child_process");

// ─── CONFIG ────────────────────────────────────────────────────────────────
const BLOCK_SIZE = 1024;

// ─── ARGS ──────────────────────────────────────────────────────────────────
const args = process.argv.slice(2);
if (args.length < 2) {
  console.log(`
╔══════════════════════════════════════════════════╗
║    AUDIO COMPRESSOR USING DCT (MP3 Supported)    ║
║    Simulates WhatsApp / Telegram Voice Messages  ║
╚══════════════════════════════════════════════════╝

Usage  : node audio-compress.js <audio.mp3> <quality>
Quality: 1 (max compression) → 100 (no compression)
Example: node audio-compress.js audio.mp3 50
`);
  process.exit(1);
}

const inputPath  = args[0];
const quality    = Math.max(1, Math.min(100, parseInt(args[1]) || 50));
const baseName   = path.basename(inputPath, path.extname(inputPath));
const compressedPath   = `compressed_${baseName}.dat`;
const decompressedPath = `decompressed_${baseName}.wav`;

// ─── TERMINAL HELPERS ──────────────────────────────────────────────────────
const C = {
  green:   (s) => `\x1b[32m${s}\x1b[0m`,
  cyan:    (s) => `\x1b[36m${s}\x1b[0m`,
  yellow:  (s) => `\x1b[33m${s}\x1b[0m`,
  red:     (s) => `\x1b[31m${s}\x1b[0m`,
  bold:    (s) => `\x1b[1m${s}\x1b[0m`,
  dim:     (s) => `\x1b[2m${s}\x1b[0m`,
};

function bar(value, max, width = 30, colorCode = "\x1b[32m") {
  const filled = Math.min(width, Math.round((value / max) * width));
  return colorCode + "█".repeat(filled) + "\x1b[0m" + "░".repeat(width - filled);
}

// ─── MP3 → WAV CONVERTER ───────────────────────────────────────────────────
function convertMp3ToWav(mp3Path) {
  const wavPath = mp3Path.replace(/\.[^.]+$/, "_converted.wav");

  // Check ffmpeg exists
  try {
    execSync("ffmpeg -version", { stdio: "ignore" });
  } catch {
    console.log(C.red("  ✗ ffmpeg not found on your system!"));
    console.log(C.yellow("  Please install ffmpeg:"));
    console.log(C.dim("    Windows : https://ffmpeg.org/download.html  → add bin folder to PATH"));
    console.log(C.dim("    Mac     : brew install ffmpeg"));
    console.log(C.dim("    Linux   : sudo apt install ffmpeg"));
    process.exit(1);
  }

  console.log(`  Input MP3  : ${C.yellow(mp3Path)}`);
  console.log(`  Converting : MP3 → WAV (16-bit, mono, 44100 Hz)`);

  // Convert: mono, 44100Hz, 16-bit signed PCM
  execSync(
    `ffmpeg -y -i "${mp3Path}" -ac 1 -ar 44100 -sample_fmt s16 "${wavPath}"`,
    { stdio: "ignore" }
  );

  console.log(`  ${C.green("✓")} Converted  → ${C.cyan(wavPath)}`);
  return wavPath;
}

// ─── WAV READER ────────────────────────────────────────────────────────────
function readWav(filePath) {
  return new Promise((resolve, reject) => {
    const reader = new wav.Reader();
    const chunks = [];
    let format   = null;

    reader.on("format", (fmt) => { format = fmt; });
    reader.on("data",   (chunk) => chunks.push(chunk));
    reader.on("end", () => {
      if (!format) return reject(new Error("Could not read WAV format"));
      const buffer  = Buffer.concat(chunks);
      const samples = [];
      const bps     = format.bitDepth / 8;
      for (let i = 0; i < buffer.length; i += bps * format.channels) {
        if (format.bitDepth === 16) samples.push(buffer.readInt16LE(i));
        else if (format.bitDepth === 8)  samples.push(buffer.readUInt8(i) - 128);
        else if (format.bitDepth === 32) samples.push(buffer.readInt32LE(i));
      }
      resolve({ samples, format });
    });
    reader.on("error", reject);
    fs.createReadStream(filePath).pipe(reader);
  });
}

// ─── WAV WRITER ────────────────────────────────────────────────────────────
function writeWav(filePath, samples, format) {
  return new Promise((resolve, reject) => {
    const writer = new wav.FileWriter(filePath, {
      channels:   1,
      sampleRate: format.sampleRate,
      bitDepth:   16,
    });
    const buffer = Buffer.alloc(samples.length * 2);
    for (let i = 0; i < samples.length; i++) {
      buffer.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(samples[i]))), i * 2);
    }
    writer.on("finish", resolve);
    writer.on("error",  reject);
    writer.end(buffer);
  });
}

// ─── 1D DCT ────────────────────────────────────────────────────────────────
function dct1D(block) {
  const N = block.length;
  const out = new Array(N).fill(0);
  for (let u = 0; u < N; u++) {
    let sum = 0;
    for (let x = 0; x < N; x++)
      sum += block[x] * Math.cos(((2 * x + 1) * u * Math.PI) / (2 * N));
    const cu = u === 0 ? 1 / Math.sqrt(2) : 1;
    out[u] = Math.sqrt(2 / N) * cu * sum;
  }
  return out;
}

// ─── 1D IDCT ───────────────────────────────────────────────────────────────
function idct1D(block) {
  const N = block.length;
  const out = new Array(N).fill(0);
  for (let x = 0; x < N; x++) {
    let sum = 0;
    for (let u = 0; u < N; u++) {
      const cu = u === 0 ? 1 / Math.sqrt(2) : 1;
      sum += cu * block[u] * Math.cos(((2 * x + 1) * u * Math.PI) / (2 * N));
    }
    out[x] = Math.sqrt(2 / N) * sum;
  }
  return out;
}

// ─── QUANTIZATION (lossy step) ─────────────────────────────────────────────
function quantize(block, quality) {
  const N    = block.length;
  const step = Math.max(1, Math.round((100 - quality) * 5));
  return block.map((val, u) => {
    const freqPenalty = 1 + Math.floor(u / (N / 8));
    const q = step * freqPenalty;
    return Math.round(val / q) * q;
  });
}

// ─── METRICS ───────────────────────────────────────────────────────────────
function mse(a, b) {
  const len = Math.min(a.length, b.length);
  let sum = 0;
  for (let i = 0; i < len; i++) sum += (a[i] - b[i]) ** 2;
  return sum / len;
}

function psnr(mseVal, maxVal = 32768) {
  return mseVal === 0 ? Infinity : 10 * Math.log10((maxVal * maxVal) / mseVal);
}

function snr(a, b) {
  let sig = 0, noise = 0;
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i++) {
    sig   += a[i] ** 2;
    noise += (a[i] - b[i]) ** 2;
  }
  return noise === 0 ? Infinity : 10 * Math.log10(sig / noise);
}

// ─── SIMULATE CHAT SEND ────────────────────────────────────────────────────
function simulateChatSend(compressedBytes) {
  const barLen = 40;
  return new Promise((resolve) => {
    console.log(`  ${C.dim("[ Simulating WhatsApp / Telegram voice message upload ]")}`);
    console.log();
    let progress = 0;
    const interval = setInterval(() => {
      progress = Math.min(100, progress + 4);
      const filled = Math.round((progress / 100) * barLen);
      process.stdout.write(
        `\r  ${C.cyan("Uploading")} [${C.green("█".repeat(filled))}${"░".repeat(barLen - filled)}] ` +
        `${progress}%  ${((compressedBytes * progress) / 100 / 1024).toFixed(1)} KB / ${(compressedBytes / 1024).toFixed(1)} KB`
      );
      if (progress === 100) {
        clearInterval(interval);
        console.log(`\n  ${C.green("✓ Voice message delivered to receiver!")}`);
        resolve();
      }
    }, 50);
  });
}

// ─── MAIN ──────────────────────────────────────────────────────────────────
async function main() {
  console.log(`
${C.bold("╔══════════════════════════════════════════════════════════════╗")}
${C.bold("║")}  ${C.cyan("AUDIO COMPRESSION USING DCT  (Like WhatsApp Voice Messages)")}  ${C.bold("║")}
${C.bold("║")}  ${C.dim("Discrete Cosine Transform — same core idea as MP3/AAC codec")} ${C.bold("║")}
${C.bold("╚══════════════════════════════════════════════════════════════╝")}
`);

  // ── STEP 1: Check & Convert MP3 → WAV ───────────────────────────────────
  console.log(C.bold("STEP 1: Loading Audio File"));
  console.log(C.dim("────────────────────────────────────────"));

  if (!fs.existsSync(inputPath)) {
    console.log(C.red(`  ✗ File not found: ${inputPath}`));
    console.log(C.yellow(`  Put your .mp3 file in the same folder as this script`));
    process.exit(1);
  }

  const ext = path.extname(inputPath).toLowerCase();
  let wavPath = inputPath;

  if (ext === ".mp3") {
    wavPath = convertMp3ToWav(inputPath);
  } else if (ext !== ".wav") {
    console.log(C.red(`  ✗ Unsupported format: ${ext}. Use .mp3 or .wav`));
    process.exit(1);
  }

  const { samples, format } = await readWav(wavPath);
  const originalSize = fs.statSync(inputPath).size;
  const duration     = (samples.length / format.sampleRate).toFixed(2);

  console.log(`  Sample Rate  : ${C.cyan(format.sampleRate + " Hz")}`);
  console.log(`  Bit Depth    : ${C.cyan("16 bit")}`);
  console.log(`  Total Samples: ${C.cyan(samples.length.toLocaleString())}`);
  console.log(`  Duration     : ${C.cyan(duration + " seconds")}`);
  console.log(`  File Size    : ${C.cyan((originalSize / 1024).toFixed(2) + " KB")}`);
  console.log(`  Quality Set  : ${C.yellow(quality + "/100")} → ${
    quality < 30 ? C.red("High Compression (more loss)") :
    quality < 70 ? C.yellow("Medium Compression") :
                   C.green("Low Compression (less loss)")
  }`);
  console.log();

  // ── STEP 2: Split into Blocks ────────────────────────────────────────────
  console.log(C.bold("STEP 2: Splitting Audio into Frames"));
  console.log(C.dim("────────────────────────────────────────"));
  console.log(`  ${C.dim("Technique : Frame-based processing (same concept as MP3)")}`);
  console.log(`  ${C.dim("Frame size: " + BLOCK_SIZE + " samples = " + (BLOCK_SIZE / format.sampleRate * 1000).toFixed(1) + " ms per frame")}`);

  const paddedLen  = Math.ceil(samples.length / BLOCK_SIZE) * BLOCK_SIZE;
  const padded     = [...samples];
  while (padded.length < paddedLen) padded.push(0);
  const totalBlocks = paddedLen / BLOCK_SIZE;

  console.log(`  Total frames: ${C.cyan(totalBlocks + " frames × " + BLOCK_SIZE + " samples")}`);
  console.log();

  // ── STEP 3: DCT + Quantization ───────────────────────────────────────────
  console.log(C.bold("STEP 3: Applying 1D-DCT + Quantization (Sender Side)"));
  console.log(C.dim("────────────────────────────────────────"));
  console.log(`  ${C.dim("1D-DCT      : Converts time-domain samples → frequency coefficients")}`);
  console.log(`  ${C.dim("Quantization: Rounds off high-freq coefficients → this is the LOSSY step")}`);
  console.log(`  ${C.dim("High frequencies = fine audio detail → discarded more aggressively")}`);
  console.log();

  const compressedBlocks = [];
  const barLen = 40;

  for (let b = 0; b < totalBlocks; b++) {
    const block     = padded.slice(b * BLOCK_SIZE, (b + 1) * BLOCK_SIZE);
    const dctBlock  = dct1D(block);
    const quantized = quantize(dctBlock, quality);
    compressedBlocks.push(quantized);

    const progress = Math.round(((b + 1) / totalBlocks) * barLen);
    process.stdout.write(
      `\r  Compressing: [${C.green("█".repeat(progress))}${"░".repeat(barLen - progress)}] ${b + 1}/${totalBlocks} frames`
    );
  }
  console.log(`\n  ${C.green("✓")} DCT + Quantization done on ${C.cyan(totalBlocks + " frames")}`);
  console.log();

  // ── STEP 4: Simulate Chat System Sending ─────────────────────────────────
  console.log(C.bold("STEP 4: Sending Voice Message (Chat System Simulation)"));
  console.log(C.dim("────────────────────────────────────────"));

  const payload        = JSON.stringify({ sampleRate: format.sampleRate, originalLength: samples.length, quality, blocks: compressedBlocks });
  const compressedBytes = Buffer.byteLength(payload, "utf8");
  fs.writeFileSync(compressedPath, payload);

  const compressionRatio = originalSize / compressedBytes;
  const spaceSaved       = ((1 - compressedBytes / originalSize) * 100).toFixed(1);

  console.log(`  Original size    : ${C.yellow((originalSize / 1024).toFixed(2) + " KB")}`);
  console.log(`  Compressed size  : ${C.cyan((compressedBytes / 1024).toFixed(2) + " KB")}`);
  console.log(`  Compression ratio: ${C.green(compressionRatio.toFixed(2) + "x smaller")}`);
  console.log(`  Space saved      : ${C.green(spaceSaved + "%")}  ${bar(parseFloat(spaceSaved), 100, 30, "\x1b[32m")}`);
  console.log();

  await simulateChatSend(compressedBytes);
  console.log();

  // ── STEP 5: Decompress at Receiver (IDCT) ────────────────────────────────
  console.log(C.bold("STEP 5: Receiver Decompresses Audio (Inverse DCT)"));
  console.log(C.dim("────────────────────────────────────────"));
  console.log(`  ${C.dim("1D-IDCT: Converts frequency coefficients back → time-domain audio samples")}`);
  console.log();

  const reconstructed = [];
  for (let b = 0; b < totalBlocks; b++) {
    reconstructed.push(...idct1D(compressedBlocks[b]));
    const progress = Math.round(((b + 1) / totalBlocks) * barLen);
    process.stdout.write(
      `\r  Decompressing: [${C.cyan("█".repeat(progress))}${"░".repeat(barLen - progress)}] ${b + 1}/${totalBlocks} frames`
    );
  }

  const finalSamples = reconstructed.slice(0, samples.length);
  console.log(`\n  ${C.green("✓")} Audio reconstructed via IDCT`);

  await writeWav(decompressedPath, finalSamples, format);
  console.log(`  ${C.green("✓")} Saved decompressed audio → ${C.cyan(decompressedPath)}`);
  console.log();

  // ── STEP 6: Loss Analysis ─────────────────────────────────────────────────
  console.log(C.bold("STEP 6: Loss Analysis — Original vs Reconstructed"));
  console.log(C.dim("────────────────────────────────────────────────────────────────"));

  const mseVal  = mse(samples, finalSamples);
  const psnrVal = psnr(mseVal);
  const snrVal  = snr(samples, finalSamples);

  let maxDiff = 0, totalDiff = 0;
  const diffHist = new Array(10).fill(0);
  for (let i = 0; i < samples.length; i++) {
    const d = Math.abs(samples[i] - finalSamples[i]);
    maxDiff    = Math.max(maxDiff, d);
    totalDiff += d;
    diffHist[Math.min(9, Math.floor((d / 32768) * 10))]++;
  }
  const avgDiff = totalDiff / samples.length;

  console.log();
  const mseColor  = mseVal  < 100000  ? C.green : mseVal  < 5000000 ? C.yellow : C.red;
  const psnrColor = psnrVal > 40      ? C.green : psnrVal > 25      ? C.yellow : C.red;
  const snrColor  = snrVal  > 30      ? C.green : snrVal  > 20      ? C.yellow : C.red;

  console.log(`  MSE  (Mean Squared Error)    : ${mseColor(mseVal.toFixed(2))}  → ${mseVal < 100000 ? C.green("Excellent") : mseVal < 5000000 ? C.yellow("Acceptable") : C.red("High Loss")}`);
  console.log(`  PSNR (Peak Signal-to-Noise)  : ${psnrColor(isFinite(psnrVal) ? psnrVal.toFixed(2)+" dB" : "∞ (lossless)")}  → ${psnrVal > 40 ? C.green("Excellent >40dB") : psnrVal > 25 ? C.yellow("Good 25-40dB") : C.red("Poor <25dB")}`);
  console.log(`  SNR  (Signal-to-Noise Ratio) : ${snrColor(isFinite(snrVal)  ? snrVal.toFixed(2)+" dB"  : "∞ (lossless)")}  → ${snrVal > 30  ? C.green("High fidelity")  : snrVal > 20  ? C.yellow("Acceptable")  : C.red("Noticeable distortion")}`);
  console.log(`  Avg Sample Difference        : ${C.yellow(avgDiff.toFixed(2))} out of ±32768`);
  console.log(`  Max Sample Difference        : ${C.yellow(maxDiff)} (worst single sample)`);
  console.log();

  console.log(`  ${C.bold("Sample Error Histogram (how many samples had each error level):")}`);
  const labels = ["0-10%","10-20%","20-30%","30-40%","40-50%","50-60%","60-70%","70-80%","80-90%","90-100%"];
  for (let i = 0; i < 10; i++) {
    const pct = (diffHist[i] / samples.length) * 100;
    const col = i < 2 ? C.green : i < 5 ? C.yellow : C.red;
    console.log(`    ${labels[i].padEnd(10)} ${col(bar(pct, 100, 28))} ${pct.toFixed(2)}%`);
  }

  console.log();
  console.log(C.bold("╔══════════════════════════════════════════════════════════════╗"));
  console.log(`${C.bold("║")}            ${C.cyan("CHAT SYSTEM VOICE MESSAGE SUMMARY")}                 ${C.bold("║")}`);
  console.log(`${C.bold("║")}  ${C.yellow("Sender")}   → Uploaded   : ${(originalSize/1024).toFixed(1).padEnd(8)} KB  (${duration}s audio)       ${C.bold("║")}`);
  console.log(`${C.bold("║")}  ${C.green("Network")}  → Transmitted: ${(compressedBytes/1024).toFixed(1).padEnd(8)} KB  (${compressionRatio.toFixed(2)}x compressed)    ${C.bold("║")}`);
  console.log(`${C.bold("║")}  ${C.cyan("Receiver")} → Played back: Reconstructed via IDCT               ${C.bold("║")}`);
  console.log(`${C.bold("║")}  Loss → PSNR: ${(isFinite(psnrVal)?psnrVal.toFixed(2)+"dB":"∞").padEnd(10)} SNR: ${(isFinite(snrVal)?snrVal.toFixed(2)+"dB":"∞").padEnd(12)}             ${C.bold("║")}`);
  console.log(C.bold("╚══════════════════════════════════════════════════════════════╝"));

  console.log();
  console.log(C.bold("╔══════════════════════════════════════════════════════════════╗"));
  console.log(`${C.bold("║")} ${C.cyan("SIGNAL PROCESSING TECHNIQUES USED:")}                          ${C.bold("║")}`);
  console.log(`${C.bold("║")}  1. ${C.yellow("MP3 → WAV Conversion")} – ffmpeg decodes MP3 to raw PCM       ${C.bold("║")}`);
  console.log(`${C.bold("║")}  2. ${C.yellow("Frame Blocking")}       – Audio split into 1024-sample frames ${C.bold("║")}`);
  console.log(`${C.bold("║")}  3. ${C.yellow("1D-DCT")}               – Time domain → Frequency domain      ${C.bold("║")}`);
  console.log(`${C.bold("║")}  4. ${C.yellow("Quantization")}         – Lossy high-freq coefficient drop    ${C.bold("║")}`);
  console.log(`${C.bold("║")}  5. ${C.yellow("1D-IDCT")}              – Frequency → Time domain (playback)  ${C.bold("║")}`);
  console.log(`${C.bold("║")}  6. ${C.yellow("MSE / PSNR / SNR")}     – Audio quality loss metrics          ${C.bold("║")}`);
  console.log(C.bold("╚══════════════════════════════════════════════════════════════╝"));
  console.log();
}

main().catch((err) => {
  console.error(C.red("\nError: ") + err.message);
  process.exit(1);
});
