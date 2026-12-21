import { describe, it, expect } from 'vitest';
import {
  ALLOWED_PATHS,
  CATEGORY_VALUES,
  buildTarget,
  sanitizeSearch,
  validateAssistantAction,
} from './actionGuard.js';

describe('validateAssistantAction', () => {
  it('accepts every allowlisted path', () => {
    for (const path of ALLOWED_PATHS) {
      const action = validateAssistantAction({ type: 'NAVIGATE', payload: { path } });
      expect(action, path).toEqual({ type: 'NAVIGATE', payload: { path } });
    }
  });

  it('accepts a valid search and category', () => {
    expect(
      validateAssistantAction({
        type: 'NAVIGATE',
        payload: { path: '/explore', query: { search: 'camera', category: 'electronics' } },
      })
    ).toEqual({
      type: 'NAVIGATE',
      payload: { path: '/explore', query: { search: 'camera', category: 'electronics' } },
    });
  });

  it('rejects anything that is not a NAVIGATE action', () => {
    expect(validateAssistantAction(null)).toBeNull();
    expect(validateAssistantAction('NAVIGATE')).toBeNull();
    expect(validateAssistantAction({ type: 'EXECUTE', payload: { path: '/explore' } })).toBeNull();
    expect(validateAssistantAction({ type: 'NAVIGATE' })).toBeNull();
    expect(validateAssistantAction({ payload: { path: '/explore' } })).toBeNull();
    expect(validateAssistantAction({ type: 'navigate', payload: { path: '/explore' } })).toBeNull();
  });

  it('rejects paths outside the allowlist', () => {
    const badPaths = [
      '/items/653f11111111111111111111',
      '/borrowing/653f11111111111111111111',
      '/login',
      '/register',
      '/onboarding',
      '/',
      '/explore/extra',
      '/EXPLORE',
      'explore',
      '//evil.com',
      'https://evil.com',
      'javascript:alert(1)',
      '/explore?evil=1',
    ];
    for (const path of badPaths) {
      expect(validateAssistantAction({ type: 'NAVIGATE', payload: { path } }), path).toBeNull();
    }
  });

  it('rejects unknown payload and query keys', () => {
    expect(
      validateAssistantAction({ type: 'NAVIGATE', payload: { path: '/explore', run: 'now' } })
    ).toBeNull();
    expect(
      validateAssistantAction({ type: 'NAVIGATE', payload: { path: '/explore', query: { evil: 'x' } } })
    ).toBeNull();
    expect(
      validateAssistantAction({ type: 'NAVIGATE', payload: { path: '/explore', query: { page: '999' } } })
    ).toBeNull();
    expect(
      validateAssistantAction({ type: 'NAVIGATE', payload: { path: '/explore', query: 'search=camera' } })
    ).toBeNull();
  });

  it('rejects unknown categories and keeps valid ones', () => {
    expect(
      validateAssistantAction({ type: 'NAVIGATE', payload: { path: '/explore', query: { category: 'spaceships' } } })
    ).toBeNull();
    expect(
      validateAssistantAction({ type: 'NAVIGATE', payload: { path: '/explore', query: { category: 'tools' } } })
    ).toEqual({ type: 'NAVIGATE', payload: { path: '/explore', query: { category: 'tools' } } });
    for (const category of CATEGORY_VALUES) {
      expect(
        validateAssistantAction({ type: 'NAVIGATE', payload: { path: '/explore', query: { category } } }),
        category
      ).not.toBeNull();
    }
  });

  it('drops junk searches but keeps valid ones', () => {
    expect(
      validateAssistantAction({ type: 'NAVIGATE', payload: { path: '/explore', query: { search: '   ' } } })
    ).toEqual({ type: 'NAVIGATE', payload: { path: '/explore' } });
    expect(
      validateAssistantAction({ type: 'NAVIGATE', payload: { path: '/explore', query: { search: 123 } } })
    ).toEqual({ type: 'NAVIGATE', payload: { path: '/explore' } });
    const long = validateAssistantAction({
      type: 'NAVIGATE',
      payload: { path: '/explore', query: { search: 'x'.repeat(200) } },
    });
    expect(long.payload.query.search.length).toBeLessThanOrEqual(80);
  });
});

describe('sanitizeSearch', () => {
  it('collapses whitespace and trims', () => {
    expect(sanitizeSearch('  cordless   drill  ')).toBe('cordless drill');
  });

  it('strips control characters', () => {
    const bell = String.fromCharCode(7);
    const tab = String.fromCharCode(9);
    expect(sanitizeSearch(`cam${bell}era`)).toBe('cam era');
    expect(sanitizeSearch(`a${tab}b`)).toBe('a b');
  });

  it('caps length and rejects non-strings and blanks', () => {
    expect(sanitizeSearch('y'.repeat(200))).toHaveLength(80);
    expect(sanitizeSearch(123)).toBeNull();
    expect(sanitizeSearch(null)).toBeNull();
    expect(sanitizeSearch('   ')).toBeNull();
  });
});

describe('buildTarget', () => {
  it('builds a plain path', () => {
    expect(buildTarget({ path: '/borrowing' })).toBe('/borrowing');
  });

  it('encodes query values', () => {
    expect(buildTarget({ path: '/explore', query: { search: 'cordless drill' } })).toBe(
      '/explore?search=cordless+drill'
    );
    expect(buildTarget({ path: '/explore', query: { category: 'tools' } })).toBe('/explore?category=tools');
  });

  it('returns null for invalid payloads', () => {
    expect(buildTarget(null)).toBeNull();
    expect(buildTarget({})).toBeNull();
  });
});
