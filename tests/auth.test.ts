import test,{after} from 'node:test';import assert from 'node:assert/strict';import {randomBytes} from 'node:crypto';import bcrypt from 'bcryptjs';
process.env.MIPLATA_TEST='1';process.env.JWT_SECRET=randomBytes(48).toString('hex');process.env.DATABASE_URL=process.env.DATABASE_URL||'postgresql://unused:unused@127.0.0.1:5432/unused';
void test('Rutas HTTP de cuenta',async(t)=>{
const {app,db}=await import('../server/index');
const password='UnaClaveDePrueba!2026',passwordHash=await bcrypt.hash(password,12),id='9ed6127a-91e4-45ee-8e98-104baac3b58f';
const user={id,email:'persona@example.com',name:'Persona de prueba',passwordHash};
// Stub only persistence: real HTTP routes, JWT verification, cookies and validation execute.
(db.user.findUnique as unknown as (...args:unknown[])=>unknown)=async()=>user;
(db.user.update as unknown as (...args:unknown[])=>unknown)=async(args:any)=>({...user,name:args.data.name});
const server=app.listen(0,'127.0.0.1');await new Promise<void>(resolve=>server.once('listening',resolve));const address=server.address();if(!address||typeof address==='string')throw Error('No test port');const origin=`http://127.0.0.1:${address.port}`;
t.after(async()=>{await new Promise<void>((resolve,reject)=>server.close(e=>e?reject(e):resolve()));await db.$disconnect()});
async function login(value=password){return fetch(origin+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:user.email,password:value})})}
await t.test('protected routes reject missing and forged JWTs',async()=>{assert.equal((await fetch(origin+'/api/state')).status,401);assert.equal((await fetch(origin+'/api/me',{headers:{Cookie:'session=invalid'}})).status,401)});
await t.test('login never returns hashes and uses an HttpOnly cookie',async()=>{const r=await login();assert.equal(r.status,200);assert.match(r.headers.get('set-cookie')||'',/HttpOnly/);assert.match(r.headers.get('set-cookie')||'',/SameSite=Lax/);const body=await r.json();assert.equal(body.user.id,id);assert.equal(body.user.passwordHash,undefined);assert.equal(body.token,undefined)});
await t.test('wrong password returns a generic rejection',async()=>{const r=await login('OtraClaveIncorrecta2026');assert.equal(r.status,401);assert.equal((await r.json()).error,'Correo o contraseña incorrectos')});
await t.test('profile update requires session and validates the name',async()=>{const cookie=(await login()).headers.get('set-cookie')!.split(';')[0];assert.equal((await fetch(origin+'/api/me',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:'Nuevo'})})).status,401);const invalid=await fetch(origin+'/api/me',{method:'PATCH',headers:{'Content-Type':'application/json',Cookie:cookie},body:JSON.stringify({name:'   '})});assert.equal(invalid.status,400);const valid=await fetch(origin+'/api/me',{method:'PATCH',headers:{'Content-Type':'application/json',Cookie:cookie},body:JSON.stringify({name:'Nombre Propio'})});assert.equal(valid.status,200);assert.equal((await valid.json()).user.name,'Nombre Propio')});
await t.test('cross-origin mutations are rejected',async()=>{const r=await fetch(origin+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json',Origin:'https://other.invalid'},body:JSON.stringify({email:user.email,password})});assert.equal(r.status,403)});
await t.test('deletion includes authenticated ownership in its database query',async()=>{let captured:any;(db.expense.deleteMany as unknown as (...args:unknown[])=>unknown)=async(args:any)=>{captured=args;return {count:0}};const cookie=(await login()).headers.get('set-cookie')!.split(';')[0];const response=await fetch(origin+'/api/expenses/someone-elses-id',{method:'DELETE',headers:{Cookie:cookie}});assert.equal(response.status,204);assert.deepEqual(captured.where,{id:'someone-elses-id',userId:id})});

});
