import http from 'node:http';
import net from 'node:net';
import { parseScanUrl, resolvePublicHost } from './validate-url';

// A fresh proxy per scan. DNS is checked for every connection and the actual
// socket connects to that checked IP, never to a hostname resolved a second time.
export async function createScanProxy() {
  const sockets = new Set<net.Socket>();
  const track = (socket: net.Socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
    socket.on('error', () => socket.destroy());
    socket.setTimeout(30000, () => socket.destroy());
    return socket;
  };
  const server = http.createServer(async (req, res) => {
    try {
      const url = parseScanUrl(req.url);
      if (url.protocol !== 'http:' || !['GET', 'HEAD'].includes(req.method ?? '')) throw new Error('Blocked request');
      const address = await resolvePublicHost(url.hostname);
      if (res.destroyed) return;
      const headers: http.OutgoingHttpHeaders = { ...req.headers, host: url.host };
      delete headers['proxy-authorization'];
      delete headers['proxy-connection'];
      const upstream = http.request({
        hostname: address, port: 80, path: url.pathname + url.search,
        method: req.method, headers, agent: false,
      }, response => {
        res.writeHead(response.statusCode ?? 502, response.headers);
        response.pipe(res);
      });
      upstream.on('socket', track);
      upstream.on('error', () => { if (!res.headersSent) res.writeHead(502); res.end(); });
      res.on('close', () => upstream.destroy());
      upstream.end();
    } catch { res.writeHead(403, { 'x-scanly-blocked': '1' }); res.end('Destination blocked'); }
  });
  server.on('connection', track);
  server.on('connect', async (req, client, head) => {
    try {
      const url = parseScanUrl(`https://${req.url}`);
      if (!req.url?.endsWith(':443')) throw new Error('Blocked port');
      const address = await resolvePublicHost(url.hostname);
      if (client.destroyed) return;
      const upstream = track(net.connect({ host: address, port: 443 }));
      client.on('close', () => upstream.destroy());
      upstream.on('close', () => client.destroy());
      upstream.on('connect', () => {
        client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
        if (head.length) upstream.write(head);
        client.pipe(upstream); upstream.pipe(client);
      });
    } catch { client.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n'); }
  });
  server.on('upgrade', (_req, socket) => socket.destroy());
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address() as net.AddressInfo;
  return {
    url: `http://127.0.0.1:${address.port}`,
    close: async () => {
      for (const socket of sockets) socket.destroy();
      await new Promise<void>(resolve => server.close(() => resolve()));
    },
  };
}
