const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
const visited=new Set();
function visit(file){
 if(visited.has(file))return;visited.add(file);
 const source=fs.readFileSync(file,'utf8');
 assert(!/from ['"]expo-iap['"]/.test(source),'Billing import reachable from app: '+file);
 for(const match of source.matchAll(/(?:from\s+|import\s*|require\s*\()(['"])(\.[^'"]+)\1/g)){
  const target=path.resolve(path.dirname(file),match[2]);
  const found=[target,target+'.js',target+'.jsx',path.join(target,'index.js')].find(p=>fs.existsSync(p)&&fs.statSync(p).isFile());
  if(found&&/\.(jsx?|tsx?)$/.test(found))visit(found);
 }
}
visit(path.join(root,'App.js'));
assert(![...visited].some(p=>/SubscriptionIntroHost|SubscriptionScreen|services[\\/]playBilling/.test(p)));
const pkg=JSON.parse(fs.readFileSync(path.join(root,'package.json')));
assert(!pkg.dependencies['expo-iap']);
const app=JSON.parse(fs.readFileSync(path.join(root,'app.json'))).expo;
assert(!app.plugins.some(p=>(Array.isArray(p)?p[0]:p)==='expo-iap'));
assert(!fs.readFileSync(path.join(root,'screens/SettingsScreen.js'),'utf8').includes('구독 안내'));
const web=fs.readFileSync(path.join(root,'../web/src/App.jsx'),'utf8');
assert(!web.includes('SubscriptionAccess'));
assert(web.includes('path="/subscription" element={<Navigate to="/dashboard" replace />}'));
assert(fs.readFileSync(path.join(root,'utils/providerUsage.js'),'utf8').includes('/api/maps/usage/permit'));
console.log('PASS free release: no reachable purchase UI or IAP SDK import, old web links redirect, provider admission retained');
