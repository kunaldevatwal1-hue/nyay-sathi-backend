// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import i18n from './i18n';

describe('translations', () => {
  it('has every English key in Hindi', () => {
    const english = i18n.getResourceBundle('en', 'translation') as Record<string, string>;
    const hindi = i18n.getResourceBundle('hi', 'translation') as Record<string, string>;
    for (const key of Object.keys(english)) expect(hindi[key], key).toBeTruthy();
  });
});
