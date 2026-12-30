import { render, screen } from '@testing-library/react-native';

import { Notice } from '@/components/notice';
import { lt } from '@/i18n/lt';

jest.mock('@/components/icon', () => jest.requireActual('@/train/test-support/icon-probe').iconModule);

describe('Notice: the tone decides the icon (an error is not a success), and no sign is typed into the words', () => {
  it.each([
    ['ok', 'icon:patikrinta'],
    ['error', 'icon:klaida'],
    ['unclear', 'icon:ispejimas'],
  ] as const)('%s shows %s', async (tone, id) => {
    await render(<Notice tone={tone}>{lt.status.verified}</Notice>);
    expect(screen.getByText(lt.status.verified)).toBeTruthy();
    expect(screen.getByTestId(id)).toBeTruthy();
    for (const other of ['icon:patikrinta', 'icon:klaida', 'icon:ispejimas'].filter((x) => x !== id)) expect(screen.queryByTestId(other)).toBeNull();
  });
});
