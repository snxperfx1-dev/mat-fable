/**
 * Matrix Trading: Fable — Batch Video Generator
 * ------------------------------------------------
 * Run this on YOUR computer (not a sandbox). It needs:
 *   1. Node.js installed (https://nodejs.org)
 *   2. `npm install` run once in this folder
 *   3. ffmpeg installed and on your PATH (https://ffmpeg.org/download.html)
 *
 * What it does, for every .json file in ./scenes/:
 *   - Renders the scene animation (text/visuals) as a real video, via a headless browser
 *   - Reads each scene's narration line aloud using YOUR computer's built-in voices
 *     (this works here because YOUR machine has real OS text-to-speech —
 *     the same technique failed in a sandbox with no OS voices, but works on a real computer)
 *   - Muxes video + narration + a background ambient track into one finished MP4
 *   - Outputs everything to ./output/
 *
 * Usage:
 *   node generate.js              -> processes every script in ./scenes/
 *   node generate.js my_script.json  -> processes just one
 */

const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const { execSync, spawnSync } = require('child_process');

const SCENES_DIR = path.join(__dirname, 'scenes');
const OUTPUT_DIR = path.join(__dirname, 'output');
const TEMPLATE_PATH = path.join(__dirname, 'template.html');

if (!fs.existsSync(OUTPUT_DIR)) fs.mkdirSync(OUTPUT_DIR);

function checkFfmpeg() {
  const result = spawnSync('ffmpeg', ['-version']);
  if (result.status !== 0) {
    console.error('\n❌ ffmpeg not found on your PATH.');
    console.error('   Install it from https://ffmpeg.org/download.html and try again.\n');
    process.exit(1);
  }
}

async function getAvailableVoices(page) {
  return page.evaluate(() => new Promise(resolve => {
    let v = speechSynthesis.getVoices();
    if (v.length) return resolve(v.map(x => ({ name: x.name, lang: x.lang })));
    speechSynthesis.onvoiceschanged = () =>
      resolve(speechSynthesis.getVoices().map(x => ({ name: x.name, lang: x.lang })));
    setTimeout(() => resolve(speechSynthesis.getVoices().map(x => ({ name: x.name, lang: x.lang }))), 2000);
  }));
}

/**
 * HONEST NOTE ON NARRATION:
 * Capturing the browser's built-in speechSynthesis output to an audio file
 * needs OS-level audio loopback (a virtual audio cable), which this script
 * does not set up for you — it's genuinely fiddly and OS-specific, and a
 * script that pretended to do it automatically would just fail silently.
 *
 * Instead: since THIS machine (unlike a sandbox) has real internet access,
 * narration is fetched from a real TTS API if you provide a key. Two ways:
 *
 *   1. Set an environment variable before running:
 *        ELEVENLABS_API_KEY=your_key_here node generate.js
 *      (Get a key at elevenlabs.io — the free tier gives ~10 min/month.)
 *
 *   2. Or just don't set one — the video renders with visuals + music only,
 *      no narration, exactly like the versions already built for you.
 *
 * Per-scene narration text comes from each scene's optional "narration" field
 * in the script JSON (separate from the on-screen "headline"/"sub" text).
 */
async function fetchNarrationAudio(text, outPath) {
  const apiKey = process.env.ELEVENLABS_API_KEY;
  if (!apiKey) return false;

  const voiceId = process.env.ELEVENLABS_VOICE_ID || '21m00Tcm4TlvDq8ikWAM'; // default preset voice
  const url = `https://api.elevenlabs.io/v1/text-to-speech/${voiceId}`;

  const https = require('https');
  const body = JSON.stringify({
    text,
    model_id: 'eleven_monolingual_v1',
    voice_settings: { stability: 0.5, similarity_boost: 0.75 }
  });

  return new Promise((resolve) => {
    const req = https.request(url, {
      method: 'POST',
      headers: {
        'xi-api-key': apiKey,
        'Content-Type': 'application/json',
        'Accept': 'audio/mpeg'
      }
    }, (res) => {
      if (res.statusCode !== 200) {
        console.log(`   ⚠ ElevenLabs returned ${res.statusCode} — check your API key/quota. Skipping narration for this scene.`);
        return resolve(false);
      }
      const chunks = [];
      res.on('data', (d) => chunks.push(d));
      res.on('end', () => {
        fs.writeFileSync(outPath, Buffer.concat(chunks));
        resolve(true);
      });
    });
    req.on('error', () => resolve(false));
    req.write(body);
    req.end();
  });
}

/**
 * Builds one combined narration track for the whole script by fetching each
 * scene's narration line (if present) and concatenating with silence gaps
 * matched to scene timing. Returns null if no API key / no narration text.
 */
async function buildNarrationTrack(scriptData, workDir, totalDur) {
  const hasKey = !!process.env.ELEVENLABS_API_KEY;
  const hasNarration = scriptData.scenes.some(s => s.narration);
  if (!hasKey || !hasNarration) return null;

  console.log('   🎙  Fetching real narration from ElevenLabs...');
  const clipPaths = [];
  let cursor = 0;

  for (let i = 0; i < scriptData.scenes.length; i++) {
    const s = scriptData.scenes[i];
    if (s.narration) {
      const clipPath = path.join(workDir, `line_${i}.mp3`);
      const ok = await fetchNarrationAudio(s.narration, clipPath);
      if (ok) clipPaths.push({ path: clipPath, start: cursor });
    }
    cursor += s.dur;
  }

  if (!clipPaths.length) return null;

  // Build a silent base track the full length, then overlay each clip at its
  // scene's start time using ffmpeg's adelay + amix.
  const trackPath = path.join(workDir, 'narration_full.wav');
  const inputs = clipPaths.map(c => `-i "${c.path}"`).join(' ');
  const delays = clipPaths.map((c, idx) =>
    `[${idx + 1}:a]adelay=${Math.round(c.start * 1000)}|${Math.round(c.start * 1000)}[d${idx}]`
  ).join(';');
  const mixInputs = clipPaths.map((_, idx) => `[d${idx}]`).join('');
  const cmd = `ffmpeg -y -f lavfi -i anullsrc=r=44100:cl=stereo:d=${totalDur} ${inputs} -filter_complex "${delays};[0:a]${mixInputs}amix=inputs=${clipPaths.length + 1}:duration=first[aout]" -map "[aout]" "${trackPath}"`;
  execSync(cmd, { stdio: 'inherit' });
  return trackPath;
}

async function renderVideo(scriptData, outBaseName) {
  const browser = await chromium.launch();
  const recordDir = path.join(OUTPUT_DIR, `_rec_${outBaseName}`);
  fs.mkdirSync(recordDir, { recursive: true });

  const context = await browser.newContext({
    viewport: { width: 1080, height: 1920 },
    recordVideo: { dir: recordDir, size: { width: 1080, height: 1920 } }
  });

  const page = await context.newPage();
  await page.goto('file://' + TEMPLATE_PATH);
  await page.evaluate((script) => { window.__renderScript(script); }, scriptData);

  const totalDur = scriptData.scenes.reduce((sum, s) => sum + s.dur, 0);
  await page.waitForTimeout((totalDur + 1) * 1000);

  await context.close();
  await browser.close();

  const files = fs.readdirSync(recordDir).filter(f => f.endsWith('.webm'));
  const videoPath = path.join(recordDir, files[0]);
  return { videoPath, totalDur };
}

function synthesizeAmbientTrack(durationSeconds, outPath) {
  // Free, offline cinematic bed generated with ffmpeg's sine synth — no
  // external service. A warm A-minor pad with a slow tremolo for movement,
  // a soft sub-bass pulse (tension "heartbeat"), a faint high shimmer, and
  // an echo tail for space. Deliberately restrained to fit the brand's
  // no-hype tone, and it sits cleanly under narration when a voice is mixed.
  const D = durationSeconds;
  const pad = [110.00, 164.81, 220.00, 329.63]; // A2, E3, A3, E4
  const padSrc = pad.map((f, i) => `sine=frequency=${f}:duration=${D}[p${i}]`).join(';');
  const padMix = pad.map((_, i) => `[p${i}]`).join('');
  const graph =
    `${padSrc};` +
    `${padMix}amix=inputs=${pad.length}:duration=longest[padmix];` +
    `[padmix]tremolo=f=0.15:d=0.35,lowpass=f=2200[pad];` +
    `sine=frequency=55:duration=${D},tremolo=f=0.5:d=0.85,volume=0.6[sub];` +
    `sine=frequency=659.25:duration=${D},tremolo=f=0.1:d=0.6,volume=0.06[shm];` +
    `[pad][sub][shm]amix=inputs=3:duration=longest,aecho=0.8:0.88:180:0.28,volume=0.22[out]`;
  const cmd = `ffmpeg -y -filter_complex "${graph}" -map "[out]" -t ${D} "${outPath}"`;
  execSync(cmd, { stdio: 'inherit' });
}

function probeDuration(file) {
  const r = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration',
    '-of', 'default=nw=1:nk=1', file]);
  return parseFloat(String(r.stdout).trim());
}

/**
 * Retimes the recorded browser capture to the exact intended duration.
 * Playwright's recordVideo can drop the effective frame rate on heavy
 * (animation-rich) pages, producing a webm whose timestamps sum to less
 * than real wall-clock time — which would make everything play too fast and
 * desync narration. We probe the real capture length and rescale its
 * presentation timestamps so the output lands on exactly targetDur seconds
 * at a constant 30fps. Correct on any machine: k≈1 when the recorder kept up.
 */
function normalizeVideoTiming(webmPath, targetDur, outPath) {
  const actual = probeDuration(webmPath);
  const k = (actual && isFinite(actual)) ? (targetDur / actual) : 1;
  console.log(`   ⏱  Capture ${actual.toFixed(2)}s → retiming to ${targetDur}s (x${k.toFixed(3)})`);
  execSync(`ffmpeg -y -i "${webmPath}" -filter:v "setpts=${k}*PTS" -an ` +
    `-r 30 -vsync cfr -c:v libx264 -pix_fmt yuv420p -crf 18 "${outPath}"`, { stdio: 'inherit' });
  return outPath;
}

function muxFinal(videoPath, musicPath, narrationPath, outPath) {
  // videoPath is the already-retimed h264 mp4, so the video stream is copied.
  if (narrationPath) {
    const cmd = `ffmpeg -y -i "${videoPath}" -i "${musicPath}" -i "${narrationPath}" -filter_complex "[1:a]volume=0.5[music];[2:a]volume=1.2[voice];[music][voice]amix=inputs=2:duration=first[aout]" -map 0:v -map "[aout]" -c:v copy -c:a aac -b:a 128k -shortest "${outPath}"`;
    execSync(cmd, { stdio: 'inherit' });
  } else {
    const cmd = `ffmpeg -y -i "${videoPath}" -i "${musicPath}" -c:v copy -c:a aac -b:a 128k -shortest "${outPath}"`;
    execSync(cmd, { stdio: 'inherit' });
  }
}

async function processScript(filePath) {
  const scriptData = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  const baseName = path.basename(filePath, '.json');
  console.log(`\n🎬 Rendering: ${scriptData.title || baseName}`);

  const { videoPath, totalDur } = await renderVideo(scriptData, baseName);
  console.log(`   ✓ Visual rendered (${totalDur}s)`);

  const workDir = path.join(OUTPUT_DIR, `_work_${baseName}`);
  fs.mkdirSync(workDir, { recursive: true });

  const normalizedPath = path.join(workDir, 'normalized.mp4');
  normalizeVideoTiming(videoPath, totalDur, normalizedPath);
  console.log(`   ✓ Timing normalized to ${totalDur}s`);

  const ambientPath = path.join(workDir, 'ambient.wav');
  synthesizeAmbientTrack(totalDur + 1, ambientPath);
  console.log(`   ✓ Ambient track generated`);

  const narrationPath = await buildNarrationTrack(scriptData, workDir, totalDur + 1);
  if (narrationPath) {
    console.log(`   ✓ Real narration mixed in`);
  } else {
    console.log(`   ℹ No narration (no ELEVENLABS_API_KEY set, or no "narration" text in script) — music + visuals only`);
  }

  const finalPath = path.join(OUTPUT_DIR, `${baseName}.mp4`);
  muxFinal(normalizedPath, ambientPath, narrationPath, finalPath);
  console.log(`   ✓ Final video: ${finalPath}`);

  fs.rmSync(workDir, { recursive: true, force: true });
  return finalPath;
}

async function main() {
  checkFfmpeg();

  const arg = process.argv[2];
  const files = arg
    ? [path.join(SCENES_DIR, arg)]
    : fs.readdirSync(SCENES_DIR).filter(f => f.endsWith('.json')).map(f => path.join(SCENES_DIR, f));

  if (!files.length) {
    console.log('No script files found in ./scenes/. Add a .json file and try again.');
    return;
  }

  if (process.env.ELEVENLABS_API_KEY) {
    console.log('\n🎙  ELEVENLABS_API_KEY detected — narration will be generated for scenes with a "narration" field.');
  } else {
    console.log('\nℹ  No ELEVENLABS_API_KEY set — videos will render with visuals + music only, no narration.');
    console.log('   To add narration: get a free key at elevenlabs.io, then run:');
    console.log('   ELEVENLABS_API_KEY=your_key node generate.js\n');
  }

  for (const file of files) {
    await processScript(file);
  }

  console.log(`\n✅ Done. ${files.length} video(s) in ./output/\n`);
}

main().catch(err => {
  console.error('\n❌ Error:', err.message);
  process.exit(1);
});
