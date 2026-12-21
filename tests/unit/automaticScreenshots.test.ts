import { expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../../src/shared/types';
import { SettingsManager } from '../../src/main/settings/SettingsManager';

it('defaults to manual capture and stores the recording preference', () => {
  const settings = new SettingsManager();
  expect(DEFAULT_SETTINGS.automaticScreenshots).toBe(false);
  expect(settings.get('automaticScreenshots')).toBe(false);
  settings.set('automaticScreenshots', true);
  expect(settings.get('automaticScreenshots')).toBe(true);
  settings.set('automaticScreenshots', false);
  expect(settings.get('automaticScreenshots')).toBe(false);
});
