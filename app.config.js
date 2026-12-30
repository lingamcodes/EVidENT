// app.json holds the settings; this adds what must not live in git:
// - the Android Google Maps key, from the EAS environment variable GOOGLE_MAPS_ANDROID_KEY
//   (iPhones use Apple Maps and need no key);
// - Firebase's google-services.json (Android push), from the EAS file variable
//   GOOGLE_SERVICES_JSON on Expo's servers, or ./google-services.json on this laptop (gitignored).
//
// APP_VARIANT=development (the EAS "development" build and `npm run dev`) makes the dev build a
// SEPARATE app, "Evlore Dev" (com.evlore.app.dev, link scheme evlore-dev://), so it can sit on
// the phone next to the TestFlight app. With one shared ID, installing one replaced the other,
// and evlore:// links opened the TestFlight app instead of the dev build.
const fs = require('fs');

const IS_DEV = process.env.APP_VARIANT === 'development';

module.exports = ({ config }) => {
  const ios = { ...config.ios };
  const android = { ...config.android };
  const servicesFile = process.env.GOOGLE_SERVICES_JSON || (fs.existsSync('./google-services.json') ? './google-services.json' : undefined);
  if (servicesFile && !IS_DEV) android.googleServicesFile = servicesFile;
  const apiKey = process.env.GOOGLE_MAPS_ANDROID_KEY;
  if (apiKey) android.config = { ...android.config, googleMaps: { apiKey } };

  if (!IS_DEV) return { ...config, ios, android };

  // Dev variant: its own name, IDs and scheme; it doesn't claim evlore.app invite links.
  ios.bundleIdentifier = 'com.evlore.app.dev';
  delete ios.associatedDomains;
  android.package = 'com.evlore.app.dev';
  delete android.intentFilters;
  return { ...config, name: 'Evlore Dev', scheme: 'evlore-dev', ios, android };
};
