#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
import { readFile, stat, writeFile } from 'node:fs/promises';
import { createDeck, createDemo, validateDocument, packSLD, renderHTML } from '../src/index.mjs';
const [command,...args]=process.argv.slice(2);
const usage='slide-studio-sdk init <output.json> [title]\nslide-studio-sdk demo <output.json>\nslide-studio-sdk validate <input.json>\nslide-studio-sdk pack <input.json> <output.sld>\nslide-studio-sdk html <input.json> <output.html>';
const read=async p=>{if((await stat(p)).size>6*1024*1024) throw Error('Input exceeds 6 MiB');return validateDocument(JSON.parse(await readFile(p,'utf8')));};
const write=async(p,b)=>{await writeFile(p,b,{flag:'wx'});console.log(p);};
try{
 if(command==='init'&&(args.length===1||args.length===2))await write(args[0],JSON.stringify(createDeck(args[1]),null,2)+'\n');
 else if(command==='demo'&&args.length===1)await write(args[0],JSON.stringify(createDemo(),null,2)+'\n');
 else if(command==='validate'&&args.length===1){const d=await read(args[0]);console.log(JSON.stringify({valid:true,slides:d.slides.length}));}
 else if(command==='pack'&&args.length===2)await write(args[1],packSLD(await read(args[0])));
 else if(command==='html'&&args.length===2)await write(args[1],renderHTML(await read(args[0])));
 else if(command==='--help'||command==='help')console.log(usage);
 else throw Error(usage);
}catch(e){console.error(e.message);process.exitCode=1;}
