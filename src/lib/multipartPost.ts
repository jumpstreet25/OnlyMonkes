/**
 * POST a multipart FormData body with XMLHttpRequest.
 *
 * On 3.1 (Expo SDK 58) the global fetch is expo/fetch, which cannot send
 * React Native file parts ({ uri, name, type }) and throws "Unsupported
 * FormDataPart implementation" (Sentry ONLYMONKES-1T). XHR still goes through
 * RN's own networking, which reads those parts from disk natively, so big
 * videos never pass through JS memory.
 */
export interface MultipartResponse {
  ok: boolean;
  status: number;
  text(): Promise<string>;
  json(): Promise<unknown>;
}

export function postMultipart(
  url: string,
  form: FormData,
  opts: { headers?: Record<string, string>; timeoutMs?: number } = {},
): Promise<MultipartResponse> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url);
    for (const [k, v] of Object.entries(opts.headers ?? {})) xhr.setRequestHeader(k, v);
    xhr.timeout = opts.timeoutMs ?? 30_000;
    xhr.onload = () => {
      const body = typeof xhr.responseText === 'string' ? xhr.responseText : '';
      resolve({
        ok: xhr.status >= 200 && xhr.status < 300,
        status: xhr.status,
        text: async () => body,
        json: async () => JSON.parse(body),
      });
    };
    xhr.onerror = () => reject(new Error('Network request failed'));
    xhr.ontimeout = () => reject(new Error('Upload timed out'));
    xhr.send(form);
  });
}
