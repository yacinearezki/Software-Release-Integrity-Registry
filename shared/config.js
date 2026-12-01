// the server's public key, pinned out of band in the client's own config.
// the client uses it to check STH signatures, and refuses the server's
// current /api/server/pubkey if it no longer matches (server re-keyed).
// REGISTRY_SERVER_PUBKEY lets the tests and demo scripts point at a registry
// running a different key without touching the browser bundle.
const pinned = '265c48d38bb85d9d29707b4ee3b5736ad15ad9bd64bc10eb053f59dfd37a9bc8';

export const SERVER_PUBLIC_KEY =
  typeof process !== 'undefined' && process.env && process.env.REGISTRY_SERVER_PUBKEY
    ? process.env.REGISTRY_SERVER_PUBKEY
    : pinned;
