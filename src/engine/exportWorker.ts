export interface ExportWorkerRequest {
  type: 'ASSEMBLE';
  chunks: Blob[];
  mimeType: string;
}

export interface ExportWorkerResponse {
  type: 'DONE';
  blob: Blob;
}

self.onmessage = (e: MessageEvent<ExportWorkerRequest>) => {
  if (e.data.type === 'ASSEMBLE') {
    const blob = new Blob(e.data.chunks, { type: e.data.mimeType });
    const response: ExportWorkerResponse = { type: 'DONE', blob };
    self.postMessage(response);
  }
};
