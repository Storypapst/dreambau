import { mkdirSync, readFileSync, existsSync, writeFileSync, copyFileSync, readdirSync, lstatSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const [root, bin, node, revision, mode, project] = process.argv.slice(2);
const quote = (value) => `'${value.replaceAll("'", "'\\''")}'`;
const assets = dirname(fileURLToPath(import.meta.url));
const instructions = join(root, 'instructions');
mkdirSync(instructions, { recursive: true, mode: 0o700 });
for (const name of ['OPERATING_RULES.md', 'FIRST_RUN.md', 'REVIEWER_PROMPT.md']) copyFileSync(join(assets, name), join(instructions, name));
// Managed agent skills (e.g. Nested Loops) are installed into the user's Claude skills directory.
// They are owned by this repository: edit them here, a rerun replaces the installed copy.
const skillsSource = join(assets, 'skills');
const isLink = (path) => { try { return lstatSync(path).isSymbolicLink(); } catch { return false; } };
if (existsSync(skillsSource)) for (const entry of readdirSync(skillsSource, { withFileTypes: true })) {
  const source = join(skillsSource, entry.name, 'SKILL.md');
  if (!entry.isDirectory() || !existsSync(source)) continue;
  const target = join(homedir(), '.claude', 'skills', entry.name);
  for (const path of [target, join(target, 'SKILL.md')]) if (isLink(path)) throw new Error(`Skill path ${path} is a symlink; merge manually`);
  mkdirSync(target, { recursive: true, mode: 0o700 });
  copyFileSync(source, join(target, 'SKILL.md'));
}
const defaults = {
 TEST_ACCESS_IDENTITY: 'claude-cloud-oriso-dev', EVIDENCE_IDENTITY: 'claude-cloud-oriso-evidence-dev',
 TEST_ACCESS_AUTH_MODE: mode, EVIDENCE_AUTH_MODE: mode,
 TEST_ACCESS_URL: 'https://dreambau.com/testmails/api/v1', EVIDENCE_URL: 'https://evidence.dreambau.com/api/v1', EVIDENCE_PUBLIC_URL: 'https://evidence.dreambau.com',
 DREAMBAU_BROWSER_PROXY: mode === 'network-proxy' ? 'network-proxy' : 'direct',
 PLAYWRIGHT_BROWSERS_PATH: join(root, 'browsers'), DREAMBAU_CLOUD_ROOT: root,
 DREAMBAU_NODE_BINARY: node, DREAMBAU_SOURCE_REVISION: revision
};
const exports = Object.entries(defaults).map(([key, value]) => `if [ "\${${key}+x}" != x ]; then ${key}=${quote(value)}; fi\nexport ${key}`).join('\n');
writeFileSync(join(root, 'profile.sh'), `# Generated locally; contains no credentials. Safe in noninteractive shells.\n${exports}\nexport PATH=${quote(`${dirname(node)}:${bin}`)}:"$PATH"\nexport DREAMBAU_PROJECT_ROOT="\${CLAUDE_PROJECT_DIR:-$PWD}"\n`, { mode: 0o600 });
writeFileSync(join(root, 'routing.json'), JSON.stringify({ sourceRevision: revision, toolSource: join(root, 'sources', revision), projectRoot: 'runtime: CLAUDE_PROJECT_DIR or current working directory', instructions, onlineGraphManifest: 'https://understand.oriso.org/ua/current/manifest.json', privateCore: 'unavailable in cloud; do not invent contents' }, null, 2) + '\n', { mode: 0o600 });
writeFileSync(join(bin, 'dreambau-cloud-doctor'), `#!/bin/sh\nset -eu\n. ${quote(join(root, 'profile.sh'))}\nexec ${quote(node)} ${quote(join(root, 'doctor.mjs'))} "$@"\n`, { mode: 0o755 });
// A bounded managed block keeps all unrelated project instructions verbatim.
const begin = '<!-- dreambau-cloud:begin -->'; const end = '<!-- dreambau-cloud:end -->';
const block = `${begin}\nFor ORISO work in this prepared environment, read ${join(instructions, 'OPERATING_RULES.md')} before project work.\nRuntime check: ${join(bin, 'dreambau-cloud-doctor')} --browser\nRouting: ${join(root, 'routing.json')}. Tools are separate from the current product checkout.\n${end}`;
for (const target of new Set([join(project, 'CLAUDE.md'), join(homedir(), '.claude', 'CLAUDE.md')])) {
  mkdirSync(dirname(target), { recursive: true, mode: 0o700 });
  const current = existsSync(target) ? readFileSync(target, 'utf8') : '';
  const first = current.indexOf(begin); const last = current.indexOf(end);
  if ((first < 0) !== (last < 0) || (first >= 0 && last < first)) throw new Error('Incomplete existing managed CLAUDE.md block; preserve and repair it manually');
  writeFileSync(target, first < 0 ? current + (current.endsWith('\n') || !current ? '' : '\n') + block + '\n' : current.slice(0, first) + block + current.slice(last + end.length));
}
