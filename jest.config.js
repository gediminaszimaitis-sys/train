module.exports = {
  preset: 'jest-expo',
  testPathIgnorePatterns: ['/node_modules/', '/e2e/', '/e2e-auth/', '/dist/', '/dist-auth/'],
  moduleNameMapper: { '^@/(.*)$': '<rootDir>/src/$1' },
};
