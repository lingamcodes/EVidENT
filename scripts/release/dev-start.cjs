// npm run dev — starts the laptop server for the "Evlore Dev" app (not the TestFlight app).
// Same as `npx expo start --dev-client`, but with APP_VARIANT=development so the QR code and
// links use the dev app's scheme (evlore-dev://). Extra arguments are passed on.
const { spawnSync } = require('child_process');
const r = spawnSync('npx', ['expo', 'start', '--dev-client', ...process.argv.slice(2)], {
  stdio: 'inherit',
  shell: true,
  env: { ...process.env, APP_VARIANT: 'development' },
});
process.exit(r.status ?? 1);
