import test from "node:test"
import assert from "node:assert/strict"
import {collectIncomingUnread} from "../app/pms-admin/teamChatArrivals.mjs"
const msg=(id,sender_id="vani",read_at=null)=>({id,sender_id,read_at})
test("initial unread incoming opens, own and previously read messages do not",()=>{const s=new Set();assert.deepEqual(collectIncomingUnread([msg("a"),msg("b","gabriel"),msg("c","vani","date")],"gabriel",s),["a"])})
test("closing chat does not reopen on subsequent polls until a new incoming id",()=>{const s=new Set();const rows=[msg("a")];assert.deepEqual(collectIncomingUnread(rows,"gabriel",s),["a"]);assert.deepEqual(collectIncomingUnread(rows,"gabriel",s),[]);assert.deepEqual(collectIncomingUnread([...rows,msg("b")],"gabriel",s),["b"])})
test("multiple unread messages and attachments trigger only once per message",()=>{const s=new Set();const rows=[{...msg("a"),body:"",attachment_path:"private.png"},msg("b")];assert.deepEqual(collectIncomingUnread(rows,"gabriel",s),["a","b"]);assert.deepEqual(collectIncomingUnread(rows,"gabriel",s),[])})
test("no verified user cannot produce arrivals",()=>{const s=new Set();assert.deepEqual(collectIncomingUnread([msg("a")],null,s),[]);assert.equal(s.size,0)})

import{assistantRows,mergeChatRows,unreadAssistantIds}from"../app/pms-admin/assistantChat.mjs"
test("assistant arrives for both people and never impersonates a human",()=>{const bot=assistantRows([{id:"bot",body:"manual",created_at:"2026-12-12T12:00:00Z",read_at:null}]);assert.equal(bot[0].sender_id,"assistant");assert.equal(bot[0].origin,"assistant");assert.deepEqual(collectIncomingUnread(bot,"gabriel",new Set()),["bot"]);assert.deepEqual(collectIncomingUnread(bot,"vanina",new Set()),["bot"]);assert.deepEqual(unreadAssistantIds(bot),["bot"]);assert.deepEqual(collectIncomingUnread([{...bot[0],read_at:"now"}],"gabriel",new Set()),[])})
test("assistant merges chronologically and preserves newest 100 human or bot rows",()=>{const human=Array.from({length:100},(_,i)=>({id:String(i),created_at:new Date(i*1000).toISOString()}));const bot=assistantRows([{id:"bot",body:"manual",created_at:new Date(150000).toISOString()}]);const merged=mergeChatRows(human,bot);assert.equal(merged.length,100);assert.equal(merged[0].id,"1");assert.equal(merged.at(-1).id,"bot");assert.equal(human.length,100)})
