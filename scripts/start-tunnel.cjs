const localtunnel = require('localtunnel');
const https = require('https');

async function getPublicIp() {
  return new Promise((resolve) => {
    https.get('https://api.ipify.org', (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => resolve(data.trim()));
    }).on('error', () => resolve('Unknown'));
  });
}

async function start() {
  const ip = await getPublicIp();
  console.log('Public IP (Tunnel Password):', ip);

  async function connect() {
    try {
      console.log('Starting localtunnel on port 5173...');
      const tunnel = await localtunnel({ port: 5173, subdomain: 'universe-vr-2026' });
      console.log('Tunnel URL:', tunnel.url);
      console.log('Password for mobile access:', ip);

      tunnel.on('close', () => {
        console.log('Tunnel closed. Reconnecting in 3s...');
        setTimeout(connect, 3000);
      });

      tunnel.on('error', (err) => {
        console.warn('Tunnel error:', err.message);
        try { tunnel.close(); } catch {}
        setTimeout(connect, 3000);
      });
    } catch (err) {
      console.warn('Failed to start tunnel:', err.message, '- Retrying in 5s...');
      setTimeout(connect, 5000);
    }
  }

  connect();
}

start();
