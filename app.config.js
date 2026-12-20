// app.json holds the settings; this only adds the Android Google Maps key, which comes from
// an EAS environment variable (GOOGLE_MAPS_ANDROID_KEY) so it isn't in git. iPhones use
// Apple Maps and need no key.
module.exports = ({ config }) => {
  const apiKey = process.env.GOOGLE_MAPS_ANDROID_KEY;
  if (!apiKey) return config;
  return { ...config, android: { ...config.android, config: { ...config.android?.config, googleMaps: { apiKey } } } };
};
