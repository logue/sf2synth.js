import { describe, expect, it, rs } from 'rstack/test';

import { createLink, mocks, placeholder, query, soundFont, synthesizer, setupPage } from './page';

import Loader from '@/Loader';

setupPage();

describe('Loading errors', () => {
  const expectErrorMessage = async () => {
    await rs.waitFor(() => {
      expect(query('.alert.theme-danger').innerText).toContain(Loader.MSG_ERROR);
    });
    expect(console.error).toHaveBeenCalledWith('[Loader] Error occurred:', expect.any(Error));
    expect(placeholder.querySelector('.synthesizer')).toBeNull();
  };

  it('shows an error when the SoundFont does not exist', async () => {
    rs.stubGlobal(
      'fetch',
      rs.fn(async () => new Response('Not Found', { status: 404, statusText: 'Not Found' }))
    );
    await createLink().setup();

    await expectErrorMessage();
    expect(mocks.cache.put).not.toHaveBeenCalled();
  });

  it('shows an error when the network fails', async () => {
    rs.stubGlobal(
      'fetch',
      rs.fn(async () => Promise.reject(new TypeError('Failed to fetch')))
    );
    await createLink().setup();

    await expectErrorMessage();
  });

  it.each([
    [
      'is not a SoundFont',
      new TextEncoder().encode('<!DOCTYPE html><title>Not a SoundFont</title>')
    ],
    ['is empty', new Uint8Array()],
    ['is truncated', soundFont.slice(0, soundFont.length / 2)]
  ])('shows an error when the downloaded file %s', async (_name, body) => {
    rs.stubGlobal(
      'fetch',
      rs.fn(async () => new Response(body))
    );
    await createLink().setup();

    await expectErrorMessage();
  });

  it('throws when an invalid buffer is given', () => {
    expect(() => createLink().setupByBuffer(new TextEncoder().encode('RIFF?'))).toThrow(Error);
  });
});

describe('Loading indicator', () => {
  it('shows the progress while loading and removes it when ready', async () => {
    let controller: ReadableStreamDefaultController<Uint8Array> | undefined;
    const stream: ReadableStream<Uint8Array> = new ReadableStream({
      start(value) {
        controller = value;
      }
    });
    rs.stubGlobal(
      'fetch',
      rs.fn(
        async () =>
          new Response(stream, { headers: { 'Content-Length': soundFont.length.toString() } })
      )
    );
    const loaded = rs.fn();
    const link = createLink();
    link.setLoadCallback(loaded);
    const setup = link.setup();

    expect(query('.alert.theme-warning').innerText).toContain(Loader.MSG_LOADING);
    expect(query('[role="progressbar"]').ariaValueNow).toBe('0');

    const half = Math.ceil(soundFont.length / 2);
    controller?.enqueue(soundFont.slice(0, half));
    await rs.waitFor(() => {
      expect(query('[role="progressbar"]').ariaValueNow).toBe('50');
    });
    expect(query('.progress-bar').style.width).toBe('50%');
    expect(query('.alert.theme-warning').innerText).toContain(`${half} of ${soundFont.length}`);
    expect(loaded).not.toHaveBeenCalled();

    controller?.enqueue(soundFont.slice(half));
    controller?.close();
    await setup;

    expect(loaded).toHaveBeenCalledTimes(1);
    expect(mocks.postMessage).toHaveBeenCalledWith('link,ready', expect.anything());
    expect(placeholder.querySelector('.alert')).toBeNull();
    expect(synthesizer()).toBeDefined();
  });
});
