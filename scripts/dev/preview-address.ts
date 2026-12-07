const configuredPort = process.env.HSR_PREVIEW_PORT ?? '15173';
const port = Number(configuredPort);
if (!/^\d+$/.test(configuredPort) || port < 1 || port > 65_535)
  throw new Error('HSR_PREVIEW_PORT must be a port number from 1 to 65535');

export const previewAddress = { host: '127.0.0.1', port };
export const previewOrigin = `http://${previewAddress.host}:${previewAddress.port}`;
