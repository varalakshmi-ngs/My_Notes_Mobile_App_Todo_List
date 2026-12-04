const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const projectRoot = __dirname;
const sharedMobileSrc = path.resolve(projectRoot, '../mobile/src');
const sharedMobileNodeModules = path.resolve(
  projectRoot,
  '../mobile/node_modules',
);
const escapedMobileNodeModules = sharedMobileNodeModules.replace(
  /[.*+?^${}()|[\]\\]/g,
  '\\$&',
);
const expoEntryOrigin = path.join(projectRoot, 'index.js');

const config = getDefaultConfig(projectRoot);

config.watchFolders = [sharedMobileSrc];
config.resolver.nodeModulesPaths = [path.resolve(projectRoot, 'node_modules')];
config.resolver.blockList = [
  new RegExp(`^${escapedMobileNodeModules}[\\\\/].*$`),
];
config.resolver.extraNodeModules = {
  'react-native-keychain': path.resolve(
    projectRoot,
    'src/stubs/reactNativeKeychainStub.ts',
  ),
};

// Force bare package imports originating inside ../mobile/src to resolve against
// mobile-expo/node_modules so exactly one React / React Native instance is bundled.
const isBareImport = (moduleName) =>
  !moduleName.startsWith('.') &&
  !moduleName.startsWith('/') &&
  !path.isAbsolute(moduleName);

config.resolver.resolveRequest = (context, moduleName, platform) => {
  const fromSharedMobile = context.originModulePath.startsWith(sharedMobileSrc);
  const nextContext =
    fromSharedMobile && isBareImport(moduleName)
      ? { ...context, originModulePath: expoEntryOrigin }
      : context;
  return nextContext.resolveRequest(nextContext, moduleName, platform);
};

module.exports = config;
