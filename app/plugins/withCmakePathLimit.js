// Windows'ta APK derlemesi "Filename longer than 260 characters" ile düşmesin: CMake uzun nesne yollarını kendisi kısaltsın.
//
// Expo'nun Gradle eklentisi (ExpoRootProjectPlugin) sınırı 1024'e çıkarıp bu kısaltmayı kapatır; ninja ise Windows'un uzun
// yol desteği açık değilse 260 karakterde durur. "0", CMake'in kendi sınırına döner (Windows'ta 250, diğerlerinde 1000).
const { withGradleProperties } = require('expo/config-plugins');

const KEY = 'expo.android.cmakeObjectPathMax';

// gradle.properties satırları: varsa değiştirilir, yoksa eklenir (prebuild --no-clean yinelense de tek satır kalır).
function setPathLimit(items) {
  return [...items.filter((i) => i.type !== 'property' || i.key !== KEY), { type: 'property', key: KEY, value: '0' }];
}

module.exports = (config) =>
  withGradleProperties(config, (c) => {
    c.modResults = setPathLimit(c.modResults);
    return c;
  });
module.exports.setPathLimit = setPathLimit;
