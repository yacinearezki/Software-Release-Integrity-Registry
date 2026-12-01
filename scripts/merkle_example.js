// prints a real seven leaf rfc 6962 tree, used in the documentation and
// handy when presenting: same shape as the example in the rfc itself
import { leafHash, mth, inclusionPath, consistencyPath } from '../shared/merkle.js';
import { bytesToHex } from '../shared/crypto.js';

const hex = (x) => bytesToHex(x);

const leaves = Array.from({ length: 7 }, (_, i) => leafHash(`release-${i}`));

console.log('leaf hashes (leaf = sha256(0x00 || data)):');
leaves.forEach((l, i) => console.log(`  d${i}: ${hex(l)}`));

console.log('\ninterior nodes:');
console.log('  a = H(d0,d1)  =', hex(mth(leaves.slice(0, 2))));
console.log('  b = H(d2,d3)  =', hex(mth(leaves.slice(2, 4))));
console.log('  c = H(d4,d5)  =', hex(mth(leaves.slice(4, 6))));
console.log('  d6 leaf       =', hex(leaves[6]));
console.log('  g = H(a,b)    =', hex(mth(leaves.slice(0, 4))));
console.log('  i = H(c,d6)   =', hex(mth(leaves.slice(4, 7))));
console.log('  root = H(g,i) =', hex(mth(leaves)));

console.log('\nroot computed by the tree builder:', hex(mth(leaves)));

console.log('\ninclusion proof for d0 (expect shape [b, h, l]):');
console.log(' ', inclusionPath(leaves, 0).map(hex));
console.log('inclusion proof for d6 (expect shape [i, k]):');
console.log(' ', inclusionPath(leaves, 6).map(hex));

console.log('\nconsistency proof 3 -> 7 (rfc says [c, d, g, l]):');
console.log(' ', consistencyPath(leaves, 3).map(hex));
console.log('consistency proof 4 -> 7 (rfc says [l]):');
console.log(' ', consistencyPath(leaves, 4).map(hex));
