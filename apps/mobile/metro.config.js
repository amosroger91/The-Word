const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const projectRoot = __dirname;
const monorepoRoot = path.resolve(projectRoot, '../..');
const appNodeModules = path.join(projectRoot, 'node_modules');

const config = getDefaultConfig(projectRoot);

// Shared packages and the web feature modules live outside the app folder.
config.watchFolders = [path.join(monorepoRoot, 'packages'), path.join(monorepoRoot, 'apps', 'web')];
config.resolver.nodeModulesPaths = [appNodeModules];
// nostr-tools and @noble publish package exports. Hierarchical lookup stays on
// so a file under apps/web still finds peerjs in apps/web/node_modules.
config.resolver.unstable_enablePackageExports = true;

// file: junctions make packages/core/src/useWordApp.ts look like it lives above the app, so
// Metro can pick a second React and every hook blows up. Always use the app's copy.
// Hierarchical lookup stays on so nested packages such as @react-native/virtualized-lists resolve.
config.resolver.extraNodeModules = {
  react: path.join(appNodeModules, 'react'),
  'react-native': path.join(appNodeModules, 'react-native'),
};

// extraNodeModules is only a fallback, so a file under apps/web would still find
// the React in apps/web/node_modules first. Resolve React as if the app asked.
const appOrigin = path.join(projectRoot, 'App.tsx');
config.resolver.resolveRequest = (context, moduleName, platform) => {
  const shared = /^(react|react-native)(\/|$)/.test(moduleName);
  return context.resolveRequest(shared ? { ...context, originModulePath: appOrigin } : context, moduleName, platform);
};

module.exports = config;
