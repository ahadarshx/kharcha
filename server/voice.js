import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);
const WHISPER = process.env.WHISPER_BIN || join(homedir(), '.local/bin/whisper');
const MODEL = process.env.WHISPER_MODEL || 'base';

// checked once, because whisper is slow to start
export const voiceReady = run(WHISPER, ['--help'], { timeout: 60e3 }).then(
  () => true,
  () => false,
);

export async function transcribe(audio) {
  const dir = await mkdtemp(join(tmpdir(), 'kharcha-voice-'));
  const clip = join(dir, 'clip.webm');
  try {
    await writeFile(clip, audio);
    const options = {
      model: MODEL,
      language: 'en',
      fp16: 'False',
      device: 'cpu',
      output_format: 'txt',
      output_dir: dir,
    };
    const flags = Object.entries(options).flatMap(([name, value]) => [`--${name}`, value]);
    await run(WHISPER, [clip, ...flags], { timeout: 120e3 });
    return (await readFile(join(dir, 'clip.txt'), 'utf8')).replace(/\s+/g, ' ').trim();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
