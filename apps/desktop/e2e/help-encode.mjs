// Make the small Help videos the app ships from the recordings, and list them
// for the app: public/help/<topic>[-dark].webm and src/help/videos.json.
//
//   node e2e/help-encode.mjs [--from <folder>] [--out <folder>] [--crf 36] [--fps 25] [topic ...]
//
// --from (default target/help-video-raw) holds <topic>[-dark].webm and, from
// e2e/help-videos.mjs, <topic>[-dark].json with the time of every caption: the
// blank moment before the first screen is cut, and a frame is taken from every
// caption, four to a sheet, in target/help-video-frames, to look at before the
// files are committed. Recordings without that file (made before it existed)
// get a frame every few seconds, the recording on the left and the new file on
// the right.
//
// The codec stays VP9 in WebM, as Playwright records it. The recordings are
// made in real time at a fixed rate; two slow passes made for screen content
// keep the text sharp in a small part of the bytes. Needs ffmpeg and ffprobe
// (docs/versions.md); used on CI and by maintainers only, never by the app.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i < 0 ? fallback : args.splice(i, 2)[1];
};
const from = resolve(option("from", "../../target/help-video-raw"));
const out = resolve(option("out", "public/help"));
const frames = resolve(option("frames", "../../target/help-video-frames"));
const crf = option("crf", "36");
const fps = option("fps", "25");
const manifest = resolve("src/help/videos.json");
mkdirSync(out, { recursive: true });
mkdirSync(frames, { recursive: true });

const run = (cmd, list) => execFileSync(cmd, list, { stdio: ["ignore", "pipe", "pipe"], maxBuffer: 1 << 28 }).toString();
const ffmpeg = (...list) => run("ffmpeg", ["-hide_banner", "-loglevel", "error", "-nostdin", "-y", ...list]);
/** What a file is: its codec, size and length. */
function probe(path) {
  const x = JSON.parse(run("ffprobe", ["-v", "error", "-show_streams", "-show_format", "-of", "json", path]));
  const v = x.streams.find((s) => s.codec_type === "video");
  return { codec: v.codec_name, pix: v.pix_fmt, width: v.width, height: v.height, seconds: Number(x.format.duration), audio: x.streams.length > 1 };
}
/** How alike two videos are (1 is identical), from ffmpeg's ssim filter. */
function ssim(a, skip, b) {
  const log = join(tmp, "ssim.log");
  ffmpeg("-ss", String(skip), "-i", a, "-i", b, "-lavfi", `[0:v]fps=${fps}[x];[1:v]fps=${fps}[y];[x][y]ssim=stats_file=${log.replace(/\\/g, "/").replace(":", "\\:")}`, "-f", "null", "-");
  const all = readFileSync(log, "utf8").trim().split("\n").map((l) => Number(/All:([\d.]+)/.exec(l)[1]));
  return { mean: all.reduce((x, y) => x + y, 0) / all.length, low: all.sort((x, y) => x - y)[Math.floor(all.length / 100)] };
}

const tmp = mkdtempSync(join(tmpdir(), "help-encode-"));
const wanted = args.length ? args : null;
const files = readdirSync(from)
  .filter((f) => f.endsWith(".webm"))
  .filter((f) => !wanted || wanted.includes(f.replace(/(-dark)?\.webm$/, "")));
if (!files.length) throw new Error(`no recordings in ${from}`);
let failures = 0;
for (const f of files) {
  const name = f.replace(/\.webm$/, "");
  const source = join(from, f);
  const target = join(out, f);
  if (source === target) throw new Error("--from and --out are the same folder");
  const marksFile = join(from, `${name}.json`);
  const marks = existsSync(marksFile) ? JSON.parse(readFileSync(marksFile, "utf8")) : null;
  const before = probe(source);
  // The recording starts with an empty page: begin just before the first caption.
  const skip = marks?.length ? Math.max(0, marks[0].at - 0.9) : 0;
  const passlog = join(tmp, name);
  const codec = [
    "-an", "-map_metadata", "-1", "-r", fps, "-pix_fmt", "yuv420p",
    "-c:v", "libvpx-vp9", "-b:v", "0", "-crf", crf, "-tune-content", "screen", "-row-mt", "1", "-tile-columns", "1",
    "-auto-alt-ref", "1", "-lag-in-frames", "25", "-g", "250", "-passlogfile", passlog,
  ];
  ffmpeg("-ss", String(skip), "-i", source, ...codec, "-deadline", "good", "-cpu-used", "4", "-pass", "1", "-f", "null", "-");
  ffmpeg("-ss", String(skip), "-i", source, ...codec, "-deadline", "good", "-cpu-used", "1", "-pass", "2", "-cues_to_front", "1", "-f", "webm", target);

  const after = probe(target);
  const like = ssim(source, skip, target);
  const sizes = [statSync(source).size, statSync(target).size];
  const wrong = [];
  if (after.codec !== "vp9" || after.pix !== "yuv420p") wrong.push(`${after.codec} ${after.pix}`);
  if (after.audio) wrong.push("has sound");
  if (after.width !== before.width || after.height !== before.height) wrong.push("another frame size");
  if (Math.abs(after.seconds - (before.seconds - skip)) > 0.5) wrong.push(`${after.seconds} s instead of ${(before.seconds - skip).toFixed(1)}`);
  if (like.mean < 0.97) wrong.push("too different from the recording");
  if (wrong.length) failures++;
  console.log(
    `${f}: ${sizes[0]} -> ${sizes[1]} bytes (${((100 * sizes[1]) / sizes[0]).toFixed(0)}%), ${after.seconds.toFixed(1)} s, ` +
      `ssim ${like.mean.toFixed(4)} (lowest 1% ${like.low.toFixed(4)})${wrong.length ? ` FAILED: ${wrong.join(", ")}` : ""}`,
  );

  // Frames to look at.
  if (marks) {
    const shots = [];
    for (const [i, m] of marks.entries()) {
      const at = Math.min(after.seconds - 0.1, m.at - skip + Math.max(0.3, (m.ms / 1000) * 0.8));
      const png = join(tmp, `${name}-${String(i).padStart(2, "0")}.png`);
      ffmpeg("-ss", at.toFixed(2), "-i", target, "-frames:v", "1", png);
      shots.push(png);
    }
    for (let i = 0; i < shots.length; i += 4) {
      const four = shots.slice(i, i + 4);
      const inputs = four.flatMap((p) => ["-i", p]);
      const places = ["0_0", "w0_0", "0_h0", "w0_h0"].slice(0, four.length).join("|");
      const filter = four.length > 1 ? ["-filter_complex", `xstack=inputs=${four.length}:layout=${places}:fill=gray`] : [];
      ffmpeg(...inputs, ...filter, join(frames, `${name}-${String(i / 4 + 1).padStart(2, "0")}.png`));
    }
  } else {
    const n = 4;
    for (let i = 0; i < n; i++) {
      const at = (((i + 0.7) / n) * after.seconds).toFixed(2);
      ffmpeg("-ss", at, "-i", source, "-ss", at, "-i", target, "-filter_complex", "[0:v][1:v]hstack", "-frames:v", "1", join(frames, `${name}-compare-${i + 1}.png`));
    }
  }
}
rmSync(tmp, { recursive: true, force: true });

// The app's list: a topic is in it only with both recordings.
if (out === resolve("public/help")) {
  const order = [...readFileSync(resolve("src/help/topics.ts"), "utf8").matchAll(/^ {4}id: "([a-z-]+)"/gm)].map((m) => m[1]);
  const lines = order
    .filter((id) => existsSync(join(out, `${id}.webm`)) && existsSync(join(out, `${id}-dark.webm`)))
    .map((id) => {
      const [light, dark] = [`${id}.webm`, `${id}-dark.webm`].map((f) => statSync(join(out, f)).size);
      const seconds = Math.round(probe(join(out, `${id}.webm`)).seconds * 10) / 10;
      return `  "${id}": {"seconds": ${seconds}, "light": ${light}, "dark": ${dark}}`;
    });
  writeFileSync(manifest, `{\n${lines.join(",\n")}\n}\n`);
  const total = readdirSync(out).reduce((sum, f) => sum + statSync(join(out, f)).size, 0);
  console.log(`${lines.length} topics in videos.json, ${total} bytes in public/help`);
}
if (failures) process.exit(1);
