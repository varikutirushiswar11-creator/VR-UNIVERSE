const localtunnel = require('localtunnel');
const fs = require('fs');

(async () => {
  try {
    console.log('Opening localtunnel on port 5173...');
    const tunnel = await localtunnel({ port: 5173 });
    console.log('PUBLIC_TUNNEL_URL=' + tunnel.url);
    fs.writeFileSync('tunnel_url.txt', tunnel.url, 'utf8');

    tunnel.on('close', () => {
      console.log('Tunnel closed');
    });

    tunnel.on('error', (err) => {
      console.error('Tunnel error:', err);
    });
  } catch (err) {
    console.error('Failed to open tunnel:', err);
  }
})();
