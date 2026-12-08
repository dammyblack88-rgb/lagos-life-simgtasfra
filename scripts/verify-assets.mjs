import fs from 'node:fs';
import path from 'node:path';

const required = new Set([
  'public/models/generator.glb',
]);

for (const manifestPath of [
  'public/MANIFEST/world_manifest.json',
  'public/MANIFEST/local_model_manifest.json',
]) {
  const absoluteManifest = path.resolve(manifestPath);
  if (!fs.existsSync(absoluteManifest)) continue;
  const manifest = JSON.parse(fs.readFileSync(absoluteManifest, 'utf8'));
  for (const record of manifest.assets || manifest.models || []) {
    const districts = record.districts;
    const marylandRelevant = !districts || districts.length === 0 ||
      districts.map((district) => String(district).toLowerCase()).includes('maryland');
    if (!marylandRelevant) continue;
    const url = record.url;
    if (typeof url === 'string' && /\.glb(?:$|\?)/i.test(url)) {
      required.add(url.replace(/^\/public\//, 'public/').replace(/^\/+/, ''));
    }
  }
}

const missing = [...required].filter((p) => !fs.existsSync(path.resolve(p)));
if (missing.length) {
  console.error('Missing Maryland assets:', missing);
  process.exit(1);
}
