import { launch, login } from './lims-cdp-lib.mjs';
import fs from 'node:fs';

// 验收截图：SSAI 中台与 LIMS 后台拆成两个产品壳。用法：node scripts/lims-product-split-shots.mjs [输出目录]
const OUT = process.argv[2] || '/Users/MAc/Doubao/chats/2026-09-03/new-chat-2';
fs.mkdirSync(OUT, { recursive: true });
const admin = await login('admin', 'Admin@123');
const B = await launch(9385, admin, 1600, 1000);
const groups = `(() => [...document.querySelectorAll('.ad-side .group-title')].map(e => e.textContent.trim()))()`;
const brand = `(() => document.querySelector('.ad-side .brand b')?.textContent.trim())()`;

// LIMS 产品壳
await B.goto('http://localhost:5173/#/admin/lims/samples', 2800);
console.log('LIMS brand:', await B.js(brand), '| groups:', JSON.stringify(await B.js(groups)));
await B.shot(`${OUT}/验收-LIMS-161-LIMS独立产品壳-样品管理.png`);

await B.goto('http://localhost:5173/#/admin/lims/system/users', 2500);
console.log('LIMS 系统设置→用户管理 在 LIMS 壳内:', await B.js(brand), '| url:', await B.js('location.hash'));
await B.shot(`${OUT}/验收-LIMS-162-LIMS壳内用户管理.png`);

// SSAI 中台壳：注入大屏登录态（Bearer token 走 localStorage.auth）
await B.goto('http://localhost:5173/#/help', 1200);
await B.js(`localStorage.setItem('auth', ${JSON.stringify(JSON.stringify({ token: admin }))})`);
await B.goto('http://localhost:5173/#/admin', 3000);
console.log('SSAI brand:', await B.js(brand), '| groups:', JSON.stringify(await B.js(groups)));
console.log('SSAI 侧栏 LIMS 入口:', await B.js(`(() => [...document.querySelectorAll('.ad-side .side-item')].map(e => e.textContent.trim()).filter(t => t.includes('LIMS')))()`));
await B.shot(`${OUT}/验收-LIMS-163-SSAI中台菜单不再混入LIMS.png`);

await B.close();
