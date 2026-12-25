// SPDX-License-Identifier: Apache-2.0
export interface RGBA { red:number; green:number; blue:number; opacity:number }
export type Typeface='system'|'serif'|'monospaced'|'sourceHanSansCN'|'inter'|'helveticaNeue'|'arial'|'avenirNext'|'georgia'|'menlo';
export interface Transition { preset:'none'|'fade'|'morph'|'push'; durationMS:number; direction:'left'|'right'|'up'|'down' }
export interface TextStyle { typeface:Typeface; bold:boolean; italic:boolean; underline:boolean; foreground?:RGBA }
export interface TextItem { id:string; morphID?:string; text:string; x:number; y:number; width:number; height:number; fontSize:number; textRuns?:[{text:string;style:TextStyle}] }
export interface Slide { id:string; title:string; items:TextItem[]; notes?:string; backgroundColor?:RGBA; incomingTransition?:Transition }
export interface Document { slides:Slide[] }
export interface SlideOptions { notes?:string; background?:string; transition?:Transition }
export interface TextOptions { x?:number; y?:number; width?:number; height?:number; fontSize?:number; morphID?:string; color?:string; bold?:boolean; italic?:boolean; underline?:boolean; typeface?:Typeface }
export const CANVAS: Readonly<{width:1920;height:1080}>;
export const SCHEMA_VERSION:'0.1';
export function color(hex:string):RGBA;
export function createDeck(title?:string):Document;
export function addSlide(deck:Document,title:string,options?:SlideOptions):Slide;
export function addText(deck:Document,slideId:string,text:string,options?:TextOptions):TextItem;
export function validateDocument(doc:unknown):Document;
export function createDemo():Document;
export function renderHTML(doc:Document):string;
export function packSLD(doc:Document):Uint8Array;
