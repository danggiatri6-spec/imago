/**
 * Zero-dependency OBS Studio WebSocket v5.x Client (OBS 28+ built-in obs-websocket).
 * Allows the 3D Viewer webpage to directly configure OBS scenes (9:16 / 16:9 browser source),
 * push Xiaohongshu / Douyin RTMP URL + Stream Key into OBS, and start/stop streaming
 * without needing any backend relay server.
 */

export interface ObsTelemetry {
  state: "idle" | "connecting" | "connected" | "streaming" | "error";
  kbSent: number;
  durationMs: number;
  message: string;
}

export interface ObsBroadcastSetupParams {
  obsUrl: string;
  obsPassword: string;
  browserSourceUrl: string;
  aspect: "9:16" | "16:9";
  fps: 30 | 60;
  rtmpUrl: string;
  streamKey: string;
  platform: "douyin" | "xiaohongshu" | "rtmp";
}

interface ObsRpcResponse {
  requestType: string;
  requestId: string;
  requestStatus: {
    result: boolean;
    code: number;
    comment?: string;
  };
  responseData?: Record<string, unknown>;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.byteLength; i += 1) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary);
}

/**
 * Pure-JS FIPS 180-4 SHA-256 so OBS WebSocket v5 auth works on http://, file://, LAN IPs,
 * and test environments where WebCrypto crypto.subtle may be unavailable.
 */
function sha256Bytes(input: Uint8Array): Uint8Array {
  const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ]);
  const H = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);
  const bitLen = input.length * 8;
  const paddedLen = Math.ceil((input.length + 9) / 64) * 64;
  const msg = new Uint8Array(paddedLen);
  msg.set(input);
  msg[input.length] = 0x80;
  const view = new DataView(msg.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  const w = new Uint32Array(64);
  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i += 1) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i += 1) {
      const s0 = ((w[i - 15]! >>> 7) | (w[i - 15]! << 25)) ^ ((w[i - 15]! >>> 18) | (w[i - 15]! << 14)) ^ (w[i - 15]! >>> 3);
      const s1 = ((w[i - 2]! >>> 17) | (w[i - 2]! << 15)) ^ ((w[i - 2]! >>> 19) | (w[i - 2]! << 13)) ^ (w[i - 2]! >>> 10);
      w[i] = (w[i - 16]! + s0 + w[i - 7]! + s1) >>> 0;
    }
    let a = H[0]!, b = H[1]!, c = H[2]!, d = H[3]!, e = H[4]!, f = H[5]!, g = H[6]!, h = H[7]!;
    for (let i = 0; i < 64; i += 1) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[i]! + w[i]!) >>> 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + temp1) >>> 0;
      d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
    }
    H[0] = (H[0]! + a) >>> 0; H[1] = (H[1]! + b) >>> 0; H[2] = (H[2]! + c) >>> 0; H[3] = (H[3]! + d) >>> 0;
    H[4] = (H[4]! + e) >>> 0; H[5] = (H[5]! + f) >>> 0; H[6] = (H[6]! + g) >>> 0; H[7] = (H[7]! + h) >>> 0;
  }
  const out = new Uint8Array(32);
  const outView = new DataView(out.buffer);
  for (let i = 0; i < 8; i += 1) {
    outView.setUint32(i * 4, H[i]!, false);
  }
  return out;
}

async function digestSha256Base64(text: string): Promise<string> {
  const data = new TextEncoder().encode(text);
  const subtle = typeof globalThis !== "undefined" ? globalThis.crypto?.subtle : undefined;
  if (subtle) {
    const hash = await subtle.digest("SHA-256", data);
    return bytesToBase64(new Uint8Array(hash));
  }
  return bytesToBase64(sha256Bytes(data));
}

/**
 * Computes OBS WebSocket v5 SHA-256 challenge-response authentication string:
 * base64(SHA256(base64(SHA256(password + salt)) + challenge))
 */
export async function computeObsAuthString(
  password: string,
  salt: string,
  challenge: string,
): Promise<string> {
  const secretB64 = await digestSha256Base64(`${password}${salt}`);
  return digestSha256Base64(`${secretB64}${challenge}`);
}

export class ObsWebSocketClient {
  private ws: WebSocket | null = null;
  private reqCounter = 0;
  private pending = new Map<
    string,
    { resolve: (res: ObsRpcResponse) => void; reject: (err: Error) => void; timer: number }
  >();
  private pollTimer: number | null = null;

  get isOpen(): boolean {
    return this.ws !== null && this.ws.readyState === WebSocket.OPEN;
  }

  async connect(url: string, password = "", timeoutMs = 5000): Promise<void> {
    this.disconnect();
    const target = url.trim() || "ws://127.0.0.1:4455";

    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const fail = (msg: string) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        this.disconnect();
        reject(new Error(msg));
      };
      const succeed = () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        resolve();
      };

      const timer = window.setTimeout(() => {
        fail("连接 OBS 超时，请确认 OBS 已打开并在「工具 → WebSocket 服务器设置」中开启服务");
      }, timeoutMs);

      let ws: WebSocket;
      try {
        ws = new WebSocket(target);
      } catch (err) {
        fail(err instanceof Error ? err.message : "无法建立 WebSocket 连接（HTTPS 预览页需下载本地运行）");
        return;
      }
      this.ws = ws;

      ws.onerror = () => {
        fail("无法连接到本机 OBS（请确认 OBS 已开启 WebSocket 服务且端口为 4455）");
      };

      ws.onclose = () => {
        if (!settled) {
          fail("OBS 连接已断开（若开启了密码校验，请检查 OBS WebSocket 密码是否正确）");
        }
        for (const [, p] of this.pending) {
          window.clearTimeout(p.timer);
          p.reject(new Error("OBS 连接已关闭"));
        }
        this.pending.clear();
      };

      ws.onmessage = (ev) => {
        let msg: { op: number; d?: Record<string, unknown> };
        try {
          msg = JSON.parse(String(ev.data)) as { op: number; d?: Record<string, unknown> };
        } catch {
          return;
        }

        // Op 0: Hello
        if (msg.op === 0 && msg.d) {
          const authInfo = msg.d.authentication as { challenge?: string; salt?: string } | undefined;
          const sendIdentify = async () => {
            const payload: Record<string, unknown> = {
              rpcVersion: 1,
              eventSubscriptions: 0,
            };
            if (authInfo?.challenge && authInfo?.salt) {
              if (!password) {
                fail("OBS 开启了 WebSocket 密码验证，请在下方填入 OBS 密码后再连接");
                return;
              }
              payload.authentication = await computeObsAuthString(
                password,
                authInfo.salt,
                authInfo.challenge,
              );
            }
            ws.send(JSON.stringify({ op: 1, d: payload }));
          };
          void sendIdentify().catch((e) => fail(e instanceof Error ? e.message : "OBS 鉴权失败"));
          return;
        }

        // Op 2: Identified
        if (msg.op === 2) {
          succeed();
          return;
        }

        // Op 7: RequestResponse
        if (msg.op === 7 && msg.d) {
          const resp = msg.d as unknown as ObsRpcResponse;
          const entry = this.pending.get(resp.requestId);
          if (entry) {
            window.clearTimeout(entry.timer);
            this.pending.delete(resp.requestId);
            entry.resolve(resp);
          }
        }
      };
    });
  }

  async call(
    requestType: string,
    requestData?: Record<string, unknown>,
    timeoutMs = 5000,
  ): Promise<ObsRpcResponse> {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      throw new Error("尚未连接到本机 OBS");
    }
    const requestId = `world-obs-${++this.reqCounter}`;
    return new Promise<ObsRpcResponse>((resolve, reject) => {
      const timer = window.setTimeout(() => {
        this.pending.delete(requestId);
        reject(new Error(`OBS 请求超时: ${requestType}`));
      }, timeoutMs);
      this.pending.set(requestId, { resolve, reject, timer });
      this.ws!.send(
        JSON.stringify({
          op: 6,
          d: {
            requestType,
            requestId,
            ...(requestData ? { requestData } : {}),
          },
        }),
      );
    });
  }

  /**
   * Automatically configures OBS video canvas (720x1280 or 1280x720), creates or updates
   * the "WORLD 3D 直播画面" browser source in the active scene, and sets RTMP server + key.
   */
  async configureWorldBroadcast(params: ObsBroadcastSetupParams): Promise<void> {
    const width = params.aspect === "9:16" ? 720 : 1280;
    const height = params.aspect === "9:16" ? 1280 : 720;

    // 1. Set OBS video resolution (best-effort; skipped cleanly if OBS is already streaming)
    try {
      await this.call("SetVideoSettings", {
        baseWidth: width,
        baseHeight: height,
        outputWidth: width,
        outputHeight: height,
        fpsNumerator: params.fps,
        fpsDenominator: 1,
      });
    } catch {
      // Non-fatal if stream/recording is active
    }

    // 2. Ensure "WORLD 3D 直播画面" browser source exists in current scene
    const inputName = "WORLD 3D 直播画面";
    const inputSettings = {
      url: params.browserSourceUrl,
      width,
      height,
      fps: params.fps,
      fps_custom: true,
      reroute_audio: false,
    };

    const updateRes = await this.call("SetInputSettings", {
      inputName,
      inputSettings,
      overlay: true,
    });

    if (!updateRes.requestStatus.result) {
      const sceneRes = await this.call("GetCurrentProgramScene");
      const sceneName =
        (sceneRes.responseData?.currentProgramSceneName as string | undefined) ||
        (sceneRes.responseData?.sceneName as string | undefined);
      if (sceneName) {
        await this.call("CreateInput", {
          sceneName,
          inputName,
          inputKind: "browser_source",
          inputSettings,
          sceneItemEnabled: true,
        });
      }
    }

    // 3. Configure custom RTMP server + Stream Key (Xiaohongshu / Douyin / Custom)
    if (params.rtmpUrl.trim()) {
      const rtmpRes = await this.call("SetStreamServiceSettings", {
        streamServiceType: "rtmp_custom",
        streamServiceSettings: {
          server: params.rtmpUrl.trim(),
          key: params.streamKey.trim(),
        },
      });
      if (!rtmpRes.requestStatus.result) {
        throw new Error(rtmpRes.requestStatus.comment || "写入 OBS 推流地址失败");
      }
    }
  }

  async startStream(): Promise<void> {
    const res = await this.call("StartStream");
    if (!res.requestStatus.result) {
      // Code 500 = output already active, treat as success
      if (res.requestStatus.code !== 500) {
        throw new Error(res.requestStatus.comment || "OBS 启动推流失败，请检查 RTMP 推流地址和推流码");
      }
    }
  }

  async stopStream(): Promise<void> {
    if (this.pollTimer !== null) {
      window.clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    if (!this.isOpen) return;
    try {
      await this.call("StopStream");
    } catch {
      // Ignore if already stopped
    }
  }

  startStatusPolling(
    platformLabel: string,
    onTelemetry: (t: ObsTelemetry) => void,
  ): void {
    if (this.pollTimer !== null) {
      window.clearInterval(this.pollTimer);
    }
    this.pollTimer = window.setInterval(() => {
      if (!this.isOpen) return;
      void this.call("GetStreamStatus")
        .then((res) => {
          if (!res.requestStatus.result || !res.responseData) return;
          const active = Boolean(res.responseData.outputActive);
          const bytes = Number(res.responseData.outputBytes ?? 0);
          const durationMs = Number(res.responseData.outputDuration ?? 0);
          const kbSent = Math.round(bytes / 1024);
          onTelemetry({
            state: active ? "streaming" : "connected",
            kbSent,
            durationMs,
            message: active
              ? `🟢 OBS 正在推流至${platformLabel}（已发送 ${kbSent.toLocaleString()} KB）`
              : `🟡 已连接本机 OBS（当前未推流）`,
          });
        })
        .catch(() => {
          // Ignore transient poll errors
        });
    }, 2000);
  }

  disconnect(): void {
    if (this.pollTimer !== null) {
      window.clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    for (const [, p] of this.pending) {
      window.clearTimeout(p.timer);
      p.reject(new Error("OBS 连接已断开"));
    }
    this.pending.clear();
    if (this.ws) {
      try {
        this.ws.onopen = null;
        this.ws.onmessage = null;
        this.ws.onerror = null;
        this.ws.onclose = null;
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
  }
}
