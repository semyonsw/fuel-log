import { beforeEach, describe, expect, it } from 'vitest';

import { useChatRequest } from './chatRequest';

beforeEach(() => {
  useChatRequest.setState({ pending: null });
});

describe('chatRequest', () => {
  it('starts empty', () => {
    expect(useChatRequest.getState().pending).toBeNull();
    expect(useChatRequest.getState().take()).toBeNull();
  });

  it('take returns the request once, then nothing (no double send)', () => {
    useChatRequest.getState().request({ text: 'hello', title: 'T' });
    expect(useChatRequest.getState().pending).toEqual({ text: 'hello', title: 'T' });
    expect(useChatRequest.getState().take()).toEqual({ text: 'hello', title: 'T' });
    expect(useChatRequest.getState().take()).toBeNull();
    expect(useChatRequest.getState().pending).toBeNull();
  });

  it('a second request before the first is taken replaces it', () => {
    useChatRequest.getState().request({ text: 'one' });
    useChatRequest.getState().request({ text: 'two' });
    expect(useChatRequest.getState().take()).toEqual({ text: 'two' });
    expect(useChatRequest.getState().take()).toBeNull();
  });

  it('ignores a blank request', () => {
    useChatRequest.getState().request({ text: '   ' });
    expect(useChatRequest.getState().pending).toBeNull();
  });
});
