module.exports = {
  presets: [
    ['module:@react-native/babel-preset', { unstable_transformProfile: 'hermes-stable' }],
  ],
  plugins: ['@babel/plugin-transform-export-namespace-from'],
  // Hermes' debug parser cannot load native generators produced in callbacks.
  // Release builds retain the preset's native-generator/bytecode pipeline.
  env: {
    development: {
      plugins: [
        '@babel/plugin-transform-logical-assignment-operators',
        '@babel/plugin-transform-nullish-coalescing-operator',
        '@babel/plugin-transform-regenerator',
      ],
    },
  },
};
