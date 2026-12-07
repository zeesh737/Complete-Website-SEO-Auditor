import dns from 'node:dns/promises';import net from 'node:net';import ipaddr from 'ipaddr.js';
function publicIP(ip){return ipaddr.isValid(ip)&&ipaddr.parse(ip).range()==='unicast'}
export async function validateURL(raw){
 if(typeof raw!=='string'||raw.length>2048)throw Error('URL missing or too long');
 const u=new URL(raw.includes('://')?raw.trim():'https://'+raw.trim());
 if(!['http:','https:'].includes(u.protocol)||u.username||u.password)throw Error('Only credential-free HTTP(S) URLs are allowed');
 const host=u.hostname.toLowerCase().replace(/\.$/,'');
 if(host==='localhost'||host.endsWith('.localhost')||host.endsWith('.local'))throw Error('Local hostnames are blocked');
 if(net.isIP(host)){if(!publicIP(host))throw Error('Private/reserved IP blocked')}
 else {let ips;try{ips=await dns.lookup(host,{all:true})}catch{throw Error('Hostname resolution failed')}
 if(!ips.length||ips.some(x=>!publicIP(x.address)))throw Error('Hostname resolves to non-public IP')}
 u.hostname=host;u.hash='';return {url:u.toString(),host};
}
export const sameHost=(url,host)=>{try{return new URL(url).hostname.toLowerCase().replace(/^www\./,'')===String(host||'').toLowerCase().replace(/^www\./,'')}catch{return false}};
