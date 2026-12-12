module.exports = {
  preset: '@react-native/jest-preset',
  testPathIgnorePatterns: ['/node_modules/', '/.local/', '/artifacts/', '/archive/'],
  // shared/core uses ESM-style relative ".js" specifiers (resolved by Metro and tsc).
  moduleNameMapper: { '^(\\.{1,2}/.*)\\.js$': '$1' },
};
