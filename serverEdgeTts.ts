import crypto from 'node:crypto';
import WebSocket from 'ws';
import { HttpsProxyAgent } from 'https-proxy-agent';
import { IsomorphicDRM } from 'edge-tts-universal';

const MS_EDGE_TTS_URL =
  'wss://api.msedgeservices.com/tts/cognitiveservices/websocket/v1';
const SUBSCRIPTION_KEY = '6A5AA1D4EAFF4E9FB37E23D68491D6F4';
const SEC_MS_GEC_VERSION = '1-143.0.3650.75';

export interface EdgeVoiceProfile {
  voiceId: string;
  lang: string;
  rate: string;
  pitch: string;
}

export const EDGE_VOICE_PROFILES: Record<string, EdgeVoiceProfile> = {
  // Primary match for GreenBroRants / viral Roblox rant Shorts (~127 Hz F0, crisp fast ~1.28x cadence, punchy expressive swing)
  Puck: {
    voiceId: 'en-US-AndrewMultilingualNeural',
    lang: 'en-US',
    rate: '+28%',
    pitch: '+24Hz',
  },
  // Deeper suspense narrator with crisp Shorts pace
  Charon: {
    voiceId: 'en-US-ChristopherNeural',
    lang: 'en-US',
    rate: '+24%',
    pitch: '+10Hz',
  },
  // Lively female Shorts storyteller
  Kore: {
    voiceId: 'en-US-AvaMultilingualNeural',
    lang: 'en-US',
    rate: '+22%',
    pitch: '+4Hz',
  },
  // Slightly warmer bold male storyteller
  Fenrir: {
    voiceId: 'en-US-AndrewMultilingualNeural',
    lang: 'en-US',
    rate: '+24%',
    pitch: '+12Hz',
  },
  // Bright energetic youth Shorts pace
  Zephyr: {
    voiceId: 'en-US-GuyNeural',
    lang: 'en-US',
    rate: '+28%',
    pitch: '+4Hz',
  },
};

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function buildSsml(text: string, profile: EdgeVoiceProfile): string {
  const safeText = escapeXml(text.replace(/\s+/g, ' ').trim());
  return [
    `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="${profile.lang}">`,
    `<voice name="${profile.voiceId}">`,
    `<prosody pitch="${profile.pitch}" rate="${profile.rate}" volume="+0%">${safeText}</prosody>`,
    `</voice>`,
    `</speak>`,
  ].join('');
}

export async function synthesizeEdgeNeuralSpeech(
  text: string,
  voiceKey: string
): Promise<Buffer> {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) {
    throw new Error('Speech text is empty.');
  }

  const profile = EDGE_VOICE_PROFILES[voiceKey] || EDGE_VOICE_PROFILES.Puck;
  const secMsGec = await IsomorphicDRM.generateSecMsGec();
  const muid = IsomorphicDRM.generateMuid();
  const connectionId = crypto.randomUUID().replace(/-/g, '');
  const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;

  const url =
    `${MS_EDGE_TTS_URL}?Ocp-Apim-Subscription-Key=${SUBSCRIPTION_KEY}` +
    `&Sec-MS-GEC=${secMsGec}` +
    `&Sec-MS-GEC-Version=${SEC_MS_GEC_VERSION}` +
    `&ConnectionId=${connectionId}`;

  return new Promise<Buffer>((resolve, reject) => {
    let settled = false;
    const audioChunks: Buffer[] = [];

    const finishError = (err: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        ws.terminate();
      } catch {
        // ignore close errors
      }
      reject(err);
    };

    const finishSuccess = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        ws.close();
      } catch {
        // ignore close errors
      }
      const audio = Buffer.concat(audioChunks);
      if (audio.length === 0) {
        reject(new Error('No audio bytes returned by neural voice service.'));
        return;
      }
      resolve(audio);
    };

    const ws = new WebSocket(url, {
      agent: proxy ? new HttpsProxyAgent(proxy) : undefined,
      headers: {
        Pragma: 'no-cache',
        'Cache-Control': 'no-cache',
        Origin: 'chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold',
        'Accept-Encoding': 'gzip, deflate, br, zstd',
        'Accept-Language': 'en-US,en;q=0.9',
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0',
        Cookie: `muid=${muid};`,
      },
    });

    const timer = setTimeout(() => {
      finishError(new Error('Neural voice request timed out.'));
    }, 15_000);

    ws.on('unexpected-response', (_req, res) => {
      finishError(new Error(`Neural voice handshake failed with HTTP ${res.statusCode}.`));
    });

    ws.on('error', (err) => {
      finishError(err instanceof Error ? err : new Error(String(err)));
    });

    ws.on('open', () => {
      const now = new Date().toISOString();
      const configMsg =
        `X-Timestamp:${now}\r\n` +
        `Content-Type:application/json; charset=utf-8\r\n` +
        `Path:speech.config\r\n\r\n` +
        JSON.stringify({
          context: {
            synthesis: {
              audio: {
                metadataoptions: {
                  sentenceBoundaryEnabled: 'false',
                  wordBoundaryEnabled: 'false',
                },
                outputFormat: 'audio-24khz-96kbitrate-mono-mp3',
              },
            },
          },
        });
      ws.send(configMsg);

      const requestId = crypto.randomUUID().replace(/-/g, '');
      const ssml = buildSsml(cleaned, profile);
      const ssmlMsg =
        `X-RequestId:${requestId}\r\n` +
        `Content-Type:application/ssml+xml\r\n` +
        `X-Timestamp:${now}\r\n` +
        `Path:ssml\r\n\r\n` +
        ssml;
      ws.send(ssmlMsg);
    });

    ws.on('message', (data, isBinary) => {
      if (isBinary) {
        const buf = Buffer.isBuffer(data) ? data : Buffer.from(data as ArrayBuffer);
        if (buf.length < 2) return;
        const headerLen = buf.readUInt16BE(0);
        if (buf.length > 2 + headerLen) {
          audioChunks.push(buf.subarray(2 + headerLen));
        }
      } else {
        const textMsg = data.toString();
        if (textMsg.includes('Path:turn.end')) {
          finishSuccess();
        }
      }
    });

    ws.on('close', () => {
      if (!settled) {
        if (audioChunks.length > 0) {
          finishSuccess();
        } else {
          finishError(new Error('Neural voice socket closed before audio completed.'));
        }
      }
    });
  });
}
