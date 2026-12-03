// Expo Router 57 uses query-string 7's CommonJS decoder contract. The patched
// upstream decoder is ESM; bridge its default export without changing decoding.
// Remove this bridge once the supported Router no longer needs the old contract.
const decoder = require('safe-uri-decoder');
module.exports = decoder.default ?? decoder;
