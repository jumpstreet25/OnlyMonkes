import { fetchConfig, CONFIG_BASE, GITHUB_CONFIG_BASE } from '@/lib/configFetch';

const calls: string[] = [];
const respond = (ok: boolean) => ({ ok, status: ok ? 200 : 404 }) as Response;

afterEach(() => { calls.length = 0; });

describe('fetchConfig', () => {
  it('reads onlymonkes.app first and stops there when it answers', async () => {
    global.fetch = jest.fn(async (u: any) => { calls.push(String(u)); return respond(true); }) as any;
    await fetchConfig('app-config.json');
    expect(calls).toHaveLength(1);
    expect(calls[0].startsWith(CONFIG_BASE + 'app-config.json?t=')).toBe(true);
  });

  it('falls back to GitHub on a 404 or a network error', async () => {
    global.fetch = jest.fn(async (u: any) => { calls.push(String(u)); return respond(String(u).startsWith(GITHUB_CONFIG_BASE)); }) as any;
    expect((await fetchConfig('racer.json')).ok).toBe(true);
    expect(calls[1].startsWith(GITHUB_CONFIG_BASE + 'racer.json?t=')).toBe(true);
    calls.length = 0;
    global.fetch = jest.fn(async (u: any) => { calls.push(String(u)); if (String(u).startsWith(CONFIG_BASE)) throw new Error('offline'); return respond(true); }) as any;
    expect((await fetchConfig('racer.json')).ok).toBe(true);
    expect(calls).toHaveLength(2);
  });

  it("does not start a second request once the caller's timeout fired", async () => {
    const ac = new AbortController();
    global.fetch = jest.fn(async (u: any) => { calls.push(String(u)); ac.abort(); throw new Error('aborted'); }) as any;
    await expect(fetchConfig('app-update.json', { signal: ac.signal })).rejects.toThrow('aborted');
    expect(calls).toHaveLength(1);
  });
});
