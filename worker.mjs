import { transcribe } from './transcription.mjs';

self.onmessage = ({ data }) => {
  try {
    const result = transcribe(data, value => self.postMessage({ progress: value }));
    self.postMessage({ result });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : String(error) });
  }
};
