import test from 'node:test';import assert from 'node:assert/strict';import express from 'express';import {mkdtemp,writeFile,mkdir,rm} from 'node:fs/promises';import os from 'node:os';import path from 'node:path';import {mountFrontend} from '../server/frontend';
test('single-service hosting serves exported UI and immutable assets without exposing secrets or returning HTML for unknown APIs',async t=>{
 const parent=await mkdtemp(path.join(os.tmpdir(),'mi-plata-host-')),root=path.join(parent,'out');await mkdir(path.join(root,'_next','static'),{recursive:true});await writeFile(path.join(root,'index.html'),'<!doctype html><title>Mi Plata</title>');await writeFile(path.join(root,'_next','static','app.js'),'/* fake build asset */');await writeFile(path.join(parent,'.env'),'fake-secret');t.after(()=>rm(parent,{recursive:true,force:true}));
 const app=express();app.get('/health',(_req,res)=>res.json({ok:true}));mountFrontend(app,root);const server=app.listen(0,'127.0.0.1');await new Promise<void>(r=>server.once('listening',r));t.after(()=>new Promise<void>((r,j)=>server.close(e=>e?j(e):r())));const {port}=server.address() as {port:number};const url='http://127.0.0.1:'+port;
 let response=await fetch(url+'/?view=gastos');assert.equal(response.status,200);assert.match(await response.text(),/Mi Plata/);assert.equal(response.headers.get('Cache-Control'),'no-cache');
 response=await fetch(url+'/_next/static/app.js');assert.equal(response.status,200);assert.match(response.headers.get('Cache-Control')||'',/immutable/);
 response=await fetch(url+'/api/not-real');assert.equal(response.status,404);assert.match(response.headers.get('Content-Type')||'',/json/);
 assert.equal((await fetch(url+'/.env')).status,404);assert.equal((await fetch(url+'/server/index.ts')).status,404);assert.equal((await fetch(url+'/health')).status,200);
});
test('Render build chooses its public URL instead of a local development API',async()=>{
 const previous=process.env.RENDER_EXTERNAL_URL;try{process.env.RENDER_EXTERNAL_URL='https://mi-plata-example.onrender.com';const {default:config}=await import('../next.config.mjs');assert.equal(config('phase-production-build').env?.NEXT_PUBLIC_API_URL,process.env.RENDER_EXTERNAL_URL)}finally{if(previous===undefined)delete process.env.RENDER_EXTERNAL_URL;else process.env.RENDER_EXTERNAL_URL=previous}
});
