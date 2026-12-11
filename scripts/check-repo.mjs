import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';

const CODE_DIRS = ['src', 'worker', 'tests', 'scripts'];
const SECRET_REGEXES = [
  { name: 'Google API Key', regex: new RegExp('AI' + 'za[0-9A-Za-z_-]{16,}') },
  { name: 'Groq API Key', regex: new RegExp('gs' + 'k_[0-9A-Za-z]{16,}') },
  { name: 'OpenRouter API Key', regex: new RegExp('sk-o' + 'r-[0-9A-Za-z_-]{16,}') },
  { name: 'Tavily API Key', regex: new RegExp('tv' + 'ly-[0-9A-Za-z_-]{16,}') },
  { name: 'Anthropic API Key', regex: new RegExp('sk-a' + 'nt-[0-9A-Za-z_-]{16,}') },
  { name: 'Generic sk- Key', regex: new RegExp('sk-[0-9A-Za-z]{20,}') },
];

function walkJsFiles(dir) {
  let results = [];
  let entries = [];
  try {
    entries = readdirSync(dir);
  } catch {
    return results;
  }
  for (const name of entries) {
    const fullPath = join(dir, name);
    const stat = statSync(fullPath);
    if (stat.isDirectory()) {
      results = results.concat(walkJsFiles(fullPath));
    } else if (fullPath.endsWith('.js') || fullPath.endsWith('.mjs')) {
      results.push(fullPath);
    }
  }
  return results;
}

const files = CODE_DIRS.flatMap(walkJsFiles);
let hasError = false;

for (const file of files) {
  try {
    execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
  } catch (err) {
    console.error(`Syntax check failed: ${file}`);
    console.error(err.stderr?.toString() || err.message);
    hasError = true;
  }

  if (file === join('scripts', 'check-repo.mjs')) continue;
  const content = readFileSync(file, 'utf8');
  for (const rule of SECRET_REGEXES) {
    if (rule.regex.test(content)) {
      console.error(`Potential ${rule.name} found in ${file}`);
      hasError = true;
    }
  }
}

if (hasError) {
  process.exit(1);
}
console.log(`Checked ${files.length} JS/MJS file(s): syntax & secret scan passed.`);
