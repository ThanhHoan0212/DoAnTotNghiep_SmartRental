import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
const source=readFileSync(new URL('../src/utils/chatbot.ts',import.meta.url),'utf8');
const {outputText}=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}});
const {chatbotContext,safeChatSource}=await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
test('room UUID is preserved without converting to a fake number',()=>{
 const id='b0000000-0000-0000-0000-000000000045';
 assert.equal(chatbotContext('/rooms/'+id).room_id,id);
 assert.equal(chatbotContext('/rooms').room_id,undefined);
 assert.equal(chatbotContext('/rooms/invalid').room_id,undefined);
});
test('room-list district context is carried explicitly',()=>{
 assert.equal(chatbotContext('/rooms','?district=Qu%E1%BA%ADn+7').district,'Quận 7');
});
test('reference links only allow HTTPS',()=>{
 assert.equal(safeChatSource('https://cskh.evnspc.vn/TraCuu/ThongTinGiaDien'),true);
 for(const url of ['javascript:alert(1)','data:text/html,abc','http://example.com','/relative'])assert.equal(safeChatSource(url),false);
});
