import express,{Express} from 'express';import {existsSync} from 'node:fs';import path from 'node:path';
export function mountFrontend(app:Express,root:string){
 const index=path.resolve(root,'index.html');if(!existsSync(index))throw Error('Falta el frontend compilado. Ejecuta npm run build antes de iniciar.');
 app.use('/api',(_req,res)=>res.status(404).json({error:'Ruta de API no encontrada'}));
 app.use(express.static(root,{index:false,dotfiles:'deny',setHeaders:(res,file)=>{res.setHeader('Cache-Control',file.includes(path.join('_next','static'))?'public, max-age=31536000, immutable':'no-cache')}}));
 app.get('/',(_req,res)=>{res.setHeader('Cache-Control','no-cache');res.sendFile(index)});
 app.use((_req,res)=>res.status(404).json({error:'Página no encontrada'}));
}
