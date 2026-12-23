import { describe, it, expect } from 'vitest';
import { keyText, insertAt, backspaceAt } from './name-keyboard';

describe('keyText', () => {
  it('handles letters with shift and caps', () => {
    expect(keyText('a', false)).toBe('a');
    expect(keyText('a', true)).toBe('A');
    // caps effect is handled by caller, but keyText should work with shift flag
    expect(keyText('b', true)).toBe('B');
  });
  it('handles symbols with shift', () => {
    expect(keyText('1', false)).toBe('1');
    expect(keyText('1', true)).toBe('!');
    expect(keyText('-', false)).toBe('-');
    expect(keyText('-', true)).toBe('_');
  });
  it('passes through unknown keys', () => {
    expect(keyText('€', false)).toBe('€');
    expect(keyText('€', true)).toBe('€');
  });
});

describe('insertAt', () => {
  it('inserts at caret', () => {
    const result = insertAt('abc', 1, 1, 'X');
    expect(result).toEqual({ value: 'aXbc', caret: 2 });
  });
  it('replaces selection', () => {
    const result = insertAt('hello', 1, 4, 'i');
    expect(result).toEqual({ value: 'hio', caret: 2 });
  });
});

describe('backspaceAt', () => {
  it('deletes selection', () => {
    const result = backspaceAt('hello', 1, 4);
    expect(result).toEqual({ value: 'ho', caret: 1 });
  });
  it('deletes single char before caret', () => {
    const result = backspaceAt('abc', 2, 2);
    expect(result).toEqual({ value: 'ac', caret: 1 });
  });
  it('handles surrogate pair', () => {
    const smile = '😀'; // surrogate pair length 2
    const result = backspaceAt(smile + 'a', 2, 2);
    expect(result).toEqual({ value: 'a', caret: 0 });
  });
});
