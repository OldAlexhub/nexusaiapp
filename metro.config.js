const { getDefaultConfig, mergeConfig } = require('@react-native/metro-config');
const config = {
  resolver: {
    resolveRequest: (context, moduleName, platform) => {
      // NodeNext contracts use .js specifiers; Metro loads the local TS sources.
      if (moduleName.endsWith('.js') && /[\\/]shared[\\/]core[\\/]/.test(context.originModulePath)) {
        return context.resolveRequest(context, moduleName.slice(0, -3), platform);
      }
      return context.resolveRequest(context, moduleName, platform);
    },
  },
};
module.exports = mergeConfig(getDefaultConfig(__dirname), config);
