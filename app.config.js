// app.json holds the settings; this adds what must not live in git:
// - the Android Google Maps key, from the EAS environment variable GOOGLE_MAPS_ANDROID_KEY
//   (iPhones use Apple Maps and need no key);
// - Firebase's google-services.json (Android push), from the EAS file variable
//   GOOGLE_SERVICES_JSON on Expo's servers, or ./google-services.json on this laptop (gitignored).
const fs = require('fs');

module.exports = ({ config }) => {
  const android = { ...config.android };
  const servicesFile = process.env.GOOGLE_SERVICES_JSON || (fs.existsSync('./google-services.json') ? './google-services.json' : undefined);
  if (servicesFile) android.googleServicesFile = servicesFile;
  const apiKey = process.env.GOOGLE_MAPS_ANDROID_KEY;
  if (apiKey) android.config = { ...android.config, googleMaps: { apiKey } };
  return { ...config, android };
};
