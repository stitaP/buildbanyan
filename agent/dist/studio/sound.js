/** Sound for films and help videos: the computer's own voice on macOS, Windows and Linux, and music that is worked out here, so it is free to use. */
import { spawn } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
export const RATE = 22050, MUSIC = ["calm", "happy", "brave", "gentle"];
export const run = (cmd, args, env) => new Promise((ok) => { const p = spawn(cmd, args, { stdio: "ignore", ...(env ? { env: { ...process.env, ...env } } : {}) }); p.on("error", () => ok(false)); p.on("close", (c) => ok(c === 0)); });
/** The sound samples of a 16-bit mono WAV file. */
export function samples(wav) { for (let i = 12; i + 8 <= wav.length;) {
    const n = wav.readUInt32LE(i + 4);
    if (wav.toString("latin1", i, i + 4) === "data")
        return wav.subarray(i + 8, Math.min(wav.length, i + 8 + n));
    i += 8 + n + (n % 2);
} return Buffer.alloc(0); }
export function wav(data) { const h = Buffer.alloc(44); h.write("RIFF", 0); h.writeUInt32LE(36 + data.length, 4); h.write("WAVEfmt ", 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(RATE, 24); h.writeUInt32LE(RATE * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write("data", 36); h.writeUInt32LE(data.length, 40); return Buffer.concat([h, data]); }
// the text and the file name go in through the environment, so nothing in a sentence can become a command
const WINDOWS = `Add-Type -AssemblyName System.Speech;$s=New-Object System.Speech.Synthesis.SpeechSynthesizer;$f=New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(${RATE},[System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen,[System.Speech.AudioFormat.AudioChannel]::Mono);$s.SetOutputToWaveFile($env:BB_OUT,$f);$s.Speak([IO.File]::ReadAllText($env:BB_TEXT,[Text.Encoding]::UTF8));$s.Dispose()`;
let known;
/** Say one line. `pitch` above 1 is a higher voice, so each character sounds like someone else. Null: this computer has no voice. */
export async function say(dir, name, text, pitch = 1) {
    const f = join(dir, `${name}.wav`), t = join(dir, `${name}.txt`);
    writeFileSync(t, text);
    const ways = {
        say: () => run("say", ["-f", t, `--data-format=LEI16@${RATE}`, "-o", f]), windows: () => run("powershell", ["-NoProfile", "-NonInteractive", "-Command", WINDOWS], { BB_OUT: f, BB_TEXT: t }), espeak: () => run("espeak-ng", ["-f", t, "-w", f])
    };
    if (known === undefined) {
        known = null;
        for (const w of process.platform === "darwin" ? ["say", "espeak"] : process.platform === "win32" ? ["windows", "espeak"] : ["espeak"])
            if (await ways[w]() && existsSync(f)) {
                known = w;
                break;
            }
    }
    else if (known)
        await ways[known]();
    if (!known || !existsSync(f))
        return null;
    const a = samples(readFileSync(f));
    if (pitch === 1)
        return a;
    const n = Math.floor(a.length / 2 / pitch), b = Buffer.alloc(n * 2);
    for (let i = 0; i < n; i++) {
        const x = i * pitch, k = Math.floor(x), v = a.readInt16LE(k * 2), w = (k + 1) * 2 < a.length - 1 ? a.readInt16LE((k + 1) * 2) : v;
        b.writeInt16LE(Math.round(v + (w - v) * (x - k)), i * 2);
    }
    return b;
}
export const NO_VOICE = "This computer has no voice (macOS and Windows have one; on Linux install espeak-ng), so the words are shown on the screen.";
const TUNE = {
    calm: { beat: 0.62, bars: [[48, 55, 60, 64], [45, 52, 57, 60], [41, 48, 57, 60], [43, 50, 55, 59]], line: [72, 0, 76, 0, 74, 0, 72, 0, 69, 0, 72, 0, 71, 0, 67, 0], soft: 1 },
    happy: { beat: 0.3, bars: [[48, 55, 60, 64], [53, 57, 60, 65], [55, 59, 62, 67], [48, 55, 60, 64]], line: [76, 79, 84, 79, 77, 81, 84, 81, 79, 83, 86, 83, 84, 0, 79, 76], soft: 0.9 },
    brave: { beat: 0.42, bars: [[45, 52, 57, 60], [41, 48, 53, 57], [48, 55, 60, 64], [43, 50, 55, 59]], line: [69, 0, 72, 76, 77, 0, 76, 72, 76, 0, 79, 76, 74, 0, 71, 74], soft: 1.1 },
    gentle: { beat: 0.8, bars: [[50, 57, 62, 66], [47, 54, 59, 62], [43, 50, 55, 59], [45, 52, 57, 61]], line: [78, 0, 0, 74, 0, 0, 71, 0, 0, 74, 0, 0, 76, 0, 73, 0], soft: 0.9 },
};
/** The same mood and length always give the same music. */
export function music(mood, seconds) {
    const t = TUNE[mood] ?? TUNE.calm, out = new Float32Array(Math.ceil(seconds * RATE)), hz = (m) => 440 * 2 ** ((m - 69) / 12);
    const note = (m, at, long, loud) => { const f = hz(m), from = Math.floor(at * RATE), n = Math.min(out.length - from, Math.floor(long * RATE)); for (let i = 0; i < n; i++) {
        const x = i / RATE, e = Math.min(1, x / 0.012) * Math.exp(-3.2 * x / long) * Math.min(1, (n - i) / 400), w = 2 * Math.PI * f * x;
        out[from + i] += loud * e * (Math.sin(w) + 0.32 * Math.sin(2 * w) + 0.1 * Math.sin(3 * w));
    } };
    for (let step = 0, at = 0; at < seconds; step++, at += t.beat) {
        const bar = t.bars[Math.floor(step / 4) % 4], k = step % 4;
        note(bar[k], at, t.beat * 3.4, 0.09 * t.soft);
        if (k === 0)
            note(bar[0] - 12, at, t.beat * 4, 0.11 * t.soft);
        const m = t.line[step % 16];
        if (m && Math.floor(step / 16) % 4 !== 3)
            note(m, at, t.beat * 1.9, 0.055 * t.soft);
    }
    const end = Math.min(out.length, 2.5 * RATE), start = Math.min(out.length, 0.6 * RATE);
    for (let i = 0; i < end; i++)
        out[out.length - 1 - i] *= i / end;
    for (let i = 0; i < start; i++)
        out[i] *= i / start;
    return out;
}
/** Put the spoken lines on the time line, with the music lower while somebody speaks. */
export function mix(dir, seconds, lines, mood) {
    const n = Math.ceil(seconds * RATE), all = new Float32Array(n);
    for (const l of lines) {
        const from = Math.round(l.at * RATE), len = Math.min(l.data.length >> 1, n - from);
        for (let i = 0; i < len; i++)
            all[from + i] += l.data.readInt16LE(i * 2) / 32768;
    }
    if (mood) {
        const m = music(mood, seconds), talk = new Uint8Array(Math.ceil(seconds * 20) + 2);
        for (const l of lines)
            for (let k = Math.max(0, Math.floor((l.at - 0.2) * 20)); k < Math.min(talk.length, (l.at + l.data.length / 2 / RATE + 0.3) * 20); k++)
                talk[k] = 1;
        let g = 1;
        for (let i = 0; i < n; i++) {
            g += ((talk[Math.floor(i / RATE * 20)] ? 0.32 : 1) - g) * 0.0003;
            all[i] += m[i] * g;
        }
    }
    const b = Buffer.alloc(n * 2);
    for (let i = 0; i < n; i++)
        b.writeInt16LE(Math.round(Math.tanh(all[i]) * 32000), i * 2);
    const f = join(dir, "sound.wav");
    writeFileSync(f, wav(b));
    return f;
}
