// Deux applications sur cet ordinateur : elles écoutent sur 127.0.0.1, sans annonce ni recherche réseau.
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const interfaces = require('../../electron/lan/interfaces.cjs');
const mdns = require('../../electron/lan/mdns.cjs');
const shareLink = require('../../electron/lan/share-link.cjs');

const loopback = () => [{ name: 'loopback', ip: '127.0.0.1', netmask: '255.0.0.0' }];
interfaces.listListenAddresses = loopback;
interfaces.listPrivateLanInterfaces = loopback;

// L'annonce et la recherche restent en mémoire.
const announced = new Set();
mdns.browse = async ({ tag } = {}) =>
  [...announced].filter((a) => !tag || a.tags.includes(tag)).map((a) => ({ host: '127.0.0.1', port: a.port }));
mdns.Advertiser = class {
  constructor({ port, tags = [] }) {
    Object.assign(this, { port, tags });
  }
  async start() {
    announced.add(this);
  }
  stop() {
    announced.delete(this);
  }
};

// Hors essai, une adresse de cet ordinateur est refusée dans un lien.
const { filterAddresses } = shareLink;
shareLink.filterAddresses = (addresses, locals) => filterAddresses(addresses, locals, { allowLoopback: true });
