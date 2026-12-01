import { mkdir, readFile, writeFile, rename } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const folder = new URL('../android/app/src/main/assets/speech/', import.meta.url);
const target = new URL('ggml-tiny.bin', folder);
const sha = 'be07e048e1e599ad46341c8d2a135645097a538221678b7acdd1b1919c6e1b21';
const digest = data => createHash('sha256').update(data).digest('hex');
if (await readFile(target).then(data => digest(data) === sha).catch(() => false)) {
  console.log('Bundled multilingual speech model verified.');
} else {
  await mkdir(folder, { recursive: true });
  const response = await fetch('https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-tiny.bin', { signal: AbortSignal.timeout(300000) });
  if (!response.ok) throw new Error(`Speech model download failed: ${response.status}`);
  const data = Buffer.from(await response.arrayBuffer());
  if (digest(data) !== sha) throw new Error('Speech model checksum mismatch');
  const temporary = new URL('ggml-tiny.bin.download', folder);
  await writeFile(temporary, data); await rename(temporary, target);
  console.log('Bundled multilingual speech model downloaded and verified (77,691,713 bytes).');
}
