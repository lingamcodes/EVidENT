// Fixes without a new store build (EAS Update). See docs/fix-workflow.md.
//
//   npm run update:staging -- "what changed"   → sends the committed code to the "staging"
//        branch on Expo. Only dev builds can open it (Extensions → staging). Organisers'
//        apps never see it. It talks to the REAL (prod) database, exactly as it will for them.
//   npm run update:release                     → after you've checked it: copies that exact
//        staging update to "production". Organisers' apps download it next time they open.
//   npm run update:status                      → what's on staging and production now.
//
// Only JavaScript and pictures go out this way. A change to app.json, permissions, icons or
// a new native package needs a new build (eas build) instead.
const { execSync } = require('child_process');
const readline = require('readline');

const EAS = 'npx eas-cli@latest';
const run = (cmd) => execSync(cmd, { stdio: 'inherit' });
const read = (cmd) => execSync(cmd, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
const quote = (s) => `"${String(s).replace(/"/g, "'")}"`;
const ask = (q) => new Promise((done) => {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  rl.question(q, (a) => { rl.close(); done(a.trim()); });
});

function latest(branch) {
  try {
    const list = JSON.parse(read(`${EAS} update:list --branch ${branch} --json --non-interactive --limit 1`));
    const u = (list.currentPage || list)[0];
    return u ? { group: u.group, message: clean(u.message), age: ageOf(u.message), runtime: u.runtimeVersion } : null;
  } catch {
    return null;
  }
}
// update:list gives the message as "\"<message>\" (5 minutes ago by name)": split off the age and the quotes.
const ageOf = (m) => (m.match(/\(([^()]* ago)(?: by [^()]*)?\)$/) || [])[1] || '';
const clean = (m) => {
  let out = m.replace(/\s*\([^()]* ago(?: by [^()]*)?\)$/, '').trim();
  if (out.startsWith('"') && out.endsWith('"')) out = out.slice(1, -1);
  return out.replace(/^Release: '(.*)'$/, 'Release: $1');
};
const show = (name, u) => console.log(`${name.padEnd(11)} ${u ? `"${u.message}"  ${u.age}  (group ${u.group})` : 'nothing yet'}`);

async function staging(message) {
  if (!message) throw new Error('Say what changed: npm run update:staging -- "Fix sign-up step 1"');
  if (read('git status --porcelain').trim()) {
    throw new Error('Commit your changes first, so the update matches a commit you can find later.');
  }
  const commit = read('git rev-parse --short HEAD').trim();
  console.log('Type check…');
  run('npx tsc --noEmit');
  console.log('\nSending to the staging branch on Expo (prod database settings)…');
  run(`${EAS} update --branch staging --environment production --message ${quote(`${message} (${commit})`)} --non-interactive`);
  console.log(`
Done. To check it on your phone:
  1. Open the Evlore dev build (not the TestFlight app).
  2. Extensions tab → sign in to Expo if asked → Branch "staging" → open the newest update.
  3. It uses the REAL database: test with your own account, not organisers' events.
When it's right: npm run update:release`);
}

async function release() {
  const s = latest('staging');
  if (!s) throw new Error('Nothing on staging yet. Run npm run update:staging -- "what changed" first.');
  show('Staging', s);
  show('Production', latest('production'));
  const answer = await ask('\nSend the staging update above to organisers? Type "release" to go ahead: ');
  if (answer !== 'release') return console.log('Nothing sent.');
  run(`${EAS} update:republish --group ${s.group} --destination-branch production --message ${quote(`Release: ${s.message}`)} --non-interactive`);
  console.log(`
Released. Organisers' apps download it the next time they open Evlore, and switch to it the
time after (close the app fully and reopen it twice to be sure).
Something wrong? npx eas-cli@latest update:rollback  (pick the production branch)`);
}

(async () => {
  const [cmd, ...rest] = process.argv.slice(2);
  if (cmd === 'staging') await staging(rest.join(' ').trim());
  else if (cmd === 'release') await release();
  else { show('Staging', latest('staging')); show('Production', latest('production')); }
})().catch((e) => {
  console.error(`\n${e.message}`);
  process.exitCode = 1;
});
