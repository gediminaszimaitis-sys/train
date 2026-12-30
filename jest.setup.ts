// Shared mock for component tests: the shared Screen reads the safe-area insets (as in EAT).
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
