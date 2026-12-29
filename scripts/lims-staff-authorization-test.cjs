const assert = require('node:assert/strict');
const { staffCertificateCovers } = require('../apps/server/dist/modules/lims/lims.service.js');
assert.equal(staffCertificateCovers('A12，B02；总磷', 'A12', 'COD'), true);
assert.equal(staffCertificateCovers('A12，B02；总磷', 'A123', 'COD'), false);
assert.equal(staffCertificateCovers('A12，B02；总磷', 'X00', '总磷'), true);
assert.equal(staffCertificateCovers('COD, 氨氮', 'COD', '未知项目'), true);
assert.equal(staffCertificateCovers('', 'COD', 'COD'), false);
console.log('Staff certificate exact-scope tests passed');
