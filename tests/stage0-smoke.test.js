import { describe, it, expect } from 'vitest';
import { APP_IDENTITY } from '../src/core/identity.js';

describe('Stage 0 Identity & Foundation', () => {
  it('uses official TechSomadhan and Somadhan-AI identity', () => {
    expect(APP_IDENTITY.brandName).toBe('TechSomadhan');
    expect(APP_IDENTITY.productName).toBe('Somadhan-AI');
    expect(APP_IDENTITY.appDisplayName).toBe('Somadhan-AI');
    expect(APP_IDENTITY.country).toBe('Bangladesh');
    expect(APP_IDENTITY.repoUrl).toBe('https://github.com/techsomadhan-bd/Somadhan-AI');
  });
});
