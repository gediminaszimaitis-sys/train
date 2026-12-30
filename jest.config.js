module.exports = {
  preset: 'jest-expo',
  setupFilesAfterEnv: ['<rootDir>/jest.setup.ts'],
  testPathIgnorePatterns: ['/node_modules/', '/e2e/', '/e2e-auth/', '/dist/', '/dist-auth/'],
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/src/$1',
    // Icons are imported one file at a time; Jest takes the CommonJS build of that file (the default one is ES modules). Same as in EAT.
    '^lucide-react-native/icons/(.*)$': '<rootDir>/node_modules/lucide-react-native/dist/cjs/icons/$1.js',
  },
};
